import { Activity, ItineraryDay, Trip } from '../types/travel';
import { cleanMapsLocation } from './trip-logic';

export type TravelRouteMode = 'DRIVING' | 'WALKING' | 'BICYCLING';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface ResolvedCoord {
  lat: number;
  lng: number;
  formattedAddress?: string;
  placeId?: string;
}

export interface DayColorStyle {
  hex: string;
  border: string;
  text: string;
  label: string;
}

export interface MapStop {
  activityId: string;
  activityName: string;
  address: string;
  searchQuery: string;
  latitude: number | null;
  longitude: number | null;
  hasValidCoords: boolean;
  dayNumber: number;
  dayId: string;
  dayDate: string;
  visitOrder: number; // 1-based within the day
  globalOrder: number; // 1-based across the whole trip
  arrivalTime: string;
  departureTime: string;
  category: string;
  estimatedCost: number;
  isDayStart: boolean;
  isDayEnd: boolean;
}

export interface MapDayGroup {
  dayId: string;
  dayNumber: number;
  date: string;
  summary: string;
  color: DayColorStyle;
  stops: MapStop[];
  validStops: MapStop[];
  missingCoordStops: MapStop[];
}

export interface ComputedRouteStep {
  instruction: string;
  maneuver: string | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
}

export type RouteLegStatus = 'ready' | 'unavailable' | 'error';

export interface ComputedRouteLeg {
  legIndex: number;
  segmentKey?: string;
  status?: RouteLegStatus;
  fromStopId: string;
  toStopId: string;
  fromName: string;
  toName: string;
  fromAddress: string;
  toAddress: string;
  distanceMeters: number | null;
  durationSeconds: number | null;
  path: LatLngPoint[];
  steps: ComputedRouteStep[];
  unavailable?: boolean;
  unavailableReason?: string;
}

export type DayRouteStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'single_stop'
  | 'empty'
  | 'unavailable'
  | 'error';

export interface ComputedDayRoute {
  dayId: string;
  dayNumber: number;
  travelMode: TravelRouteMode;
  status: DayRouteStatus;
  totalDistanceMeters: number | null;
  totalDurationSeconds: number | null;
  path: LatLngPoint[];
  legs: ComputedRouteLeg[];
  errorMessage?: string;
  computedAt: number;
}

export interface DayLegTotals {
  totalDistanceMeters: number | null;
  totalDurationSeconds: number | null;
  calculatedSegments: number;
  failedSegments: number;
  totalSegments: number;
  hasPartialFailure: boolean;
}

export interface DailyRouteSummaryItem {
  dayId: string;
  dayNumber: number;
  date: string;
  summary: string;
  color: DayColorStyle;
  stopCount: number;
  locatedStopCount: number;
  expectedSegments: number;
  calculatedSegments: number;
  failedSegments: number;
  totalDistanceMeters: number | null;
  totalDurationSeconds: number | null;
  status: DayRouteStatus;
  hasPartialFailure: boolean;
}

export interface TripRouteBreakdown {
  travelMode: TravelRouteMode;
  totalDays: number;
  totalDestinations: number;
  locatedDestinations: number;
  unlocatedDestinations: number;
  expectedSegments: number;
  calculatedSegments: number;
  failedSegments: number;
  totalDistanceMeters: number | null;
  totalDurationSeconds: number | null;
  hasAnyRoute: boolean;
  hasPartialData: boolean;
  isLoading: boolean;
  dailySummaries: DailyRouteSummaryItem[];
}

export interface ModeBreakdownSnapshot {
  travelMode: TravelRouteMode;
  signature: string;
  totalDistanceMeters: number | null;
  totalDurationSeconds: number | null;
  calculatedSegments: number;
  expectedSegments: number;
  failedSegments: number;
  computedAt: number;
}

export interface OptimizationProposal {
  dayId: string;
  dayNumber: number;
  travelMode: TravelRouteMode;
  originalStops: MapStop[];
  optimizedStops: MapStop[];
  originalDistanceMeters: number | null;
  optimizedDistanceMeters: number | null;
  originalDurationSeconds: number | null;
  optimizedDurationSeconds: number | null;
  distanceSavedMeters: number | null;
  durationSavedSeconds: number | null;
  orderChanged: boolean;
  reorderedActivityIds: string[];
}

