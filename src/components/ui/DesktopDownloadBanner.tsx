import React, { useEffect, useState } from 'react';
import { Download, Laptop, Monitor } from 'lucide-react';
import { isTauriRuntime } from '../../services/desktop.ts';

type TargetOs = 'windows' | 'macos' | 'linux';

interface ReleaseDownloads {
  version: string;
  releaseUrl: string;
  windows: string;
  macos: string;
  linux: string;
}

const REPO_RELEASES_PAGE = 'https://github.com/Saboor-Hamedi/companion-desktop/releases/latest';
const REPO_API_LATEST = 'https://api.github.com/repos/Saboor-Hamedi/companion-desktop/releases/latest';

const FALLBACK_DOWNLOADS: ReleaseDownloads = {
  version: 'v1.1.0',
  releaseUrl: REPO_RELEASES_PAGE,
  windows: REPO_RELEASES_PAGE,
  macos: REPO_RELEASES_PAGE,
  linux: REPO_RELEASES_PAGE,
};

let cachedRelease: ReleaseDownloads | null = null;

function detectVisitorOs(): TargetOs {
  if (typeof navigator === 'undefined') return 'windows';
  const ua = (navigator.userAgent || '').toLowerCase();
  if (ua.includes('mac')) return 'macos';
  if (ua.includes('linux') && !ua.includes('android')) return 'linux';
  return 'windows';
}

async function fetchLatestRelease(): Promise<ReleaseDownloads> {
  if (cachedRelease) return cachedRelease;
  try {
    const res = await fetch(REPO_API_LATEST, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return FALLBACK_DOWNLOADS;
    const data = await res.json();
    const assets: Array<{ name?: string; browser_download_url?: string }> = Array.isArray(data?.assets)
      ? data.assets
      : [];
    const pick = (patterns: RegExp[]): string => {
      for (const rx of patterns) {
        const match = assets.find((a) => a.name && rx.test(a.name) && a.browser_download_url);
        if (match?.browser_download_url) return match.browser_download_url;
      }
      return data?.html_url || REPO_RELEASES_PAGE;
    };

    cachedRelease = {
      version: typeof data?.tag_name === 'string' ? data.tag_name : FALLBACK_DOWNLOADS.version,
      releaseUrl: typeof data?.html_url === 'string' ? data.html_url : REPO_RELEASES_PAGE,
      windows: pick([/\.exe$/i, /\.msi$/i]),
      macos: pick([/\.dmg$/i, /\.app\.tar\.gz$/i]),
      linux: pick([/\.AppImage$/i, /\.deb$/i, /\.rpm$/i]),
    };
    return cachedRelease;
  } catch {
    return FALLBACK_DOWNLOADS;
  }
}

interface DesktopDownloadBannerProps {
  compact?: boolean;
}

/**
 * Web-only native Desktop app installer strip (Windows, macOS, Linux).
 * Automatically hidden when already running inside Tauri Desktop.
 */
export function DesktopDownloadBanner({ compact = false }: DesktopDownloadBannerProps) {
  const [release, setRelease] = useState<ReleaseDownloads>(cachedRelease || FALLBACK_DOWNLOADS);
  const visitorOs = detectVisitorOs();

  useEffect(() => {
    if (isTauriRuntime()) return;
    let active = true;
    fetchLatestRelease().then((info) => {
      if (active) setRelease(info);
    });
    return () => {
      active = false;
    };
  }, []);

  if (isTauriRuntime()) return null;

  const platforms: Array<{ id: TargetOs; label: string; ext: string; url: string }> = [
    { id: 'windows', label: 'Windows', ext: '.exe', url: release.windows },
    { id: 'macos', label: 'macOS', ext: '.dmg', url: release.macos },
    { id: 'linux', label: 'Linux', ext: '.AppImage', url: release.linux },
  ];

  return (
    <div
      className={`bento-tile flex flex-col justify-between gap-4 sm:flex-row sm:items-center ${
        compact ? 'p-4 sm:px-5' : 'p-5 sm:px-6'
      }`}
    >
      <div className="flex items-center gap-3.5">
        <span
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
          style={{ backgroundColor: 'var(--tint-lesson-bg)', color: 'var(--tint-lesson-fg)' }}
        >
          {visitorOs === 'macos' ? <Laptop className="h-5 w-5" /> : <Monitor className="h-5 w-5" />}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-serif text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Get Companion for Desktop
            </p>
            <span
              className="bento-pill font-mono text-[10px]"
              style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-secondary)' }}
            >
              {release.version}
            </span>
          </div>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
            Native distraction-free reading, audio, and games on Windows, macOS &amp; Linux.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {platforms.map((p) => {
          const isPrimary = p.id === visitorOs;
          return (
            <a
              key={p.id}
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              className={
                isPrimary
                  ? 'bento-btn-primary h-8 px-3.5 text-xs no-underline'
                  : 'bento-btn-soft h-8 px-3 text-xs no-underline'
              }
            >
              <Download className="h-3.5 w-3.5" />
              <span>{p.label}</span>
              <span className="font-mono text-[10px] opacity-75">{p.ext}</span>
            </a>
          );
        })}
      </div>
    </div>
  );
}
