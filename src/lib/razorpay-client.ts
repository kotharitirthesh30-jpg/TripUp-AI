import { doc, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  PaymentPlanId,
  PaymentRecord,
  TripEntitlement,
  TripPlanContextInput,
  UnlockedTripContentResponse,
} from './payment-plans';

export interface RazorpayCheckoutOrder {
  orderId: string;
  amountPaise: number;
  priceInr: number;
  currency: 'INR';
  keyId: string;
  productName: string;
  description: string;
  planId: 'standard' | 'premium';
  planName: string;
  paymentRecordId: string;
}

export interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface RazorpayFailureResponse {
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
    metadata?: {
      order_id?: string;
      payment_id?: string;
    };
  };
}

interface RazorpayInstance {
  open(): void;
  on(event: string, handler: (response: RazorpayFailureResponse) => void): void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let razorpayScriptPromise: Promise<void> | null = null;

export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout can only run in a browser.'));
  }
  if (window.Razorpay) {
    return Promise.resolve();
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      if (window.Razorpay) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          razorpayScriptPromise = null;
          reject(new Error('Failed to load Razorpay Checkout script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(new Error('Unable to load Razorpay Checkout. Check your network connection.'));
    };
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
}

async function buildPaymentHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'TripUpAI',
  };
  try {
    const user = auth?.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // Proceed with HttpOnly session cookie if Firebase ID token is unavailable
  }
  return headers;
}

function isHtmlResponse(text: string): boolean {
  const trimmed = text.trim().toLowerCase();
  return (
    trimmed.startsWith('<!doctype html') ||
    trimmed.startsWith('<html') ||
    trimmed.includes('<body') ||
    trimmed.includes('<style>')
  );
}

async function parseJsonSafe<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    if (isHtmlResponse(text)) {
      throw new Error(
        'The payment server is still starting up. Please wait a few seconds and click Retry Payment.'
      );
    }
    throw new Error(
      text && text.length < 240 ? text : `Payment server returned status ${res.status}. Please try again.`
    );
  }
}

async function fetchWithWarmupRetry(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok && contentType.includes('text/html')) {
    await new Promise(resolve => setTimeout(resolve, 1500));
    return await fetch(url, init);
  }
  return res;
}

