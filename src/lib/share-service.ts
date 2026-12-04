import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  computeExtendedShareExpiration,
  createTemporaryShareRecord,
  isShareLinkActive,
} from './trip-logic';
import { SharedItineraryRecord, Trip } from '../types/travel';

const LOCAL_SHARES_KEY = 'tripup_ai_shared_links';
const SHARED_COLLECTION = 'sharedItineraries';

export type ShareLookupResult =
  | { status: 'active'; share: SharedItineraryRecord; source: 'firestore' | 'server' | 'local' }
  | { status: 'expired'; expiresAt?: string }
  | { status: 'revoked' }
  | { status: 'not_found' };

function readLocalShares(): Record<string, SharedItineraryRecord> {
  try {
    const raw = localStorage.getItem(LOCAL_SHARES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SharedItineraryRecord>) : {};
  } catch {
    return {};
  }
}

function writeLocalShare(record: SharedItineraryRecord): void {
  try {
    const all = readLocalShares();
    all[record.id] = record;
    localStorage.setItem(LOCAL_SHARES_KEY, JSON.stringify(all));
  } catch (err) {
    console.warn('Local share storage error:', err);
  }
}

function fromFirestoreDoc(data: Record<string, unknown>): SharedItineraryRecord {
  const createdTs = data.createdAt as Timestamp | string | undefined;
  const expiresTs = data.expiresAt as Timestamp | string | undefined;
  const updatedTs = data.updatedAt as Timestamp | string | undefined;

  const createdAt =
    createdTs && typeof (createdTs as Timestamp).toDate === 'function'
      ? (createdTs as Timestamp).toDate().toISOString()
      : String(createdTs || new Date().toISOString());

  const expiresAtDate =
    expiresTs && typeof (expiresTs as Timestamp).toDate === 'function'
      ? (expiresTs as Timestamp).toDate()
      : new Date(String(expiresTs || Date.now()));

  const updatedAt =
    updatedTs && typeof (updatedTs as Timestamp).toDate === 'function'
      ? (updatedTs as Timestamp).toDate().toISOString()
      : String(updatedTs || createdAt);

  return {
    id: String(data.id),
    tripId: String(data.tripId),
    ownerId: String(data.ownerId),
    ownerDisplayName: String(data.ownerDisplayName || 'TripUp Traveler'),
    label: String(data.label || ''),
    includeBudget: Boolean(data.includeBudget),
    revoked: Boolean(data.revoked),
    expiresInHours: Number(data.expiresInHours || 24),
    createdAt,
    expiresAt: expiresAtDate.toISOString(),
    expiresAtMs: expiresAtDate.getTime(),
    updatedAt,
    tripSnapshot: data.tripSnapshot as SharedItineraryRecord['tripSnapshot'],
  };
}

/**
 * Generates and persists a temporary shareable link for the given trip.
 * Persists to Express API + localStorage, and syncs to Firestore when user is signed in.
 */
