#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function hasCargoToolchain() {
  const probe = spawnSync('cargo', ['--version'], {
    stdio: 'ignore',
    shell: process.platform === 'win32',
  });
  return probe.status === 0;
}

function isHeadlessCloudPreview() {
  return (
    process.env.DISABLE_HMR === 'true' ||
    process.env.CI === 'true' ||
    Boolean(process.env.K_SERVICE) ||
    Boolean(process.env.CLOUD_RUN_JOB) ||
    process.env.COMPANION_WEB_ONLY === 'true'
  );
}

const useNativeTauri = !isHeadlessCloudPreview() && hasCargoToolchain();
const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const child = useNativeTauri
  ? spawn(npmBin, ['run', 'tauri:dev'], {
      cwd: rootDir,
      stdio: 'inherit',
      env: process.env,
    })
  : spawn(npmBin, ['run', 'dev:server'], {
      cwd: rootDir,
      stdio: 'inherit',
      env: process.env,
    });

child.on('exit', (code) => {
  process.exit(code ?? 0);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    child.kill(signal);
  });
}
