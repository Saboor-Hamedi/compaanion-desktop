import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

type LogLevel = 'info' | 'warn' | 'error';

const REDACTED_KEYS = new Set([
  'password',
  'token',
  'authorization',
  'secret',
  'apikey',
  'service_role_key',
  'cookie',
]);

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else if (v instanceof Error) {
      out[k] = { name: v.name, message: v.message };
    } else {
      out[k] = v;
    }
  }
  return out;
}

function emit(level: LogLevel, event: string, meta?: Record<string, unknown>): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(sanitizeMeta(meta) || {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) => emit('info', event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => emit('warn', event, meta),
  error: (event: string, meta?: Record<string, unknown>) => emit('error', event, meta),
};

/**
 * Attaches a per-request correlation ID (`X-Request-Id`) and logs structured
 * completion metrics for API routes (skipping noisy static asset requests).
 */
export function requestLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incomingId = req.header('x-request-id');
  const requestId =
    incomingId && /^[a-zA-Z0-9_-]{8,64}$/.test(incomingId)
      ? incomingId
      : crypto.randomBytes(6).toString('hex');

  res.setHeader('X-Request-Id', requestId);

  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }

  const start = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - start;
    const status = res.statusCode;
    const level: LogLevel = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
    // Skip logging routine health probes when healthy
    if (req.path === '/api/health' && status < 400) return;
    emit(level, 'http.request', {
      requestId,
      method: req.method,
      path: req.path,
      status,
      durationMs,
    });
  });

  next();
}
