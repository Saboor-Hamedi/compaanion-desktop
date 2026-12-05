import React, { useState } from 'react';
import { Play } from 'lucide-react';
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

export function YouTubeEmbed({ url, title = 'Embedded video' }: YouTubeEmbedProps) {
  const { preferences } = useTheme();
  const videoId = extractYouTubeId(url);
  const [activated, setActivated] = useState(
    () => preferences.autoplayMedia && !preferences.dataSaver
  );

  if (!videoId) return null;

  return (
    <figure className="my-8">
      <div
        className="relative aspect-video w-full overflow-hidden rounded-lg border"
        style={{
          borderColor: 'var(--border-hairline)',
          backgroundColor: 'var(--bg-muted)',
        }}
      >
        {activated ? (
          <iframe
            src={getYouTubeEmbedUrl(videoId, false)}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={() => setActivated(true)}
            className="group relative flex h-full w-full cursor-pointer items-center justify-center"
          >
            {!preferences.dataSaver && (
              <img
                src={getYouTubeThumbnailUrl(videoId)}
                alt={`Video preview for ${title}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover opacity-85 transition-opacity group-hover:opacity-100"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
            <div className="relative z-10 flex flex-col items-center gap-2 text-white">
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-black/75 transition-transform group-hover:scale-105">
                <Play className="h-6 w-6 translate-x-0.5 fill-white" />
              </span>
              <span className="text-xs font-semibold tracking-wide">
                Play companion video
              </span>
            </div>
          </button>
        )}
      </div>
      <figcaption
        className="mt-2 font-serif text-xs italic"
        style={{ color: 'var(--text-secondary)' }}
      >
        Companion video lecture — YouTube ({videoId})
      </figcaption>
    </figure>
  );
}
