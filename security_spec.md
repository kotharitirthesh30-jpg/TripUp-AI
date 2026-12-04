# TripUp AI Security & Payment Invariants

## 1. Existing Collections Preserved
- `/users/{userId}`: Private traveler profile; owner-only `get`/`create`/`update`/`delete`; `list` denied.
- `/trips/{tripId}`: Owner-only `get`/`list`/`create`/`update`/`delete` with verified email on writes.
- `/sharedItineraries/{shareId}`: Unguessable temporary links (`>=12` chars) readable when `revoked == false && expiresAt > request.time`, manageable only by verified owner.

## 2. Payment Collections & Server Authority
- `/payments/{paymentId}`:
  - Read (`get`/`list`): Owner (`existing().userId == request.auth.uid`) or verified admin (`kotharitirthesh30@gmail.com` with `email_verified == true`).
  - Client SDK `create`: Strictly restricted to Free Plan (`planId == 'free' && priceInr == 0 && amountPaise == 0 && currency == 'INR'`) for verified users with matching `userId == request.auth.uid`. Paid plans (`standard` ₹99, `premium` ₹199) CANNOT be written or forged via client Firestore SDK.
  - Client SDK `update`/`delete`: Denied (`false`) to preserve immutable payment audit records.
- `/tripEntitlements/{entitlementId}`:
  - Read (`get`/`list`): Owner or verified admin only.
  - Client SDK `create`/`update`/`delete`: Denied (`false`). All paid unlocks are verified exclusively on the Express backend using Razorpay HMAC-SHA256 signatures and webhooks.

## 3. Dirty Dozen Attack Scenarios Verified
1. Forging a ₹99 or ₹199 `successful` payment document via Firestore client SDK -> Rejected (`planId == 'free' && priceInr == 0` fails).
2. Spoofing another user's `userId` in `/payments` -> Rejected (`data.userId == request.auth.uid` fails).
3. Reading another user's payment history or entitlements -> Rejected (`existing().userId == request.auth.uid || isAdmin()` fails).
4. Unverified admin email trying to read all payments -> Rejected (`email_verified == true` required).
5. Modifying/deleting an existing payment record from client -> Rejected (`allow update, delete: if false`).
6. Extra injected fields on `/payments` -> Rejected (`hasOnly(...)`).
