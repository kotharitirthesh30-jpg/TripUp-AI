import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  extractRequestedDestinationsFromText,
  resolveRequestedDestination,
} from '../lib/destination-coverage';
import {
  RequestedDestinationItem,
  RequestedDestinationItemSchema,
  TravelCategory,
  DestinationPriority,
} from '../types/travel';

const AttributionHeader = 'gmp_mcp_codeassist_v1_aistudio';
const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

const ExtractBodySchema = z.object({
  text: z.string().min(1).max(4000),
  destination: z.string().min(1).max(200),
});

const VerifyBodySchema = z.object({
  destination: z.string().min(1).max(200),
  items: z.array(RequestedDestinationItemSchema).min(1).max(60),
});

function getServerMapsApiKey(): string {
  return (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

function getGeminiApiKey(): string {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return key && key !== 'MY_GEMINI_API_KEY' ? key : '';
}

function parseJsonResponse(rawText: string): any {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

const VALID_CATEGORIES = new Set<TravelCategory>([
  'culture',
  'nature',
  'food',
  'adventure',
  'relaxation',
  'architecture',
  'art',
  'shopping',
  'heritage',
]);

const VALID_PRIORITIES = new Set<DestinationPriority>([
  'must_visit',
  'high',
  'normal',
  'optional',
]);

export function createCoverageRouter(): Router {
  const router = Router();

  // POST /api/coverage/extract
  // Extracts individual user-requested places, priorities, categories, and flags ambiguous requests.
  router.post('/extract', async (req: Request, res: Response) => {
    const parsed = ExtractBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Please enter a valid destination list or natural-language request.',
      });
    }

    const { text, destination } = parsed.data;
    const deterministicItems = extractRequestedDestinationsFromText(text, destination);

    const geminiKey = getGeminiApiKey();
    if (!geminiKey) {
      return res.json({
        items: deterministicItems,
        source: 'smart-parser',
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey: geminiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const prompt = `
Extract EVERY specific attraction, restaurant, market, shopping area, historical monument, adventure activity, religious/cultural place, natural spot, hidden gem, AND ambiguous generic phrase from the traveler's request.
Destination context: ${destination}
User request: "${text}"

RULES:
- NEVER silently discard any requested location or generic phrase like "local markets" or "good restaurants".
- For generic/ambiguous phrases (e.g., "local markets", "good restaurants", "famous places"), set "isAmbiguous": true and provide a concise "clarificationPrompt".
- Preserve user priorities if hinted ("must_visit", "high", "normal", "optional").
- Return valid JSON only matching:
{
  "items": [
    {
      "requestedName": string,
      "city": string,
      "category": "culture" | "nature" | "food" | "adventure" | "relaxation" | "architecture" | "art" | "shopping" | "heritage",
      "priority": "must_visit" | "high" | "normal" | "optional",
      "estimatedDurationMinutes": number,
      "isAmbiguous": boolean,
      "clarificationPrompt": string | null
    }
  ]
}
`;

      const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
      const result = await Promise.race([
        ai.models.generateContent({
          model,
          contents: prompt,
          config: model.startsWith('gemini-4-')
            ? {
                responseMimeType: 'application/json',
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              }
            : { responseMimeType: 'application/json' },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Extraction timeout')), 12000)
        ),
      ]);

      const raw = result.text ? parseJsonResponse(result.text) : null;
      if (!raw || !Array.isArray(raw.items) || raw.items.length === 0) {
        return res.json({ items: deterministicItems, source: 'smart-parser' });
      }

      const existingIds = new Set<string>();
      const seen = new Set<string>();
      const items: RequestedDestinationItem[] = [];

      for (let i = 0; i < raw.items.length; i++) {
        const entry = raw.items[i];
        const reqName = String(entry?.requestedName || '').trim();
        if (!reqName || seen.has(reqName.toLowerCase())) continue;
        seen.add(reqName.toLowerCase());

        const idBase = `req-${reqName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'place'}-${i + 1}`;
        let id = idBase;
        let c = 1;
        while (existingIds.has(id)) {
          c += 1;
          id = `${idBase}-${c}`;
        }
        existingIds.add(id);

        const category: TravelCategory = VALID_CATEGORIES.has(entry.category)
          ? entry.category
          : 'culture';
        const priority: DestinationPriority = VALID_PRIORITIES.has(entry.priority)
          ? entry.priority
          : 'normal';
        const isAmbiguous = Boolean(entry.isAmbiguous);

        const baseItem: RequestedDestinationItem = {
          id,
          requestedName: reqName,
          city: String(entry.city || destination.split(',')[0] || '').trim(),
          category,
          priority,
          estimatedDurationMinutes:
            typeof entry.estimatedDurationMinutes === 'number' && entry.estimatedDurationMinutes >= 20
              ? Math.min(480, Math.round(entry.estimatedDurationMinutes))
              : category === 'food'
              ? 60
              : 90,
          estimatedCost: 0,
          verificationStatus: isAmbiguous ? 'needs_clarification' : 'unverified',
          schedulingStatus: isAmbiguous ? 'needs_clarification' : 'unverified',
          clarificationPrompt: isAmbiguous
            ? String(entry.clarificationPrompt || 'Please specify the exact place you want to include.')
            : undefined,
          candidateMatches: isAmbiguous
            ? deterministicItems.find(
                d =>
                  d.verificationStatus === 'needs_clarification' &&
                  (d.requestedName.toLowerCase().includes(reqName.toLowerCase()) ||
                    reqName.toLowerCase().includes(d.requestedName.toLowerCase()) ||
                    d.category === category)
              )?.candidateMatches
            : undefined,
          unscheduledReason: isAmbiguous
            ? 'Ambiguous request — please clarify which specific location(s) to include.'
            : undefined,
          source: 'natural_language',
        };

        items.push(resolveRequestedDestination(baseItem, destination));
      }

      return res.json({
        items: items.length > 0 ? items : deterministicItems,
        source: items.length > 0 ? 'gemini-ai' : 'smart-parser',
      });
    } catch {
      return res.json({
        items: deterministicItems,
        source: 'smart-parser',
      });
    }
  });

  // POST /api/coverage/verify
  // Resolves real geographical coordinates & addresses via curated catalog + Google Geocoding API.
  // Never fabricates coordinates for unknown places.
  router.post('/verify', async (req: Request, res: Response) => {
    const parsed = VerifyBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid verification payload.' });
    }

    const { destination, items } = parsed.data;
    const mapsKey = getServerMapsApiKey();
    const verifiedItems: RequestedDestinationItem[] = [];

    for (const item of items) {
      // First check if already verified or catalog-resolvable
      const localResolved = resolveRequestedDestination(item, destination);
      if (
        localResolved.verificationStatus === 'verified' ||
        localResolved.verificationStatus === 'needs_clarification'
      ) {
        verifiedItems.push(localResolved);
        continue;
      }

      // If Google Maps API key is available on server, verify via Geocoding API
      if (mapsKey) {
        try {
          const query = `${item.requestedName}, ${item.city || destination}`.trim();
          const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
          url.searchParams.set('address', query);
          url.searchParams.set('language', 'en');
          url.searchParams.set('key', mapsKey);

          const response = await fetch(url.toString(), {
            method: 'GET',
            headers: { 'X-Goog-Maps-Solution-ID': AttributionHeader },
          });

          if (response.ok) {
            const data = (await response.json()) as {
              status?: string;
              results?: Array<{
                formatted_address?: string;
                place_id?: string;
                geometry?: { location?: { lat?: number; lng?: number } };
              }>;
            };

            if (data.status === 'OK' && data.results && data.results.length > 0) {
              const top = data.results[0];
              const lat = top.geometry?.location?.lat;
              const lng = top.geometry?.location?.lng;
              if (typeof lat === 'number' && typeof lng === 'number') {
                verifiedItems.push(
                  resolveRequestedDestination(item, destination, {
                    lat,
                    lng,
                    formattedAddress: top.formatted_address,
                    placeId: top.place_id,
                  })
                );
                continue;
              }
            }
          }
        } catch {
          // Honestly keep item unverified on lookup failure — never invent coordinates
        }
      }

      verifiedItems.push(localResolved);
    }

    return res.json({ items: verifiedItems });
  });

  return router;
}