export async function createTemporaryShareLink(
  trip: Trip,
  options: {
    ownerDisplayName: string;
    expiresInHours: number;
    includeBudget: boolean;
    label?: string;
  }
): Promise<{ share: SharedItineraryRecord; syncedToCloud: boolean }> {
  const currentUser = auth.currentUser;
  const ownerId = currentUser?.uid || trip.userId || 'local_owner';

  const record = createTemporaryShareRecord(trip, {
    ownerId,
    ownerDisplayName: currentUser?.displayName || options.ownerDisplayName || 'TIRTHESH KOTHARI',
    expiresInHours: options.expiresInHours,
    includeBudget: options.includeBudget,
    label: options.label,
  });

  // 1. Save immediately in local cache
  writeLocalShare(record);

  // 2. Persist to Express server API for cross-tab/cross-session demo access
  try {
    const res = await fetch('/api/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      console.warn('Server share persistence notice:', errBody?.error || res.statusText);
    }
  } catch (err) {
    console.warn('Server share endpoint unavailable, using local/cloud:', err);
  }

  // 3. Persist to Firestore when user is signed in with verified Google account
  let syncedToCloud = false;
  if (currentUser && currentUser.emailVerified) {
    const docPath = `${SHARED_COLLECTION}/${record.id}`;
    try {
      await setDoc(doc(db, SHARED_COLLECTION, record.id), {
        id: record.id,
        tripId: record.tripId,
        ownerId: currentUser.uid,
        ownerDisplayName: record.ownerDisplayName,
        label: record.label,
        includeBudget: record.includeBudget,
        revoked: false,
        expiresInHours: record.expiresInHours,
        createdAt: serverTimestamp(),
        expiresAt: Timestamp.fromMillis(record.expiresAtMs),
        updatedAt: serverTimestamp(),
        tripSnapshot: record.tripSnapshot,
      });
      syncedToCloud = true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }

  return { share: record, syncedToCloud };
}

/**
 * Fetches an active temporary share link by ID, checking Server API, Firestore, and localStorage.
 */
export async function fetchSharedItinerary(shareId: string): Promise<ShareLookupResult> {
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(shareId)) {
    return { status: 'not_found' };
  }

  // 1. Check Express server API first
  try {
    const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`);
    if (res.ok) {
      const data = await res.json();
      if (data?.status === 'revoked' || data?.revoked) {
        return { status: 'revoked' };
      }
      if (data?.status === 'expired' || data?.expired) {
        return { status: 'expired', expiresAt: data?.expiresAt };
      }
      if (data?.share) {
        const share = data.share as SharedItineraryRecord;
        if (share.revoked) return { status: 'revoked' };
        if (!isShareLinkActive(share)) return { status: 'expired', expiresAt: share.expiresAt };
        writeLocalShare(share);
        return { status: 'active', share, source: 'server' };
      }
    } else if (res.status === 410) {
      const errData = await res.json().catch(() => ({}));
      if (errData?.revoked || errData?.error === 'revoked') {
        return { status: 'revoked' };
      }
      return { status: 'expired', expiresAt: errData?.expiresAt };
    }
  } catch (err) {
    console.warn('Server share fetch fallback triggered:', err);
  }

  // 2. Check Firestore (works cross-device for cloud-shared links)
  const docPath = `${SHARED_COLLECTION}/${shareId}`;
  try {
    const snap = await getDoc(doc(db, SHARED_COLLECTION, shareId));
    if (snap.exists()) {
      const share = fromFirestoreDoc(snap.data() as Record<string, unknown>);
      if (share.revoked) return { status: 'revoked' };
      if (!isShareLinkActive(share)) return { status: 'expired', expiresAt: share.expiresAt };
      return { status: 'active', share, source: 'firestore' };
    }
  } catch (error) {
    // Firestore rules return permission-denied if a temporary link is expired or revoked
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
      try {
        handleFirestoreError(error, OperationType.GET, docPath);
      } catch {
        // Expected when non-owner tries to read an expired or revoked Firestore share link
        return { status: 'expired' };
      }
    }
  }

  // 3. Fallback to localStorage (offline / single-browser resilience)
  const localMap = readLocalShares();
  const localRecord = localMap[shareId];
  if (localRecord) {
    if (localRecord.revoked) return { status: 'revoked' };
    if (!isShareLinkActive(localRecord)) return { status: 'expired', expiresAt: localRecord.expiresAt };
    return { status: 'active', share: localRecord, source: 'local' };
  }

  return { status: 'not_found' };
}

/**
 * Lists all temporary share links created for a specific trip (merged from local, server, and Firestore).
 */
export async function listShareLinksForTrip(tripId: string): Promise<SharedItineraryRecord[]> {
  const merged = new Map<string, SharedItineraryRecord>();

  // 1. Local cache
  const local = readLocalShares();
  for (const item of Object.values(local)) {
    if (item.tripId === tripId) {
      merged.set(item.id, item);
    }
  }

  // 2. Express server API
  try {
    const res = await fetch(`/api/shares/by-trip/${encodeURIComponent(tripId)}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.shares)) {
        for (const item of data.shares as SharedItineraryRecord[]) {
          merged.set(item.id, item);
          writeLocalShare(item);
        }
      }
    }
  } catch (err) {
    console.warn('Could not fetch server shares:', err);
  }

  // 3. Firestore (only when authenticated)
  const currentUser = auth.currentUser;
  if (currentUser) {
    const colPath = SHARED_COLLECTION;
    try {
      const q = query(
        collection(db, SHARED_COLLECTION),
        where('ownerId', '==', currentUser.uid),
        where('tripId', '==', tripId)
      );
      const snap = await getDocs(q);
      snap.forEach(docSnap => {
        const record = fromFirestoreDoc(docSnap.data() as Record<string, unknown>);
        merged.set(record.id, record);
        writeLocalShare(record);
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  }

  return Array.from(merged.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * Immediately revokes an active temporary share link across localStorage, Server API, and Firestore.
 */
export async function revokeTemporaryShareLink(shareId: string): Promise<void> {
  const nowIso = new Date().toISOString();

  // 1. Update local cache
  const local = readLocalShares();
  if (local[shareId]) {
    local[shareId] = { ...local[shareId], revoked: true, updatedAt: nowIso };
    writeLocalShare(local[shareId]);
  }

  // 2. Update server API
  try {
    await fetch(`/api/shares/${encodeURIComponent(shareId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revoked: true }),
    });
  } catch (err) {
    console.warn('Server share revoke notice:', err);
  }

  // 3. Update Firestore if authenticated and verified
  const currentUser = auth.currentUser;
  if (currentUser && currentUser.emailVerified) {
    const docPath = `${SHARED_COLLECTION}/${shareId}`;
    try {
      const docRef = doc(db, SHARED_COLLECTION, shareId);
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists() && existingSnap.data()?.ownerId === currentUser.uid) {
        await updateDoc(docRef, {
          revoked: true,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }
}

/**
 * Adds hours to an existing non-revoked temporary share link's expiration (capped at 720h from now).
 */
export async function extendTemporaryShareLink(
  shareId: string,
  addHours: number
): Promise<SharedItineraryRecord | null> {
  const safeAddHours = Math.min(720, Math.max(1, Math.round(addHours)));
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let updatedRecord: SharedItineraryRecord | null = null;
  const local = readLocalShares();
  const existingLocal = local[shareId];
  let computed = computeExtendedShareExpiration(existingLocal?.expiresAtMs || nowMs, safeAddHours, nowMs);

  if (existingLocal) {
    updatedRecord = {
      ...existingLocal,
      expiresInHours: computed.expiresInHours,
      expiresAt: computed.expiresAt,
      expiresAtMs: computed.expiresAtMs,
      updatedAt: nowIso,
    };
    writeLocalShare(updatedRecord);
  }

  try {
    const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ extendByHours: safeAddHours }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.share) {
        updatedRecord = data.share as SharedItineraryRecord;
        computed = {
          expiresAtMs: updatedRecord.expiresAtMs,
          expiresAt: updatedRecord.expiresAt,
          expiresInHours: updatedRecord.expiresInHours,
        };
        writeLocalShare(updatedRecord);
      }
    }
  } catch (err) {
    console.warn('Server share extend notice:', err);
  }

  const currentUser = auth.currentUser;
  if (currentUser && currentUser.emailVerified) {
    const docPath = `${SHARED_COLLECTION}/${shareId}`;
    try {
      const docRef = doc(db, SHARED_COLLECTION, shareId);
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists() && existingSnap.data()?.ownerId === currentUser.uid) {
        const fsExisting = fromFirestoreDoc(existingSnap.data() as Record<string, unknown>);
        const fsComputed = updatedRecord
          ? computed
          : computeExtendedShareExpiration(fsExisting.expiresAtMs, safeAddHours, nowMs);
        await updateDoc(docRef, {
          expiresAt: Timestamp.fromMillis(fsComputed.expiresAtMs),
          expiresInHours: fsComputed.expiresInHours,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  return updatedRecord;
}
