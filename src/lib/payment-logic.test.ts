import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import {
  PAYMENT_PLANS,
  buildDefaultRouteOptionsForTrip,
  ensureThreeRouteOptions,
  resolvePlanForRouteOption,
  TripPlanContextInput,
} from './payment-plans';
import {
  PaymentStoreService,
  RazorpayGatewayAdapter,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from '../server/payment-service';
import { createPaymentRouter } from '../server/payment-routes';
import { ADMIN_EMAIL, VerifiedRequestUser } from '../server/auth-verify';

const TEST_KEY_ID = 'rzp_test_TripUpUnitKey123';
const TEST_KEY_SECRET = 'rzp_test_super_secret_unit_key_987654321';
const TEST_WEBHOOK_SECRET = 'whsec_test_tripup_webhook_secret_456789';

function createDeterministicTestGateway(overrides: Partial<RazorpayGatewayAdapter> = {}): RazorpayGatewayAdapter {
  let seq = 1;
  return {
    isConfigured: () => true,
    getKeyId: () => TEST_KEY_ID,
    getKeySecret: () => TEST_KEY_SECRET,
    getWebhookSecret: () => TEST_WEBHOOK_SECRET,
    getMode: () => 'test',
    async createOrder(params) {
      return {
        id: `order_test_${seq++}_${Date.now()}`,
        amount: params.amountPaise,
        currency: params.currency,
        receipt: params.receipt,
        status: 'created',
      };
    },
    async fetchPayment(paymentId) {
      return null;
    },
    ...overrides,
  };
}

function makeCheckoutSignature(orderId: string, paymentId: string, secret = TEST_KEY_SECRET): string {
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

function makeWebhookSignature(rawBody: string, secret = TEST_WEBHOOK_SECRET): string {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

const SAMPLE_TRIP_CONTEXT: TripPlanContextInput = {
  tripId: 'trip-jaipur-2026',
  title: 'Royal Heritage Escape: Jaipur & Amber',
  origin: 'Mumbai, India',
  destination: 'Jaipur, Rajasthan, India',
  startDate: '2026-12-10',
  endDate: '2026-12-13',
  travelers: 2,
  budgetAmount: 24000,
  currency: 'INR',
  travelStyle: 'balanced',
  dietaryPreference: 'pure_veg',
  itinerary: [
    {
      dayNumber: 1,
      date: '2026-12-10',
      summary: 'Arrival & Pink City Old Bazaar walk',
      activities: [
        {
          title: 'Hawa Mahal & Johari Bazaar',
          description: 'Explore iconic sandstone facade and royal heritage lanes.',
          category: 'heritage',
          startTime: '09:30',
        },
        {
          title: 'City Palace Courtyard Tour',
          description: 'Visit royal museums and historic courtyards.',
          category: 'architecture',
          startTime: '14:00',
        },
      ],
    },
  ],
};

function startTestHttpServer(
  service: PaymentStoreService,
  userResolver: (req: express.Request) => VerifiedRequestUser | null
): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = express();
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use(
    createPaymentRouter(service, {
      resolveUserOverride: async req => userResolver(req),
    })
  );

  return new Promise(resolve => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise(done => server.close(() => done())),
      });
    });
  });
}

test('Pricing mapping: Option 1 = FREE ₹0, Option 2 = ₹99 (9900 paise), Option 3 = ₹199 (19900 paise)', () => {
  const routes = buildDefaultRouteOptionsForTrip('Mumbai', 'Jaipur', 3);
  assert.equal(routes.length, 3);

  const p1 = resolvePlanForRouteOption(routes[0], 0);
  const p2 = resolvePlanForRouteOption(routes[1], 1);
  const p3 = resolvePlanForRouteOption(routes[2], 2);

  assert.equal(p1.id, 'free');
  assert.equal(p1.displayPrice, 'FREE – ₹0');
  assert.equal(p1.amountPaise, 0);
  assert.equal(p1.buttonText, 'Select Free Plan');
  assert.equal(p1.requiresPayment, false);

  assert.equal(p2.id, 'standard');
  assert.equal(p2.displayPrice, '₹99');
  assert.equal(p2.amountPaise, 9900);
  assert.equal(p2.buttonText, 'Unlock for ₹99');
  assert.equal(p2.requiresPayment, true);

  assert.equal(p3.id, 'premium');
  assert.equal(p3.displayPrice, '₹199');
  assert.equal(p3.amountPaise, 19900);
  assert.equal(p3.buttonText, 'Unlock Premium for ₹199');
  assert.equal(p3.requiresPayment, true);

  // Regression: when Gemini returns only 2 route options, ensureThreeRouteOptions must pad the 3rd ₹199 card
  const twoOnly = routes.slice(0, 2);
  const padded = ensureThreeRouteOptions(twoOnly, 'San Francisco', 'Kyoto', 5);
  assert.equal(padded.length, 3);
  assert.equal(resolvePlanForRouteOption(padded[2], 2).id, 'premium');
  assert.equal(resolvePlanForRouteOption(padded[2], 2).displayPrice, '₹199');
});

