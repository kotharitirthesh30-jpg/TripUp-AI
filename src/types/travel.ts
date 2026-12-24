import { z } from 'zod';

// Travel Categories
export const TravelCategorySchema = z.enum([
  'culture',
  'nature',
  'food',
  'adventure',
  'relaxation',
  'architecture',
  'art',
  'shopping',
  'heritage'
]);

export type TravelCategory = z.infer<typeof TravelCategorySchema>;

// Expense Category
export const ExpenseCategorySchema = z.enum([
  'transport',
  'accommodation',
  'food',
  'attractions',
  'shopping',
  'other'
]);

export type ExpenseCategory = z.infer<typeof ExpenseCategorySchema>;

// Activity Option / Alternative Choice
export const ActivityOptionSchema = z.object({
  id: z.string(),
  title: z.string().min(1, 'Title is required'),
  description: z.string(),
  placeId: z.string().optional(),
  address: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  category: TravelCategorySchema.default('culture'),
  estimatedCost: z.number().nonnegative().default(0),
  badge: z.string().optional(), // e.g. "Scenic Choice", "Heritage Option", "Spiritual Route", "Beach Adventure"
});

export type ActivityOption = z.infer<typeof ActivityOptionSchema>;

// Activity Schema
export const ActivitySchema = z.object({
  id: z.string(),
  title: z.string().min(1, 'Title is required'),
  description: z.string(),
  placeId: z.string().optional(),
  address: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Invalid time format (HH:mm)'),
  endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Invalid time format (HH:mm)'),
  durationMinutes: z.number().positive('Duration must be positive'),
  estimatedCost: z.number().nonnegative('Cost cannot be negative'),
  currency: z.string().default('USD'),
  category: TravelCategorySchema.default('culture'),
  sortOrder: z.number().int().nonnegative().default(0),
  sourceUrl: z.string().optional(),
  verificationStatus: z.enum(['verified', 'suggested']).default('verified'),
  weatherNote: z.string().optional(),
  options: z.array(ActivityOptionSchema).optional(),
  selectedOptionId: z.string().optional(),
});

export type Activity = z.infer<typeof ActivitySchema>;

// Route Segment Schema (single mode leg: drive, flight, rail, transfer, walk, bicycle, ferry)
export const RouteSegmentModeSchema = z.enum([
  'drive',
  'flight',
  'rail',
  'ferry',
  'transfer',
  'walk',
  'bicycle',
]);
export type RouteSegmentMode = z.infer<typeof RouteSegmentModeSchema>;

export const RouteSegmentSchema = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  mode: RouteSegmentModeSchema,
  distanceKm: z.number().nonnegative().nullable().optional(),
  durationMinutes: z.number().nonnegative().nullable().optional(),
  distanceLabel: z.string(),
  durationLabel: z.string(),
  dataSource: z.enum(['google_routes', 'estimated', 'unavailable']).default('estimated'),
  provider: z.string().optional(),
  note: z.string().optional(),
  isTransfer: z.boolean().optional(),
});
export type RouteSegment = z.infer<typeof RouteSegmentSchema>;

export const RouteWaypointSchema = z.object({
  id: z.string(),
  name: z.string(),
  address: z.string().optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  role: z.enum(['origin', 'airport', 'halt', 'scenic', 'heritage', 'destination']).default('halt'),
  stayDurationMinutes: z.number().int().nonnegative().optional(),
  isOvernightHalt: z.boolean().optional(),
  description: z.string().optional(),
  category: TravelCategorySchema.optional(),
});
export type RouteWaypoint = z.infer<typeof RouteWaypointSchema>;

