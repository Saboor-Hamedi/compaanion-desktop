import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { repository } from '../db/repository.ts';
import type { UserRole } from '../../src/types/index.ts';

export interface AuthUserContext {
  id: string;
  role: UserRole;
  email: string;
  tokenId: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUserContext;
    }
  }
}

interface SessionPayload {
  sub: string;
  role: UserRole;
  jti: string;
  iat: number;
  exp: number;
}

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

// Server-side revocation registries (immediate invalidation on logout, password change, or deletion)
const revokedTokenIds = new Map<string, number>(); // jti -> expSec
const userInvalidatedBefore = new Map<string, number>(); // userId -> epochSec

function getSigningSecret(): string {
  const configured = (process.env.SESSION_SECRET || '').trim();
  if (configured.length >= 16) return configured;
  // Derive a deterministic signing key from SUPABASE_SERVICE_ROLE_KEY when
  // SESSION_SECRET is omitted so user sessions survive server restarts.
  const supabaseKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    ''
  ).trim();
  if (supabaseKey.length >= 16) {
    return crypto
      .createHmac('sha256', 'companion-session-key-v1')
      .update(supabaseKey)
      .digest('hex');
  }
  return EPHEMERAL_FALLBACK_SECRET;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

function pruneRevokedTokens(nowSec: number): void {
  if (revokedTokenIds.size < 200) return;
  for (const [jti, exp] of revokedTokenIds.entries()) {
    if (exp < nowSec) revokedTokenIds.delete(jti);
  }
}

export function signSessionToken(userId: string, role: UserRole): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncode(
    JSON.stringify({
      sub: userId,
      role,
      jti: crypto.randomUUID(),
      iat: nowSec,
      exp: nowSec + TOKEN_TTL_SECONDS,
    } satisfies SessionPayload)
  );
  const data = `${headerB64}.${payloadB64}`;
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', getSigningSecret()).update(data).digest()
  );
  return `${data}.${sig}`;
}

export function verifySessionToken(token: string | null): SessionPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  const data = `${headerB64}.${payloadB64}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', getSigningSecret()).update(data).digest()
  );

  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(payloadB64)) as SessionPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed?.sub || !parsed?.jti || typeof parsed.exp !== 'number' || typeof parsed.iat !== 'number') {
      return null;
    }
    if (parsed.exp < nowSec) return null;
    if (revokedTokenIds.has(parsed.jti)) return null;

    const invalidatedAt = userInvalidatedBefore.get(parsed.sub);
    if (invalidatedAt && parsed.iat < invalidatedAt) return null;

    return parsed;
  } catch {
    return null;
  }
}

export function revokeSessionToken(token: string | null): void {
  const payload = verifySessionToken(token);
  if (!payload) return;
  const nowSec = Math.floor(Date.now() / 1000);
  pruneRevokedTokens(nowSec);
  revokedTokenIds.set(payload.jti, payload.exp);
}

export function revokeAllUserSessions(userId: string): void {
  userInvalidatedBefore.set(userId, Math.floor(Date.now() / 1000) + 1);
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization || '';
  if (!auth.toLowerCase().startsWith('bearer ')) return null;
  return auth.slice(7).trim() || null;
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    const payload = verifySessionToken(token);
    if (payload) {
      const profile = await repository.findProfileById(payload.sub);
      if (profile) {
        const liveRole: UserRole =
          profile.role === 'admin' || profile.role === 'manager' ? profile.role : 'reader';
        req.authUser = {
          id: profile.id,
          role: liveRole,
          email: profile.email,
          tokenId: payload.jti,
        };
      }
    }
  } catch {
    // Ignore optional auth lookup failures
  }
  next();
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Please sign in again to continue.' });
      return;
    }

    const profile = await repository.findProfileById(payload.sub);
    if (!profile) {
      res.status(401).json({ error: 'Please sign in again to continue.' });
      return;
    }

    const liveRole: UserRole =
      profile.role === 'admin' || profile.role === 'manager' ? profile.role : 'reader';
    req.authUser = {
      id: profile.id,
      role: liveRole,
      email: profile.email,
      tokenId: payload.jti,
    };
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(401).json({ error: 'Authentication verification failed.' });
  }
}

export function requireRole(allowed: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.authUser || !allowed.includes(req.authUser.role)) {
      res.status(403).json({ error: 'You do not have permission for this action.' });
      return;
    }
    next();
  };
}