test('Test 1: Free Plan (₹0) unlocks immediately without payment gateway and keeps paid packages locked', async () => {
  const service = new PaymentStoreService({ gateway: createDeterministicTestGateway() });
  const result = service.selectFreePlan({
    userId: 'user-a',
    tripId: SAMPLE_TRIP_CONTEXT.tripId,
    tripTitle: SAMPLE_TRIP_CONTEXT.title,
    destination: SAMPLE_TRIP_CONTEXT.destination,
    routeId: 'route-opt-scenic-halt',
    routeTitle: 'Option 1: Scenic Waypoint Halt Route',
    tripContext: SAMPLE_TRIP_CONTEXT,
  });

  assert.equal(result.payment.priceInr, 0);
  assert.equal(result.payment.status, 'successful');
  assert.equal(result.entitlement.unlockedPlan, 'free');
  assert.equal(result.content.unlockedPlan, 'free');
  assert.ok(result.content.freeOverview.mainAttractions.length > 0);
  assert.equal(result.content.standardPackage, undefined);
  assert.equal(result.content.premiumPackage, undefined);

  assert.throws(
    () => service.getProtectedTripContent('user-a', SAMPLE_TRIP_CONTEXT.tripId, 'standard'),
    /PAYMENT_REQUIRED/
  );
  assert.throws(
    () => service.getProtectedTripContent('user-a', SAMPLE_TRIP_CONTEXT.tripId, 'premium'),
    /PAYMENT_REQUIRED/
  );
});

test('Test 2 & Test 3: Standard Plan (₹99) order creation, Razorpay signature verification, and unlocking', async () => {
  const service = new PaymentStoreService({ gateway: createDeterministicTestGateway() });
  const orderRes = await service.createPaidOrder({
    userId: 'user-std',
    userEmail: 'std@example.com',
    tripId: SAMPLE_TRIP_CONTEXT.tripId,
    tripTitle: SAMPLE_TRIP_CONTEXT.title,
    destination: SAMPLE_TRIP_CONTEXT.destination,
    routeId: 'route-opt-direct-express',
    routeTitle: 'Option 2: Direct Express Corridor',
    planId: 'standard',
    tripContext: SAMPLE_TRIP_CONTEXT,
  });

  assert.equal(orderRes.order?.amountPaise, 9900);
  assert.equal(orderRes.order?.priceInr, 99);
  assert.equal(orderRes.order?.currency, 'INR');

  // Before verification, standard content MUST remain locked
  assert.throws(
    () => service.getProtectedTripContent('user-std', SAMPLE_TRIP_CONTEXT.tripId, 'standard'),
    /PAYMENT_REQUIRED/
  );

  // Verify with genuine HMAC-SHA256 signature
  const paymentId = 'pay_test_std_001';
  const signature = makeCheckoutSignature(orderRes.order!.orderId, paymentId);
  const verified = await service.verifyCheckoutPayment({
    userId: 'user-std',
    tripId: SAMPLE_TRIP_CONTEXT.tripId,
    razorpayOrderId: orderRes.order!.orderId,
    razorpayPaymentId: paymentId,
    razorpaySignature: signature,
  });

  assert.equal(verified.payment.status, 'successful');
  assert.equal(verified.entitlement.unlockedPlan, 'standard');
  assert.ok(verified.content.standardPackage);
  assert.ok(verified.content.standardPackage.hotelRecommendations.length > 0);
  assert.ok(verified.content.standardPackage.restaurantRecommendations.length > 0);
  assert.ok(verified.content.standardPackage.expenseEstimates.totalEstimatedBudgetInr > 0);
  assert.equal(verified.content.premiumPackage, undefined);

  // Premium still locked after ₹99 payment
  assert.throws(
    () => service.getProtectedTripContent('user-std', SAMPLE_TRIP_CONTEXT.tripId, 'premium'),
    /PAYMENT_REQUIRED/
  );

  // Duplicate verification of same paymentId is idempotent
  const dup = await service.verifyCheckoutPayment({
    userId: 'user-std',
    tripId: SAMPLE_TRIP_CONTEXT.tripId,
    razorpayOrderId: orderRes.order!.orderId,
    razorpayPaymentId: paymentId,
    razorpaySignature: signature,
  });
  assert.equal(dup.duplicate, true);
});