export const RouteValidationSummarySchema = z.object({
  requestedMode: z.string().default('drive'),
  isContinuousDriveFeasible: z.boolean(),
  feasibility: z.enum(['land_connected', 'multimodal_required', 'unknown_location']),
  reason: z.string(),
  originCoords: z.object({ lat: z.number(), lng: z.number() }).optional(),
  destinationCoords: z.object({ lat: z.number(), lng: z.number() }).optional(),
  originRegion: z.string().optional(),
  destinationRegion: z.string().optional(),
  straightLineKm: z.number().nonnegative().nullable().optional(),
  recommendedMode: z.enum(['drive', 'multimodal']).default('drive'),
  checkedAt: z.string(),
  provider: z.string().optional(),
});
export type RouteValidationSummary = z.infer<typeof RouteValidationSummarySchema>;

// Route Waypoint Halt Option
export const RouteOptionSchema = z.object({
  id: z.string(),
  title: z.string(),
  routePath: z.string(),
  distanceKm: z.number(),
  drivingDuration: z.string(),
  haltSpot: z.string(),
  description: z.string(),
  highlights: z.array(z.string()),
  badge: z.string().optional(),
  isSelected: z.boolean().default(false),
  // Enhanced authoritative route metadata (optional for backward compatibility)
  routeType: z.enum(['scenic', 'express', 'heritage', 'multimodal', 'direct']).optional(),
  transportMode: z.enum(['drive', 'multimodal', 'flight', 'rail', 'transit']).optional(),
  originLocation: z.string().optional(),
  destinationLocation: z.string().optional(),
  orderedDestinations: z.array(z.string()).optional(),
  waypoints: z.array(RouteWaypointSchema).optional(),
  segments: z.array(RouteSegmentSchema).optional(),
  stopoverCount: z.number().int().nonnegative().optional(),
  hasOvernightHalt: z.boolean().optional(),
  provider: z.string().optional(),
  validationStatus: z.enum(['verified', 'multimodal_required', 'estimated_corridor', 'unavailable']).optional(),
  validationMessage: z.string().optional(),
  isFeasible: z.boolean().optional(),
  durationMinutes: z.number().nonnegative().nullable().optional(),
  geometryPath: z.array(z.object({ lat: z.number(), lng: z.number() })).optional(),
  dataSource: z.enum(['google_routes', 'curated_corridor', 'multimodal_planner', 'unavailable']).optional(),
  routeHash: z.string().optional(),
});

export type RouteOption = z.infer<typeof RouteOptionSchema>;

// Itinerary Day Schema
export const ItineraryDaySchema = z.object({
  id: z.string(),
  dayNumber: z.number().int().positive(),
  date: z.string(), // YYYY-MM-DD
  summary: z.string(),
  routeSegment: z.string().optional(),
  haltNote: z.string().optional(),
  dayThemeOptions: z.array(z.string()).optional(),
  selectedDayTheme: z.string().optional(),
  activities: z.array(ActivitySchema),
});

export type ItineraryDay = z.infer<typeof ItineraryDaySchema>;

// Expense Item Schema
export const ExpenseSchema = z.object({
  id: z.string(),
  tripId: z.string(),
  category: ExpenseCategorySchema,
  description: z.string().min(1, 'Description is required'),
  estimatedAmount: z.number().nonnegative(),
  actualAmount: z.number().nonnegative(),
  currency: z.string().default('USD'),
  expenseDate: z.string(), // YYYY-MM-DD
  createdAt: z.string().optional(),
});

export type Expense = z.infer<typeof ExpenseSchema>;

// Trip Member / Companion
export const TripMemberRoleSchema = z.enum(['owner', 'editor', 'viewer']);
export type TripMemberRole = z.infer<typeof TripMemberRoleSchema>;

export const TripMemberSchema = z.object({
  id: z.string(),
  tripId: z.string(),
  email: z.string().email(),
  name: z.string(),
  role: TripMemberRoleSchema,
  avatarUrl: z.string().optional(),
  joinedAt: z.string(),
});

export type TripMember = z.infer<typeof TripMemberSchema>;

