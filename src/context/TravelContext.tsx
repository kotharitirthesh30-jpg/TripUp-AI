import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { Trip, Destination, UserProfile, Expense, Activity, TripMemberRole, TripVersionSnapshot, TripMember } from '../types/travel';
import { CURATED_DESTINATIONS } from '../data/curated-destinations';
import {
  calculateBudgetSummary,
  convertTripCurrency,
  convertCurrency,
  createTripVersionSnapshot,
  restoreTripVersion,
  swapTripDays,
  cleanMapsLocation,
  hydrateIncompleteTripExpenses,
} from '../lib/trip-logic';
import {
  createRouteSelectionGuard,
  ensureValidRouteOptionsForTrip,
  RouteRegenerationResult,
} from '../lib/route-selection-engine';
import { auth, loginWithGoogle, logoutUser, onAuthStateChanged, User } from '../lib/firebase';

export interface RouteSelectionFeedback {
  status: 'idle' | 'recalculating' | 'updated' | 'error';
  pendingRouteId?: string;
  message?: string;
  error?: string;
  updatedAt?: string;
}

interface TravelContextType {
  trips: Trip[];
  activeTrip: Trip | null;
  savedDestinationIds: string[];
  destinations: Destination[];
  userProfile: UserProfile;
  authUser: User | null;
  authLoading: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  currentCurrency: string;
  setCurrentCurrency: (currency: string) => void;
  changeTripCurrency: (tripId: string, newCurrency: string) => void;
  updateUserProfile: (updates: Partial<UserProfile>) => void;
  createTrip: (tripData: Omit<Trip, 'id' | 'createdAt' | 'updatedAt'>) => Trip;
  updateTrip: (id: string, updates: Partial<Trip>) => void;
  deleteTrip: (id: string) => void;
  duplicateTrip: (id: string) => Trip;
  toggleFavoriteDestination: (destinationId: string) => void;
  setActiveTripId: (id: string | null) => void;
  addExpense: (tripId: string, expense: Omit<Expense, 'id'>) => void;
  deleteExpense: (tripId: string, expenseId: string) => void;
  updateActivity: (tripId: string, dayId: string, activityId: string, updates: Partial<Activity>) => void;
  addActivity: (tripId: string, dayId: string, activity: Omit<Activity, 'id'>) => void;
  deleteActivity: (tripId: string, dayId: string, activityId: string) => void;
  reorderActivities: (tripId: string, dayId: string, newActivities: Activity[]) => void;
  selectRouteOption: (tripId: string, routeOptionId: string) => Promise<void>;
  validateTripRoutes: (tripId: string, requestedMode?: string) => Promise<void>;
  routeSelectionStateByTrip: Record<string, RouteSelectionFeedback>;
  clearRouteSelectionFeedback: (tripId: string) => void;
  selectActivityOption: (tripId: string, dayId: string, activityId: string, optionId: string) => void;
  createTripSnapshot: (tripId: string, name?: string) => TripVersionSnapshot;
  restoreTripSnapshot: (tripId: string, snapshotId: string) => void;
  deleteTripSnapshot: (tripId: string, snapshotId: string) => void;
  swapDays: (tripId: string, dayNumberA: number, dayNumberB: number) => void;
}

const DEFAULT_PROFILE: UserProfile = {
  id: 'usr-101',
  name: 'TIRTHESH KOTHARI',
  email: 'kotharitirthesh30@gmail.com',
  preferredCurrency: 'USD',
  timezone: 'America/Los_Angeles',
  homeAirport: 'SFO',
  preferences: {
    dietary: ['Vegetarian-friendly'],
    mobilityNeeds: false,
    travelStyle: 'balanced',
  },
};

