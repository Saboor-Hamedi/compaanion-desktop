import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Laptop,
  Monitor,
  Smartphone,
  Terminal,
} from 'lucide-react';
import { APP_VERSION, isTauriRuntime, resolveApiBaseUrl } from '../../services/desktop.ts';

type TargetOs = 'windows' | 'macos' | 'linux';

interface PlatformDownload {
  available: boolean;
  filename: string | null;
  ext: string;
  url: string;
}

interface ReleaseDownloads {
  version: string;
  fetchedAt?: number;
  platforms: Record<TargetOs, PlatformDownload>;
}

const CACHE_KEY = 'companion_desktop_release_v2';
const CACHE_TTL_MS = 15 * 60 * 1000;

const DEFAULT_RELEASE: ReleaseDownloads = {
  version: `v${APP_VERSION}`,
  platforms: {
    windows: { available: true, filename: null, ext: '.exe', url: '/api/downloads/installer/windows' },
    macos: { available: true, filename: null, ext: '.dmg', url: '/api/downloads/installer/macos' },
    linux: { available: true, filename: null, ext: '.AppImage', url: '/api/downloads/installer/linux' },
  },
};

let memoryCache: ReleaseDownloads | null = null;
let inflightRequest: Promise<ReleaseDownloads> | null = null;

function readStorageCache(): ReleaseDownloads | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ReleaseDownloads;
    if (
      parsed &&
      typeof parsed.version === 'string' &&
      parsed.platforms &&
      typeof parsed.fetchedAt === 'number' &&
      Date.now() - parsed.fetchedAt < CACHE_TTL_MS
    ) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeStorageCache(info: ReleaseDownloads): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({ ...info, fetchedAt: Date.now() }));
  } catch {
    // Ignore quota errors
  }
}

function detectVisitorOs(): TargetOs {
  if (typeof navigator === 'undefined') return 'windows';
  const ua = (navigator.userAgent || '').toLowerCase();
  if (ua.includes('mac')) return 'macos';
  if (ua.includes('linux') && !ua.includes('android')) return 'linux';
  return 'windows';
}

async function fetchLatestRelease(): Promise<ReleaseDownloads> {
  if (memoryCache && memoryCache.fetchedAt && Date.now() - memoryCache.fetchedAt < CACHE_TTL_MS) {
    return memoryCache;
  }

  const stored = readStorageCache();
  if (stored) {
    memoryCache = stored;
    return stored;
  }

  if (inflightRequest) {
    return inflightRequest;
  }

  const base = resolveApiBaseUrl();
  inflightRequest = fetch(`${base}/api/downloads/latest`, {
    headers: { Accept: 'application/json' },
  })
    .then(async (res) => {
      if (!res.ok) return memoryCache || DEFAULT_RELEASE;
      const data = (await res.json()) as Partial<ReleaseDownloads>;
      if (!data?.version || !data?.platforms) {
        return memoryCache || DEFAULT_RELEASE;
      }
      const next: ReleaseDownloads = {
        version: data.version,
        fetchedAt: Date.now(),
        platforms: {
          windows: data.platforms.windows || DEFAULT_RELEASE.platforms.windows,
          macos: data.platforms.macos || DEFAULT_RELEASE.platforms.macos,
          linux: data.platforms.linux || DEFAULT_RELEASE.platforms.linux,
        },
      };
      memoryCache = next;
      writeStorageCache(next);
      return next;
    })
    .catch(() => memoryCache || DEFAULT_RELEASE)
    .finally(() => {
      inflightRequest = null;
    });

  return inflightRequest;
}