test('Test 4 & Test 5: Premium Plan (₹199) unlocks BOTH Standard and Premium heritage/sacred features', async () => {
  const service = new PaymentStoreService({ gateway: createDeterministicTestGateway() });
  const orderRes = await service.createPaidOrder({
    userId: 'user-prem',
    tripId: SAMPLE_TRIP_CONTEXT.tripId,
    tripTitle: SAMPLE_TRIP_CONTEXT.title,
    destination: SAMPLE_TRIP_CONTEXT.destination,
    routeId: 'route-opt-heritage-detour',
    routeTitle: 'Option 3: Historic & Sacred Heritage Detour',
    planId: 'premium',
    tripContext: SAMPLE_TRIP_CONTEXT,
  });

  assert.equal(orderRes.order?.amountPaise, 19900);
  assert.equal(orderRes.order?.priceInr, 199);

  const paymentId = 'pay_test_prem_001';
  const signature = makeCheckoutSignature(orderRes.order!.orderId, paymentId);
  const verified = await service.verifyCheckoutPayment({
    userId: 'user-prem',
    tripId: SAMPLE_TRIP_CONTEXT.tripId,
    razorpayOrderId: orderRes.order!.orderId,
    razorpayPaymentId: paymentId,
    razorpaySignature: signature,
  });

  assert.equal(verified.entitlement.unlockedPlan, 'premium');
  assert.ok(verified.content.standardPackage, 'Premium must include all Standard content');
  assert.ok(verified.content.premiumPackage, 'Premium must include Premium heritage dossier');
  assert.ok(verified.content.premiumPackage.historicalMonuments.length > 0);
  assert.ok(verified.content.premiumPackage.sacredTemplesAndPilgrimage.length > 0);
  assert.ok(verified.content.premiumPackage.premiumHotelRecommendations.length > 0);
  assert.ok(verified.content.premiumPackage.culturalExperiences.length > 0);

  // Attempting to buy Standard or Premium again prevents duplicate charge
  const secondOrder = await service.createPaidOrder({
    userId: 'user-prem',
    tripId: SAMPLE_TRIP_CONTEXT.tripId,
    tripTitle: SAMPLE_TRIP_CONTEXT.title,
    destination: SAMPLE_TRIP_CONTEXT.destination,
    routeId: 'route-opt-heritage-detour',
    routeTitle: 'Option 3: Historic & Sacred Heritage Detour',
    planId: 'premium',
  });
  assert.equal(secondOrder.alreadyUnlocked, true);
  assert.equal(secondOrder.order, undefined);
});

test('Test 6 & Test 7: Payment cancellation and forged signature fail securely and NEVER unlock paid content', async () => {
  const service = new PaymentStoreService({ gateway: createDeterministicTestGateway() });
  const orderRes = await service.createPaidOrder({
    userId: 'user-fail',
    tripId: SAMPLE_TRIP_CONTEXT.tripId,
    tripTitle: SAMPLE_TRIP_CONTEXT.title,
    destination: SAMPLE_TRIP_CONTEXT.destination,
    routeId: 'route-opt-direct-express',
    routeTitle: 'Option 2: Direct Express Corridor',
    planId: 'standard',
  });

  // Forged signature attempt
  await assert.rejects(
    () =>
      service.verifyCheckoutPayment({
        userId: 'user-fail',
        tripId: SAMPLE_TRIP_CONTEXT.tripId,
        razorpayOrderId: orderRes.order!.orderId,
        razorpayPaymentId: 'pay_forged_999',
        razorpaySignature: '0'.repeat(64),
      }),
    /INVALID_SIGNATURE/
  );

  // Record explicit failure/cancellation
  const failedRec = service.recordPaymentFailure({
    userId: 'user-fail',
    razorpayOrderId: orderRes.order!.orderId,
    reason: 'User dismissed checkout popup',
  });
  assert.equal(failedRec?.status, 'failed');
  assert.equal(failedRec?.accessStatus, 'locked');

  // Paid content MUST remain locked
  assert.throws(
    () => service.getProtectedTripContent('user-fail', SAMPLE_TRIP_CONTEXT.tripId, 'standard'),
    /PAYMENT_REQUIRED/
  );
});

