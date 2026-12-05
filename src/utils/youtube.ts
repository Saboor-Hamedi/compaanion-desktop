const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const FALLBACK_MARKER_REGEX = /\n*<!--\s*youtube:([a-zA-Z0-9_-]{11})\s*-->\s*$/;

export function extractYouTubeId(input?: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (YOUTUBE_ID_REGEX.test(trimmed)) return trimmed;

  try {
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(normalized);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && YOUTUBE_ID_REGEX.test(id) ? id : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const vParam = parsed.searchParams.get('v');
      if (vParam && YOUTUBE_ID_REGEX.test(vParam)) return vParam;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (
        (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'v') &&
        parts[1] &&
        YOUTUBE_ID_REGEX.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function normalizeYouTubeUrl(input?: string | null): string | null {
  const id = extractYouTubeId(input);
  return id ? `https://www.youtube.com/watch?v=${id}` : null;
}

export function getYouTubeEmbedUrl(videoId: string, autoplay = false): string {
  const base = `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`;
  return autoplay ? `${base}&autoplay=1` : base;
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}

export function attachYouTubeFallback(content: string, youtubeUrl?: string | null): string {
  const cleaned = stripYouTubeFallback(content).content;
  const id = extractYouTubeId(youtubeUrl);
  if (!id) return cleaned;
  return `${cleaned}\n\n<!-- youtube:${id} -->`;
}

export function stripYouTubeFallback(content: string): { content: string; youtubeUrl?: string } {
  if (!content) return { content: '' };
  const match = content.match(FALLBACK_MARKER_REGEX);
  if (!match) return { content };
  return {
    content: content.replace(FALLBACK_MARKER_REGEX, '').trimEnd(),
    youtubeUrl: `https://www.youtube.com/watch?v=${match[1]}`,
  };
}

/**
 * Strictly validates image URLs: allows root-relative /src/assets/ paths,
 * http(s) URLs, or base64 raster data URIs. Blocks javascript: and SVG/HTML payloads.
 */
export function normalizeImageUrl(input?: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^\/src\/assets\/[a-zA-Z0-9._/-]+$/.test(trimmed)) {
    return trimmed;
  }

  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isSafeHttpUrl(input?: string | null): boolean {
  if (!input) return false;
  try {
    const parsed = new URL(input.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
