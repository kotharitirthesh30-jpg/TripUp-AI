import {
  ComputedRouteLeg,
  ComputedRouteStep,
  LatLngPoint,
  MapStop,
  ResolvedCoord,
  TravelRouteMode,
  buildSegmentKey,
  computeDayTotalsFromLegs,
  isValidCoordinate,
  parseDurationToSeconds,
  toRoutesRestTravelMode,
} from './route-map-logic';

const ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

export interface RouteComputationOutput {
  status: 'ready' | 'unavailable' | 'error';
  totalDistanceMeters: number | null;
  totalDurationSeconds: number | null;
  path: LatLngPoint[];
  legs: ComputedRouteLeg[];
  optimizedIntermediateIndices: number[];
  errorMessage?: string;
}

// Module-level caches & in-flight deduplication (prevents StrictMode double-calls and quota burn)
const geocodeCache: Record<string, ResolvedCoord | null> = {};
const routeCache: Record<string, RouteComputationOutput> = {};
const inFlightRoutes: Record<string, Promise<RouteComputationOutput> | undefined> = {};
const inFlightGeocodes: Record<string, Promise<ResolvedCoord | null> | undefined> = {};

export function notifyQuotaExceeded(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

export function isQuotaError(err: unknown): boolean {
  if (!err) return false;
  const text =
    typeof err === 'string'
      ? err
      : err instanceof Error
      ? `${err.name} ${err.message}`
      : JSON.stringify(err);
  return /429|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|OverQuotaMapError|QuotaExceededError|QUOTA_EXCEEDED/i.test(
    text
  );
}

function buildRouteCacheKey(
  stops: MapStop[],
  travelMode: TravelRouteMode,
  optimizeWaypointOrder: boolean
): string {
  const coordsPart = stops
    .map(
      s =>
        `${s.activityId}:${(s.latitude as number).toFixed(5)},${(
          s.longitude as number
        ).toFixed(5)}`
    )
    .join('>');
  return `${travelMode}:${optimizeWaypointOrder ? 'opt' : 'seq'}:${coordsPart}`;
}

function latLngAltitudeToPoint(
  pt: google.maps.LatLngAltitude | google.maps.LatLng | LatLngPoint
): LatLngPoint | null {
  const rawLat = typeof (pt as google.maps.LatLng).lat === 'function'
    ? (pt as google.maps.LatLng).lat()
    : (pt as LatLngPoint).lat;
  const rawLng = typeof (pt as google.maps.LatLng).lng === 'function'
    ? (pt as google.maps.LatLng).lng()
    : (pt as LatLngPoint).lng;

  if (!isValidCoordinate(rawLat, rawLng)) return null;
  return { lat: rawLat, lng: rawLng };
}

/**
 * Resolves real geographic coordinates for an activity using the modern
 * Maps JS SDK Places library (`Place.searchByText`), with server-side
 * Geocoding REST proxy fallback. Never invents fake coordinates.
 */
export async function resolveStopCoordinates(params: {
  query: string;
  placesLib: google.maps.PlacesLibrary | null;
  biasCenter?: LatLngPoint | null;
}): Promise<ResolvedCoord | null> {
  const normalized = params.query.trim().toLowerCase();
  if (!normalized) return null;

  if (Object.prototype.hasOwnProperty.call(geocodeCache, normalized)) {
    return geocodeCache[normalized];
  }
  const existingGeocode = inFlightGeocodes[normalized];
  if (existingGeocode !== undefined) {
    return existingGeocode;
  }

  const task = (async (): Promise<ResolvedCoord | null> => {
    // 1. Primary: Modern Places API (New) via Maps JS SDK (works with referrer-restricted browser keys)
    if (params.placesLib && typeof params.placesLib.Place?.searchByText === 'function') {
      try {
        const request: google.maps.places.SearchByTextRequest = {
          textQuery: params.query.trim(),
          fields: ['location', 'formattedAddress', 'id'],
          maxResultCount: 1,
          language: 'en',
          internalUsageAttributionIds: [ATTRIBUTION_ID],
        };
        if (params.biasCenter && isValidCoordinate(params.biasCenter.lat, params.biasCenter.lng)) {
          request.locationBias = {
            center: params.biasCenter,
            radius: 50000,
          };
        }
        const { places } = await params.placesLib.Place.searchByText(request);
        const top = places?.[0];
        if (top?.location) {
          const lat = typeof top.location.lat === 'function' ? top.location.lat() : Number(top.location.lat);
          const lng = typeof top.location.lng === 'function' ? top.location.lng() : Number(top.location.lng);
          if (isValidCoordinate(lat, lng)) {
            const resolved: ResolvedCoord = {
              lat,
              lng,
              formattedAddress: top.formattedAddress || params.query.trim(),
              placeId: top.id || undefined,
            };
            geocodeCache[normalized] = resolved;
            return resolved;
          }
        }
      } catch (err) {
        if (isQuotaError(err)) {
          notifyQuotaExceeded();
          return null;
        }
        // Fall through cleanly to server geocoding proxy
      }
    }

    // 2. Fallback: Server-side Geocoding REST proxy
    try {
      const resp = await fetch('/api/maps/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          queries: [{ key: 'single', query: params.query.trim() }],
        }),
      });
      if (resp.status === 429) {
        notifyQuotaExceeded();
        return null;
      }
      if (resp.ok) {
        const data = (await resp.json()) as {
          results?: Record<string, ResolvedCoord | { error: string }>;
        };
        const hit = data.results?.single;
        if (hit && 'lat' in hit && isValidCoordinate(hit.lat, hit.lng)) {
          geocodeCache[normalized] = hit;
          return hit;
        }
      }
    } catch {
      // Do not fabricate coordinates
    }

    geocodeCache[normalized] = null;
    return null;
  })();

  inFlightGeocodes[normalized] = task;
  try {
    return await task;
  } finally {
    delete inFlightGeocodes[normalized];
  }
}

