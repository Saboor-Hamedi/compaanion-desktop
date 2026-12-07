import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Loads `.env` (plus `.env.production` when NODE_ENV=production) anchored to
 * the project root instead of `process.cwd()`, so the server finds its config
 * no matter how it was launched — `npm start`, PM2, systemd, Docker, or a
 * bundled `node server.js` started from another directory all behave the same.
 * (Plain `dotenv/config` resolves `.env` from the cwd only; a production
 * launch from any other directory silently fell back to local-preview mode
 * and real data stopped loading.)
 *
 * This module MUST be the first import in server.ts, before any module that
 * reads process.env at import time. Real environment variables always win
 * over file values; missing files are ignored.
 */
function candidateRoots(): string[] {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return [
    here, // bundled server.js sits at the project root (web production build)
    path.resolve(here, '..'), // server/ (harmless when no .env lives there)
    path.resolve(here, '..', '..'), // server/config/ under tsx (dev)
    process.cwd(), // launch directory, as a final fallback
  ];
}

const seen = new Set<string>();
for (const root of candidateRoots()) {
  if (seen.has(root)) continue;
  seen.add(root);
  if (process.env.NODE_ENV === 'production') {
    dotenv.config({ path: path.join(root, '.env.production'), quiet: true });
  }
  dotenv.config({ path: path.join(root, '.env'), quiet: true });
  // Packaged desktop sidecar installs ship config as `server.env` beside the
  // bundled server (lowest priority; see scripts/prepare-sidecar.mjs).
  dotenv.config({ path: path.join(root, 'server.env'), quiet: true });
}