export interface RouteSummaryMetrics {
  totalDestinations: number;
  locatedDestinations: number;
  unlocatedDestinations: number;
  totalDays: number;
  travelMode: TravelRouteMode;
  totalDistanceMeters: number | null;
  totalDurationSeconds: number | null;
  expectedSegments: number;
  calculatedSegments: number;
  failedSegments: number;
  hasPartialData: boolean;
  hasAnyRoute: boolean;
  isLoading: boolean;
}

const DAY_PALETTE: DayColorStyle[] = [
  { hex: '#52b788', border: '#95d5b2', text: '#0b1610', label: 'Emerald' },
  { hex: '#ffd166', border: '#ffe599', text: '#1a1405', label: 'Amber Gold' },
  { hex: '#38bdf8', border: '#7dd3fc', text: '#081822', label: 'Sky Blue' },
  { hex: '#fb7185', border: '#fda4af', text: '#24080e', label: 'Coral Rose' },
  { hex: '#a78bfa', border: '#c4b5fd', text: '#140c29', label: 'Violet' },
  { hex: '#fb923c', border: '#fdba74', text: '#221004', label: 'Tangerine' },
  { hex: '#2dd4bf', border: '#5eead4', text: '#061c1a', label: 'Teal Mint' },
  { hex: '#a3e635', border: '#bef264', text: '#131d04', label: 'Lime' },
];

export function getDayColor(dayNumber: number): DayColorStyle {
  const safeIndex = Math.max(0, (Math.floor(dayNumber) - 1)) % DAY_PALETTE.length;
  return DAY_PALETTE[safeIndex];
}

/**
 * Validates that latitude/longitude are real, finite geographic coordinates
 * and not placeholder (0, 0) coordinates.
 */
export function isValidCoordinate(
  lat?: number | null,
  lng?: number | null
): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

/**
 * Builds a clean geocoding query for an itinerary activity.
 */
export function buildStopSearchQuery(
  activity: Pick<Activity, 'title' | 'address'>,
  destination: string
): string {
  const cleaned = cleanMapsLocation(activity.title, activity.address, destination);
  return cleaned.trim();
}

/**
 * Adapts a Trip into structured per-day ordered MapDayGroup records,
 * merging any runtime-resolved coordinates without mutating the source Trip.
 */
export function adaptTripToMapDays(
  trip: Trip | null | undefined,
  resolvedCoords: Record<string, ResolvedCoord> = {}
): MapDayGroup[] {
  if (!trip || !Array.isArray(trip.itinerary)) return [];

  let globalCounter = 0;

  return trip.itinerary.map((day: ItineraryDay) => {
    const activities = Array.isArray(day.activities) ? day.activities : [];
    const totalInDay = activities.length;

    const stops: MapStop[] = activities.map((act, idx) => {
      globalCounter += 1;
      const searchQuery = buildStopSearchQuery(act, trip.destination);
      const resolved = resolvedCoords[act.id];

      let latitude: number | null = null;
      let longitude: number | null = null;

      if (isValidCoordinate(act.latitude, act.longitude)) {
        latitude = act.latitude as number;
        longitude = act.longitude as number;
      } else if (resolved && isValidCoordinate(resolved.lat, resolved.lng)) {
        latitude = resolved.lat;
        longitude = resolved.lng;
      }

      const hasValidCoords = isValidCoordinate(latitude, longitude);
      const displayAddress =
        (resolved?.formattedAddress && resolved.formattedAddress.trim()) ||
        (act.address && act.address.trim()) ||
        searchQuery;

      return {
        activityId: act.id,
        activityName: act.title,
        address: displayAddress,
        searchQuery,
        latitude,
        longitude,
        hasValidCoords,
        dayNumber: day.dayNumber,
        dayId: day.id,
        dayDate: day.date,
        visitOrder: idx + 1,
        globalOrder: globalCounter,
        arrivalTime: act.startTime || '',
        departureTime: act.endTime || '',
        category: act.category || 'culture',
        estimatedCost: typeof act.estimatedCost === 'number' ? act.estimatedCost : 0,
        isDayStart: idx === 0,
        isDayEnd: idx === totalInDay - 1 && totalInDay > 1,
      };
    });

    const validStops = stops.filter(s => s.hasValidCoords);
    const missingCoordStops = stops.filter(s => !s.hasValidCoords);

    return {
      dayId: day.id,
      dayNumber: day.dayNumber,
      date: day.date,
      summary: day.summary || `Day ${day.dayNumber}`,
      color: getDayColor(day.dayNumber),
      stops,
      validStops,
      missingCoordStops,
    };
  });
}

