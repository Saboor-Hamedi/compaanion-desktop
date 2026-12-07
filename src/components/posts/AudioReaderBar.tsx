import React from 'react';
import { Loader2, Pause, Square, Volume2 } from 'lucide-react';
import { usePostAudio } from '../../hooks/usePostAudio.ts';

interface AudioReaderBarProps {
  title: string;
  content: string;
}

/**
 * Compact icon-only Neural Audio Speaker button for the post action bar.
 * Stays a single sleek speaker icon when idle; expands inline speed, stop,
 * and accurate real-time percentage only while actively playing or paused.
 */
export function AudioReaderBar({ title, content }: AudioReaderBarProps) {
  const {
    supported,
    status,
    speed,
    progress,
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
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={togglePlay}
        title={isPlaying ? 'Pause narration' : 'Listen to post'}
        aria-label={isPlaying ? 'Pause narration' : 'Listen to post'}
        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--bg-muted)]"
        style={{
          backgroundColor: isActive ? 'var(--tint-accent-bg)' : 'transparent',
          color: isActive ? 'var(--accent-brand)' : 'var(--text-secondary)',
        }}
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : isPlaying ? (
          <Pause className="h-4 w-4" />
        ) : (
          <Volume2 className="h-4 w-4" />
        )}
      </button>

      {isActive && (
        <div
          className="inline-flex h-8 items-center gap-1.5 rounded-[5px] px-2 text-[11px]"
          style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-primary)' }}
        >
          <span className="font-mono tabular-nums" style={{ color: 'var(--accent-brand)' }}>
            {Math.round(progress)}%
          </span>
          <button
            type="button"
            onClick={cycleSpeed}
            title="Change playback speed"
            className="cursor-pointer font-mono font-semibold hover:opacity-75"
          >
            {speed}x
          </button>
          <button
            type="button"
            onClick={stop}
            title="Stop narration"
            aria-label="Stop narration"
            className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:opacity-75"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Square className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}
