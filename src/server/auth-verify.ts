import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request, Response } from 'express';

export const ADMIN_EMAIL = 'kotharitirthesh30@gmail.com';
const SESSION_COOKIE_NAME = 'tripup_session';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export interface VerifiedRequestUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  authMethod: 'firebase' | 'session';
}

export class AuthVerificationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 401) {
    super(message);
    this.name = 'AuthVerificationError';
    this.statusCode = statusCode;
  }
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let cachedCerts: CertCache | null = null;
let cachedSessionSecret: string | null = null;
let cachedProjectId: string | null = null;

export function getFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
      if (parsed.projectId && typeof parsed.projectId === 'string') {
        cachedProjectId = parsed.projectId;
        return cachedProjectId;
      }
    }
  } catch {
    // Fallback below
  }
  cachedProjectId = process.env.FIREBASE_PROJECT_ID || 'tonal-circlet-f5v9p';
  return cachedProjectId;
}

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 32) {
    return process.env.SESSION_SECRET.trim();
  }
  if (cachedSessionSecret) return cachedSessionSecret;

  const secretDir = path.resolve(process.cwd(), '.data');
  const secretFile = path.join(secretDir, '.session-secret');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf-8').trim();
      if (existing.length >= 32) {
        cachedSessionSecret = existing;
        return cachedSessionSecret;
      }
    }
    fs.mkdirSync(secretDir, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    cachedSessionSecret = generated;
    return cachedSessionSecret;
  } catch {
    cachedSessionSecret = crypto.randomBytes(32).toString('hex');
    return cachedSessionSecret;
  }
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new AuthVerificationError('Unable to fetch authentication certificates.', 503);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSeconds = maxAgeMatch ? Math.max(60, Number.parseInt(maxAgeMatch[1], 10)) : 3600;
  cachedCerts = {
    certs,
    expiresAt: now + maxAgeSeconds * 1000,
  };
  return certs;
}

export async function verifyFirebaseIdToken(
  token: string,
  expectedProjectId = getFirebaseProjectId()
): Promise<VerifiedRequestUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new AuthVerificationError('Invalid authentication token format.');
  }

  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  try {
    header = JSON.parse(base64UrlDecode(parts[0]).toString('utf-8'));
    payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf-8'));
  } catch {
    throw new AuthVerificationError('Malformed authentication token.');
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new AuthVerificationError('Unsupported authentication token algorithm.');
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) {
    throw new AuthVerificationError('Authentication token has expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSeconds + 300) {
    throw new AuthVerificationError('Authentication token issue time is invalid.');
  }
  if (payload.aud !== expectedProjectId) {
    throw new AuthVerificationError('Authentication token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new AuthVerificationError('Authentication token issuer mismatch.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new AuthVerificationError('Authentication token subject is missing.');
  }

  let certs = await fetchGooglePublicCerts(false);
  let cert = certs[header.kid];
  if (!cert) {
    certs = await fetchGooglePublicCerts(true);
    cert = certs[header.kid];
  }
  if (!cert) {
    throw new AuthVerificationError('Authentication signing key not recognized.');
  }

  const signedContent = `${parts[0]}.${parts[1]}`;
  const signature = base64UrlDecode(parts[2]);
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(signedContent);
  verifier.end();

  const isValid = verifier.verify(cert, signature);
  if (!isValid) {
    throw new AuthVerificationError('Authentication token signature verification failed.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : null,
    authMethod: 'firebase',
  };
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function signGuestSessionId(guestId: string, secret = getSessionSecret()): string {
  const sig = crypto.createHmac('sha256', secret).update(guestId).digest('hex');
  return `${guestId}.${sig}`;
}

export function verifyGuestSessionCookie(
  rawValue: string | undefined,
  secret = getSessionSecret()
): string | null {
  if (!rawValue) return null;
  const dotIdx = rawValue.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const guestId = rawValue.slice(0, dotIdx);
  const providedSig = rawValue.slice(dotIdx + 1);
  if (!/^guest_[a-f0-9]{24,48}$/.test(guestId) || !/^[a-f0-9]{64}$/.test(providedSig)) {
    return null;
  }
  const expectedSig = crypto.createHmac('sha256', secret).update(guestId).digest('hex');
  const providedBuf = Buffer.from(providedSig, 'hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;
  return guestId;
}

function isSecureRequest(req: Request): boolean {
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string' && forwardedProto.toLowerCase().includes('https')) {
    return true;
  }
  return Boolean(req.secure);
}

function attachGuestSessionCookie(req: Request, res: Response, guestId: string): void {
  const signed = signGuestSessionId(guestId);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(signed)}`,
    'HttpOnly',
    'Path=/',
    'Max-Age=2592000',
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function hasValidMutationGuard(req: Request): boolean {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return true;
  }
  const requestedWith = req.headers['x-requested-with'];
  if (typeof requestedWith === 'string' && requestedWith.trim() === 'TripUpAI') {
    return true;
  }
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (typeof origin === 'string' && typeof host === 'string') {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function resolveRequestUser(
  req: Request,
  res: Response,
  options: { createGuestIfMissing?: boolean } = {}
): Promise<VerifiedRequestUser | null> {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
    if (!authHeader.startsWith('Bearer ')) {
      throw new AuthVerificationError('Invalid authorization header format.');
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AuthVerificationError('Missing bearer token.');
    }
    return await verifyFirebaseIdToken(token);
  }

  const cookies = parseCookies(req.headers.cookie);
  const existingGuestId = verifyGuestSessionCookie(cookies[SESSION_COOKIE_NAME]);
  if (existingGuestId) {
    return {
      uid: existingGuestId,
      email: null,
      emailVerified: false,
      name: null,
      authMethod: 'session',
    };
  }

  if (options.createGuestIfMissing) {
    const newGuestId = `guest_${crypto.randomBytes(16).toString('hex')}`;
    attachGuestSessionCookie(req, res, newGuestId);
    return {
      uid: newGuestId,
      email: null,
      emailVerified: false,
      name: null,
      authMethod: 'session',
    };
  }

  return null;
}

export function isVerifiedAdmin(user: VerifiedRequestUser | null): boolean {
  return (
    user !== null &&
    user.authMethod === 'firebase' &&
    user.emailVerified === true &&
    typeof user.email === 'string' &&
    user.email.toLowerCase() === ADMIN_EMAIL
  );
}