/**
 * Deterministic primitive signature for a day's located stops (used as a
 * cache key and primitive React useEffect dependency to prevent loops).
 */
export function buildDayStopsSignature(stops: MapStop[]): string {
  return stops
    .filter(s => s.hasValidCoords && s.latitude !== null && s.longitude !== null)
    .map(
      s =>
        `${s.activityId}@${(s.latitude as number).toFixed(5)},${(s.longitude as number).toFixed(5)}`
    )
    .join('|');
}

/**
 * Decodes a Google Encoded Polyline string into an array of LatLng points.
 * Standard precision 1e5 algorithm per Google Encoded Polyline Format.
 */
export function decodeEncodedPolyline(encoded: string): LatLngPoint[] {
  if (!encoded || typeof encoded !== 'string') return [];

  const points: LatLngPoint[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte = 0;

    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    const deltaLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    result = 0;
    shift = 0;

    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    const deltaLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += deltaLng;

    points.push({
      lat: lat / 1e5,
      lng: lng / 1e5,
    });
  }

  return points;
}

/**
 * Parses Google Routes API duration strings (e.g. "1540s", "12.5s") or numeric
 * durations in milliseconds/seconds into integer seconds.
 */
export function parseDurationToSeconds(
  duration?: string | number | null,
  unit: 'seconds' | 'millis' = 'seconds'
): number | null {
  if (duration === null || duration === undefined) return null;
  if (typeof duration === 'number') {
    if (!Number.isFinite(duration) || duration < 0) return null;
    return unit === 'millis' ? Math.round(duration / 1000) : Math.round(duration);
  }
  const trimmed = duration.trim();
  const match = /^(\d+(?:\.\d+)?)s$/i.exec(trimmed);
  if (!match) return null;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds) : null;
}

/**
 * Formats a real route distance in meters. Never invents values.
 */
export function formatRouteDistance(meters: number | null | undefined): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) {
    return 'Unavailable';
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  const km = meters / 1000;
  if (km < 100) {
    return `${km.toFixed(1)} km`;
  }
  return `${Math.round(km).toLocaleString()} km`;
}

/**
 * Formats a real travel duration in seconds. Never invents values.
 */
export function formatRouteDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return 'Unavailable';
  }
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 1) {
    return '< 1 min';
  }
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (mins === 0) {
    return `${hours} hr`;
  }
  return `${hours} hr ${mins} min`;
}

export function getTravelModeLabel(mode: TravelRouteMode): string {
  switch (mode) {
    case 'WALKING':
      return 'Walking';
    case 'BICYCLING':
      return 'Cycling';
    case 'DRIVING':
    default:
      return 'Driving';
  }
}

export function toRoutesRestTravelMode(
  mode: TravelRouteMode
): 'DRIVE' | 'WALK' | 'BICYCLE' {
  switch (mode) {
    case 'WALKING':
      return 'WALK';
    case 'BICYCLING':
      return 'BICYCLE';
    case 'DRIVING':
    default:
      return 'DRIVE';
  }
}

export function toGoogleMapsUrlTravelMode(
  mode: TravelRouteMode
): 'driving' | 'walking' | 'bicycling' {
  switch (mode) {
    case 'WALKING':
      return 'walking';
    case 'BICYCLING':
      return 'bicycling';
    case 'DRIVING':
    default:
      return 'driving';
  }
}

/**
 * Builds an explicit Route Optimization proposal while strictly preserving the
 * first valid stop as origin and the last valid stop as destination.
 * Never mutates the input arrays.
 */