const INITIAL_TRIPS: Trip[] = [
  {
    id: 'trip-kyoto-2026',
    userId: 'usr-101',
    title: 'Autumn Zen: 5-Day Cultural Immersion in Kyoto',
    origin: 'San Francisco, CA (SFO)',
    destination: 'Kyoto, Japan',
    destinationPlaceId: 'dest-kyoto',
    startDate: '2026-11-12',
    endDate: '2026-11-16',
    travelers: 2,
    budgetAmount: 3200,
    currency: 'USD',
    travelStyle: 'balanced',
    interests: ['culture', 'heritage', 'food', 'nature', 'architecture'],
    transportPreferences: ['private_car', 'walking', 'public_transport', 'train'],
    accommodationPreferences: 'Traditional Machiya Ryokan',
    dietaryPreference: 'veg_nonveg',
    customPrompt: 'Scenic road trip stops and authentic vegetarian & local food options',
    status: 'upcoming',
    coverImageUrl: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1200&auto=format&fit=crop',
    createdAt: '2026-10-20T10:00:00Z',
    updatedAt: '2026-10-24T12:00:00Z',
    itinerary: [
      {
        id: 'day-1',
        dayNumber: 1,
        date: '2026-11-12',
        summary: 'Arrival in Kyoto via Haruka Express, Machiya check-in, and twilight Gion stroll.',
        activities: [
          {
            id: 'act-1-1',
            title: 'Arrive Kyoto Station & Shinkansen Check-in',
            description: 'Board the Haruka Express from Kansai International to Kyoto Station. Transfer to your traditional Gion Machiya.',
            address: 'Higashiyama Ward, Kyoto',
            startTime: '13:30',
            endTime: '15:30',
            durationMinutes: 120,
            estimatedCost: 120,
            currency: 'USD',
            category: 'relaxation',
            sortOrder: 0,
            verificationStatus: 'verified',
            latitude: 34.9858,
            longitude: 135.7588,
          },
          {
            id: 'act-1-2',
            title: 'Shirakawa Canal & Gion Lantern Walk',
            description: 'Twilight walk along weeping willows, stone bridges, and wooden geisha teahouse facades.',
            address: 'Shirakawa Minamidori, Higashiyama Ward, Kyoto',
            startTime: '16:30',
            endTime: '18:30',
            durationMinutes: 120,
            estimatedCost: 0,
            currency: 'USD',
            category: 'culture',
            sortOrder: 1,
            verificationStatus: 'verified',
            latitude: 35.0055,
            longitude: 135.7745,
          },
          {
            id: 'act-1-3',
            title: 'Seasonal Kaiseki Welcome Dinner at Gion Karyo',
            description: 'Multi-course culinary art featuring Kyoto seasonal delicacies, yuba tofu, and ceremonial sake.',
            address: '570-235 Gionmachi Minamigawa, Higashiyama Ward',
            startTime: '19:00',
            endTime: '21:00',
            durationMinutes: 120,
            estimatedCost: 180,
            currency: 'USD',
            category: 'food',
            sortOrder: 2,
            verificationStatus: 'verified',
            latitude: 35.0028,
            longitude: 135.7762,
          },
        ],
      },
      {
        id: 'day-2',
        dayNumber: 2,
        date: '2026-11-13',
        summary: 'Fushimi Inari morning torii gate pilgrimage, Sanjusangendo, and Kiyomizu-dera.',
        activities: [
          {
            id: 'act-2-1',
            title: 'Fushimi Inari Taisha Early Ascent',
            description: 'Beat the tour buses to climb through thousands of vivid vermilion torii gates up sacred Mount Inari.',
            address: '68 Fukakusa Yabunouchicho, Fushimi Ward',
            startTime: '07:30',
            endTime: '10:30',
            durationMinutes: 180,
            estimatedCost: 0,
            currency: 'USD',
            category: 'heritage',
            sortOrder: 0,
            verificationStatus: 'verified',
            latitude: 34.9671,
            longitude: 135.7727,
          },
          {
            id: 'act-2-2',
            title: 'Sanjusangendo Hall of 1,001 Statues',
            description: 'National Treasure temple containing 1,001 hand-carved golden statues of Kannon, Goddess of Mercy.',
            address: '657 Sanjusangendomawari, Higashiyama Ward',
            startTime: '11:15',
            endTime: '12:45',
            durationMinutes: 90,
            estimatedCost: 12,
            currency: 'USD',
            category: 'culture',
            sortOrder: 1,
            verificationStatus: 'verified',
            latitude: 34.9879,
            longitude: 135.7717,
          },
          {
            id: 'act-2-3',
            title: 'Kiyomizu-dera Sunset Wooden Stage',
            description: 'Perched on cliffs overlooking maple trees with panorama views of the entire Kyoto basin.',
            address: '1-294 Kiyomizu, Higashiyama Ward',
            startTime: '15:30',
            endTime: '17:30',
            durationMinutes: 120,
            estimatedCost: 8,
            currency: 'USD',
            category: 'architecture',
            sortOrder: 2,
            verificationStatus: 'verified',
            latitude: 34.9949,
            longitude: 135.7850,
          },
        ],
      },
      {
        id: 'day-3',
        dayNumber: 3,
        date: '2026-11-14',
        summary: 'Bamboo groves of Arashiyama, Tenryu-ji Zen temple, and Kinkaku-ji Golden Pavilion.',
        activities: [
          {
            id: 'act-3-1',
            title: 'Sagano Romantic Bamboo Forest',
            description: 'Early morning walk through towering natural bamboo groves swaying gently in the crisp morning breeze.',
            address: 'Arashiyama, Ukyo Ward, Kyoto',
            startTime: '08:30',
            endTime: '10:30',
            durationMinutes: 120,
            estimatedCost: 0,
            currency: 'USD',
            category: 'nature',
            sortOrder: 0,
            verificationStatus: 'verified',
            latitude: 35.0170,
            longitude: 135.6710,
          },
          {
            id: 'act-3-2',
            title: 'Tenryu-ji World Heritage Zen Temple',
            description: 'Savor the 14th-century pond garden designed by Muso Soseki, framing Mount Arashiyama.',
            address: '68 Saga Tenryuji Susukinobabacho',
            startTime: '11:00',
            endTime: '12:30',
            durationMinutes: 90,
            estimatedCost: 10,
            currency: 'USD',
            category: 'culture',
            sortOrder: 1,
            verificationStatus: 'verified',
            latitude: 35.0158,
            longitude: 135.6777,
          },
          {
            id: 'act-3-3',
            title: 'Kinkaku-ji (The Golden Pavilion)',
            description: 'The top two floors covered in real gold leaf shimmering over Mirror Pond (Kyoko-chi).',
            address: '1 Kinkakujicho, Kita Ward, Kyoto',
            startTime: '14:30',
            endTime: '16:30',
            durationMinutes: 120,
            estimatedCost: 8,
            currency: 'USD',
            category: 'architecture',
            sortOrder: 2,
            verificationStatus: 'verified',
            latitude: 35.0394,
            longitude: 135.7292,
          },
        ],
      },
    ],
    expenses: [
      {
        id: 'exp-1',
        tripId: 'trip-kyoto-2026',
        category: 'accommodation',
        description: 'Gion Traditional Machiya (4 Nights)',
        estimatedAmount: 1100,
        actualAmount: 1050,
        currency: 'USD',
        expenseDate: '2026-11-12',
      },
      {
        id: 'exp-2',
        tripId: 'trip-kyoto-2026',
        category: 'transport',
        description: 'JR Haruka & Kyoto Subway Pass',
        estimatedAmount: 160,
        actualAmount: 145,
        currency: 'USD',
        expenseDate: '2026-11-12',
      },
      {
        id: 'exp-3',
        tripId: 'trip-kyoto-2026',
        category: 'food',
        description: 'Kaiseki Dinner & Tea Ceremonies',
        estimatedAmount: 450,
        actualAmount: 480,
        currency: 'USD',
        expenseDate: '2026-11-13',
      },
      {
        id: 'exp-4',
        tripId: 'trip-kyoto-2026',
        category: 'attractions',
        description: 'Temple Gardens & Museum Tickets',
        estimatedAmount: 90,
        actualAmount: 75,
        currency: 'USD',
        expenseDate: '2026-11-13',
      },
    ],
    members: [
      {
        id: 'mem-1',
        tripId: 'trip-kyoto-2026',
        name: 'TIRTHESH KOTHARI',
        email: 'kotharitirthesh30@gmail.com',
        role: 'owner',
        joinedAt: '2026-10-20T10:00:00Z',
      },
      {
        id: 'mem-2',
        tripId: 'trip-kyoto-2026',
        name: 'Jordan Chen',
        email: 'jordan.c@example.com',
        role: 'editor',
        joinedAt: '2026-10-21T14:30:00Z',
      },
    ],
  },
];

