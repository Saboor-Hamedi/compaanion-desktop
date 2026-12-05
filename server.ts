import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getAppBaseUrl,
  getCompanionAiEdgeFunctionName,
  getPayPalConfig,
  isGeminiConfigured,
  isSupabaseConfigured,
  useSupabaseEdgeFunctions,
} from './server/config/env.ts';
import { adminRouter } from './server/routes/admin.ts';
import { aiRouter } from './server/routes/ai.ts';
import { authRouter } from './server/routes/auth.ts';
import { paymentsRouter } from './server/routes/payments.ts';
import { postsRouter } from './server/routes/posts.ts';
import { searchRouter } from './server/routes/search.ts';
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

  // Read-only integration capability status (never exposes secrets or admin account presence)
  app.get('/api/system/status', async (_req, res) => {
    try {
      const pp = getPayPalConfig();
      const usingEdgeAi = isSupabaseConfigured() && useSupabaseEdgeFunctions();
      const status: SystemStatus = {
        databaseMode: isSupabaseConfigured() ? 'supabase' : 'local-preview',
        paypalMode: pp.configured ? pp.mode : 'preview',
        paypalMeHandle: pp.meHandle,
        aiConfigured: usingEdgeAi || isGeminiConfigured(),
        aiProvider: usingEdgeAi
          ? `supabase-edge:${getCompanionAiEdgeFunctionName()}`
          : isGeminiConfigured()
          ? 'gemini-server'
          : 'unconfigured',
      };
      res.json(status);
    } catch {
      res.status(500).json({ error: 'Unable to check system status.' });
    }
  });

  // Domain API Routes
  app.use('/api/auth', authRouter);
  app.use('/api', postsRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/search', searchRouter);

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Companion server listening on http://localhost:${PORT}`);
    console.log(
      isSupabaseConfigured()
        ? 'Supabase: connected via server env (SUPABASE_URL / EXPO_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)'
        : 'Supabase: NOT configured — running in local-preview mode. Set SUPABASE_URL (or EXPO_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in .env',
    );
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
