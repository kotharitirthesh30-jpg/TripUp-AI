import React, { useEffect } from 'react';
import {
  OptimizationProposal,
  formatRouteDistance,
  formatRouteDuration,
  getTravelModeLabel,
} from '../../lib/route-map-logic';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  Navigation,
  Route,
  Sparkles,
  X,
} from 'lucide-react';

interface RouteOptimizationModalProps {
  proposal: OptimizationProposal;
  onAccept: () => void;
  onReject: () => void;
}

export const RouteOptimizationModal: React.FC<RouteOptimizationModalProps> = ({
  proposal,
  onAccept,
  onReject,
}) => {
  const modeLabel = getTravelModeLabel(proposal.travelMode);
  const savedDistancePositive =
    proposal.distanceSavedMeters !== null && proposal.distanceSavedMeters > 50;
  const savedTimePositive =
    proposal.durationSavedSeconds !== null && proposal.durationSavedSeconds >= 60;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onReject();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onReject]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="route-optimization-title"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#121c17] border border-[#2d4a3b] shadow-2xl text-[#f4efe6]">
        {/* Header */}
        <div className="p-5 border-b border-[#23382d] flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#52b788]">
              <Sparkles className="w-4 h-4" />
              <span>Day {proposal.dayNumber} Route Optimization · {modeLabel}</span>
            </div>
            <h3
              id="route-optimization-title"
              className="text-lg font-serif font-bold text-white mt-1"
            >
              {proposal.orderChanged
                ? 'Recommended Stop Sequence Comparison'
                : 'Your Current Route Is Already Optimal'}
            </h3>
            <p className="text-xs text-[#90a89b] mt-1">
              Your starting point and final destination stay locked in place. Only intermediate stops are reordered for shorter {modeLabel.toLowerCase()} travel.
            </p>
          </div>
          <button
            type="button"
            onClick={onReject}
            aria-label="Close route optimization dialog"
            className="p-1.5 rounded-lg bg-[#192820] hover:bg-[#23392e] text-[#9eb5a8] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Metrics Comparison Strip */}
        <div className="p-5 border-b border-[#23382d] grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#0f1713]">
          <div className="p-3.5 rounded-xl bg-[#14201a] border border-[#25392e]">
            <div className="text-[11px] uppercase tracking-wider text-[#7e988a] font-semibold">
              Original Route
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-base font-bold text-white">
                {formatRouteDistance(proposal.originalDistanceMeters)}
              </span>
              <span className="text-xs text-[#96aea1]">
                · {formatRouteDuration(proposal.originalDurationSeconds)}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#16271f] border border-[#52b788]/60">
            <div className="text-[11px] uppercase tracking-wider text-[#52b788] font-semibold">
              Optimized Route
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-base font-bold text-white">
                {formatRouteDistance(proposal.optimizedDistanceMeters)}
              </span>
              <span className="text-xs text-[#a9d6be]">
                · {formatRouteDuration(proposal.optimizedDurationSeconds)}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#14201a] border border-[#25392e]">
            <div className="text-[11px] uppercase tracking-wider text-[#ffd166] font-semibold">
              Estimated Savings
            </div>
            <div className="mt-1.5 text-sm font-bold text-[#ffd166]">
              {!proposal.orderChanged ? (
                <span className="text-[#82c8a0]">Already best sequence</span>
              ) : savedDistancePositive || savedTimePositive ? (
                <span>
                  {savedDistancePositive
                    ? `-${formatRouteDistance(proposal.distanceSavedMeters)}`
                    : 'Same distance'}
                  {savedTimePositive
                    ? ` · -${formatRouteDuration(proposal.durationSavedSeconds)}`
                    : ''}
                </span>
              ) : (
                <span className="text-[#a5bcb0]">Minimal difference</span>
              )}
            </div>
          </div>
        </div>

        {/* Side-by-Side Stop Sequence Comparison */}
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Original Sequence */}
          <div className="rounded-xl bg-[#14201a] border border-[#25392e] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#b8ccc0]">
              <span className="flex items-center gap-1.5">
                <Route className="w-3.5 h-3.5 text-[#8ca395]" />
                Current Sequence ({proposal.originalStops.length} stops)
              </span>
            </div>
            <ol className="space-y-2">
              {proposal.originalStops.map((stop, idx) => {
                const isLocked =
                  idx === 0 || idx === proposal.originalStops.length - 1;
                return (
                  <li
                    key={`orig-${stop.activityId}`}
                    className="flex items-center gap-2.5 p-2 rounded-lg bg-[#101915] border border-[#1f3128] text-xs"
                  >
                    <span className="w-6 h-6 rounded-full bg-[#1e3127] text-[#b4c9bd] font-bold flex items-center justify-center shrink-0 text-[11px]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-white truncate">
                        {stop.activityName}
                      </div>
                      <div className="text-[10px] text-[#7c9587] truncate">
                        {stop.arrivalTime
                          ? `${stop.arrivalTime} – ${stop.departureTime}`
                          : stop.address}
                      </div>
                    </div>
                    {isLocked && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1c2c23] text-[#86a695] flex items-center gap-1 shrink-0">
                        <Lock className="w-2.5 h-2.5" />
                        {idx === 0 ? 'Start' : 'End'}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Optimized Sequence */}
          <div className="rounded-xl bg-[#15241c] border border-[#52b788]/50 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#9be0bc]">
              <span className="flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-[#52b788]" />
                Optimized Sequence ({proposal.optimizedStops.length} stops)
              </span>
              {proposal.orderChanged && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-[#52b788]/20 text-[#52b788]">
                  Reordered
                </span>
              )}
            </div>
            <ol className="space-y-2">
              {proposal.optimizedStops.map((stop, idx) => {
                const isLocked =
                  idx === 0 || idx === proposal.optimizedStops.length - 1;
                const origIdx = proposal.originalStops.findIndex(
                  s => s.activityId === stop.activityId
                );
                const moved = origIdx !== idx;
                return (
                  <li
                    key={`opt-${stop.activityId}`}
                    className={`flex items-center gap-2.5 p-2 rounded-lg border text-xs ${
                      moved
                        ? 'bg-[#1a3326] border-[#52b788]/60'
                        : 'bg-[#101915] border-[#1f3128]'
                    }`}
                  >
                    <span className="w-6 h-6 rounded-full bg-[#52b788] text-[#0c1610] font-bold flex items-center justify-center shrink-0 text-[11px]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-white truncate">
                        {stop.activityName}
                      </div>
                      <div className="text-[10px] text-[#89a998] truncate flex items-center gap-1">
                        {moved ? (
                          <span className="text-[#ffd166] font-medium">
                            Moved from Stop #{origIdx + 1}
                          </span>
                        ) : (
                          <span>
                            {stop.arrivalTime
                              ? `${stop.arrivalTime} – ${stop.departureTime}`
                              : stop.address}
                          </span>
                        )}
                      </div>
                    </div>
                    {isLocked && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1c2c23] text-[#86a695] flex items-center gap-1 shrink-0">
                        <Lock className="w-2.5 h-2.5" />
                        {idx === 0 ? 'Start' : 'End'}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-5 border-t border-[#23382d] flex flex-wrap items-center justify-between gap-3 bg-[#0f1713] rounded-b-2xl">
          <div className="text-[11px] text-[#829b8d] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#52b788]" />
            <span>Your itinerary will only be updated if you accept this change.</span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onReject}
              className="px-4 py-2 rounded-lg bg-[#1a2921] hover:bg-[#23382d] border border-[#2f493b] text-xs font-semibold text-[#c8dad0] transition-colors cursor-pointer"
            >
              {proposal.orderChanged ? 'Keep Original Order' : 'Close'}
            </button>
            {proposal.orderChanged && (
              <button
                type="button"
                onClick={onAccept}
                className="px-4 py-2 rounded-lg bg-[#52b788] hover:bg-[#45a578] text-[#0c1610] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-lg"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Accept Optimized Order</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
