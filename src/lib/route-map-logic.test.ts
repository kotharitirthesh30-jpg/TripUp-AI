import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ComputedDayRoute,
  ComputedRouteLeg,
  MapStop,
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
  decodeEncodedPolyline,
  findLegForConsecutiveStops,
  formatRouteDistance,
  formatRouteDuration,
  getDayColor,
  isValidCoordinate,
  parseDurationToSeconds,
  summarizeRoutes,
  updateModeBreakdownCache,
} from './route-map-logic';
import { generateSmartItinerary } from './ai/itinerary-generator';
import { Activity, Trip } from '../types/travel';

function makeActivity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: overrides.id || 'act-1',
    title: overrides.title || 'Kiyomizu-dera Temple',
    description: overrides.description || 'Historic hilltop temple',
    address: overrides.address ?? '1-294 Kiyomizu, Kyoto',
    latitude: overrides.latitude,
    longitude: overrides.longitude,
    startTime: overrides.startTime || '09:00',
    endTime: overrides.endTime || '11:00',
    durationMinutes: overrides.durationMinutes || 120,
    estimatedCost: overrides.estimatedCost ?? 10,
    currency: overrides.currency || 'USD',
    category: overrides.category || 'culture',
    sortOrder: overrides.sortOrder ?? 0,
    verificationStatus: 'verified',
  };
}

function makeTrip(dayCount: number, stopsPerDay = 3): Trip {
  const itinerary = Array.from({ length: dayCount }, (_, dIdx) => {
    const dayNumber = dIdx + 1;
    const activities = Array.from({ length: stopsPerDay }, (_, sIdx) =>
      makeActivity({
        id: `d${dayNumber}-a${sIdx + 1}`,
        title: `Day ${dayNumber} Stop ${sIdx + 1}`,
        address: `Location ${dayNumber}-${sIdx + 1}, Kyoto`,
        latitude: 35.0 + dIdx * 0.02 + sIdx * 0.005,
        longitude: 135.75 + dIdx * 0.01 + sIdx * 0.004,
        startTime: `${String(9 + sIdx * 2).padStart(2, '0')}:00`,
        endTime: `${String(11 + sIdx * 2).padStart(2, '0')}:00`,
        sortOrder: sIdx,
      })
    );
    return {
      id: `day-${dayNumber}`,
      dayNumber,
      date: `2026-11-${String(12 + dIdx).padStart(2, '0')}`,
      summary: `Day ${dayNumber} exploration`,
      activities,
    };
  });

  return {
    id: 'trip-test-1',
    userId: 'user-1',
    title: 'Kyoto Cultural Route',
    origin: 'Osaka',
    destination: 'Kyoto, Japan',
    startDate: '2026-11-12',
    endDate: `2026-11-${String(12 + dayCount - 1).padStart(2, '0')}`,
    travelers: 2,
    budgetAmount: 2000,
    currency: 'USD',
    travelStyle: 'balanced',
    interests: ['culture'],
    transportPreferences: ['walking'],
    accommodationPreferences: 'boutique hotel',
    dietaryPreference: 'veg_nonveg',
    status: 'upcoming',
    itinerary,
    expenses: [],
    members: [],
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
  };
}

test('isValidCoordinate validates finite ranges and rejects (0,0) placeholders', () => {
  assert.equal(isValidCoordinate(35.0116, 135.7681), true);
  assert.equal(isValidCoordinate(-33.8688, 151.2093), true);
  assert.equal(isValidCoordinate(0, 0), false);
  assert.equal(isValidCoordinate(91, 10), false);
  assert.equal(isValidCoordinate(10, -181), false);
  assert.equal(isValidCoordinate(NaN, 135), false);
  assert.equal(isValidCoordinate(undefined, undefined), false);
});

test('adaptTripToMapDays handles 1-day, 3-day, and 7-day itineraries with distinct day colors', () => {
  const oneDay = adaptTripToMapDays(makeTrip(1, 4));
  assert.equal(oneDay.length, 1);
  assert.equal(oneDay[0].stops.length, 4);
  assert.equal(oneDay[0].stops[0].isDayStart, true);
  assert.equal(oneDay[0].stops[3].isDayEnd, true);

  const threeDay = adaptTripToMapDays(makeTrip(3, 3));
  assert.equal(threeDay.length, 3);
  assert.equal(threeDay[2].stops[2].globalOrder, 9);
  assert.notEqual(threeDay[0].color.hex, threeDay[1].color.hex);
  assert.notEqual(threeDay[1].color.hex, threeDay[2].color.hex);

  const sevenDay = adaptTripToMapDays(makeTrip(7, 2));
  assert.equal(sevenDay.length, 7);
  const uniqueColors = new Set(sevenDay.map(d => d.color.hex));
  assert.equal(uniqueColors.size, 7);
  assert.ok(getDayColor(8).hex.startsWith('#'));
});

