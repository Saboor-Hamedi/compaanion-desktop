#!/usr/bin/env node
/**
 * Prepares the embedded production API server bundled inside the desktop app.
 *
 * Runs as part of `npm run build:desktop` (Tauri `beforeBuildCommand`):
 *   1. Bundles `server.ts` into a single-file ESM server (`server.mjs`) with esbuild.
 *   2. Copies the current Node.js runtime binary next to it as `node`/`node.exe`
 *      (for macOS universal builds, downloads both arch binaries and `lipo`s them).
 *   3. Writes the sidecar env file (`server.env`): from CI secret environment variables when
 *      present, else copies the local dev `.env`, else a placeholder (the
 *      embedded server then runs in local-preview mode).
 *
 * The result lands in `src-tauri/resources/server/`, which Tauri copies into
 * the installer (`bundle.resources`). At runtime `src/embedded_server.rs`
 * probes port 3000 and spawns this server only when nothing is listening, so
 * the installed app works with no hosted URL; when `VITE_API_BASE_URL` was
 * baked at build time the probe finds the remote/dev server shape is absent
 * locally — the sidecar still serves localhost, but the client talks to the
 * baked remote URL instead (see `resolveApiBaseUrl`).
 */
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(rootDir, 'src-tauri/resources/server');
const isWindows = process.platform === 'win32';

fs.mkdirSync(outDir, { recursive: true });

console.log('[sidecar] Bundling API server → resources/server/server.mjs …');
await build({
  entryPoints: [path.join(rootDir, 'server.ts')],
  outfile: path.join(outDir, 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  // The dev-only Vite middleware import must never execute (or bloat/affect)
  // the production bundle; the sidecar runs with COMPANION_API_ONLY=true.
  external: ['vite'],
  // CJS dependencies (dotenv, express, ...) call dynamic `require()` inside
  // the ESM bundle; give them a real one (esbuild's documented shim).
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  logLevel: 'warning',
});

const nodeDest = path.join(outDir, isWindows ? 'node.exe' : 'node');
const targetTriple = process.env.TAURI_ENV_TARGET_TRIPLE || '';

async function macUniversalNode() {
  const version = process.version; // e.g. "v22.14.0"
  const tmp = fs.mkdtempSync(path.join(outDir, '.node-dl-'));
  try {
    const bins = [];
    for (const arch of ['x64', 'arm64']) {
      const tarball = `node-${version}-darwin-${arch}.tar.gz`;
      const url = `https://nodejs.org/dist/${version}/${tarball}`;
      console.log(`[sidecar] Downloading Node ${version} darwin-${arch} for universal build …`);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      fs.writeFileSync(path.join(tmp, tarball), Buffer.from(await res.arrayBuffer()));
      execFileSync('tar', ['-xzf', path.join(tmp, tarball), '-C', tmp]);
      bins.push(path.join(tmp, `node-${version}-darwin-${arch}`, 'bin', 'node'));
    }
    execFileSync('lipo', ['-create', bins[0], bins[1], '-output', nodeDest]);
    fs.chmodSync(nodeDest, 0o755);
    return true;
  } catch (err) {
    console.warn(`[sidecar] Universal Node build failed (${err.message}); falling back to the host binary (arm64 only).`);
    return false;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.platform === 'darwin' && targetTriple.includes('universal')) {
  await macUniversalNode();
} else {
  console.log(`[sidecar] Copying Node runtime (${targetTriple || 'host'}) → ${path.basename(nodeDest)} …`);
  fs.copyFileSync(process.execPath, nodeDest);
}
if (!isWindows) fs.chmodSync(nodeDest, 0o755);

// --- Sidecar env file -------------------------------------------------------
const ENV_KEYS = [
  'SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SESSION_SECRET',
  'APP_URL',
  'PAYPAL_CLIENT_ID',
  'PAYPAL_CLIENT_SECRET',
  'PAYPAL_MODE',
  'PAYPAL_ME_HANDLE',
  'PAYPAL_WEBHOOK_ID',
  'COMPANION_DEEPSEEK_AI_FUNCTION',
  'COMPANION_DEEPSEEK_AI',
  'USE_SUPABASE_EDGE_FUNCTIONS',
  'SUPABASE_ASSETS_BUCKET',
  'SIGNED_URL_TTL_SECONDS',
  'COMPANION_ADMIN_EMAIL',
  'COMPANION_ADMIN_PASSWORD',
];
const envDest = path.join(outDir, 'server.env');
const secretLines = ENV_KEYS.filter((key) => (process.env[key] || '').trim()).map(
  (key) => `${key}=${process.env[key].trim()}`,
);

if (process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
  fs.writeFileSync(envDest, secretLines.join('\n') + '\n', 'utf8');
  console.log(`[sidecar] Wrote resources/server/server.env from build environment (${secretLines.length} keys).`);
} else if (fs.existsSync(path.join(rootDir, '.env'))) {
  fs.copyFileSync(path.join(rootDir, '.env'), envDest);
  console.log('[sidecar] Copied local .env → resources/server/server.env.');
} else {
  fs.writeFileSync(
    envDest,
    '# No Supabase env was configured at build time.\n# The embedded server runs in local-preview mode until SUPABASE_URL\n# and SUPABASE_SERVICE_ROLE_KEY are provided (CI secrets or local .env).\n',
    'utf8',
  );
  console.warn('[sidecar] WARNING: no .env found and no CI secrets set — embedded server will run in local-preview mode.');
}

const fmt = (file) => {
  const size = fs.existsSync(file) ? (fs.statSync(file).size / 1024 / 1024).toFixed(1) : '?';
  return `${path.basename(file)} (${size} MB)`;
};
console.log(`[sidecar] Ready: ${fmt(path.join(outDir, 'server.mjs'))}, ${fmt(nodeDest)}, server.env — in src-tauri/resources/server/`);
