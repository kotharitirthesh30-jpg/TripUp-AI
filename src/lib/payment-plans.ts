import { z } from 'zod';
import { RouteOption, Trip } from '../types/travel';

export const PaymentPlanIdSchema = z.enum(['free', 'standard', 'premium']);
export type PaymentPlanId = z.infer<typeof PaymentPlanIdSchema>;

export const PaymentStatusSchema = z.enum(['pending', 'successful', 'failed', 'refunded']);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

export const TripAccessStatusSchema = z.enum(['locked', 'unlocked', 'revoked']);
export type TripAccessStatus = z.infer<typeof TripAccessStatusSchema>;

export interface PaymentPlanDefinition {
  id: PaymentPlanId;
  tierRank: number;
  name: string;
  shortLabel: string;
  routeTitle: string;
  displayPrice: string;
  priceInr: number;
  amountPaise: number;
  currency: 'INR';
  buttonText: string;
  requiresPayment: boolean;
  features: string[];
}

export const PAYMENT_PLANS: Record<PaymentPlanId, PaymentPlanDefinition> = {
  free: {
    id: 'free',
    tierRank: 0,
    name: 'Free Plan',
    shortLabel: 'FREE PLAN',
    routeTitle: 'Scenic Waypoint Halt Route',
    displayPrice: 'FREE – ₹0',
    priceInr: 0,
    amountPaise: 0,
    currency: 'INR',
    buttonText: 'Select Free Plan',
    requiresPayment: false,
    features: [
      'Basic trip itinerary',
      'Basic route information',
      'Main tourist attractions',
      'Basic travel information',
      'Basic trip overview',
    ],
  },
  standard: {
    id: 'standard',
    tierRank: 1,
    name: 'Standard Plan',
    shortLabel: 'STANDARD PLAN',
    routeTitle: 'Direct Express Corridor',
    displayPrice: '₹99',
    priceInr: 99,
    amountPaise: 9900,
    currency: 'INR',
    buttonText: 'Unlock for ₹99',
    requiresPayment: true,
    features: [
      'Complete trip itinerary & day-wise schedule',
      'Hotel & restaurant recommendations',
      'Tourist attractions, sightseeing & travel routes',
      'Estimated travel, accommodation & full trip budget',
      'Useful travel tips',
    ],
  },
  premium: {
    id: 'premium',
    tierRank: 2,
    name: 'Premium Plan',
    shortLabel: 'PREMIUM PLAN',
    routeTitle: 'Historic & Sacred Heritage Detour',
    displayPrice: '₹199',
    priceInr: 199,
    amountPaise: 19900,
    currency: 'INR',
    buttonText: 'Unlock Premium for ₹199',
    requiresPayment: true,
    features: [
      'Everything in the ₹99 Standard Plan',
      'Detailed heritage destinations, monuments & sacred temples',
      'Premium sightseeing & hotel recommendations',
      'Restaurant, food & special travel recommendations',
      'Additional cultural experiences & detailed routes',
    ],
  },
};

export interface PaymentRecord {
  id: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  tripId: string;
  tripTitle: string;
  destination: string;
  routeId: string;
  routeTitle: string;
  planId: PaymentPlanId;
  planName: string;
  priceInr: number;
  amountPaise: number;
  currency: 'INR';
  razorpayOrderId: string;
  razorpayPaymentId: string;
  status: PaymentStatus;
  accessStatus: TripAccessStatus;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
  paidAt?: string;
}

export interface TripEntitlement {
  id: string;
  userId: string;
  tripId: string;
  unlockedPlan: PaymentPlanId;
  selectedRouteId: string;
  selectedRouteTitle: string;
  paymentId: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  accessStatus: TripAccessStatus;
  unlockedAt: string;
  updatedAt: string;
}

export interface HotelRecommendation {
  name: string;
  tier: 'Standard Comfort' | 'Premium Heritage';
  area: string;
  estimatedNightlyInr: number;
  highlights: string;
}

export interface RestaurantRecommendation {
  name: string;
  cuisine: string;
  dietaryTag: string;
  estimatedMealInr: number;
  mustTry: string;
}

export interface HeritageSiteHighlight {
  name: string;
  eraOrSignificance: string;
  category: 'Monument' | 'Sacred Temple & Pilgrimage' | 'Cultural Experience';
  bestTimeToVisit: string;
  guidance: string;
}