test('adaptTripToMapDays separates missing/invalid coordinates and merges resolved coords', () => {
  const trip = makeTrip(1, 3);
  trip.itinerary[0].activities[1].latitude = undefined;
  trip.itinerary[0].activities[1].longitude = undefined;
  trip.itinerary[0].activities[2].latitude = 0;
  trip.itinerary[0].activities[2].longitude = 0;

  const before = adaptTripToMapDays(trip);
  assert.equal(before[0].validStops.length, 1);
  assert.equal(before[0].missingCoordStops.length, 2);

  const after = adaptTripToMapDays(trip, {
    'd1-a2': { lat: 35.0394, lng: 135.7292, formattedAddress: 'Kinkaku-ji, Kyoto' },
  });
  assert.equal(after[0].validStops.length, 2);
  assert.equal(after[0].missingCoordStops.length, 1);
  assert.equal(after[0].stops[1].address, 'Kinkaku-ji, Kyoto');
});

test('decodeEncodedPolyline accurately decodes standard Google polyline string', () => {
  // Classic Google Polyline Algorithm reference example:
  // (38.5, -120.2), (40.7, -120.95), (43.252, -126.453)
  const decoded = decodeEncodedPolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  assert.equal(decoded.length, 3);
  assert.ok(Math.abs(decoded[0].lat - 38.5) < 1e-4);
  assert.ok(Math.abs(decoded[0].lng - -120.2) < 1e-4);
  assert.ok(Math.abs(decoded[1].lat - 40.7) < 1e-4);
  assert.ok(Math.abs(decoded[1].lng - -120.95) < 1e-4);
  assert.ok(Math.abs(decoded[2].lat - 43.252) < 1e-4);
  assert.ok(Math.abs(decoded[2].lng - -126.453) < 1e-4);
  assert.deepEqual(decodeEncodedPolyline(''), []);
});

test('parseDurationToSeconds and honest formatters never fabricate missing data', () => {
  assert.equal(parseDurationToSeconds('1540s', 'seconds'), 1540);
  assert.equal(parseDurationToSeconds(90000, 'millis'), 90);
  assert.equal(parseDurationToSeconds(null), null);
  assert.equal(parseDurationToSeconds('invalid'), null);

  assert.equal(formatRouteDistance(null), 'Unavailable');
  assert.equal(formatRouteDistance(undefined), 'Unavailable');
  assert.equal(formatRouteDistance(650), '650 m');
  assert.equal(formatRouteDistance(4320), '4.3 km');
  assert.equal(formatRouteDistance(142500), '143 km');

  assert.equal(formatRouteDuration(null), 'Unavailable');
  assert.equal(formatRouteDuration(25), '< 1 min');
  assert.equal(formatRouteDuration(1200), '20 min');
  assert.equal(formatRouteDuration(5100), '1 hr 25 min');
});

test('buildOptimizationProposal preserves fixed start and end while reordering intermediates', () => {
  const trip = makeTrip(1, 5);
  const days = adaptTripToMapDays(trip);
  const day = days[0];
  const activities = trip.itinerary[0].activities;

  // Intermediates are [d1-a2 (0), d1-a3 (1), d1-a4 (2)] -> reorder to [2, 0, 1]
  const proposal = buildOptimizationProposal({
    dayId: day.dayId,
    dayNumber: day.dayNumber,
    travelMode: 'DRIVING',
    validStops: day.validStops,
    allDayActivities: activities,
    originalDistanceMeters: 18500,
    originalDurationSeconds: 2700,
    optimizedDistanceMeters: 13200,
    optimizedDurationSeconds: 1920,
    optimizedIntermediateIndices: [2, 0, 1],
  });

  assert.equal(proposal.orderChanged, true);
  assert.equal(proposal.optimizedStops[0].activityId, 'd1-a1'); // Start fixed
  assert.equal(proposal.optimizedStops[4].activityId, 'd1-a5'); // End fixed
  assert.deepEqual(
    proposal.optimizedStops.map(s => s.activityId),
    ['d1-a1', 'd1-a4', 'd1-a2', 'd1-a3', 'd1-a5']
  );
  assert.equal(proposal.distanceSavedMeters, 5300);
  assert.equal(proposal.durationSavedSeconds, 780);

  const reordered = applyOptimizedActivityOrder(
    activities,
    proposal.reorderedActivityIds
  );
  assert.deepEqual(
    reordered.map(a => a.id),
    ['d1-a1', 'd1-a4', 'd1-a2', 'd1-a3', 'd1-a5']
  );
  assert.deepEqual(
    reordered.map(a => a.sortOrder),
    [0, 1, 2, 3, 4]
  );
});