// Dietary Options
export const DietaryPreferenceSchema = z.enum([
  'pure_veg',      // Pure Veg (Strict Vegetarian / Jain friendly)
  'veg_nonveg',    // Veg & Non-Veg (Mixed / Flexible)
  'only_nonveg',   // Only Non-Veg (Poultry, Meat & Seafood specialty)
  'vegan',         // Vegan (Plant-based)
  'halal',         // Halal certified
  'kosher',        // Kosher
  'gluten_free',   // Gluten-Free / Celiac
]);

export type DietaryPreference = z.infer<typeof DietaryPreferenceSchema>;

// Destination Coverage & Optimization Schemas
export const DestinationPrioritySchema = z.enum([
  'must_visit',
  'high',
  'normal',
  'optional',
]);
export type DestinationPriority = z.infer<typeof DestinationPrioritySchema>;

export const DestinationVerificationStatusSchema = z.enum([
  'verified',
  'unverified',
  'ambiguous',
  'needs_clarification',
]);
export type DestinationVerificationStatus = z.infer<typeof DestinationVerificationStatusSchema>;

export const DestinationSchedulingStatusSchema = z.enum([
  'scheduled',
  'optional',
  'infeasible',
  'temporarily_unavailable',
  'unverified',
  'needs_clarification',
]);
export type DestinationSchedulingStatus = z.infer<typeof DestinationSchedulingStatusSchema>;

export const CandidateLocationMatchSchema = z.object({
  name: z.string(),
  address: z.string(),
  city: z.string().optional(),
  neighborhood: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  placeId: z.string().optional(),
  category: TravelCategorySchema.optional(),
  estimatedDurationMinutes: z.number().positive().optional(),
});
export type CandidateLocationMatch = z.infer<typeof CandidateLocationMatchSchema>;

export const RequestedDestinationItemSchema = z.object({
  id: z.string(),
  requestedName: z.string().min(1),
  resolvedName: z.string().optional(),
  city: z.string().optional(),
  neighborhood: z.string().optional(),
  address: z.string().optional(),
  placeId: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  category: TravelCategorySchema.default('culture'),
  priority: DestinationPrioritySchema.default('normal'),
  estimatedDurationMinutes: z.number().positive().default(90),
  estimatedCost: z.number().nonnegative().default(0),
  openingHourStart: z.string().optional(), // HH:mm
  openingHourEnd: z.string().optional(),   // HH:mm
  closedDays: z.array(z.string()).optional(), // e.g. ['monday']
  isTemporarilyUnavailable: z.boolean().optional(),
  unavailableReason: z.string().optional(),
  notes: z.string().optional(),
  verificationStatus: DestinationVerificationStatusSchema.default('unverified'),
  clarificationPrompt: z.string().optional(),
  candidateMatches: z.array(CandidateLocationMatchSchema).optional(),
  schedulingStatus: DestinationSchedulingStatusSchema.default('unverified'),
  assignedDayId: z.string().optional(),
  assignedDayNumber: z.number().int().positive().optional(),
  assignedActivityId: z.string().optional(),
  assignedStartTime: z.string().optional(),
  assignedEndTime: z.string().optional(),
  unscheduledReason: z.string().optional(),
  clusterId: z.string().optional(),
  source: z.enum(['user_list', 'natural_language', 'post_generation']).default('user_list'),
});
export type RequestedDestinationItem = z.infer<typeof RequestedDestinationItemSchema>;

export const GeographicClusterSchema = z.object({
  id: z.string(),
  label: z.string(),
  city: z.string(),
  centerLat: z.number().optional(),
  centerLng: z.number().optional(),
  destinationIds: z.array(z.string()),
  assignedDayNumber: z.number().int().positive().optional(),
  totalEstimatedMinutes: z.number().nonnegative(),
});
export type GeographicCluster = z.infer<typeof GeographicClusterSchema>;

