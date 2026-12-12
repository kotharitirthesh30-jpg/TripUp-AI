import { Router, Request, Response } from 'express';
import { z } from 'zod';
import {
  decodeEncodedPolyline,
  parseDurationToSeconds,
} from '../lib/route-map-logic';

const AttributionHeader = 'gmp_mcp_codeassist_v1_aistudio';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes (well under Maps ToS 30-day cap)
const MAX_CACHE_ENTRIES = 500;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const geocodeCache = new Map<string, CacheEntry<GeocodeResultItem>>();
const routeCache = new Map<string, CacheEntry<ServerRouteResponse>>();

interface GeocodeResultItem {
  lat: number;
  lng: number;
  formattedAddress: string;
  placeId?: string;
}

interface ServerRouteStep {
  instruction: string;
  maneuver: string | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
}

interface ServerRouteLeg {
  distanceMeters: number | null;
  durationSeconds: number | null;
  path: Array<{ lat: number; lng: number }>;
  steps: ServerRouteStep[];
}

interface ServerRouteResponse {
  distanceMeters: number | null;
  durationSeconds: number | null;
  path: Array<{ lat: number; lng: number }>;
  legs: ServerRouteLeg[];
  optimizedIntermediateIndices: number[];
}

function setBoundedCache<T>(
  store: Map<string, CacheEntry<T>>,
  key: string,
  value: T
): void {
  if (store.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) {
      store.delete(oldestKey);
    }
  }
  store.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function getBoundedCache<T>(
  store: Map<string, CacheEntry<T>>,
  key: string
): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  return entry.value;
}

function getServerMapsApiKey(): string {
  return (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

const GeocodeRequestSchema = z.object({
  queries: z
    .array(
      z.object({
        key: z.string().min(1).max(160),
        query: z.string().min(1).max(300),
      })
    )
    .min(1)
    .max(25),
});

const StopCoordinateSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
});

const ComputeRouteBodySchema = z.object({
  stops: z.array(StopCoordinateSchema).min(2).max(27),
  travelMode: z.enum(['DRIVE', 'WALK', 'BICYCLE']).default('DRIVE'),
  optimizeWaypointOrder: z.boolean().optional().default(false),
});

