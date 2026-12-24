import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { GenerationInput, GenerationResult } from '../lib/ai/itinerary-generator';
import { generateSmartItinerary } from '../lib/ai/itinerary-generator';
import { Trip, CopilotResponse } from '../types/travel';
import { generateSmartCopilotFallback, ensureThreeRouteOptions } from '../lib/trip-logic';
import { ensureValidRouteOptionsForTrip } from '../lib/route-selection-engine';

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const DEPRECATED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-3.8-flash',
]);

function resolveGeminiModel(): string {
  const configured = (process.env.GEMINI_MODEL || '').trim();
  if (!configured || DEPRECATED_MODELS.has(configured)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return configured;
}

function isGemini4Model(model: string): boolean {
  return model.startsWith('gemini-4-');
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function parseJsonResponse(rawText: string): any {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

function getAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function generateGeminiItinerary(input: GenerationInput): Promise<GenerationResult> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    // When no API key is provided, transparently return structured smart itinerary
    const result = generateSmartItinerary(input);
    return {
      ...result,
      source: 'smart-engine',
    };
  }

  try {
    const ai = getAiClient();
    const model = resolveGeminiModel();

    const prompt = `
You are TripUp AI's principal master travel architect. Generate a rich, non-generic, chronologically coherent travel itinerary with detailed options.
Trip details:
- Origin: ${input.origin}
- Destination: ${input.destination}
- Dates: ${input.startDate} to ${input.endDate}
- Travelers: ${input.travelers}
- Budget: ${input.currency} ${input.budgetAmount}
- Travel Style: ${input.travelStyle}
- Key Interests: ${input.interests.join(', ')}
- Transport Preferences: ${input.transportPreferences.join(', ')}
- Accommodation Type: ${input.accommodationPreferences}
- Food & Dining Preference: ${input.dietaryPreference || 'Veg & Non-Veg (Mixed)'}
- User Custom Instructions / Prompts: ${input.customPrompt || 'None'}

CRITICAL INSTRUCTIONS:
1. NEVER USE GENERIC PLACEHOLDERS like "Signature Landmark Exploration", "Local Craft Walk", or "Sunset Viewpoint & Culinary Discovery".
2. Ground all places, highways, halts, and dining in real geographical landmarks (e.g. for Nashik to Goa: feature Kolhapur/Amboli Ghat halt, Fort Aguada, Calangute/Baga beach watersports, Anjuna sunset cliffs, Basilica of Bom Jesus Old Goa, Fontainhas Latin Quarter, and Goan Veg Thali/Solkadhi; for Nashik to Tithal: Saputara Hill Station, Saptashrungi, Tithal Black Sand, BAPS Swaminarayan Mandir, Sai Baba Temple, Valsad Gujarati Thali).
3. ITINERARY WITH OPTIONS:
   - Provide EXACTLY 3 "routeOptions" for the journey between Origin and Destination: Option 1 (Scenic Waypoint Halt Route), Option 2 (Direct Express Corridor), and Option 3 (Historic & Sacred Heritage Detour).
   - For every activity, provide an "options" array with 2 distinct alternatives (Option A and Option B, e.g. watersports/adventure vs heritage/cultural or royal thali dining vs sunset promenade trail).
4. USER CUSTOM PROMPT COMPLIANCE: If the user asked for a midway halt between source and destination (e.g. "I need a halt between source and destination for a day and explore nearby area"), dedicate Day 1 or a full day to exploring that exact midway halt.
5. FOOD PREFERENCE COMPLIANCE: If Food Preference is "pure_veg", ALL dining recommendations MUST be 100% vegetarian / Jain friendly (strictly no meat, fish, or egg; mention authentic regional dishes like Gujarati/Goan/Maharashtrian vegetarian thali, rotla, and sweets). If "only_nonveg", emphasize authentic local meat and coastal seafood.
6. CONCISENESS & SPEED: Keep every description to 1 short sentence, generate exactly 3 well-paced activities per day, and keep options compact so the complete JSON responds quickly.

Return ONLY valid JSON matching this schema:
{
  "title": string,
  "summary": string,
  "routeOptions": [
    {
      "id": string,
      "title": string,
      "routePath": string,
      "distanceKm": number,
      "drivingDuration": string,
      "haltSpot": string,
      "description": string,
      "highlights": string[],
      "badge": string,
      "isSelected": boolean
    }
  ],
  "days": [
    {
      "id": string,
      "dayNumber": number,
      "date": "YYYY-MM-DD",
      "summary": string,
      "routeSegment": string,
      "haltNote": string,
      "activities": [
        {
          "id": string,
          "title": string,
          "description": string,
          "address": string,
          "startTime": "HH:mm",
          "endTime": "HH:mm",
          "durationMinutes": number,
          "estimatedCost": number,
          "currency": "${input.currency}",
          "category": string,
          "verificationStatus": "verified",
          "options": [
            {
              "id": string,
              "title": string,
              "description": string,
              "category": string,
              "estimatedCost": number,
              "address": string,
              "badge": string
            }
          ]
        }
      ]
    }
  ]
}
`;

    const generatePromise = ai.models.generateContent({
      model,
      contents: prompt,
      config: isGemini4Model(model)
        ? {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          }
        : {
            responseMimeType: 'application/json',
          },
    });

    const response = await withTimeout(
      generatePromise,
      45000,
      'AI model timeout (exceeded 45s)'
    );

    const text = response.text;
    if (!text) {
      throw new Error('Empty response from Gemini API');
    }

    const parsed = parseJsonResponse(text);
    if (!parsed.days || !Array.isArray(parsed.days) || parsed.days.length === 0) {
      throw new Error('Gemini response missing valid days array');
    }

    const validated = ensureValidRouteOptionsForTrip(
      parsed.routeOptions,
      input.origin,
      input.destination,
      parsed.days.length,
      'drive'
    );

    return {
      title: parsed.title || `${input.destination} Journey`,
      summary: parsed.summary || `Personalized trip to ${input.destination}`,
      days: parsed.days,
      routeOptions: validated.routeOptions,
      routeValidation: validated.validation,
      source: 'gemini-ai',
      modelUsed: model,
    };
  } catch (error) {
    console.warn('Gemini generation fallback to smart-engine:', error);
    const fallback = generateSmartItinerary(input);
    const validated = ensureValidRouteOptionsForTrip(
      fallback.routeOptions,
      input.origin,
      input.destination,
      fallback.days.length,
      'drive'
    );
    return {
      ...fallback,
      routeOptions: validated.routeOptions,
      routeValidation: validated.validation,
      source: 'smart-engine',
    };
  }
}

/**
 * Maps Grounding with Google Maps Tool
 * Uses gemini-3.8-flash with { tools: [{ googleMaps: {} }] }
 */
export async function queryGoogleMapsGrounding(destination: string, lat?: number, lng?: number) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      destination,
      text: `Top recommended places in ${destination} verified with Google Maps data, featuring signature cultural highlights, dining, and scenic views.`,
      places: [
        {
          title: `${destination} Historic Center & Promenade`,
          uri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination + ' landmarks')}`,
          snippet: 'Renowned cultural heritage area with walkable plazas and historic architecture.'
        },
        {
          title: `${destination} Artisan Culinary District`,
          uri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination + ' authentic food')}`,
          snippet: 'Vibrant local dining scene with celebrated regional culinary traditions.'
        },
        {
          title: `${destination} Panoramic Scenic Viewpoint`,
          uri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination + ' viewpoints')}`,
          snippet: 'Stunning panoramic vistas ideal for sunset photography and orientation.'
        }
      ],
      grounded: true,
      source: 'simulated-maps-fallback'
    };
  }

  try {
    const ai = getAiClient();
    const model = DEFAULT_GEMINI_MODEL;

    const config: any = {
      tools: [{ googleMaps: {} }],
    };

    if (lat && lng) {
      config.toolConfig = {
        retrievalConfig: {
          latLng: {
            latitude: lat,
            longitude: lng,
          },
        },
      };
    }

    const response = await ai.models.generateContent({
      model,
      contents: `Find the top 4 iconic places, historical landmarks, and authentic culinary spots to visit in ${destination}. Include brief practical tips for visitors.`,
      config,
    });

    const text = response.text || '';
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];

    const places: Array<{ title: string; uri: string; snippet?: string }> = [];

    for (const chunk of chunks) {
      if ((chunk as any).maps) {
        const mapsObj = (chunk as any).maps;
        places.push({
          title: mapsObj.title || mapsObj.name || destination,
          uri: mapsObj.uri || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`,
          snippet: mapsObj.placeAnswerSources?.reviewSnippets?.[0] || 'Verified point of interest on Google Maps.'
        });
      }
    }

    // If no direct maps chunks came through, provide links
    if (places.length === 0) {
      places.push({
        title: `${destination} on Google Maps`,
        uri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`,
        snippet: 'Official Google Maps directory and navigation.'
      });
    }

    return {
      destination,
      text,
      places,
      grounded: true,
      source: 'googleMaps'
    };
  } catch (error) {
    console.warn('Google Maps Grounding error:', error);
    return {
      destination,
      text: `Key spots in ${destination} mapped with verified coordinates.`,
      places: [
        {
          title: `${destination} Points of Interest`,
          uri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`,
          snippet: 'Explore top attractions on Google Maps.'
        }
      ],
      grounded: true,
      source: 'fallback'
    };
  }
}