test('summarizeRoutes accurately aggregates multi-day routes and flags partial/unavailable states', () => {
  const trip = makeTrip(2, 3);
  const days = adaptTripToMapDays(trip);

  const routes: Record<string, ComputedDayRoute> = {
    'day-1': {
      dayId: 'day-1',
      dayNumber: 1,
      travelMode: 'WALKING',
      status: 'ready',
      totalDistanceMeters: 5200,
      totalDurationSeconds: 3900,
      path: [],
      legs: [],
      computedAt: 1,
    },
    'day-2': {
      dayId: 'day-2',
      dayNumber: 2,
      travelMode: 'WALKING',
      status: 'unavailable',
      totalDistanceMeters: null,
      totalDurationSeconds: null,
      path: [],
      legs: [],
      errorMessage: 'No walking route',
      computedAt: 2,
    },
  };

  const allSummary = summarizeRoutes(days, routes, 'all', 'WALKING');
  assert.equal(allSummary.totalDestinations, 6);
  assert.equal(allSummary.totalDistanceMeters, 5200);
  assert.equal(allSummary.totalDurationSeconds, 3900);
  assert.equal(allSummary.hasPartialData, true);

  const day2Summary = summarizeRoutes(days, routes, 'day-2', 'WALKING');
  assert.equal(day2Summary.totalDistanceMeters, null);
  assert.equal(day2Summary.totalDurationSeconds, null);
  assert.equal(day2Summary.hasAnyRoute, false);
});

test('buildDayStopsSignature changes on reorder, deletion, or alternative location change', () => {
  const trip = makeTrip(1, 3);
  const sigInitial = buildDayStopsSignature(adaptTripToMapDays(trip)[0].validStops);

  // Reorder stops
  const reorderedTrip: Trip = {
    ...trip,
    itinerary: [
      {
        ...trip.itinerary[0],
        activities: [
          trip.itinerary[0].activities[0],
          trip.itinerary[0].activities[2],
          trip.itinerary[0].activities[1],
        ],
      },
    ],
  };
  const sigReordered = buildDayStopsSignature(
    adaptTripToMapDays(reorderedTrip)[0].validStops
  );
  assert.notEqual(sigInitial, sigReordered);

  // Delete a stop
  const deletedTrip: Trip = {
    ...trip,
    itinerary: [
      {
        ...trip.itinerary[0],
        activities: trip.itinerary[0].activities.slice(0, 2),
      },
    ],
  };
  const sigDeleted = buildDayStopsSignature(
    adaptTripToMapDays(deletedTrip)[0].validStops
  );
  assert.notEqual(sigInitial, sigDeleted);
});

test('Google Maps link builders generate accurate place, leg, and multi-stop URLs', () => {
  const trip = makeTrip(1, 4);
  const stops: MapStop[] = adaptTripToMapDays(trip)[0].stops;

  const placeUrl = buildPlaceMapsUrl(stops[0], trip.destination);
  assert.ok(placeUrl.includes('https://www.google.com/maps/search/?api=1&query='));
  assert.ok(placeUrl.includes('35.000000'));

  const legUrl = buildLegDirectionsUrl(stops[0], stops[1], 'BICYCLING', trip.destination);
  assert.ok(legUrl.includes('https://www.google.com/maps/dir/?api=1'));
  assert.ok(legUrl.includes('travelmode=bicycling'));

  const multiUrl = buildMultiStopDirectionsUrl(stops, 'WALKING', trip.destination);
  assert.ok(multiUrl.includes('waypoints='));
  assert.ok(multiUrl.includes('travelmode=walking'));
});