/**
 * Computes a real route between ordered stops using the official Maps JS SDK
 * `Route.computeRoutes()` (Routes API v2), falling back to `/api/maps/route`
 * if needed. Never fabricates distances, durations, or straight-line routes.
 */
export async function computeMultiStopRoute(params: {
  stops: MapStop[];
  travelMode: TravelRouteMode;
  routesLib: google.maps.RoutesLibrary | null;
  optimizeWaypointOrder?: boolean;
  bypassCache?: boolean;
}): Promise<RouteComputationOutput> {
  const {
    stops,
    travelMode,
    routesLib,
    optimizeWaypointOrder = false,
    bypassCache = false,
  } = params;

  const validStops = stops.filter(
    s => s.hasValidCoords && s.latitude !== null && s.longitude !== null
  );
  if (validStops.length < 2) {
    return {
      status: 'unavailable',
      totalDistanceMeters: null,
      totalDurationSeconds: null,
      path: [],
      legs: [],
      optimizedIntermediateIndices: [],
      errorMessage: 'At least two located destinations are required to compute a route.',
    };
  }

  const canOptimize = optimizeWaypointOrder && validStops.length >= 3;
  const cacheKey = buildRouteCacheKey(validStops, travelMode, canOptimize);

  if (!bypassCache && routeCache[cacheKey]) {
    return routeCache[cacheKey];
  }
  const existingRoutePromise = inFlightRoutes[cacheKey];
  if (!bypassCache && existingRoutePromise !== undefined) {
    return existingRoutePromise;
  }

  const task = (async (): Promise<RouteComputationOutput> => {
    const origin = validStops[0];
    const destination = validStops[validStops.length - 1];
    const intermediates = validStops.slice(1, -1);

    // 1. Primary: Official Maps JS SDK Route.computeRoutes()
    if (routesLib && typeof routesLib.Route?.computeRoutes === 'function') {
      try {
        const fields = [
          'path',
          'distanceMeters',
          'durationMillis',
          'staticDurationMillis',
          'viewport',
          'legs',
        ];
        if (canOptimize) {
          fields.push('optimizedIntermediateWaypointIndices');
        }

        const request: google.maps.routes.ComputeRoutesRequest = {
          origin: { lat: origin.latitude!, lng: origin.longitude! },
          destination: { lat: destination.latitude!, lng: destination.longitude! },
          travelMode,
          fields,
          language: 'en-US',
          internalUsageAttributionIds: [ATTRIBUTION_ID],
        };

        if (intermediates.length > 0) {
          request.intermediates = intermediates.map(stop => ({
            location: { lat: stop.latitude!, lng: stop.longitude! },
          }));
          if (canOptimize) {
            request.optimizeWaypointOrder = true;
          }
        }

        const { routes } = await routesLib.Route.computeRoutes(request);
        const topRoute = routes?.[0];

        if (!topRoute) {
          // If a multi-stop day (3+ stops) has no single continuous route, fall back
          // to computing each consecutive pair so routable segments still get real data
          // while only genuinely unroutable segments are honestly marked unavailable.
          if (!canOptimize && validStops.length >= 3) {
            const pairResult = await computePairwiseDayFallback(
              validStops,
              travelMode,
              routesLib,
              bypassCache
            );
            routeCache[cacheKey] = pairResult;
            return pairResult;
          }
          const unavailableLegs = buildUnavailableLegs(
            validStops,
            `No ${travelMode.toLowerCase()} route is available between these destinations.`
          );
          const unavailableResult: RouteComputationOutput = {
            status: 'unavailable',
            totalDistanceMeters: null,
            totalDurationSeconds: null,
            path: [],
            legs: unavailableLegs,
            optimizedIntermediateIndices: [],
            errorMessage: `No ${travelMode.toLowerCase()} route is available between these destinations.`,
          };
          routeCache[cacheKey] = unavailableResult;
          return unavailableResult;
        }

        const optimizedIndices = Array.isArray(
          topRoute.optimizedIntermediateWaypointIndices
        )
          ? [...topRoute.optimizedIntermediateWaypointIndices]
          : [];

        // Order stop references to match returned legs (reordered if optimizeWaypointOrder was true)
        const legStops: MapStop[] =
          canOptimize && optimizedIndices.length === intermediates.length
            ? [
                origin,
                ...optimizedIndices.map(
                  i => intermediates[i] || intermediates[0]
                ),
                destination,
              ]
            : validStops;

        const rawLegs = topRoute.legs || [];
        const legs: ComputedRouteLeg[] = rawLegs.map((leg, idx) => {
          const fromStop = legStops[idx] || validStops[0];
          const toStop = legStops[idx + 1] || validStops[validStops.length - 1];
          const legPath = (leg.path || [])
            .map(latLngAltitudeToPoint)
            .filter((p): p is LatLngPoint => p !== null);

          const steps: ComputedRouteStep[] = (leg.steps || [])
            .filter(step => Boolean(step.instructions))
            .map(step => ({
              instruction: step.instructions || '',
              maneuver: step.maneuver || null,
              distanceMeters:
                typeof step.distanceMeters === 'number'
                  ? step.distanceMeters
                  : null,
              durationSeconds: parseDurationToSeconds(
                step.staticDurationMillis,
                'millis'
              ),
            }));

          const distanceMeters =
            typeof leg.distanceMeters === 'number' ? leg.distanceMeters : null;
          const durationSeconds = parseDurationToSeconds(
            leg.durationMillis ?? leg.staticDurationMillis,
            'millis'
          );
          const hasData = distanceMeters !== null;

          return {
            legIndex: idx,
            segmentKey: buildSegmentKey(
              fromStop.dayId,
              fromStop.activityId,
              toStop.activityId
            ),
            status: hasData ? 'ready' : 'unavailable',
            unavailable: !hasData,
            unavailableReason: hasData
              ? undefined
              : `No ${travelMode.toLowerCase()} distance returned for this segment.`,
            fromStopId: fromStop.activityId,
            toStopId: toStop.activityId,
            fromName: fromStop.activityName,
            toName: toStop.activityName,
            fromAddress: fromStop.address,
            toAddress: toStop.address,
            distanceMeters,
            durationSeconds,
            path: legPath,
            steps,
          };
        });

        const overallPath = (topRoute.path || [])
          .map(latLngAltitudeToPoint)
          .filter((p): p is LatLngPoint => p !== null);

        const fallbackPath =
          overallPath.length > 0 ? overallPath : legs.flatMap(l => l.path);

        // Single source of truth: daily totals ALWAYS equal the exact sum of verified legs
        const legTotals = computeDayTotalsFromLegs(legs);

        const readyResult: RouteComputationOutput = {
          status: legTotals.calculatedSegments > 0 ? 'ready' : 'unavailable',
          totalDistanceMeters: legTotals.totalDistanceMeters,
          totalDurationSeconds: legTotals.totalDurationSeconds,
          path: fallbackPath,
          legs,
          optimizedIntermediateIndices: optimizedIndices,
        };
        routeCache[cacheKey] = readyResult;
        return readyResult;
      } catch (err) {
        if (isQuotaError(err)) {
          notifyQuotaExceeded();
          return {
            status: 'error',
            totalDistanceMeters: null,
            totalDurationSeconds: null,
            path: [],
            legs: [],
            optimizedIntermediateIndices: [],
            errorMessage: 'Google Maps routing quota exceeded. Please try again later.',
          };
        }
        // Check if it's an honest "no route found" error vs SDK unavailable
        const msg = err instanceof Error ? err.message : String(err || '');
        if (/ZERO_RESULTS|NOT_FOUND|NO_ROUTE/i.test(msg)) {
          if (!canOptimize && validStops.length >= 3) {
            const pairResult = await computePairwiseDayFallback(
              validStops,
              travelMode,
              routesLib,
              bypassCache
            );
            routeCache[cacheKey] = pairResult;
            return pairResult;
          }
          const unavailableLegs = buildUnavailableLegs(
            validStops,
            `No ${travelMode.toLowerCase()} route could be found between these stops.`
          );
          const unavailableResult: RouteComputationOutput = {
            status: 'unavailable',
            totalDistanceMeters: null,
            totalDurationSeconds: null,
            path: [],
            legs: unavailableLegs,
            optimizedIntermediateIndices: [],
            errorMessage: `No ${travelMode.toLowerCase()} route could be found between these stops.`,
          };
          routeCache[cacheKey] = unavailableResult;
          return unavailableResult;
        }
        // Otherwise fall through to server-side proxy
      }
    }

    // 2. Fallback: Server-side Express proxy to Google Routes API v2
    try {
      const resp = await fetch('/api/maps/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stops: validStops.map(s => ({ lat: s.latitude!, lng: s.longitude! })),
          travelMode: toRoutesRestTravelMode(travelMode),
          optimizeWaypointOrder: canOptimize,
        }),
      });

      if (resp.status === 429) {
        notifyQuotaExceeded();
        return {
          status: 'error',
          totalDistanceMeters: null,
          totalDurationSeconds: null,
          path: [],
          legs: [],
          optimizedIntermediateIndices: [],
          errorMessage: 'Google Maps routing quota exceeded.',
        };
      }

      const data = (await resp.json()) as {
        unavailable?: boolean;
        reason?: string;
        error?: string;
        route?: {
          distanceMeters: number | null;
          durationSeconds: number | null;
          path: LatLngPoint[];
          optimizedIntermediateIndices: number[];
          legs: Array<{
            distanceMeters: number | null;
            durationSeconds: number | null;
            path: LatLngPoint[];
            steps: ComputedRouteStep[];
          }>;
        } | null;
      };

      if (data.unavailable || (resp.ok && !data.route)) {
        if (!canOptimize && validStops.length >= 3) {
          const pairResult = await computePairwiseDayFallback(
            validStops,
            travelMode,
            routesLib,
            bypassCache
          );
          routeCache[cacheKey] = pairResult;
          return pairResult;
        }
        const reason =
          data.reason ||
          `No ${travelMode.toLowerCase()} route is available between these destinations.`;
        const unavailableResult: RouteComputationOutput = {
          status: 'unavailable',
          totalDistanceMeters: null,
          totalDurationSeconds: null,
          path: [],
          legs: buildUnavailableLegs(validStops, reason),
          optimizedIntermediateIndices: [],
          errorMessage: reason,
        };
        routeCache[cacheKey] = unavailableResult;
        return unavailableResult;
      }

      if (!resp.ok || !data.route) {
        return {
          status: 'error',
          totalDistanceMeters: null,
          totalDurationSeconds: null,
          path: [],
          legs: [],
          optimizedIntermediateIndices: [],
          errorMessage:
            data.error || 'Could not calculate road directions at this time.',
        };
      }

      const optimizedIndices = data.route.optimizedIntermediateIndices || [];
      const legStops: MapStop[] =
        canOptimize && optimizedIndices.length === intermediates.length
          ? [
              origin,
              ...optimizedIndices.map(i => intermediates[i] || intermediates[0]),
              destination,
            ]
          : validStops;

      const legs: ComputedRouteLeg[] = data.route.legs.map((leg, idx) => {
        const fromStop = legStops[idx] || validStops[0];
        const toStop = legStops[idx + 1] || validStops[validStops.length - 1];
        const hasData =
          typeof leg.distanceMeters === 'number' &&
          Number.isFinite(leg.distanceMeters);
        return {
          legIndex: idx,
          segmentKey: buildSegmentKey(
            fromStop.dayId,
            fromStop.activityId,
            toStop.activityId
          ),
          status: hasData ? 'ready' : 'unavailable',
          unavailable: !hasData,
          unavailableReason: hasData
            ? undefined
            : `No ${travelMode.toLowerCase()} route available for this segment.`,
          fromStopId: fromStop.activityId,
          toStopId: toStop.activityId,
          fromName: fromStop.activityName,
          toName: toStop.activityName,
          fromAddress: fromStop.address,
          toAddress: toStop.address,
          distanceMeters: leg.distanceMeters,
          durationSeconds: leg.durationSeconds,
          path: leg.path || [],
          steps: leg.steps || [],
        };
      });

      const legTotals = computeDayTotalsFromLegs(legs);

      const readyResult: RouteComputationOutput = {
        status: legTotals.calculatedSegments > 0 ? 'ready' : 'unavailable',
        totalDistanceMeters: legTotals.totalDistanceMeters,
        totalDurationSeconds: legTotals.totalDurationSeconds,
        path: data.route.path || legs.flatMap(l => l.path),
        legs,
        optimizedIntermediateIndices: optimizedIndices,
      };
      routeCache[cacheKey] = readyResult;
      return readyResult;
    } catch {
      return {
        status: 'error',
        totalDistanceMeters: null,
        totalDurationSeconds: null,
        path: [],
        legs: [],
        optimizedIntermediateIndices: [],
        errorMessage: 'Network error while calculating route directions.',
      };
    }
  })();

  inFlightRoutes[cacheKey] = task;
  try {
    return await task;
  } finally {
    delete inFlightRoutes[cacheKey];
  }
}

