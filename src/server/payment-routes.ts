import express, { Request, Response, Router } from 'express';
import { z } from 'zod';
import { PaymentPlanIdSchema, TripPlanContextInput } from '../lib/payment-plans';
import { PaymentStoreService } from './payment-service';
import {
  AuthVerificationError,
  hasValidMutationGuard,
  isVerifiedAdmin,
  resolveRequestUser,
  VerifiedRequestUser,
} from './auth-verify';

const TripIdRegex = /^[a-zA-Z0-9_-]{1,128}$/;

const TripContextSchema = z
  .object({
    tripId: z.string().regex(TripIdRegex),
    title: z.string().min(1).max(200),
    origin: z.string().min(1).max(150),
    destination: z.string().min(1).max(150),
    startDate: z.string().max(40).default(''),
    endDate: z.string().max(40).default(''),
    travelers: z.number().int().min(1).max(100).default(2),
    budgetAmount: z.number().min(0).default(0),
    currency: z.string().min(1).max(10).default('INR'),
    travelStyle: z.string().max(50).optional(),
    dietaryPreference: z.string().max(50).optional(),
    accommodationPreferences: z.string().max(150).optional(),
    routeOptions: z.array(z.any()).max(10).optional(),
    itinerary: z.array(z.any()).max(60).optional(),
  })
  .optional();

const SelectFreeBodySchema = z.object({
  tripId: z.string().regex(TripIdRegex, 'Invalid trip ID format.'),
  tripTitle: z.string().min(1).max(200),
  destination: z.string().min(1).max(150),
  routeId: z.string().min(1).max(128),
  routeTitle: z.string().min(1).max(200),
  tripContext: TripContextSchema,
});

const CreateOrderBodySchema = z.object({
  tripId: z.string().regex(TripIdRegex, 'Invalid trip ID format.'),
  tripTitle: z.string().min(1).max(200),
  destination: z.string().min(1).max(150),
  routeId: z.string().min(1).max(128),
  routeTitle: z.string().min(1).max(200),
  planId: z.enum(['standard', 'premium']),
  tripContext: TripContextSchema,
});

const VerifyPaymentBodySchema = z.object({
  tripId: z.string().regex(TripIdRegex, 'Invalid trip ID format.'),
  razorpay_order_id: z.string().min(4).max(128),
  razorpay_payment_id: z.string().min(4).max(128),
  razorpay_signature: z.string().min(16).max(256),
});

const RecordFailureBodySchema = z.object({
  razorpay_order_id: z.string().min(4).max(128),
  reason: z.string().max(300).optional(),
});

const TripContentBodySchema = z.object({
  requestedPlan: PaymentPlanIdSchema.default('free'),
  tripContext: TripContextSchema,
});

export interface PaymentRouterOptions {
  resolveUserOverride?: (
    req: Request,
    res: Response,
    options?: { createGuestIfMissing?: boolean }
  ) => Promise<VerifiedRequestUser | null>;
}