export interface StandardPlanPackage {
  planId: 'standard';
  routeSummary: string;
  dayWiseScheduleCount: number;
  hotelRecommendations: HotelRecommendation[];
  restaurantRecommendations: RestaurantRecommendation[];
  sightseeingHighlights: string[];
  expenseEstimates: {
    travelEstimateInr: number;
    accommodationEstimateInr: number;
    foodAndSightseeingInr: number;
    totalEstimatedBudgetInr: number;
    perTravelerEstimateInr: number;
    currencyNote: string;
  };
  travelTips: string[];
}

export interface PremiumPlanPackage {
  planId: 'premium';
  heritageDestinationOverview: string;
  historicalMonuments: HeritageSiteHighlight[];
  sacredTemplesAndPilgrimage: HeritageSiteHighlight[];
  premiumHotelRecommendations: HotelRecommendation[];
  culturalExperiences: string[];
  specialTravelRecommendations: string[];
}

export interface UnlockedTripContentResponse {
  tripId: string;
  unlockedPlan: PaymentPlanId;
  accessStatus: TripAccessStatus;
  selectedRouteId: string;
  freeOverview: {
    title: string;
    routeSummary: string;
    totalDays: number;
    mainAttractions: string[];
    basicTravelInfo: string;
  };
  standardPackage?: StandardPlanPackage;
  premiumPackage?: PremiumPlanPackage;
}

export function getPlanRank(planId: PaymentPlanId): number {
  return PAYMENT_PLANS[planId]?.tierRank ?? 0;
}

export function isPlanUnlockedForTier(
  unlockedPlan: PaymentPlanId | null | undefined,
  requestedPlan: PaymentPlanId
): boolean {
  if (requestedPlan === 'free') return true;
  if (!unlockedPlan) return false;
  return getPlanRank(unlockedPlan) >= getPlanRank(requestedPlan);
}

/**
 * Maps an existing route option card (by ID, title keywords, or position 0/1/2)
 * to its pricing plan:
 * - Option 1 (Scenic Waypoint Halt Route) -> free (₹0)
 * - Option 2 (Direct Express Corridor) -> standard (₹99)
 * - Option 3 (Historic & Sacred Heritage Detour) -> premium (₹199)
 */
export function resolvePlanForRouteOption(option: RouteOption, index: number): PaymentPlanDefinition {
  const idLower = (option.id || '').toLowerCase();
  const titleLower = (option.title || '').toLowerCase();

  if (index === 0 || idLower.includes('scenic') || titleLower.includes('scenic waypoint')) {
    return PAYMENT_PLANS.free;
  }
  if (index === 1 || idLower.includes('direct-express') || titleLower.includes('direct express')) {
    return PAYMENT_PLANS.standard;
  }
  if (index === 2 || idLower.includes('heritage') || titleLower.includes('heritage detour')) {
    return PAYMENT_PLANS.premium;
  }

  // Fallback by index order
  if (index === 0) return PAYMENT_PLANS.free;
  if (index === 1) return PAYMENT_PLANS.standard;
  return PAYMENT_PLANS.premium;
}

/**
 * Provides default 3 route options for trips (like pre-seeded trips) that do not yet have routeOptions attached,
 * matching the exact existing TripUp AI three-option structure without altering generated routes.
 */
