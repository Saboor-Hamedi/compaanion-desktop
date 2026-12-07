import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Router } from 'express';

export const downloadsRouter = Router();

type TargetPlatform = 'windows' | 'macos' | 'linux';

interface CachedAsset {
  filename: string;
  downloadUrl: string;
  sizeBytes?: number;
}

interface CachedRelease {
  version: string;
  fetchedAt: number;
  assets: Record<TargetPlatform, CachedAsset | null>;
}

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const DEFAULT_VERSION = 'v1.1.1';
const RELEASE_REPO = (process.env.COMPANION_RELEASE_REPO || 'Saboor-Hamedi/companion-desktop').trim();

const PLATFORM_PATTERNS: Record<TargetPlatform, RegExp[]> = {
  windows: [/\.exe$/i, /\.msi$/i],
  macos: [/\.dmg$/i, /\.app\.tar\.gz$/i],
  linux: [/\.AppImage$/i, /\.deb$/i, /\.rpm$/i],
};

const PLATFORM_EXT: Record<TargetPlatform, string> = {
  windows: '.exe',
  macos: '.dmg',
  linux: '.AppImage',
};

let releaseCache: CachedRelease | null = null;
let inflightFetch: Promise<CachedRelease> | null = null;

function sanitizeFilename(name: string, fallback: string): string {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return clean || fallback;
}

function emptyRelease(): CachedRelease {
  return {
    version: releaseCache?.version || DEFAULT_VERSION,
    fetchedAt: Date.now(),
    assets: {
      windows: releaseCache?.assets.windows || null,
      macos: releaseCache?.assets.macos || null,
      linux: releaseCache?.assets.linux || null,
    },
  };
}

async function fetchReleaseFromUpstream(): Promise<CachedRelease> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Companion-Server',
    };
    if (process.env.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }

    const res = await fetch(`https://api.github.com/repos/${RELEASE_REPO}/releases/latest`, {
      headers,
      signal: controller.signal,
    });

    if (!res.ok) {
      return emptyRelease();
    }

    const data = (await res.json()) as {
      tag_name?: string;
      assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>;
    };

    const rawAssets = Array.isArray(data.assets) ? data.assets : [];

    const pick = (platform: TargetPlatform): CachedAsset | null => {
      for (const rx of PLATFORM_PATTERNS[platform]) {
        const match = rawAssets.find(
          (a) => typeof a.name === 'string' && rx.test(a.name) && typeof a.browser_download_url === 'string'
        );
        if (match?.name && match.browser_download_url) {
          return {
            filename: sanitizeFilename(match.name, `Companion${PLATFORM_EXT[platform]}`),
            downloadUrl: match.browser_download_url,
            sizeBytes: typeof match.size === 'number' ? match.size : undefined,
          };
        }
      }
      return null;
    };

    const next: CachedRelease = {
      version: typeof data.tag_name === 'string' && data.tag_name.trim() ? data.tag_name.trim() : DEFAULT_VERSION,
      fetchedAt: Date.now(),
      assets: {
        windows: pick('windows'),
        macos: pick('macos'),
        linux: pick('linux'),
      },
    };

    releaseCache = next;
    return next;
  } catch {
    return emptyRelease();
  } finally {
    clearTimeout(timeout);
  }
}

async function getLatestReleaseCached(): Promise<CachedRelease> {
  const now = Date.now();
  if (releaseCache && now - releaseCache.fetchedAt < CACHE_TTL_MS) {
    return releaseCache;
  }
  if (!inflightFetch) {
    inflightFetch = fetchReleaseFromUpstream().finally(() => {
      inflightFetch = null;
    });
  }
  return inflightFetch;
}

/**
 * Returns version & platform installer metadata without ever exposing any
 * upstream repository URL or source code links.
 */
downloadsRouter.get('/latest', async (_req, res) => {
  try {
    const info = await getLatestReleaseCached();
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=900');
    res.json({
      version: info.version,
      platforms: {
        windows: {
          available: Boolean(info.assets.windows),
          filename: info.assets.windows?.filename || null,
          ext: PLATFORM_EXT.windows,
          url: '/api/downloads/installer/windows',
        },
        macos: {
          available: Boolean(info.assets.macos),
          filename: info.assets.macos?.filename || null,
          ext: PLATFORM_EXT.macos,
          url: '/api/downloads/installer/macos',
        },
        linux: {
          available: Boolean(info.assets.linux),
          filename: info.assets.linux?.filename || null,
          ext: PLATFORM_EXT.linux,
          url: '/api/downloads/installer/linux',
        },
      },
    });
  } catch {
    res.json({
      version: releaseCache?.version || DEFAULT_VERSION,
      platforms: {
        windows: { available: false, filename: null, ext: '.exe', url: '/api/downloads/installer/windows' },
        macos: { available: false, filename: null, ext: '.dmg', url: '/api/downloads/installer/macos' },
        linux: { available: false, filename: null, ext: '.AppImage', url: '/api/downloads/installer/linux' },
      },
    });
  }
});

/**
 * Streams the compiled installer binary directly to the user's browser with
 * Content-Disposition: attachment so users download the app directly and are
 * never redirected to the source repository.
 */
downloadsRouter.get('/installer/:platform', async (req, res) => {
  const platform = String(req.params.platform || '').toLowerCase() as TargetPlatform;
  if (platform !== 'windows' && platform !== 'macos' && platform !== 'linux') {
    res.status(400).json({ error: 'Invalid platform. Expected windows, macos, or linux.' });
    return;
  }

  try {
    const info = await getLatestReleaseCached();
    const asset = info.assets[platform];
    if (!asset?.downloadUrl) {
      res.status(404).json({ error: `Installer for ${platform} is not available right now.` });
      return;
    }

    const upstream = await fetch(asset.downloadUrl, {
      redirect: 'follow',
      headers: {
        Accept: 'application/octet-stream',
        'User-Agent': 'Companion-Server',
        ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
      },
    });

    if (!upstream.ok || !upstream.body) {
      res.status(502).json({ error: 'Unable to fetch installer right now. Please try again shortly.' });
      return;
    }

    const contentLength = upstream.headers.get('content-length');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${asset.filename}"`);
    res.setHeader('Cache-Control', 'private, max-age=300');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
    req.on('close', () => {
      nodeStream.destroy();
    });

    await pipeline(nodeStream, res);
  } catch (err) {
    // Client cancelled download or stream closed cleanly
    if (res.headersSent) {
      res.end();
      return;
    }
    const msg = err instanceof Error ? err.message : 'Download failed.';
    if (/premature close|aborted/i.test(msg)) return;
    res.status(502).json({ error: 'Unable to complete installer download.' });
  }
});