export function createPaymentRouter(
  paymentService: PaymentStoreService,
  options: PaymentRouterOptions = {}
): Router {
  const router = express.Router();
  const resolveUser = options.resolveUserOverride || resolveRequestUser;

  const handleAuthError = (err: unknown, res: Response): boolean => {
    if (err instanceof AuthVerificationError) {
      res.status(err.statusCode).json({ error: err.message });
      return true;
    }
    return false;
  };

  // Public gateway configuration (never returns secret keys)
  router.get('/api/payments/config', (_req: Request, res: Response) => {
    return res.json(paymentService.getPublicConfig());
  });

  // Establish or inspect verified user/session identity
  router.post('/api/payments/session', async (req: Request, res: Response) => {
    try {
      if (!hasValidMutationGuard(req)) {
        return res.status(403).json({ error: 'Invalid request origin.' });
      }
      const user = await resolveUser(req, res, { createGuestIfMissing: true });
      return res.json({
        authenticated: Boolean(user),
        authMethod: user?.authMethod || null,
        uid: user?.uid || null,
        isAdmin: isVerifiedAdmin(user),
      });
    } catch (err) {
      if (handleAuthError(err, res)) return;
      return res.status(500).json({ error: 'Failed to initialize payment session.' });
    }
  });

  // Option 1: Select Free Plan (₹0) — immediate access, no payment gateway
  router.post('/api/payments/select-free', async (req: Request, res: Response) => {
    try {
      if (!hasValidMutationGuard(req)) {
        return res.status(403).json({ error: 'Invalid request origin.' });
      }
      const parsed = SelectFreeBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Invalid free plan selection payload.',
          details: parsed.error.issues.map(i => i.message).slice(0, 3),
        });
      }

      const user = await resolveUser(req, res, { createGuestIfMissing: true });
      if (!user) {
        return res.status(401).json({ error: 'Unable to establish user session.' });
      }

      const result = paymentService.selectFreePlan({
        userId: user.uid,
        userEmail: user.email || undefined,
        userName: user.name || undefined,
        tripId: parsed.data.tripId,
        tripTitle: parsed.data.tripTitle,
        destination: parsed.data.destination,
        routeId: parsed.data.routeId,
        routeTitle: parsed.data.routeTitle,
        tripContext: parsed.data.tripContext as TripPlanContextInput | undefined,
      });

      return res.status(200).json({
        success: true,
        payment: result.payment,
        entitlement: result.entitlement,
        content: result.content,
      });
    } catch (err) {
      if (handleAuthError(err, res)) return;
      console.error('Error selecting free plan:', err);
      return res.status(500).json({ error: 'Failed to activate Free Plan.' });
    }
  });

  // Option 2 (₹99) & Option 3 (₹199): Create Razorpay Order strictly with server-side pricing
  router.post('/api/payments/create-order', async (req: Request, res: Response) => {
    try {
      if (!hasValidMutationGuard(req)) {
        return res.status(403).json({ error: 'Invalid request origin.' });
      }
      const parsed = CreateOrderBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Invalid order creation request. Please select Standard (₹99) or Premium (₹199).',
          details: parsed.error.issues.map(i => i.message).slice(0, 3),
        });
      }

      const user = await resolveUser(req, res, { createGuestIfMissing: true });
      if (!user) {
        return res.status(401).json({ error: 'Unable to establish user session.' });
      }

      const result = await paymentService.createPaidOrder({
        userId: user.uid,
        userEmail: user.email || undefined,
        userName: user.name || undefined,
        tripId: parsed.data.tripId,
        tripTitle: parsed.data.tripTitle,
        destination: parsed.data.destination,
        routeId: parsed.data.routeId,
        routeTitle: parsed.data.routeTitle,
        planId: parsed.data.planId,
        tripContext: parsed.data.tripContext as TripPlanContextInput | undefined,
      });

      if (result.alreadyUnlocked) {
        const content = paymentService.getProtectedTripContent(
          user.uid,
          parsed.data.tripId,
          parsed.data.planId,
          parsed.data.tripContext as TripPlanContextInput | undefined
        );
        return res.status(200).json({
          alreadyUnlocked: true,
          entitlement: result.entitlement,
          content,
        });
      }

      return res.status(201).json({
        alreadyUnlocked: false,
        order: result.order,
      });
    } catch (err: any) {
      if (handleAuthError(err, res)) return;
      if (err?.message === 'RAZORPAY_NOT_CONFIGURED') {
        return res.status(503).json({
          code: 'RAZORPAY_NOT_CONFIGURED',
          error:
            'Razorpay gateway credentials are not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment secrets to enable live or test checkout.',
        });
      }
      console.error('Error creating Razorpay order:', err);
      return res.status(502).json({
        error: 'Could not create payment order with Razorpay. Please try again.',
      });
    }
  });

  // Verify Razorpay Checkout payment signature on the backend and unlock trip plan
  router.post('/api/payments/verify', async (req: Request, res: Response) => {
    try {
      if (!hasValidMutationGuard(req)) {
        return res.status(403).json({ error: 'Invalid request origin.' });
      }
      const parsed = VerifyPaymentBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Invalid payment verification payload.',
          details: parsed.error.issues.map(i => i.message).slice(0, 3),
        });
      }

      const user = await resolveUser(req, res, { createGuestIfMissing: false });
      if (!user) {
        return res.status(401).json({ error: 'Authentication required to verify payment.' });
      }

      const result = await paymentService.verifyCheckoutPayment({
        userId: user.uid,
        tripId: parsed.data.tripId,
        razorpayOrderId: parsed.data.razorpay_order_id,
        razorpayPaymentId: parsed.data.razorpay_payment_id,
        razorpaySignature: parsed.data.razorpay_signature,
      });

      return res.status(200).json({
        verified: true,
        duplicate: Boolean(result.duplicate),
        payment: result.payment,
        entitlement: result.entitlement,
        content: result.content,
      });
    } catch (err: any) {
      if (handleAuthError(err, res)) return;
      const code = err?.message || 'VERIFICATION_FAILED';
      if (code === 'ORDER_NOT_FOUND') {
        return res.status(404).json({ verified: false, code, error: 'Payment order not found.' });
      }
      if (code === 'UNAUTHORIZED_ORDER_OWNER') {
        return res.status(403).json({ verified: false, code, error: 'You are not authorized to verify this payment.' });
      }
      if (code === 'ORDER_TRIP_MISMATCH' || code === 'INVALID_ORDER_AMOUNT' || code === 'PAYMENT_VERIFICATION_MISMATCH') {
        return res.status(400).json({ verified: false, code, error: 'Payment details did not match the server order.' });
      }
      if (code === 'INVALID_SIGNATURE') {
        return res.status(400).json({ verified: false, code, error: 'Payment signature verification failed.' });
      }
      if (code === 'DUPLICATE_ORDER_CONFLICT') {
        return res.status(409).json({ verified: false, code, error: 'Order has already been settled with a different payment ID.' });
      }
      console.error('Error verifying Razorpay payment:', err);
      return res.status(500).json({ verified: false, error: 'Failed to verify payment.' });
    }
  });

  // Record a payment cancellation or checkout failure without unlocking paid content
  router.post('/api/payments/failure', async (req: Request, res: Response) => {
    try {
      if (!hasValidMutationGuard(req)) {
        return res.status(403).json({ error: 'Invalid request origin.' });
      }
      const parsed = RecordFailureBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid payment failure payload.' });
      }
      const user = await resolveUser(req, res, { createGuestIfMissing: false });
      if (!user) {
        return res.status(401).json({ error: 'Session required.' });
      }
      const record = paymentService.recordPaymentFailure({
        userId: user.uid,
        razorpayOrderId: parsed.data.razorpay_order_id,
        reason: parsed.data.reason,
      });
      return res.status(200).json({ recorded: Boolean(record), payment: record });
    } catch (err) {
      if (handleAuthError(err, res)) return;
      return res.status(500).json({ error: 'Could not record payment failure.' });
    }
  });

  // Razorpay Webhook receiver (signed using raw request bytes + RAZORPAY_WEBHOOK_SECRET)
  router.post('/api/payments/webhook', (req: Request, res: Response) => {
    try {
      const signature = String(req.headers['x-razorpay-signature'] || '').trim();
      const eventId = String(req.headers['x-razorpay-event-id'] || '').trim() || undefined;
      const rawBody: Buffer | string =
        (req as Request & { rawBody?: Buffer }).rawBody || JSON.stringify(req.body || {});

      if (!signature) {
        return res.status(400).json({ error: 'Missing x-razorpay-signature header.' });
      }

      const result = paymentService.processWebhook({
        rawBody,
        signature,
        eventId,
      });

      return res.status(200).json({ received: true, ...result });
    } catch (err: any) {
      const code = err?.message || '';
      if (code === 'WEBHOOK_SECRET_NOT_CONFIGURED') {
        return res.status(503).json({ error: 'Razorpay webhook secret is not configured.' });
      }
      if (code === 'INVALID_WEBHOOK_SIGNATURE') {
        return res.status(400).json({ error: 'Invalid webhook signature.' });
      }
      if (code === 'WEBHOOK_AMOUNT_MISMATCH') {
        return res.status(400).json({ error: 'Webhook payment amount mismatch.' });
      }
      console.error('Webhook processing error:', err);
      return res.status(400).json({ error: 'Malformed webhook payload.' });
    }
  });

  // Check current verified entitlement for a trip
  router.get('/api/payments/entitlement/:tripId', async (req: Request, res: Response) => {
    try {
      const tripId = String(req.params.tripId || '');
      if (!TripIdRegex.test(tripId)) {
        return res.status(400).json({ error: 'Invalid trip ID format.' });
      }
      const user = await resolveUser(req, res, { createGuestIfMissing: false });
      if (!user) {
        return res.json({
          tripId,
          unlockedPlan: 'free',
          accessStatus: 'locked',
          entitlement: null,
        });
      }
      const entitlement = paymentService.getEntitlement(user.uid, tripId);
      return res.json({
        tripId,
        unlockedPlan: entitlement?.accessStatus === 'unlocked' ? entitlement.unlockedPlan : 'free',
        accessStatus: entitlement?.accessStatus || 'locked',
        entitlement,
      });
    } catch (err) {
      if (handleAuthError(err, res)) return;
      return res.status(500).json({ error: 'Failed to retrieve trip entitlement.' });
    }
  });

  // Poll order status (for network interruption recovery)
  router.get('/api/payments/order-status/:orderId', async (req: Request, res: Response) => {
    try {
      const orderId = String(req.params.orderId || '');
      if (!/^[a-zA-Z0-9_-]{4,128}$/.test(orderId)) {
        return res.status(400).json({ error: 'Invalid order ID format.' });
      }
      const user = await resolveUser(req, res, { createGuestIfMissing: false });
      if (!user) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      const order = paymentService.getOrderById(orderId);
      if (!order) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      if (order.userId !== user.uid && !isVerifiedAdmin(user)) {
        return res.status(403).json({ error: 'Forbidden.' });
      }
      const entitlement = paymentService.getEntitlement(order.userId, order.tripId);
      return res.json({ order, entitlement });
    } catch (err) {
      if (handleAuthError(err, res)) return;
      return res.status(500).json({ error: 'Failed to check order status.' });
    }
  });

  // Server-protected trip content endpoint (GET for direct endpoint checks, POST with live trip context)
  const handleProtectedTripContent = async (req: Request, res: Response) => {
    try {
      const tripId = String(req.params.tripId || '');
      if (!TripIdRegex.test(tripId)) {
        return res.status(400).json({ error: 'Invalid trip ID format.' });
      }

      let requestedPlan: 'free' | 'standard' | 'premium' = 'free';
      let tripContext: TripPlanContextInput | undefined;

      if (req.method === 'POST') {
        if (!hasValidMutationGuard(req)) {
          return res.status(403).json({ error: 'Invalid request origin.' });
        }
        const parsed = TripContentBodySchema.safeParse(req.body || {});
        if (!parsed.success) {
          return res.status(400).json({ error: 'Invalid trip content request.' });
        }
        requestedPlan = parsed.data.requestedPlan;
        tripContext = parsed.data.tripContext as TripPlanContextInput | undefined;
      } else {
        const rawPlan = String(req.query.plan || 'free');
        const parsedPlan = PaymentPlanIdSchema.safeParse(rawPlan);
        if (!parsedPlan.success) {
          return res.status(400).json({ error: 'Invalid plan parameter.' });
        }
        requestedPlan = parsedPlan.data;
      }

      const user = await resolveUser(req, res, { createGuestIfMissing: false });
      if (!user) {
        if (requestedPlan !== 'free') {
          return res.status(403).json({
            code: 'PAYMENT_REQUIRED',
            error: `Unlock the ${requestedPlan === 'premium' ? '₹199 Premium' : '₹99 Standard'} Plan to access this trip content.`,
          });
        }
        const freeContent = paymentService.getProtectedTripContent(
          'anonymous',
          tripId,
          'free',
          tripContext
        );
        return res.json(freeContent);
      }

      const content = paymentService.getProtectedTripContent(
        user.uid,
        tripId,
        requestedPlan,
        tripContext
      );
      return res.json(content);
    } catch (err: any) {
      if (handleAuthError(err, res)) return;
      if (err?.message === 'PAYMENT_REQUIRED') {
        return res.status(403).json({
          code: 'PAYMENT_REQUIRED',
          error: 'Payment verification is required on the server before accessing this paid trip plan.',
        });
      }
      if (err?.message === 'FORBIDDEN_OTHER_USER_TRIP') {
        return res.status(403).json({
          code: 'FORBIDDEN_OTHER_USER_TRIP',
          error: 'You do not have permission to access another user’s purchased trip plan.',
        });
      }
      console.error('Error serving protected trip content:', err);
      return res.status(500).json({ error: 'Failed to retrieve trip plan content.' });
    }
  };

  router.get('/api/payments/trip-content/:tripId', handleProtectedTripContent);
  router.post('/api/payments/trip-content/:tripId', handleProtectedTripContent);

  // Authenticated user's own payment history
  router.get('/api/payments/history', async (req: Request, res: Response) => {
    try {
      const user = await resolveUser(req, res, { createGuestIfMissing: false });
      if (!user) {
        return res.json({ payments: [] });
      }
      const payments = paymentService.getUserPaymentHistory(user.uid);
      return res.json({ payments });
    } catch (err) {
      if (handleAuthError(err, res)) return;
      return res.status(500).json({ error: 'Failed to retrieve payment history.' });
    }
  });

  // Admin-only payment management & revenue analytics
  router.get('/api/admin/payments', async (req: Request, res: Response) => {
    try {
      const user = await resolveUser(req, res, { createGuestIfMissing: false });
      if (!isVerifiedAdmin(user)) {
        return res.status(403).json({ error: 'Admin access required.' });
      }
      const plan = typeof req.query.plan === 'string' ? req.query.plan : 'all';
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      const summary = paymentService.getAdminPaymentsSummary({ plan, status });
      return res.json(summary);
    } catch (err) {
      if (handleAuthError(err, res)) return;
      return res.status(500).json({ error: 'Failed to load admin payment summary.' });
    }
  });

  return router;
}