test('computeDayTotalsFromLegs sums only calculated segments and excludes unavailable ones', () => {
  const legs: ComputedRouteLeg[] = [
    {
      legIndex: 0,
      segmentKey: buildSegmentKey('day-1', 'a1', 'a2'),
      status: 'ready',
      fromStopId: 'a1',
      toStopId: 'a2',
      fromName: 'Stop 1',
      toName: 'Stop 2',
      fromAddress: 'Addr 1',
      toAddress: 'Addr 2',
      distanceMeters: 2400,
      durationSeconds: 480,
      path: [],
      steps: [],
    },
    {
      legIndex: 1,
      segmentKey: buildSegmentKey('day-1', 'a2', 'a3'),
      status: 'unavailable',
      unavailable: true,
      unavailableReason: 'Ferry crossing unavailable for cycling',
      fromStopId: 'a2',
      toStopId: 'a3',
      fromName: 'Stop 2',
      toName: 'Stop 3',
      fromAddress: 'Addr 2',
      toAddress: 'Addr 3',
      distanceMeters: null,
      durationSeconds: null,
      path: [],
      steps: [],
    },
    {
      legIndex: 2,
      segmentKey: buildSegmentKey('day-1', 'a3', 'a4'),
      status: 'ready',
      fromStopId: 'a3',
      toStopId: 'a4',
      fromName: 'Stop 3',
      toName: 'Stop 4',
      fromAddress: 'Addr 3',
      toAddress: 'Addr 4',
      distanceMeters: 1850,
      durationSeconds: 360,
      path: [],
      steps: [],
    },
  ];

  const totals = computeDayTotalsFromLegs(legs);
  assert.equal(totals.totalDistanceMeters, 4250);
  assert.equal(totals.totalDurationSeconds, 840);
  assert.equal(totals.calculatedSegments, 2);
  assert.equal(totals.failedSegments, 1);
  assert.equal(totals.totalSegments, 3);
  assert.equal(totals.hasPartialFailure, true);

  // If all segments fail, totals MUST be null (never 0 or fabricated)
  const allFailed = computeDayTotalsFromLegs([legs[1]]);
  assert.equal(allFailed.totalDistanceMeters, null);
  assert.equal(allFailed.totalDurationSeconds, null);
  assert.equal(allFailed.calculatedSegments, 0);
  assert.equal(allFailed.failedSegments, 1);
});

