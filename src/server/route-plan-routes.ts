import { Router, Request, Response } from 'express';
import { z } from 'zod';
import {
  buildMultimodalRouteOptions,
  ensureValidRouteOptionsForTrip,
  formatMinutesToDurationLabel,
  regenerateItineraryForRoute,
  validateRouteFeasibility,
} from '../lib/route-selection-engine';
import {
  decodeEncodedPolyline,
  parseDurationToSeconds,
} from '../lib/route-map-logic';
import { RouteOption, TripSchema } from '../types/travel';

const AttributionHeader = 'gmp_mcp_codeassist_v1_aistudio';

function getServerMapsApiKey(): string {
  return (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

const ValidateRoutesBodySchema = z.object({
  origin: z.string().min(1).max(200),
  destination: z.string().min(1).max(200),
  requestedMode: z.enum(['DRIVE', 'WALK', 'BICYCLE', 'drive', 'multimodal']).optional().default('drive'),
  durationDays: z.number().int().min(1).max(30).optional().default(3),
  existingRouteOptions: z.array(z.any()).optional(),
});

const RegenerateRouteBodySchema = z.object({
  trip: TripSchema,
  selectedRouteId: z.string().min(1).max(160),
  requestId: z.number().int().nonnegative().optional(),
  expectedVersion: z.number().int().nonnegative().optional(),
});

async function geocodeServerSide(
  query: string,
  apiKey: string
): Promise<{ lat: number; lng: number } | null> {
  if (!apiKey) return null;
  try {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('address', query.trim());
    url.searchParams.set('language', 'en');
    url.searchParams.set('key', apiKey);
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: { 'X-Goog-Maps-Solution-ID': AttributionHeader },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      status?: string;
      results?: Array<{ geometry?: { location?: { lat?: number; lng?: number } } }>;
    };
    const loc = data.results?.[0]?.geometry?.location;
    if (data.status === 'OK' && typeof loc?.lat === 'number' && typeof loc?.lng === 'number') {
      return { lat: loc.lat, lng: loc.lng };
    }
    return null;
  } catch {
    return null;
  }
}

export function createRoutePlanRouter(): Router {
  const router = Router();

  /**
   * POST /api/routes/validate
   * Validates geographic feasibility and queries Google Routes API v2 with
   * computeAlternativeRoutes: true when connected by land. Rejects impossible
   * continuous driving routes (e.g. San Francisco -> Kyoto) and returns honest
   * multimodal journeys instead.
   */
  router.post('/validate', async (req: Request, res: Response) => {
    const parsed = ValidateRoutesBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid route validation request.',
        details: parsed.error.issues.slice(0, 3).map(i => i.message),
      });
    }

    const { origin, destination, requestedMode, durationDays, existingRouteOptions } = parsed.data;
    const apiKey = getServerMapsApiKey();

    // Geocode coordinates if Google Maps key is configured
    const [originGeo, destGeo] = await Promise.all([
      geocodeServerSide(origin, apiKey),
      geocodeServerSide(destination, apiKey),
    ]);

    const initialValidation = validateRouteFeasibility(
      origin,
      destination,
      requestedMode.toLowerCase(),
      originGeo || undefined,
      destGeo || undefined
    );

    // Immediately reject impossible continuous driving routes across oceans
    if (!initialValidation.isContinuousDriveFeasible) {
      const multimodalOptions = buildMultimodalRouteOptions(origin, destination, initialValidation);
      return res.json({
        validation: initialValidation,
        routeOptions: multimodalOptions,
        source: 'multimodal_planner',
      });
    }

    // If Google Maps key + coordinates exist on a land-connected route, query real Routes API v2 alternatives
    if (apiKey && initialValidation.originCoords && initialValidation.destinationCoords) {
      try {
        const gRes = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': [
              'routes.description',
              'routes.distanceMeters',
              'routes.duration',
              'routes.polyline.encodedPolyline',
              'routes.routeLabels',
            ].join(','),
            'X-Goog-Maps-Solution-ID': AttributionHeader,
          },
          body: JSON.stringify({
            origin: {
              location: {
                latLng: {
                  latitude: initialValidation.originCoords.lat,
                  longitude: initialValidation.originCoords.lng,
                },
              },
            },
            destination: {
              location: {
                latLng: {
                  latitude: initialValidation.destinationCoords.lat,
                  longitude: initialValidation.destinationCoords.lng,
                },
              },
            },
            travelMode: 'DRIVE',
            routingPreference: 'TRAFFIC_AWARE',
            computeAlternativeRoutes: true,
            languageCode: 'en-US',
            units: 'METRIC',
          }),
        });

        const gData = (await gRes.json()) as {
          routes?: Array<{
            description?: string;
            distanceMeters?: number;
            duration?: string;
            polyline?: { encodedPolyline?: string };
            routeLabels?: string[];
          }>;
        };

        if (gRes.ok && (!gData.routes || gData.routes.length === 0)) {
          // Provider confirmed NO continuous driving route exists!
          const rejectedValidation = validateRouteFeasibility(
            origin,
            destination,
            requestedMode.toLowerCase(),
            initialValidation.originCoords,
            initialValidation.destinationCoords,
            true
          );
          const multimodalOptions = buildMultimodalRouteOptions(origin, destination, rejectedValidation);
          return res.json({
            validation: rejectedValidation,
            routeOptions: multimodalOptions,
            source: 'google_routes_rejected_drive',
          });
        }

        if (gRes.ok && gData.routes && gData.routes.length > 0) {
          // Genuine provider-returned routes ONLY — do NOT fabricate extras if only 1 exists
          const providerOptions: RouteOption[] = gData.routes.slice(0, 3).map((r, idx) => {
            const distKm = typeof r.distanceMeters === 'number' ? Math.max(1, Math.round(r.distanceMeters / 1000)) : 0;
            const durSec = parseDurationToSeconds(r.duration, 'seconds');
            const durMin = durSec !== null ? Math.max(1, Math.round(durSec / 60)) : null;
            const routeDesc = (r.description || '').trim();
            const isDefault = idx === 0;
            const routeType: RouteOption['routeType'] = isDefault ? 'express' : idx === 1 ? 'scenic' : 'heritage';
            const geometryPath = r.polyline?.encodedPolyline
              ? decodeEncodedPolyline(r.polyline.encodedPolyline)
              : undefined;

            return {
              id: `route-gmaps-${idx + 1}-${distKm}km`,
              title: routeDesc
                ? `Option ${idx + 1}: ${routeDesc} (${origin.split(',')[0]} to ${destination.split(',')[0]})`
                : `Option ${idx + 1}: ${isDefault ? 'Primary Direct Corridor' : `Alternative Corridor ${idx + 1}`}`,
              routePath: routeDesc
                ? `${origin.split(',')[0]} ➔ ${routeDesc} ➔ ${destination.split(',')[0]}`
                : `${origin.split(',')[0]} ➔ ${destination.split(',')[0]}`,
              distanceKm: distKm,
              drivingDuration: formatMinutesToDurationLabel(durMin),
              durationMinutes: durMin,
              haltSpot: routeDesc || `Corridor waypoint between ${origin.split(',')[0]} and ${destination.split(',')[0]}`,
              description: isDefault
                ? `Verified primary road route returned by Google Routes API v2 (${distKm} km, ${formatMinutesToDurationLabel(durMin)}).`
                : `Verified alternative road route returned by Google Routes API v2 via ${routeDesc || `corridor ${idx + 1}`} (${distKm} km, ${formatMinutesToDurationLabel(durMin)}).`,
              highlights: [
                'Google Routes API v2 Verified',
                `${distKm} km actual road distance`,
                formatMinutesToDurationLabel(durMin),
              ],
              badge: isDefault ? 'Verified Fastest Route' : `Verified Alternative ${idx}`,
              isSelected: isDefault,
              routeType,
              transportMode: 'drive',
              originLocation: origin,
              destinationLocation: destination,
              orderedDestinations: [origin, ...(routeDesc ? [routeDesc] : []), destination],
              stopoverCount: routeDesc ? 1 : 0,
              hasOvernightHalt: distKm > 450 && !isDefault,
              provider: 'Google Routes API v2',
              validationStatus: 'verified',
              validationMessage: 'Continuous driving route verified by Google Routes API v2.',
              isFeasible: true,
              geometryPath,
              dataSource: 'google_routes',
            };
          });

          return res.json({
            validation: {
              ...initialValidation,
              provider: 'Google Routes API v2',
              reason: `Google Routes API v2 confirmed ${providerOptions.length} navigable road route(s) between ${origin} and ${destination}.`,
            },
            routeOptions: providerOptions,
            source: 'google_routes',
          });
        }
      } catch {
        // Fall through cleanly to honest corridor validation
      }
    }

    // Fallback: validated land-connected corridor options (marked estimated_corridor)
    const { routeOptions, validation } = ensureValidRouteOptionsForTrip(
      existingRouteOptions as RouteOption[] | undefined,
      origin,
      destination,
      durationDays,
      requestedMode.toLowerCase(),
      initialValidation
    );

    return res.json({
      validation,
      routeOptions,
      source: 'corridor_validator',
    });
  });

  /**
   * POST /api/routes/regenerate
   * Authoritative server-side itinerary regeneration triggered when the user
   * selects a route option. Rejects impossible routes and echoes requestId &
   * version metadata so the client can discard stale out-of-order responses.
   */
  router.post('/regenerate', (req: Request, res: Response) => {
    const parsed = RegenerateRouteBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid route regeneration payload.',
        details: parsed.error.issues.slice(0, 3).map(i => i.message),
      });
    }

    const { trip, selectedRouteId, requestId } = parsed.data;
    try {
      const result = regenerateItineraryForRoute(trip, selectedRouteId);
      return res.json({
        requestId: requestId ?? 0,
        ...result,
      });
    } catch (err: any) {
      return res.status(422).json({
        error: err?.message || 'Unable to regenerate itinerary for the selected route.',
        requestId: requestId ?? 0,
      });
    }
  });

  return router;
}