test('Test 8, 9, 10, 11, 12 (Full HTTP Security, Cross-User Isolation, Tampering, Webhooks, Restart Persistence & Admin Auth)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tripup-pay-test-'));
  const dbPath = path.join(tmpDir, 'payments-db.json');

  const service = new PaymentStoreService({
    dbFilePath: dbPath,
    gateway: createDeterministicTestGateway(),
  });

  const users: Record<string, VerifiedRequestUser> = {
    buyer: {
      uid: 'uid-buyer-1',
      email: 'buyer@example.com',
      emailVerified: true,
      name: 'Buyer One',
      authMethod: 'firebase',
    },
    attacker: {
      uid: 'uid-attacker-2',
      email: 'attacker@example.com',
      emailVerified: true,
      name: 'Other User',
      authMethod: 'firebase',
    },
    admin: {
      uid: 'uid-admin-owner',
      email: ADMIN_EMAIL,
      emailVerified: true,
      name: 'TIRTHESH KOTHARI',
      authMethod: 'firebase',
    },
  };

  const { baseUrl, close } = await startTestHttpServer(service, req => {
    const testUser = String(req.headers['x-test-user'] || '');
    return users[testUser] || null;
  });

  try {
    // Test 8 (Tampering): Attacker sends tampered client amount (₹1 / 100 paise) for Premium plan
    const tamperedOrderRes = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'TripUpAI',
        'x-test-user': 'buyer',
      },
      body: JSON.stringify({
        tripId: SAMPLE_TRIP_CONTEXT.tripId,
        tripTitle: SAMPLE_TRIP_CONTEXT.title,
        destination: SAMPLE_TRIP_CONTEXT.destination,
        routeId: 'route-opt-heritage-detour',
        routeTitle: 'Option 3: Historic & Sacred Heritage Detour',
        planId: 'premium',
        amount: 1,
        amountPaise: 100,
        priceInr: 1,
        tripContext: SAMPLE_TRIP_CONTEXT,
      }),
    });
    assert.equal(tamperedOrderRes.status, 201);
    const tamperedJson = (await tamperedOrderRes.json()) as any;
    // Server MUST ignore client amount and enforce exact 19900 paise (₹199)
    assert.equal(tamperedJson.order.amountPaise, 19900);
    assert.equal(tamperedJson.order.priceInr, 199);

    // Test 9 (Direct Endpoint Access without payment): returns 403
    const unpaidGet = await fetch(
      `${baseUrl}/api/payments/trip-content/${SAMPLE_TRIP_CONTEXT.tripId}?plan=premium`,
      { headers: { 'x-test-user': 'buyer' } }
    );
    assert.equal(unpaidGet.status, 403);

    // Webhook verification with INVALID signature is rejected (400)
    const webhookPayloadObj = {
      event: 'payment.captured',
      created_at: 1735000000,
      payload: {
        payment: {
          entity: {
            id: 'pay_webhook_199',
            order_id: tamperedJson.order.orderId,
            amount: 19900,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    };
    const webhookRaw = JSON.stringify(webhookPayloadObj);

    const badWebhook = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': 'invalid_signature',
      },
      body: webhookRaw,
    });
    assert.equal(badWebhook.status, 400);

    // Valid Webhook settles order & unlocks Premium
    const validWebhookSig = makeWebhookSignature(webhookRaw);
    const okWebhook = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validWebhookSig,
        'x-razorpay-event-id': 'evt_unique_001',
      },
      body: webhookRaw,
    });
    assert.equal(okWebhook.status, 200);
    const okWebhookJson = (await okWebhook.json()) as any;
    assert.equal(okWebhookJson.status, 'successful');

    // Duplicate Webhook event is idempotently deduplicated
    const dupWebhook = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validWebhookSig,
        'x-razorpay-event-id': 'evt_unique_001',
      },
      body: webhookRaw,
    });
    assert.equal(dupWebhook.status, 200);
    const dupWebhookJson = (await dupWebhook.json()) as any;
    assert.equal(dupWebhookJson.duplicate, true);

    // Buyer can now access Premium content over HTTP
    const buyerPaidGet = await fetch(
      `${baseUrl}/api/payments/trip-content/${SAMPLE_TRIP_CONTEXT.tripId}?plan=premium`,
      { headers: { 'x-test-user': 'buyer' } }
    );
    assert.equal(buyerPaidGet.status, 200);
    const buyerPaidJson = (await buyerPaidGet.json()) as any;
    assert.equal(buyerPaidJson.unlockedPlan, 'premium');
    assert.ok(buyerPaidJson.standardPackage);
    assert.ok(buyerPaidJson.premiumPackage);

    // Test 10 (Cross-User Access): Another user trying to access buyer's purchased trip gets 403
    const attackerGet = await fetch(
      `${baseUrl}/api/payments/trip-content/${SAMPLE_TRIP_CONTEXT.tripId}?plan=premium`,
      { headers: { 'x-test-user': 'attacker' } }
    );
    assert.equal(attackerGet.status, 403);
    const attackerJson = (await attackerGet.json()) as any;
    assert.equal(attackerJson.code, 'FORBIDDEN_OTHER_USER_TRIP');

    // Test 12 (Payment History): Buyer sees their ₹199 payment; attacker sees empty history
    const buyerHistory = await fetch(`${baseUrl}/api/payments/history`, {
      headers: { 'x-test-user': 'buyer' },
    }).then(r => r.json() as Promise<any>);
    assert.equal(buyerHistory.payments.length, 1);
    assert.equal(buyerHistory.payments[0].priceInr, 199);

    const attackerHistory = await fetch(`${baseUrl}/api/payments/history`, {
      headers: { 'x-test-user': 'attacker' },
    }).then(r => r.json() as Promise<any>);
    assert.equal(attackerHistory.payments.length, 0);

    // Admin endpoint: Non-admin gets 403; verified admin gets metrics & ledger
    const nonAdminRes = await fetch(`${baseUrl}/api/admin/payments`, {
      headers: { 'x-test-user': 'buyer' },
    });
    assert.equal(nonAdminRes.status, 403);

    const adminRes = await fetch(`${baseUrl}/api/admin/payments`, {
      headers: { 'x-test-user': 'admin' },
    });
    assert.equal(adminRes.status, 200);
    const adminJson = (await adminRes.json()) as any;
    assert.equal(adminJson.metrics.totalRevenueInr, 199);
    assert.equal(adminJson.metrics.premiumPurchases, 1);
  } finally {
    await close();
  }

  // Test 11 (Refresh / Restart Persistence): New PaymentStoreService instance loads persisted DB
  const restartedService = new PaymentStoreService({
    dbFilePath: dbPath,
    gateway: createDeterministicTestGateway(),
  });
  const persistedEnt = restartedService.getEntitlement('uid-buyer-1', SAMPLE_TRIP_CONTEXT.tripId);
  assert.equal(persistedEnt?.unlockedPlan, 'premium');
  assert.equal(persistedEnt?.accessStatus, 'unlocked');
  const persistedContent = restartedService.getProtectedTripContent(
    'uid-buyer-1',
    SAMPLE_TRIP_CONTEXT.tripId,
    'premium'
  );
  assert.ok(persistedContent.premiumPackage);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Cryptographic HMAC verification helpers reject invalid inputs safely', () => {
  const sig = makeCheckoutSignature('order_1', 'pay_1', 'secret_abc');
  assert.equal(verifyRazorpayCheckoutSignature('order_1', 'pay_1', sig, 'secret_abc'), true);
  assert.equal(verifyRazorpayCheckoutSignature('order_1', 'pay_2', sig, 'secret_abc'), false);
  assert.equal(verifyRazorpayCheckoutSignature('order_1', 'pay_1', 'short', 'secret_abc'), false);

  const wbBody = '{"event":"payment.captured"}';
  const wbSig = makeWebhookSignature(wbBody, 'whsec_123');
  assert.equal(verifyRazorpayWebhookSignature(wbBody, wbSig, 'whsec_123'), true);
  assert.equal(verifyRazorpayWebhookSignature(wbBody + ' ', wbSig, 'whsec_123'), false);
});