export function buildDefaultRouteOptionsForTrip(
  origin: string,
  destination: string,
  durationDays: number = 3
): RouteOption[] {
  const origName = origin || 'Origin';
  const destName = destination || 'Destination';
  const days = Math.max(1, durationDays);

  return [
    {
      id: 'route-opt-scenic-halt',
      title: `Option 1: Scenic Waypoint Halt Route (${origName} to ${destName})`,
      routePath: `${origName} ➔ Scenic Mid-Route Waypoint (1-Day Halt) ➔ ${destName}`,
      distanceKm: Math.round(180 + days * 45),
      drivingDuration: `${Math.round(4 + days * 0.5)}h driving time (with curated midway halt)`,
      haltSpot: `Scenic Countryside & Cultural Waypoint en route to ${destName}`,
      description: `Includes a dedicated stopover between ${origName} and ${destName} exploring local country markets, scenic viewpoints, and main landmarks before arriving.`,
      highlights: ['Scenic Highway Overlooks', 'Midway Cultural Town Halt', 'Main Tourist Attractions'],
      badge: 'Midway Halt Route (Recommended)',
      isSelected: true,
    },
    {
      id: 'route-opt-direct-express',
      title: `Option 2: Direct Express Corridor (${origName} to ${destName})`,
      routePath: `${origName} ➔ Express Highway Corridor ➔ ${destName}`,
      distanceKm: Math.round(150 + days * 35),
      drivingDuration: `${Math.round(3 + days * 0.4)}h direct driving transit`,
      haltSpot: 'Expressway Food Plaza & Coffee Break',
      description: `Fastest direct corridor minimizing road detours to give you maximum time exploring detailed schedules, curated hotels, dining, and complete budgeting at ${destName}.`,
      highlights: ['Direct Highway Corridor', 'Curated Hotels & Dining', 'Complete Trip Budget'],
      badge: 'Fastest Direct Route',
      isSelected: false,
    },
    {
      id: 'route-opt-heritage-detour',
      title: `Option 3: Historic & Sacred Heritage Detour (${origName} to ${destName})`,
      routePath: `${origName} ➔ Ancient Fort & Shrine Waypoint ➔ ${destName}`,
      distanceKm: Math.round(195 + days * 48),
      drivingDuration: `${Math.round(4.5 + days * 0.5)}h drive with heritage stop`,
      haltSpot: 'Historic Monument & Ancient Shrine',
      description: `Follows a historic trade route with excursions to ancient monuments, sacred temples, premium heritage stays, and curated cultural experiences at ${destName}.`,
      highlights: ['Ancient Monuments', 'Sacred Temple & Shrine Darshan', 'Premium Heritage Stays'],
      badge: 'Heritage & Pilgrimage Choice',
      isSelected: false,
    },
  ];
}

/**
 * Guarantees every trip always has all 3 route selection cards corresponding to:
 * - Index 0: Free Plan (FREE – ₹0)
 * - Index 1: Standard Plan (₹99)
 * - Index 2: Premium Plan (₹199)
 * Preserves any AI-generated options and fills missing slots from defaults.
 */
export function ensureThreeRouteOptions(
  existing: RouteOption[] | undefined | null,
  origin: string,
  destination: string,
  durationDays: number = 3
): RouteOption[] {
  const defaults = buildDefaultRouteOptionsForTrip(origin, destination, durationDays);
  if (!Array.isArray(existing) || existing.length === 0) {
    return defaults;
  }
  const normalized = existing.slice(0, 3);
  while (normalized.length < 3) {
    normalized.push(defaults[normalized.length]);
  }
  return normalized;
}

export interface TripPlanContextInput {
  tripId: string;
  title: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  travelers: number;
  budgetAmount: number;
  currency: string;
  travelStyle?: string;
  dietaryPreference?: string;
  accommodationPreferences?: string;
  routeOptions?: RouteOption[];
  itinerary?: Array<{
    dayNumber: number;
    date: string;
    summary: string;
    activities: Array<{
      title: string;
      description: string;
      address?: string;
      category?: string;
      estimatedCost?: number;
      startTime?: string;
      endTime?: string;
    }>;
  }>;
}

export function extractTripPlanContext(trip: Trip): TripPlanContextInput {
  return {
    tripId: trip.id,
    title: trip.title,
    origin: trip.origin,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    travelers: trip.travelers,
    budgetAmount: trip.budgetAmount,
    currency: trip.currency,
    travelStyle: trip.travelStyle,
    dietaryPreference: trip.dietaryPreference,
    accommodationPreferences: trip.accommodationPreferences,
    routeOptions: trip.routeOptions,
    itinerary: (trip.itinerary || []).map(day => ({
      dayNumber: day.dayNumber,
      date: day.date,
      summary: day.summary,
      activities: (day.activities || []).map(act => ({
        title: act.title,
        description: act.description,
        address: act.address,
        category: act.category,
        estimatedCost: act.estimatedCost,
        startTime: act.startTime,
        endTime: act.endTime,
      })),
    })),
  };
}

/**
 * Generates server-protected Standard Plan (₹99) content tailored to the user's actual trip.
 */
