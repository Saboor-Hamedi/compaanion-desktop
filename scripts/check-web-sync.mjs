#!/usr/bin/env node
/**
 * Verifies that shared src/ and server/ files in companion-desktop and
 * companion-web stay in sync (excluding intentional platform entrypoints).
 *
 * Usage: node scripts/check-web-sync.mjs [path-to-companion-web]
 */
import fs from 'node:fs';
import path from 'node:path';

const desktopRoot = process.cwd();
const webRoot = path.resolve(process.argv[2] || path.join(desktopRoot, '..', 'companion-web'));

if (!fs.existsSync(webRoot)) {
  console.log(`Sibling web repo not found at ${webRoot} — skipping sync check.`);
  process.exit(0);
}

const INTENTIONAL_DIFFS = new Set([
  'src/services/desktop.ts',
  'server.ts',
]);

function walk(dir, baseDir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(baseDir, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      results.push(...walk(full, baseDir));
    } else if (entry.isFile()) {
      results.push(rel);
    }
  }
  return results;
}

const files = [
  ...walk(path.join(desktopRoot, 'src'), desktopRoot),
  ...walk(path.join(desktopRoot, 'server'), desktopRoot),
];

const drifted = [];
for (const rel of files) {
  if (INTENTIONAL_DIFFS.has(rel)) continue;
  const desktopFile = path.join(desktopRoot, rel);
  const webFile = path.join(webRoot, rel);
  if (!fs.existsSync(webFile)) {
    drifted.push(`MISSING IN WEB: ${rel}`);
    continue;
  }
  const a = fs.readFileSync(desktopFile);
  const b = fs.readFileSync(webFile);
  if (!a.equals(b)) {
    drifted.push(`DIFFERS: ${rel}`);
  }
}

if (drifted.length > 0) {
  console.error('Desktop/Web drift detected:\n' + drifted.map((d) => `  - ${d}`).join('\n'));
  process.exit(1);
}

console.log(`OK: All ${files.length - INTENTIONAL_DIFFS.size} shared src/ & server/ files match companion-web.`);
