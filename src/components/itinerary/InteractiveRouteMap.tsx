import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  useMap,
  useMapsLibrary,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import { Activity, Trip } from '../../types/travel';
import {
  ComputedDayRoute,
  ComputedRouteLeg,
  MapDayGroup,
  MapStop,
  ModeBreakdownSnapshot,
  OptimizationProposal,
  ResolvedCoord,
  TravelRouteMode,
  TripRouteBreakdown,
  adaptTripToMapDays,
  applyOptimizedActivityOrder,
  buildDayStopsSignature,
  buildLegDirectionsUrl,
  buildMultiStopDirectionsUrl,
  buildOptimizationProposal,
  buildPlaceMapsUrl,
  buildSegmentKey,
  computeDayTotalsFromLegs,
  computeTripRouteBreakdown,
  formatRouteDistance,
  formatRouteDuration,
  getTravelModeLabel,
  isLegCalculated,
  summarizeRoutes,
  updateModeBreakdownCache,
} from '../../lib/route-map-logic';
import {
  clearMapsClientCache,
  computeMultiStopRoute,
  resolveStopCoordinates,
} from '../../lib/maps-client';
import { RouteOptimizationModal } from './RouteOptimizationModal';
import {
  AlertTriangle,
  Bike,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Crosshair,
  ExternalLink,
  Footprints,
  Layers,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Navigation,
  RefreshCw,
  Route,
  Sparkles,
  X,
} from 'lucide-react';

const ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
const DEFAULT_CENTER = { lat: 35.0116, lng: 135.7681 };

export interface InteractiveRouteMapProps {
  trip: Trip;
  selectedDayId?: string | 'all';
  onSelectDayId?: (dayId: string | 'all') => void;
  focusedActivityId?: string | null;
  onFocusActivity?: (activityId: string, dayId: string) => void;
  selectedSegmentKey?: string | null;
  onSelectSegmentKey?: (segmentKey: string | null) => void;
  travelMode?: TravelRouteMode;
  onTravelModeChange?: (mode: TravelRouteMode) => void;
  onRoutesUpdated?: (payload: {
    routesByDay: Record<string, ComputedDayRoute>;
    travelMode: TravelRouteMode;
    tripBreakdown: TripRouteBreakdown;
  }) => void;
  onApplyOptimizedOrder?: (dayId: string, reorderedActivities: Activity[]) => void;
  onCoordinatesResolved?: (
    dayId: string,
    activityId: string,
    coords: ResolvedCoord
  ) => void;
  compact?: boolean;
}

interface StopMarkerProps {
  stop: MapStop;
  dayColorHex: string;
  dayColorBorder: string;
  dayColorText: string;
  isSelected: boolean;
  segmentRole: 'start' | 'end' | null;
  isDimmed: boolean;
  showDayPrefix: boolean;
  destinationName: string;
  onSelect: (stop: MapStop) => void;
  onCloseInfo: () => void;
}

