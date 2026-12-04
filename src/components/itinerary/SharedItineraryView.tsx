import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  ExternalLink,
  Printer,
  CopyPlus,
  ArrowLeft,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Car,
  CheckCircle2,
  Compass,
  DollarSign,
} from 'lucide-react';
import { SharedItineraryRecord, Trip } from '../../types/travel';
import {
  calculateBudgetSummary,
  cleanMapsLocation,
  formatCurrency,
  formatRemainingShareTime,
} from '../../lib/trip-logic';
import { fetchSharedItinerary, ShareLookupResult } from '../../lib/share-service';
import { InteractiveRouteMap } from './InteractiveRouteMap';

interface SharedItineraryViewProps {
  shareId: string;
  onExitShared: () => void;
  onSaveCopyToMyTrips: (snapshot: SharedItineraryRecord['tripSnapshot']) => string;
}

export const SharedItineraryView: React.FC<SharedItineraryViewProps> = ({
  shareId,
  onExitShared,
  onSaveCopyToMyTrips,
}) => {
  const [lookup, setLookup] = useState<ShareLookupResult | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'itinerary' | 'map' | 'budget'>('itinerary');
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [clonedTripId, setClonedTripId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    fetchSharedItinerary(shareId).then(res => {
      if (mounted) {
        setLookup(res);
        setIsLoading(false);
      }
    });
    return () => {
      mounted = false;
    };
  }, [shareId]);

  // Keep countdown fresh every 30s and enforce expiry live in UI
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  if (isLoading) {
    return (
      <div className="max-w-5xl mx-auto p-8 rounded-2xl bg-[#14201a] border border-[#2b4437] text-center space-y-3">
        <div className="w-10 h-10 mx-auto rounded-full border-2 border-[#52b788] border-t-transparent animate-spin" />
        <p className="text-sm font-semibold text-white">Loading shared itinerary...</p>
        <p className="text-xs text-[#8ca395]">Verifying temporary access link & expiration status</p>
      </div>
    );
  }

  if (!lookup || lookup.status !== 'active' || lookup.share.expiresAtMs <= nowMs) {
    const reason =
      lookup?.status === 'revoked'
        ? 'This temporary itinerary link has been revoked by the trip organizer.'
        : lookup?.status === 'expired' || (lookup?.status === 'active' && lookup.share.expiresAtMs <= nowMs)
        ? 'This temporary itinerary link has expired and is no longer accessible.'
        : 'We could not find an active itinerary for this temporary share link.';

    return (
      <div className="max-w-xl mx-auto my-8 p-8 rounded-2xl bg-[#14201a] border border-[#3a2626] text-center space-y-5 shadow-2xl">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#2a1919] border border-[#592c2c] flex items-center justify-center text-[#ff8b8b]">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-serif font-bold text-white">Temporary Link Unavailable</h1>
          <p className="text-sm text-[#b0c2b8] leading-relaxed">{reason}</p>
        </div>
        <div className="pt-2">
          <button
            type="button"
            onClick={onExitShared}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#52b788] hover:bg-[#40916c] text-[#0c120f] font-bold text-xs shadow-md transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Open TripUp AI Planner</span>
          </button>
        </div>
      </div>
    );
  }

  const { share } = lookup;
  const snap = share.tripSnapshot;
  const activeDay = snap.itinerary[selectedDayIndex] || snap.itinerary[0];
  const budgetSummary = calculateBudgetSummary(snap.budgetAmount || 0, snap.expenses || [], snap.itinerary);

  // Build Trip-compatible object for InteractiveRouteMap
  const tripForMap: Trip = {
    id: snap.id,
    userId: 'shared_viewer',
    title: snap.title,
    origin: snap.origin,
    destination: snap.destination,
    startDate: snap.startDate,
    endDate: snap.endDate,
    travelers: snap.travelers,
    budgetAmount: snap.budgetAmount || 0,
    currency: snap.currency,
    travelStyle: snap.travelStyle || 'balanced',
    interests: ['culture'],
    transportPreferences: ['driving', 'walking'],
    accommodationPreferences: 'boutique',
    dietaryPreference: snap.dietaryPreference || 'veg_nonveg',
    customPrompt: snap.customPrompt,
    status: 'upcoming',
    coverImageUrl: snap.coverImageUrl,
    routeOptions: snap.routeOptions,
    itinerary: snap.itinerary,
    expenses: snap.expenses || [],
    members: [],
    createdAt: share.createdAt,
    updatedAt: share.updatedAt,
  };

  const handleClone = () => {
    const newId = onSaveCopyToMyTrips(snap);
    setClonedTripId(newId);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 text-[#f4efe6]">
      {/* Read-Only Temporary Share Banner */}
      <div className="p-4 rounded-2xl bg-[#13231b] border border-[#52b788]/50 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-lg no-print">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#1f3d2f] border border-[#52b788]/40 flex items-center justify-center text-[#52b788] shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-0.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-white">Read-Only Shared Trip Plan</span>
              {share.label && (
                <span className="px-2 py-0.5 rounded-full bg-[#1e3427] text-[#a3e4d7] text-[10px] font-semibold">
                  {share.label}
                </span>
              )}
              <span className="px-2 py-0.5 rounded-full bg-[#24322b] text-[#ffd166] text-[10px] font-bold flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatRemainingShareTime(share.expiresAtMs, nowMs)}
              </span>
            </div>
            <p className="text-[#9eb5a8]">
              Shared by <strong className="text-white">{share.ownerDisplayName}</strong> · Expires on{' '}
              {new Date(share.expiresAtMs).toLocaleString()}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#192b22] hover:bg-[#22392d] border border-[#2e4b3b] text-xs font-semibold text-[#e2ded5] transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          {!clonedTripId ? (
            <button
              type="button"
              onClick={handleClone}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#52b788] hover:bg-[#40916c] text-[#0c120f] font-bold text-xs shadow transition-colors cursor-pointer"
            >
              <CopyPlus className="w-3.5 h-3.5" />
              <span>Save Copy to My Trips</span>
            </button>
          ) : (
            <span className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1e3427] border border-[#52b788] text-[#52b788] font-bold text-xs">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Saved to Your Dashboard!</span>
            </span>
          )}
          <button
            type="button"
            onClick={onExitShared}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#14201a] hover:bg-[#1f3128] border border-[#2b4437] text-xs font-medium text-[#c0d1c7] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Exit Shared View</span>
          </button>
        </div>
      </div>

      {/* Hero Banner */}
      <div className="relative rounded-2xl overflow-hidden border border-[#2b4437] bg-[#121c17] shadow-2xl">
        <div className="h-44 md:h-52 relative w-full overflow-hidden">
          <img
            src={snap.coverImageUrl || 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1200'}
            alt={snap.destination}
            className="w-full h-full object-cover brightness-60"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#121c17] via-[#121c17]/50 to-transparent" />
          <div className="absolute bottom-4 left-6 right-6">
            <div className="flex flex-wrap items-center gap-2 mb-1.5 text-xs">
              <span className="px-2.5 py-0.5 rounded-full bg-[#2e5d4b] text-white font-medium capitalize">
                {snap.travelStyle || 'balanced'} Pace
              </span>
              <span className="text-[#a6b8ad] flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#52b788]" />
                {snap.origin} ➔ {snap.destination}
              </span>
              <span className="text-[#a6b8ad] flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-[#52b788]" />
                {snap.startDate} to {snap.endDate} ({snap.itinerary.length} Days · {snap.travelers} Traveler(s))
              </span>
            </div>
            <h1 className="text-xl md:text-3xl font-bold font-serif text-white tracking-tight">{snap.title}</h1>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center border-t border-[#23352b] px-6 bg-[#0f1814] overflow-x-auto text-xs font-medium no-print">
          {(
            [
              { id: 'itinerary', label: 'Daily Timeline & Schedule' },
              { id: 'map', label: 'Route & Map Stops' },
              {
                id: 'budget',
                label: share.includeBudget
                  ? `Budget Overview (${formatCurrency(budgetSummary.budgetAmount, snap.currency)})`
                  : 'Budget (Private)',
              },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`py-3.5 px-4 border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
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

      {/* TAB 1: READ-ONLY TIMELINE */}
      {activeTab === 'itinerary' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-1 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#738e80] mb-2 px-1">
              Itinerary Days ({snap.itinerary.length})
            </div>
            {snap.itinerary.map((day, idx) => (
              <button
                key={day.id}
                type="button"
                onClick={() => setSelectedDayIndex(idx)}
                className={`w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                  selectedDayIndex === idx
                    ? 'bg-[#213b2e] border-[#52b788] text-white shadow-md'
                    : 'bg-[#14201a] border-[#2b4437] text-[#c0d1c7] hover:bg-[#1b2b23]'
                }`}
              >
                <div>
                  <div className="text-xs font-bold">Day {day.dayNumber}</div>
                  <div className="text-[11px] text-[#93a89c]">{day.date}</div>
                </div>
                <div className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#182620] text-[#a9beb2]">
                  {day.activities.length} stops
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-3 space-y-4">
            {activeDay && (
              <>
                <div className="p-4 bg-[#14201a] border border-[#2b4437] rounded-xl">
                  <h2 className="text-sm md:text-base font-bold text-white flex flex-wrap items-center gap-2">
                    <span>Day {activeDay.dayNumber}: {activeDay.date}</span>
                    <span className="text-xs font-normal text-[#8ca395]">— {activeDay.summary}</span>
                  </h2>
                  {(activeDay.routeSegment || activeDay.haltNote) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      {activeDay.routeSegment && (
                        <span className="px-2.5 py-0.5 rounded-md bg-[#192b21] border border-[#2d493a] text-[#82c8a0] font-mono flex items-center gap-1.5">
                          <Car className="w-3.5 h-3.5 text-[#52b788]" />
                          <span>{activeDay.routeSegment}</span>
                        </span>
                      )}
                      {activeDay.haltNote && (
                        <span className="px-2.5 py-0.5 rounded-md bg-[#2d2919] border border-[#524922] text-[#ffe082] font-medium flex items-center gap-1">
                          <Compass className="w-3.5 h-3.5" />
                          <span>{activeDay.haltNote}</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-3 relative before:absolute before:left-5 before:top-4 before:bottom-4 before:w-0.5 before:bg-[#23382d]">
                  {activeDay.activities.map(act => {
                    const cleanLoc = cleanMapsLocation(act.title, act.address, snap.destination);
                    return (
                      <div
                        key={act.id}
                        className="relative pl-12 bg-[#131e18] border border-[#25392e] rounded-xl p-4"
                      >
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
                            </div>
                            <h3 className="text-sm font-bold text-white">{act.title}</h3>
                            <p className="text-xs text-[#9eb2a7] leading-relaxed">{act.description}</p>
                            <div className="flex items-center gap-2 pt-1 text-[11px] text-[#718b7e]">
                              <span className="flex items-center gap-1 truncate max-w-sm">
                                <MapPin className="w-3 h-3 text-[#52b788] shrink-0" />
                                <span className="truncate">{cleanLoc}</span>
                              </span>
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanLoc)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#52b788] hover:underline flex items-center gap-0.5 text-[10px] shrink-0 font-semibold"
                              >
                                <span>Google Maps</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            </div>
                          </div>

                          {share.includeBudget && (
                            <div className="text-right shrink-0">
                              <div className="text-xs font-bold text-[#ffd166]">
                                {act.estimatedCost > 0
                                  ? formatCurrency(act.estimatedCost, snap.currency)
                                  : 'Free / Included'}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ROUTE & MAP STOPS */}
      {activeTab === 'map' && (
        <InteractiveRouteMap trip={tripForMap} />
      )}

      {/* TAB 3: BUDGET OVERVIEW (RESPECTS PRIVACY TOGGLE) */}
      {activeTab === 'budget' && (
        <div className="p-6 bg-[#14201a] border border-[#2b4437] rounded-2xl space-y-5">
          {!share.includeBudget ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#1b2c23] border border-[#2d4d3a] flex items-center justify-center text-[#52b788]">
                <Lock className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-white">Budget Details Kept Private</h3>
              <p className="text-xs text-[#8ca395] max-w-md mx-auto">
                The trip organizer chose to share only the itinerary timeline and route map for this temporary link.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-[#ffd166]" />
                <h3 className="text-base font-bold text-white">Shared Budget Overview</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 bg-[#182620] border border-[#2b4437] rounded-xl">
                  <span className="text-[11px] uppercase tracking-wider text-[#799486] font-semibold">
                    Planned Budget
                  </span>
                  <div className="text-xl font-bold font-serif text-white mt-1">
                    {formatCurrency(budgetSummary.budgetAmount, snap.currency)}
                  </div>
                </div>
                <div className="p-4 bg-[#182620] border border-[#2b4437] rounded-xl">
                  <span className="text-[11px] uppercase tracking-wider text-[#799486] font-semibold">
                    Recorded Expenses
                  </span>
                  <div className="text-xl font-bold font-serif text-[#ffd166] mt-1">
                    {formatCurrency(budgetSummary.recordedActualTotal, snap.currency)}
                  </div>
                </div>
                <div className="p-4 bg-[#182620] border border-[#2b4437] rounded-xl">
                  <span className="text-[11px] uppercase tracking-wider text-[#799486] font-semibold">
                    Estimated Total
                  </span>
                  <div className="text-xl font-bold font-serif text-[#52b788] mt-1">
                    {formatCurrency(budgetSummary.totalEstimated, snap.currency)}
                  </div>
                </div>
              </div>

              {snap.expenses && snap.expenses.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#7ea08f]">
                    Shared Expense Items ({snap.expenses.length})
                  </h4>
                  <div className="space-y-2">
                    {snap.expenses.map(exp => (
                      <div
                        key={exp.id}
                        className="p-3 bg-[#182620] border border-[#25392e] rounded-xl flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-bold text-white">{exp.description}</div>
                          <div className="text-[11px] text-[#789184] capitalize">{exp.category} · {exp.expenseDate}</div>
                        </div>
                        <div className="font-bold text-[#ffd166]">
                          {formatCurrency(exp.actualAmount, snap.currency)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
