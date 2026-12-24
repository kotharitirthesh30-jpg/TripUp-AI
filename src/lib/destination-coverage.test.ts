import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyIncrementalDestinationAdd,
  clusterDestinationsGeographically,
  computeExtendedEndDate,
  extractRequestedDestinationsFromText,
  optimizeDayWiseSchedule,
  validateAndBuildCoverageReport,
} from './destination-coverage';
import { RequestedDestinationItem, Trip } from '../types/travel';

function makeVerifiedPlace(
  idx: number,
  overrides: Partial<RequestedDestinationItem> = {}
): RequestedDestinationItem {
  return {
    id: overrides.id || `req-place-${idx}`,
    requestedName: overrides.requestedName || `Attraction ${idx}`,
    resolvedName: overrides.resolvedName || overrides.requestedName || `Attraction ${idx}`,
    city: overrides.city || 'Jaipur',
    neighborhood: overrides.neighborhood || `Zone ${(idx % 4) + 1}`,
    address: overrides.address || `Street ${idx}, Jaipur`,
    latitude: overrides.latitude ?? 26.91 + (idx % 5) * 0.004,
    longitude: overrides.longitude ?? 75.81 + Math.floor(idx / 5) * 0.004,
    category: overrides.category || 'heritage',
    priority: overrides.priority || 'normal',
    estimatedDurationMinutes: overrides.estimatedDurationMinutes ?? 75,
    estimatedCost: overrides.estimatedCost ?? 5,
    openingHourStart: overrides.openingHourStart || '08:00',
    openingHourEnd: overrides.openingHourEnd || '20:00',
    closedDays: overrides.closedDays,
    isTemporarilyUnavailable: overrides.isTemporarilyUnavailable,
    unavailableReason: overrides.unavailableReason,
    verificationStatus: overrides.verificationStatus || 'verified',
    schedulingStatus: overrides.schedulingStatus || 'unverified',
    source: overrides.source || 'user_list',
  };
}

test('extracts natural-language Jaipur prompt and flags ambiguous locations without dropping them', () => {
  const text =
    'I want to visit all famous places in Jaipur, including Amber Fort (must visit), Hawa Mahal, City Palace, local markets and good restaurants.';
  const items = extractRequestedDestinationsFromText(text, 'Jaipur, India');

  assert.ok(items.length >= 5, `Expected at least 5 items, got ${items.length}`);
  const amber = items.find(i => (i.resolvedName || i.requestedName).includes('Amber Fort'));
  const hawa = items.find(i => (i.resolvedName || i.requestedName).includes('Hawa Mahal'));
  const cityPalace = items.find(i => (i.resolvedName || i.requestedName).includes('City Palace'));
  const markets = items.find(i => /local markets/i.test(i.requestedName));
  const restaurants = items.find(i => /good restaurants/i.test(i.requestedName));

  assert.ok(amber && amber.priority === 'must_visit' && amber.verificationStatus === 'verified');
  assert.ok(hawa && hawa.verificationStatus === 'verified');
  assert.ok(cityPalace && cityPalace.verificationStatus === 'verified');
  assert.ok(markets && markets.verificationStatus === 'needs_clarification');
  assert.ok(restaurants && restaurants.verificationStatus === 'needs_clarification');
  assert.ok(markets.candidateMatches && markets.candidateMatches.length > 0);
  assert.ok(restaurants.candidateMatches && restaurants.candidateMatches.length > 0);
});

test('10 requested destinations across 2 days achieve high coverage with realistic scheduling', () => {
  const places = Array.from({ length: 10 }, (_, i) =>
    makeVerifiedPlace(i + 1, {
      estimatedDurationMinutes: 60,
      priority: i < 4 ? 'must_visit' : 'normal',
    })
  );

  const result = optimizeDayWiseSchedule({
    requestedDestinations: places,
    startDate: '2026-11-12',
    dayCount: 2,
    currency: 'INR',
    budgetAmount: 0,
    travelStyle: 'balanced',
    transportPreferences: ['private_car', 'walking'],
    defaultDestination: 'Jaipur, India',
  });

  assert.equal(result.coverageReport.validationPassed, true);
  assert.equal(result.coverageReport.summary.totalRequested, 10);
  assert.equal(result.coverageReport.summary.mustVisitScheduled, 4);
  assert.equal(result.coverageReport.summary.totalScheduled, 10);
  assert.equal(result.coverageReport.summary.coveragePercent, 100);
});