export function buildStandardPlanPackage(ctx: TripPlanContextInput): StandardPlanPackage {
  const dest = ctx.destination || 'Your Destination';
  const orig = ctx.origin || 'Origin';
  const days = Math.max(1, ctx.itinerary?.length || 3);
  const travelers = Math.max(1, Number(ctx.travelers) || 2);
  const isPureVeg = ctx.dietaryPreference === 'pure_veg' || ctx.dietaryPreference === 'vegan';
  const dietaryLabel = isPureVeg ? '100% Pure Vegetarian / Satvik' : 'Local & Multi-Cuisine';

  const activities = (ctx.itinerary || []).flatMap(d => d.activities || []);
  const sightseeingHighlights = activities
    .map(a => `${a.title}${a.startTime ? ` (${a.startTime})` : ''}`)
    .slice(0, 8);

  const nightlyBase = ctx.travelStyle === 'packed' ? 4200 : ctx.travelStyle === 'relaxed' ? 5800 : 4900;
  const accommodationEstimateInr = Math.round(nightlyBase * Math.max(1, days - 1 || 1) * Math.ceil(travelers / 2));
  const travelEstimateInr = Math.round((2200 + days * 950) * Math.max(1, Math.ceil(travelers / 2)));
  const foodAndSightseeingInr = Math.round(days * 1650 * travelers);
  const totalEstimatedBudgetInr = accommodationEstimateInr + travelEstimateInr + foodAndSightseeingInr;
  const perTravelerEstimateInr = Math.round(totalEstimatedBudgetInr / travelers);

  const expressRoute = (ctx.routeOptions || []).find(r =>
    r.id.toLowerCase().includes('direct') || r.title.toLowerCase().includes('direct express')
  );

  return {
    planId: 'standard',
    routeSummary:
      expressRoute?.routePath || `${orig} ➔ Direct Express Corridor ➔ ${dest} (${days}-Day Complete Schedule)`,
    dayWiseScheduleCount: days,
    hotelRecommendations: [
      {
        name: `${dest.split(',')[0]} Central Boutique Residency`,
        tier: 'Standard Comfort',
        area: `Prime Central District, ${dest}`,
        estimatedNightlyInr: nightlyBase,
        highlights: `Ideal for ${ctx.accommodationPreferences || 'comfort stays'} with early check-in, breakfast, and direct transit access.`,
      },
      {
        name: `The Greenleaf Courtyard Inn, ${dest.split(',')[0]}`,
        tier: 'Standard Comfort',
        area: `Old Quarter & Promenade, ${dest}`,
        estimatedNightlyInr: Math.round(nightlyBase * 0.85),
        highlights: 'Walkable to key sightseeing stops, family-friendly suites, and verified local concierge.',
      },
    ],
    restaurantRecommendations: [
      {
        name: `${dest.split(',')[0]} Spice & Hearth Kitchen`,
        cuisine: 'Authentic Regional Specialties',
        dietaryTag: dietaryLabel,
        estimatedMealInr: 650 * travelers,
        mustTry: isPureVeg
          ? 'Signature regional vegetarian thali, seasonal farm greens, and traditional sweets'
          : 'Chef-curated regional tasting platter with fresh local delicacies',
      },
      {
        name: `Corridor Terrace Cafe & Bistro`,
        cuisine: 'Artisan Breakfast & Evening Dining',
        dietaryTag: dietaryLabel,
        estimatedMealInr: 480 * travelers,
        mustTry: 'Locally roasted coffee, freshly baked breads, and sunset regional bites',
      },
    ],
    sightseeingHighlights:
      sightseeingHighlights.length > 0
        ? sightseeingHighlights
        : [`${dest} Historic Center`, `${dest} Scenic Viewpoint`, `${dest} Cultural Quarter`],
    expenseEstimates: {
      travelEstimateInr,
      accommodationEstimateInr,
      foodAndSightseeingInr,
      totalEstimatedBudgetInr,
      perTravelerEstimateInr,
      currencyNote: `Estimated in INR for ${travelers} traveler(s) over ${days} day(s) along the Direct Express Corridor.`,
    },
    travelTips: [
      `Depart ${orig} before 07:30 AM to bypass peak corridor traffic and maximize Day 1 exploration in ${dest}.`,
      `Pre-book timed entry tickets for top ${dest.split(',')[0]} attractions at least 48 hours ahead.`,
      'Carry offline Google Maps for the express corridor and keep small local currency denominations for parking and markets.',
      `Buffer 30–45 minutes between afternoon sightseeing and evening dining for comfortable ${ctx.travelStyle || 'balanced'} pacing.`,
    ],
  };
}

/**
 * Generates server-protected Premium Plan (₹199) content tailored to the user's actual trip.
 * Always delivered alongside Standard Plan content once Premium is unlocked.
 */
