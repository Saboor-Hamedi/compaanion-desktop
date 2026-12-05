import React from 'react';
import { Headphones, Pause, Play, Square } from 'lucide-react';
import { usePostAudio } from '../../hooks/usePostAudio.ts';

interface AudioReaderBarProps {
  title: string;
  content: string;
}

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
  const isActive = status === 'playing' || status === 'paused';

  return (
    <div
      className="my-6 rounded-lg border px-4 py-3"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause audio narration' : 'Listen to article'}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--text-inverse)',
            }}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-0.5" />}
          </button>

          <div>
            <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              <Headphones className="h-3.5 w-3.5" style={{ color: 'var(--accent-brand)' }} />
              <span>{isPlaying ? 'Listening to essay' : status === 'paused' ? 'Narration paused' : 'Listen to this essay'}</span>
            </div>
            <p className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {estimatedMinutes} min audio · {speechLang} · {speed.toFixed(2).replace(/\.00$/, '.0')}x
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cycleSpeed}
            className="cursor-pointer rounded-md border px-3 py-1.5 font-mono text-xs font-medium tabular-nums transition-opacity hover:opacity-80"
            style={{
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            {speed}x
          </button>
          {isActive && (
            <button
              type="button"
              onClick={stop}
              aria-label="Stop narration"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border transition-opacity hover:opacity-80"
              style={{
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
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
            className="h-full transition-all duration-200"
            style={{
              width: `${Math.max(4, progress)}%`,
              backgroundColor: 'var(--accent-brand)',
            }}
          />
        </div>
      )}
    </div>
  );
}
