import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  // Packaged desktop builds contain no API server, so the client must be
  // pointed at a deployed server at BUILD time (Vite env values are baked
  // into the bundle; a .env file beside the finished app does nothing).
  // Priority: explicit VITE_API_BASE_URL (CI secret / shell / .env), then a
  // non-localhost APP_URL from .env. Dev/localhost builds are unchanged.
  const fileEnv = loadEnv(mode, import.meta.dirname, '');
  const configuredApiBase = (
    process.env.VITE_API_BASE_URL ||
    fileEnv.VITE_API_BASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const appUrl = (fileEnv.APP_URL || '').trim().replace(/\/+$/, '');
  const publicAppUrl =
    /^https?:\/\//i.test(appUrl) && !/(^|\/\/)(localhost|127\.0\.0\.1)([:/]|$)/.test(appUrl)
      ? appUrl
      : '';
  const apiBaseUrl = configuredApiBase || publicAppUrl;
  if (mode === 'production' && !apiBaseUrl) {
    console.warn(
      '\n⚠ Companion production build: no API base URL configured (VITE_API_BASE_URL is empty and APP_URL in .env is missing or localhost).\n' +
        '  Packaged desktop builds will call http://localhost:3000, where no server is running on user machines, so no data will load.\n' +
        '  Fix: deploy the Companion server at a public URL and set VITE_API_BASE_URL to it (GitHub releases: repository secret VITE_API_BASE_URL).\n',
    );
  }

  return {
    clearScreen: false,
    envPrefix: ['VITE_', 'TAURI_ENV_*'],
    define: apiBaseUrl
      ? {'import.meta.env.VITE_API_BASE_URL': JSON.stringify(apiBaseUrl)}
      : {},
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // Fixed port 3000 — must match Express (server.ts PORT), APP_URL in .env,
      // and Tauri's devUrl (src-tauri/tauri.conf.json). strictPort fails loudly
      // instead of silently falling back to 5173 if 3000 is taken.
      port: 3000,
      strictPort: true,
      host: '127.0.0.1',
      // HMR is disabled via DISABLE_HMR env var (e.g. headless/cloud previews).
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      port: 3000,
      strictPort: true,
      host: '127.0.0.1',
    },
  };
});