export function WorkView() {
  const [release, setRelease] = useState<ReleaseDownloads>(
    () => memoryCache || readStorageCache() || DEFAULT_RELEASE
  );
  const visitorOs = detectVisitorOs();
  const runningDesktop = isTauriRuntime();

  useEffect(() => {
    let active = true;
    void fetchLatestRelease().then((info) => {
      if (active) setRelease(info);
    });
    return () => {
      active = false;
    };
  }, []);

  const base = resolveApiBaseUrl();

  const desktopPlatforms: Array<{
    id: TargetOs;
    name: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    tintBg: string;
    tintFg: string;
    download: PlatformDownload;
  }> = [
    {
      id: 'windows',
      name: 'Windows',
      subtitle: 'Windows 10 & 11 (64-bit)',
      icon: Monitor,
      tintBg: 'var(--tint-lesson-bg)',
      tintFg: 'var(--tint-lesson-fg)',
      download: release.platforms.windows,
    },
    {
      id: 'macos',
      name: 'macOS',
      subtitle: 'Apple Silicon & Intel',
      icon: Laptop,
      tintBg: 'var(--tint-article-bg)',
      tintFg: 'var(--tint-article-fg)',
      download: release.platforms.macos,
    },
    {
      id: 'linux',
      name: 'Linux',
      subtitle: 'Universal AppImage',
      icon: Terminal,
      tintBg: 'var(--tint-game-bg)',
      tintFg: 'var(--tint-game-fg)',
      download: release.platforms.linux,
    },
  ];

  const mobilePlatforms = [
    {
      id: 'ios',
      name: 'iOS',
      subtitle: 'iPhone & iPad · App Store',
      tintBg: 'var(--tint-amber-bg)',
      tintFg: 'var(--tint-amber-fg)',
    },
    {
      id: 'android',
      name: 'Android',
      subtitle: 'Phone & Tablet · Google Play',
      tintBg: 'var(--tint-rose-bg)',
      tintFg: 'var(--tint-rose-fg)',
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Clean Borderless 5px Hero */}
      <header
        className="rounded-[5px] p-6 sm:p-8"
        style={{ backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="bento-pill"
            style={{ backgroundColor: 'var(--tint-lesson-bg)', color: 'var(--tint-lesson-fg)' }}
          >
            Work &amp; Apps
          </span>
          <span
            className="bento-pill font-mono text-[10px]"
            style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-secondary)' }}
          >
            {release.version}
          </span>
          {runningDesktop && (
            <span
              className="bento-pill"
              style={{ backgroundColor: 'var(--tint-game-bg)', color: 'var(--tint-game-fg)' }}
            >
              <CheckCircle2 className="h-3 w-3" />
              <span>Desktop Installed</span>
            </span>
          )}
        </div>

        <h1
          className="mt-3 font-serif text-2xl font-bold tracking-tight sm:text-3xl"
          style={{ color: 'var(--text-primary)' }}
        >
          Companion for Every Device
        </h1>
        <p
          className="mt-1.5 max-w-xl text-sm leading-relaxed"
          style={{ color: 'var(--text-secondary)' }}
        >
          Distraction-free reading, neural audio narration, and interactive lessons built natively for your workspace.
        </p>
      </header>

      {/* Desktop Installers */}
      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
            Desktop Apps
          </h2>
          <span className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            Direct installer · {release.version}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {desktopPlatforms.map((platform) => {
            const Icon = platform.icon;
            const isRecommended = platform.id === visitorOs;
            const href = `${base}${platform.download.url}`;
            const filename = platform.download.filename || `Companion${platform.download.ext}`;

            return (
              <div
                key={platform.id}
                className="bento-tile flex h-full flex-col justify-between p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex h-10 w-10 items-center justify-center rounded-[5px]"
                      style={{ backgroundColor: platform.tintBg, color: platform.tintFg }}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    {isRecommended && (
                      <span
                        className="bento-pill text-[10px]"
                        style={{ backgroundColor: 'var(--tint-accent-bg)', color: 'var(--accent-brand)' }}
                      >
                        Your Device
                      </span>
                    )}
                  </div>

                  <h3
                    className="mt-4 font-serif text-lg font-bold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {platform.name}
                  </h3>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {platform.subtitle}
                  </p>
                </div>

                <div className="mt-5">
                  {platform.download.available ? (
                    <a
                      href={href}
                      download={filename}
                      className={
                        isRecommended
                          ? 'bento-btn-primary h-9 w-full justify-center text-xs no-underline'
                          : 'bento-btn-soft h-9 w-full justify-center text-xs no-underline'
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download {platform.download.ext}</span>
                    </a>
                  ) : (
                    <span
                      className="bento-btn-soft h-9 w-full cursor-not-allowed justify-center text-xs opacity-50"
                      title={`${platform.name} installer coming soon`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Preparing build…</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Mobile Apps — Coming Soon */}
      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
            Mobile Apps
          </h2>
          <span
            className="bento-pill text-[10px]"
            style={{ backgroundColor: 'var(--tint-amber-bg)', color: 'var(--tint-amber-fg)' }}
          >
            Coming Soon
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {mobilePlatforms.map((mobile) => (
            <div
              key={mobile.id}
              className="bento-tile flex items-center justify-between gap-4 p-5"
            >
              <div className="flex items-center gap-3.5">
                <span
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[5px]"
                  style={{ backgroundColor: mobile.tintBg, color: mobile.tintFg }}
                >
                  <Smartphone className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-serif text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                    Companion for {mobile.name}
                  </h3>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {mobile.subtitle}
                  </p>
                </div>
              </div>

              <span
                className="bento-pill shrink-0 text-[10px]"
                style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-secondary)' }}
              >
                <Clock className="h-3 w-3" />
                <span>Coming Soon</span>
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
