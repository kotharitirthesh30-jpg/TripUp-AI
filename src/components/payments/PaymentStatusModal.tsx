import React from 'react';
import { CheckCircle2, XCircle, RotateCcw, ArrowLeft, ShieldCheck, Sparkles, X } from 'lucide-react';
import { PaymentPlanId, PAYMENT_PLANS } from '../../lib/payment-plans';

export interface PaymentModalState {
  type: 'success' | 'failure';
  planId: PaymentPlanId;
  planName: string;
  amountInr: number;
  paymentId?: string;
  orderId?: string;
  tripName: string;
  routeTitle?: string;
  errorMessage?: string;
}

interface PaymentStatusModalProps {
  state: PaymentModalState | null;
  onClose: () => void;
  onViewTripPlan: () => void;
  onRetryPayment: (planId: PaymentPlanId) => void;
  onBackToRoutes: () => void;
}

export const PaymentStatusModal: React.FC<PaymentStatusModalProps> = ({
  state,
  onClose,
  onViewTripPlan,
  onRetryPayment,
  onBackToRoutes,
}) => {
  if (!state) return null;

  const planDef = PAYMENT_PLANS[state.planId];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-status-modal-title"
    >
      <div className="relative w-full max-w-md rounded-2xl bg-[#14201a] border border-[#2b4437] shadow-2xl overflow-hidden text-[#f5f2eb]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close payment status dialog"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-[#a3b8ad] hover:text-[#f5f2eb] hover:bg-[#1e3127] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {state.type === 'success' ? (
          <div className="p-6 sm:p-7">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-[#52b788]/15 border border-[#52b788]/40 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-7 h-7 text-[#52b788]" />
              </div>
              <div>
                <h3 id="payment-status-modal-title" className="text-xl font-bold text-[#f5f2eb]">
                  Payment Successful!
                </h3>
                <p className="text-xs text-[#52b788] font-medium flex items-center gap-1 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Server-verified Razorpay transaction
                </p>
              </div>
            </div>

            <p className="text-sm text-[#c8d8cf] mb-5">
              Your TripUp AI trip plan has been unlocked successfully.
            </p>

            <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-4 space-y-2.5 text-sm mb-6">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#a3b8ad]">Trip Name</span>
                <span className="font-semibold text-[#f5f2eb] text-right truncate max-w-[220px]">
                  {state.tripName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#a3b8ad]">Selected Plan</span>
                <span className="font-semibold text-[#52b788] flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  {state.planName || planDef.name}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#a3b8ad]">Amount Paid</span>
                <span className="font-bold text-[#ffd166]">
                  {state.amountInr === 0 ? 'FREE – ₹0' : `₹${state.amountInr}`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#1e3127]">
                <span className="text-[#a3b8ad]">Payment ID</span>
                <span className="font-mono text-xs text-[#f5f2eb] bg-[#182720] px-2 py-0.5 rounded border border-[#2b4437] truncate max-w-[200px]">
                  {state.paymentId || 'Verified'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onViewTripPlan}
              className="w-full py-3 px-4 rounded-xl bg-[#52b788] hover:bg-[#40916c] text-[#0c120f] font-bold text-sm transition-colors cursor-pointer"
            >
              View Complete Trip Plan
            </button>
          </div>
        ) : (
          <div className="p-6 sm:p-7">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/40 flex items-center justify-center shrink-0">
                <XCircle className="w-7 h-7 text-red-400" />
              </div>
              <div>
                <h3 id="payment-status-modal-title" className="text-xl font-bold text-[#f5f2eb]">
                  Payment Failed
                </h3>
                <p className="text-xs text-red-300 mt-0.5">
                  {state.planName || planDef.name} ({planDef.displayPrice}) remains locked
                </p>
              </div>
            </div>

            <p className="text-sm text-[#c8d8cf] mb-4">
              Your payment could not be completed. Please try again.
            </p>

            {state.errorMessage && (
              <div className="rounded-xl bg-red-950/35 border border-red-500/30 p-3.5 text-xs text-red-200 mb-6 leading-relaxed">
                {state.errorMessage}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => onRetryPayment(state.planId)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#52b788] hover:bg-[#40916c] text-[#0c120f] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Retry Payment
              </button>
              <button
                type="button"
                onClick={onBackToRoutes}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#0e1612] hover:bg-[#1b2b23] text-[#f5f2eb] border border-[#2b4437] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Route Selection
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