test('25 requested destinations across 5 days cluster geographically and track every stop', () => {
  const places = Array.from({ length: 25 }, (_, i) =>
    makeVerifiedPlace(i + 1, {
      estimatedDurationMinutes: 70,
      priority: i < 8 ? 'must_visit' : i < 16 ? 'high' : 'normal',
      category: (['heritage', 'food', 'shopping', 'culture', 'nature'] as const)[i % 5],
      // Spread across 3 distinct geographical pockets
      latitude: i < 9 ? 26.985 + i * 0.002 : i < 18 ? 26.923 + (i - 9) * 0.002 : 26.84 + (i - 18) * 0.002,
      longitude: i < 9 ? 75.85 + i * 0.001 : i < 18 ? 75.823 + (i - 9) * 0.001 : 75.80 + (i - 18) * 0.001,
    })
  );

  const clusters = clusterDestinationsGeographically(places, 4);
  assert.ok(clusters.length >= 2, `Expected multiple clusters, got ${clusters.length}`);

  const result = optimizeDayWiseSchedule({
    requestedDestinations: places,
    startDate: '2026-11-12',
    dayCount: 5,
    currency: 'INR',
    budgetAmount: 0,
    travelStyle: 'packed',
    transportPreferences: ['private_car'],
    defaultDestination: 'Jaipur, India',
  });

  assert.equal(result.coverageReport.validationPassed, true);
  assert.equal(result.coverageReport.summary.totalRequested, 25);
  assert.equal(result.coverageReport.summary.mustVisitScheduled, 8);
  assert.ok(result.coverageReport.summary.totalScheduled >= 20);
  const expectedPct = Math.round((result.coverageReport.summary.totalScheduled / 25) * 1000) / 10;
  assert.equal(result.coverageReport.summary.coveragePercent, expectedPct);
});

test('40 requested destinations across 7 days enforce capacity limits and recommend justified extra days', () => {
  const places = Array.from({ length: 40 }, (_, i) =>
    makeVerifiedPlace(i + 1, {
      estimatedDurationMinutes: 90,
      priority: i < 10 ? 'must_visit' : i < 32 ? 'normal' : 'optional',
    })
  );

  const result = optimizeDayWiseSchedule({
    requestedDestinations: places,
    startDate: '2026-11-12',
    dayCount: 7,
    currency: 'INR',
    budgetAmount: 0,
    travelStyle: 'balanced',
    transportPreferences: ['private_car'],
    defaultDestination: 'Jaipur, India',
  });

  const s = result.coverageReport.summary;
  assert.equal(result.coverageReport.validationPassed, true);
  assert.equal(s.totalRequested, 40);
  assert.equal(s.mustVisitScheduled, 10);
  assert.ok(s.totalScheduled < 40, 'Should not overload 7 balanced days with 40 x 90m stops');
  assert.ok(s.recommendedExtraDays >= 1, 'Should recommend extra days based on unscheduled feasible minutes');
  assert.ok(s.extraDayReason && s.extraDayReason.includes(`${s.recommendedExtraDays}`));
  assert.equal(
    s.totalScheduled + s.totalOptional + s.totalInfeasible + s.totalUnavailable + s.totalUnverified + s.totalNeedsClarification,
    40
  );
});