function buildUnavailableLegs(
  validStops: MapStop[],
  reason: string
): ComputedRouteLeg[] {
  const legs: ComputedRouteLeg[] = [];
  for (let idx = 0; idx < validStops.length - 1; idx++) {
    const fromStop = validStops[idx];
    const toStop = validStops[idx + 1];
    legs.push({
      legIndex: idx,
      segmentKey: buildSegmentKey(
        fromStop.dayId,
        fromStop.activityId,
        toStop.activityId
      ),
      status: 'unavailable',
      unavailable: true,
      unavailableReason: reason,
      fromStopId: fromStop.activityId,
      toStopId: toStop.activityId,
      fromName: fromStop.activityName,
      toName: toStop.activityName,
      fromAddress: fromStop.address,
      toAddress: toStop.address,
      distanceMeters: null,
      durationSeconds: null,
      path: [],
      steps: [],
    });
  }
  return legs;
}

/**
 * Consecutive-pair fallback when a multi-stop day route fails because one
 * individual segment is unroutable (e.g., ferry/island/mode restriction).
 * Evaluates each pair (Stop i -> Stop i+1) individually via real Routes API
 * so routable segments retain verified distances/durations while unroutable
 * pairs are honestly marked unavailable and excluded from totals.
 */
async function computePairwiseDayFallback(
  validStops: MapStop[],
  travelMode: TravelRouteMode,
  routesLib: google.maps.RoutesLibrary | null,
  bypassCache: boolean
): Promise<RouteComputationOutput> {
  const legs: ComputedRouteLeg[] = [];
  const combinedPath: LatLngPoint[] = [];

  for (let i = 0; i < validStops.length - 1; i++) {
    const fromStop = validStops[i];
    const toStop = validStops[i + 1];

    const pairOutput = await computeMultiStopRoute({
      stops: [fromStop, toStop],
      travelMode,
      routesLib,
      optimizeWaypointOrder: false,
      bypassCache,
    });

    if (pairOutput.status === 'ready' && pairOutput.legs[0]) {
      const pairLeg = pairOutput.legs[0];
      legs.push({
        ...pairLeg,
        legIndex: i,
        segmentKey: buildSegmentKey(
          fromStop.dayId,
          fromStop.activityId,
          toStop.activityId
        ),
        status: 'ready',
        unavailable: false,
      });
      if (pairLeg.path.length > 0) {
        combinedPath.push(...pairLeg.path);
      } else if (pairOutput.path.length > 0) {
        combinedPath.push(...pairOutput.path);
      }
    } else {
      legs.push({
        legIndex: i,
        segmentKey: buildSegmentKey(
          fromStop.dayId,
          fromStop.activityId,
          toStop.activityId
        ),
        status: pairOutput.status === 'error' ? 'error' : 'unavailable',
        unavailable: true,
        unavailableReason:
          pairOutput.errorMessage ||
          `No ${travelMode.toLowerCase()} route available between these two stops.`,
        fromStopId: fromStop.activityId,
        toStopId: toStop.activityId,
        fromName: fromStop.activityName,
        toName: toStop.activityName,
        fromAddress: fromStop.address,
        toAddress: toStop.address,
        distanceMeters: null,
        durationSeconds: null,
        path: [],
        steps: [],
      });
    }
  }

  const legTotals = computeDayTotalsFromLegs(legs);

  return {
    status: legTotals.calculatedSegments > 0 ? 'ready' : 'unavailable',
    totalDistanceMeters: legTotals.totalDistanceMeters,
    totalDurationSeconds: legTotals.totalDurationSeconds,
    path: combinedPath,
    legs,
    optimizedIntermediateIndices: [],
    errorMessage:
      legTotals.calculatedSegments === 0
        ? `No ${travelMode.toLowerCase()} route is available between these destinations.`
        : undefined,
  };
}

export function clearMapsClientCache(): void {
  Object.keys(routeCache).forEach(k => delete routeCache[k]);
}
