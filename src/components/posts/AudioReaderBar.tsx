import React from 'react';
import { Headphones, Loader2, Pause, Play, Square } from 'lucide-react';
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
    voice,
    setVoice,
    voices,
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
            aria-label={isPlaying ? 'Pause audio narration' : 'Listen with neural voice'}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--text-inverse)',
            }}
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
            <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              <Headphones className="h-3.5 w-3.5" style={{ color: 'var(--accent-brand)' }} />
              <span>
                {isLoading
                  ? 'Preparing neural voice…'
                  : isPlaying
                  ? 'Listening with Neural Voice'
                  : status === 'paused'
                  ? 'Narration paused'
                  : 'Listen with Neural Voice'}
              </span>
            </div>
            <p className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {estimatedMinutes} min audio · {speechLang} · {speed.toFixed(2).replace(/\.00$/, '.0')}x
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select neural voice"
            value={voice}
            onChange={(e) => setVoice(e.target.value)}
            className="cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium outline-none"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            {voices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>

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