const TravelContext = createContext<TravelContextType | null>(null);

export const TravelProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [trips, setTrips] = useState<Trip[]>(() => {
    try {
      const saved = localStorage.getItem('tripup_ai_trips');
      const loaded: Trip[] = saved ? JSON.parse(saved) : INITIAL_TRIPS;
      // Auto-migrate legacy owner 'Alex Rivera' to 'TIRTHESH KOTHARI' / 'kotharitirthesh30@gmail.com'
      // and sanitize any legacy placeholder addresses like 'Midway Highway Stop'
      return loaded.map(trip => {
        const validated = ensureValidRouteOptionsForTrip(
          trip.routeOptions,
          trip.origin,
          trip.destination,
          trip.itinerary?.length || 3,
          'drive',
          trip.routeValidation
        );
        const persistedSelected =
          (trip.selectedRouteId && validated.routeOptions.some(r => r.id === trip.selectedRouteId)
            ? trip.selectedRouteId
            : validated.routeOptions.find(r => r.isSelected)?.id) || validated.routeOptions[0]?.id;
        return {
          ...trip,
          expenses: hydrateIncompleteTripExpenses(trip),
          routeOptions: validated.routeOptions.map(ro => ({
            ...ro,
            isSelected: ro.id === persistedSelected,
          })),
          selectedRouteId: persistedSelected,
          routeValidation: validated.validation,
          itineraryVersion: trip.itineraryVersion || 1,
          itinerary: (trip.itinerary || []).map(day => ({
            ...day,
            activities: (day.activities || []).map(act => ({
              ...act,
              address: cleanMapsLocation(act.title, act.address, trip.destination),
              title: act.title.replace(/Midway Highway Stop en route to [^,]+/i, 'Scenic Mountain Corridor Route'),
            })),
          })),
          members: trip.members && trip.members.length > 0
            ? trip.members.map(m =>
                m.role === 'owner' ||
                m.email.toLowerCase().includes('alex') ||
                m.name.toLowerCase().includes('alex')
                  ? { ...m, name: 'TIRTHESH KOTHARI', email: 'kotharitirthesh30@gmail.com', role: 'owner' as const }
                  : m
              )
            : [
                {
                  id: `mem-${trip.id}-owner`,
                  tripId: trip.id,
                  name: 'TIRTHESH KOTHARI',
                  email: 'kotharitirthesh30@gmail.com',
                  role: 'owner',
                  joinedAt: trip.createdAt || new Date().toISOString(),
                },
              ],
        };
      });
    } catch {
      return INITIAL_TRIPS.map(trip => {
        const validated = ensureValidRouteOptionsForTrip(
          trip.routeOptions,
          trip.origin,
          trip.destination,
          trip.itinerary?.length || 3,
          'drive',
          trip.routeValidation
        );
        const persistedSelected = validated.routeOptions.find(r => r.isSelected)?.id || validated.routeOptions[0]?.id;
        return {
          ...trip,
          routeOptions: validated.routeOptions,
          selectedRouteId: persistedSelected,
          routeValidation: validated.validation,
          itineraryVersion: trip.itineraryVersion || 1,
        };
      });
    }
  });

  const [activeTripId, setActiveTripId] = useState<string | null>(trips[0]?.id || null);
  const [savedDestinationIds, setSavedDestinationIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('tripup_ai_favorites');
      return saved ? JSON.parse(saved) : ['dest-kyoto', 'dest-amalfi'];
    } catch {
      return ['dest-kyoto', 'dest-amalfi'];
    }
  });

  const [userProfile, setUserProfile] = useState<UserProfile>(() => {
    try {
      const saved = localStorage.getItem('tripup_ai_user_profile');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.email === 'alex.rivera@example.com' || parsed.name === 'Alex Rivera') {
          return {
            ...parsed,
            name: 'TIRTHESH KOTHARI',
            email: 'kotharitirthesh30@gmail.com',
          };
        }
        return parsed;
      }
      return DEFAULT_PROFILE;
    } catch {
      return DEFAULT_PROFILE;
    }
  });
  const [currentCurrency, setCurrentCurrencyState] = useState<string>(() => {
    try {
      return localStorage.getItem('tripup_ai_currency') || 'INR';
    } catch {
      return 'INR';
    }
  });

  const setCurrentCurrency = (curr: string) => {
    setCurrentCurrencyState(curr);
    try {
      localStorage.setItem('tripup_ai_currency', curr);
    } catch (e) {
      console.warn(e);
    }
    setUserProfile(prev => ({ ...prev, preferredCurrency: curr }));
    // Also update any trip that was in the previous currency to the new currency
    setTrips(prev => prev.map(trip => convertTripCurrency(trip, curr)));
  };

  const changeTripCurrency = (tripId: string, newCurrency: string) => {
    setTrips(prev =>
      prev.map(trip => {
        if (trip.id !== tripId) return trip;
        return convertTripCurrency(trip, newCurrency);
      })
    );
  };

  const updateUserProfile = (updates: Partial<UserProfile>) => {
    setUserProfile(prev => {
      const next = { ...prev, ...updates };
      if (updates.preferredCurrency) {
        setCurrentCurrencyState(updates.preferredCurrency);
        try {
          localStorage.setItem('tripup_ai_currency', updates.preferredCurrency);
        } catch (e) {
          console.warn(e);
        }
      }
      return next;
    });
  };

  useEffect(() => {
    try {
      localStorage.setItem('tripup_ai_favorites', JSON.stringify(savedDestinationIds));
    } catch (e) {
      console.warn('Storage sync error:', e);
    }
  }, [savedDestinationIds]);

  // Synchronize trip owner across all trips with active profile
  useEffect(() => {
    setTrips(prev => {
      let changed = false;
      const updated = prev.map(trip => {
        const members: TripMember[] = trip.members || [];
        const hasOwner = members.some(m => m.role === 'owner');
        const updatedMembers: TripMember[] = members.map((m: TripMember): TripMember => {
          if (m.role === 'owner' || m.name.toLowerCase().includes('alex') || m.email.toLowerCase().includes('alex')) {
            if (m.name !== userProfile.name || m.email !== userProfile.email) {
              changed = true;
              return { ...m, name: userProfile.name, email: userProfile.email, role: 'owner' };
            }
          }
          return m;
        });

        if (!hasOwner) {
          changed = true;
          const ownerMember: TripMember = {
            id: `mem-${trip.id}-owner`,
            tripId: trip.id,
            name: userProfile.name,
            email: userProfile.email,
            role: 'owner',
            joinedAt: trip.createdAt || new Date().toISOString(),
          };
          return {
            ...trip,
            members: [ownerMember, ...updatedMembers],
          };
        }

        return changed ? { ...trip, members: updatedMembers } : trip;
      });

      if (changed) {
        try {
          localStorage.setItem('tripup_ai_trips', JSON.stringify(updated));
        } catch (e) {
          console.warn('Storage sync error:', e);
        }
        return updated;
      }
      return prev;
    });
  }, [userProfile.name, userProfile.email]);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);

  // Sync Firebase Auth user
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, user => {
      setAuthUser(user);
      setAuthLoading(false);
      if (user) {
        setUserProfile(prev => ({
          ...prev,
          id: user.uid,
          name: user.displayName || prev.name,
          email: user.email || prev.email,
          avatarUrl: user.photoURL || prev.avatarUrl,
        }));
      }
    });
    return () => unsubscribe();
  }, []);

  const signInWithGoogle = async () => {
    try {
      const user = await loginWithGoogle();
      if (user) {
        setUserProfile(prev => ({
          ...prev,
          id: user.uid,
          name: user.displayName || prev.name,
          email: user.email || prev.email,
          avatarUrl: user.photoURL || prev.avatarUrl,
        }));
      }
    } catch (err) {
      console.error('Google Sign-in failed:', err);
      throw err;
    }
  };

  const signOutUser = async () => {
    try {
      await logoutUser();
      setAuthUser(null);
    } catch (err) {
      console.error('Sign-out failed:', err);
      throw err;
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem('tripup_ai_trips', JSON.stringify(trips));
    } catch (e) {
      console.warn('Trips storage sync error:', e);
    }
  }, [trips]);

  useEffect(() => {
    try {
      localStorage.setItem('tripup_ai_user_profile', JSON.stringify(userProfile));
    } catch (e) {
      console.warn('Profile storage sync error:', e);
    }
  }, [userProfile]);

  const activeTrip = trips.find(t => t.id === activeTripId) || trips[0] || null;

  const createTrip = (tripData: Omit<Trip, 'id' | 'createdAt' | 'updatedAt'>): Trip => {
    const newId = `trip-${Date.now()}`;
    const validated = ensureValidRouteOptionsForTrip(
      tripData.routeOptions,
      tripData.origin,
      tripData.destination,
      tripData.itinerary?.length || 3,
      'drive',
      tripData.routeValidation
    );
    const chosenId =
      (tripData.selectedRouteId && validated.routeOptions.some(o => o.id === tripData.selectedRouteId)
        ? tripData.selectedRouteId
        : validated.routeOptions.find(o => o.isSelected)?.id) || validated.routeOptions[0]?.id;

    const newTrip: Trip = {
      ...tripData,
      expenses: (tripData.expenses || []).map(exp => ({ ...exp, tripId: newId })),
      routeOptions: validated.routeOptions.map(o => ({ ...o, isSelected: o.id === chosenId })),
      selectedRouteId: chosenId,
      routeValidation: validated.validation,
      itineraryVersion: tripData.itineraryVersion || 1,
      itineraryVersionId: tripData.itineraryVersionId || `v1-${chosenId || 'default'}-${Date.now().toString(36)}`,
      routeLastUpdatedAt: new Date().toISOString(),
      id: newId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      members: [
        {
          id: `mem-${Date.now()}`,
          tripId: newId,
          name: userProfile.name,
          email: userProfile.email,
          role: 'owner',
          joinedAt: new Date().toISOString(),
        },
      ],
    };

    setTrips(prev => [newTrip, ...prev]);
    setActiveTripId(newId);
    return newTrip;
  };

  const updateTrip = (id: string, updates: Partial<Trip>) => {
    setTrips(prev =>
      prev.map(t => (t.id === id ? { ...t, ...updates, updatedAt: new Date().toISOString() } : t))
    );
  };

  const deleteTrip = (id: string) => {
    setTrips(prev => prev.filter(t => t.id !== id));
    if (activeTripId === id) {
      const remaining = trips.filter(t => t.id !== id);
      setActiveTripId(remaining[0]?.id || null);
    }
  };

  const duplicateTrip = (id: string): Trip => {
    const existing = trips.find(t => t.id === id);
    if (!existing) throw new Error('Trip not found');

    const newId = `trip-${Date.now()}`;
    const clonedTrip: Trip = {
      ...existing,
      id: newId,
      title: `${existing.title} (Copy)`,
      status: 'draft',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      itinerary: existing.itinerary.map(day => ({
        ...day,
        id: `day-${Date.now()}-${day.dayNumber}`,
        activities: day.activities.map(act => ({
          ...act,
          id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        })),
      })),
      expenses: existing.expenses.map(exp => ({
        ...exp,
        id: `exp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        tripId: newId,
      })),
      members: [
        {
          id: `mem-${Date.now()}`,
          tripId: newId,
          name: userProfile.name,
          email: userProfile.email,
          role: 'owner',
          joinedAt: new Date().toISOString(),
        },
      ],
    };

    setTrips(prev => [clonedTrip, ...prev]);
    setActiveTripId(newId);
    return clonedTrip;
  };

  const toggleFavoriteDestination = (destinationId: string) => {
    setSavedDestinationIds(prev =>
      prev.includes(destinationId) ? prev.filter(id => id !== destinationId) : [...prev, destinationId]
    );
  };

  const addExpense = (tripId: string, expenseData: Omit<Expense, 'id'>) => {
    const newExpense: Expense = {
      ...expenseData,
      id: `exp-${Date.now()}`,
    };
    setTrips(prev =>
      prev.map(trip => {
        if (trip.id !== tripId) return trip;
        return {
          ...trip,
          expenses: [newExpense, ...trip.expenses],
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const deleteExpense = (tripId: string, expenseId: string) => {
    setTrips(prev =>
      prev.map(trip => {
        if (trip.id !== tripId) return trip;
        return {
          ...trip,
          expenses: trip.expenses.filter(e => e.id !== expenseId),
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const updateActivity = (tripId: string, dayId: string, activityId: string, updates: Partial<Activity>) => {
    setTrips(prev =>
      prev.map(trip => {
        if (trip.id !== tripId) return trip;
        return {
          ...trip,
          itinerary: trip.itinerary.map(day => {
            if (day.id !== dayId) return day;
            return {
              ...day,
              activities: day.activities.map(act => (act.id === activityId ? { ...act, ...updates } : act)),
            };
          }),
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const addActivity = (tripId: string, dayId: string, activityData: Omit<Activity, 'id'>) => {
    const newAct: Activity = {
      ...activityData,
      id: `act-${Date.now()}`,
    };
    setTrips(prev =>
      prev.map(trip => {
        if (trip.id !== tripId) return trip;
        return {
          ...trip,
          itinerary: trip.itinerary.map(day => {
            if (day.id !== dayId) return day;
            return {
              ...day,
              activities: [...day.activities, newAct],
            };
          }),
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const deleteActivity = (tripId: string, dayId: string, activityId: string) => {
    setTrips(prev =>
      prev.map(trip => {
        if (trip.id !== tripId) return trip;
        return {
          ...trip,
          itinerary: trip.itinerary.map(day => {
            if (day.id !== dayId) return day;
            return {
              ...day,
              activities: day.activities.filter(a => a.id !== activityId),
            };
          }),
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const reorderActivities = (tripId: string, dayId: string, newActivities: Activity[]) => {
    setTrips(prev =>
      prev.map(trip => {
        if (trip.id !== tripId) return trip;
        return {
          ...trip,
          itinerary: trip.itinerary.map(day => {
            if (day.id !== dayId) return day;
            return {
              ...day,
              activities: newActivities,
            };
          }),
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const routeGuardRef = useRef(createRouteSelectionGuard());
  const routeAbortRef = useRef<Map<string, AbortController>>(new Map());
  const [routeSelectionStateByTrip, setRouteSelectionStateByTrip] = useState<
    Record<string, RouteSelectionFeedback>
  >({});

  const clearRouteSelectionFeedback = useCallback((tripId: string) => {
    setRouteSelectionStateByTrip(prev => {
      if (!prev[tripId]) return prev;
      const next = { ...prev };
      delete next[tripId];
      return next;
    });
  }, []);

  const tripsRef = useRef(trips);
  tripsRef.current = trips;

  const selectRouteOption = useCallback(async (tripId: string, routeOptionId: string) => {
    const targetTrip = tripsRef.current.find(t => t.id === tripId);
    if (!targetTrip) return;

    const currentFeedback = routeSelectionStateByTrip[tripId];
    // Prevent duplicate request if the exact same route is already being recalculated
    if (
      currentFeedback?.status === 'recalculating' &&
      currentFeedback.pendingRouteId === routeOptionId
    ) {
      return;
    }

    const chosenOption = targetTrip.routeOptions?.find(o => o.id === routeOptionId);
    if (!chosenOption) {
      setRouteSelectionStateByTrip(prev => ({
        ...prev,
        [tripId]: {
          status: 'error',
          error: 'The selected route option is no longer available for this trip.',
        },
      }));
      return;
    }

    // Cancel any in-flight request for this trip (race-condition protection)
    const prevController = routeAbortRef.current.get(tripId);
    if (prevController) {
      prevController.abort();
    }
    const controller = new AbortController();
    routeAbortRef.current.set(tripId, controller);

    const requestId = routeGuardRef.current.startRequest(tripId, routeOptionId);

    setRouteSelectionStateByTrip(prev => ({
      ...prev,
      [tripId]: {
        status: 'recalculating',
        pendingRouteId: routeOptionId,
        message: `Recalculating itinerary for ${chosenOption.title}...`,
      },
    }));

    try {
      const response = await fetch('/api/routes/regenerate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          trip: targetTrip,
          selectedRouteId: routeOptionId,
          requestId,
          expectedVersion: targetTrip.itineraryVersion || 1,
        }),
      });

      const payload = (await response.json()) as RouteRegenerationResult & {
        error?: string;
        requestId?: number;
      };

      // Discard stale response if user switched to another route meanwhile
      if (!routeGuardRef.current.isLatest(tripId, requestId)) {
        return;
      }

      if (!response.ok || payload.error || !payload.itinerary) {
        setRouteSelectionStateByTrip(prev => ({
          ...prev,
          [tripId]: {
            status: 'error',
            error:
              payload.error ||
              'Failed to recalculate itinerary for this route. Your previous valid itinerary has been preserved.',
          },
        }));
        return;
      }

      setTrips(prev => {
        const updated = prev.map(trip => {
          if (trip.id !== tripId) return trip;
          return {
            ...trip,
            selectedRouteId: payload.selectedRouteId,
            routeOptions: payload.routeOptions,
            routeValidation: payload.routeValidation,
            itinerary: payload.itinerary,
            expenses: payload.expenses,
            coverageReport: payload.coverageReport ?? trip.coverageReport,
            itineraryVersion: payload.itineraryVersion,
            itineraryVersionId: payload.itineraryVersionId,
            routeLastUpdatedAt: payload.routeLastUpdatedAt,
            updatedAt: payload.routeLastUpdatedAt,
          };
        });
        try {
          localStorage.setItem('tripup_ai_trips', JSON.stringify(updated));
        } catch {
          // ignore quota error
        }
        return updated;
      });

      setRouteSelectionStateByTrip(prev => ({
        ...prev,
        [tripId]: {
          status: 'updated',
          message: payload.statusMessage,
          updatedAt: payload.routeLastUpdatedAt,
        },
      }));
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        // Newer route selection superseded this request — do NOT emit error
        return;
      }
      if (!routeGuardRef.current.isLatest(tripId, requestId)) {
        return;
      }
      setRouteSelectionStateByTrip(prev => ({
        ...prev,
        [tripId]: {
          status: 'error',
          error:
            err?.message ||
            'Network error while updating route itinerary. Your previous valid itinerary has been preserved.',
        },
      }));
    } finally {
      if (routeAbortRef.current.get(tripId) === controller) {
        routeAbortRef.current.delete(tripId);
      }
    }
  }, [routeSelectionStateByTrip]);

  const validateTripRoutes = useCallback(async (tripId: string, requestedMode: string = 'drive') => {
    const targetTrip = tripsRef.current.find(t => t.id === tripId);
    if (!targetTrip) return;

    try {
      const response = await fetch('/api/routes/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin: targetTrip.origin,
          destination: targetTrip.destination,
          requestedMode,
          durationDays: targetTrip.itinerary?.length || 3,
          existingRouteOptions: targetTrip.routeOptions,
        }),
      });
      if (!response.ok) return;
      const data = await response.json();
      if (!data?.validation || !Array.isArray(data?.routeOptions)) return;

      setTrips(prev => {
        const updated = prev.map(trip => {
          if (trip.id !== tripId) return trip;
          const prevSelectedId = trip.selectedRouteId;
          const hasPrev = prevSelectedId && data.routeOptions.some((o: any) => o.id === prevSelectedId);
          const nextSelectedId = hasPrev
            ? prevSelectedId
            : data.routeOptions.find((o: any) => o.isSelected)?.id || data.routeOptions[0]?.id;
          return {
            ...trip,
            routeValidation: data.validation,
            routeOptions: data.routeOptions.map((o: any) => ({
              ...o,
              isSelected: o.id === nextSelectedId,
            })),
            selectedRouteId: nextSelectedId,
            updatedAt: new Date().toISOString(),
          };
        });
        try {
          localStorage.setItem('tripup_ai_trips', JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });
    } catch {
      // Keep existing local validated routes on transient failure
    }
  }, []);

  const selectActivityOption = (tripId: string, dayId: string, activityId: string, optionId: string) => {
    setTrips(prev =>
      prev.map(trip => {
        if (trip.id !== tripId) return trip;
        return {
          ...trip,
          itinerary: trip.itinerary.map(day => {
            if (day.id !== dayId) return day;
            return {
              ...day,
              activities: day.activities.map(act => {
                if (act.id !== activityId) return act;
                const chosenOption = act.options?.find(o => o.id === optionId);
                if (!chosenOption) return act;
                const nextAddress = chosenOption.address || act.address;
                const locationChanged =
                  (chosenOption.address && chosenOption.address !== act.address) ||
                  chosenOption.title !== act.title;
                const nextLat =
                  typeof chosenOption.latitude === 'number'
                    ? chosenOption.latitude
                    : locationChanged
                    ? undefined
                    : act.latitude;
                const nextLng =
                  typeof chosenOption.longitude === 'number'
                    ? chosenOption.longitude
                    : locationChanged
                    ? undefined
                    : act.longitude;
                const nextPlaceId = chosenOption.placeId
                  ? chosenOption.placeId
                  : locationChanged
                  ? undefined
                  : act.placeId;
                return {
                  ...act,
                  selectedOptionId: optionId,
                  title: chosenOption.title,
                  description: chosenOption.description,
                  category: chosenOption.category || act.category,
                  estimatedCost: chosenOption.estimatedCost !== undefined ? chosenOption.estimatedCost : act.estimatedCost,
                  address: nextAddress,
                  latitude: nextLat,
                  longitude: nextLng,
                  placeId: nextPlaceId,
                };
              }),
            };
          }),
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const createTripSnapshot = (tripId: string, name?: string): TripVersionSnapshot => {
    const target = trips.find(t => t.id === tripId);
    if (!target) throw new Error('Trip not found');
    const snapshot = createTripVersionSnapshot(target, name);
    setTrips(prev =>
      prev.map(t => {
        if (t.id !== tripId) return t;
        return {
          ...t,
          versions: [snapshot, ...(t.versions || [])],
          updatedAt: new Date().toISOString(),
        };
      })
    );
    return snapshot;
  };

  const restoreTripSnapshot = (tripId: string, snapshotId: string) => {
    setTrips(prev =>
      prev.map(t => {
        if (t.id !== tripId) return t;
        const snap = t.versions?.find(v => v.id === snapshotId);
        if (!snap) return t;
        return restoreTripVersion(t, snap);
      })
    );
  };

  const deleteTripSnapshot = (tripId: string, snapshotId: string) => {
    setTrips(prev =>
      prev.map(t => {
        if (t.id !== tripId) return t;
        return {
          ...t,
          versions: (t.versions || []).filter(v => v.id !== snapshotId),
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const swapDays = (tripId: string, dayNumberA: number, dayNumberB: number) => {
    setTrips(prev =>
      prev.map(t => {
        if (t.id !== tripId) return t;
        return swapTripDays(t, dayNumberA, dayNumberB);
      })
    );
  };

  return (
    <TravelContext.Provider
      value={{
        trips,
        activeTrip,
        savedDestinationIds,
        destinations: CURATED_DESTINATIONS,
        userProfile,
        authUser,
        authLoading,
        signInWithGoogle,
        signOutUser,
        currentCurrency,
        setCurrentCurrency,
        changeTripCurrency,
        updateUserProfile,
        createTrip,
        updateTrip,
        deleteTrip,
        duplicateTrip,
        toggleFavoriteDestination,
        setActiveTripId,
        addExpense,
        deleteExpense,
        updateActivity,
        addActivity,
        deleteActivity,
        reorderActivities,
        selectRouteOption,
        validateTripRoutes,
        routeSelectionStateByTrip,
        clearRouteSelectionFeedback,
        selectActivityOption,
        createTripSnapshot,
        restoreTripSnapshot,
        deleteTripSnapshot,
        swapDays,
      }}
    >
      {children}
    </TravelContext.Provider>
  );
};

export const useTravel = () => {
  const ctx = useContext(TravelContext);
  if (!ctx) throw new Error('useTravel must be used within a TravelProvider');
  return ctx;
};
