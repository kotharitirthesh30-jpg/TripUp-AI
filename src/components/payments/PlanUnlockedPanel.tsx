import React from 'react';
import {
  CheckCircle2,
  Lock,
  Hotel,
  Utensils,
  Wallet,
  Compass,
  Landmark,
  Sparkles,
  Lightbulb,
  ShieldCheck,
} from 'lucide-react';
import {
  PAYMENT_PLANS,
  PaymentPlanId,
  UnlockedTripContentResponse,
  isPlanUnlockedForTier,
} from '../../lib/payment-plans';

interface PlanUnlockedPanelProps {
  unlockedPlan: PaymentPlanId;
  content: UnlockedTripContentResponse | null;
  loading: boolean;
  onRequestUpgrade: (targetPlan: 'standard' | 'premium') => void;
}

export const PlanUnlockedPanel: React.FC<PlanUnlockedPanelProps> = ({
  unlockedPlan,
  content,
  loading,
  onRequestUpgrade,
}) => {
  const activeDef = PAYMENT_PLANS[unlockedPlan];
  const hasStandard = isPlanUnlockedForTier(unlockedPlan, 'standard') && Boolean(content?.standardPackage);
  const hasPremium = isPlanUnlockedForTier(unlockedPlan, 'premium') && Boolean(content?.premiumPackage);

  return (
    <div
      id="unlocked-trip-plan-section"
      className="rounded-2xl bg-[#14201a] border border-[#2b4437] p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#1e3127]">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#52b788]/15 border border-[#52b788]/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-[#52b788]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-[#f5f2eb]">
                Active Plan: {activeDef.name} ({activeDef.displayPrice})
              </h3>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#52b788]/20 text-[#52b788] border border-[#52b788]/30">
                {unlockedPlan === 'free' ? 'Free Access Active' : 'Server-Verified Unlock'}
              </span>
            </div>
            <p className="text-xs text-[#a3b8ad] mt-0.5">
              {unlockedPlan === 'premium'
                ? 'Full Premium Heritage & Cultural Package unlocked — includes every Standard feature plus historical monuments, sacred temples, and luxury stays.'
                : unlockedPlan === 'standard'
                  ? 'Full Standard Plan unlocked — detailed hotels, dining, sightseeing, complete budget estimates, and curated travel tips are active below.'
                  : 'Basic trip overview & main attractions are active. Unlock Standard (₹99) or Premium (₹199) anytime for curated hotels, dining, complete budgets, and heritage guides.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {unlockedPlan === 'free' && (
            <button
              type="button"
              onClick={() => onRequestUpgrade('standard')}
              className="px-3.5 py-2 rounded-xl bg-[#1b2d24] hover:bg-[#243c30] border border-[#52b788]/40 text-[#52b788] text-xs font-semibold transition-colors cursor-pointer"
            >
              Unlock for ₹99
            </button>
          )}
          {unlockedPlan !== 'premium' && (
            <button
              type="button"
              onClick={() => onRequestUpgrade('premium')}
              className="px-3.5 py-2 rounded-xl bg-[#52b788] hover:bg-[#40916c] text-[#0c120f] text-xs font-bold transition-colors cursor-pointer"
            >
              Unlock Premium for ₹199
            </button>
          )}
        </div>
      </div>

      {loading && (
        <div className="text-xs text-[#a3b8ad] py-3">
          Verifying plan access with TripUp AI server...
        </div>
      )}

      {/* Free Plan Basic Overview (always included in Free, Standard, and Premium) */}
      {content?.freeOverview && (
        <div className="rounded-xl bg-[#0e1612] border border-[#1e3127] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#52b788] mb-2">
            <Compass className="w-4 h-4" />
            <span>Trip Overview & Main Attractions ({content.freeOverview.totalDays} Days)</span>
          </div>
          <p className="text-sm font-semibold text-[#f5f2eb] mb-1">
            {content.freeOverview.routeSummary}
          </p>
          <p className="text-xs text-[#a3b8ad] mb-3">{content.freeOverview.basicTravelInfo}</p>
          <div className="flex flex-wrap gap-2">
            {content.freeOverview.mainAttractions.map((spot, idx) => (
              <span
                key={idx}
                className="text-xs px-2.5 py-1 rounded-lg bg-[#16241d] border border-[#2b4437] text-[#dce8e1]"
              >
                {spot}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Standard Plan (₹99) Content — delivered strictly by backend after payment verification */}
      {hasStandard && content?.standardPackage ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-[#ffd166]">
            <CheckCircle2 className="w-4 h-4 text-[#52b788]" />
            <span>Standard Plan Unlocked — Hotels, Dining, Complete Budget & Travel Tips</span>
          </div>

          {/* Estimated Complete Trip Budget */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-3.5">
              <div className="text-[11px] text-[#a3b8ad] flex items-center gap-1.5 mb-1">
                <Wallet className="w-3.5 h-3.5 text-[#52b788]" />
                Travel Estimate
              </div>
              <div className="text-base font-bold text-[#f5f2eb]">
                ₹{content.standardPackage.expenseEstimates.travelEstimateInr.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-3.5">
              <div className="text-[11px] text-[#a3b8ad] flex items-center gap-1.5 mb-1">
                <Hotel className="w-3.5 h-3.5 text-[#52b788]" />
                Accommodation
              </div>
              <div className="text-base font-bold text-[#f5f2eb]">
                ₹{content.standardPackage.expenseEstimates.accommodationEstimateInr.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-3.5">
              <div className="text-[11px] text-[#a3b8ad] flex items-center gap-1.5 mb-1">
                <Utensils className="w-3.5 h-3.5 text-[#52b788]" />
                Food & Sightseeing
              </div>
              <div className="text-base font-bold text-[#f5f2eb]">
                ₹{content.standardPackage.expenseEstimates.foodAndSightseeingInr.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-xl bg-[#16271f] border border-[#52b788]/40 p-3.5">
              <div className="text-[11px] text-[#52b788] font-semibold mb-1">
                Complete Trip Budget
              </div>
              <div className="text-base font-bold text-[#ffd166]">
                ₹{content.standardPackage.expenseEstimates.totalEstimatedBudgetInr.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-[#a3b8ad] mt-0.5">
                ~₹{content.standardPackage.expenseEstimates.perTravelerEstimateInr.toLocaleString('en-IN')} / traveler
              </div>
            </div>
          </div>

          {/* Hotels & Restaurants */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#f5f2eb]">
                <Hotel className="w-4 h-4 text-[#52b788]" />
                <span>Recommended Hotels</span>
              </div>
              {content.standardPackage.hotelRecommendations.map((hotel, i) => (
                <div key={i} className="p-3 rounded-lg bg-[#14201a] border border-[#1e3127]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#f5f2eb]">{hotel.name}</span>
                    <span className="text-xs font-bold text-[#ffd166] shrink-0">
                      ₹{hotel.estimatedNightlyInr.toLocaleString('en-IN')}/night
                    </span>
                  </div>
                  <div className="text-[11px] text-[#52b788] mt-0.5">{hotel.area}</div>
                  <p className="text-xs text-[#a3b8ad] mt-1">{hotel.highlights}</p>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#f5f2eb]">
                <Utensils className="w-4 h-4 text-[#52b788]" />
                <span>Recommended Restaurants</span>
              </div>
              {content.standardPackage.restaurantRecommendations.map((rest, i) => (
                <div key={i} className="p-3 rounded-lg bg-[#14201a] border border-[#1e3127]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#f5f2eb]">{rest.name}</span>
                    <span className="text-xs font-bold text-[#ffd166] shrink-0">
                      ~₹{rest.estimatedMealInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#52b788] mt-0.5">
                    {rest.cuisine} · {rest.dietaryTag}
                  </div>
                  <p className="text-xs text-[#a3b8ad] mt-1">Must try: {rest.mustTry}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Useful Travel Tips */}
          <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#f5f2eb] mb-2.5">
              <Lightbulb className="w-4 h-4 text-[#ffd166]" />
              <span>Useful Travel Tips</span>
            </div>
            <ul className="space-y-1.5 text-xs text-[#c8d8cf]">
              {content.standardPackage.travelTips.map((tip, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-[#52b788] font-bold mt-0.5">•</span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-[#0e1612]/80 border border-dashed border-[#2b4437] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Lock className="w-4 h-4 text-[#ffd166] mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-[#f5f2eb]">
                Standard Plan Features Locked (₹99)
              </p>
              <p className="text-[11px] text-[#a3b8ad] mt-0.5">
                Hotel & restaurant recommendations, travel & accommodation budget breakdown, and curated travel tips unlock immediately after ₹99 Razorpay verification.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onRequestUpgrade('standard')}
            className="px-3.5 py-2 rounded-lg bg-[#1b2d24] hover:bg-[#243c30] border border-[#52b788]/40 text-[#52b788] text-xs font-semibold shrink-0 cursor-pointer"
          >
            Unlock for ₹99
          </button>
        </div>
      )}

      {/* Premium Plan (₹199) Content — delivered strictly by backend after ₹199 verification */}
      {hasPremium && content?.premiumPackage ? (
        <div className="space-y-4 pt-3 border-t border-[#2b4437]">
          <div className="flex items-center gap-2 text-sm font-bold text-[#ffd166]">
            <Sparkles className="w-4 h-4 text-[#ffd166]" />
            <span>Premium Heritage & Cultural Dossier Unlocked (₹199)</span>
          </div>
          <p className="text-xs text-[#c8d8cf] leading-relaxed">
            {content.premiumPackage.heritageDestinationOverview}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#ffd166]">
                <Landmark className="w-4 h-4" />
                <span>Historical Places & Monuments</span>
              </div>
              {content.premiumPackage.historicalMonuments.map((site, i) => (
                <div key={i} className="p-3 rounded-lg bg-[#14201a] border border-[#1e3127]">
                  <div className="text-sm font-semibold text-[#f5f2eb]">{site.name}</div>
                  <div className="text-[11px] text-[#52b788] mt-0.5">{site.bestTimeToVisit}</div>
                  <p className="text-xs text-[#a3b8ad] mt-1">{site.eraOrSignificance}</p>
                  <p className="text-xs text-[#c8d8cf] mt-1">{site.guidance}</p>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#ffd166]">
                <Sparkles className="w-4 h-4" />
                <span>Sacred Temples & Pilgrimage Destinations</span>
              </div>
              {content.premiumPackage.sacredTemplesAndPilgrimage.map((site, i) => (
                <div key={i} className="p-3 rounded-lg bg-[#14201a] border border-[#1e3127]">
                  <div className="text-sm font-semibold text-[#f5f2eb]">{site.name}</div>
                  <div className="text-[11px] text-[#52b788] mt-0.5">{site.bestTimeToVisit}</div>
                  <p className="text-xs text-[#a3b8ad] mt-1">{site.eraOrSignificance}</p>
                  <p className="text-xs text-[#c8d8cf] mt-1">{site.guidance}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#f5f2eb]">
                <Hotel className="w-4 h-4 text-[#ffd166]" />
                <span>Premium Heritage Stays</span>
              </div>
              {content.premiumPackage.premiumHotelRecommendations.map((hotel, i) => (
                <div key={i} className="p-3 rounded-lg bg-[#14201a] border border-[#1e3127]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#f5f2eb]">{hotel.name}</span>
                    <span className="text-xs font-bold text-[#ffd166] shrink-0">
                      ₹{hotel.estimatedNightlyInr.toLocaleString('en-IN')}/night
                    </span>
                  </div>
                  <div className="text-[11px] text-[#52b788] mt-0.5">{hotel.area}</div>
                  <p className="text-xs text-[#a3b8ad] mt-1">{hotel.highlights}</p>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-4 space-y-3">
              <div className="text-xs font-bold text-[#f5f2eb]">
                Cultural Experiences & Special Recommendations
              </div>
              <ul className="space-y-1.5 text-xs text-[#c8d8cf]">
                {content.premiumPackage.culturalExperiences.map((exp, i) => (
                  <li key={`c-${i}`} className="flex items-start gap-2">
                    <span className="text-[#ffd166] font-bold">✦</span>
                    <span>{exp}</span>
                  </li>
                ))}
                {content.premiumPackage.specialTravelRecommendations.map((rec, i) => (
                  <li key={`r-${i}`} className="flex items-start gap-2">
                    <span className="text-[#52b788] font-bold">•</span>
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-[#0e1612]/80 border border-dashed border-[#2b4437] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Lock className="w-4 h-4 text-[#ffd166] mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-[#f5f2eb]">
                Premium Heritage & Sacred Detour Features Locked (₹199)
              </p>
              <p className="text-[11px] text-[#a3b8ad] mt-0.5">
                Includes everything in Standard plus historical monuments, sacred temples & pilgrimage guides, luxury heritage hotels, and curated cultural experiences.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onRequestUpgrade('premium')}
            className="px-3.5 py-2 rounded-lg bg-[#52b788] hover:bg-[#40916c] text-[#0c120f] text-xs font-bold shrink-0 cursor-pointer"
          >
            Unlock Premium for ₹199
          </button>
        </div>
      )}
    </div>
  );
};
