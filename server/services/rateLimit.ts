import type { NextFunction, Request, Response } from 'express';

interface RateBucket {
  count: number;
  resetAt: number;
}

const authBuckets = new Map<string, RateBucket>();

export function checkAuthRateLimit(
  key: string,
  options: { maxAttempts?: number; windowMs?: number } = {}
): { allowed: boolean; retryAfterSec: number } {
  const maxAttempts = options.maxAttempts ?? 8;
  const windowMs = options.windowMs ?? 15 * 60 * 1000;
  const now = Date.now();

  if (authBuckets.size > 500) {
    for (const [k, v] of authBuckets.entries()) {
      if (v.resetAt <= now) authBuckets.delete(k);
    }
  }

  const existing = authBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    authBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function clearAuthRateLimit(key: string): void {
  authBuckets.delete(key);
}

export interface RateLimitOptions {
  keyPrefix: string;
  windowMs: number;
  max: number;
  /** Prefer authenticated user id when available, else client IP. */
  keyByUser?: boolean;
  message?: string;
}

/**
 * Lightweight in-memory sliding-window rate limiter for Express routes.
 * Protects TTS, AI, and PayPal endpoints from bursts and abuse.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, RateBucket>();

  const prune = (now: number) => {
    if (buckets.size < 500) return;
    for (const [k, v] of buckets.entries()) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    prune(now);

    const subject =
      options.keyByUser && req.authUser?.id
        ? `u:${req.authUser.id}`
        : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const key = `${options.keyPrefix}:${subject}`;

    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.max) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error:
          options.message ||
          `Too many requests. Please wait ${retrySec} seconds and try again.`,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