export const CoverageSummarySchema = z.object({
  totalRequested: z.number().int().nonnegative(),
  totalVerified: z.number().int().nonnegative(),
  totalScheduled: z.number().int().nonnegative(),
  totalOptional: z.number().int().nonnegative(),
  totalInfeasible: z.number().int().nonnegative(),
  totalUnavailable: z.number().int().nonnegative(),
  totalUnverified: z.number().int().nonnegative(),
  totalNeedsClarification: z.number().int().nonnegative(),
  coveragePercent: z.number().min(0).max(100),
  mustVisitTotal: z.number().int().nonnegative(),
  mustVisitScheduled: z.number().int().nonnegative(),
  recommendedExtraDays: z.number().int().nonnegative(),
  extraDayReason: z.string().optional(),
  feasibleCapacityMinutes: z.number().nonnegative(),
  scheduledMinutes: z.number().nonnegative(),
  unscheduledFeasibleMinutes: z.number().nonnegative(),
});
export type CoverageSummary = z.infer<typeof CoverageSummarySchema>;

export const TripCoverageReportSchema = z.object({
  summary: CoverageSummarySchema,
  destinations: z.array(RequestedDestinationItemSchema),
  clusters: z.array(GeographicClusterSchema),
  validationPassed: z.boolean(),
  validationWarnings: z.array(z.string()),
  updatedAt: z.string(),
});
export type TripCoverageReport = z.infer<typeof TripCoverageReportSchema>;

// Trip Model Schema
export const TripSchema = z.object({
  id: z.string(),
  userId: z.string(),
  title: z.string().min(1, 'Trip title is required'),
  origin: z.string().min(1, 'Origin is required'),
  destination: z.string().min(1, 'Destination is required'),
  destinationPlaceId: z.string().optional(),
  startDate: z.string(), // YYYY-MM-DD
  endDate: z.string(),   // YYYY-MM-DD
  travelers: z.number().int().min(1, 'At least 1 traveler required'),
  budgetAmount: z.number().nonnegative('Budget cannot be negative').default(0),
  currency: z.string().default('USD'),
  travelStyle: z.enum(['relaxed', 'balanced', 'packed']).default('balanced'),
  interests: z.array(TravelCategorySchema).min(1, 'Select at least 1 interest'),
  transportPreferences: z.array(z.string()).default(['private_car', 'walking']),
  accommodationPreferences: z.string().default('boutique'),
  dietaryPreference: DietaryPreferenceSchema.default('veg_nonveg'),
  customPrompt: z.string().optional(),
  status: z.enum(['draft', 'upcoming', 'ongoing', 'completed', 'archived']).default('upcoming'),
  coverImageUrl: z.string().optional(),
  routeOptions: z.array(RouteOptionSchema).optional(),
  selectedRouteId: z.string().optional(),
  itineraryVersion: z.number().int().positive().optional(),
  itineraryVersionId: z.string().optional(),
  routeValidation: RouteValidationSummarySchema.optional(),
  routeLastUpdatedAt: z.string().optional(),
  requestedDestinations: z.array(RequestedDestinationItemSchema).optional(),
  coverageReport: TripCoverageReportSchema.optional(),
  versions: z.array(z.lazy(() => TripVersionSnapshotSchema)).optional(),
  itinerary: z.array(ItineraryDaySchema).default([]),
  expenses: z.array(ExpenseSchema).default([]),
  members: z.array(TripMemberSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Trip = z.infer<typeof TripSchema>;

// Trip Version Snapshot Schema
export const TripVersionSnapshotSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  budgetAmount: z.number().nonnegative().default(0),
  currency: z.string().default('USD'),
  travelStyle: z.string().default('balanced'),
  dayCount: z.number().int().positive(),
  activityCount: z.number().int().nonnegative(),
  summary: z.string().optional(),
  itinerary: z.array(ItineraryDaySchema),
});

export type TripVersionSnapshot = z.infer<typeof TripVersionSnapshotSchema>;


// User Profile
export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  preferredCurrency: string;
  timezone: string;
  homeAirport?: string;
  preferences: {
    dietary?: DietaryPreference | string[];
    mobilityNeeds?: boolean;
    travelStyle: 'relaxed' | 'balanced' | 'packed';
  };
}