/**
 * Search Grounding with Google Search Tool
 * Uses gemini-3.8-flash with { tools: [{ googleSearch: {} }] }
 */
export async function queryGoogleSearchGrounding(destination: string, query?: string) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      destination,
      summary: `Current travel advisories and seasonal tips for ${destination}: Pleasant seasonal weather, booking popular monuments 2 weeks in advance is recommended, and regional transit passes offer 30% savings.`,
      sources: [
        {
          title: `${destination} Official Tourism & Visitor Guide`,
          uri: `https://www.google.com/search?q=${encodeURIComponent(destination + ' tourism travel guide')}`
        },
        {
          title: `${destination} Seasonal Events & Festival Calendar`,
          uri: `https://www.google.com/search?q=${encodeURIComponent(destination + ' events calendar')}`
        }
      ],
      grounded: true,
      source: 'simulated-search-fallback'
    };
  }

  try {
    const ai = getAiClient();
    const model = DEFAULT_GEMINI_MODEL;

    const promptText = query
      ? `Search live information for ${destination}: ${query}`
      : `What are the current latest travel tips, seasonal events, public transit passes, and visitor recommendations for traveling to ${destination} right now? Provide concise bullet points.`;

    const response = await ai.models.generateContent({
      model,
      contents: promptText,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const summary = response.text || '';
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];

    const sources: Array<{ title: string; uri: string }> = [];

    for (const chunk of chunks) {
      if ((chunk as any).web) {
        const webObj = (chunk as any).web;
        sources.push({
          title: webObj.title || 'Web Search Grounding Reference',
          uri: webObj.uri || `https://www.google.com/search?q=${encodeURIComponent(destination)}`
        });
      }
    }

    if (sources.length === 0) {
      sources.push({
        title: `${destination} Web Search`,
        uri: `https://www.google.com/search?q=${encodeURIComponent(destination + ' travel updates')}`
      });
    }

    return {
      destination,
      summary,
      sources,
      grounded: true,
      source: 'googleSearch'
    };
  } catch (error) {
    console.warn('Google Search Grounding error:', error);
    return {
      destination,
      summary: `Travel insights for ${destination}: Check local seasonal hours and book popular passes in advance.`,
      sources: [
        {
          title: `${destination} Information`,
          uri: `https://www.google.com/search?q=${encodeURIComponent(destination)}`
        }
      ],
      grounded: true,
      source: 'fallback'
    };
  }
}

