import React, { useState } from 'react';
import { BookOpen, Image as ImageIcon } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.tsx';
import { getThumbnailGradient } from '../../utils/posts.ts';

interface CoverMediaProps {
  src?: string | null;
  alt: string;
  title: string;
  category?: string;
  thumbnailStyle?: string;
  className?: string;
  hideFallbackTitle?: boolean;
}

export function CoverMedia({
  src,
  alt,
  title,
  category,
  thumbnailStyle,
  className = 'aspect-[4/3] w-full',
  hideFallbackTitle = false,
}: CoverMediaProps) {
  const { preferences } = useTheme();
  const [failed, setFailed] = useState(false);
  const [loadedInDataSaver, setLoadedInDataSaver] = useState(false);

  const hasValidSrc = Boolean(src && !failed);
  const deferredByDataSaver = hasValidSrc && preferences.dataSaver && !loadedInDataSaver;

  if (deferredByDataSaver) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center gap-2 overflow-hidden border ${className}`}
        style={{
          backgroundColor: 'var(--bg-muted)',
          borderColor: 'var(--border-hairline)',
          color: 'var(--text-secondary)',
        }}
      >
        <ImageIcon className="h-6 w-6 opacity-60" />
        <span className="text-xs font-medium">Data Saver active</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setLoadedInDataSaver(true);
          }}
          className="cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors hover:opacity-80"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-primary)',
          }}
        >
          Load cover image
        </button>
      </div>
    );
  }

  if (hasValidSrc && src) {
    return (
      <div className={`relative overflow-hidden ${className}`} style={{ backgroundColor: 'var(--bg-muted)' }}>
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
      </div>
    );
  }

  const gradient = getThumbnailGradient(thumbnailStyle);
  if (hideFallbackTitle) {
    return (
      <div
        aria-hidden="true"
        className={`relative overflow-hidden bg-gradient-to-br ${gradient} ${className}`}
      />
    );
  }
  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden bg-gradient-to-br p-6 text-white ${gradient} ${className}`}
    >
      <div className="flex items-center justify-between opacity-75">
        <span className="font-mono text-[11px] tracking-wider">
          {category || 'Companion Edition'}
        </span>
        <BookOpen className="h-4 w-4" />
      </div>
      <p className="line-clamp-3 font-serif text-lg font-medium leading-snug text-white/95">
        {title}
      </p>
    </div>
  );
}
