import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMultimodalRouteOptions,
  createRouteSelectionGuard,
  ensureValidRouteOptionsForTrip,
  recalculateExpensesForRoute,
  regenerateItineraryForRoute,
  validateRouteFeasibility,
} from './route-selection-engine';
import { generateSmartItinerary } from './ai/itinerary-generator';
import { Trip } from '../types/travel';

function createGoaTestTrip(): Trip {
  const generated = generateSmartItinerary({
    origin: 'Nashik Road',
    destination: 'Goa',
    startDate: '2026-12-10',
    endDate: '2026-12-13',
    travelers: 2,
    budgetAmount: 50000,
    currency: 'INR',
    interests: ['culture', 'nature', 'food'],
    travelStyle: 'balanced',
    transportPreferences: ['private_car'],
    accommodationPreferences: 'boutique hotel',
    dietaryPreference: 'pure_veg',
  });
  return {
    id: 'trip-goa-rt-test',
    userId: 'usr-101',
    title: generated.title,
    origin: 'Nashik Road',
    destination: 'Goa',
    startDate: '2026-12-10',
    endDate: '2026-12-13',
    travelers: 2,
    budgetAmount: 50000,
    currency: 'INR',
    travelStyle: 'balanced',
    interests: ['culture', 'nature', 'food'],
    transportPreferences: ['private_car'],
    accommodationPreferences: 'boutique hotel',
    dietaryPreference: 'pure_veg',
    status: 'upcoming',
    routeOptions: generated.routeOptions,
    selectedRouteId: generated.routeOptions?.[0]?.id,
    itineraryVersion: 1,
    itinerary: generated.days,
    expenses: [
      { id: 'e1', tripId: 'trip-goa-rt-test', category: 'transport', description: 'Road Transit', estimatedAmount: 8000, actualAmount: 8000, currency: 'INR', expenseDate: '2026-12-10' },
      { id: 'e2', tripId: 'trip-goa-rt-test', category: 'accommodation', description: 'Hotel Stay', estimatedAmount: 18000, actualAmount: 18000, currency: 'INR', expenseDate: '2026-12-10' },
      { id: 'e3', tripId: 'trip-goa-rt-test', category: 'food', description: 'Meals', estimatedAmount: 10000, actualAmount: 10000, currency: 'INR', expenseDate: '2026-12-10' },
      { id: 'e4', tripId: 'trip-goa-rt-test', category: 'attractions', description: 'Tickets', estimatedAmount: 6000, actualAmount: 6000, currency: 'INR', expenseDate: '2026-12-10' },
    ],
    members: [],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };
}

test('TEST 1-4: Selecting Option 1, 2, and 3 produces genuinely distinct itineraries, stopovers, and expenses', () => {
  const trip = createGoaTestTrip();
  const options = trip.routeOptions || [];
  assert.equal(options.length, 3, 'Nashik -> Goa should have 3 distinct corridor options');

  const res1 = regenerateItineraryForRoute(trip, options[0].id);
  const res2 = regenerateItineraryForRoute({ ...trip, ...res1 }, options[1].id);
  const res3 = regenerateItineraryForRoute({ ...trip, ...res1, ...res2 }, options[2].id);

  assert.equal(res1.selectedRouteId, 'route-kolhapur-amboli');
  assert.equal(res2.selectedRouteId, 'route-pune-satara');
  assert.equal(res3.selectedRouteId, 'route-konkan-coastal');

  const day1Title1 = res1.itinerary[0].activities.map(a => a.title).join(' | ');
  const day1Title2 = res2.itinerary[0].activities.map(a => a.title).join(' | ');
  const day1Title3 = res3.itinerary[0].activities.map(a => a.title).join(' | ');

  assert.ok(day1Title1.toLowerCase().includes('kolhapur'), 'Option 1 must include Kolhapur halt');
  assert.ok(day1Title2.toLowerCase().includes('shaniwar wada') || day1Title2.toLowerCase().includes('pune'), 'Option 2 must include Pune heritage stop');
  assert.ok(day1Title3.toLowerCase().includes('ganpatipule') || day1Title3.toLowerCase().includes('nh66'), 'Option 3 must include Konkan NH66 coastal stop');

  assert.notEqual(day1Title1, day1Title2);
  assert.notEqual(day1Title2, day1Title3);
  assert.notEqual(day1Title1, day1Title3);

  // Version monotonically increments
  assert.ok(res2.itineraryVersion > res1.itineraryVersion);
  assert.ok(res3.itineraryVersion > res2.itineraryVersion);
});

