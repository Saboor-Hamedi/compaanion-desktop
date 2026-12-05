interface RateBucket {
  attempts: number[];
  lockedUntil: number;
}

const buckets = new Map<string, RateBucket>();

export function checkAuthRateLimit(
  key: string,
  options: { maxAttempts?: number; windowMs?: number; lockMs?: number } = {}
): { allowed: boolean; retryAfterSec: number } {
  const maxAttempts = options.maxAttempts ?? 10;
  const windowMs = options.windowMs ?? 15 * 60 * 1000;
  const lockMs = options.lockMs ?? 10 * 60 * 1000;
  const now = Date.now();

  const bucket = buckets.get(key) ?? { attempts: [], lockedUntil: 0 };

  if (bucket.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((bucket.lockedUntil - now) / 1000),
    };
  }

  bucket.attempts = bucket.attempts.filter((ts) => now - ts < windowMs);
  bucket.attempts.push(now);

  if (bucket.attempts.length > maxAttempts) {
    bucket.lockedUntil = now + lockMs;
    buckets.set(key, bucket);
    return {
      allowed: false,
      retryAfterSec: Math.ceil(lockMs / 1000),
    };
  }

  buckets.set(key, bucket);
  return { allowed: true, retryAfterSec: 0 };
}

export function clearAuthRateLimit(key: string): void {
  buckets.delete(key);
}
