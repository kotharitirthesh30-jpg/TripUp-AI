import React, { useEffect, useState } from 'react';
import { Shield, IndianRupee, CheckCircle2, Sparkles, Filter, RefreshCw } from 'lucide-react';
import { PaymentRecord } from '../../lib/payment-plans';
import { fetchAdminPaymentsApi } from '../../lib/razorpay-client';

interface AdminMetrics {
  totalSuccessfulPayments: number;
  totalRevenueInr: number;
  freePlanSelections: number;
  standardPurchases: number;
  premiumPurchases: number;
}

export const AdminPaymentsSection: React.FC = () => {
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [records, setRecords] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadAdminData = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminPaymentsApi({ plan: planFilter, status: statusFilter });
      setMetrics(data.metrics);
      setRecords(data.records);
    } catch (err: any) {
      setError(err?.message || 'Unable to load admin payment analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [planFilter, statusFilter]);

  return (
    <div className="rounded-2xl bg-[#14201a] border border-[#2b4437] p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#ffd166]/15 border border-[#ffd166]/30 flex items-center justify-center">
            <Shield className="w-5 h-5 text-[#ffd166]" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[#f5f2eb]">
              Admin Payment Management
            </h3>
            <p className="text-xs text-[#a3b8ad]">
              Server-verified revenue analytics and transaction ledger across Free, ₹99 Standard, and ₹199 Premium tiers
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadAdminData}
          className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-[#0e1612] hover:bg-[#1a2a22] border border-[#2b4437] text-xs font-medium text-[#c8d8cf] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-red-950/35 border border-red-500/30 p-3.5 text-xs text-red-200">
          {error}
        </div>
      )}

      {metrics && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-3.5">
            <div className="text-[11px] text-[#a3b8ad] flex items-center gap-1 mb-1">
              <IndianRupee className="w-3.5 h-3.5 text-[#ffd166]" />
              Total Revenue
            </div>
            <div className="text-lg font-bold text-[#ffd166]">
              ₹{metrics.totalRevenueInr.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-3.5">
            <div className="text-[11px] text-[#a3b8ad] flex items-center gap-1 mb-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#52b788]" />
              Paid Orders
            </div>
            <div className="text-lg font-bold text-[#f5f2eb]">
              {metrics.totalSuccessfulPayments}
            </div>
          </div>
          <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-3.5">
            <div className="text-[11px] text-[#a3b8ad] mb-1">Free Plan (₹0)</div>
            <div className="text-lg font-bold text-[#c8d8cf]">{metrics.freePlanSelections}</div>
          </div>
          <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-3.5">
            <div className="text-[11px] text-[#a3b8ad] mb-1">Standard (₹99)</div>
            <div className="text-lg font-bold text-[#52b788]">{metrics.standardPurchases}</div>
          </div>
          <div className="rounded-xl bg-[#0e1612] border border-[#2b4437] p-3.5">
            <div className="text-[11px] text-[#a3b8ad] flex items-center gap-1 mb-1">
              <Sparkles className="w-3 h-3 text-[#ffd166]" />
              Premium (₹199)
            </div>
            <div className="text-lg font-bold text-[#ffd166]">{metrics.premiumPurchases}</div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <div className="flex items-center gap-1.5 text-xs text-[#a3b8ad]">
          <Filter className="w-3.5 h-3.5" />
          <span>Filters:</span>
        </div>
        <select
          value={planFilter}
          onChange={e => setPlanFilter(e.target.value)}
          aria-label="Filter by pricing plan"
          className="px-3 py-1.5 rounded-lg bg-[#0e1612] border border-[#2b4437] text-xs text-[#f5f2eb] focus:outline-none focus:border-[#52b788]"
        >
          <option value="all">All Plans</option>
          <option value="free">Free Plan (₹0)</option>
          <option value="standard">Standard Plan (₹99)</option>
          <option value="premium">Premium Plan (₹199)</option>
        </select>

        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          aria-label="Filter by payment status"
          className="px-3 py-1.5 rounded-lg bg-[#0e1612] border border-[#2b4437] text-xs text-[#f5f2eb] focus:outline-none focus:border-[#52b788]"
        >
          <option value="all">All Statuses</option>
          <option value="successful">Successful</option>
          <option value="pending">Pending</option>
          <option value="failed">Failed</option>
          <option value="refunded">Refunded</option>
        </select>
      </div>

      {/* Transaction Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="border-b border-[#1e3127] text-[11px] uppercase tracking-wider text-[#a3b8ad]">
              <th className="py-2 pr-3 font-semibold">User</th>
              <th className="py-2 px-3 font-semibold">Trip</th>
              <th className="py-2 px-3 font-semibold">Plan</th>
              <th className="py-2 px-3 font-semibold">Amount</th>
              <th className="py-2 px-3 font-semibold">Order / Payment ID</th>
              <th className="py-2 px-3 font-semibold">Status</th>
              <th className="py-2 pl-3 font-semibold">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1a2b22] text-xs">
            {loading ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-[#a3b8ad]">
                  Loading transactions...
                </td>
              </tr>
            ) : records.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-[#a3b8ad]">
                  No transactions match the selected filters.
                </td>
              </tr>
            ) : (
              records.map(r => (
                <tr key={r.id} className="hover:bg-[#0e1612]/60">
                  <td className="py-2.5 pr-3 text-[#c8d8cf]">
                    {r.userEmail || r.userId.slice(0, 14)}
                  </td>
                  <td className="py-2.5 px-3 text-[#f5f2eb] font-medium">{r.tripTitle}</td>
                  <td className="py-2.5 px-3 text-[#dce8e1]">{r.planName}</td>
                  <td className="py-2.5 px-3 font-bold text-[#ffd166]">₹{r.priceInr}</td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-[#a3b8ad]">
                    {r.razorpayPaymentId || r.razorpayOrderId}
                  </td>
                  <td className="py-2.5 px-3 capitalize text-[#52b788]">{r.status}</td>
                  <td className="py-2.5 pl-3 text-[#a3b8ad] whitespace-nowrap">
                    {new Date(r.createdAt).toLocaleDateString('en-IN')}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
