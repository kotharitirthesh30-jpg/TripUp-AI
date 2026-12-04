import React, { useEffect, useState } from 'react';
import { Receipt, ExternalLink, CheckCircle2, Clock, XCircle, RotateCcw, RefreshCw } from 'lucide-react';
import { PaymentRecord } from '../../lib/payment-plans';
import { fetchPaymentHistoryApi } from '../../lib/razorpay-client';
import { useTravel } from '../../context/TravelContext';

interface PaymentHistorySectionProps {
  onOpenTrip: (tripId: string) => void;
}

export const PaymentHistorySection: React.FC<PaymentHistorySectionProps> = ({ onOpenTrip }) => {
  const { authUser, trips } = useTravel();
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const list = await fetchPaymentHistoryApi();
      setPayments(list);
    } catch {
      setPayments([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [authUser?.uid]);

  const statusBadge = (status: PaymentRecord['status']) => {
    switch (status) {
      case 'successful':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-[#52b788]/15 text-[#52b788] border border-[#52b788]/30">
            <CheckCircle2 className="w-3 h-3" />
            Successful
          </span>
        );
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-[#ffd166]/15 text-[#ffd166] border border-[#ffd166]/30">
            <Clock className="w-3 h-3" />
            Pending
          </span>
        );
      case 'refunded':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
            <RotateCcw className="w-3 h-3" />
            Refunded
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-red-500/15 text-red-300 border border-red-500/30">
            <XCircle className="w-3 h-3" />
            Failed
          </span>
        );
    }
  };

  const tripExistsInList = (tripId: string) => trips.some(t => t.id === tripId);

  return (
    <section className="mt-10 rounded-2xl bg-[#14201a] border border-[#2b4437] p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#52b788]/15 border border-[#52b788]/30 flex items-center justify-center">
            <Receipt className="w-5 h-5 text-[#52b788]" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#f5f2eb]">Payment & Plan History</h2>
            <p className="text-xs text-[#a3b8ad]">
              Your unlocked TripUp AI plans, Razorpay receipts, and quick trip access
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadHistory}
          className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-[#0e1612] hover:bg-[#1a2a22] border border-[#2b4437] text-xs font-medium text-[#c8d8cf] flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="py-8 text-center text-xs text-[#a3b8ad]">Loading payment history...</div>
      ) : payments.length === 0 ? (
        <div className="rounded-xl bg-[#0e1612] border border-[#1e3127] p-6 text-center">
          <p className="text-sm font-medium text-[#f5f2eb]">No plan selections or payments yet</p>
          <p className="text-xs text-[#a3b8ad] mt-1">
            Open any itinerary and select the Free Plan (₹0), Standard Plan (₹99), or Premium Plan (₹199) to see your records here.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[#1e3127] text-[11px] uppercase tracking-wider text-[#a3b8ad]">
                <th className="py-2.5 pr-4 font-semibold">Purchased Trip</th>
                <th className="py-2.5 px-3 font-semibold">Selected Plan</th>
                <th className="py-2.5 px-3 font-semibold">Amount Paid</th>
                <th className="py-2.5 px-3 font-semibold">Transaction ID</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold">Purchase Date</th>
                <th className="py-2.5 pl-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1a2b22] text-xs">
              {payments.map(item => (
                <tr key={item.id} className="hover:bg-[#0e1612]/60 transition-colors">
                  <td className="py-3.5 pr-4">
                    <div className="font-semibold text-[#f5f2eb]">{item.tripTitle}</div>
                    <div className="text-[11px] text-[#a3b8ad] truncate max-w-[200px]">
                      {item.routeTitle || item.destination}
                    </div>
                  </td>
                  <td className="py-3.5 px-3 font-medium text-[#dce8e1]">{item.planName}</td>
                  <td className="py-3.5 px-3 font-bold text-[#ffd166]">
                    {item.priceInr === 0 ? 'FREE – ₹0' : `₹${item.priceInr}`}
                  </td>
                  <td className="py-3.5 px-3 font-mono text-[11px] text-[#a3b8ad]">
                    {item.razorpayPaymentId || item.razorpayOrderId}
                  </td>
                  <td className="py-3.5 px-3">{statusBadge(item.status)}</td>
                  <td className="py-3.5 px-3 text-[#a3b8ad] whitespace-nowrap">
                    {new Date(item.paidAt || item.createdAt).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </td>
                  <td className="py-3.5 pl-3 text-right">
                    {tripExistsInList(item.tripId) ? (
                      <button
                        type="button"
                        onClick={() => onOpenTrip(item.tripId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#52b788]/15 hover:bg-[#52b788]/25 border border-[#52b788]/40 text-[#52b788] font-semibold transition-colors cursor-pointer"
                      >
                        View Trip Plan
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#6d8578]">Archived trip</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