export function buildOptimizationProposal(params: {
  dayId: string;
  dayNumber: number;
  travelMode: TravelRouteMode;
  validStops: MapStop[];
  allDayActivities: Activity[];
  originalDistanceMeters: number | null;
  originalDurationSeconds: number | null;
  optimizedDistanceMeters: number | null;
  optimizedDurationSeconds: number | null;
  optimizedIntermediateIndices: number[];
}): OptimizationProposal {
  const {
    dayId,
    dayNumber,
    travelMode,
    validStops,
    allDayActivities,
    originalDistanceMeters,
    originalDurationSeconds,
    optimizedDistanceMeters,
    optimizedDurationSeconds,
    optimizedIntermediateIndices,
  } = params;

  const firstStop = validStops[0];
  const lastStop = validStops[validStops.length - 1];
  const intermediates = validStops.slice(1, -1);

  const validIndexSet = new Set<number>();
  const reorderedIntermediates: MapStop[] = [];

  for (const idx of optimizedIntermediateIndices) {
    if (
      Number.isInteger(idx) &&
      idx >= 0 &&
      idx < intermediates.length &&
      !validIndexSet.has(idx)
    ) {
      validIndexSet.add(idx);
      reorderedIntermediates.push(intermediates[idx]);
    }
  }

  // Append any missing intermediates defensively in original order
  intermediates.forEach((stop, idx) => {
    if (!validIndexSet.has(idx)) {
      reorderedIntermediates.push(stop);
    }
  });

  const optimizedStops: MapStop[] =
    validStops.length >= 3
      ? [firstStop, ...reorderedIntermediates, lastStop].map((stop, idx, arr) => ({
          ...stop,
          visitOrder: idx + 1,
          isDayStart: idx === 0,
          isDayEnd: idx === arr.length - 1,
        }))
      : validStops;

  const originalIds = validStops.map(s => s.activityId);
  const optimizedValidIds = optimizedStops.map(s => s.activityId);
  const orderChanged = originalIds.some((id, i) => id !== optimizedValidIds[i]);

  // Preserve any activities without valid coordinates at the end so nothing is dropped
  const validIdSet = new Set(optimizedValidIds);
  const unlocatedIds = allDayActivities
    .filter(act => !validIdSet.has(act.id))
    .map(act => act.id);

  const reorderedActivityIds = [...optimizedValidIds, ...unlocatedIds];

  const distanceSavedMeters =
    originalDistanceMeters !== null && optimizedDistanceMeters !== null
      ? originalDistanceMeters - optimizedDistanceMeters
      : null;

  const durationSavedSeconds =
    originalDurationSeconds !== null && optimizedDurationSeconds !== null
      ? originalDurationSeconds - optimizedDurationSeconds
      : null;

  return {
    dayId,
    dayNumber,
    travelMode,
    originalStops: validStops,
    optimizedStops,
    originalDistanceMeters,
    optimizedDistanceMeters,
    originalDurationSeconds,
    optimizedDurationSeconds,
    distanceSavedMeters,
    durationSavedSeconds,
    orderChanged,
    reorderedActivityIds,
  };
}

/**
 * Reorders a day's Activity[] according to an accepted OptimizationProposal.
 */
export function applyOptimizedActivityOrder(
  activities: Activity[],
  reorderedActivityIds: string[]
): Activity[] {
  const byId: Record<string, Activity> = {};
  for (const act of activities) {
    byId[act.id] = act;
  }

  const ordered: Activity[] = [];
  const seen = new Set<string>();

  for (const id of reorderedActivityIds) {
    if (byId[id] && !seen.has(id)) {
      seen.add(id);
      ordered.push(byId[id]);
    }
  }

  for (const act of activities) {
    if (!seen.has(act.id)) {
      ordered.push(act);
    }
  }

  return ordered.map((act, idx) => ({ ...act, sortOrder: idx }));
}

/**
 * Deterministic unique key identifying a specific consecutive route segment.
 */
export function buildSegmentKey(
  dayId: string,
  fromStopId: string,
  toStopId: string
): string {
  return `${dayId}:${fromStopId}->${toStopId}`;
}

/**
 * Determines whether a single route leg contains verified, calculated distance data.
 * Failed or unavailable legs are strictly excluded from all totals.
 */
export function isLegCalculated(leg: ComputedRouteLeg): boolean {
  if (leg.unavailable) return false;
  if (leg.status === 'unavailable' || leg.status === 'error') return false;
  return (
    typeof leg.distanceMeters === 'number' &&
    Number.isFinite(leg.distanceMeters) &&
    leg.distanceMeters >= 0
  );
}