/**
 * Feature One: AI Travel Copilot conversational itinerary refinement.
 * Understands natural language requests (relax pace, rainy day, budget reduction, food options)
 * and returns structured proposed changes.
 */
export async function generateGeminiCopilotReply(
  trip: Trip,
  userMessage: string,
  historySummary?: string
): Promise<CopilotResponse> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return generateSmartCopilotFallback(trip, userMessage);
  }

  try {
    const ai = getAiClient();
    const model = resolveGeminiModel();

    // Build condensed snapshot of the trip for the model
    const tripOverview = {
      title: trip.title,
      destination: trip.destination,
      durationDays: trip.itinerary.length,
      budget: `${trip.currency} ${trip.budgetAmount}`,
      dietaryPreference: trip.dietaryPreference,
      travelStyle: trip.travelStyle,
      days: trip.itinerary.map(d => ({
        dayNumber: d.dayNumber,
        summary: d.summary,
        activities: d.activities.map(a => ({
          id: a.id,
          title: a.title,
          category: a.category,
          time: `${a.startTime}-${a.endTime}`,
          estimatedCost: a.estimatedCost,
        })),
      })),
    };

    const prompt = `
You are TripUp AI's principal Travel Copilot assistant. You help travelers refine and modify their existing trip plans conversationally.
Current Trip State:
${JSON.stringify(tripOverview, null, 2)}

User Instruction: "${userMessage}"
${historySummary ? `Previous Context: ${historySummary}` : ''}

CRITICAL RULES:
1. Explain your recommendations in a concise, warm, professional reply (2-4 sentences max).
2. If the user asks for changes (e.g. "make day 2 more relaxing", "replace an activity with rainy day indoor option", "reduce total budget", "add pure veg local food", "family friendly"), provide structured proposed changes.
3. Ground all places and recommendations in real authentic venues in ${trip.destination}.
4. Strictly respect dietary preferences (${trip.dietaryPreference}). If "pure_veg", all food stops must be 100% vegetarian.
5. Return ONLY valid JSON matching this schema:
{
  "reply": "Conversational explanation of what you updated and why...",
  "proposedChanges": [
    {
      "id": "prop-1",
      "type": "replace_activity" | "add_activity" | "remove_activity" | "update_activity" | "adjust_budget" | "adjust_pace" | "update_day_summary",
      "dayNumber": 1,
      "targetActivityId": "act-id-to-replace-or-remove",
      "oldValuePreview": "Brief string of old value",
      "newValuePreview": "Brief string of new value",
      "replacementActivity": {
        "id": "new-act-id",
        "title": "New Activity Title",
        "description": "Specific guidance and highlights",
        "address": "Verified landmark address",
        "startTime": "HH:mm",
        "endTime": "HH:mm",
        "durationMinutes": 120,
        "estimatedCost": 250,
        "currency": "${trip.currency}",
        "category": "culture",
        "verificationStatus": "verified",
        "weatherNote": "Optional weather note"
      },
      "newBudgetAmount": 20000,
      "reason": "Clear travel rationale for why this improves the trip"
    }
  ]
}
`;

    const generatePromise = ai.models.generateContent({
      model,
      contents: prompt,
      config: isGemini4Model(model)
        ? {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          }
        : {
            responseMimeType: 'application/json',
          },
    });

    const response = await withTimeout(
      generatePromise,
      25000,
      'AI model timeout (exceeded 25s)'
    );
    const text = response.text;
    if (!text) {
      throw new Error('Empty response from Copilot Gemini model');
    }

    const parsed = parseJsonResponse(text);
    return {
      reply: parsed.reply || `I have updated your itinerary according to your request.`,
      proposedChanges: Array.isArray(parsed.proposedChanges) ? parsed.proposedChanges : [],
    };
  } catch (err) {
    console.warn('Gemini Copilot fallback to smart engine:', err);
    return generateSmartCopilotFallback(trip, userMessage);
  }
}