test('TEST 1-4 (Tithal): Nashik -> Tithal Beach switches cleanly between Saputara, Saptashrungi, and Express NH848', () => {
  const generated = generateSmartItinerary({
    origin: 'Nashik Road',
    destination: 'Tithal Beach, Valsad',
    startDate: '2026-12-10',
    endDate: '2026-12-12',
    travelers: 2,
    budgetAmount: 30000,
    currency: 'INR',
    interests: ['nature', 'culture'],
    travelStyle: 'balanced',
    transportPreferences: ['private_car'],
    accommodationPreferences: 'boutique hotel',
  });
  const trip: Trip = {
    id: 'trip-tithal-rt',
    userId: 'usr-101',
    title: generated.title,
    origin: 'Nashik Road',
    destination: 'Tithal Beach, Valsad',
    startDate: '2026-12-10',
    endDate: '2026-12-12',
    travelers: 2,
    budgetAmount: 30000,
    currency: 'INR',
    travelStyle: 'balanced',
    interests: ['nature', 'culture'],
    transportPreferences: ['private_car'],
    accommodationPreferences: 'boutique hotel',
    dietaryPreference: 'pure_veg',
    status: 'upcoming',
    routeOptions: generated.routeOptions,
    itinerary: generated.days,
    expenses: [],
    members: [],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };

  const opt1 = regenerateItineraryForRoute(trip, 'route-saputara-halt');
  const opt2 = regenerateItineraryForRoute(trip, 'route-shaktipeeth-halt');
  const opt3 = regenerateItineraryForRoute(trip, 'route-direct-express');

  assert.ok(opt1.itinerary[0].summary.toLowerCase().includes('saputara'));
  assert.ok(opt2.itinerary[0].summary.toLowerCase().includes('saptashrungi'));
  assert.ok(opt3.itinerary[0].summary.toLowerCase().includes('express'));
});

test('TEST 5 & 10: Persistence round-trip restores selectedRouteId, itineraryVersion, and matching itinerary', () => {
  const trip = createGoaTestTrip();
  const res2 = regenerateItineraryForRoute(trip, 'route-pune-satara');
  const savedTrip: Trip = {
    ...trip,
    selectedRouteId: res2.selectedRouteId,
    routeOptions: res2.routeOptions,
    routeValidation: res2.routeValidation,
    itinerary: res2.itinerary,
    expenses: res2.expenses,
    itineraryVersion: res2.itineraryVersion,
    itineraryVersionId: res2.itineraryVersionId,
    routeLastUpdatedAt: res2.routeLastUpdatedAt,
  };

  const reloaded = JSON.parse(JSON.stringify(savedTrip)) as Trip;
  assert.equal(reloaded.selectedRouteId, 'route-pune-satara');
  assert.equal(reloaded.itineraryVersion, 2);
  assert.equal(reloaded.routeOptions?.find(o => o.isSelected)?.id, 'route-pune-satara');
  assert.ok(reloaded.itinerary[0].summary.includes('Pune'));
});

test('TEST 6: Route selection guard discards stale out-of-order responses', () => {
  const guard = createRouteSelectionGuard();
  const req1 = guard.startRequest('trip-1', 'route-opt-1');
  const req2 = guard.startRequest('trip-1', 'route-opt-2');

  assert.equal(guard.isLatest('trip-1', req1), false, 'Older request #1 must be rejected as stale');
  assert.equal(guard.isLatest('trip-1', req2), true, 'Latest request #2 must be accepted');
  assert.equal(guard.getActiveRouteId('trip-1'), 'route-opt-2');
});

