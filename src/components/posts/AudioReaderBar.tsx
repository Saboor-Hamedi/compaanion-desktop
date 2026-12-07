import React from 'react';
import { Headphones, Loader2, Pause, Play, Square } from 'lucide-react';
import { usePostAudio } from '../../hooks/usePostAudio.ts';

interface AudioReaderBarProps {
  title: string;
  content: string;
}

/**
 * Clean single-voice Neural Audio Reader with accurate real-time 0% -> 100% progress.
 */
export function AudioReaderBar({ title, content }: AudioReaderBarProps) {
  const {
    supported,
    status,
    speed,
    progress,
    estimatedMinutes,
    speechLang,
    togglePlay,
    stop,
    cycleSpeed,
  } = usePostAudio(title, content);

  if (!supported) {
    return null;
  }

  const isPlaying = status === 'playing';
  const isLoading = status === 'loading';
  const isActive = status === 'playing' || status === 'paused' || status === 'loading';

  return (
    <div className="bento-tile my-6 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause audio narration' : 'Listen to article'}
            className="bento-btn-primary h-9 w-9 cursor-pointer rounded-[5px] p-0"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4 translate-x-0.5" />
            )}
          </button>

          <div>
            <div className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              <Headphones className="h-3.5 w-3.5" style={{ color: 'var(--accent-brand)' }} />
              <span>
                {isLoading
                  ? 'Preparing voice…'
                  : isPlaying
                  ? 'Listening'
                  : status === 'paused'
                  ? 'Paused'
                  : 'Listen to edition'}
              </span>
            </div>
            <p className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {estimatedMinutes} min · {speechLang} · {speed.toFixed(2).replace(/\.00$/, '.0')}x
              {isActive ? ` · ${Math.round(progress)}%` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={cycleSpeed}
            className="bento-btn-soft h-8 cursor-pointer rounded-[5px] px-2.5 font-mono text-xs tabular-nums"
          >
            {speed}x
          </button>
          {isActive && (
            <button
              type="button"
              onClick={stop}
              aria-label="Stop narration"
              className="bento-btn-soft h-8 w-8 cursor-pointer rounded-[5px] p-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Square className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {isActive && (
        <div
          className="mt-3 h-1 w-full overflow-hidden rounded-full"
          style={{ backgroundColor: 'var(--bg-muted)' }}
        >
          <div
            className="h-full transition-[width] duration-200 ease-linear"
            style={{
              width: `${progress}%`,
              backgroundColor: 'var(--accent-brand)',
            }}
          />
        </div>
      )}
    </div>
  );
}