test('multi-city optimization separates Jaipur, Udaipur, and Agra across dedicated days', () => {
  const places: RequestedDestinationItem[] = [
    makeVerifiedPlace(1, { requestedName: 'Amber Fort', city: 'Jaipur', latitude: 26.9855, longitude: 75.8513, priority: 'must_visit' }),
    makeVerifiedPlace(2, { requestedName: 'Hawa Mahal', city: 'Jaipur', latitude: 26.9239, longitude: 75.8267, priority: 'must_visit' }),
    makeVerifiedPlace(3, { requestedName: 'City Palace Udaipur', city: 'Udaipur', latitude: 24.5764, longitude: 73.6835, priority: 'must_visit' }),
    makeVerifiedPlace(4, { requestedName: 'Lake Pichola', city: 'Udaipur', latitude: 24.5720, longitude: 73.6790, priority: 'high' }),
    makeVerifiedPlace(5, { requestedName: 'Taj Mahal', city: 'Agra', latitude: 27.1751, longitude: 78.0421, priority: 'must_visit' }),
    makeVerifiedPlace(6, { requestedName: 'Agra Fort', city: 'Agra', latitude: 27.1795, longitude: 78.0211, priority: 'high' }),
  ];

  const result = optimizeDayWiseSchedule({
    requestedDestinations: places,
    startDate: '2026-11-12',
    dayCount: 3,
    currency: 'INR',
    budgetAmount: 0,
    travelStyle: 'balanced',
    transportPreferences: ['private_car'],
    defaultDestination: 'Rajasthan & Agra',
  });

  assert.equal(result.coverageReport.summary.totalScheduled, 6);
  const byCity = new Map<string, Set<number>>();
  for (const d of result.updatedDestinations) {
    const set = byCity.get(d.city || '') || new Set<number>();
    if (d.assignedDayNumber) set.add(d.assignedDayNumber);
    byCity.set(d.city || '', set);
  }
  assert.equal(byCity.get('Jaipur')?.size, 1);
  assert.equal(byCity.get('Udaipur')?.size, 1);
  assert.equal(byCity.get('Agra')?.size, 1);
});

test('infeasible schedule preserves must-visit priorities and explains deferred stops', () => {
  const places = Array.from({ length: 12 }, (_, i) =>
    makeVerifiedPlace(i + 1, {
      requestedName: i < 4 ? `Must Landmark ${i + 1}` : `Secondary Stop ${i + 1}`,
      priority: i < 4 ? 'must_visit' : i < 9 ? 'normal' : 'optional',
      estimatedDurationMinutes: 120,
    })
  );

  const result = optimizeDayWiseSchedule({
    requestedDestinations: places,
    startDate: '2026-11-12',
    dayCount: 1,
    currency: 'INR',
    budgetAmount: 0,
    travelStyle: 'balanced',
    transportPreferences: ['private_car'],
    defaultDestination: 'Jaipur, India',
  });

  assert.equal(result.coverageReport.summary.mustVisitScheduled, 4);
  assert.ok(result.coverageReport.summary.totalInfeasible > 0 || result.coverageReport.summary.totalOptional > 0);
  const deferred = result.updatedDestinations.filter(d => d.schedulingStatus !== 'scheduled');
  assert.ok(deferred.every(d => Boolean(d.unscheduledReason)));
  assert.ok(result.coverageReport.summary.recommendedExtraDays >= 1);
});

