import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Trip,
  Activity,
  Expense,
  TravelCategory,
  ExpenseCategory,
  TripMember,
  RequestedDestinationItem,
} from '../../types/travel';
import { useTravel } from '../../context/TravelContext';
import {
  calculateBudgetSummary,
  validateDaySchedule,
  doActivitiesOverlap,
  formatCurrency,
  cleanMapsLocation,
  SUPPORTED_CURRENCIES,
  buildInitialTripExpenses,
} from '../../lib/trip-logic';
import { ensureValidRouteOptionsForTrip } from '../../lib/route-selection-engine';
import {
  applyIncrementalDestinationAdd,
  computeExtendedEndDate,
  extractRequestedDestinationsFromText,
  optimizeDayWiseSchedule,
  resolveRequestedDestination,
  validateAndBuildCoverageReport,
} from '../../lib/destination-coverage';
import {
  ComputedDayRoute,
  TravelRouteMode,
  TripRouteBreakdown,
  buildSegmentKey,
  computeDayTotalsFromLegs,
  findLegForConsecutiveStops,
  formatRouteDistance,
  formatRouteDuration,
  getTravelModeLabel,
  isLegCalculated,
  toGoogleMapsUrlTravelMode,
} from '../../lib/route-map-logic';
import { GroundingPanel } from '../grounding/GroundingPanel';
import { TravelCopilotDrawer } from './TravelCopilotDrawer';
import { TripVersionComparisonModal } from './TripVersionComparisonModal';
import { InteractiveRouteMap } from './InteractiveRouteMap';
import { TemporarySharePanel } from './TemporarySharePanel';
import { DestinationCoverageDashboard } from '../coverage/DestinationCoverageDashboard';
import {
  Calendar,
  Clock,
  MapPin,
  DollarSign,
  Plus,
  Trash2,
  Edit2,
  Sparkles,
  Share2,
  Printer,
  History,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  CheckCircle2,
  CloudSun,
  Layers,
  ArrowUpDown,
  ExternalLink,
  Users,
  Copy,
  Globe,
  Car,
  Compass,
  Crosshair,
  Route,
  X,
  Loader2,
  Plane,
  Train,
} from 'lucide-react';

interface ItineraryEditorProps {
  tripId: string;
  onBack: () => void;
  onOpenSharePreview?: (shareId: string) => void;
}