export async function selectFreePlanApi(params: {
  tripId: string;
  tripTitle: string;
  destination: string;
  routeId: string;
  routeTitle: string;
  tripContext?: TripPlanContextInput;
}): Promise<{
  success: boolean;
  payment: PaymentRecord;
  entitlement: TripEntitlement;
  content: UnlockedTripContentResponse;
}> {
  const headers = await buildPaymentHeaders();
  const res = await fetchWithWarmupRetry('/api/payments/select-free', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseJsonSafe<any>(res);
  if (!res.ok) {
    throw new Error(data?.error || 'Could not activate Free Plan.');
  }

  // Mirror ₹0 Free Plan selection to Firestore for signed-in verified users (paid plans are backend-only)
  const currentUser = auth?.currentUser;
  if (currentUser && currentUser.emailVerified && data?.payment?.id) {
    const p: PaymentRecord = data.payment;
    try {
      await setDoc(doc(db, 'payments', p.id), {
        id: p.id,
        userId: currentUser.uid,
        tripId: p.tripId,
        tripTitle: p.tripTitle,
        destination: p.destination,
        routeId: p.routeId,
        routeTitle: p.routeTitle,
        planId: 'free',
        planName: p.planName,
        priceInr: 0,
        amountPaise: 0,
        currency: 'INR',
        razorpayOrderId: p.razorpayOrderId,
        razorpayPaymentId: 'FREE_PLAN',
        status: 'successful',
        accessStatus: 'unlocked',
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `payments/${p.id}`);
      } catch {
        // Non-blocking: authoritative backend store already persisted this Free Plan selection
      }
    }
  }

  return data;
}

export async function createRazorpayOrderApi(params: {
  tripId: string;
  tripTitle: string;
  destination: string;
  routeId: string;
  routeTitle: string;
  planId: 'standard' | 'premium';
  tripContext?: TripPlanContextInput;
}): Promise<{
  alreadyUnlocked: boolean;
  entitlement?: TripEntitlement;
  content?: UnlockedTripContentResponse;
  order?: RazorpayCheckoutOrder;
}> {
  const headers = await buildPaymentHeaders();
  const res = await fetchWithWarmupRetry('/api/payments/create-order', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseJsonSafe<any>(res);
  if (!res.ok) {
    const error = new Error(data?.error || 'Failed to initiate payment order.') as Error & {
      code?: string;
    };
    error.code = data?.code;
    throw error;
  }
  return data;
}

export async function verifyRazorpayPaymentApi(params: {
  tripId: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}): Promise<{
  verified: boolean;
  duplicate?: boolean;
  payment: PaymentRecord;
  entitlement: TripEntitlement;
  content: UnlockedTripContentResponse;
}> {
  const headers = await buildPaymentHeaders();
  const res = await fetch('/api/payments/verify', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseJsonSafe<any>(res);
  if (!res.ok || !data?.verified) {
    throw new Error(data?.error || 'Payment verification failed on server.');
  }
  return data;
}

export async function recordPaymentFailureApi(params: {
  razorpay_order_id: string;
  reason?: string;
}): Promise<void> {
  try {
    const headers = await buildPaymentHeaders();
    await fetch('/api/payments/failure', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(params),
    });
  } catch {
    // Non-blocking audit call
  }
}

export async function fetchTripEntitlementApi(tripId: string): Promise<{
  tripId: string;
  unlockedPlan: PaymentPlanId;
  accessStatus: string;
  entitlement: TripEntitlement | null;
}> {
  const headers = await buildPaymentHeaders();
  const res = await fetch(`/api/payments/entitlement/${encodeURIComponent(tripId)}`, {
    method: 'GET',
    credentials: 'include',
    headers,
  });
  if (!res.ok) {
    return { tripId, unlockedPlan: 'free', accessStatus: 'locked', entitlement: null };
  }
  return await parseJsonSafe(res);
}

export async function fetchProtectedTripContentApi(
  tripId: string,
  requestedPlan: PaymentPlanId,
  tripContext?: TripPlanContextInput
): Promise<UnlockedTripContentResponse> {
  const headers = await buildPaymentHeaders();
  const res = await fetch(`/api/payments/trip-content/${encodeURIComponent(tripId)}`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({ requestedPlan, tripContext }),
  });
  const data = await parseJsonSafe<any>(res);
  if (!res.ok) {
    const err = new Error(data?.error || 'Access denied for this trip plan.') as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }
  return data as UnlockedTripContentResponse;
}

export async function fetchOrderStatusApi(orderId: string): Promise<{
  order: PaymentRecord;
  entitlement: TripEntitlement | null;
} | null> {
  try {
    const headers = await buildPaymentHeaders();
    const res = await fetch(`/api/payments/order-status/${encodeURIComponent(orderId)}`, {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    if (!res.ok) return null;
    return await parseJsonSafe(res);
  } catch {
    return null;
  }
}

export async function fetchPaymentHistoryApi(): Promise<PaymentRecord[]> {
  const headers = await buildPaymentHeaders();
  const res = await fetch('/api/payments/history', {
    method: 'GET',
    credentials: 'include',
    headers,
  });
  if (!res.ok) return [];
  const data = await parseJsonSafe<{ payments?: PaymentRecord[] }>(res);
  return Array.isArray(data.payments) ? data.payments : [];
}

export async function fetchAdminPaymentsApi(filters: {
  plan?: string;
  status?: string;
}): Promise<{
  metrics: {
    totalSuccessfulPayments: number;
    totalRevenueInr: number;
    freePlanSelections: number;
    standardPurchases: number;
    premiumPurchases: number;
  };
  records: PaymentRecord[];
}> {
  const headers = await buildPaymentHeaders();
  const params = new URLSearchParams();
  if (filters.plan && filters.plan !== 'all') params.set('plan', filters.plan);
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  const query = params.toString() ? `?${params.toString()}` : '';

  const res = await fetch(`/api/admin/payments${query}`, {
    method: 'GET',
    credentials: 'include',
    headers,
  });
  const data = await parseJsonSafe<any>(res);
  if (!res.ok) {
    throw new Error(data?.error || 'Admin access required.');
  }
  return data;
}

export async function openRazorpayCheckoutModal(params: {
  order: RazorpayCheckoutOrder;
  prefill?: { name?: string; email?: string };
  onSuccess: (response: RazorpaySuccessResponse) => void;
  onFailure: (message: string) => void;
  onDismiss: () => void;
}): Promise<void> {
  await loadRazorpayCheckoutScript();
  if (!window.Razorpay) {
    throw new Error('Razorpay Checkout SDK failed to initialize.');
  }

  let settled = false;
  const rzp = new window.Razorpay({
    key: params.order.keyId,
    amount: params.order.amountPaise,
    currency: params.order.currency,
    name: params.order.productName,
    description: `${params.order.description} (${params.order.planName})`,
    order_id: params.order.orderId,
    prefill: {
      name: params.prefill?.name || '',
      email: params.prefill?.email || '',
    },
    notes: {
      planId: params.order.planId,
    },
    theme: {
      color: '#52b788',
    },
    modal: {
      ondismiss: () => {
        if (!settled) {
          settled = true;
          params.onDismiss();
        }
      },
    },
    handler: (response: RazorpaySuccessResponse) => {
      if (!settled) {
        settled = true;
        params.onSuccess(response);
      }
    },
  });

  rzp.on('payment.failed', (failureResp: RazorpayFailureResponse) => {
    if (!settled) {
      settled = true;
      const reason =
        failureResp?.error?.description ||
        failureResp?.error?.reason ||
        'Payment failed in Razorpay Checkout.';
      params.onFailure(reason);
    }
  });

  rzp.open();
}