export type Continent =
  | 'Asia'
  | 'Europe'
  | 'North America'
  | 'South America'
  | 'Africa'
  | 'Oceania'
  | 'Middle East';

// Destination Landmark / Card
export interface Destination {
  id: string;
  slug: string;
  name: string;
  country: string;
  continent?: Continent;
  region: string;
  latitude: number;
  longitude: number;
  description: string;
  longDescription: string;
  imageUrl: string;
  categories: TravelCategory[];
  highlights: string[];
  bestTimeToVisit: string;
  avgDailyBudget: number;
  currency: string;
  weatherOverview: {
    temperatureC: number;
    condition: string;
    icon: string;
  };
  landmark3DType?: string;
}

// AI Travel Copilot Types
export type CopilotChangeType =
  | 'replace_activity'
  | 'add_activity'
  | 'remove_activity'
  | 'update_activity'
  | 'adjust_budget'
  | 'adjust_pace'
  | 'update_day_summary';

export interface CopilotProposedChange {
  id: string;
  type: CopilotChangeType;
  dayNumber: number;
  targetActivityId?: string;
  oldValuePreview?: string;
  newValuePreview?: string;
  replacementActivity?: Activity;
  newBudgetAmount?: number;
  reason: string;
  applied?: boolean;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  proposedChanges?: CopilotProposedChange[];
  applied?: boolean;
}

export interface CopilotResponse {
  reply: string;
  proposedChanges: CopilotProposedChange[];
  updatedItinerary?: ItineraryDay[];
}

// Temporary Shareable Itinerary Schemas & Types
export const SharedTripSnapshotSchema = z.object({
  id: z.string().min(1).max(128),
  title: z.string().min(1).max(200),
  origin: z.string().min(1).max(150),
  destination: z.string().min(1).max(150),
  startDate: z.string().min(1).max(30),
  endDate: z.string().min(1).max(30),
  travelers: z.number().int().min(1).max(100),
  budgetAmount: z.number().nonnegative().default(0),
  currency: z.string().min(1).max(10),
  travelStyle: z.enum(['relaxed', 'balanced', 'packed']).default('balanced'),
  coverImageUrl: z.string().optional(),
  routeOptions: z.array(RouteOptionSchema).optional(),
  selectedRouteId: z.string().optional(),
  itineraryVersion: z.number().int().positive().optional(),
  itineraryVersionId: z.string().optional(),
  routeValidation: RouteValidationSummarySchema.optional(),
  itinerary: z.array(ItineraryDaySchema).max(60),
  expenses: z.array(ExpenseSchema).default([]),
  dietaryPreference: DietaryPreferenceSchema.optional(),
  customPrompt: z.string().optional(),
  requestedDestinations: z.array(RequestedDestinationItemSchema).optional(),
  coverageReport: TripCoverageReportSchema.optional(),
});

export type SharedTripSnapshot = z.infer<typeof SharedTripSnapshotSchema>;

export const SharedItineraryRecordSchema = z.object({
  id: z.string().min(12).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  tripId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  ownerId: z.string().min(1).max(128),
  ownerDisplayName: z.string().min(1).max(120),
  label: z.string().max(120).default(''),
  includeBudget: z.boolean().default(true),
  revoked: z.boolean().default(false),
  expiresInHours: z.number().min(1).max(720),
  createdAt: z.string(),
  expiresAt: z.string(),
  expiresAtMs: z.number(),
  updatedAt: z.string(),
  tripSnapshot: SharedTripSnapshotSchema,
});

export type SharedItineraryRecord = z.infer<typeof SharedItineraryRecordSchema>;