/**
 * Computes authoritative daily totals STRICTLY by summing calculated segments.
 * Failed or unavailable segments are NEVER included in distance or duration totals.
 */
export function computeDayTotalsFromLegs(
  legs: ComputedRouteLeg[]
): DayLegTotals {
  let distanceSum = 0;
  let durationSum = 0;
  let hasDuration = false;
  let calculatedSegments = 0;
  let failedSegments = 0;

  for (const leg of legs) {
    if (isLegCalculated(leg)) {
      distanceSum += leg.distanceMeters as number;
      calculatedSegments += 1;
      if (
        typeof leg.durationSeconds === 'number' &&
        Number.isFinite(leg.durationSeconds) &&
        leg.durationSeconds >= 0
      ) {
        durationSum += leg.durationSeconds;
        hasDuration = true;
      }
    } else {
      failedSegments += 1;
    }
  }

  return {
    totalDistanceMeters: calculatedSegments > 0 ? distanceSum : null,
    totalDurationSeconds:
      calculatedSegments > 0 && hasDuration ? durationSum : null,
    calculatedSegments,
    failedSegments,
    totalSegments: legs.length,
    hasPartialFailure: calculatedSegments > 0 && failedSegments > 0,
  };
}

/**
 * Finds the verified route leg connecting two consecutive activities in a day.
 */
export function findLegForConsecutiveStops(
  dayRoute: ComputedDayRoute | undefined,
  fromStopId: string,
  toStopId: string
): ComputedRouteLeg | null {
  if (!dayRoute || !Array.isArray(dayRoute.legs) || dayRoute.legs.length === 0) {
    return null;
  }
  return (
    dayRoute.legs.find(
      leg => leg.fromStopId === fromStopId && leg.toStopId === toStopId
    ) || null
  );
}

/**
 * Single source of truth for day-wise and complete-trip route totals.
 *
 * Mathematical guarantees:
 * 1. Each day's distance/duration equals the exact sum of its calculated segments.
 * 2. Complete-trip distance/duration equals the exact sum of its daily totals
 *    (strictly zero double-counting).
 * 3. Unavailable/failed segments NEVER contribute to daily or trip totals.
 */