export function createMapsRouter(): Router {
  const router = Router();

  // POST /api/maps/geocode
  router.post('/geocode', async (req: Request, res: Response) => {
    const parsed = GeocodeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid geocode request payload.',
        details: parsed.error.issues.slice(0, 3).map(i => i.message),
      });
    }

    const apiKey = getServerMapsApiKey();
    if (!apiKey) {
      return res.status(503).json({
        code: 'KEY_NOT_CONFIGURED',
        error: 'Google Maps API key is not configured on the server.',
      });
    }

    const results: Record<
      string,
      GeocodeResultItem | { error: string; status?: string }
    > = {};

    for (const item of parsed.data.queries) {
      const normalized = item.query.trim().toLowerCase();
      const cached = getBoundedCache(geocodeCache, normalized);
      if (cached) {
        results[item.key] = cached;
        continue;
      }

      try {
        const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
        url.searchParams.set('address', item.query.trim());
        url.searchParams.set('language', 'en');
        url.searchParams.set('key', apiKey);

        const response = await fetch(url.toString(), {
          method: 'GET',
          headers: {
            'X-Goog-Maps-Solution-ID': AttributionHeader,
          },
        });

        if (response.status === 429) {
          return res.status(429).json({
            code: 'QUOTA_EXCEEDED',
            error: 'Google Maps Geocoding quota exceeded.',
          });
        }

        const data = (await response.json()) as {
          status?: string;
          error_message?: string;
          results?: Array<{
            formatted_address?: string;
            place_id?: string;
            geometry?: { location?: { lat?: number; lng?: number } };
          }>;
        };

        if (data.status === 'OVER_QUERY_LIMIT') {
          return res.status(429).json({
            code: 'QUOTA_EXCEEDED',
            error: 'Google Maps Geocoding quota exceeded.',
          });
        }

        if (data.status === 'OK' && data.results && data.results.length > 0) {
          const top = data.results[0];
          const lat = top.geometry?.location?.lat;
          const lng = top.geometry?.location?.lng;
          if (typeof lat === 'number' && typeof lng === 'number') {
            const resolved: GeocodeResultItem = {
              lat,
              lng,
              formattedAddress: top.formatted_address || item.query,
              placeId: top.place_id,
            };
            setBoundedCache(geocodeCache, normalized, resolved);
            results[item.key] = resolved;
            continue;
          }
        }

        results[item.key] = {
          error: 'Location could not be geocoded.',
          status: data.status || 'ZERO_RESULTS',
        };
      } catch {
        results[item.key] = {
          error: 'Geocoding request failed.',
          status: 'NETWORK_ERROR',
        };
      }
    }

    return res.json({ results });
  });

  // POST /api/maps/route
  router.post('/route', async (req: Request, res: Response) => {
    const parsed = ComputeRouteBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid route calculation request payload.',
        details: parsed.error.issues.slice(0, 3).map(i => i.message),
      });
    }

    const apiKey = getServerMapsApiKey();
    if (!apiKey) {
      return res.status(503).json({
        code: 'KEY_NOT_CONFIGURED',
        error: 'Google Maps API key is not configured on the server.',
      });
    }

    const { stops, travelMode, optimizeWaypointOrder } = parsed.data;
    const canOptimize = optimizeWaypointOrder && stops.length >= 3;

    const cacheKey = `${travelMode}:${canOptimize ? 'opt' : 'seq'}:${stops
      .map(s => `${s.lat.toFixed(5)},${s.lng.toFixed(5)}`)
      .join('>')}`;

    const cached = getBoundedCache(routeCache, cacheKey);
    if (cached) {
      return res.json({ route: cached, cached: true });
    }

    const origin = stops[0];
    const destination = stops[stops.length - 1];
    const intermediates = stops.slice(1, -1);

    const requestBody: Record<string, unknown> = {
      origin: {
        location: { latLng: { latitude: origin.lat, longitude: origin.lng } },
      },
      destination: {
        location: {
          latLng: { latitude: destination.lat, longitude: destination.lng },
        },
      },
      travelMode,
      languageCode: 'en-US',
      units: 'METRIC',
    };

    // routingPreference is only allowed for DRIVE / TWO_WHEELER
    if (travelMode === 'DRIVE') {
      requestBody.routingPreference = 'TRAFFIC_AWARE';
    }

    if (intermediates.length > 0) {
      requestBody.intermediates = intermediates.map(pt => ({
        location: { latLng: { latitude: pt.lat, longitude: pt.lng } },
      }));
      if (canOptimize) {
        requestBody.optimizeWaypointOrder = true;
      }
    }

    const fieldMaskParts = [
      'routes.distanceMeters',
      'routes.duration',
      'routes.polyline.encodedPolyline',
      'routes.legs.distanceMeters',
      'routes.legs.duration',
      'routes.legs.polyline.encodedPolyline',
      'routes.legs.steps.distanceMeters',
      'routes.legs.steps.staticDuration',
      'routes.legs.steps.navigationInstruction',
    ];
    if (canOptimize) {
      fieldMaskParts.push('routes.optimizedIntermediateWaypointIndex');
    }

    try {
      const response = await fetch(
        'https://routes.googleapis.com/directions/v2:computeRoutes',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': fieldMaskParts.join(','),
            'X-Goog-Maps-Solution-ID': AttributionHeader,
          },
          body: JSON.stringify(requestBody),
        }
      );

      if (response.status === 429) {
        return res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          error: 'Google Maps Routes API quota exceeded.',
        });
      }

      const data = (await response.json()) as {
        error?: { code?: number; status?: string; message?: string };
        routes?: Array<{
          distanceMeters?: number;
          duration?: string;
          polyline?: { encodedPolyline?: string };
          optimizedIntermediateWaypointIndex?: number[];
          legs?: Array<{
            distanceMeters?: number;
            duration?: string;
            polyline?: { encodedPolyline?: string };
            steps?: Array<{
              distanceMeters?: number;
              staticDuration?: string;
              navigationInstruction?: {
                instructions?: string;
                maneuver?: string;
              };
            }>;
          }>;
        }>;
      };

      if (!response.ok || data.error) {
        const statusStr = data.error?.status || '';
        if (statusStr === 'RESOURCE_EXHAUSTED') {
          return res.status(429).json({
            code: 'QUOTA_EXCEEDED',
            error: 'Google Maps Routes API quota exceeded.',
          });
        }
        return res.status(response.status >= 400 ? response.status : 502).json({
          code: statusStr || 'ROUTES_API_ERROR',
          error: 'Route could not be computed for these stops.',
        });
      }

      const topRoute = data.routes?.[0];
      if (!topRoute) {
        return res.json({
          route: null,
          unavailable: true,
          reason: 'No navigable route exists between these locations for the selected mode.',
        });
      }

      const legs: ServerRouteLeg[] = (topRoute.legs || []).map(leg => ({
        distanceMeters:
          typeof leg.distanceMeters === 'number' ? leg.distanceMeters : null,
        durationSeconds: parseDurationToSeconds(leg.duration, 'seconds'),
        path: leg.polyline?.encodedPolyline
          ? decodeEncodedPolyline(leg.polyline.encodedPolyline)
          : [],
        steps: (leg.steps || [])
          .filter(s => s.navigationInstruction?.instructions)
          .map(step => ({
            instruction: step.navigationInstruction?.instructions || '',
            maneuver: step.navigationInstruction?.maneuver || null,
            distanceMeters:
              typeof step.distanceMeters === 'number'
                ? step.distanceMeters
                : null,
            durationSeconds: parseDurationToSeconds(
              step.staticDuration,
              'seconds'
            ),
          })),
      }));

      const normalizedRoute: ServerRouteResponse = {
        distanceMeters:
          typeof topRoute.distanceMeters === 'number'
            ? topRoute.distanceMeters
            : null,
        durationSeconds: parseDurationToSeconds(topRoute.duration, 'seconds'),
        path: topRoute.polyline?.encodedPolyline
          ? decodeEncodedPolyline(topRoute.polyline.encodedPolyline)
          : legs.flatMap(l => l.path),
        legs,
        optimizedIntermediateIndices: Array.isArray(
          topRoute.optimizedIntermediateWaypointIndex
        )
          ? topRoute.optimizedIntermediateWaypointIndex
          : [],
      };

      setBoundedCache(routeCache, cacheKey, normalizedRoute);
      return res.json({ route: normalizedRoute, cached: false });
    } catch {
      return res.status(502).json({
        code: 'NETWORK_ERROR',
        error: 'Unable to reach routing service.',
      });
    }
  });

  return router;
}