export function buildPremiumPlanPackage(ctx: TripPlanContextInput): PremiumPlanPackage {
  const dest = ctx.destination || 'Your Destination';
  const city = dest.split(',')[0].trim();
  const orig = ctx.origin || 'Origin';

  const heritageRoute = (ctx.routeOptions || []).find(r =>
    r.id.toLowerCase().includes('heritage') || r.title.toLowerCase().includes('heritage')
  );

  const heritageActivities = (ctx.itinerary || [])
    .flatMap(d => d.activities || [])
    .filter(a => a.category === 'heritage' || a.category === 'culture' || a.category === 'architecture');

  const monuments: HeritageSiteHighlight[] = [
    {
      name: heritageActivities[0]?.title || `${city} Ancient Citadel & Heritage Quarter`,
      eraOrSignificance: `Historic architectural landmark and preserved royal/imperial precinct of ${city}.`,
      category: 'Monument',
      bestTimeToVisit: '07:30 AM – 09:30 AM (Golden Light & Low Crowds)',
      guidance:
        heritageActivities[0]?.description ||
        `Hire a certified heritage walk guide at the main gate to uncover century-old stonework, inscriptions, and panoramic ramparts.`,
    },
    {
      name: heritageActivities[1]?.title || `${city} Royal Craft Museum & Historic Trade Pavilion`,
      eraOrSignificance: `Showcases traditional artistry, historic textiles, and regional trade history connecting ${orig} and ${city}.`,
      category: 'Monument',
      bestTimeToVisit: '11:00 AM – 01:00 PM (Sheltered Midday Visit)',
      guidance: 'Allocate 90 minutes to explore curated archival galleries and artisan restoration workshops.',
    },
  ];

  const sacredSites: HeritageSiteHighlight[] = [
    {
      name: `${city} Ancient Sacred Temple & Sanctum Shrine`,
      eraOrSignificance: `Revered spiritual and pilgrimage sanctuary celebrated for timeless stone carvings and morning rituals.`,
      category: 'Sacred Temple & Pilgrimage',
      bestTimeToVisit: '06:30 AM – 08:00 AM (Morning Aarti / Quiet Darshan)',
      guidance: 'Dress modestly (shoulders and knees covered). Visit during early morning darshan for serene acoustics and blessings.',
    },
    {
      name: heritageRoute?.haltSpot || `En Route Historic Shrine & Pilgrimage Waypoint (${orig} ➔ ${city})`,
      eraOrSignificance: 'Century-old spiritual stopover along the traditional heritage corridor.',
      category: 'Sacred Temple & Pilgrimage',
      bestTimeToVisit: 'Late Afternoon / Sunset Bell Ceremony',
      guidance: 'Pair your shrine visit with a stroll through the adjoining heritage flower and prasad bazaar.',
    },
  ];

  return {
    planId: 'premium',
    heritageDestinationOverview: `Your Premium Heritage & Cultural Dossier for ${dest} expands the Standard itinerary with curated historical monuments, sacred temple & pilgrimage circuits, luxury heritage stays, and immersive local traditions along the ${heritageRoute?.title || 'Historic & Sacred Heritage Detour'}.`,
    historicalMonuments: monuments,
    sacredTemplesAndPilgrimage: sacredSites,
    premiumHotelRecommendations: [
      {
        name: `The Imperial Heritage Palace & Sanctuary, ${city}`,
        tier: 'Premium Heritage',
        area: `Historic Heritage Enclave, ${dest}`,
        estimatedNightlyInr: 11500,
        highlights: 'Restored heritage architecture, private courtyard dining, guided morning temple walks, and spa retreat.',
      },
      {
        name: `${city} Grand Horizon Luxury Retreat`,
        tier: 'Premium Heritage',
        area: `Panoramic Ridge / Old Town Overlook, ${dest}`,
        estimatedNightlyInr: 9200,
        highlights: 'Boutique luxury suites, private chauffeur transfers, and curated regional chef tasting dinners.',
      },
    ],
    culturalExperiences: [
      `Private sunset architectural walk & storytelling session in ${city}'s oldest artisan lanes`,
      `Traditional culinary tasting and live heritage craft demonstration with local masters in ${city}`,
      `Reserved seating for evening classical music, ceremonial tea/aarti, or regional cultural performance`,
    ],
    specialTravelRecommendations: [
      `Request a local heritage scholar guide for ${city}'s historic monuments to unlock hidden courtyards and photography angles.`,
      'Schedule sacred temple visits early in the morning before midday crowds, followed by a heritage breakfast nearby.',
      'Combine the historic corridor detour with scenic sunset stops for memorable photography without extending driving fatigue.',
    ],
  };
}
