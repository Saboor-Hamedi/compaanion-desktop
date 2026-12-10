import './server/config/loadEnv.ts';
import express from 'express';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getAppBaseUrl,
  getPayPalConfig,
  isAiConfigured,
  isSupabaseConfigured,
} from './server/config/env.ts';
import { adminRouter } from './server/routes/admin.ts';
import { aiRouter } from './server/routes/ai.ts';
import { assetsRouter } from './server/routes/assets.ts';
import { authRouter } from './server/routes/auth.ts';
import { downloadsRouter } from './server/routes/downloads.ts';
import {
  handlePayPalCancelRedirect,
  handlePayPalSuccessRedirect,
  paymentsRouter,
} from './server/routes/payments.ts';
import { postsRouter } from './server/routes/posts.ts';
import { searchRouter } from './server/routes/search.ts';
import { ttsRouter } from './server/routes/tts.ts';
import { repository } from './server/db/repository.ts';
import { supportsAssetsTable } from './server/services/assets.ts';
import { requestLoggerMiddleware } from './server/services/logger.ts';
import type { SystemStatus } from './src/types/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function buildAllowedCorsOrigins(): Set<string> {
  const origins = new Set<string>([
    // Tauri 2.0 macOS & Linux production webview origin
    'tauri://localhost',
    // Tauri 2.0 Windows (WebView2) production webview origins
    'http://tauri.localhost',
    'https://tauri.localhost',
    // Local dev server origins
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:1420',
    'http://127.0.0.1:1420',
  ]);

  const appUrl = getAppBaseUrl();
  try {
    const parsed = new URL(appUrl);
    origins.add(parsed.origin);
  } catch {
    // Ignore malformed APP_URL
  }

  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  for (const origin of extra) {
    origins.add(origin);
  }
  return origins;
}

/**
 * Returns true when a live Companion server already answers on the port.
 * Retries with a generous timeout because a busy dev server (Vite dependency
 * optimization) can block its event loop for a couple of seconds and make a
 * single short probe fail. Only our own API shape counts as a match, so an
 * unrelated process holding the port still produces a real bind error.
 */