test('TEST 7: San Francisco -> Kyoto rejects continuous driving and produces honest multimodal flight + rail options', () => {
  const validation = validateRouteFeasibility('San Francisco, CA', 'Kyoto, Japan', 'drive');
  assert.equal(validation.isContinuousDriveFeasible, false, 'Pacific Ocean crossing MUST reject driving');
  assert.equal(validation.feasibility, 'multimodal_required');
  assert.ok(validation.reason.toLowerCase().includes('pacific'), 'Reason must cite Pacific Ocean');

  // Even if legacy fake driving options exist, ensureValidRouteOptionsForTrip replaces them!
  const fakeLegacyDriving = [
    {
      id: 'route-opt-scenic-halt',
      title: 'Option 1: Scenic Waypoint Halt Route (San Francisco, CA to Kyoto, Japan)',
      routePath: 'San Francisco -> Midway Halt -> Kyoto',
      distanceKm: 405,
      drivingDuration: '6h driving time',
      haltSpot: 'Midway Halt',
      description: 'Fake driving route',
      highlights: [],
      isSelected: true,
    },
  ];
  const fixed = ensureValidRouteOptionsForTrip(fakeLegacyDriving, 'San Francisco, CA', 'Kyoto, Japan', 5, 'drive');
  assert.equal(fixed.validation.isContinuousDriveFeasible, false);
  assert.ok(fixed.routeOptions.every(o => o.transportMode === 'multimodal'), 'Must replace fake driving with multimodal');
  assert.ok(fixed.routeOptions.some(o => o.id.includes('kix')), 'Should include SFO -> KIX gateway');
  assert.ok(fixed.routeOptions.some(o => o.id.includes('shinkansen')), 'Should include Tokyo HND + Shinkansen gateway');
  assert.ok(
    fixed.routeOptions[0].segments?.some(s => s.mode === 'flight'),
    'Flight must be represented as explicit flight segment, never driving'
  );

  // Switching between KIX direct and Tokyo+Shinkansen changes Day 1 itinerary!
  const mmTrip: Trip = {
    id: 'trip-sf-kyoto',
    userId: 'usr-101',
    title: 'SF to Kyoto',
    origin: 'San Francisco, CA',
    destination: 'Kyoto, Japan',
    startDate: '2026-11-10',
    endDate: '2026-11-15',
    travelers: 2,
    budgetAmount: 150000,
    currency: 'INR',
    travelStyle: 'balanced',
    interests: ['culture', 'food'],
    transportPreferences: ['walking'],
    accommodationPreferences: 'boutique',
    dietaryPreference: 'veg_nonveg',
    status: 'upcoming',
    routeOptions: fixed.routeOptions,
    routeValidation: fixed.validation,
    itinerary: [],
    expenses: [],
    members: [],
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
  };
  const kixPlan = regenerateItineraryForRoute(mmTrip, fixed.routeOptions[0].id);
  const tokyoPlan = regenerateItineraryForRoute(mmTrip, fixed.routeOptions[1].id);
  assert.ok(kixPlan.itinerary[0].activities.some(a => a.title.toLowerCase().includes('haruka') || a.title.toLowerCase().includes('kix')));
  assert.ok(tokyoPlan.itinerary[0].activities.some(a => a.title.toLowerCase().includes('shinkansen')));
});

test('TEST 8: Expenses stay synchronized without compounding multipliers across repeated route switches', () => {
  const trip = createGoaTestTrip();
  const baseTransport = trip.expenses.find(e => e.category === 'transport')!.estimatedAmount;
  const exp1 = recalculateExpensesForRoute(trip, trip.routeOptions![0]);
  const exp2 = recalculateExpensesForRoute({ ...trip, expenses: exp1 }, trip.routeOptions![0]);

  const t1 = exp1.find(e => e.category === 'transport')!.actualAmount;
  const t2 = exp2.find(e => e.category === 'transport')!.actualAmount;
  assert.equal(t1, t2, 'Re-selecting same route must NOT compound expense multipliers');
  assert.ok(t1 >= baseTransport, 'Scenic route with midway halt should reflect higher transport estimate than baseline');
});

test('TEST 9: Unknown route ID throws cleanly so caller preserves previous valid itinerary', () => {
  const trip = createGoaTestTrip();
  assert.throws(() => regenerateItineraryForRoute(trip, 'nonexistent-route-id'), /not found/i);
});

test('Universal corridor routes generate distinct Day 1 plans for Express vs Scenic vs Heritage', () => {
  const generated = generateSmartItinerary({
    origin: 'New Delhi',
    destination: 'Jaipur',
    startDate: '2026-12-01',
    endDate: '2026-12-04',
    travelers: 2,
    budgetAmount: 40000,
    currency: 'INR',
    interests: ['culture'],
    travelStyle: 'balanced',
    transportPreferences: ['private_car'],
    accommodationPreferences: 'boutique',
  });
  const trip: Trip = {
    id: 'trip-del-jai',
    userId: 'usr-101',
    title: generated.title,
    origin: 'New Delhi',
    destination: 'Jaipur',
    startDate: '2026-12-01',
    endDate: '2026-12-04',
    travelers: 2,
    budgetAmount: 40000,
    currency: 'INR',
    travelStyle: 'balanced',
    interests: ['culture'],
    transportPreferences: ['private_car'],
    accommodationPreferences: 'boutique',
    dietaryPreference: 'veg_nonveg',
    status: 'upcoming',
    routeOptions: generated.routeOptions,
    itinerary: generated.days,
    expenses: [],
    members: [],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };

  const scenic = regenerateItineraryForRoute(trip, 'route-opt-scenic-halt');
  const express = regenerateItineraryForRoute(trip, 'route-opt-direct-express');
  const heritage = regenerateItineraryForRoute(trip, 'route-opt-heritage-detour');

  assert.notEqual(scenic.itinerary[0].summary, express.itinerary[0].summary);
  assert.notEqual(express.itinerary[0].summary, heritage.itinerary[0].summary);
  assert.ok(scenic.expenses.length === 6);
  assert.ok(
    express.expenses.find(e => e.category === 'transport')!.actualAmount <
      heritage.expenses.find(e => e.category === 'transport')!.actualAmount,
    'Express route must cost less in transport than heritage detour'
  );
});
