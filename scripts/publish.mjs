#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const REPO_SLUG = 'Saboor-Hamedi/companion-desktop';
const REPO_URL = `https://github.com/${REPO_SLUG}.git`;
const NPM_BIN = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(cmd, args, options = {}) {
  // Windows: npm.cmd cannot be spawned without a shell (spawn EINVAL).
  // Build a single command string with args quoted when they contain
  // spaces/quotes (also avoids Node 26's DEP0190 args+shell warning).
  const useShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd);
  const command = useShell
    ? [cmd, ...args]
        .map((part) => (/[\s"]/.test(part) ? `"${String(part).replace(/"/g, '\\"')}"` : part))
        .join(' ')
    : cmd;
  return execFileSync(command, useShell ? undefined : args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: options.capture ? ['pipe', 'pipe', 'pipe'] : 'inherit',
    shell: useShell,
    ...options,
  });
}

function tryCapture(cmd, args) {
  try {
    return run(cmd, args, { capture: true }).trim();
  } catch {
    return null;
  }
}

function parseSemver(version) {
  const match = String(version || '')
    .trim()
    .match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function bumpVersion(version, level = 'patch') {
  const parts = parseSemver(version) || [1, 0, 0];
  if (level === 'major') return `${parts[0] + 1}.0.0`;
  if (level === 'minor') return `${parts[0]}.${parts[1] + 1}.0`;
  return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
}

function ensureGitRepoAndRemote() {
  if (!fs.existsSync(path.join(rootDir, '.git'))) {
    console.log('Initializing git repository...');
    run('git', ['init', '-b', 'main']);
  }

  const existingOrigin = tryCapture('git', ['remote', 'get-url', 'origin']);
  if (!existingOrigin) {
    console.log(`Configuring GitHub remote origin -> ${REPO_URL}`);
    const hasGh = Boolean(tryCapture('gh', ['--version']));
    if (hasGh) {
      const repoExists = Boolean(tryCapture('gh', ['repo', 'view', REPO_SLUG]));
      if (!repoExists) {
        console.log(`Creating GitHub repository ${REPO_SLUG}...`);
        try {
          run('gh', [
            'repo',
            'create',
            REPO_SLUG,
            '--public',
            '--source=.',
            '--remote=origin',
            '--description',
            'Companion — Cross-platform AI reading and knowledge desktop app (Windows, macOS, Linux)',
          ]);
          return;
        } catch {
          console.warn('Could not auto-create repo with gh CLI; adding origin remote directly.');
        }
      }
    }
    run('git', ['remote', 'add', 'origin', REPO_URL]);
  }
}

function runPrePublishChecks() {
  console.log('\nRunning pre-publish verification suite...');
  console.log('1/4 TypeScript typecheck...');
  run(NPM_BIN, ['run', 'typecheck']);

  console.log('2/4 Automated unit tests...');
  run(NPM_BIN, ['test']);

  console.log('3/4 Production renderer build...');
  run(NPM_BIN, ['run', 'build:renderer']);

  if (tryCapture('cargo', ['--version'])) {
    console.log('4/4 Rust Tauri updater tests...');
    run('cargo', ['test', '--manifest-path', 'src-tauri/Cargo.toml']);
  } else {
    console.log('4/4 Rust toolchain not installed locally (GitHub Actions will run cargo test on Windows, macOS & Linux).');
  }
}

function main() {
  try {
    ensureGitRepoAndRemote();

    const pkgPath = path.join(rootDir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    let version = pkg.version || '1.0.0';
    let shouldWritePkg = false;

    const args = process.argv.slice(2);
    const explicitArg = args.find((a) => a.startsWith('--version='));
    if (explicitArg) {
      const candidate = explicitArg.replace('--version=', '').trim().replace(/^v/i, '');
      if (!parseSemver(candidate)) {
        throw new Error(`Invalid semver passed to --version: ${candidate}`);
      }
      version = candidate;
      shouldWritePkg = true;
    } else if (args.includes('--major')) {
      version = bumpVersion(version, 'major');
      shouldWritePkg = true;
    } else if (args.includes('--minor')) {
      version = bumpVersion(version, 'minor');
      shouldWritePkg = true;
    } else if (args.includes('--patch')) {
      version = bumpVersion(version, 'patch');
      shouldWritePkg = true;
    } else {
      const localTag = tryCapture('git', ['tag', '-l', `v${version}`]);
      const remoteTag = tryCapture('git', ['ls-remote', '--tags', 'origin', `refs/tags/v${version}`]);
      if (localTag || remoteTag) {
        version = bumpVersion(version, 'patch');
        shouldWritePkg = true;
        console.log(`Tag v${pkg.version} already exists. Auto-bumping to v${version}...`);
      }
    }

    if (shouldWritePkg || pkg.version !== version) {
      pkg.version = version;
      fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
      console.log(`Updated package.json version to ${version}`);
    }

    // Keep src-tauri/tauri.conf.json and src-tauri/Cargo.toml strictly in sync
    const tauriConfPath = path.join(rootDir, 'src-tauri', 'tauri.conf.json');
    if (fs.existsSync(tauriConfPath)) {
      const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
      if (tauriConf.version !== version) {
        tauriConf.version = version;
        fs.writeFileSync(tauriConfPath, JSON.stringify(tauriConf, null, 2) + '\n', 'utf8');
        console.log(`Synced src-tauri/tauri.conf.json version to ${version}`);
      }
    }

    const cargoPath = path.join(rootDir, 'src-tauri', 'Cargo.toml');
    if (fs.existsSync(cargoPath)) {
      const cargoContent = fs.readFileSync(cargoPath, 'utf8');
      const updatedCargo = cargoContent.replace(
        /^version\s*=\s*"[^"]+"/m,
        `version = "${version}"`
      );
      if (updatedCargo !== cargoContent) {
        fs.writeFileSync(cargoPath, updatedCargo, 'utf8');
        console.log(`Synced src-tauri/Cargo.toml version to ${version}`);
      }
    }

    // Run full verification suite before pushing
    if (!args.includes('--skip-tests')) {
      runPrePublishChecks();
    }

    const tagName = `v${version}`;
    console.log('\nCompanion Desktop Automated Release Pipeline');
    console.log('--------------------------------------------');
    console.log(`Repository: ${REPO_SLUG}`);
    console.log(`Version:    ${version}`);
    console.log(`Tag:        ${tagName}\n`);

    const status = tryCapture('git', ['status', '--porcelain']);
    if (status) {
      console.log(`Staging and committing release ${tagName}...`);
      run('git', ['add', '-A']);
      run('git', ['commit', '-m', `chore(release): ${tagName}`]);
    }

    console.log('Syncing with origin main if present...');
    const remoteMain = tryCapture('git', ['ls-remote', '--heads', 'origin', 'main']);
    if (remoteMain) {
      try {
        run('git', ['fetch', 'origin', 'main']);
        const hasCommonBase = Boolean(tryCapture('git', ['merge-base', 'HEAD', 'origin/main']));
        if (!hasCommonBase) {
          run('git', [
            'merge',
            'origin/main',
            '--allow-unrelated-histories',
            '--no-edit',
            '-X',
            'ours',
          ]);
        } else {
          run('git', ['pull', '--rebase', 'origin', 'main']);
        }
      } catch {
        console.warn('Could not auto-sync with origin/main; proceeding to push.');
      }
    }

    console.log('Pushing branch to origin...');
    try {
      run('git', ['push', '-u', 'origin', 'HEAD']);
    } catch {
      run('git', ['push']);
    }

    console.log(`Tagging release as ${tagName}...`);
    run('git', ['tag', '-f', '-a', tagName, '-m', `Release ${tagName}`]);

    console.log(`Pushing tag ${tagName} to GitHub...`);
    run('git', ['push', 'origin', tagName, '--force']);

    console.log('\nRelease triggered successfully.');
    console.log('GitHub Actions is now automatically building and publishing:');
    console.log('  - Windows: Companion-windows-x64-setup.exe, .msi, & Companion-windows-x64-portable.zip');
    console.log('  - macOS:   Companion-macos-universal.pkg (M1-latest & Intel), .dmg, & Companion-macos-universal.zip');
    console.log('  - Linux:   Companion-linux-amd64.AppImage, .deb, & Companion-linux-amd64.zip');
    console.log('  - Updater: latest.json + SHA256SUMS.txt for silent background updates');
    console.log(`\nMonitor CI/CD: https://github.com/${REPO_SLUG}/actions`);
    console.log(`Releases page: https://github.com/${REPO_SLUG}/releases\n`);
  } catch (err) {
    console.error('\nRelease trigger failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

main();
