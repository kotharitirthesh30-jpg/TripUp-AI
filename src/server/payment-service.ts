import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  buildPremiumPlanPackage,
  buildStandardPlanPackage,
  isPlanUnlockedForTier,
  PAYMENT_PLANS,
  PaymentPlanId,
  PaymentRecord,
  TripEntitlement,
  TripPlanContextInput,
  UnlockedTripContentResponse,
} from '../lib/payment-plans';

export interface RazorpayOrderCreateParams {
  amountPaise: number;
  currency: 'INR';
  receipt: string;
  notes: Record<string, string>;
}

export interface RazorpayOrderResponse {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

export interface RazorpayPaymentFetchResponse {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  method?: string;
}

export interface RazorpayGatewayAdapter {
  isConfigured(): boolean;
  getKeyId(): string;
  getKeySecret(): string;
  getWebhookSecret(): string;
  getMode(): 'test' | 'live' | 'unconfigured';
  createOrder(params: RazorpayOrderCreateParams): Promise<RazorpayOrderResponse>;
  fetchPayment?(paymentId: string): Promise<RazorpayPaymentFetchResponse | null>;
}

export function createEnvRazorpayAdapter(): RazorpayGatewayAdapter {
  const getKeyId = () => (process.env.RAZORPAY_KEY_ID || '').trim();
  const getKeySecret = () => (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const getWebhookSecret = () => (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();

  const isPlaceholder = (val: string) =>
    !val ||
    val.startsWith('your_') ||
    val.includes('REPLACE_ME') ||
    val.includes('placeholder');

  return {
    getKeyId,
    getKeySecret,
    getWebhookSecret,
    isConfigured() {
      return !isPlaceholder(getKeyId()) && !isPlaceholder(getKeySecret());
    },
    getMode() {
      const keyId = getKeyId();
      if (isPlaceholder(keyId) || isPlaceholder(getKeySecret())) return 'unconfigured';
      return keyId.startsWith('rzp_live_') ? 'live' : 'test';
    },
    async createOrder(params: RazorpayOrderCreateParams): Promise<RazorpayOrderResponse> {
      const keyId = getKeyId();
      const keySecret = getKeySecret();
      if (isPlaceholder(keyId) || isPlaceholder(keySecret)) {
        throw new Error('RAZORPAY_NOT_CONFIGURED');
      }

      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const response = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: params.amountPaise,
          currency: params.currency,
          receipt: params.receipt,
          notes: params.notes,
        }),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new Error(`Razorpay order creation failed (${response.status}): ${errBody.slice(0, 200)}`);
      }

      const data = (await response.json()) as RazorpayOrderResponse;
      if (!data?.id || Number(data.amount) !== params.amountPaise || data.currency !== params.currency) {
        throw new Error('Razorpay returned an unexpected order payload.');
      }
      return data;
    },
    async fetchPayment(paymentId: string): Promise<RazorpayPaymentFetchResponse | null> {
      const keyId = getKeyId();
      const keySecret = getKeySecret();
      if (isPlaceholder(keyId) || isPlaceholder(keySecret)) return null;

      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        headers: {
          Authorization: `Basic ${authHeader}`,
        },
      });
      if (!response.ok) return null;
      return (await response.json()) as RazorpayPaymentFetchResponse;
    },
  };
}

/**
 * Cryptographically verifies Razorpay Checkout payment signature using HMAC-SHA256 & timingSafeEqual.
 */
export function verifyRazorpayCheckoutSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string
): boolean {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signature.trim(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Cryptographically verifies Razorpay Webhook signature against raw request body.
 */
export function verifyRazorpayWebhookSignature(
  rawBody: string | Buffer,
  signature: string,
  webhookSecret: string
): boolean {
  if (!rawBody || !signature || !webhookSecret) return false;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signature.trim(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

interface PersistedPaymentDatabase {
  payments: Record<string, PaymentRecord>;
  entitlements: Record<string, TripEntitlement>;
  tripContexts: Record<string, { userId: string; context: TripPlanContextInput }>;
  processedWebhookEvents: Record<string, string>;
}

export class PaymentStoreService {
  private readonly dbFilePath: string | null;
  private readonly gateway: RazorpayGatewayAdapter;
  private payments = new Map<string, PaymentRecord>();
  private entitlements = new Map<string, TripEntitlement>();
  private tripContexts = new Map<string, { userId: string; context: TripPlanContextInput }>();
  private processedWebhookEvents = new Map<string, string>();

  constructor(options: { dbFilePath?: string | null; gateway?: RazorpayGatewayAdapter } = {}) {
    this.dbFilePath = options.dbFilePath === undefined ? null : options.dbFilePath;
    this.gateway = options.gateway || createEnvRazorpayAdapter();
    this.loadFromDisk();
  }

  private entitlementKey(userId: string, tripId: string): string {
    return `${userId}::${tripId}`;
  }

  private loadFromDisk(): void {
    if (!this.dbFilePath) return;
    try {
      if (!fs.existsSync(this.dbFilePath)) return;
      const raw = fs.readFileSync(this.dbFilePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedPaymentDatabase>;
      for (const [k, v] of Object.entries(parsed.payments || {})) {
        this.payments.set(k, v);
      }
      for (const [k, v] of Object.entries(parsed.entitlements || {})) {
        this.entitlements.set(k, v);
      }
      for (const [k, v] of Object.entries(parsed.tripContexts || {})) {
        this.tripContexts.set(k, v);
      }
      for (const [k, v] of Object.entries(parsed.processedWebhookEvents || {})) {
        this.processedWebhookEvents.set(k, v);
      }
    } catch (err) {
      console.warn('Could not load persisted payment DB:', err);
    }
  }

  private persistToDisk(): void {
    if (!this.dbFilePath) return;
    try {
      const dir = path.dirname(this.dbFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const payload: PersistedPaymentDatabase = {
        payments: Object.fromEntries(this.payments.entries()),
        entitlements: Object.fromEntries(this.entitlements.entries()),
        tripContexts: Object.fromEntries(this.tripContexts.entries()),
        processedWebhookEvents: Object.fromEntries(this.processedWebhookEvents.entries()),
      };
      const tmpPath = `${this.dbFilePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf-8');
      fs.renameSync(tmpPath, this.dbFilePath);
    } catch (err) {
      console.warn('Could not persist payment DB:', err);
    }
  }

  public getPublicConfig() {
    return {
      configured: this.gateway.isConfigured(),
      mode: this.gateway.getMode(),
      currency: 'INR' as const,
      productName: 'TripUp AI',
      description: 'AI-powered personalized travel planning.',
      plans: PAYMENT_PLANS,
    };
  }

  public registerTripContext(userId: string, context: TripPlanContextInput): void {
    const key = this.entitlementKey(userId, context.tripId);
    this.tripContexts.set(key, { userId, context });
    this.persistToDisk();
  }

  public getEntitlement(userId: string, tripId: string): TripEntitlement | null {
    return this.entitlements.get(this.entitlementKey(userId, tripId)) || null;
  }

  public getOrderById(orderId: string): PaymentRecord | null {
    for (const record of this.payments.values()) {
      if (record.razorpayOrderId === orderId) return record;
    }
    return null;
  }

  /**
   * Checks if another user owns a paid entitlement for this tripId (for cross-user isolation checks).
   */
  public hasPaidEntitlementForOtherUser(userId: string, tripId: string): boolean {
    for (const ent of this.entitlements.values()) {
      if (ent.tripId === tripId && ent.userId !== userId && ent.unlockedPlan !== 'free' && ent.accessStatus === 'unlocked') {
        return true;
      }
    }
    return false;
  }

  /**
   * STEP 4 (FREE): Immediately activates the Free Plan (₹0) with no payment gateway required.
   */
  public selectFreePlan(params: {
    userId: string;
    userEmail?: string;
    userName?: string;
    tripId: string;
    tripTitle: string;
    destination: string;
    routeId: string;
    routeTitle: string;
    tripContext?: TripPlanContextInput;
  }): { payment: PaymentRecord; entitlement: TripEntitlement; content: UnlockedTripContentResponse } {
    const now = new Date().toISOString();
    if (params.tripContext) {
      this.registerTripContext(params.userId, params.tripContext);
    }

    const existingEnt = this.getEntitlement(params.userId, params.tripId);
    // Preserve higher unlocked paid tier if user already paid for Standard/Premium on this trip
    const effectiveUnlockedPlan: PaymentPlanId =
      existingEnt && existingEnt.accessStatus === 'unlocked' && existingEnt.unlockedPlan !== 'free'
        ? existingEnt.unlockedPlan
        : 'free';

    const paymentId = `pay_free_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const freeRecord: PaymentRecord = {
      id: paymentId,
      userId: params.userId,
      userEmail: params.userEmail,
      userName: params.userName,
      tripId: params.tripId,
      tripTitle: params.tripTitle.slice(0, 200),
      destination: params.destination.slice(0, 150),
      routeId: params.routeId.slice(0, 128),
      routeTitle: params.routeTitle.slice(0, 200),
      planId: 'free',
      planName: PAYMENT_PLANS.free.name,
      priceInr: 0,
      amountPaise: 0,
      currency: 'INR',
      razorpayOrderId: `free_order_${paymentId}`,
      razorpayPaymentId: 'FREE_PLAN',
      status: 'successful',
      accessStatus: 'unlocked',
      createdAt: now,
      updatedAt: now,
      paidAt: now,
    };

    // Only record a new free selection if the user has not already logged one for this trip
    const existingFree = Array.from(this.payments.values()).find(
      p => p.userId === params.userId && p.tripId === params.tripId && p.planId === 'free'
    );
    const savedPayment = existingFree || freeRecord;
    if (!existingFree) {
      this.payments.set(savedPayment.id, savedPayment);
    }

    const entitlement: TripEntitlement = {
      id: this.entitlementKey(params.userId, params.tripId),
      userId: params.userId,
      tripId: params.tripId,
      unlockedPlan: effectiveUnlockedPlan,
      selectedRouteId: params.routeId,
      selectedRouteTitle: params.routeTitle,
      paymentId: existingEnt?.paymentId || savedPayment.id,
      razorpayOrderId: existingEnt?.razorpayOrderId || savedPayment.razorpayOrderId,
      razorpayPaymentId: existingEnt?.razorpayPaymentId || savedPayment.razorpayPaymentId,
      accessStatus: 'unlocked',
      unlockedAt: existingEnt?.unlockedAt || now,
      updatedAt: now,
    };

    this.entitlements.set(entitlement.id, entitlement);
    this.persistToDisk();

    const content = this.getProtectedTripContent(params.userId, params.tripId, 'free', params.tripContext);
    return { payment: savedPayment, entitlement, content };
  }

  /**
   * Creates a real Razorpay order strictly using server-side plan pricing (₹99 = 9900 paise, ₹199 = 19900 paise).
   */
  public async createPaidOrder(params: {
    userId: string;
    userEmail?: string;
    userName?: string;
    tripId: string;
    tripTitle: string;
    destination: string;
    routeId: string;
    routeTitle: string;
    planId: 'standard' | 'premium';
    tripContext?: TripPlanContextInput;
  }): Promise<{
    alreadyUnlocked?: boolean;
    entitlement?: TripEntitlement;
    order?: {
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
    };
  }> {
    const plan = PAYMENT_PLANS[params.planId];
    if (!plan || !plan.requiresPayment) {
      throw new Error('INVALID_PAID_PLAN');
    }

    if (params.tripContext) {
      this.registerTripContext(params.userId, params.tripContext);
    }

    // Prevent duplicate charges if user already unlocked this tier or higher
    const existingEnt = this.getEntitlement(params.userId, params.tripId);
    if (
      existingEnt &&
      existingEnt.accessStatus === 'unlocked' &&
      isPlanUnlockedForTier(existingEnt.unlockedPlan, params.planId)
    ) {
      return { alreadyUnlocked: true, entitlement: existingEnt };
    }

    if (!this.gateway.isConfigured()) {
      throw new Error('RAZORPAY_NOT_CONFIGURED');
    }

    const receipt = `tripup_${params.planId}_${Date.now().toString(36)}`.slice(0, 40);
    const rzOrder = await this.gateway.createOrder({
      amountPaise: plan.amountPaise,
      currency: 'INR',
      receipt,
      notes: {
        tripId: params.tripId.slice(0, 120),
        planId: params.planId,
        routeId: params.routeId.slice(0, 120),
        userId: params.userId.slice(0, 120),
      },
    });

    const now = new Date().toISOString();
    const recordId = `pay_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
    const record: PaymentRecord = {
      id: recordId,
      userId: params.userId,
      userEmail: params.userEmail,
      userName: params.userName,
      tripId: params.tripId,
      tripTitle: params.tripTitle.slice(0, 200),
      destination: params.destination.slice(0, 150),
      routeId: params.routeId.slice(0, 128),
      routeTitle: params.routeTitle.slice(0, 200),
      planId: params.planId,
      planName: plan.name,
      priceInr: plan.priceInr,
      amountPaise: plan.amountPaise,
      currency: 'INR',
      razorpayOrderId: rzOrder.id,
      razorpayPaymentId: '',
      status: 'pending',
      accessStatus: 'locked',
      createdAt: now,
      updatedAt: now,
    };

    this.payments.set(record.id, record);
    this.persistToDisk();

    return {
      order: {
        orderId: rzOrder.id,
        amountPaise: plan.amountPaise,
        priceInr: plan.priceInr,
        currency: 'INR',
        keyId: this.gateway.getKeyId(),
        productName: 'TripUp AI',
        description: 'AI-powered personalized travel planning.',
        planId: params.planId,
        planName: plan.name,
        paymentRecordId: record.id,
      },
    };
  }

  /**
   * Cryptographically verifies Razorpay checkout callback signature, prevents duplicate processing,
   * validates order ownership, amount, and currency, and unlocks the trip plan.
   */
  public async verifyCheckoutPayment(params: {
    userId: string;
    tripId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): Promise<{
    payment: PaymentRecord;
    entitlement: TripEntitlement;
    content: UnlockedTripContentResponse;
    duplicate?: boolean;
  }> {
    const orderRecord = this.getOrderById(params.razorpayOrderId);
    if (!orderRecord) {
      throw new Error('ORDER_NOT_FOUND');
    }

    if (orderRecord.userId !== params.userId) {
      throw new Error('UNAUTHORIZED_ORDER_OWNER');
    }

    if (orderRecord.tripId !== params.tripId) {
      throw new Error('ORDER_TRIP_MISMATCH');
    }

    // Validate expected plan pricing on the server
    const authoritativePlan = PAYMENT_PLANS[orderRecord.planId];
    if (
      !authoritativePlan ||
      orderRecord.amountPaise !== authoritativePlan.amountPaise ||
      orderRecord.currency !== 'INR'
    ) {
      throw new Error('INVALID_ORDER_AMOUNT');
    }

    // Duplicate verification idempotency check
    if (orderRecord.status === 'successful') {
      if (orderRecord.razorpayPaymentId === params.razorpayPaymentId) {
        const existingEnt = this.getEntitlement(params.userId, params.tripId)!;
        const content = this.getProtectedTripContent(params.userId, params.tripId, orderRecord.planId);
        return { payment: orderRecord, entitlement: existingEnt, content, duplicate: true };
      }
      throw new Error('DUPLICATE_ORDER_CONFLICT');
    }

    const keySecret = this.gateway.getKeySecret();
    const isValidSig = verifyRazorpayCheckoutSignature(
      params.razorpayOrderId,
      params.razorpayPaymentId,
      params.razorpaySignature,
      keySecret
    );

    if (!isValidSig) {
      const failedRecord: PaymentRecord = {
        ...orderRecord,
        status: 'failed',
        accessStatus: 'locked',
        failureReason: 'Invalid Razorpay payment signature.',
        updatedAt: new Date().toISOString(),
      };
      this.payments.set(failedRecord.id, failedRecord);
      this.persistToDisk();
      throw new Error('INVALID_SIGNATURE');
    }

    // Optional live/test payment double-check via Razorpay Payments API if adapter provides it
    if (typeof this.gateway.fetchPayment === 'function') {
      try {
        const fetched = await this.gateway.fetchPayment(params.razorpayPaymentId);
        if (fetched) {
          if (
            fetched.order_id !== params.razorpayOrderId ||
            Number(fetched.amount) !== authoritativePlan.amountPaise ||
            fetched.currency !== 'INR' ||
            (fetched.status !== 'captured' && fetched.status !== 'authorized')
          ) {
            throw new Error('PAYMENT_VERIFICATION_MISMATCH');
          }
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'PAYMENT_VERIFICATION_MISMATCH') {
          throw err;
        }
        // Network issue on secondary lookup: HMAC signature over order_id|payment_id is already cryptographically verified
      }
    }

    return this.markOrderSuccessful(orderRecord, params.razorpayPaymentId);
  }

  private markOrderSuccessful(
    orderRecord: PaymentRecord,
    razorpayPaymentId: string
  ): {
    payment: PaymentRecord;
    entitlement: TripEntitlement;
    content: UnlockedTripContentResponse;
  } {
    const now = new Date().toISOString();
    const updatedRecord: PaymentRecord = {
      ...orderRecord,
      razorpayPaymentId,
      status: 'successful',
      accessStatus: 'unlocked',
      failureReason: undefined,
      paidAt: orderRecord.paidAt || now,
      updatedAt: now,
    };
    this.payments.set(updatedRecord.id, updatedRecord);

    const entKey = this.entitlementKey(orderRecord.userId, orderRecord.tripId);
    const prevEnt = this.entitlements.get(entKey);
    const bestPlan: PaymentPlanId =
      prevEnt &&
      prevEnt.accessStatus === 'unlocked' &&
      isPlanUnlockedForTier(prevEnt.unlockedPlan, orderRecord.planId)
        ? prevEnt.unlockedPlan
        : orderRecord.planId;

    const entitlement: TripEntitlement = {
      id: entKey,
      userId: orderRecord.userId,
      tripId: orderRecord.tripId,
      unlockedPlan: bestPlan,
      selectedRouteId: orderRecord.routeId,
      selectedRouteTitle: orderRecord.routeTitle,
      paymentId: updatedRecord.id,
      razorpayOrderId: updatedRecord.razorpayOrderId,
      razorpayPaymentId: updatedRecord.razorpayPaymentId,
      accessStatus: 'unlocked',
      unlockedAt: now,
      updatedAt: now,
    };

    this.entitlements.set(entKey, entitlement);
    this.persistToDisk();

    const content = this.getProtectedTripContent(orderRecord.userId, orderRecord.tripId, bestPlan);
    return { payment: updatedRecord, entitlement, content };
  }

  public recordPaymentFailure(params: {
    userId: string;
    razorpayOrderId: string;
    reason?: string;
  }): PaymentRecord | null {
    const existing = this.getOrderById(params.razorpayOrderId);
    if (!existing || existing.userId !== params.userId) return null;
    if (existing.status === 'successful') return existing; // Never downgrade verified payment

    const updated: PaymentRecord = {
      ...existing,
      status: 'failed',
      accessStatus: 'locked',
      failureReason: (params.reason || 'Payment cancelled or failed by user.').slice(0, 300),
      updatedAt: new Date().toISOString(),
    };
    this.payments.set(updated.id, updated);
    this.persistToDisk();
    return updated;
  }

  /**
   * Handles Razorpay Webhook events with HMAC-SHA256 verification and idempotency.
   */
  public processWebhook(params: {
    rawBody: string | Buffer;
    signature: string;
    eventId?: string;
  }): { handled: boolean; duplicate?: boolean; status?: string; orderId?: string } {
    const webhookSecret = this.gateway.getWebhookSecret();
    if (!webhookSecret) {
      throw new Error('WEBHOOK_SECRET_NOT_CONFIGURED');
    }

    const valid = verifyRazorpayWebhookSignature(params.rawBody, params.signature, webhookSecret);
    if (!valid) {
      throw new Error('INVALID_WEBHOOK_SIGNATURE');
    }

    const payload = JSON.parse(
      Buffer.isBuffer(params.rawBody) ? params.rawBody.toString('utf-8') : params.rawBody
    );

    const eventType = String(payload?.event || '');
    const paymentEntity = payload?.payload?.payment?.entity;
    const refundEntity = payload?.payload?.refund?.entity;
    const orderEntity = payload?.payload?.order?.entity;

    const orderId = String(paymentEntity?.order_id || orderEntity?.id || '');
    const paymentId = String(paymentEntity?.id || refundEntity?.payment_id || '');
    const dedupKey = params.eventId || `${eventType}:${orderId}:${paymentId}:${payload?.created_at || ''}`;

    if (this.processedWebhookEvents.has(dedupKey)) {
      return { handled: true, duplicate: true, orderId };
    }

    const orderRecord = orderId
      ? this.getOrderById(orderId)
      : paymentId
        ? Array.from(this.payments.values()).find(p => p.razorpayPaymentId === paymentId) || null
        : null;

    if (!orderRecord) {
      this.processedWebhookEvents.set(dedupKey, new Date().toISOString());
      this.persistToDisk();
      return { handled: false, status: 'order_not_found', orderId };
    }

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const paidAmount = Number(paymentEntity?.amount ?? orderEntity?.amount_paid ?? 0);
      const paidCurrency = String(paymentEntity?.currency || orderEntity?.currency || '');
      if (paidAmount !== orderRecord.amountPaise || paidCurrency !== 'INR') {
        throw new Error('WEBHOOK_AMOUNT_MISMATCH');
      }
      if (orderRecord.status !== 'successful') {
        this.markOrderSuccessful(orderRecord, paymentId || `wb_${Date.now()}`);
      }
      this.processedWebhookEvents.set(dedupKey, new Date().toISOString());
      this.persistToDisk();
      return { handled: true, status: 'successful', orderId: orderRecord.razorpayOrderId };
    }

    if (eventType === 'payment.failed') {
      if (orderRecord.status !== 'successful') {
        const failed: PaymentRecord = {
          ...orderRecord,
          razorpayPaymentId: paymentId || orderRecord.razorpayPaymentId,
          status: 'failed',
          accessStatus: 'locked',
          failureReason: String(paymentEntity?.error_description || 'Payment failed via Razorpay webhook.').slice(0, 300),
          updatedAt: new Date().toISOString(),
        };
        this.payments.set(failed.id, failed);
      }
      this.processedWebhookEvents.set(dedupKey, new Date().toISOString());
      this.persistToDisk();
      return { handled: true, status: 'failed', orderId: orderRecord.razorpayOrderId };
    }

    if (eventType === 'refund.processed' || eventType === 'payment.refunded') {
      const refunded: PaymentRecord = {
        ...orderRecord,
        status: 'refunded',
        accessStatus: 'revoked',
        updatedAt: new Date().toISOString(),
      };
      this.payments.set(refunded.id, refunded);

      // Recompute user's remaining highest successful entitlement for this trip
      const remaining = Array.from(this.payments.values()).filter(
        p =>
          p.userId === orderRecord.userId &&
          p.tripId === orderRecord.tripId &&
          p.status === 'successful' &&
          p.accessStatus === 'unlocked'
      );
      const entKey = this.entitlementKey(orderRecord.userId, orderRecord.tripId);
      if (remaining.length === 0) {
        const curEnt = this.entitlements.get(entKey);
        if (curEnt) {
          this.entitlements.set(entKey, {
            ...curEnt,
            unlockedPlan: 'free',
            accessStatus: 'revoked',
            updatedAt: new Date().toISOString(),
          });
        }
      }
      this.processedWebhookEvents.set(dedupKey, new Date().toISOString());
      this.persistToDisk();
      return { handled: true, status: 'refunded', orderId: orderRecord.razorpayOrderId };
    }

    this.processedWebhookEvents.set(dedupKey, new Date().toISOString());
    this.persistToDisk();
    return { handled: true, status: 'ignored_event', orderId };
  }

  /**
   * Authoritative server-side trip plan content gate.
   * Denies Standard/Premium content unless a verified successful entitlement exists for (userId, tripId).
   */
  public getProtectedTripContent(
    userId: string,
    tripId: string,
    requestedPlan: PaymentPlanId,
    fallbackContext?: TripPlanContextInput
  ): UnlockedTripContentResponse {
    if (fallbackContext) {
      const existingCtx = this.tripContexts.get(this.entitlementKey(userId, tripId));
      if (!existingCtx) {
        this.registerTripContext(userId, fallbackContext);
      }
    }

    const entitlement = this.getEntitlement(userId, tripId);

    // Explicitly block cross-user access attempts to another user's purchased trip
    if (requestedPlan !== 'free') {
      if (!entitlement || entitlement.accessStatus !== 'unlocked') {
        if (this.hasPaidEntitlementForOtherUser(userId, tripId)) {
          throw new Error('FORBIDDEN_OTHER_USER_TRIP');
        }
        throw new Error('PAYMENT_REQUIRED');
      }

      if (!isPlanUnlockedForTier(entitlement.unlockedPlan, requestedPlan)) {
        throw new Error('PAYMENT_REQUIRED');
      }
    }

    const unlockedPlan: PaymentPlanId =
      entitlement && entitlement.accessStatus === 'unlocked' ? entitlement.unlockedPlan : 'free';
    const ctx =
      this.tripContexts.get(this.entitlementKey(userId, tripId))?.context ||
      fallbackContext || {
        tripId,
        title: 'TripUp AI Itinerary',
        origin: 'Origin',
        destination: 'Destination',
        startDate: '',
        endDate: '',
        travelers: 2,
        budgetAmount: 0,
        currency: 'INR',
      };

    const mainAttractions = (ctx.itinerary || [])
      .flatMap(d => d.activities || [])
      .map(a => a.title)
      .slice(0, 5);

    const response: UnlockedTripContentResponse = {
      tripId,
      unlockedPlan,
      accessStatus: entitlement?.accessStatus || 'unlocked',
      selectedRouteId: entitlement?.selectedRouteId || 'route-opt-scenic-halt',
      freeOverview: {
        title: ctx.title,
        routeSummary: `${ctx.origin} ➔ ${ctx.destination}`,
        totalDays: Math.max(1, ctx.itinerary?.length || 1),
        mainAttractions: mainAttractions.length > 0 ? mainAttractions : [`${ctx.destination} Highlights`],
        basicTravelInfo: `${ctx.travelers} traveler(s) · ${ctx.travelStyle || 'balanced'} pace · ${ctx.startDate || 'Flexible dates'}`,
      },
    };

    if (isPlanUnlockedForTier(unlockedPlan, 'standard')) {
      response.standardPackage = buildStandardPlanPackage(ctx);
    }

    if (isPlanUnlockedForTier(unlockedPlan, 'premium')) {
      response.premiumPackage = buildPremiumPlanPackage(ctx);
    }

    return response;
  }

  public getUserPaymentHistory(userId: string): PaymentRecord[] {
    return Array.from(this.payments.values())
      .filter(p => p.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public getAdminPaymentsSummary(filters?: { plan?: string; status?: string }) {
    const all = Array.from(this.payments.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const paidSuccessful = all.filter(p => p.status === 'successful' && p.priceInr > 0);
    const metrics = {
      totalSuccessfulPayments: paidSuccessful.length,
      totalRevenueInr: paidSuccessful.reduce((sum, p) => sum + p.priceInr, 0),
      freePlanSelections: all.filter(p => p.planId === 'free' && p.status === 'successful').length,
      standardPurchases: all.filter(p => p.planId === 'standard' && p.status === 'successful').length,
      premiumPurchases: all.filter(p => p.planId === 'premium' && p.status === 'successful').length,
    };

    const records = all.filter(p => {
      if (filters?.plan && filters.plan !== 'all' && p.planId !== filters.plan) return false;
      if (filters?.status && filters.status !== 'all' && p.status !== filters.status) return false;
      return true;
    });

    return { metrics, records };
  }
}