export function computeTripRouteBreakdown(
  days: MapDayGroup[],
  routesByDay: Record<string, ComputedDayRoute>,
  travelMode: TravelRouteMode
): TripRouteBreakdown {
  let totalDestinations = 0;
  let locatedDestinations = 0;
  let expectedSegments = 0;
  let calculatedSegments = 0;
  let failedSegments = 0;
  let tripDistanceAcc = 0;
  let tripDurationAcc = 0;
  let daysWithDistance = 0;
  let daysWithDuration = 0;
  let isLoading = false;
  let hasUnavailableOrPartialDay = false;

  const seenDayIds = new Set<string>();
  const dailySummaries: DailyRouteSummaryItem[] = [];

  for (const day of days) {
    // Guard against duplicate day IDs to guarantee zero double-counting
    if (seenDayIds.has(day.dayId)) continue;
    seenDayIds.add(day.dayId);

    totalDestinations += day.stops.length;
    locatedDestinations += day.validStops.length;
    const dayExpectedSegments = Math.max(0, day.stops.length - 1);
    const dayLocatedExpectedSegments = Math.max(0, day.validStops.length - 1);
    expectedSegments += dayExpectedSegments;

    const route = routesByDay[day.dayId];
    const status: DayRouteStatus =
      route?.status ||
      (day.stops.length === 0
        ? 'empty'
        : day.validStops.length < 2
        ? 'single_stop'
        : 'idle');

    if (status === 'loading') {
      isLoading = true;
    }

    let dayDistance: number | null = null;
    let dayDuration: number | null = null;
    let dayCalculated = 0;
    let dayFailed = 0;
    let dayHasPartialFailure = false;

    if (route && route.legs.length > 0) {
      const legTotals = computeDayTotalsFromLegs(route.legs);
      dayDistance = legTotals.totalDistanceMeters;
      dayDuration = legTotals.totalDurationSeconds;
      dayCalculated = legTotals.calculatedSegments;
      dayFailed = legTotals.failedSegments;
      dayHasPartialFailure = legTotals.hasPartialFailure;
    } else if (route && route.status === 'ready') {
      // Backwards compatibility when a day route has top-level metrics without legs
      if (
        typeof route.totalDistanceMeters === 'number' &&
        Number.isFinite(route.totalDistanceMeters) &&
        route.totalDistanceMeters >= 0
      ) {
        dayDistance = route.totalDistanceMeters;
        dayCalculated = dayLocatedExpectedSegments;
      }
      if (
        typeof route.totalDurationSeconds === 'number' &&
        Number.isFinite(route.totalDurationSeconds) &&
        route.totalDurationSeconds >= 0
      ) {
        dayDuration = route.totalDurationSeconds;
      }
    } else if (
      (status === 'unavailable' || status === 'error') &&
      dayLocatedExpectedSegments > 0
    ) {
      dayFailed = dayLocatedExpectedSegments;
    }

    // Account for unlocated stops that prevented expected segments from forming
    const missingFromUnlocated = Math.max(
      0,
      dayExpectedSegments - (dayCalculated + dayFailed)
    );
    if (status !== 'loading' && status !== 'idle' && missingFromUnlocated > 0) {
      dayFailed += missingFromUnlocated;
    }

    calculatedSegments += dayCalculated;
    failedSegments += dayFailed;

    if (dayDistance !== null) {
      tripDistanceAcc += dayDistance;
      daysWithDistance += 1;
    }
    if (dayDuration !== null) {
      tripDurationAcc += dayDuration;
      daysWithDuration += 1;
    }

    if (
      dayHasPartialFailure ||
      dayFailed > 0 ||
      ((status === 'unavailable' || status === 'error') &&
        dayLocatedExpectedSegments > 0)
    ) {
      hasUnavailableOrPartialDay = true;
    }

    dailySummaries.push({
      dayId: day.dayId,
      dayNumber: day.dayNumber,
      date: day.date,
      summary: day.summary,
      color: day.color,
      stopCount: day.stops.length,
      locatedStopCount: day.validStops.length,
      expectedSegments: dayExpectedSegments,
      calculatedSegments: dayCalculated,
      failedSegments: dayFailed,
      totalDistanceMeters: dayDistance,
      totalDurationSeconds: dayDuration,
      status,
      hasPartialFailure: dayHasPartialFailure,
    });
  }

  const unlocatedDestinations = totalDestinations - locatedDestinations;
  const hasAnyRoute = daysWithDistance > 0;
  const totalDistanceMeters = hasAnyRoute ? tripDistanceAcc : null;
  const totalDurationSeconds = daysWithDuration > 0 ? tripDurationAcc : null;
  const hasPartialData =
    hasAnyRoute &&
    (hasUnavailableOrPartialDay ||
      unlocatedDestinations > 0 ||
      (expectedSegments > 0 && calculatedSegments < expectedSegments));

  return {
    travelMode,
    totalDays: dailySummaries.length,
    totalDestinations,
    locatedDestinations,
    unlocatedDestinations,
    expectedSegments,
    calculatedSegments,
    failedSegments,
    totalDistanceMeters,
    totalDurationSeconds,
    hasAnyRoute,
    hasPartialData,
    isLoading,
    dailySummaries,
  };
}

/**
 * Updates the real Transportation Mode Breakdown cache without fabricating
 * uncalculated modes. Automatically clears snapshots when stops/order change.
 */
export function updateModeBreakdownCache(
  previous: Partial<Record<TravelRouteMode, ModeBreakdownSnapshot>>,
  signature: string,
  breakdown: TripRouteBreakdown
): Partial<Record<TravelRouteMode, ModeBreakdownSnapshot>> {
  const cleaned: Partial<Record<TravelRouteMode, ModeBreakdownSnapshot>> = {};
  for (const mode of ['DRIVING', 'WALKING', 'BICYCLING'] as TravelRouteMode[]) {
    const existing = previous[mode];
    if (existing && existing.signature === signature) {
      cleaned[mode] = existing;
    }
  }

  if (!breakdown.isLoading && breakdown.expectedSegments > 0 && breakdown.hasAnyRoute) {
    cleaned[breakdown.travelMode] = {
      travelMode: breakdown.travelMode,
      signature,
      totalDistanceMeters: breakdown.totalDistanceMeters,
      totalDurationSeconds: breakdown.totalDurationSeconds,
      calculatedSegments: breakdown.calculatedSegments,
      expectedSegments: breakdown.expectedSegments,
      failedSegments: breakdown.failedSegments,
      computedAt: Date.now(),
    };
  }

  return cleaned;
}