export const ItineraryEditor: React.FC<ItineraryEditorProps> = ({ tripId, onBack, onOpenSharePreview }) => {
  const {
    trips,
    userProfile,
    updateTrip,
    deleteTrip,
    duplicateTrip,
    addExpense,
    deleteExpense,
    updateActivity,
    addActivity,
    deleteActivity,
    reorderActivities,
    changeTripCurrency,
    selectRouteOption,
    validateTripRoutes,
    routeSelectionStateByTrip,
    clearRouteSelectionFeedback,
    selectActivityOption,
  } = useTravel();

  const trip = trips.find(t => t.id === tripId) || trips[0];

  const [activeTab, setActiveTab] = useState<'itinerary' | 'coverage' | 'budget' | 'grounding' | 'map' | 'weather' | 'share'>('itinerary');
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [focusedActivityId, setFocusedActivityId] = useState<string | null>(null);
  const [mapDayFilter, setMapDayFilter] = useState<string | 'all'>('all');
  const [routeTravelMode, setRouteTravelMode] = useState<TravelRouteMode>('DRIVING');
  const [selectedSegmentKey, setSelectedSegmentKey] = useState<string | null>(null);
  const [verifiedRoutesByDay, setVerifiedRoutesByDay] = useState<Record<string, ComputedDayRoute>>({});
  const [verifiedTripBreakdown, setVerifiedTripBreakdown] = useState<TripRouteBreakdown | null>(null);
  const [showInlineMap, setShowInlineMap] = useState(true);
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [isVersionModalOpen, setIsVersionModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

  const handleRoutesUpdated = useCallback(
    (payload: {
      routesByDay: Record<string, ComputedDayRoute>;
      travelMode: TravelRouteMode;
      tripBreakdown: TripRouteBreakdown;
    }) => {
      setVerifiedRoutesByDay(payload.routesByDay);
      setVerifiedTripBreakdown(payload.tripBreakdown);
    },
    []
  );

  // Reset route selection state cleanly when switching to a different trip
  useEffect(() => {
    setSelectedDayIndex(0);
    setMapDayFilter('all');
    setSelectedSegmentKey(null);
    setFocusedActivityId(null);
    setVerifiedRoutesByDay({});
    setVerifiedTripBreakdown(null);
  }, [tripId]);

  // Edit Activity State
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [isAddActivityOpen, setIsAddActivityOpen] = useState(false);
  const [newActivityTitle, setNewActivityTitle] = useState('');
  const [newActivityDesc, setNewActivityDesc] = useState('');
  const [newActivityStart, setNewActivityStart] = useState('14:00');
  const [newActivityEnd, setNewActivityEnd] = useState('16:00');
  const [newActivityCost, setNewActivityCost] = useState(25);
  const [newActivityCategory, setNewActivityCategory] = useState<TravelCategory>('culture');
  const [newActivityAddress, setNewActivityAddress] = useState('');

  // Add Expense State
  const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('food');
  const [expDesc, setExpDesc] = useState('');
  const [expEst, setExpEst] = useState(50);
  const [expAct, setExpAct] = useState(48);

  // Weather State
  const [weatherData, setWeatherData] = useState<any>(null);
  const [isWeatherLoading, setIsWeatherLoading] = useState(false);

  // Share Link & Companions State
  const [copiedLink, setCopiedLink] = useState(false);
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor');
  const [inviteSuccessMsg, setInviteSuccessMsg] = useState('');

  // Load weather
  useEffect(() => {
    if (!trip) return;
    setIsWeatherLoading(true);
    fetch(`/api/weather?destination=${encodeURIComponent(trip.destination)}`)
      .then(res => res.json())
      .then(data => {
        setWeatherData(data);
        setIsWeatherLoading(false);
      })
      .catch(() => {
        setIsWeatherLoading(false);
      });
  }, [trip?.destination]);

  const validatedRoutesResult = trip
    ? ensureValidRouteOptionsForTrip(
        trip.routeOptions,
        trip.origin,
        trip.destination,
        trip.itinerary?.length || 3,
        'drive',
        trip.routeValidation
      )
    : { routeOptions: [], validation: undefined };

  const displayRouteOptions = validatedRoutesResult.routeOptions;
  const routeValidation = validatedRoutesResult.validation;
  const activeRouteOption =
    displayRouteOptions.find(r => r.id === trip?.selectedRouteId) ||
    displayRouteOptions.find(r => r.isSelected) ||
    displayRouteOptions[0];
  const routeFeedback = trip ? routeSelectionStateByTrip[trip.id] : undefined;
  const isRecalculatingRoute = routeFeedback?.status === 'recalculating';

  useEffect(() => {
    if (!trip?.id) return;
    // Run live server-side geographic feasibility & Routes API v2 validation once per unvalidated trip
    if (!trip.routeValidation?.provider?.includes('Google Routes')) {
      void validateTripRoutes(trip.id, 'drive');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip?.id]);

  if (!trip) {
    return (
      <div className="p-12 text-center text-[#c0d1c7]">
        <p>Trip not found.</p>
        <button onClick={onBack} className="mt-4 px-4 py-2 bg-[#2e5d4b] text-white rounded-lg">
          Return to Dashboard
        </button>
      </div>
    );
  }

  const activeDay = trip.itinerary[selectedDayIndex] || trip.itinerary[0];
  const budgetSummary = calculateBudgetSummary(trip.budgetAmount, trip.expenses, trip.itinerary);
  const scheduleValidation = activeDay ? validateDaySchedule(activeDay.activities) : { valid: true, conflicts: [] };

  // Live audited requested destinations & coverage report (works seamlessly even on pre-existing trips)
  const effectiveRequestedDestinations = useMemo<RequestedDestinationItem[]>(() => {
    if (trip.requestedDestinations && trip.requestedDestinations.length > 0) {
      return trip.requestedDestinations;
    }
    const seeded: RequestedDestinationItem[] = [];
    for (const day of trip.itinerary || []) {
      for (const act of day.activities || []) {
        seeded.push({
          id: `req-sync-${act.id}`,
          requestedName: act.title,
          resolvedName: act.title,
          city: trip.destination.split(',')[0]?.trim() || trip.destination,
          address: act.address,
          placeId: act.placeId,
          latitude: act.latitude,
          longitude: act.longitude,
          category: act.category,
          priority: 'normal',
          estimatedDurationMinutes: act.durationMinutes || 90,
          estimatedCost: act.estimatedCost || 0,
          verificationStatus:
            act.latitude !== undefined && act.longitude !== undefined ? 'verified' : 'unverified',
          schedulingStatus: 'scheduled',
          assignedDayId: day.id,
          assignedDayNumber: day.dayNumber,
          assignedActivityId: act.id,
          assignedStartTime: act.startTime,
          assignedEndTime: act.endTime,
          source: 'user_list',
        });
      }
    }
    return seeded;
  }, [trip.requestedDestinations, trip.itinerary, trip.destination]);

  const liveCoverageReport = useMemo(
    () =>
      validateAndBuildCoverageReport(effectiveRequestedDestinations, trip.itinerary, undefined, {
        travelStyle: trip.travelStyle,
      }),
    [effectiveRequestedDestinations, trip.itinerary, trip.travelStyle]
  );

  const handleAddRequestedPlace = async (item: RequestedDestinationItem) => {
    let verifiedItem = resolveRequestedDestination(item, trip.destination);
    if (verifiedItem.verificationStatus !== 'verified') {
      try {
        const res = await fetch('/api/coverage/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ destination: trip.destination, items: [verifiedItem] }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.items?.[0]) verifiedItem = data.items[0];
        }
      } catch {
        // Keep unverified honestly without fabricating coordinates
      }
    }

    const baseTrip: Trip = {
      ...trip,
      requestedDestinations: effectiveRequestedDestinations,
    };
    const inc = applyIncrementalDestinationAdd(baseTrip, [verifiedItem]);
    updateTrip(trip.id, {
      itinerary: inc.updatedItinerary,
      requestedDestinations: inc.updatedRequested,
      coverageReport: inc.coverageReport,
    });
  };

  const handleBulkExtractAndAdd = async (rawText: string) => {
    let extracted: RequestedDestinationItem[] = [];
    try {
      const res = await fetch('/api/coverage/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: rawText, destination: trip.destination }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.items) && data.items.length > 0) extracted = data.items;
      }
    } catch {
      // Fallback to deterministic extractor
    }

    if (extracted.length === 0) {
      const existingIds = new Set(effectiveRequestedDestinations.map(i => i.id));
      extracted = extractRequestedDestinationsFromText(rawText, trip.destination, existingIds, 'post_generation');
    }

    const existingNames = new Set(
      effectiveRequestedDestinations.map(i => i.requestedName.toLowerCase())
    );
    const fresh = extracted.filter(e => !existingNames.has(e.requestedName.toLowerCase()));
    if (fresh.length === 0) return;

    let verifiedFresh = fresh;
    try {
      const vRes = await fetch('/api/coverage/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destination: trip.destination, items: fresh }),
      });
      if (vRes.ok) {
        const vData = await vRes.json();
        if (Array.isArray(vData.items) && vData.items.length === fresh.length) {
          verifiedFresh = vData.items;
        }
      }
    } catch {
      // Keep catalog-verified items honestly
    }

    const baseTrip: Trip = {
      ...trip,
      requestedDestinations: effectiveRequestedDestinations,
    };
    const inc = applyIncrementalDestinationAdd(baseTrip, verifiedFresh);
    updateTrip(trip.id, {
      itinerary: inc.updatedItinerary,
      requestedDestinations: inc.updatedRequested,
      coverageReport: inc.coverageReport,
    });
  };

  const handleUpdateRequestedDestination = (
    itemId: string,
    updates: Partial<RequestedDestinationItem>
  ) => {
    const nextList = effectiveRequestedDestinations.map(item =>
      item.id === itemId ? { ...item, ...updates } : item
    );
    const report = validateAndBuildCoverageReport(nextList, trip.itinerary, undefined, {
      travelStyle: trip.travelStyle,
    });
    updateTrip(trip.id, {
      requestedDestinations: report.destinations,
      coverageReport: report,
    });
  };

  const handleRemoveRequestedDestination = (itemId: string) => {
    const target = effectiveRequestedDestinations.find(i => i.id === itemId);
    const nextList = effectiveRequestedDestinations.filter(i => i.id !== itemId);
    const nextItinerary = target?.assignedActivityId
      ? trip.itinerary.map(d => ({
          ...d,
          activities: d.activities.filter(a => a.id !== target.assignedActivityId),
        }))
      : trip.itinerary;
    const report = validateAndBuildCoverageReport(nextList, nextItinerary, undefined, {
      travelStyle: trip.travelStyle,
    });
    updateTrip(trip.id, {
      itinerary: nextItinerary,
      requestedDestinations: report.destinations,
      coverageReport: report,
    });
  };

  const handleReoptimizeCoverage = () => {
    const optimized = optimizeDayWiseSchedule({
      requestedDestinations: effectiveRequestedDestinations,
      startDate: trip.startDate,
      dayCount: Math.max(1, trip.itinerary.length),
      currency: trip.currency,
      budgetAmount: trip.budgetAmount,
      travelStyle: trip.travelStyle,
      transportPreferences: trip.transportPreferences,
      defaultDestination: trip.destination,
      existingDays: trip.itinerary,
    });
    updateTrip(trip.id, {
      itinerary: optimized.days,
      requestedDestinations: optimized.updatedDestinations,
      coverageReport: optimized.coverageReport,
    });
    setSelectedDayIndex(0);
    setMapDayFilter('all');
    setSelectedSegmentKey(null);
  };

  const handleAddExtraDaysAndReoptimize = (extraDays: number) => {
    const newDayCount = Math.max(1, trip.itinerary.length + Math.max(1, extraDays));
    const newEndDate = computeExtendedEndDate(trip.startDate, newDayCount);
    const optimized = optimizeDayWiseSchedule({
      requestedDestinations: effectiveRequestedDestinations,
      startDate: trip.startDate,
      dayCount: newDayCount,
      currency: trip.currency,
      budgetAmount: trip.budgetAmount,
      travelStyle: trip.travelStyle,
      transportPreferences: trip.transportPreferences,
      defaultDestination: trip.destination,
      existingDays: trip.itinerary,
    });
    const updatedExpenses =
      trip.expenses && trip.expenses.length > 0
        ? trip.expenses
        : buildInitialTripExpenses({
            tripId: trip.id,
            budgetAmount: trip.budgetAmount,
            currency: trip.currency,
            startDate: trip.startDate,
            itinerary: optimized.days,
            accommodationPreference: trip.accommodationPreferences,
            transportPreferences: trip.transportPreferences,
            dietaryPreference: trip.dietaryPreference,
          });
    updateTrip(trip.id, {
      title: trip.title.replace(/\b\d+-Day\b/i, `${newDayCount}-Day`),
      endDate: newEndDate,
      itinerary: optimized.days,
      requestedDestinations: optimized.updatedDestinations,
      coverageReport: optimized.coverageReport,
      expenses: updatedExpenses,
    });
    setSelectedDayIndex(0);
    setMapDayFilter('all');
    setSelectedSegmentKey(null);
  };

  const handleLocateCoverageItemOnMap = (item: RequestedDestinationItem) => {
    setSelectedSegmentKey(null);
    if (item.assignedDayId) {
      setMapDayFilter(item.assignedDayId);
      const dayIdx = trip.itinerary.findIndex(d => d.id === item.assignedDayId);
      if (dayIdx >= 0) setSelectedDayIndex(dayIdx);
    } else {
      setMapDayFilter('all');
    }
    if (item.assignedActivityId) {
      setFocusedActivityId(item.assignedActivityId);
    }
    setActiveTab('map');
  };

  const handleAddActivitySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newActivityTitle.trim() || !activeDay) return;

    const [sH, sM] = newActivityStart.split(':').map(Number);
    const [eH, eM] = newActivityEnd.split(':').map(Number);
    const dur = Math.max(15, (eH * 60 + eM) - (sH * 60 + sM));

    addActivity(trip.id, activeDay.id, {
      title: newActivityTitle,
      description: newActivityDesc || 'Custom traveler activity',
      startTime: newActivityStart,
      endTime: newActivityEnd,
      durationMinutes: dur,
      estimatedCost: Number(newActivityCost) || 0,
      currency: trip.currency,
      category: newActivityCategory,
      sortOrder: activeDay.activities.length,
      address: newActivityAddress || trip.destination,
      verificationStatus: 'verified',
    });

    setIsAddActivityOpen(false);
    setNewActivityTitle('');
    setNewActivityDesc('');
    setNewActivityAddress('');
  };

  const handleMoveActivity = (index: number, direction: 'up' | 'down') => {
    if (!activeDay) return;
    const newActivities = [...activeDay.activities];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= newActivities.length) return;

    const temp = newActivities[index];
    newActivities[index] = newActivities[targetIdx];
    newActivities[targetIdx] = temp;

    reorderActivities(trip.id, activeDay.id, newActivities);
  };

  const handleMapFocusActivity = (activityId: string, dayId: string) => {
    setFocusedActivityId(activityId);
    const dayIdx = trip.itinerary.findIndex(d => d.id === dayId);
    if (dayIdx >= 0 && dayIdx !== selectedDayIndex) {
      setSelectedDayIndex(dayIdx);
    }
    window.setTimeout(() => {
      const cardEl = document.getElementById(`itinerary-activity-${activityId}`);
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
  };

  const handleSelectActivityForMap = (activityId: string, dayId: string) => {
    setFocusedActivityId(activityId);
    setSelectedSegmentKey(null);
    setMapDayFilter(dayId);
    setShowInlineMap(true);
    window.setTimeout(() => {
      const mapEl = document.getElementById('inline-route-map-section');
      if (mapEl) {
        mapEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 60);
  };

  const handleHighlightSegmentOnMap = (segKey: string, dayId: string) => {
    setSelectedSegmentKey(prev => (prev === segKey ? null : segKey));
    setFocusedActivityId(null);
    setMapDayFilter(dayId);
    setShowInlineMap(true);
    window.setTimeout(() => {
      const mapEl = document.getElementById('inline-route-map-section');
      if (mapEl) {
        mapEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 60);
  };

  const handleApplyOptimizedOrder = (dayId: string, reorderedActivities: Activity[]) => {
    reorderActivities(trip.id, dayId, reorderedActivities);
  };

  const handleCoordinatesResolved = (
    dayId: string,
    activityId: string,
    coords: { lat: number; lng: number; formattedAddress?: string; placeId?: string }
  ) => {
    updateActivity(trip.id, dayId, activityId, {
      latitude: coords.lat,
      longitude: coords.lng,
      ...(coords.placeId ? { placeId: coords.placeId } : {}),
    });

    if (trip.requestedDestinations && trip.requestedDestinations.length > 0) {
      const updatedReq = trip.requestedDestinations.map(req =>
        req.assignedActivityId === activityId
          ? {
              ...req,
              latitude: coords.lat,
              longitude: coords.lng,
              ...(coords.formattedAddress ? { address: coords.formattedAddress } : {}),
              ...(coords.placeId ? { placeId: coords.placeId } : {}),
              verificationStatus: 'verified' as const,
            }
          : req
      );
      const changed = updatedReq.some(
        (item, idx) => item !== trip.requestedDestinations![idx]
      );
      if (changed) {
        const report = validateAndBuildCoverageReport(updatedReq, trip.itinerary, undefined, {
          travelStyle: trip.travelStyle,
        });
        updateTrip(trip.id, {
          requestedDestinations: report.destinations,
          coverageReport: report,
        });
      }
    }
  };

  const handleAddExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!expDesc.trim()) return;

    addExpense(trip.id, {
      tripId: trip.id,
      category: expCategory,
      description: expDesc,
      estimatedAmount: Number(expEst) || 0,
      actualAmount: Number(expAct) || 0,
      currency: trip.currency,
      expenseDate: activeDay?.date || trip.startDate,
    });

    setIsAddExpenseOpen(false);
    setExpDesc('');
  };

  const handleCopyShareLink = () => {
    const url = `${window.location.origin}/trips/${trip.id}?share_token=tok_${trip.id.substring(0, 8)}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleAddCompanionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteName.trim() || !inviteEmail.trim()) return;
    const newMember: TripMember = {
      id: `mem-${Date.now()}`,
      tripId: trip.id,
      name: inviteName.trim(),
      email: inviteEmail.trim(),
      role: inviteRole,
      joinedAt: new Date().toISOString(),
    };
    const currentMembers = trip.members || [];
    updateTrip(trip.id, { members: [...currentMembers, newMember] });
    setInviteName('');
    setInviteEmail('');
    setInviteSuccessMsg(`Added ${newMember.name} as ${newMember.role}`);
    setTimeout(() => setInviteSuccessMsg(''), 3000);
  };

  const handleRemoveCompanion = (memberId: string) => {
    const updated = (trip.members || []).filter(m => m.id !== memberId && m.role !== 'owner');
    updateTrip(trip.id, { members: updated });
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 text-[#f4efe6]">
      {/* Top Banner / Hero Card */}
      <div className="relative rounded-2xl overflow-hidden border border-[#2b4437] bg-[#121c17] shadow-2xl">
        <div className="min-h-48 md:h-56 relative w-full overflow-hidden flex flex-col justify-between gap-4 p-4 md:p-0">
          <img
            src={trip.coverImageUrl || 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1200'}
            alt={trip.destination}
            className="absolute inset-0 w-full h-full object-cover brightness-60"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#121c17] via-[#121c17]/60 to-[#121c17]/30" />

          {/* Action pills on top right */}
          <div className="relative z-10 md:absolute md:top-4 md:right-4 flex flex-wrap items-center gap-1.5 md:gap-2 no-print">
            <button
              onClick={() => setIsCopilotOpen(true)}
              className="flex items-center gap-1.5 px-2.5 md:px-3 py-1.5 rounded-lg bg-[#1f3d2f] hover:bg-[#28503d] border border-[#52b788] text-xs font-semibold text-white transition-all shadow-md group cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#52b788] group-hover:rotate-12 transition-transform" />
              <span>AI Copilot</span>
              <span className="text-[9px] px-1 py-0.2 rounded bg-[#52b788] text-[#0c120f] font-bold">New</span>
            </button>
            <button
              onClick={() => setIsVersionModalOpen(true)}
              className="flex items-center gap-1.5 px-2.5 md:px-3 py-1.5 rounded-lg bg-[#14201a]/90 hover:bg-[#1f3128] border border-[#2b4437] text-xs font-medium text-[#e2ded5] transition-colors cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-[#52b788]" />
              <span>Versions ({trip.versions?.length || 0})</span>
            </button>
            <button
              onClick={() => setIsShareModalOpen(true)}
              className="flex items-center gap-1.5 px-2.5 md:px-3 py-1.5 rounded-lg bg-[#14201a]/90 hover:bg-[#1f3128] border border-[#52b788]/60 text-xs font-semibold text-[#e2ded5] transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-[#52b788]" />
              <span>Share Trip</span>
            </button>
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-2.5 md:px-3 py-1.5 rounded-lg bg-[#14201a]/90 hover:bg-[#1f3128] border border-[#2b4437] text-xs font-medium text-[#e2ded5] transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              onClick={onBack}
              className="px-2.5 md:px-3 py-1.5 rounded-lg bg-[#14201a]/90 hover:bg-[#1f3128] border border-[#2b4437] text-xs font-medium text-[#c9c4b8] transition-colors"
            >
              Dashboard
            </button>
          </div>

          {/* Trip Header Content */}
          <div className="relative z-10 md:absolute md:bottom-4 md:left-6 md:right-6">
            <div className="flex flex-wrap items-center gap-2 mb-1.5 text-xs">
              <span className="px-2.5 py-0.5 rounded-full bg-[#2e5d4b] text-white font-medium">
                {trip.travelStyle} Pace
              </span>
              <span className="text-[#a6b8ad] flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#52b788]" />
                {trip.destination}
              </span>
              <span className="text-[#a6b8ad] flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-[#52b788]" />
                {trip.startDate} to {trip.endDate} ({trip.itinerary.length} Days)
              </span>
              {trip.dietaryPreference && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#1b3829] border border-[#52b788]/60 text-[#96e6ba] font-semibold flex items-center gap-1">
                  <span>🥦</span>
                  <span>
                    {trip.dietaryPreference === 'pure_veg' ? 'Pure Veg' :
                     trip.dietaryPreference === 'only_nonveg' ? 'Only Non-Veg' :
                     trip.dietaryPreference === 'vegan' ? 'Vegan' :
                     trip.dietaryPreference === 'halal' ? 'Halal' : 'Veg & Non-Veg'}
                  </span>
                </span>
              )}
              {trip.customPrompt && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#292617] border border-[#ffd166]/60 text-[#ffe599] font-medium flex items-center gap-1 truncate max-w-xs">
                  <span>✨</span>
                  <span className="truncate">{trip.customPrompt}</span>
                </span>
              )}
            </div>
            <h1 className="text-xl md:text-3xl font-bold font-serif text-white tracking-tight">{trip.title}</h1>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center border-t border-[#23352b] px-6 bg-[#0f1814] overflow-x-auto text-xs font-medium no-print">
          {(
            [
              { id: 'itinerary', label: 'Daily Timeline & Schedule' },
              {
                id: 'coverage',
                label: `Coverage (${liveCoverageReport.summary.coveragePercent}%)`,
              },
              { id: 'grounding', label: 'Google Maps & Search Grounding' },
              { id: 'budget', label: `Budget & Expenses (${formatCurrency(budgetSummary.recordedActualTotal, trip.currency)})` },
              {
                id: 'map',
                label:
                  verifiedTripBreakdown &&
                  verifiedTripBreakdown.totalDistanceMeters !== null
                    ? `Route & Map Stops (${formatRouteDistance(verifiedTripBreakdown.totalDistanceMeters)})`
                    : 'Route & Map Stops',
              },
              { id: 'weather', label: 'Weather Forecast' },
              { id: 'share', label: `Share & Companions (${trip.members.length})` },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`py-3.5 px-4 border-b-2 whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'border-[#52b788] text-white font-semibold'
                  : 'border-transparent text-[#90a397] hover:text-[#e0ded5]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB: GOOGLE LIVE GROUNDING */}
      {activeTab === 'grounding' && (
        <GroundingPanel
          destination={trip.destination}
          latitude={trip.itinerary[0]?.activities[0]?.latitude}
          longitude={trip.itinerary[0]?.activities[0]?.longitude}
        />
      )}

      {/* TAB: DESTINATION COVERAGE DASHBOARD */}
      {activeTab === 'coverage' && (
        <DestinationCoverageDashboard
          trip={trip}
          coverageReport={liveCoverageReport}
          verifiedRoutesByDay={verifiedRoutesByDay}
          onAddRequestedPlace={handleAddRequestedPlace}
          onBulkExtractAndAdd={handleBulkExtractAndAdd}
          onUpdateDestination={handleUpdateRequestedDestination}
          onRemoveDestination={handleRemoveRequestedDestination}
          onReoptimizeSchedule={handleReoptimizeCoverage}
          onAddExtraDaysAndReoptimize={handleAddExtraDaysAndReoptimize}
          onLocateOnMap={handleLocateCoverageItemOnMap}
        />
      )}

      {/* TAB 1: ITINERARY TIMELINE */}
      {activeTab === 'itinerary' && (
        <div className="space-y-6">
          {/* Compact Live Destination Coverage Summary Bar */}
          {liveCoverageReport.summary.totalRequested > 0 && (
            <div
              data-testid="timeline-coverage-banner"
              className="p-4 bg-[#14201a] border border-[#2b4437] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-0.5 text-xs">
                <div className="font-semibold text-white flex flex-wrap items-center gap-2">
                  <span className="text-[#52b788] font-bold">
                    {liveCoverageReport.summary.coveragePercent}% Destination Coverage
                  </span>
                  <span className="text-[#698576]" aria-hidden="true">·</span>
                  <span className="text-[#c5dcd0]">
                    {liveCoverageReport.summary.totalScheduled} of {liveCoverageReport.summary.totalRequested} requested places scheduled
                  </span>
                  {liveCoverageReport.summary.totalNeedsClarification > 0 && (
                    <>
                      <span className="text-[#698576]" aria-hidden="true">·</span>
                      <span className="text-[#ffd166]">
                        {liveCoverageReport.summary.totalNeedsClarification} need clarification
                      </span>
                    </>
                  )}
                </div>
                {liveCoverageReport.summary.recommendedExtraDays > 0 && (
                  <p className="text-[11px] text-[#ffd166]">
                    Recommend adding {liveCoverageReport.summary.recommendedExtraDays} extra day(s) to fit all remaining feasible locations comfortably.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('coverage')}
                className="px-3.5 py-2 rounded-lg bg-[#1c3327] hover:bg-[#254534] border border-[#3a614c] text-xs font-semibold text-[#e6f0ea] shrink-0 cursor-pointer transition-colors"
              >
                Open Coverage Dashboard
              </button>
            </div>
          )}

          {/* Interactive Route Options & Geographic Feasibility Banner */}
          {displayRouteOptions.length > 0 && (
            <div id="route-selection-panel" className="p-5 bg-[#14201a] border border-[#2b4437] rounded-2xl shadow-lg space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#23352b] pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-[#213b2e] text-[#52b788]">
                      {routeValidation && !routeValidation.isContinuousDriveFeasible ? (
                        <Plane className="w-4 h-4" />
                      ) : (
                        <Compass className="w-4 h-4" />
                      )}
                    </span>
                    <h2 className="text-sm md:text-base font-bold text-white tracking-wide">
                      {routeValidation && !routeValidation.isContinuousDriveFeasible
                        ? `Multimodal Journey Options (${trip.origin} ✈ ${trip.destination})`
                        : `Route Options & Travel Corridors (${trip.origin} ➔ ${trip.destination})`}
                    </h2>
                  </div>
                  <p className="text-xs text-[#8ca395] mt-1">
                    {routeValidation && !routeValidation.isContinuousDriveFeasible
                      ? 'Continuous driving is not feasible for this trip. Selecting a multimodal option recalculates your actual itinerary, travel segments, and budget.'
                      : 'Selecting a route option recalculates your actual itinerary, stopovers, schedule, map, and budget.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#1c2c23] border border-[#30483a] text-[#52b788]">
                    {displayRouteOptions.length} {displayRouteOptions.length === 1 ? 'Valid Option' : 'Route Options'}
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-1 rounded-full bg-[#13211a] border border-[#2b4437] text-[#a7c2b3]">
                    v{trip.itineraryVersion || 1}
                  </span>
                </div>
              </div>

              {/* Geographic Feasibility Alert (e.g., ocean-separated trips like San Francisco -> Kyoto) */}
              {routeValidation && !routeValidation.isContinuousDriveFeasible && (
                <div
                  id="route-feasibility-alert"
                  className="p-3.5 rounded-xl bg-[#2a2213] border border-[#ffd166]/45 text-xs text-[#ffe3a3] flex items-start gap-2.5"
                >
                  <AlertTriangle className="w-4 h-4 text-[#ffd166] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold text-[#ffe599]">
                      Continuous Driving Route Rejected — Multimodal Travel Required
                    </div>
                    <p className="text-[#f0dca8] leading-relaxed">
                      {routeValidation.reason}
                    </p>
                  </div>
                </div>
              )}

              {/* Live Recalculation / Success / Error Feedback Banner */}
              {routeFeedback?.status === 'recalculating' && (
                <div
                  id="route-recalculating-banner"
                  className="p-3 rounded-xl bg-[#162b21] border border-[#52b788]/50 text-xs text-[#d6f5e3] flex items-center gap-2.5"
                >
                  <Loader2 className="w-4 h-4 text-[#52b788] animate-spin shrink-0" />
                  <span className="font-medium">{routeFeedback.message || 'Recalculating route-specific itinerary...'}</span>
                </div>
              )}

              {routeFeedback?.status === 'updated' && (
                <div
                  id="route-updated-banner"
                  className="p-3 rounded-xl bg-[#152e22] border border-[#52b788]/60 text-xs text-[#c7f9da] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#52b788] shrink-0" />
                    <span className="font-medium">{routeFeedback.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => clearRouteSelectionFeedback(trip.id)}
                    className="p-1 text-[#89c9a8] hover:text-white cursor-pointer"
                    aria-label="Dismiss route update message"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {routeFeedback?.status === 'error' && (
                <div
                  id="route-error-banner"
                  className="p-3 rounded-xl bg-[#301b1b] border border-[#ff6b6b]/55 text-xs text-[#ffd6d6] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#ff6b6b] shrink-0" />
                    <span>{routeFeedback.error}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => clearRouteSelectionFeedback(trip.id)}
                    className="p-1 text-[#ffa3a3] hover:text-white cursor-pointer"
                    aria-label="Dismiss route error message"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div
                id="route-selection-cards"
                className={`grid grid-cols-1 ${
                  displayRouteOptions.length === 1
                    ? 'md:grid-cols-1'
                    : displayRouteOptions.length === 2
                    ? 'md:grid-cols-2'
                    : 'md:grid-cols-3'
                } gap-3`}
              >
                {displayRouteOptions.map(opt => {
                  const isSelected = activeRouteOption?.id === opt.id;
                  const isPendingThis =
                    isRecalculatingRoute && routeFeedback?.pendingRouteId === opt.id;
                  const isMultimodal = opt.transportMode === 'multimodal' || opt.routeType === 'multimodal';
                  const providerBadge =
                    opt.dataSource === 'google_routes'
                      ? 'Google Routes Verified'
                      : isMultimodal
                      ? 'Air + Rail Est.'
                      : 'Est. Corridor';

                  return (
                    <div
                      key={opt.id}
                      onClick={() => {
                        if (!isSelected) void selectRouteOption(trip.id, opt.id);
                      }}
                      className={`cursor-pointer rounded-xl p-4 border transition-all flex flex-col justify-between ${
                        isSelected
                          ? 'bg-[#1b2f24] border-[#52b788] shadow-md ring-1 ring-[#52b788]/40'
                          : isPendingThis
                          ? 'bg-[#182c22] border-[#ffd166]/60 ring-1 ring-[#ffd166]/30'
                          : 'bg-[#111c16] border-[#25392e] hover:bg-[#16241c] text-[#a0b5a8]'
                      } ${isRecalculatingRoute && !isPendingThis ? 'opacity-75' : ''}`}
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          {opt.badge && (
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isSelected ? 'bg-[#52b788] text-[#0f1814]' : 'bg-[#1e3025] text-[#93bba2]'
                            }`}>
                              {opt.badge}
                            </span>
                          )}
                          {isPendingThis ? (
                            <span className="text-[11px] text-[#ffd166] font-bold flex items-center gap-1">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Updating...
                            </span>
                          ) : isSelected ? (
                            <span className="text-[11px] text-[#52b788] font-bold flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Selected
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#192c22] text-[#9dc4ae] border border-[#2c4a3a]">
                              {providerBadge}
                            </span>
                          )}
                        </div>

                        <h4 className="text-xs font-bold text-white line-clamp-2">{opt.title}</h4>
                        <p className="text-[11px] text-[#8ea598] line-clamp-3 leading-relaxed">{opt.description}</p>

                        <div className="text-[11px] text-[#718b7e] font-mono pt-1">
                          📍 {opt.routePath}
                        </div>

                        {/* Separate Multimodal / Route Segments */}
                        {opt.segments && opt.segments.length > 1 && (
                          <div className="space-y-1 pt-1.5">
                            {opt.segments.map(seg => (
                              <div
                                key={seg.id}
                                className="flex items-center justify-between gap-2 text-[10px] px-2 py-1 rounded bg-[#0e1712] border border-[#213329] text-[#b4cabc]"
                              >
                                <span className="flex items-center gap-1 truncate">
                                  {seg.mode === 'flight' ? (
                                    <Plane className="w-3 h-3 text-[#ffd166] shrink-0" />
                                  ) : seg.mode === 'rail' ? (
                                    <Train className="w-3 h-3 text-[#52b788] shrink-0" />
                                  ) : (
                                    <Car className="w-3 h-3 text-[#8ca395] shrink-0" />
                                  )}
                                  <span className="truncate capitalize">{seg.mode}: {seg.from} → {seg.to}</span>
                                </span>
                                <span className="text-[#ffd166] shrink-0">{seg.durationLabel}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1 pt-1">
                          {opt.highlights.slice(0, 3).map((hl, hIdx) => (
                            <span key={hIdx} className="text-[10px] px-1.5 py-0.5 bg-[#17251f] rounded text-[#a6c1b1] border border-[#23352b]">
                              {hl}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-[#23352b] flex flex-col gap-2 text-[11px]">
                        <span className="text-[#ffd166] font-semibold">
                          {opt.distanceKm > 0
                            ? `${opt.distanceKm.toLocaleString()} km${isMultimodal ? ' (est. air/rail)' : opt.dataSource === 'google_routes' ? '' : ' (est.)'}`
                            : 'Multimodal distance'}{' '}
                          · {opt.drivingDuration}
                        </span>
                        <button
                          type="button"
                          disabled={isPendingThis}
                          onClick={e => {
                            e.stopPropagation();
                            void selectRouteOption(trip.id, opt.id);
                          }}
                          className={`w-full py-2 px-3 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-70 ${
                            isSelected
                              ? 'bg-[#52b788] text-[#0d1612]'
                              : 'bg-[#1e2f25] hover:bg-[#274033] text-[#e6f0ea] border border-[#30483a]'
                          }`}
                        >
                          {isPendingThis ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Recalculating Plan...
                            </>
                          ) : isSelected ? (
                            'Selected Route (Active Plan)'
                          ) : (
                            'Select Route & Rebuild Plan'
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Synchronized Active Route Summary Strip */}
              {activeRouteOption && (
                <div
                  id="active-route-summary"
                  className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3 border-t border-[#23352b] text-[11px]"
                >
                  <div className="p-2.5 rounded-lg bg-[#0f1813] border border-[#22352a] col-span-2 sm:col-span-2">
                    <div className="text-[10px] uppercase tracking-wider text-[#789284]">Active Route</div>
                    <div className="font-semibold text-white truncate mt-0.5">{activeRouteOption.title}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#0f1813] border border-[#22352a]">
                    <div className="text-[10px] uppercase tracking-wider text-[#789284]">Mode</div>
                    <div className="font-semibold text-[#52b788] capitalize mt-0.5">
                      {activeRouteOption.transportMode === 'multimodal' ? 'Multimodal (Air + Ground)' : activeRouteOption.transportMode || 'Drive'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#0f1813] border border-[#22352a]">
                    <div className="text-[10px] uppercase tracking-wider text-[#789284]">Stopovers</div>
                    <div className="font-semibold text-white mt-0.5">
                      {activeRouteOption.stopoverCount ?? 0} {activeRouteOption.hasOvernightHalt ? '(Overnight)' : ''}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#0f1813] border border-[#22352a]">
                    <div className="text-[10px] uppercase tracking-wider text-[#789284]">Synced Budget</div>
                    <div className="font-semibold text-[#ffd166] mt-0.5">
                      {formatCurrency(budgetSummary.recordedActualTotal, trip.currency)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Inline Interactive Route Map synchronized with Daily Timeline */}
          <div id="inline-route-map-section" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#c6dad0]">
                <Compass className="w-4 h-4 text-[#52b788]" />
                <span>Interactive Trip Route Map</span>
                <span className="text-[11px] font-normal text-[#809b8c]">
                  Synced live with your itinerary stops & order
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('map')}
                  className="text-[11px] font-semibold text-[#52b788] hover:underline cursor-pointer"
                >
                  Open Full Route View
                </button>
                <button
                  type="button"
                  onClick={() => setShowInlineMap(v => !v)}
                  className="px-2.5 py-1 rounded-lg bg-[#16241d] hover:bg-[#1e3228] border border-[#2a4336] text-[11px] font-semibold text-[#bfd4c8] cursor-pointer"
                >
                  {showInlineMap ? 'Hide Map' : 'Show Map'}
                </button>
              </div>
            </div>

            {showInlineMap && (
              <InteractiveRouteMap
                trip={trip}
                compact={true}
                selectedDayId={mapDayFilter}
                onSelectDayId={nextId => {
                  setMapDayFilter(nextId);
                  if (nextId !== 'all') {
                    const idx = trip.itinerary.findIndex(d => d.id === nextId);
                    if (idx >= 0) setSelectedDayIndex(idx);
                  }
                }}
                focusedActivityId={focusedActivityId}
                onFocusActivity={handleMapFocusActivity}
                selectedSegmentKey={selectedSegmentKey}
                onSelectSegmentKey={setSelectedSegmentKey}
                travelMode={routeTravelMode}
                onTravelModeChange={setRouteTravelMode}
                onRoutesUpdated={handleRoutesUpdated}
                onApplyOptimizedOrder={handleApplyOptimizedOrder}
                onCoordinatesResolved={handleCoordinatesResolved}
              />
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* Day Selector Sidebar */}
            <div className="lg:col-span-1 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#738e80] mb-2 px-1">
                Itinerary Days ({trip.itinerary.length})
              </div>
              {trip.itinerary.map((day, idx) => {
                const daySum = verifiedTripBreakdown?.dailySummaries.find(
                  d => d.dayId === day.id
                );
                return (
                  <button
                    key={day.id}
                    onClick={() => {
                      setSelectedDayIndex(idx);
                      setMapDayFilter(day.id);
                    }}
                    className={`w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                      selectedDayIndex === idx
                        ? 'bg-[#213b2e] border-[#52b788] text-white shadow-md'
                        : 'bg-[#14201a] border-[#2b4437] text-[#c0d1c7] hover:bg-[#1b2b23]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">Day {day.dayNumber}</div>
                      <div className="text-[11px] text-[#93a89c]">{day.date}</div>
                      {daySum && daySum.totalDistanceMeters !== null && (
                        <div className="text-[10px] text-[#52b788] font-semibold mt-0.5">
                          {formatRouteDistance(daySum.totalDistanceMeters)} ·{' '}
                          {formatRouteDuration(daySum.totalDurationSeconds)}
                        </div>
                      )}
                    </div>
                    <div className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#182620] text-[#a9beb2] shrink-0">
                      {day.activities.length} stops
                    </div>
                  </button>
                );
              })}

              <button
                onClick={() => setIsAddActivityOpen(true)}
                className="w-full mt-4 p-3 rounded-xl border border-dashed border-[#3d5a4a] text-xs font-semibold text-[#52b788] hover:bg-[#1a2c22] transition-colors flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Add Activity
              </button>
            </div>

            {/* Activities Timeline */}
            <div className="lg:col-span-3 space-y-4">
              {activeDay && (() => {
                const activeDayRoute = verifiedRoutesByDay[activeDay.id];
                const activeDayTotals = activeDayRoute?.legs?.length
                  ? computeDayTotalsFromLegs(activeDayRoute.legs)
                  : null;
                return (
                <>
                  {/* Day Summary Header */}
                  <div className="p-4 bg-[#14201a] border border-[#2b4437] rounded-xl flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm md:text-base font-bold text-white flex flex-wrap items-center gap-2">
                        <span>Day {activeDay.dayNumber}: {activeDay.date}</span>
                        <span className="text-xs font-normal text-[#8ca395]">— {activeDay.summary}</span>
                      </h2>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        {activeDayRoute?.status === 'ready' &&
                          activeDayTotals &&
                          activeDayTotals.totalDistanceMeters !== null && (
                            <span
                              className="px-2.5 py-0.5 rounded-md bg-[#182c22] border border-[#52b788]/50 text-[#9de0bd] font-semibold flex items-center gap-1.5"
                              data-testid="timeline-day-verified-route"
                            >
                              <Route className="w-3.5 h-3.5 text-[#52b788]" />
                              <span>
                                Verified Route:{' '}
                                {formatRouteDistance(activeDayTotals.totalDistanceMeters)} ·{' '}
                                {formatRouteDuration(activeDayTotals.totalDurationSeconds)}{' '}
                                ({getTravelModeLabel(routeTravelMode)})
                              </span>
                            </span>
                          )}
                        {activeDay.routeSegment && (
                          <span className="px-2.5 py-0.5 rounded-md bg-[#192b21] border border-[#2d493a] text-[#82c8a0] font-mono flex items-center gap-1.5">
                            <Car className="w-3.5 h-3.5 text-[#52b788]" />
                            <span>{activeDay.routeSegment}</span>
                          </span>
                        )}
                        {activeDay.haltNote && (
                          <span className="px-2.5 py-0.5 rounded-md bg-[#2d2919] border border-[#524922] text-[#ffe082] font-medium flex items-center gap-1">
                            <span>📍</span>
                            <span>{activeDay.haltNote}</span>
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => setIsAddActivityOpen(true)}
                      className="flex items-center gap-1 px-3 py-1.5 bg-[#2e5d4b] hover:bg-[#3a735e] text-xs font-semibold rounded-lg text-white transition-colors shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> Stop
                    </button>
                  </div>

                {/* Schedule conflicts banner if any */}
                {!scheduleValidation.valid && (
                  <div className="p-3 bg-[#381a1a] border border-[#782b2b] rounded-xl text-xs text-[#ffb4b4] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-[#ff8080]" />
                    <span>Schedule Warning: {scheduleValidation.conflicts.join(', ')}</span>
                  </div>
                )}

                {/* Activity List */}
                <div className="space-y-3 relative before:absolute before:left-5 before:top-4 before:bottom-4 before:w-0.5 before:bg-[#23382d]">
                  {activeDay.activities.map((act, actIdx) => {
                    const isFocusedOnMap = focusedActivityId === act.id;
                    return (
                    <React.Fragment key={act.id}>
                    <div
                      id={`itinerary-activity-${act.id}`}
                      className={`relative pl-12 group rounded-xl p-4 transition-all border ${
                        isFocusedOnMap
                          ? 'bg-[#192d23] border-[#52b788] ring-2 ring-[#52b788]/40 shadow-lg'
                          : 'bg-[#131e18] hover:bg-[#18261f] border-[#25392e]'
                      }`}
                    >
                      {/* Timeline Dot Marker */}
                      <div className="absolute left-3.5 top-5 w-3.5 h-3.5 rounded-full bg-[#52b788] border-2 border-[#121c17] shadow" />

                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-[#52b788] flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {act.startTime} – {act.endTime} ({act.durationMinutes}m)
                            </span>
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-[#1d3026] text-[#b6d6c3]">
                              {act.category}
                            </span>
                            {act.verificationStatus === 'verified' && (
                              <span className="text-[10px] text-[#52b788] flex items-center gap-0.5">
                                <CheckCircle2 className="w-3 h-3" /> Verified Venue
                              </span>
                            )}
                            {isFocusedOnMap && (
                              <span className="text-[10px] px-2 py-0.5 rounded bg-[#52b788] text-[#0c1610] font-bold">
                                Focused on Map
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-bold text-white">{act.title}</h3>
                          <p className="text-xs text-[#9eb2a7] leading-relaxed">{act.description}</p>
                          <div className="flex flex-wrap items-center gap-2.5 pt-1 text-[11px] text-[#718b7e]">
                            {act.address && (
                              <span className="flex items-center gap-1 truncate max-w-sm">
                                <MapPin className="w-3 h-3 text-[#52b788] shrink-0" />
                                <span className="truncate">{cleanMapsLocation(act.title, act.address, trip.destination)}</span>
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSelectActivityForMap(act.id, activeDay.id)}
                              className="text-[#9de0bd] hover:text-white bg-[#1a2e24] hover:bg-[#234032] border border-[#2d4e3d] px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <MapPin className="w-2.5 h-2.5 text-[#52b788]" />
                              <span>Show on Map</span>
                            </button>
                            {act.address && (
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                  cleanMapsLocation(act.title, act.address, trip.destination)
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#52b788] hover:underline flex items-center gap-0.5 text-[10px] shrink-0 font-semibold"
                              >
                                <span>Google Maps</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>

                          {/* Activity Alternative Options Switcher */}
                          {act.options && act.options.length > 1 && (
                            <div className="mt-3 pt-3 border-t border-[#23352b]/80 space-y-1.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-[#8ba395] flex items-center gap-1.5">
                                  <Sparkles className="w-3.5 h-3.5 text-[#ffd166]" />
                                  <span>Options for this Stop:</span>
                                </span>
                                <span className="text-[10px] text-[#52b788] font-medium">Click to choose option</span>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                {act.options.map((opt, optIdx) => {
                                  const isSelected = act.selectedOptionId
                                    ? act.selectedOptionId === opt.id
                                    : (optIdx === 0 || act.title === opt.title);

                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => selectActivityOption(trip.id, activeDay.id, act.id, opt.id)}
                                      className={`p-2.5 rounded-lg text-left border transition-all flex flex-col justify-between ${
                                        isSelected
                                          ? 'bg-[#1e3427] border-[#52b788] text-white ring-1 ring-[#52b788]/40 shadow-sm'
                                          : 'bg-[#0f1712] border-[#22352a] text-[#8ca395] hover:bg-[#15231c] hover:text-[#d4e4db]'
                                      }`}
                                    >
                                      <div>
                                        <div className="flex items-center justify-between gap-1 mb-1">
                                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                            isSelected ? 'bg-[#52b788] text-[#0d1612]' : 'bg-[#18261f] text-[#7d9c8c]'
                                          }`}>
                                            Option {String.fromCharCode(65 + optIdx)}
                                            {opt.badge ? ` · ${opt.badge}` : ''}
                                          </span>
                                          {isSelected && (
                                            <span className="text-[10px] text-[#52b788] font-bold flex items-center gap-0.5">
                                              <CheckCircle2 className="w-3 h-3" /> Selected
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-xs font-semibold line-clamp-1">{opt.title}</div>
                                        <p className="text-[11px] text-[#849a8d] line-clamp-2 mt-0.5 leading-snug">
                                          {opt.description}
                                        </p>
                                      </div>
                                      <div className="mt-2 pt-1.5 border-t border-[#1c2c23] flex items-center justify-between text-[10px]">
                                        <span className="text-[#ffd166] font-medium">
                                          {opt.estimatedCost !== undefined && opt.estimatedCost > 0
                                            ? formatCurrency(opt.estimatedCost, trip.currency)
                                            : 'Free / Included'}
                                        </span>
                                        <span className={`font-semibold ${isSelected ? 'text-[#52b788]' : 'text-[#6a8476]'}`}>
                                          {isSelected ? 'Active Choice' : 'Switch ➔'}
                                        </span>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Cost & Reorder / Actions */}
                        <div className="flex md:flex-col items-center md:items-end justify-between gap-2 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[#23352b]">
                          <div className="text-xs font-semibold text-[#ffd166]">
                            {act.estimatedCost > 0 ? formatCurrency(act.estimatedCost, trip.currency) : 'Free / Included'}
                          </div>

                          <div className="flex items-center gap-1 opacity-90 group-hover:opacity-100 transition-opacity">
                            <button
                              onClick={() => handleMoveActivity(actIdx, 'up')}
                              disabled={actIdx === 0}
                              className="p-1 rounded bg-[#1c2c23] hover:bg-[#273d31] text-[#9bb0a4] disabled:opacity-30"
                              title="Move up"
                              aria-label="Move Up"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleMoveActivity(actIdx, 'down')}
                              disabled={actIdx === activeDay.activities.length - 1}
                              className="p-1 rounded bg-[#1c2c23] hover:bg-[#273d31] text-[#9bb0a4] disabled:opacity-30"
                              title="Move down"
                              aria-label="Move Down"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => deleteActivity(trip.id, activeDay.id, act.id)}
                              className="p-1 rounded bg-[#2c1a1a] hover:bg-[#3d2424] text-[#ff9999]"
                              title="Delete activity"
                              aria-label="Delete Activity"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Inline Verified Route Segment Connector between consecutive activities */}
                    {actIdx < activeDay.activities.length - 1 && (() => {
                      const nextAct = activeDay.activities[actIdx + 1];
                      const matchedLeg = findLegForConsecutiveStops(
                        activeDayRoute,
                        act.id,
                        nextAct.id
                      );
                      const segKey = buildSegmentKey(activeDay.id, act.id, nextAct.id);
                      const isSegSelected = selectedSegmentKey === segKey;
                      const isLoadingRoute = activeDayRoute?.status === 'loading';
                      const legReady = matchedLeg && isLegCalculated(matchedLeg);
                      const fromQ =
                        typeof act.latitude === 'number' && typeof act.longitude === 'number'
                          ? `${act.latitude.toFixed(6)},${act.longitude.toFixed(6)}`
                          : cleanMapsLocation(act.title, act.address, trip.destination);
                      const toQ =
                        typeof nextAct.latitude === 'number' && typeof nextAct.longitude === 'number'
                          ? `${nextAct.latitude.toFixed(6)},${nextAct.longitude.toFixed(6)}`
                          : cleanMapsLocation(nextAct.title, nextAct.address, trip.destination);
                      const googleDirUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
                        fromQ
                      )}&destination=${encodeURIComponent(
                        toQ
                      )}&travelmode=${toGoogleMapsUrlTravelMode(routeTravelMode)}`;

                      return (
                        <div
                          key={`connector-${segKey}`}
                          data-testid={`timeline-connector-${actIdx + 1}`}
                          className={`ml-10 px-3 py-2 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-2 transition-all ${
                            isSegSelected
                              ? 'bg-[#1f3328] border-[#ffd166] text-white'
                              : 'bg-[#0f1814] border-[#21352b] text-[#9bb3a5]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="px-1.5 py-0.5 rounded bg-[#182a21] border border-[#2c4a3b] text-[10px] font-bold text-[#9de0bd]">
                              Stop {actIdx + 1} → Stop {actIdx + 2}
                            </span>
                            {isLoadingRoute ? (
                              <span className="text-[#8ad8b1]">Calculating real route...</span>
                            ) : legReady ? (
                              <>
                                <span className="font-bold text-[#52b788] inline-flex items-center gap-1">
                                  <Route className="w-3 h-3" />
                                  {formatRouteDistance(matchedLeg.distanceMeters)}
                                </span>
                                <span>·</span>
                                <span className="font-bold text-[#ffd166] inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {formatRouteDuration(matchedLeg.durationSeconds)}
                                </span>
                                <span>·</span>
                                <span>{getTravelModeLabel(routeTravelMode)}</span>
                              </>
                            ) : matchedLeg && !legReady ? (
                              <span className="text-[#ffb899] font-medium">
                                Route unavailable ({getTravelModeLabel(routeTravelMode)})
                              </span>
                            ) : (
                              <span className="text-[#7c9789]">
                                Waiting for verified stop coordinates
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {matchedLeg && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleHighlightSegmentOnMap(segKey, activeDay.id)
                                }
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                                  isSegSelected
                                    ? 'bg-[#ffd166] border-[#ffd166] text-[#1a1405]'
                                    : 'bg-[#172820] hover:bg-[#22392d] border-[#2d4a3b] text-[#cde3d7]'
                                }`}
                              >
                                <Crosshair className="w-2.5 h-2.5" />
                                <span>
                                  {isSegSelected ? 'Highlighted' : 'Highlight on Map'}
                                </span>
                              </button>
                            )}
                            <a
                              href={googleDirUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-semibold text-[#52b788] hover:underline flex items-center gap-0.5"
                            >
                              <span>Directions</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                        </div>
                      );
                    })()}
                    </React.Fragment>
                  );
                  })}
                </div>
              </>
                );
              })()}
          </div>
        </div>
      </div>
    )}

      {/* TAB 2: BUDGET & EXPENSES */}
      {activeTab === 'budget' && (
        <div className="space-y-6">
          {/* Trip Currency Switcher Bar */}
          <div className="p-4 bg-[#14201a] border border-[#2b4437] rounded-xl flex flex-wrap items-center justify-between gap-3 shadow-md">
            <div>
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <DollarSign className="w-4 h-4 text-[#52b788]" />
                <span>Trip Currency & Exchange Unit</span>
              </span>
              <span className="text-[11px] text-[#8ca395]">
                Switch currency to automatically convert your trip budget and itemized expenses in real-time.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#a3b9ac] font-medium">Trip Currency:</span>
              <select
                value={trip.currency}
                onChange={e => changeTripCurrency(trip.id, e.target.value)}
                className="bg-[#1b2b22] hover:bg-[#22362b] border border-[#52b788] text-white font-bold text-xs px-3 py-1.5 rounded-lg focus:outline-none cursor-pointer transition-colors"
                aria-label="Trip Currency"
              >
                {Object.values(SUPPORTED_CURRENCIES).map(curr => (
                  <option key={curr.code} value={curr.code}>
                    {curr.symbol} {curr.code} — {curr.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Summary Row */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-4 bg-[#14201a] border border-[#2b4437] rounded-xl">
              <span className="text-[11px] uppercase tracking-wider text-[#799486] font-semibold">Allocated Budget</span>
              <div className="text-xl font-bold font-serif text-white mt-1">
                {formatCurrency(budgetSummary.budgetAmount, trip.currency)}
              </div>
            </div>
            <div className="p-4 bg-[#14201a] border border-[#2b4437] rounded-xl">
              <span className="text-[11px] uppercase tracking-wider text-[#799486] font-semibold">Actual Spending</span>
              <div className="text-xl font-bold font-serif text-[#ffd166] mt-1">
                {formatCurrency(budgetSummary.recordedActualTotal, trip.currency)}
              </div>
            </div>
            <div className="p-4 bg-[#14201a] border border-[#2b4437] rounded-xl">
              <span className="text-[11px] uppercase tracking-wider text-[#799486] font-semibold">Remaining Surplus</span>
              <div
                className={`text-xl font-bold font-serif mt-1 ${
                  budgetSummary.isOverBudget ? 'text-[#ff7b72]' : 'text-[#52b788]'
                }`}
              >
                {formatCurrency(budgetSummary.remainingBudget, trip.currency)}
              </div>
            </div>
            <div className="p-4 bg-[#14201a] border border-[#2b4437] rounded-xl">
              <span className="text-[11px] uppercase tracking-wider text-[#799486] font-semibold">Budget Utilization</span>
              <div className="text-xl font-bold font-serif text-white mt-1">{budgetSummary.percentUsed}%</div>
            </div>
          </div>

          {/* Budget Progress Bar */}
          <div className="p-5 bg-[#14201a] border border-[#2b4437] rounded-xl space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-[#96aea1]">Budget Progress ({budgetSummary.percentUsed}% used)</span>
              <span className={budgetSummary.isOverBudget ? 'text-[#ff7b72] font-semibold' : 'text-[#52b788]'}>
                {budgetSummary.isOverBudget ? 'Over Budget' : 'Within Safe Range'}
              </span>
            </div>
            <div className="w-full h-3 bg-[#1c2c23] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  budgetSummary.isOverBudget ? 'bg-[#e63946]' : 'bg-[#52b788]'
                }`}
                style={{ width: `${Math.min(budgetSummary.percentUsed, 100)}%` }}
              />
            </div>
          </div>

          {/* Expenses List & Category Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Itemized Expenses ({trip.expenses.length})</h3>
                <button
                  onClick={() => setIsAddExpenseOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2e5d4b] hover:bg-[#3b755f] text-xs font-semibold text-white transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Expense
                </button>
              </div>

              <div className="space-y-2.5">
                {trip.expenses.map(exp => (
                  <div
                    key={exp.id}
                    className="p-3.5 bg-[#14201a] border border-[#25392e] rounded-xl flex items-center justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">{exp.description}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-[#1d3026] text-[#b6d6c3]">
                          {exp.category}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#789184] mt-0.5">
                        Recorded on {exp.expenseDate} · Est: {formatCurrency(exp.estimatedAmount, trip.currency)}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-sm font-bold text-[#ffd166]">
                        {formatCurrency(exp.actualAmount, trip.currency)}
                      </div>
                      <button
                        onClick={() => deleteExpense(trip.id, exp.id)}
                        className="p-1 rounded bg-[#2b1919] hover:bg-[#3d2323] text-[#ff9999]"
                        title="Delete expense"
                        aria-label="Delete Expense"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Category Breakdown Cards */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-white">Category Breakdown</h3>
              <div className="p-4 bg-[#14201a] border border-[#2b4437] rounded-xl space-y-3 text-xs">
                {Object.entries(budgetSummary.categoryBreakdown).map(([cat, amounts]) => {
                  const pct =
                    budgetSummary.recordedActualTotal > 0
                      ? Math.round((amounts.actual / budgetSummary.recordedActualTotal) * 100)
                      : 0;
                  return (
                    <div key={cat} className="space-y-1">
                      <div className="flex justify-between items-baseline capitalize text-[#c0d1c7]">
                        <span>
                          {cat}
                          {amounts.actual === 0 && amounts.estimated > 0 && (
                            <span className="ml-1.5 text-[10px] normal-case text-[#7c9789]">
                              (Est: {formatCurrency(amounts.estimated, trip.currency)})
                            </span>
                          )}
                        </span>
                        <span className="font-semibold text-white">
                          {formatCurrency(amounts.actual, trip.currency)}
                          {pct > 0 && (
                            <span className="ml-1.5 text-[10px] font-normal text-[#8ca395]">
                              ({pct}%)
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[#1e2f26] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#52b788] transition-all duration-300"
                          style={{
                            width: `${Math.min(pct, 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ROUTE & MAP STOPS */}
      {activeTab === 'map' && (
        <InteractiveRouteMap
          trip={trip}
          selectedDayId={mapDayFilter}
          onSelectDayId={nextId => {
            setMapDayFilter(nextId);
            if (nextId !== 'all') {
              const idx = trip.itinerary.findIndex(d => d.id === nextId);
              if (idx >= 0) setSelectedDayIndex(idx);
            }
          }}
          focusedActivityId={focusedActivityId}
          onFocusActivity={(activityId, dayId) => {
            setFocusedActivityId(activityId);
            const dayIdx = trip.itinerary.findIndex(d => d.id === dayId);
            if (dayIdx >= 0) setSelectedDayIndex(dayIdx);
          }}
          selectedSegmentKey={selectedSegmentKey}
          onSelectSegmentKey={setSelectedSegmentKey}
          travelMode={routeTravelMode}
          onTravelModeChange={setRouteTravelMode}
          onRoutesUpdated={handleRoutesUpdated}
          onApplyOptimizedOrder={handleApplyOptimizedOrder}
          onCoordinatesResolved={handleCoordinatesResolved}
        />
      )}

      {/* TAB 4: WEATHER FORECAST */}
      {activeTab === 'weather' && (
        <div className="p-6 bg-[#14201a] border border-[#2b4437] rounded-2xl space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <CloudSun className="w-5 h-5 text-[#52b788]" />
                <span>Destination Climate & Meteorological Forecast</span>
              </h3>
              <p className="text-xs text-[#8ca395]">
                Live atmospheric intelligence for {trip.destination} during your travel dates.
              </p>
            </div>
            {weatherData && (
              <span className="text-xs px-2.5 py-1 rounded-full bg-[#1c2c23] border border-[#2b4437] text-[#93a99c]">
                Provider: Meteorological API
              </span>
            )}
          </div>

          {weatherData ? (
            <div className="space-y-6">
              {/* Current Overview Banner */}
              <div className="p-5 bg-gradient-to-r from-[#172820] to-[#122019] border border-[#2b4437] rounded-xl flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="text-4xl md:text-5xl font-serif font-bold text-white">
                    {weatherData.temperatureC}°C
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#e0ded5]">{weatherData.condition}</div>
                    <div className="text-xs text-[#8aa395]">{weatherData.temperatureF}°F · Wind: {weatherData.windKmh} km/h</div>
                  </div>
                </div>

                <div className="text-xs bg-[#121c17] p-3 rounded-lg border border-[#2b4437] max-w-sm">
                  <span className="font-semibold text-[#52b788] block mb-0.5">TripUp AI Packing Advice:</span>
                  <span className="text-[#a4b8ad]">{weatherData.recommendation}</span>
                </div>
              </div>

              {/* Multi-day forecast cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {weatherData.forecast?.map((f: any, idx: number) => (
                  <div key={idx} className="p-3.5 bg-[#17251f] border border-[#25392e] rounded-xl text-center space-y-1 text-xs">
                    <span className="text-[11px] font-bold text-[#8aa395] uppercase">{f.day}</span>
                    <div className="text-lg font-bold text-white">{f.tempC}°C</div>
                    <div className="text-[11px] text-[#c0d1c7]">{f.condition}</div>
                    <div className="text-[10px] text-[#52b788]">Rain Prob: {f.rainProb}%</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-[#8ca395]">
              Loading meteorological intelligence...
            </div>
          )}
        </div>
      )}

      {/* TAB 5: COMPANIONS & TRIP SHARING */}
      {activeTab === 'share' && (
        <div className="p-6 bg-[#14201a] border border-[#2b4437] rounded-2xl space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-[#52b788]" />
                <span>Travel Companions & Collaborative Access</span>
              </h3>
              <p className="text-xs text-[#8ca395]">
                Invite travel partners to view or co-edit itineraries and manage shared expenses.
              </p>
            </div>
          </div>

          {/* Temporary Share Link Generator & Management */}
          <TemporarySharePanel
            trip={trip}
            ownerDisplayName={userProfile?.name || 'TIRTHESH KOTHARI'}
            onPreviewShare={shareId => {
              if (onOpenSharePreview) {
                onOpenSharePreview(shareId);
              } else {
                window.open(`${window.location.origin}/?share=${encodeURIComponent(shareId)}`, '_blank', 'noopener,noreferrer');
              }
            }}
          />

          {/* Members List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7ea08f]">Current Trip Members</h4>
              <span className="text-[11px] text-[#8aa395]">
                {((trip.members && trip.members.length > 0) ? trip.members.length : 1)} traveler(s) connected
              </span>
            </div>
            <div className="space-y-2">
              {(trip.members && trip.members.length > 0 ? trip.members : [
                {
                  id: `mem-${trip.id}-owner`,
                  tripId: trip.id,
                  name: userProfile?.name || 'TIRTHESH KOTHARI',
                  email: userProfile?.email || 'kotharitirthesh30@gmail.com',
                  role: 'owner' as const,
                  joinedAt: trip.createdAt,
                }
              ]).map(member => {
                const isOwner = member.role === 'owner' ||
                  member.name.toLowerCase().includes('alex') ||
                  member.email.toLowerCase().includes('alex') ||
                  member.email === 'alex.rivera@example.com';
                const displayName = isOwner ? (userProfile?.name || 'TIRTHESH KOTHARI') : member.name;
                const displayEmail = isOwner ? (userProfile?.email || 'kotharitirthesh30@gmail.com') : member.email;
                return (
                  <div
                    key={member.id}
                    className="p-3.5 bg-[#17251f] border border-[#263b2f] rounded-xl flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-[#2e5d4b] text-white flex items-center justify-center font-bold">
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-bold text-white flex items-center gap-2">
                          <span>{displayName}</span>
                          {isOwner && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#2e5d4b]/60 text-[#a3e4d7] font-semibold">
                              Primary Creator
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8aa395]">{displayEmail}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#1e3427] text-[#52b788] border border-[#2d4d3a]">
                        {isOwner ? 'OWNER' : member.role}
                      </span>
                      {!isOwner && (
                        <button
                          onClick={() => handleRemoveCompanion(member.id)}
                          className="p-1.5 rounded-lg text-[#8aa395] hover:text-[#ef4444] hover:bg-[#251515] transition-colors cursor-pointer"
                          title="Remove companion"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Add Companion Form */}
          <div className="p-4 bg-[#14201a] border border-[#263b2f] rounded-xl space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#7ea08f] flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-[#52b788]" />
              <span>Invite New Companion</span>
            </h4>
            {inviteSuccessMsg && (
              <div className="p-2.5 rounded-lg bg-[#1e3427] border border-[#2d4d3a] text-xs text-[#52b788] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                <span>{inviteSuccessMsg}</span>
              </div>
            )}
            <form onSubmit={handleAddCompanionSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
              <input
                type="text"
                required
                placeholder="Companion name"
                value={inviteName}
                onChange={e => setInviteName(e.target.value)}
                className="bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white placeholder-[#5a7366] focus:outline-none focus:border-[#52b788]"
              />
              <input
                type="email"
                required
                placeholder="Companion email"
                value={inviteEmail}
                onChange={e => setInviteEmail(e.target.value)}
                className="bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white placeholder-[#5a7366] focus:outline-none focus:border-[#52b788]"
              />
              <select
                value={inviteRole}
                onChange={e => setInviteRole(e.target.value as 'editor' | 'viewer')}
                className="bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#52b788]"
              >
                <option value="editor">Editor (Can edit)</option>
                <option value="viewer">Viewer (Read-only)</option>
              </select>
              <button
                type="submit"
                className="px-4 py-2 bg-[#2e5d4b] hover:bg-[#3b755f] text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Member</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD ACTIVITY */}
      {isAddActivityOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md bg-[#14201a] border border-[#2b4437] rounded-2xl p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white">Add Activity to Day {activeDay?.dayNumber}</h3>
            <form onSubmit={handleAddActivitySubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[#c0d1c7] mb-1 font-medium">Activity Title</label>
                <input
                  type="text"
                  required
                  value={newActivityTitle}
                  onChange={e => setNewActivityTitle(e.target.value)}
                  placeholder="e.g. Traditional Tea Ceremony Tasting"
                  className="w-full bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-[#c0d1c7] mb-1 font-medium">Description</label>
                <textarea
                  rows={2}
                  value={newActivityDesc}
                  onChange={e => setNewActivityDesc(e.target.value)}
                  placeholder="Brief note or insider guidance..."
                  className="w-full bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#c0d1c7] mb-1 font-medium">Start Time</label>
                  <input
                    type="time"
                    value={newActivityStart}
                    onChange={e => setNewActivityStart(e.target.value)}
                    className="w-full bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[#c0d1c7] mb-1 font-medium">End Time</label>
                  <input
                    type="time"
                    value={newActivityEnd}
                    onChange={e => setNewActivityEnd(e.target.value)}
                    className="w-full bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#c0d1c7] mb-1 font-medium">Category</label>
                  <select
                    value={newActivityCategory}
                    onChange={e => setNewActivityCategory(e.target.value as TravelCategory)}
                    className="w-full bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white capitalize"
                  >
                    {['culture', 'heritage', 'nature', 'food', 'relaxation', 'adventure', 'architecture', 'shopping'].map(
                      c => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[#c0d1c7] mb-1 font-medium">Estimated Cost ({trip.currency})</label>
                  <input
                    type="number"
                    min="0"
                    value={newActivityCost}
                    onChange={e => setNewActivityCost(Number(e.target.value))}
                    className="w-full bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#c0d1c7] mb-1 font-medium">Address / Landmark</label>
                <input
                  type="text"
                  value={newActivityAddress}
                  onChange={e => setNewActivityAddress(e.target.value)}
                  placeholder="e.g. Higashiyama Ward, Kyoto"
                  className="w-full bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddActivityOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[#2b4437] text-[#c0d1c7] hover:bg-[#1a2b22]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#52b788] text-[#0c120f] font-bold hover:bg-[#40916c]"
                >
                  Save Activity
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD EXPENSE */}
      {isAddExpenseOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md bg-[#14201a] border border-[#2b4437] rounded-2xl p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white">Record Travel Expense</h3>
            <form onSubmit={handleAddExpenseSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[#c0d1c7] mb-1 font-medium">Expense Description</label>
                <input
                  type="text"
                  required
                  value={expDesc}
                  onChange={e => setExpDesc(e.target.value)}
                  placeholder="e.g. Kaiseki Lunch or Bullet Train Upgrade"
                  className="w-full bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-[#c0d1c7] mb-1 font-medium">Category</label>
                <select
                  value={expCategory}
                  onChange={e => setExpCategory(e.target.value as ExpenseCategory)}
                  className="w-full bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white capitalize"
                >
                  {['transport', 'accommodation', 'food', 'attractions', 'shopping', 'other'].map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#c0d1c7] mb-1 font-medium">Estimated Amount ({trip.currency})</label>
                  <input
                    type="number"
                    min="0"
                    value={expEst}
                    onChange={e => setExpEst(Number(e.target.value))}
                    className="w-full bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[#c0d1c7] mb-1 font-medium">Actual Amount ({trip.currency})</label>
                  <input
                    type="number"
                    min="0"
                    value={expAct}
                    onChange={e => setExpAct(Number(e.target.value))}
                    className="w-full bg-[#182620] border border-[#2b4437] rounded-lg px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddExpenseOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[#2b4437] text-[#c0d1c7] hover:bg-[#1a2b22]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#52b788] text-[#0c120f] font-bold hover:bg-[#40916c]"
                >
                  Record Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FLOATING ACTION: AI COPILOT LAUNCHER */}
      {!isCopilotOpen && (
        <div className="fixed bottom-6 right-6 z-40">
          <button
            onClick={() => setIsCopilotOpen(true)}
            className="flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-[#1b3b2c] hover:bg-[#25523d] border border-[#52b788] text-white font-semibold text-xs shadow-2xl hover:scale-105 active:scale-95 transition-all group cursor-pointer"
          >
            <div className="w-6 h-6 rounded-full bg-[#52b788] text-[#0c120f] flex items-center justify-center">
              <Sparkles className="w-3.5 h-3.5 group-hover:rotate-12 transition-transform" />
            </div>
            <span>Ask Travel Copilot</span>
            <span className="w-2 h-2 rounded-full bg-[#52b788] animate-ping" />
          </button>
        </div>
      )}

      {/* AI TRAVEL COPILOT DRAWER */}
      <TravelCopilotDrawer
        trip={trip}
        isOpen={isCopilotOpen}
        onClose={() => setIsCopilotOpen(false)}
        onApplyTripUpdate={(updatedTrip: Trip) => {
          updateTrip(trip.id, updatedTrip);
        }}
      />

      {/* TRIP VERSION COMPARISON & SNAPSHOTS MODAL */}
      <TripVersionComparisonModal
        trip={trip}
        isOpen={isVersionModalOpen}
        onClose={() => setIsVersionModalOpen(false)}
      />

      {/* MODAL: TEMPORARY SHARE LINK GENERATOR */}
      {isShareModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-modal-title"
        >
          <div className="w-full max-w-2xl bg-[#121c17] border border-[#2b4437] rounded-2xl p-6 shadow-2xl space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#23352b] pb-3">
              <div>
                <h3 id="share-modal-title" className="text-base font-bold text-white flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-[#52b788]" />
                  <span>Share Itinerary — {trip.title}</span>
                </h3>
                <p className="text-xs text-[#8ca395] mt-0.5">
                  Generate a temporary read-only link or manage travel companions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsShareModalOpen(false)}
                aria-label="Close share dialog"
                className="p-1.5 rounded-lg bg-[#182620] hover:bg-[#22352c] text-[#9eb2a7] hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <TemporarySharePanel
              trip={trip}
              ownerDisplayName={userProfile?.name || 'TIRTHESH KOTHARI'}
              compact
              onPreviewShare={shareId => {
                setIsShareModalOpen(false);
                if (onOpenSharePreview) {
                  onOpenSharePreview(shareId);
                } else {
                  window.open(`${window.location.origin}/?share=${encodeURIComponent(shareId)}`, '_blank', 'noopener,noreferrer');
                }
              }}
            />

            <div className="flex items-center justify-between pt-2 border-t border-[#23352b] text-xs">
              <button
                type="button"
                onClick={() => {
                  setIsShareModalOpen(false);
                  setActiveTab('share');
                }}
                className="text-[#52b788] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Manage Travel Companions ({trip.members.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setIsShareModalOpen(false)}
                className="px-4 py-1.5 rounded-lg border border-[#2b4437] text-[#c0d1c7] hover:bg-[#1a2b22] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