test('closed attractions and missing coordinates are never falsely marked scheduled', () => {
  // 2026-11-13 is a Friday (Taj Mahal is closed on Fridays!)
  const places: RequestedDestinationItem[] = [
    makeVerifiedPlace(1, {
      requestedName: 'Taj Mahal',
      city: 'Agra',
      latitude: 27.1751,
      longitude: 78.0421,
      closedDays: ['friday'],
      priority: 'must_visit',
    }),
    makeVerifiedPlace(2, {
      requestedName: 'Temporary Closed Pavilion',
      isTemporarilyUnavailable: true,
      unavailableReason: 'Closed for structural renovation',
    }),
    {
      id: 'req-missing-coords',
      requestedName: 'Secret Unmapped Rooftop',
      city: 'Agra',
      category: 'food',
      priority: 'high',
      estimatedDurationMinutes: 60,
      estimatedCost: 0,
      verificationStatus: 'unverified',
      schedulingStatus: 'unverified',
      source: 'user_list',
    },
  ];

  const result = optimizeDayWiseSchedule({
    requestedDestinations: places,
    startDate: '2026-11-13',
    dayCount: 1,
    currency: 'INR',
    budgetAmount: 0,
    travelStyle: 'balanced',
    transportPreferences: ['private_car'],
    defaultDestination: 'Agra, India',
  });

  const taj = result.updatedDestinations.find(d => d.requestedName === 'Taj Mahal');
  const closed = result.updatedDestinations.find(d => d.requestedName === 'Temporary Closed Pavilion');
  const unmapped = result.updatedDestinations.find(d => d.id === 'req-missing-coords');

  assert.equal(taj?.schedulingStatus, 'temporarily_unavailable');
  assert.equal(closed?.schedulingStatus, 'temporarily_unavailable');
  assert.equal(unmapped?.schedulingStatus, 'unverified');
  assert.equal(result.coverageReport.summary.totalScheduled, 0);
  assert.equal(result.coverageReport.summary.coveragePercent, 0);
  assert.equal(result.coverageReport.validationPassed, true);
});

test('incremental destination add updates coverage without disturbing unaffected days and extra days expand schedule cleanly', () => {
  const initialPlaces = [
    makeVerifiedPlace(1, { requestedName: 'Amber Fort', latitude: 26.9855, longitude: 75.8513, estimatedDurationMinutes: 120 }),
    makeVerifiedPlace(2, { requestedName: 'City Palace Jaipur', latitude: 26.9258, longitude: 75.8237, estimatedDurationMinutes: 120 }),
  ];

  const initial = optimizeDayWiseSchedule({
    requestedDestinations: initialPlaces,
    startDate: '2026-11-12',
    dayCount: 2,
    currency: 'INR',
    budgetAmount: 0,
    travelStyle: 'balanced',
    transportPreferences: ['private_car'],
    defaultDestination: 'Jaipur, India',
  });

  const trip: Trip = {
    id: 'trip-cov-test',
    userId: 'usr-1',
    title: 'Jaipur Test',
    origin: 'Delhi',
    destination: 'Jaipur, India',
    startDate: '2026-11-12',
    endDate: '2026-11-13',
    travelers: 2,
    budgetAmount: 0,
    currency: 'INR',
    travelStyle: 'balanced',
    interests: ['heritage'],
    transportPreferences: ['private_car'],
    accommodationPreferences: 'boutique',
    dietaryPreference: 'pure_veg',
    status: 'upcoming',
    itinerary: initial.days,
    requestedDestinations: initial.updatedDestinations,
    coverageReport: initial.coverageReport,
    expenses: [],
    members: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const day2Snapshot = JSON.stringify(trip.itinerary[1]?.activities || []);
  const inc = applyIncrementalDestinationAdd(trip, [
    makeVerifiedPlace(3, { requestedName: 'Hawa Mahal', latitude: 26.9239, longitude: 75.8267, estimatedDurationMinutes: 60 }),
  ]);

  assert.equal(inc.coverageReport.summary.totalRequested, 3);
  assert.equal(inc.coverageReport.summary.totalScheduled, 3);
  assert.equal(inc.coverageReport.summary.coveragePercent, 100);
  // Only the affected day should change
  if (!inc.affectedDayNumbers.includes(2)) {
    assert.equal(JSON.stringify(inc.updatedItinerary[1]?.activities || []), day2Snapshot);
  }

  // Test extending travel days date math
  assert.equal(computeExtendedEndDate('2026-11-12', 4), '2026-11-15');
  const revalidated = validateAndBuildCoverageReport(inc.updatedRequested, inc.updatedItinerary);
  assert.equal(revalidated.validationPassed, true);
});
