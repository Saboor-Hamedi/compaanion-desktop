import React from 'react';
import { Headphones, Loader2, Pause, Play, Square } from 'lucide-react';
import { usePostAudio } from '../../hooks/usePostAudio.ts';
import { BentoSelect } from '../ui/BentoSelect.tsx';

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
    <div className="bento-tile my-6 px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause audio narration' : 'Listen with neural voice'}
            className="bento-btn-primary h-10 w-10 cursor-pointer p-0"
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
          <BentoSelect
            ariaLabel="Select neural voice"
            size="sm"
            value={voice}
            onChange={(next) => setVoice(next)}
            options={voices.map((v) => ({
              value: v.id,
              label: v.label,
            }))}
            align="right"
            className="max-w-[200px]"
          />

          <button
            type="button"
            onClick={cycleSpeed}
            className="bento-btn-soft cursor-pointer px-3 py-1.5 font-mono text-xs tabular-nums"
          >
            {speed}x
          </button>
          {isActive && (
            <button
              type="button"
              onClick={stop}
              aria-label="Stop narration"
              className="bento-btn-soft h-8 w-8 cursor-pointer p-0"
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