/** Fast TCP-only check: is anything listening on the port right now? */
function isPortListening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const done = (result: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(1200, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

async function probeExistingServer(port: number, attempts = 3): Promise<boolean> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/system/status`, {
        signal: controller.signal,
      });
      if (res.ok) {
        const body = (await res.json()) as { databaseMode?: string };
        if (typeof body?.databaseMode === 'string') return true;
      }
    } catch {
      // Server not ready yet (or port free) — retry briefly.
    } finally {
      clearTimeout(timer);
    }
    if (attempt < attempts) await new Promise((r) => setTimeout(r, 750));
  }
  return false;
}

async function startServer() {
  const app = express();
  // Fixed default port 3000 (see PORT in .env). Fall back to 3000 on a
  // missing/invalid/out-of-range PORT instead of crashing or picking random.
  const parsedPort = Number(process.env.PORT);
  const PORT =
    Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536 ? parsedPort : 3000;
  const allowedOrigins = buildAllowedCorsOrigins();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '6mb' }));
  app.use(requestLoggerMiddleware);

  // Cross-platform Tauri 2.0 (Windows, macOS, Linux) allowlisted CORS & baseline security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '86400');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Lightweight health probe for Docker / Render / Railway / uptime monitors
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      uptimeSec: Math.round(process.uptime()),
      databaseMode: isSupabaseConfigured() ? 'supabase' : 'local-preview',
      timestamp: new Date().toISOString(),
    });
  });

  // Read-only integration capability status (never exposes secrets or admin account presence)
  // Minimal public liveness probe (exposes zero internal infrastructure details)
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  // Minimal runtime status (strips internal provider names and handles from public responses)
  app.get('/api/system/status', async (_req, res) => {
    try {
      const pp = getPayPalConfig();
      const usingEdgeAi = isAiConfigured();
      const status: SystemStatus = {
        databaseMode: isSupabaseConfigured() ? 'supabase' : 'local-preview',
        paypalMode: pp.configured ? pp.mode : 'preview',
        paypalMeHandle: '',
        aiConfigured: usingEdgeAi,
        aiProvider: usingEdgeAi ? 'configured' : 'unconfigured',
        productModelReady: await repository.productModelReady(),
        assetsModelReady: await supportsAssetsTable(),
      };
      res.json(status);
    } catch {
      res.status(500).json({ error: 'Unable to check system status.' });
    }
  });

  // Domain API Routes
  app.use('/api/auth', authRouter);
  app.use('/api', postsRouter);
  app.use('/api', assetsRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/search', searchRouter);
  app.use('/api/tts', ttsRouter);
  app.use('/api/downloads', downloadsRouter);

  // PayPal QR / Browser return pages (auto-captures approved QR orders on phone)
  app.get('/payment/success', handlePayPalSuccessRedirect);
  app.get('/payment/cancel', handlePayPalCancelRedirect);

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Dev ergonomics: Tauri's beforeDevCommand re-runs this script. If a
  // compatible Companion server is already serving the port (e.g. a previous
  // `npm run dev` left running), reuse it and exit successfully instead of
  // crashing with EADDRINUSE and failing `tauri dev`. This probe must run
  // before Vite is created, otherwise its HMR socket port also collides.
  if (await isPortListening(PORT)) {
    // Something holds the port. Verify it's ours, with enough patience to
    // ride out a busy dev server blocking its event loop while bundling.
    if (await probeExistingServer(PORT, 20)) {
      console.log(
        `Companion server already running on http://localhost:${PORT} — reusing it (no restart needed).`,
      );
      return;
    }
    console.error(
      `Port ${PORT} is already in use by another process (not a Companion server).\n` +
        `Stop it or set PORT in .env, then retry. On Windows: netstat -ano | findstr :${PORT}`,
    );
    process.exit(1);
  }

  // Frontend middleware is attached only after the port binds successfully.
  // Starting Vite first would open its HMR socket (24678) and collide with an
  // already-running dev server even though this instance will end up reusing.
  let releaseFrontend!: () => void;
  const frontendReady = new Promise<void>((resolve) => {
    releaseFrontend = resolve;
  });

  // Requests that arrive before Vite/static is attached wait here instead of
  // 404ing (API routes were registered above and are unaffected).
  app.use(async (_req, _res, next) => {
    await frontendReady;
    next();
  });

  const httpServer = app.listen(PORT, '0.0.0.0', async () => {
    // Allow up to 2 minutes for AI Edge Function calls without dropping the socket.
    httpServer.requestTimeout = 120_000;
    httpServer.headersTimeout = 125_000;
    console.log(`Companion server listening on http://localhost:${PORT}`);
    console.log(
      isSupabaseConfigured()
        ? 'Supabase: connected via server env (SUPABASE_URL / EXPO_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)'
        : 'Supabase: NOT configured — running in local-preview mode. Set SUPABASE_URL (or EXPO_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in .env',
    );

    try {
      if (process.env.COMPANION_API_ONLY === 'true') {
        // Embedded desktop sidecar: Tauri serves the frontend itself, so this
        // process is API-only and no Vite/static middleware is attached.
      } else if (process.env.NODE_ENV !== 'production') {
        const { createServer: createViteServer } = await import('vite');
        const vite = await createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        });
        app.use(vite.middlewares);
      } else {
        const distDir = path.resolve(__dirname, 'dist');
        app.use(express.static(distDir));
        app.get('*', (_req, res) => {
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
    } catch (err) {
      console.error('Failed to attach frontend middleware:', err);
    } finally {
      releaseFrontend();
    }
  });

  // Clear, actionable message instead of a raw stack trace.
  httpServer.on('error', async (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      // A Companion instance may have finished starting between the probe and
      // the bind; re-check before treating this as a foreign process.
      if (await probeExistingServer(PORT, 2)) {
        console.log(
          `Companion server already running on http://localhost:${PORT} — reusing it.`,
        );
        process.exit(0);
      }
      console.error(
        `Port ${PORT} is already in use by another process (not a Companion server).\n` +
          `Stop it or set PORT in .env, then retry. On Windows: netstat -ano | findstr :${PORT}`,
      );
      process.exit(1);
    }
    throw err;
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