const StopAdvancedMarker: React.FC<StopMarkerProps> = ({
  stop,
  dayColorHex,
  dayColorBorder,
  dayColorText,
  isSelected,
  segmentRole,
  isDimmed,
  showDayPrefix,
  destinationName,
  onSelect,
  onCloseInfo,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  if (!stop.hasValidCoords || stop.latitude === null || stop.longitude === null) {
    return null;
  }

  const labelText = showDayPrefix
    ? `D${stop.dayNumber}.${stop.visitOrder}`
    : `${stop.visitOrder}`;

  const isHighlightedEndpoint = segmentRole !== null;
  const effectiveDimmed = isDimmed && !isHighlightedEndpoint && !isSelected;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: stop.latitude, lng: stop.longitude }}
        zIndex={
          isSelected
            ? 140
            : isHighlightedEndpoint
            ? 120
            : effectiveDimmed
            ? 5
            : 20 + stop.visitOrder
        }
        title={`Day ${stop.dayNumber} · Stop ${stop.visitOrder}: ${stop.activityName}`}
        onClick={() => onSelect(stop)}
      >
        <div
          className={`relative flex flex-col items-center transition-transform duration-150 ${
            isSelected || isHighlightedEndpoint ? 'scale-125' : 'hover:scale-110'
          }`}
          style={{ opacity: effectiveDimmed ? 0.38 : 1 }}
        >
          {segmentRole ? (
            <span
              className="mb-0.5 px-1.5 py-[1px] rounded text-[9px] font-extrabold uppercase tracking-wider shadow"
              style={{
                backgroundColor: '#ffd166',
                color: '#1a1405',
                border: '1px solid #ffffff',
              }}
            >
              {segmentRole === 'start' ? 'From' : 'To'}
            </span>
          ) : (
            (stop.isDayStart || stop.isDayEnd) &&
            !effectiveDimmed && (
              <span
                className="mb-0.5 px-1.5 py-[1px] rounded text-[9px] font-extrabold uppercase tracking-wider shadow"
                style={{
                  backgroundColor: '#0c120f',
                  color: dayColorHex,
                  border: `1px solid ${dayColorHex}`,
                }}
              >
                {stop.isDayStart ? 'Start' : 'End'}
              </span>
            )
          )}
          <div
            className="flex items-center justify-center rounded-full font-extrabold shadow-lg select-none"
            style={{
              minWidth: showDayPrefix ? 36 : 28,
              height: 28,
              padding: showDayPrefix ? '0 7px' : '0 4px',
              backgroundColor: isHighlightedEndpoint ? '#ffd166' : dayColorHex,
              color: isHighlightedEndpoint ? '#1a1405' : dayColorText,
              border: isHighlightedEndpoint
                ? '3px solid #ffffff'
                : isSelected
                ? '3px solid #ffffff'
                : `2px solid ${dayColorBorder}`,
              boxShadow: isHighlightedEndpoint
                ? '0 0 0 5px rgba(255,209,102,0.5), 0 6px 18px rgba(0,0,0,0.75)'
                : isSelected
                ? '0 0 0 4px rgba(82,183,136,0.45), 0 6px 16px rgba(0,0,0,0.65)'
                : '0 4px 10px rgba(0,0,0,0.55)',
              fontSize: showDayPrefix ? 10 : 12,
            }}
          >
            {labelText}
          </div>
          <div
            style={{
              width: 0,
              height: 0,
              borderLeft: '5px solid transparent',
              borderRight: '5px solid transparent',
              borderTop: `6px solid ${
                isHighlightedEndpoint || isSelected ? '#ffffff' : dayColorBorder
              }`,
              marginTop: -1,
            }}
          />
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={270}
          onCloseClick={onCloseInfo}
        >
          <div className="p-1 text-[#0f1713] space-y-1.5 font-sans">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                style={{
                  backgroundColor: dayColorHex,
                  color: dayColorText,
                }}
              >
                Day {stop.dayNumber} · Stop #{stop.visitOrder}
              </span>
              {stop.arrivalTime && (
                <span className="text-[10px] font-semibold text-[#3f5a4c]">
                  {stop.arrivalTime} – {stop.departureTime}
                </span>
              )}
            </div>
            <div className="text-sm font-bold text-[#0c120f] leading-snug">
              {stop.activityName}
            </div>
            <div className="text-[11px] text-[#3a4f43] leading-snug">
              {stop.address}
            </div>
            <div className="pt-1.5 border-t border-[#d8e3dc] flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-[#486656]">
                {stop.category}
              </span>
              <a
                href={buildPlaceMapsUrl(stop, destinationName)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-bold text-[#1f6b4b] hover:underline flex items-center gap-1"
              >
                <span>Open in Maps</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface ActiveSegmentSelection {
  segmentKey: string;
  day: MapDayGroup;
  leg: ComputedRouteLeg;
  fromStop: MapStop | null;
  toStop: MapStop | null;
}

interface MapCanvasControllerProps {
  mapDays: MapDayGroup[];
  selectedDayId: string | 'all';
  routesByDay: Record<string, ComputedDayRoute>;
  focusedStop: MapStop | null;
  activeSegment: ActiveSegmentSelection | null;
  recenterSignal: number;
  onLibrariesReady: (libs: {
    routesLib: google.maps.RoutesLibrary | null;
    placesLib: google.maps.PlacesLibrary | null;
  }) => void;
}

/**
 * Imperative bridge inside <GoogleMap> that manages:
 * 1. Reporting loaded modern libraries (`routes`, `places`) to parent without re-triggering fetches
 * 2. Rendering real `google.maps.Polyline` overlays stored strictly in `useRef` (including highlighted segment)
 * 3. Auto-fitting bounds when visible stops/day/selected segment change or when user clicks Recenter
 * 4. Smoothly panning to a focused stop when selected from the itinerary timeline
 */
const MapCanvasController: React.FC<MapCanvasControllerProps> = ({
  mapDays,
  selectedDayId,
  routesByDay,
  focusedStop,
  activeSegment,
  recenterSignal,
  onLibrariesReady,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const placesLib = useMapsLibrary('places');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const onLibrariesReadyRef = useRef(onLibrariesReady);
  onLibrariesReadyRef.current = onLibrariesReady;

  useEffect(() => {
    onLibrariesReadyRef.current({ routesLib, placesLib });
  }, [routesLib, placesLib]);

  const activeSegmentKey = activeSegment?.segmentKey ?? null;

  // Draw real Routes API polylines imperatively via useRef (NEVER useState)
  const routeVisualSignature = useMemo(() => {
    return mapDays
      .map(d => {
        const r = routesByDay[d.dayId];
        return `${d.dayId}:${r?.status || 'idle'}:${r?.path.length || 0}:${r?.legs.length || 0}:${r?.computedAt || 0}`;
      })
      .join('|');
  }, [mapDays, routesByDay]);

  useEffect(() => {
    if (!map) return;

    // Clear existing polylines
    polylinesRef.current.forEach(p => p.setMap(null));
    polylinesRef.current = [];

    const created: google.maps.Polyline[] = [];
    const hasHighlightedSegment = Boolean(activeSegmentKey);

    for (const day of mapDays) {
      const dayRoute = routesByDay[day.dayId];
      if (!dayRoute || dayRoute.status !== 'ready') {
        continue;
      }

      const isActiveDay =
        selectedDayId === 'all' || selectedDayId === day.dayId;

      // Prefer drawing leg-by-leg so partial-day routes never connect across unavailable gaps
      const drawableLegs = dayRoute.legs.filter(
        l => isLegCalculated(l) && l.path.length >= 2
      );

      if (drawableLegs.length > 0) {
        for (const leg of drawableLegs) {
          const segKey =
            leg.segmentKey ||
            buildSegmentKey(day.dayId, leg.fromStopId, leg.toStopId);
          const isThisHighlighted = activeSegmentKey === segKey;

          const baseOpacity = hasHighlightedSegment
            ? isThisHighlighted
              ? 1
              : 0.25
            : isActiveDay
            ? 0.95
            : 0.32;

          const casing = new google.maps.Polyline({
            path: leg.path,
            strokeColor: '#09110d',
            strokeOpacity: isThisHighlighted
              ? 0.85
              : hasHighlightedSegment
              ? 0.16
              : isActiveDay
              ? 0.65
              : 0.18,
            strokeWeight: isThisHighlighted ? 11 : isActiveDay ? 7 : 4,
            zIndex: isThisHighlighted ? 55 : isActiveDay ? 10 : 2,
            clickable: false,
            map,
          });

          const stroke = new google.maps.Polyline({
            path: leg.path,
            strokeColor: isThisHighlighted ? '#ffd166' : day.color.hex,
            strokeOpacity: baseOpacity,
            strokeWeight: isThisHighlighted ? 6 : isActiveDay ? 4.5 : 2.5,
            zIndex: isThisHighlighted ? 60 : isActiveDay ? 11 : 3,
            clickable: false,
            map,
          });

          created.push(casing, stroke);
        }
      } else if (dayRoute.path.length >= 2) {
        const casing = new google.maps.Polyline({
          path: dayRoute.path,
          strokeColor: '#09110d',
          strokeOpacity: hasHighlightedSegment
            ? 0.18
            : isActiveDay
            ? 0.65
            : 0.2,
          strokeWeight: isActiveDay ? 7 : 4,
          zIndex: isActiveDay ? 10 : 2,
          clickable: false,
          map,
        });

        const stroke = new google.maps.Polyline({
          path: dayRoute.path,
          strokeColor: day.color.hex,
          strokeOpacity: hasHighlightedSegment
            ? 0.25
            : isActiveDay
            ? 0.95
            : 0.35,
          strokeWeight: isActiveDay ? 4.5 : 2.5,
          zIndex: isActiveDay ? 11 : 3,
          clickable: false,
          map,
        });

        created.push(casing, stroke);
      }
    }

    polylinesRef.current = created;

    return () => {
      created.forEach(p => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, selectedDayId, activeSegmentKey, routeVisualSignature, mapDays, routesByDay]);

  // Auto-fit bounds when visible stops change or recenter is requested (skipped if a specific segment is active)
  const visibleStopsSignature = useMemo(() => {
    const scoped =
      selectedDayId === 'all'
        ? mapDays.flatMap(d => d.validStops)
        : mapDays
            .filter(d => d.dayId === selectedDayId)
            .flatMap(d => d.validStops);
    return buildDayStopsSignature(scoped);
  }, [mapDays, selectedDayId]);

  useEffect(() => {
    if (!map || activeSegmentKey) return;

    const scopedDays =
      selectedDayId === 'all'
        ? mapDays
        : mapDays.filter(d => d.dayId === selectedDayId);

    const points: Array<{ lat: number; lng: number }> = [];
    for (const day of scopedDays) {
      for (const stop of day.validStops) {
        if (stop.latitude !== null && stop.longitude !== null) {
          points.push({ lat: stop.latitude, lng: stop.longitude });
        }
      }
      const route = routesByDay[day.dayId];
      if (route?.status === 'ready' && route.path.length > 0) {
        const step = Math.max(1, Math.floor(route.path.length / 40));
        for (let i = 0; i < route.path.length; i += step) {
          points.push(route.path[i]);
        }
      }
    }

    if (points.length === 0) return;

    if (points.length === 1) {
      map.panTo(points[0]);
      map.setZoom(14);
      return;
    }

    const bounds = new google.maps.LatLngBounds();
    points.forEach(pt => bounds.extend(pt));
    map.fitBounds(bounds, { top: 64, right: 56, bottom: 56, left: 56 });
  }, [map, selectedDayId, visibleStopsSignature, recenterSignal, activeSegmentKey]);

  // Fit map bounds specifically around the highlighted segment when user clicks a route segment
  useEffect(() => {
    if (!map || !activeSegment) return;

    const points: Array<{ lat: number; lng: number }> = [];
    if (
      activeSegment.fromStop?.latitude !== null &&
      activeSegment.fromStop?.longitude !== null &&
      activeSegment.fromStop
    ) {
      points.push({
        lat: activeSegment.fromStop.latitude,
        lng: activeSegment.fromStop.longitude,
      });
    }
    if (
      activeSegment.toStop?.latitude !== null &&
      activeSegment.toStop?.longitude !== null &&
      activeSegment.toStop
    ) {
      points.push({
        lat: activeSegment.toStop.latitude,
        lng: activeSegment.toStop.longitude,
      });
    }
    if (activeSegment.leg.path.length > 0) {
      const step = Math.max(1, Math.floor(activeSegment.leg.path.length / 30));
      for (let i = 0; i < activeSegment.leg.path.length; i += step) {
        points.push(activeSegment.leg.path[i]);
      }
    }

    if (points.length >= 2) {
      const bounds = new google.maps.LatLngBounds();
      points.forEach(pt => bounds.extend(pt));
      map.fitBounds(bounds, { top: 76, right: 72, bottom: 72, left: 72 });
    } else if (points.length === 1) {
      map.panTo(points[0]);
      map.setZoom(14);
    }
  }, [map, activeSegmentKey, activeSegment]);

  // Smoothly focus selected marker when triggered from timeline or marker click
  const focusedLat = focusedStop?.latitude ?? null;
  const focusedLng = focusedStop?.longitude ?? null;
  const focusedId = focusedStop?.activityId ?? null;

  useEffect(() => {
    if (!map || !focusedId || focusedLat === null || focusedLng === null || activeSegmentKey) {
      return;
    }
    map.panTo({ lat: focusedLat, lng: focusedLng });
    const currentZoom = map.getZoom();
    if (typeof currentZoom === 'number' && currentZoom < 13) {
      map.setZoom(14);
    }
  }, [map, focusedId, focusedLat, focusedLng, activeSegmentKey]);

  return null;
};

export const InteractiveRouteMap: React.FC<InteractiveRouteMapProps> = ({
  trip,
  selectedDayId: controlledDayId,
  onSelectDayId,
  focusedActivityId,
  onFocusActivity,
  selectedSegmentKey: controlledSegmentKey,
  onSelectSegmentKey,
  travelMode: controlledTravelMode,
  onTravelModeChange,
  onRoutesUpdated,
  onApplyOptimizedOrder,
  onCoordinatesResolved,
  compact = false,
}) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

  const [internalDayId, setInternalDayId] = useState<string | 'all'>('all');
  const selectedDayId =
    controlledDayId !== undefined ? controlledDayId : internalDayId;

  const [internalSegmentKey, setInternalSegmentKey] = useState<string | null>(null);
  const selectedSegmentKey =
    controlledSegmentKey !== undefined
      ? controlledSegmentKey
      : internalSegmentKey;

  const setSelectedSegmentKey = useCallback(
    (next: string | null) => {
      if (onSelectSegmentKey) {
        onSelectSegmentKey(next);
      } else {
        setInternalSegmentKey(next);
      }
    },
    [onSelectSegmentKey]
  );

  const setSelectedDayId = useCallback(
    (next: string | 'all') => {
      // Clear segment highlight if switching to another day that doesn't contain it
      if (
        selectedSegmentKey &&
        next !== 'all' &&
        !selectedSegmentKey.startsWith(`${next}:`)
      ) {
        setSelectedSegmentKey(null);
      }
      if (onSelectDayId) {
        onSelectDayId(next);
      } else {
        setInternalDayId(next);
      }
    },
    [onSelectDayId, selectedSegmentKey, setSelectedSegmentKey]
  );

  const [internalTravelMode, setInternalTravelMode] =
    useState<TravelRouteMode>('DRIVING');
  const travelMode =
    controlledTravelMode !== undefined ? controlledTravelMode : internalTravelMode;

  const setTravelMode = useCallback(
    (next: TravelRouteMode) => {
      if (onTravelModeChange) {
        onTravelModeChange(next);
      } else {
        setInternalTravelMode(next);
      }
    },
    [onTravelModeChange]
  );

  const [resolvedCoords, setResolvedCoords] = useState<
    Record<string, ResolvedCoord>
  >({});
  const [geocodingStatus, setGeocodingStatus] = useState<
    'idle' | 'resolving' | 'done'
  >('idle');
  const [routesByDay, setRoutesByDay] = useState<
    Record<string, ComputedDayRoute>
  >({});
  const [modeSnapshots, setModeSnapshots] = useState<
    Partial<Record<TravelRouteMode, ModeBreakdownSnapshot>>
  >({});
  const [activeInfoStopId, setActiveInfoStopId] = useState<string | null>(null);
  const [expandedLegs, setExpandedLegs] = useState<Record<string, boolean>>({});
  const [isExpandedView, setIsExpandedView] = useState(false);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [retryToken, setRetryToken] = useState(0);

  // Route optimization state
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizeError, setOptimizeError] = useState<string | null>(null);
  const [optimizationProposal, setOptimizationProposal] =
    useState<OptimizationProposal | null>(null);

  // Modern Google Maps JS SDK libraries provided by <MapCanvasController>
  const [routesLib, setRoutesLib] = useState<google.maps.RoutesLibrary | null>(
    null
  );
  const [placesLib, setPlacesLib] = useState<google.maps.PlacesLibrary | null>(
    null
  );

  const handleLibrariesReady = useCallback(
    (libs: {
      routesLib: google.maps.RoutesLibrary | null;
      placesLib: google.maps.PlacesLibrary | null;
    }) => {
      setRoutesLib(prev => (prev === libs.routesLib ? prev : libs.routesLib));
      setPlacesLib(prev => (prev === libs.placesLib ? prev : libs.placesLib));
    },
    []
  );

  // Keep latest callbacks in refs to avoid putting callbacks into fetch useEffects
  const onCoordsResolvedRef = useRef(onCoordinatesResolved);
  onCoordsResolvedRef.current = onCoordinatesResolved;

  // Reset selected day if trip changes and current selectedDayId no longer exists
  useEffect(() => {
    if (
      selectedDayId !== 'all' &&
      !trip.itinerary.some(d => d.id === selectedDayId)
    ) {
      setSelectedDayId('all');
    }
  }, [trip.id, trip.itinerary, selectedDayId, setSelectedDayId]);

  // Adapt Trip into structured multi-day MapStop groups
  const mapDays = useMemo(
    () => adaptTripToMapDays(trip, resolvedCoords),
    [trip, resolvedCoords]
  );

  const allStops = useMemo(
    () => mapDays.flatMap(d => d.stops),
    [mapDays]
  );

  // Sync InfoWindow with externally focused itinerary activity
  useEffect(() => {
    if (focusedActivityId) {
      setActiveInfoStopId(focusedActivityId);
    }
  }, [focusedActivityId]);

  const focusedStop = useMemo(() => {
    const targetId = activeInfoStopId || focusedActivityId;
    if (!targetId) return null;
    return allStops.find(s => s.activityId === targetId) || null;
  }, [allStops, activeInfoStopId, focusedActivityId]);

  // Primitive signature for stops missing coordinates (triggers real geocoding cleanly)
  const missingStopsKey = useMemo(() => {
    return mapDays
      .flatMap(d => d.missingCoordStops)
      .map(s => `${s.dayId}:${s.activityId}:${s.searchQuery}`)
      .join('||');
  }, [mapDays]);

  const attemptedGeocodeKeysRef = useRef<Record<string, boolean>>({});
  const mapDaysRef = useRef(mapDays);
  mapDaysRef.current = mapDays;

  // Resolve missing activity coordinates via Places API (New) / Geocoding API
  useEffect(() => {
    if (!missingStopsKey) {
      setGeocodingStatus('done');
      return;
    }

    // Wait briefly for placesLib if API key is configured, or proceed via server proxy
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const currentDays = mapDaysRef.current;
      const missingStops = currentDays.flatMap(d => d.missingCoordStops);
      const pending = missingStops.filter(
        s => !attemptedGeocodeKeysRef.current[`${s.activityId}:${s.searchQuery}`]
      );

      if (pending.length === 0) {
        if (!cancelled) setGeocodingStatus('done');
        return;
      }

      if (!cancelled) setGeocodingStatus('resolving');

      // Use any already-valid stop as a geographic location bias for better accuracy
      const firstLocated = currentDays
        .flatMap(d => d.validStops)
        .find(s => s.latitude !== null && s.longitude !== null);
      const biasCenter =
        firstLocated && firstLocated.latitude !== null && firstLocated.longitude !== null
          ? { lat: firstLocated.latitude, lng: firstLocated.longitude }
          : null;

      const newlyResolved: Record<string, ResolvedCoord> = {};

      // Resolve sequentially in small batches of 3 to respect rate limits
      for (let i = 0; i < pending.length; i += 3) {
        if (cancelled) return;
        const batch = pending.slice(i, i + 3);
        const batchResults = await Promise.all(
          batch.map(async stop => {
            const attemptKey = `${stop.activityId}:${stop.searchQuery}`;
            attemptedGeocodeKeysRef.current[attemptKey] = true;
            const resolved = await resolveStopCoordinates({
              query: stop.searchQuery,
              placesLib,
              biasCenter,
            });
            return { stop, resolved };
          })
        );

        for (const { stop, resolved } of batchResults) {
          if (resolved) {
            newlyResolved[stop.activityId] = resolved;
            if (onCoordsResolvedRef.current) {
              onCoordsResolvedRef.current(stop.dayId, stop.activityId, resolved);
            }
          }
        }
      }

      if (!cancelled) {
        if (Object.keys(newlyResolved).length > 0) {
          setResolvedCoords(prev => ({ ...prev, ...newlyResolved }));
        }
        setGeocodingStatus('done');
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [missingStopsKey, placesLib, retryToken]);

  // Primitive signature for all days' located stops so route recalculations only fire on real changes
  const allDaysRoutingSignature = useMemo(() => {
    return mapDays
      .map(d => `${d.dayId}=${buildDayStopsSignature(d.validStops)}`)
      .join('||');
  }, [mapDays]);

  const lastComputedSignatureRef = useRef<Record<string, string>>({});

  // Debounced multi-day real route calculation via Google Routes API
  useEffect(() => {
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      const currentDays = mapDaysRef.current;

      // Immediately handle empty / single-stop days without network calls
      const immediateUpdates: Record<string, ComputedDayRoute> = {};
      const daysToFetch: MapDayGroup[] = [];

      for (const day of currentDays) {
        const sig = `${travelMode}:${retryToken}:${buildDayStopsSignature(day.validStops)}`;

        if (day.stops.length === 0) {
          immediateUpdates[day.dayId] = {
            dayId: day.dayId,
            dayNumber: day.dayNumber,
            travelMode,
            status: 'empty',
            totalDistanceMeters: null,
            totalDurationSeconds: null,
            path: [],
            legs: [],
            computedAt: Date.now(),
          };
          lastComputedSignatureRef.current[day.dayId] = sig;
          continue;
        }

        if (day.validStops.length < 2) {
          const dayHasPendingGeocode =
            day.missingCoordStops.length > 0 &&
            (geocodingStatus !== 'done' ||
              day.missingCoordStops.some(
                s => !attemptedGeocodeKeysRef.current[`${s.activityId}:${s.searchQuery}`]
              ));

          if (dayHasPendingGeocode) {
            immediateUpdates[day.dayId] = {
              dayId: day.dayId,
              dayNumber: day.dayNumber,
              travelMode,
              status: 'loading',
              totalDistanceMeters: null,
              totalDurationSeconds: null,
              path: [],
              legs: [],
              computedAt: Date.now(),
            };
            continue;
          }

          immediateUpdates[day.dayId] = {
            dayId: day.dayId,
            dayNumber: day.dayNumber,
            travelMode,
            status: day.validStops.length === 1 ? 'single_stop' : 'unavailable',
            totalDistanceMeters: null,
            totalDurationSeconds: null,
            path: [],
            legs: [],
            errorMessage:
              day.validStops.length === 1
                ? 'Only one located stop on this day — add another destination to plot a route.'
                : 'Destination coordinates could not be resolved for this day.',
            computedAt: Date.now(),
          };
          lastComputedSignatureRef.current[day.dayId] = sig;
          continue;
        }

        if (lastComputedSignatureRef.current[day.dayId] === sig) {
          continue;
        }

        daysToFetch.push(day);
        immediateUpdates[day.dayId] = {
          dayId: day.dayId,
          dayNumber: day.dayNumber,
          travelMode,
          status: 'loading',
          totalDistanceMeters: null,
          totalDurationSeconds: null,
          path: [],
          legs: [],
          computedAt: Date.now(),
        };
      }

      if (!cancelled && Object.keys(immediateUpdates).length > 0) {
        setRoutesByDay(prev => ({ ...prev, ...immediateUpdates }));
      }

      if (daysToFetch.length === 0) return;

      // Compute routes for each changed day (sequentially to stay gentle on rate limits)
      for (const day of daysToFetch) {
        if (cancelled) return;
        const sig = `${travelMode}:${retryToken}:${buildDayStopsSignature(day.validStops)}`;

        const output = await computeMultiStopRoute({
          stops: day.validStops,
          travelMode,
          routesLib,
          optimizeWaypointOrder: false,
          bypassCache: retryToken > 0,
        });

        if (cancelled) return;

        // Latch signature even on error so we NEVER auto-retry in a loop
        lastComputedSignatureRef.current[day.dayId] = sig;

        setRoutesByDay(prev => ({
          ...prev,
          [day.dayId]: {
            dayId: day.dayId,
            dayNumber: day.dayNumber,
            travelMode,
            status: output.status,
            totalDistanceMeters: output.totalDistanceMeters,
            totalDurationSeconds: output.totalDurationSeconds,
            path: output.path,
            legs: output.legs,
            errorMessage: output.errorMessage,
            computedAt: Date.now(),
          },
        }));
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [allDaysRoutingSignature, travelMode, routesLib, retryToken, geocodingStatus]);

  // Keep onRoutesUpdated callback in ref to prevent redundant effect loops
  const onRoutesUpdatedRef = useRef(onRoutesUpdated);
  onRoutesUpdatedRef.current = onRoutesUpdated;

  // Reset per-trip runtime caches cleanly whenever switching trips
  useEffect(() => {
    setRoutesByDay({});
    setResolvedCoords({});
    setModeSnapshots({});
    setActiveInfoStopId(null);
    lastComputedSignatureRef.current = {};
    attemptedGeocodeKeysRef.current = {};
  }, [trip.id]);

  // Scoped days for display in legs list and summary
  const scopedDays = useMemo(
    () =>
      selectedDayId === 'all'
        ? mapDays
        : mapDays.filter(d => d.dayId === selectedDayId),
    [mapDays, selectedDayId]
  );

  const selectedDayGroup = useMemo(
    () =>
      selectedDayId === 'all'
        ? null
        : mapDays.find(d => d.dayId === selectedDayId) || null,
    [mapDays, selectedDayId]
  );

  // Authoritative Complete Trip Breakdown (single source of truth across all days)
  const tripBreakdown = useMemo(
    () => computeTripRouteBreakdown(mapDays, routesByDay, travelMode),
    [mapDays, routesByDay, travelMode]
  );

  // Scoped Route Summary (delegates to computeTripRouteBreakdown for 100% consistency)
  const routeSummary = useMemo(
    () => summarizeRoutes(mapDays, routesByDay, selectedDayId, travelMode),
    [mapDays, routesByDay, selectedDayId, travelMode]
  );

  // Keep real Transportation Mode Breakdown snapshots updated without fabricating uncalculated modes
  useEffect(() => {
    setModeSnapshots(prev =>
      updateModeBreakdownCache(prev, allDaysRoutingSignature, tripBreakdown)
    );
  }, [allDaysRoutingSignature, tripBreakdown]);

  // Notify parent (e.g., ItineraryEditor) so timeline connectors & day headers use identical verified data
  useEffect(() => {
    if (onRoutesUpdatedRef.current) {
      onRoutesUpdatedRef.current({
        routesByDay,
        travelMode,
        tripBreakdown,
      });
    }
  }, [routesByDay, travelMode, tripBreakdown]);

  // Resolve currently selected segment for map polyline + start/end marker synchronization
  const activeSegment = useMemo<ActiveSegmentSelection | null>(() => {
    if (!selectedSegmentKey) return null;
    for (const day of mapDays) {
      const dayRoute = routesByDay[day.dayId];
      if (!dayRoute) continue;
      for (let idx = 0; idx < dayRoute.legs.length; idx++) {
        const leg = dayRoute.legs[idx];
        const segKey =
          leg.segmentKey ||
          buildSegmentKey(day.dayId, leg.fromStopId, leg.toStopId);
        if (segKey === selectedSegmentKey) {
          const fromStop =
            day.validStops.find(s => s.activityId === leg.fromStopId) ||
            day.stops.find(s => s.activityId === leg.fromStopId) ||
            day.validStops[idx] ||
            null;
          const toStop =
            day.validStops.find(s => s.activityId === leg.toStopId) ||
            day.stops.find(s => s.activityId === leg.toStopId) ||
            day.validStops[idx + 1] ||
            null;
          return { segmentKey: segKey, day, leg, fromStop, toStop };
        }
      }
    }
    return null;
  }, [selectedSegmentKey, mapDays, routesByDay]);

  const handleToggleSegment = useCallback(
    (segKey: string, dayId: string) => {
      if (selectedSegmentKey === segKey) {
        setSelectedSegmentKey(null);
      } else {
        setActiveInfoStopId(null);
        setSelectedSegmentKey(segKey);
        if (selectedDayId !== 'all' && selectedDayId !== dayId) {
          setSelectedDayId(dayId);
        }
      }
    },
    [selectedSegmentKey, setSelectedSegmentKey, selectedDayId, setSelectedDayId]
  );

  const hasAnyError = useMemo(
    () =>
      scopedDays.some(d => routesByDay[d.dayId]?.status === 'error'),
    [scopedDays, routesByDay]
  );

  // Initial map center from first located stop
  const initialCenter = useMemo(() => {
    const first = allStops.find(
      s => s.hasValidCoords && s.latitude !== null && s.longitude !== null
    );
    if (first && first.latitude !== null && first.longitude !== null) {
      return { lat: first.latitude, lng: first.longitude };
    }
    return DEFAULT_CENTER;
  }, [allStops]);

  const handleMarkerSelect = useCallback(
    (stop: MapStop) => {
      setActiveInfoStopId(stop.activityId);
      if (onFocusActivity) {
        onFocusActivity(stop.activityId, stop.dayId);
      }
    },
    [onFocusActivity]
  );

  const handleRetryAll = () => {
    clearMapsClientCache();
    attemptedGeocodeKeysRef.current = {};
    lastComputedSignatureRef.current = {};
    setOptimizeError(null);
    setRetryToken(t => t + 1);
  };

  // Optional Route Optimization (for single selected day with >= 3 located stops)
  const canOptimizeSelectedDay = Boolean(
    selectedDayGroup &&
      selectedDayGroup.validStops.length >= 3 &&
      onApplyOptimizedOrder
  );

  const handleOptimizeRoute = async () => {
    if (!selectedDayGroup || selectedDayGroup.validStops.length < 3) return;

    setIsOptimizing(true);
    setOptimizeError(null);

    try {
      const existingRoute = routesByDay[selectedDayGroup.dayId];
      const optimizedOutput = await computeMultiStopRoute({
        stops: selectedDayGroup.validStops,
        travelMode,
        routesLib,
        optimizeWaypointOrder: true,
      });

      if (optimizedOutput.status !== 'ready') {
        setOptimizeError(
          optimizedOutput.errorMessage ||
            'Could not compute an optimized route for these stops.'
        );
        return;
      }

      const sourceDay = trip.itinerary.find(
        d => d.id === selectedDayGroup.dayId
      );
      if (!sourceDay) return;

      const proposal = buildOptimizationProposal({
        dayId: selectedDayGroup.dayId,
        dayNumber: selectedDayGroup.dayNumber,
        travelMode,
        validStops: selectedDayGroup.validStops,
        allDayActivities: sourceDay.activities,
        originalDistanceMeters: existingRoute?.totalDistanceMeters ?? null,
        originalDurationSeconds: existingRoute?.totalDurationSeconds ?? null,
        optimizedDistanceMeters: optimizedOutput.totalDistanceMeters,
        optimizedDurationSeconds: optimizedOutput.totalDurationSeconds,
        optimizedIntermediateIndices:
          optimizedOutput.optimizedIntermediateIndices,
      });

      setOptimizationProposal(proposal);
    } catch {
      setOptimizeError('Unable to optimize route right now. Please retry.');
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleAcceptOptimization = () => {
    if (!optimizationProposal || !onApplyOptimizedOrder) return;
    const sourceDay = trip.itinerary.find(
      d => d.id === optimizationProposal.dayId
    );
    if (!sourceDay) return;

    const reordered = applyOptimizedActivityOrder(
      sourceDay.activities,
      optimizationProposal.reorderedActivityIds
    );
    onApplyOptimizedOrder(optimizationProposal.dayId, reordered);
    setOptimizationProposal(null);
  };

  const externalDirectionsUrl = useMemo(() => {
    const stopsForUrl =
      selectedDayGroup && selectedDayGroup.stops.length > 0
        ? selectedDayGroup.stops
        : allStops;
    return buildMultiStopDirectionsUrl(stopsForUrl, travelMode, trip.destination);
  }, [selectedDayGroup, allStops, travelMode, trip.destination]);

  const toggleLegSteps = (legKey: string) => {
    setExpandedLegs(prev => ({ ...prev, [legKey]: !prev[legKey] }));
  };

  const mapContainerHeightClass = isExpandedView
    ? 'h-[72vh] min-h-[460px]'
    : compact
    ? 'h-[360px] sm:h-[420px]'
    : 'h-[440px] lg:h-[540px]';

  const wrapperClasses = isExpandedView
    ? 'fixed inset-0 z-40 bg-[#0c120f] p-4 sm:p-6 overflow-y-auto space-y-4'
    : 'space-y-4';

  return (
    <div className={wrapperClasses} data-testid="interactive-route-map">
      {/* Top Control Header */}
      <div className="p-4 sm:p-5 bg-[#14201a] border border-[#2b4437] rounded-2xl shadow-lg space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Compass className="w-5 h-5 text-[#52b788] shrink-0" />
              <h3 className="text-sm sm:text-base font-bold text-white">
                Interactive Multi-Day Route Map & Navigation
              </h3>
              {(routeSummary.isLoading || geocodingStatus === 'resolving') && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#1a2e24] border border-[#2e4d3d] text-[#8ad8b1]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>
                    {geocodingStatus === 'resolving'
                      ? 'Locating stops...'
                      : 'Calculating routes...'}
                  </span>
                </span>
              )}
            </div>
            <p className="text-xs text-[#8ca395] mt-0.5">
              Real road, walking, and cycling directions synchronized with your{' '}
              {trip.destination} itinerary.
            </p>
          </div>

          {/* Transport Mode Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center p-1 rounded-xl bg-[#0e1713] border border-[#253a2f]"
              role="group"
              aria-label="Transportation Mode"
            >
              {(
                [
                  { id: 'DRIVING', label: 'Driving', Icon: Car },
                  { id: 'WALKING', label: 'Walking', Icon: Footprints },
                  { id: 'BICYCLING', label: 'Cycling', Icon: Bike },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = travelMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTravelMode(id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#52b788] text-[#0c1610] shadow-sm'
                        : 'text-[#9bb3a5] hover:text-white hover:bg-[#182820]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Expand / Collapse Map Button */}
            <button
              type="button"
              onClick={() => setIsExpandedView(v => !v)}
              aria-label={isExpandedView ? 'Exit fullscreen map' : 'Expand map'}
              className="px-2.5 py-1.5 rounded-xl bg-[#192921] hover:bg-[#233a2f] border border-[#2e493b] text-xs font-semibold text-[#cde0d5] flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {isExpandedView ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Exit Fullscreen</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Expand</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Multi-Day Selector Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#22362b]">
          <div
            className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full"
            role="tablist"
            aria-label="Route Map Day Filter"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedDayId === 'all'}
              onClick={() => setSelectedDayId('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer border ${
                selectedDayId === 'all'
                  ? 'bg-[#213c2e] border-[#52b788] text-white shadow'
                  : 'bg-[#101915] border-[#24382d] text-[#9ab0a3] hover:bg-[#17261f] hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-[#52b788]" />
              <span>All Days ({mapDays.length})</span>
            </button>

            {mapDays.map(day => {
              const isSelected = selectedDayId === day.dayId;
              return (
                <button
                  key={day.dayId}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedDayId(day.dayId)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer border ${
                    isSelected
                      ? 'bg-[#213c2e] text-white shadow'
                      : 'bg-[#101915] border-[#24382d] text-[#9ab0a3] hover:bg-[#17261f] hover:text-white'
                  }`}
                  style={
                    isSelected
                      ? { borderColor: day.color.hex }
                      : undefined
                  }
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: day.color.hex }}
                  />
                  <span>Day {day.dayNumber}</span>
                  <span className="text-[10px] opacity-75">
                    ({day.stops.length})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Action Buttons: Optimize Route, Recenter, Open in Google Maps */}
          <div className="flex flex-wrap items-center gap-2">
            {onApplyOptimizedOrder && (
              <button
                type="button"
                onClick={handleOptimizeRoute}
                disabled={!canOptimizeSelectedDay || isOptimizing}
                title={
                  selectedDayId === 'all'
                    ? 'Select a specific day with 3+ stops to optimize its visiting order'
                    : selectedDayGroup && selectedDayGroup.validStops.length < 3
                    ? 'At least 3 located stops are needed to optimize stop order'
                    : 'Find the most efficient visiting order while keeping start and end fixed'
                }
                className="px-3 py-1.5 rounded-lg bg-[#20382b] hover:bg-[#2a4a39] disabled:opacity-45 disabled:cursor-not-allowed border border-[#52b788]/60 text-xs font-bold text-[#a9e8c6] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {isOptimizing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[#ffd166]" />
                )}
                <span>
                  {isOptimizing ? 'Optimizing...' : 'Optimize Route'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setRecenterSignal(s => s + 1)}
              className="px-2.5 py-1.5 rounded-lg bg-[#192820] hover:bg-[#22372c] border border-[#2c4437] text-xs font-semibold text-[#c0d4c8] flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Fit all visible route stops inside the map view"
            >
              <Crosshair className="w-3.5 h-3.5 text-[#52b788]" />
              <span>Recenter</span>
            </button>

            <a
              href={externalDirectionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#2e5d4b] hover:bg-[#3a735e] text-xs font-semibold text-white flex items-center gap-1.5 transition-colors"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>Open in Google Maps</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Optimization Error Notice if any */}
        {optimizeError && (
          <div className="p-2.5 rounded-xl bg-[#321b1b] border border-[#6e2d2d] text-xs text-[#ffb8b8] flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#ff8888]" />
              <span>{optimizeError}</span>
            </span>
            <button
              type="button"
              onClick={() => setOptimizeError(null)}
              className="text-[11px] font-semibold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Route Summary KPI Strip (Scoped to All Days or Active Day) */}
      <div
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"
        data-testid="route-summary-panel"
      >
        <div className="p-3.5 rounded-xl bg-[#14201a] border border-[#273e32]">
          <div className="text-[10px] uppercase tracking-wider text-[#7e9a8b] font-semibold">
            Destinations
          </div>
          <div className="text-base sm:text-lg font-serif font-bold text-white mt-0.5">
            {routeSummary.totalDestinations}{' '}
            <span className="text-xs font-sans font-normal text-[#8ea598]">
              stops
            </span>
          </div>
          {routeSummary.unlocatedDestinations > 0 && (
            <div className="text-[10px] text-[#ffd166] mt-0.5">
              {routeSummary.locatedDestinations} located on map
            </div>
          )}
        </div>

        <div className="p-3.5 rounded-xl bg-[#14201a] border border-[#273e32]">
          <div className="text-[10px] uppercase tracking-wider text-[#7e9a8b] font-semibold">
            {selectedDayId === 'all' ? 'Total Trip Distance' : 'Day Total Distance'}
          </div>
          <div
            className="text-base sm:text-lg font-serif font-bold text-[#52b788] mt-0.5"
            data-testid="summary-total-distance"
          >
            {routeSummary.isLoading
              ? 'Calculating...'
              : formatRouteDistance(routeSummary.totalDistanceMeters)}
          </div>
          {routeSummary.hasPartialData && (
            <div className="text-[10px] text-[#ffd166] mt-0.5">
              Verified segments only ({routeSummary.failedSegments} unavailable)
            </div>
          )}
        </div>

        <div className="p-3.5 rounded-xl bg-[#14201a] border border-[#273e32]">
          <div className="text-[10px] uppercase tracking-wider text-[#7e9a8b] font-semibold">
            {selectedDayId === 'all' ? 'Total Travel Time' : 'Day Travel Time'}
          </div>
          <div
            className="text-base sm:text-lg font-serif font-bold text-[#ffd166] mt-0.5"
            data-testid="summary-total-duration"
          >
            {routeSummary.isLoading
              ? 'Calculating...'
              : formatRouteDuration(routeSummary.totalDurationSeconds)}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#14201a] border border-[#273e32]">
          <div className="text-[10px] uppercase tracking-wider text-[#7e9a8b] font-semibold">
            Calculated Segments
          </div>
          <div
            className="text-base sm:text-lg font-serif font-bold text-white mt-0.5"
            data-testid="summary-segment-count"
          >
            {routeSummary.calculatedSegments}
            <span className="text-xs font-sans font-normal text-[#8ea598]">
              {' '}
              / {routeSummary.expectedSegments}
            </span>
          </div>
          <div className="text-[10px] text-[#84a091] mt-0.5">
            {selectedDayId === 'all'
              ? `Across ${routeSummary.totalDays} ${routeSummary.totalDays === 1 ? 'Day' : 'Days'}`
              : `Day ${selectedDayGroup?.dayNumber || 1} route`}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#14201a] border border-[#273e32] col-span-2 sm:col-span-1">
          <div className="text-[10px] uppercase tracking-wider text-[#7e9a8b] font-semibold">
            Travel Mode
          </div>
          <div className="text-base sm:text-lg font-serif font-bold text-white mt-0.5">
            {getTravelModeLabel(travelMode)}
          </div>
          <div className="text-[10px] text-[#84a091] mt-0.5">
            Real road / path routing
          </div>
        </div>
      </div>

      {/* Complete Trip Route Intelligence Summary: Daily Summaries + Transport Mode Breakdown */}
      {tripBreakdown.totalDays > 0 && (
        <div
          className="p-4 sm:p-5 rounded-2xl bg-[#131e18] border border-[#273f33] space-y-4"
          data-testid="complete-trip-route-summary"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#21352b]">
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                <Route className="w-4 h-4 text-[#52b788]" />
                <span>Complete Trip Route Summary ({tripBreakdown.totalDays} Days)</span>
              </h4>
              <p className="text-[11px] text-[#85a092] mt-0.5">
                Every daily total equals the exact sum of its calculated segments; trip totals sum each day once with zero double-counting.
              </p>
            </div>
            <div
              className="flex flex-wrap items-center gap-2 text-xs bg-[#0f1713] border border-[#243b2f] px-3 py-1.5 rounded-xl"
              data-testid="complete-trip-verified-totals"
            >
              <span className="text-[#8ba497]">Trip Total:</span>
              <span className="font-bold text-[#52b788]">
                {tripBreakdown.isLoading
                  ? 'Calculating...'
                  : formatRouteDistance(tripBreakdown.totalDistanceMeters)}
              </span>
              <span className="text-[#4a6658]">·</span>
              <span className="font-bold text-[#ffd166]">
                {tripBreakdown.isLoading
                  ? 'Calculating...'
                  : formatRouteDuration(tripBreakdown.totalDurationSeconds)}
              </span>
              <span className="text-[#4a6658]">·</span>
              <span className="text-[#c7ddd1] font-semibold">
                {tripBreakdown.totalDestinations} destinations
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {/* Daily Route Summaries Grid */}
            <div className="xl:col-span-2 space-y-2" data-testid="daily-route-summaries">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#7e9a8b]">
                Daily Route Summaries (Click any day to focus map & breakdown)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {tripBreakdown.dailySummaries.map(daySum => {
                  const isActive = selectedDayId === daySum.dayId;
                  return (
                    <button
                      key={`sum-${daySum.dayId}`}
                      type="button"
                      onClick={() =>
                        setSelectedDayId(isActive ? 'all' : daySum.dayId)
                      }
                      data-testid={`daily-summary-day-${daySum.dayNumber}`}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[#1c3327] border-[#52b788] shadow'
                          : 'bg-[#0f1814] border-[#22352b] hover:bg-[#16251d] hover:border-[#345444]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: daySum.color.hex }}
                          />
                          <span className="text-xs font-bold text-white">
                            Day {daySum.dayNumber}
                          </span>
                        </div>
                        <span className="text-[10px] text-[#8ba596]">
                          {daySum.stopCount} stops
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-baseline justify-between gap-2 text-xs">
                        {daySum.status === 'loading' ? (
                          <span className="text-[#8ad8b1] text-[11px] flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Calculating...
                          </span>
                        ) : daySum.status === 'single_stop' ||
                          daySum.status === 'empty' ? (
                          <span className="text-[11px] text-[#7c9789]">
                            {daySum.stopCount === 1
                              ? 'Single destination'
                              : 'No stops'}
                          </span>
                        ) : daySum.totalDistanceMeters !== null ? (
                          <>
                            <span className="font-bold text-[#52b788]">
                              {formatRouteDistance(daySum.totalDistanceMeters)}
                            </span>
                            <span className="font-semibold text-[#ffd166]">
                              {formatRouteDuration(daySum.totalDurationSeconds)}
                            </span>
                          </>
                        ) : (
                          <span className="text-[11px] text-[#ffb899] font-medium">
                            Route unavailable
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[10px] text-[#7b9687] flex items-center justify-between gap-1">
                        <span>
                          {daySum.calculatedSegments}/{daySum.expectedSegments} segments
                        </span>
                        {daySum.failedSegments > 0 && (
                          <span className="text-[#ffd166]">
                            {daySum.failedSegments} unavail.
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Transportation Mode Breakdown (Strictly Real Calculated Data Only) */}
            <div className="space-y-2" data-testid="transport-mode-breakdown">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#7e9a8b]">
                Transportation Mode Breakdown
              </div>
              <div className="space-y-2">
                {(
                  [
                    { id: 'DRIVING', label: 'Driving', Icon: Car },
                    { id: 'WALKING', label: 'Walking', Icon: Footprints },
                    { id: 'BICYCLING', label: 'Cycling', Icon: Bike },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const isCurrent = travelMode === id;
                  const snap = modeSnapshots[id];
                  const isComputingThis = isCurrent && tripBreakdown.isLoading;

                  return (
                    <button
                      key={`mode-snap-${id}`}
                      type="button"
                      onClick={() => setTravelMode(id)}
                      data-testid={`mode-breakdown-${id.toLowerCase()}`}
                      className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                        isCurrent
                          ? 'bg-[#1b3126] border-[#52b788]'
                          : 'bg-[#0f1814] border-[#22352b] hover:bg-[#16241d]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`p-1.5 rounded-lg ${
                            isCurrent
                              ? 'bg-[#52b788] text-[#0c1610]'
                              : 'bg-[#182720] text-[#96b2a3]'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white flex items-center gap-1.5">
                            <span>{label}</span>
                            {isCurrent && (
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-[#52b788]/20 text-[#9be0bc] font-semibold">
                                Active
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#7e9a8b]">
                            {isComputingThis
                              ? 'Calculating real routes...'
                              : snap
                              ? `${snap.calculatedSegments}/${snap.expectedSegments} segments verified`
                              : 'Click to calculate real routes'}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        {isComputingThis ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#52b788]" />
                        ) : snap ? (
                          <>
                            <div className="text-xs font-bold text-[#52b788]">
                              {formatRouteDistance(snap.totalDistanceMeters)}
                            </div>
                            <div className="text-[10px] font-semibold text-[#ffd166]">
                              {formatRouteDuration(snap.totalDurationSeconds)}
                            </div>
                          </>
                        ) : (
                          <span className="text-[10px] font-semibold text-[#89a696] px-2 py-0.5 rounded bg-[#182820] border border-[#2a4236]">
                            Calculate
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Active Selected Route Segment Highlight Bar (synchronized with Map) */}
      {activeSegment && (
        <div
          className="p-3.5 sm:p-4 rounded-2xl bg-[#1e2e24] border-2 border-[#ffd166] shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-3"
          data-testid="active-segment-banner"
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="px-2 py-0.5 rounded-md bg-[#ffd166] text-[#1a1405] font-extrabold uppercase tracking-wider">
                Highlighted Route Segment
              </span>
              <span className="text-[#c5dcd0] font-semibold">
                Day {activeSegment.day.dayNumber} · Stop #
                {activeSegment.fromStop?.visitOrder ?? activeSegment.leg.legIndex + 1} → Stop #
                {activeSegment.toStop?.visitOrder ?? activeSegment.leg.legIndex + 2}
              </span>
            </div>
            <div className="text-xs sm:text-sm font-bold text-white flex flex-wrap items-center gap-1.5">
              <span>{activeSegment.leg.fromName}</span>
              <span className="text-[#ffd166]">→</span>
              <span>{activeSegment.leg.toName}</span>
            </div>
            <div className="text-xs flex flex-wrap items-center gap-2.5 text-[#a7c2b3]">
              {isLegCalculated(activeSegment.leg) ? (
                <>
                  <span className="font-bold text-[#52b788] inline-flex items-center gap-1">
                    <Route className="w-3.5 h-3.5" />
                    {formatRouteDistance(activeSegment.leg.distanceMeters)}
                  </span>
                  <span>·</span>
                  <span className="font-bold text-[#ffd166] inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {formatRouteDuration(activeSegment.leg.durationSeconds)}
                  </span>
                  <span>·</span>
                  <span>{getTravelModeLabel(travelMode)}</span>
                </>
              ) : (
                <span className="text-[#ffb899] font-semibold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#ffd166]" />
                  Route unavailable for {getTravelModeLabel(travelMode)} (excluded from totals)
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeSegment.fromStop && activeSegment.toStop && (
              <a
                href={buildLegDirectionsUrl(
                  activeSegment.fromStop,
                  activeSegment.toStop,
                  travelMode,
                  trip.destination
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#52b788] hover:bg-[#65ca9b] text-[#0c1610] text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Open Directions in Google Maps</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setSelectedSegmentKey(null)}
              className="px-2.5 py-1.5 rounded-lg bg-[#13211a] hover:bg-[#1a2e24] border border-[#355645] text-xs font-semibold text-[#cde0d5] flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Show Full Route</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Interactive Map Container */}
      <div className="relative rounded-2xl overflow-hidden border border-[#2b4437] bg-[#0f1713] shadow-2xl">
        {!apiKey ? (
          <div className="h-[360px] flex flex-col items-center justify-center p-6 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-[#ffd166]" />
            <div className="text-sm font-bold text-white">
              Interactive Google Map API Key Not Configured
            </div>
            <p className="text-xs text-[#90a89b] max-w-md">
              Set <code className="px-1.5 py-0.5 rounded bg-[#1a2921] text-[#52b788]">VITE_GOOGLE_MAPS_API_KEY</code> to render live interactive Google Maps and road-level directions. You can still launch your full multi-stop itinerary directly in Google Maps.
            </p>
            <a
              href={externalDirectionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-lg bg-[#52b788] text-[#0c1610] text-xs font-bold flex items-center gap-1.5"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>Open Route in Google Maps</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        ) : allStops.length === 0 ? (
          <div className="h-[340px] flex flex-col items-center justify-center p-6 text-center space-y-2">
            <MapPin className="w-8 h-8 text-[#52b788] opacity-70" />
            <div className="text-sm font-bold text-white">
              No Stops Planned Yet
            </div>
            <p className="text-xs text-[#8fa699] max-w-sm">
              Add activities to your itinerary days to visualize numbered markers and road routes on the map.
            </p>
          </div>
        ) : (
          <div
            className={`w-full relative ${mapContainerHeightClass}`}
            data-testid="google-map-canvas"
            data-highlighted-segment={activeSegment?.segmentKey || ''}
          >
            <APIProvider
              apiKey={apiKey}
              libraries={['marker', 'routes', 'places']}
              language="en"
            >
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={initialCenter}
                defaultZoom={12}
                gestureHandling="greedy"
                mapTypeControl={true}
                streetViewControl={false}
                fullscreenControl={false}
                zoomControl={true}
                internalUsageAttributionIds={[ATTRIBUTION_ID]}
                style={{ width: '100%', height: '100%' }}
              >
                <MapCanvasController
                  mapDays={mapDays}
                  selectedDayId={selectedDayId}
                  routesByDay={routesByDay}
                  focusedStop={focusedStop}
                  activeSegment={activeSegment}
                  recenterSignal={recenterSignal}
                  onLibrariesReady={handleLibrariesReady}
                />

                {mapDays.map(day => {
                  const isDayDimmed =
                    selectedDayId !== 'all' && selectedDayId !== day.dayId;
                  return day.validStops.map(stop => {
                    const segmentRole: 'start' | 'end' | null =
                      activeSegment && activeSegment.day.dayId === day.dayId
                        ? activeSegment.leg.fromStopId === stop.activityId
                          ? 'start'
                          : activeSegment.leg.toStopId === stop.activityId
                          ? 'end'
                          : null
                        : null;
                    const isDimmed =
                      isDayDimmed ||
                      (Boolean(activeSegment) && segmentRole === null);

                    return (
                      <StopAdvancedMarker
                        key={stop.activityId}
                        stop={stop}
                        dayColorHex={day.color.hex}
                        dayColorBorder={day.color.border}
                        dayColorText={day.color.text}
                        isSelected={activeInfoStopId === stop.activityId}
                        segmentRole={segmentRole}
                        isDimmed={isDimmed}
                        showDayPrefix={selectedDayId === 'all' && mapDays.length > 1}
                        destinationName={trip.destination}
                        onSelect={handleMarkerSelect}
                        onCloseInfo={() => setActiveInfoStopId(null)}
                      />
                    );
                  });
                })}
              </GoogleMap>
            </APIProvider>

            {/* Error Retry Overlay Bar (non-blocking) */}
            {hasAnyError && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 px-3.5 py-2 rounded-xl bg-[#2f1616]/95 border border-[#7c3232] text-xs text-[#ffd2d2] shadow-xl flex items-center gap-3">
                <AlertTriangle className="w-4 h-4 text-[#ff8a8a] shrink-0" />
                <span>Some route directions could not be calculated.</span>
                <button
                  type="button"
                  onClick={handleRetryAll}
                  className="px-2.5 py-1 rounded-md bg-[#52b788] text-[#0c1610] font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Dedicated Map Legend Footer Bar (never obstructs Google Maps attribution or map controls) */}
        {mapDays.length > 0 && (
          <div
            className="px-4 py-2.5 bg-[#101915] border-t border-[#24392e] flex flex-wrap items-center justify-between gap-2 text-[11px]"
            data-testid="map-legend"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[#c7dcd0] text-[10px] uppercase tracking-wider">
                Route Legend
              </span>
              <span className="text-[#5d776a]">·</span>
              {mapDays.map(day => {
                const active =
                  selectedDayId === 'all' || selectedDayId === day.dayId;
                return (
                  <button
                    key={`leg-${day.dayId}`}
                    type="button"
                    onClick={() =>
                      setSelectedDayId(
                        selectedDayId === day.dayId ? 'all' : day.dayId
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-semibold transition-opacity cursor-pointer ${
                      active
                        ? 'bg-[#16251e] border-[#314f3f] text-white opacity-100'
                        : 'bg-[#0e1612] border-[#213329] text-[#8ba194] opacity-55 hover:opacity-90'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: day.color.hex }}
                    />
                    <span>Day {day.dayNumber}</span>
                  </button>
                );
              })}
            </div>
            <div className="text-[10px] text-[#7f988b] flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <span className="px-1 py-0 rounded bg-[#ffd166] text-[#1a1405] font-bold text-[9px]">
                  FROM / TO
                </span>
                <span>Click any route segment below to highlight its path on the map</span>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Day-Wise Route Breakdown: Every Consecutive Segment, Daily Totals & Directions */}
      <div className="space-y-4" data-testid="day-wise-route-breakdown">
        {scopedDays.map(day => {
          const dayRoute = routesByDay[day.dayId];
          const daySummaryRow = tripBreakdown.dailySummaries.find(
            d => d.dayId === day.dayId
          );
          const dayTotals = dayRoute?.legs?.length
            ? computeDayTotalsFromLegs(dayRoute.legs)
            : null;
          const dayDirectionsUrl = buildMultiStopDirectionsUrl(
            day.stops,
            travelMode,
            trip.destination
          );

          return (
            <div
              key={`panel-${day.dayId}`}
              data-testid={`day-route-card-${day.dayNumber}`}
              className="p-4 sm:p-5 rounded-2xl bg-[#14201a] border border-[#2b4437] space-y-3"
            >
              {/* Day Route Panel Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#22362b]">
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: day.color.hex }}
                  />
                  <div>
                    <h4 className="text-sm font-bold text-white">
                      <span>Day {day.dayNumber}: {day.date}</span>
                      <span className="font-normal text-[#8ca395] ml-1.5 text-xs">
                        — {day.summary}
                      </span>
                    </h4>
                    <div className="text-[11px] text-[#8ba596] flex flex-wrap items-center gap-2 mt-0.5">
                      <span>{day.stops.length} stops</span>
                      {daySummaryRow && daySummaryRow.expectedSegments > 0 && (
                        <>
                          <span>·</span>
                          <span>
                            {daySummaryRow.calculatedSegments}/
                            {daySummaryRow.expectedSegments} segments
                          </span>
                        </>
                      )}
                      {dayRoute?.status === 'ready' && (
                        <>
                          <span>·</span>
                          <span
                            className="text-[#52b788] font-semibold"
                            data-testid={`day-${day.dayNumber}-total-distance`}
                          >
                            Daily Total:{' '}
                            {formatRouteDistance(
                              dayTotals?.totalDistanceMeters ??
                                dayRoute.totalDistanceMeters
                            )}
                          </span>
                          <span>·</span>
                          <span
                            className="text-[#ffd166] font-semibold"
                            data-testid={`day-${day.dayNumber}-total-duration`}
                          >
                            {formatRouteDuration(
                              dayTotals?.totalDurationSeconds ??
                                dayRoute.totalDurationSeconds
                            )}
                          </span>
                          <span>({getTravelModeLabel(travelMode)})</span>
                        </>
                      )}
                      {dayRoute?.status === 'loading' && (
                        <span className="text-[#8ad8b1] inline-flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Computing real segment routes...
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {selectedDayId !== day.dayId && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDayId(day.dayId);
                      }}
                      className="text-[11px] px-2.5 py-1 rounded-lg bg-[#192b22] hover:bg-[#223b2f] border border-[#2d4c3c] text-[#9de0bd] font-semibold transition-colors cursor-pointer"
                    >
                      Focus Day {day.dayNumber}
                    </button>
                  )}
                  <a
                    href={dayDirectionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-[#1a2c23] hover:bg-[#243d30] border border-[#2f4d3d] text-[#d6e6dd] font-semibold flex items-center gap-1 transition-colors"
                  >
                    <span>Day {day.dayNumber} Maps</span>
                    <ExternalLink className="w-3 h-3 text-[#52b788]" />
                  </a>
                </div>
              </div>

              {/* Day Route Status / Consecutive Segments */}
              {day.stops.length === 0 ? (
                <div className="text-xs text-[#88a093] py-2">
                  No activities scheduled on Day {day.dayNumber}.
                </div>
              ) : day.stops.length === 1 ? (
                <div className="p-3 rounded-xl bg-[#101915] border border-[#22352a] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => handleMarkerSelect(day.stops[0])}
                    className="flex items-center gap-2 text-left hover:text-[#52b788] transition-colors cursor-pointer"
                  >
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center font-bold text-[11px] shrink-0"
                      style={{
                        backgroundColor: day.color.hex,
                        color: day.color.text,
                      }}
                    >
                      1
                    </span>
                    <div>
                      <div className="font-bold text-white">
                        {day.stops[0].activityName}
                      </div>
                      <div className="text-[11px] text-[#7f988b]">
                        Single stop on this day · {day.stops[0].address}
                      </div>
                    </div>
                  </button>
                  <a
                    href={buildPlaceMapsUrl(day.stops[0], trip.destination)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-[#52b788] hover:underline font-semibold flex items-center gap-1"
                  >
                    <span>View Pin</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ) : dayRoute?.status === 'error' ||
                (dayRoute?.status === 'unavailable' &&
                  dayRoute.legs.length === 0) ? (
                <div className="p-3.5 rounded-xl bg-[#261b17] border border-[#5c3d2e] text-xs text-[#ffd6bd] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold">
                      <AlertTriangle className="w-4 h-4 text-[#ffd166] shrink-0" />
                      <span>
                        {dayRoute.errorMessage ||
                          `Real ${getTravelModeLabel(travelMode).toLowerCase()} directions are unavailable between these stops (excluded from totals).`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRetryAll}
                      className="px-2.5 py-1 rounded-md bg-[#1e3127] hover:bg-[#284234] text-[#9de0bd] font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Retry</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {day.stops.map(stop => (
                      <button
                        key={`unavail-stop-${stop.activityId}`}
                        type="button"
                        onClick={() => handleMarkerSelect(stop)}
                        className="px-2.5 py-1 rounded-lg bg-[#14201a] border border-[#2b4437] text-[11px] text-white hover:border-[#52b788] flex items-center gap-1.5 cursor-pointer"
                      >
                        <span
                          className="w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center"
                          style={{
                            backgroundColor: day.color.hex,
                            color: day.color.text,
                          }}
                        >
                          {stop.visitOrder}
                        </span>
                        <span className="truncate max-w-[180px]">
                          {stop.activityName}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (dayRoute?.status === 'ready' ||
                  dayRoute?.status === 'unavailable') &&
                dayRoute.legs.length > 0 ? (
                <div className="space-y-2.5">
                  {dayRoute.legs.map((leg, idx) => {
                    const segKey =
                      leg.segmentKey ||
                      buildSegmentKey(day.dayId, leg.fromStopId, leg.toStopId);
                    const legKey = `${day.dayId}-leg-${idx}`;
                    const isStepsOpen = Boolean(expandedLegs[legKey]);
                    const fromStop =
                      day.validStops.find(s => s.activityId === leg.fromStopId) ||
                      day.validStops[idx];
                    const toStop =
                      day.validStops.find(s => s.activityId === leg.toStopId) ||
                      day.validStops[idx + 1];
                    const isSelectedSegment = selectedSegmentKey === segKey;
                    const legCalculated = isLegCalculated(leg);

                    return (
                      <div
                        key={segKey}
                        data-testid={`route-segment-${day.dayNumber}-${idx + 1}`}
                        data-distance-meters={
                          legCalculated ? String(leg.distanceMeters) : ''
                        }
                        data-duration-seconds={
                          legCalculated && leg.durationSeconds !== null
                            ? String(leg.durationSeconds)
                            : ''
                        }
                        className={`rounded-xl border transition-all ${
                          isSelectedSegment
                            ? 'bg-[#1f3328] border-[#ffd166] ring-1 ring-[#ffd166]/45 shadow-md'
                            : !legCalculated
                            ? 'bg-[#1c1715] border-[#593a2b]'
                            : 'bg-[#101915] border-[#22352a] hover:border-[#365947]'
                        }`}
                      >
                        <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className="mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0"
                              style={{
                                backgroundColor: isSelectedSegment
                                  ? '#ffd166'
                                  : day.color.hex,
                                color: isSelectedSegment
                                  ? '#1a1405'
                                  : day.color.text,
                              }}
                            >
                              Stop {fromStop?.visitOrder ?? idx + 1} → Stop{' '}
                              {toStop?.visitOrder ?? idx + 2}
                            </span>
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-xs font-bold text-white flex flex-wrap items-center gap-1.5">
                                {fromStop ? (
                                  <button
                                    type="button"
                                    onClick={() => handleMarkerSelect(fromStop)}
                                    className="hover:text-[#52b788] hover:underline text-left cursor-pointer"
                                  >
                                    {leg.fromName}
                                  </button>
                                ) : (
                                  <span>{leg.fromName}</span>
                                )}
                                <span className="text-[#52b788]">→</span>
                                {toStop ? (
                                  <button
                                    type="button"
                                    onClick={() => handleMarkerSelect(toStop)}
                                    className="hover:text-[#52b788] hover:underline text-left cursor-pointer"
                                  >
                                    {leg.toName}
                                  </button>
                                ) : (
                                  <span>{leg.toName}</span>
                                )}
                              </div>
                              {legCalculated ? (
                                <div className="text-[11px] text-[#8ba396] flex flex-wrap items-center gap-2">
                                  <span className="inline-flex items-center gap-1 font-semibold text-[#9be0bc]">
                                    <Route className="w-3 h-3" />
                                    {formatRouteDistance(leg.distanceMeters)}
                                  </span>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-1 font-semibold text-[#ffd166]">
                                    <Clock className="w-3 h-3" />
                                    {formatRouteDuration(leg.durationSeconds)}
                                  </span>
                                  <span>·</span>
                                  <span>{getTravelModeLabel(travelMode)}</span>
                                </div>
                              ) : (
                                <div className="text-[11px] text-[#ffb899] flex flex-wrap items-center gap-1.5 font-medium">
                                  <AlertTriangle className="w-3 h-3 text-[#ffd166] shrink-0" />
                                  <span>
                                    Route unavailable ({getTravelModeLabel(travelMode)}) — excluded from daily &amp; trip totals
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              aria-pressed={isSelectedSegment}
                              aria-label={`Highlight route segment from ${leg.fromName} to ${leg.toName} on map`}
                              onClick={() => handleToggleSegment(segKey, day.dayId)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                                isSelectedSegment
                                  ? 'bg-[#ffd166] border-[#ffd166] text-[#1a1405]'
                                  : 'bg-[#182720] hover:bg-[#233a2f] border-[#2e4b3c] text-[#cde3d7]'
                              }`}
                            >
                              {isSelectedSegment ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Highlighted</span>
                                </>
                              ) : (
                                <>
                                  <Crosshair className="w-3 h-3 text-[#52b788]" />
                                  <span>Highlight on Map</span>
                                </>
                              )}
                            </button>

                            {leg.steps.length > 0 && (
                              <button
                                type="button"
                                aria-expanded={isStepsOpen}
                                onClick={() => toggleLegSteps(legKey)}
                                className="px-2.5 py-1 rounded-lg bg-[#182720] hover:bg-[#22382d] border border-[#2b4437] text-[11px] font-semibold text-[#c0d6c9] flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <span>
                                  {isStepsOpen ? 'Hide Steps' : `Directions (${leg.steps.length})`}
                                </span>
                                {isStepsOpen ? (
                                  <ChevronUp className="w-3 h-3" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" />
                                )}
                              </button>
                            )}
                            {fromStop && toStop && (
                              <a
                                href={buildLegDirectionsUrl(
                                  fromStop,
                                  toStop,
                                  travelMode,
                                  trip.destination
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 rounded-lg bg-[#1a2f24] hover:bg-[#234132] border border-[#315442] text-[11px] font-semibold text-[#52b788] flex items-center gap-1 transition-colors"
                              >
                                <span>Google Maps</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>

                        {/* Expandable Turn-by-Turn Navigation Instructions */}
                        {isStepsOpen && leg.steps.length > 0 && (
                          <div className="px-3 pb-3 pt-2 border-t border-[#1e3127] bg-[#0d1511] rounded-b-xl">
                            <ol className="space-y-1.5 text-[11px] text-[#bfd2c7]">
                              {leg.steps.map((step, sIdx) => (
                                <li
                                  key={`${legKey}-step-${sIdx}`}
                                  className="flex items-start justify-between gap-3 py-1 border-b border-[#182720] last:border-b-0"
                                >
                                  <div className="flex items-start gap-2">
                                    <span className="text-[10px] font-mono text-[#52b788] mt-0.5 shrink-0">
                                      {sIdx + 1}.
                                    </span>
                                    <span>{step.instruction}</span>
                                  </div>
                                  <span className="text-[10px] text-[#839c8e] whitespace-nowrap shrink-0">
                                    {formatRouteDistance(step.distanceMeters)}
                                    {step.durationSeconds !== null
                                      ? ` · ${formatRouteDuration(step.durationSeconds)}`
                                      : ''}
                                  </span>
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-[#8ca395] py-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#52b788]" />
                  <span>Loading real-time route legs...</span>
                </div>
              )}

              {/* Honest Notice for Any Unlocated Stops on This Day */}
              {day.missingCoordStops.length > 0 && (
                <div className="pt-2 border-t border-[#203329] space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#ffd166] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {geocodingStatus === 'resolving'
                        ? `Resolving coordinates for ${day.missingCoordStops.length} stop(s)...`
                        : `${day.missingCoordStops.length} stop(s) could not be pinned on the map (no verified coordinates):`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {day.missingCoordStops.map(stop => (
                      <a
                        key={`missing-${stop.activityId}`}
                        href={buildPlaceMapsUrl(stop, trip.destination)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] px-2.5 py-1 rounded-lg bg-[#1a221d] border border-[#3a4231] text-[#d5dcc8] hover:border-[#ffd166] flex items-center gap-1.5"
                      >
                        <MapPin className="w-3 h-3 text-[#ffd166]" />
                        <span>
                          Stop #{stop.visitOrder}: {stop.activityName}
                        </span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-75" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Optional Route Optimization Comparison Modal */}
      {optimizationProposal && (
        <RouteOptimizationModal
          proposal={optimizationProposal}
          onAccept={handleAcceptOptimization}
          onReject={() => setOptimizationProposal(null)}
        />
      )}
    </div>
  );
};
