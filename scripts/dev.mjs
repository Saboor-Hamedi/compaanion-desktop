#!/usr/bin/env node
/**
 * `npm run dev` — always starts the Companion server, then launches the
 * Tauri 2.0 desktop window (Windows / macOS / Linux) pointed at it.
 *
 * The server is started first and fully awaited so Tauri's `beforeDevCommand`
 * (which re-runs `npm run dev:server`) finds a healthy Companion instance and
 * exits 0 instead of failing with EADDRINUSE.
 *
 * Browser-only mode: COMPANION_WEB_ONLY=true npm run dev
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// One dev session per checkout. Two concurrent sessions make Cargo block on
// the target directory lock and both Tauri windows fight over the dev URL.
const LOCK_FILE = path.join(os.tmpdir(), `companion-dev-${process.pid}.lock`);

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function findRunningDevSession() {
  try {
    const entries = fs.readdirSync(os.tmpdir());
    for (const name of entries) {
      if (!name.startsWith('companion-dev-') || !name.endsWith('.lock')) continue;
      const pid = Number(name.slice('companion-dev-'.length, -'.lock'.length));
      if (!Number.isInteger(pid) || pid === process.pid) continue;
      if (isProcessAlive(pid)) return { pid, file: path.join(os.tmpdir(), name) };
      try {
        fs.unlinkSync(path.join(os.tmpdir(), name));
      } catch {
        // ignore stale lock cleanup failures
      }
    }
  } catch {
    // temp dir unreadable — skip the guard
  }
  return null;
}

let existing = findRunningDevSession();
if (existing) {
  // A previous session may be mid-shutdown. Re-check before refusing to start.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  if (isProcessAlive(existing.pid)) {
    console.error(
      `Companion dev is already running (PID ${existing.pid}).\n` +
        'Close that terminal/window first, then re-run `npm run dev`.\n' +
        'For a browser-only session without Tauri, run `npm run dev:web`.',
    );
    process.exit(0);
  }
  try {
    fs.unlinkSync(existing.file);
  } catch {
    // already gone
  }
  existing = null;
}
fs.writeFileSync(LOCK_FILE, String(process.pid));
process.on('exit', () => {
  try {
    fs.unlinkSync(LOCK_FILE);
  } catch {
    // already removed
  }
});

const PORT = Number(process.env.PORT) || 3000;
const HEALTH_URL = `http://127.0.0.1:${PORT}/api/system/status`;
const isWindows = process.platform === 'win32';
const npmBin = isWindows ? 'npm.cmd' : 'npm';

/** Locates a working Rust toolchain without relying on a single PATH lookup. */
function findCargo() {
  const candidates = ['cargo', process.env.CARGO || '', `${process.env.USERPROFILE || ''}\\.cargo\\bin\\cargo.exe`];
  for (const candidate of candidates) {
    if (!candidate) continue;
    // Pass a single command string when using a shell to avoid Node's
    // DEP0190 warning about unescaped argument arrays (fixed internal string).
    const command = `"${candidate}" --version`;
    const probe = spawnSync(command, {
      stdio: 'ignore',
      shell: isWindows,
    });
    if (probe.status === 0) return candidate;
  }
  return null;
}

function isWebOnly() {
  return (
    process.argv.includes('--web') ||
    process.env.COMPANION_WEB_ONLY === 'true' ||
    process.env.DISABLE_HMR === 'true' ||
    process.env.CI === 'true' ||
    Boolean(process.env.K_SERVICE) ||
    Boolean(process.env.CLOUD_RUN_JOB)
  );
}

// On Windows `npm.cmd` needs a shell; the command itself is a fixed internal
// string (never user input), so this is not an injection surface.
const spawnOptions = {
  cwd: rootDir,
  stdio: 'inherit',
  env: process.env,
  shell: isWindows,
};

const server = spawn(`${npmBin} run dev:server`, spawnOptions);
const children = new Set([server]);

let shuttingDown = false;
function killTree(child) {
  if (!child || child.killed) return;
  try {
    if (isWindows && child.pid) {
      // /T kills the whole npm -> tsx -> node tree; server.kill() alone only
      // terminates the cmd.exe shim and can leave port 3000 occupied.
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill();
    }
  } catch {
    // already gone
  }
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) killTree(child);
  process.exit(code);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => shutdown(0));
}

async function isServerAlive(timeoutMs = 3000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(HEALTH_URL, { signal: controller.signal });
    if (!res.ok) return false;
    const body = await res.json();
    return typeof body?.databaseMode === 'string';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

server.on('exit', async (code) => {
  if (shuttingDown) return;
  // Reuse path: an existing Companion server answered, so this child exited 0
  // on purpose. Keep the dev session alive as long as something serves.
  if (code === 0 && (await isServerAlive())) {
    console.log('Server is already running — continuing without restarting it.');
    return;
  }
  console.error(`Server exited with code ${code ?? 0}.`);
  shutdown(code ?? 0);
});

async function waitForServer(timeoutMs = 180_000) {
  const startedAt = Date.now();
  let logged = false;
  while (Date.now() - startedAt < timeoutMs) {
    if (shuttingDown) return false;
    try {
      const res = await fetch(HEALTH_URL);
      if (res.ok) {
        const body = await res.json();
        if (typeof body?.databaseMode === 'string') return true;
      }
    } catch {
      // not ready yet
    }
    if (!logged) {
      console.log(`Waiting for the server on http://localhost:${PORT} …`);
      logged = true;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

const ready = await waitForServer();
if (!ready) {
  console.error(`Server did not become ready on port ${PORT}.`);
  shutdown(1);
}

console.log(`✔ Server ready at http://localhost:${PORT}`);

if (isWebOnly()) {
  console.log('Web mode enabled (COMPANION_WEB_ONLY) — open http://localhost:' + PORT + ' in your browser.');
} else {
  const cargo = findCargo();
  if (!cargo) {
    console.error(
      'Rust/Cargo was not found, so the desktop window cannot be built.\n' +
        'Install the Rust toolchain (https://rustup.rs) and re-run `npm run dev`.\n' +
        `The web app is still available at http://localhost:${PORT}.`,
    );
  } else {
    console.log('Launching the Companion desktop window (Tauri 2.0) …');
    const desktop = spawn(`${npmBin} run tauri:dev`, {
      ...spawnOptions,
      // Make the resolved toolchain explicit for Tauri's cargo invocation.
      env: { ...process.env, ...(cargo !== 'cargo' ? { CARGO: cargo } : {}) },
    });
    children.add(desktop);
    desktop.on('exit', (code) => shutdown(code ?? 0));
  }
}