test('7-day acceptance test: exact segment -> daily -> trip totals with zero double-counting', () => {
  const trip = makeTrip(7, 4); // 7 days, 4 destinations/day = 28 destinations, 21 segments
  const days = adaptTripToMapDays(trip);
  assert.equal(days.length, 7);

  const routesByDay: Record<string, ComputedDayRoute> = {};
  let expectedTripDistance = 0;
  let expectedTripDuration = 0;

  for (const day of days) {
    const legs: ComputedRouteLeg[] = [];
    let expectedDayDistance = 0;
    let expectedDayDuration = 0;

    for (let i = 0; i < day.validStops.length - 1; i++) {
      const from = day.validStops[i];
      const to = day.validStops[i + 1];
      // Simulate realistic varied segment lengths across all 7 days
      const dist = 1200 + day.dayNumber * 450 + i * 310;
      const dur = 240 + day.dayNumber * 95 + i * 75;
      expectedDayDistance += dist;
      expectedDayDuration += dur;

      legs.push({
        legIndex: i,
        segmentKey: buildSegmentKey(day.dayId, from.activityId, to.activityId),
        status: 'ready',
        fromStopId: from.activityId,
        toStopId: to.activityId,
        fromName: from.activityName,
        toName: to.activityName,
        fromAddress: from.address,
        toAddress: to.address,
        distanceMeters: dist,
        durationSeconds: dur,
        path: [],
        steps: [],
      });
    }

    expectedTripDistance += expectedDayDistance;
    expectedTripDuration += expectedDayDuration;

    routesByDay[day.dayId] = {
      dayId: day.dayId,
      dayNumber: day.dayNumber,
      travelMode: 'DRIVING',
      status: 'ready',
      // Deliberately put a mismatched top-level value to prove computeTripRouteBreakdown
      // always derives from legs as the single source of truth
      totalDistanceMeters: expectedDayDistance + 9999,
      totalDurationSeconds: expectedDayDuration + 999,
      path: [],
      legs,
      computedAt: Date.now(),
    };
  }

  const breakdown = computeTripRouteBreakdown(days, routesByDay, 'DRIVING');
  assert.equal(breakdown.totalDays, 7);
  assert.equal(breakdown.totalDestinations, 28);
  assert.equal(breakdown.expectedSegments, 21);
  assert.equal(breakdown.calculatedSegments, 21);
  assert.equal(breakdown.failedSegments, 0);
  assert.equal(breakdown.totalDistanceMeters, expectedTripDistance);
  assert.equal(breakdown.totalDurationSeconds, expectedTripDuration);
  assert.equal(breakdown.hasPartialData, false);

  // Verify daily totals sum cleanly to trip total (zero double-counting)
  const sumOfDailyDistances = breakdown.dailySummaries.reduce(
    (sum, d) => sum + (d.totalDistanceMeters || 0),
    0
  );
  const sumOfDailyDurations = breakdown.dailySummaries.reduce(
    (sum, d) => sum + (d.totalDurationSeconds || 0),
    0
  );
  assert.equal(sumOfDailyDistances, breakdown.totalDistanceMeters);
  assert.equal(sumOfDailyDurations, breakdown.totalDurationSeconds);

  // Verify summarizeRoutes produces identical numbers
  const summary = summarizeRoutes(days, routesByDay, 'all', 'DRIVING');
  assert.equal(summary.totalDistanceMeters, breakdown.totalDistanceMeters);
  assert.equal(summary.totalDurationSeconds, breakdown.totalDurationSeconds);
  assert.equal(summary.calculatedSegments, 21);

  // Verify findLegForConsecutiveStops locates exact inline timeline segment
  const day3Leg2 = findLegForConsecutiveStops(
    routesByDay['day-3'],
    'd3-a2',
    'd3-a3'
  );
  assert.ok(day3Leg2);
  assert.equal(day3Leg2?.fromStopId, 'd3-a2');
  assert.equal(day3Leg2?.toStopId, 'd3-a3');

  // Verify mode breakdown cache tracks multiple calculated modes and clears on itinerary edit
  let modeCache = updateModeBreakdownCache({}, 'sig-v1', breakdown);
  assert.equal(modeCache.DRIVING?.totalDistanceMeters, expectedTripDistance);
  assert.equal(modeCache.WALKING, undefined); // Never fabricated!

  const walkingBreakdown = {
    ...breakdown,
    travelMode: 'WALKING' as const,
    totalDistanceMeters: expectedTripDistance - 2500,
    totalDurationSeconds: expectedTripDuration * 4,
  };
  modeCache = updateModeBreakdownCache(modeCache, 'sig-v1', walkingBreakdown);
  assert.equal(modeCache.DRIVING?.totalDistanceMeters, expectedTripDistance);
  assert.equal(modeCache.WALKING?.totalDistanceMeters, expectedTripDistance - 2500);

  // Editing an activity changes signature -> clears stale DRIVING snapshot cleanly
  const editedCache = updateModeBreakdownCache(modeCache, 'sig-v2', walkingBreakdown);
  assert.equal(editedCache.DRIVING, undefined);
  assert.equal(editedCache.WALKING?.signature, 'sig-v2');
});

test('7-day Kyoto generated itinerary creates 7 distinct days with verified coordinates', () => {
  const generated = generateSmartItinerary({
    origin: 'Tokyo, Japan',
    destination: 'Kyoto, Japan',
    startDate: '2026-11-10',
    endDate: '2026-11-16',
    travelers: 2,
    budgetAmount: 2500,
    currency: 'USD',
    travelStyle: 'balanced',
    interests: ['culture', 'food'],
    transportPreferences: ['walking', 'public transit'],
    accommodationPreferences: 'boutique hotel',
    dietaryPreference: 'veg_nonveg',
  });

  const trip: Trip = {
    ...makeTrip(7, 3),
    destination: 'Kyoto, Japan',
    itinerary: generated.days,
  };

  const mapDays = adaptTripToMapDays(trip);
  assert.equal(mapDays.length, 7);
  for (const day of mapDays) {
    assert.ok(
      day.validStops.length >= 3,
      `Day ${day.dayNumber} should have at least 3 located destinations`
    );
    // Verify consecutive stops on each day have distinct coordinates
    for (let i = 0; i < day.validStops.length - 1; i++) {
      const a = day.validStops[i];
      const b = day.validStops[i + 1];
      assert.ok(
        a.latitude !== b.latitude || a.longitude !== b.longitude,
        `Day ${day.dayNumber} stops ${i + 1} and ${i + 2} must be geographically distinct`
      );
    }
  }
});