/**
 * Aggregates real route metrics for either a single selected day or the full trip.
 * Delegates strictly to computeTripRouteBreakdown for single-source-of-truth consistency.
 */
export function summarizeRoutes(
  days: MapDayGroup[],
  routesByDay: Record<string, ComputedDayRoute>,
  selectedDayId: string | 'all',
  travelMode: TravelRouteMode
): RouteSummaryMetrics {
  const scopedDays =
    selectedDayId === 'all'
      ? days
      : days.filter(d => d.dayId === selectedDayId);

  const breakdown = computeTripRouteBreakdown(
    scopedDays,
    routesByDay,
    travelMode
  );

  return {
    totalDestinations: breakdown.totalDestinations,
    locatedDestinations: breakdown.locatedDestinations,
    unlocatedDestinations: breakdown.unlocatedDestinations,
    totalDays: breakdown.totalDays,
    travelMode: breakdown.travelMode,
    totalDistanceMeters: breakdown.totalDistanceMeters,
    totalDurationSeconds: breakdown.totalDurationSeconds,
    expectedSegments: breakdown.expectedSegments,
    calculatedSegments: breakdown.calculatedSegments,
    failedSegments: breakdown.failedSegments,
    hasPartialData: breakdown.hasPartialData,
    hasAnyRoute: breakdown.hasAnyRoute,
    isLoading: breakdown.isLoading,
  };
}

/**
 * Formats a stop as a query string for Google Maps links:
 * prefers precise lat,lng when valid, otherwise falls back to cleaned query.
 */
function formatStopForMapsUrl(stop: MapStop, destinationFallback?: string): string {
  if (stop.hasValidCoords && stop.latitude !== null && stop.longitude !== null) {
    return `${stop.latitude.toFixed(6)},${stop.longitude.toFixed(6)}`;
  }
  return stop.searchQuery || stop.address || `${stop.activityName}${destinationFallback ? `, ${destinationFallback}` : ''}`;
}

export function buildPlaceMapsUrl(
  stop: MapStop,
  destinationFallback?: string
): string {
  const query = stop.hasValidCoords
    ? `${stop.activityName} (${stop.latitude!.toFixed(5)}, ${stop.longitude!.toFixed(5)})`
    : formatStopForMapsUrl(stop, destinationFallback);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    stop.hasValidCoords ? `${stop.latitude!.toFixed(6)},${stop.longitude!.toFixed(6)}` : query
  )}`;
}

export function buildLegDirectionsUrl(
  from: MapStop,
  to: MapStop,
  mode: TravelRouteMode,
  destinationFallback?: string
): string {
  const origin = encodeURIComponent(formatStopForMapsUrl(from, destinationFallback));
  const dest = encodeURIComponent(formatStopForMapsUrl(to, destinationFallback));
  const travelmode = toGoogleMapsUrlTravelMode(mode);
  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${dest}&travelmode=${travelmode}`;
}

export function buildMultiStopDirectionsUrl(
  stops: MapStop[],
  mode: TravelRouteMode,
  destinationFallback?: string
): string {
  if (stops.length === 0) {
    return destinationFallback
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destinationFallback)}`
      : 'https://www.google.com/maps';
  }
  if (stops.length === 1) {
    return buildPlaceMapsUrl(stops[0], destinationFallback);
  }

  const origin = encodeURIComponent(formatStopForMapsUrl(stops[0], destinationFallback));
  const destination = encodeURIComponent(
    formatStopForMapsUrl(stops[stops.length - 1], destinationFallback)
  );
  const travelmode = toGoogleMapsUrlTravelMode(mode);

  // Google Maps web URLs support up to 9 intermediate waypoints reliably
  const middle = stops.slice(1, -1).slice(0, 9);
  const waypointsParam =
    middle.length > 0
      ? `&waypoints=${encodeURIComponent(
          middle.map(s => formatStopForMapsUrl(s, destinationFallback)).join('|')
        )}`
      : '';

  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${waypointsParam}&travelmode=${travelmode}`;
}
