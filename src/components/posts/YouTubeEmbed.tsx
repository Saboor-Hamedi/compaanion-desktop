import React, { useState } from 'react';
import { ExternalLink, Play, Video } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.tsx';
import {
  extractYouTubeId,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
} from '../../utils/youtube.ts';

interface YouTubeEmbedProps {
  url?: string | null;
  title?: string;
}

/**
 * Robust, clean 5px-radius YouTube video player:
 * - Zero-lag thumbnail preview with automatic hqdefault fallback
 * - One-click privacy-enhanced autoplay embed
 * - Always includes a direct YouTube fallback link if embedding is restricted
 */
export function YouTubeEmbed({ url, title = 'Companion video' }: YouTubeEmbedProps) {
  const { preferences } = useTheme();
  const videoId = extractYouTubeId(url);
  const [activated, setActivated] = useState(
    () => preferences.autoplayMedia && !preferences.dataSaver
  );
  const [thumbSrc, setThumbSrc] = useState(() =>
    videoId ? `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg` : ''
  );

  if (!videoId) return null;

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;

  return (
    <figure className="my-7 overflow-hidden rounded-[5px]" style={{ backgroundColor: 'var(--bg-surface)' }}>
      <div
        className="relative aspect-video w-full overflow-hidden rounded-t-[5px]"
        style={{ backgroundColor: '#0B0D12' }}
      >
        {activated ? (
          <iframe
            src={getYouTubeEmbedUrl(videoId, true)}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            className="h-full w-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={() => setActivated(true)}
            aria-label={`Play ${title}`}
            className="group relative flex h-full w-full cursor-pointer items-center justify-center"
          >
            {!preferences.dataSaver && (
              <img
                src={thumbSrc || getYouTubeThumbnailUrl(videoId)}
                alt={`Video preview for ${title}`}
                referrerPolicy="no-referrer"
                onError={() => {
                  const fallback = getYouTubeThumbnailUrl(videoId);
                  if (thumbSrc !== fallback) setThumbSrc(fallback);
                }}
                className="h-full w-full object-cover opacity-90 transition-transform duration-500 ease-out group-hover:scale-[1.02] group-hover:opacity-100"
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/15" />

            <div className="relative z-10 flex flex-col items-center gap-2.5 text-white">
              <span
                className="inline-flex h-14 w-14 items-center justify-center rounded-full shadow-lg transition-transform duration-200 group-hover:scale-105"
                style={{ backgroundColor: 'var(--accent-brand)' }}
              >
                <Play className="h-6 w-6 translate-x-0.5 fill-white text-white" />
              </span>
              <span className="rounded-full bg-black/55 px-3 py-1 text-[11px] font-semibold tracking-wide backdrop-blur-md">
                Play Video
              </span>
            </div>
          </button>
        )}
      </div>

      <figcaption
        className="flex items-center justify-between gap-3 border-t px-3.5 py-2 text-xs"
        style={{
          borderColor: 'var(--border-hairline)',
          backgroundColor: 'var(--bg-muted)',
          color: 'var(--text-secondary)',
        }}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium">
          <Video className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent-brand)' }} />
          <span className="truncate">{title}</span>
        </span>
        <a
          href={watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 font-semibold hover:underline"
          style={{ color: 'var(--text-primary)' }}
        >
          <span>YouTube</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </figcaption>
    </figure>
  );
}
