/**
 * @file src/components/posts/studio/LivePreviewPane.tsx
 * Live sandboxed preview & playable game theater for Companion Code Studio.
 * Uses Blob URLs for cross-platform macOS/Linux/Windows Tauri compatibility
 * and clean hairline ghost controls with zero visual clutter.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Camera,
  Code2,
  Maximize2,
  Monitor,
  PanelRightOpen,
  Play,
  RotateCcw,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';

export interface StudioConsoleEntry {
  id: number;
  level: 'log' | 'warn' | 'error';
  message: string;
}

export interface LivePreviewPaneProps {
  title: string;
  hasCode: boolean;
  previewUrl: string;
  runNonce: number;
  dirtySinceRun: boolean;
  viewport: 'desktop' | 'mobile';
  fullscreenPlay: boolean;
  consoleOpen: boolean;
  consoleEntries: StudioConsoleEntry[];
  errorCount: number;
  frameRef: React.RefObject<HTMLIFrameElement | null>;
  fullscreenFrameRef: React.RefObject<HTMLIFrameElement | null>;
  onRunPreview: () => void;
  onRestart: () => void;
  onChangeViewport: (next: 'desktop' | 'mobile') => void;
  onToggleFullscreen: (open: boolean) => void;
  onToggleConsole: () => void;
  onClearConsole: () => void;
  onCaptureCover: () => void;
  onClose?: () => void;
  onReopenCode?: () => void;
  onReopenAgent?: () => void;
  isResizing?: boolean;
}

/**
 * Renders the live preview frame, quiet toolbar, console drawer, and
 * full-screen play overlay. Strictly clipped with `min-h-0 overflow-hidden`.
 */
export function LivePreviewPane({
  title,
  hasCode,
  previewUrl,
  runNonce,
  dirtySinceRun,
  viewport,
  fullscreenPlay,
  consoleOpen,
  consoleEntries,
  errorCount,
  frameRef,
  fullscreenFrameRef,
  onRunPreview,
  onRestart,
  onChangeViewport,
  onToggleFullscreen,
  onToggleConsole,
  onClearConsole,
  onCaptureCover,
  onClose,
  onReopenCode,
  onReopenAgent,
  isResizing = false,
}: LivePreviewPaneProps) {
  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      {/* Quiet Preview Bar */}
      <div
        className="flex h-9 shrink-0 items-center justify-between gap-2 border-b px-2.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex items-center gap-1.5">
          {onReopenCode && (
            <button
              type="button"
              onClick={onReopenCode}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors hover:bg-[var(--bg-muted)]"
              style={{ color: 'var(--text-secondary)' }}
              title="Show code editor"
            >
              <Code2 className="h-3 w-3" />
              <span>Code</span>
            </button>
          )}
          <button
            type="button"
            disabled={!hasCode}
            onClick={onRunPreview}
            className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-[5px] px-2.5 text-[11px] font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--text-inverse)',
            }}
            title="Compile and run live preview (Ctrl/Cmd+Enter)"
          >
            <Play className="h-3 w-3 fill-current" />
            <span>{previewUrl ? (dirtySinceRun ? 'Recompile' : 'Run') : 'Run Preview'}</span>
          </button>

          {previewUrl && (
            <button
              type="button"
              onClick={() => onToggleFullscreen(true)}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors hover:bg-[var(--bg-muted)]"
              style={{ color: 'var(--text-secondary)' }}
              title="Play fullscreen"
            >
              <Maximize2 className="h-3 w-3" />
              <span className="hidden sm:inline">Fullscreen</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeViewport(viewport === 'desktop' ? 'mobile' : 'desktop')}
            aria-label="Toggle desktop or mobile viewport"
            title={viewport === 'desktop' ? 'Switch to mobile preview' : 'Switch to desktop preview'}
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--bg-muted)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            {viewport === 'desktop' ? (
              <Monitor className="h-3.5 w-3.5" />
            ) : (
              <Smartphone className="h-3.5 w-3.5" />
            )}
          </button>

          {previewUrl && (
            <button
              type="button"
              onClick={onCaptureCover}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--bg-muted)]"
              style={{ color: 'var(--text-secondary)' }}
              title="Capture running frame as post cover"
              aria-label="Capture cover snapshot"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleConsole}
            className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] px-1.5 font-mono text-[10px] font-medium transition-colors hover:bg-[var(--bg-muted)]"
            style={{
              color: errorCount > 0 ? 'var(--status-error)' : 'var(--text-secondary)',
            }}
            title="Toggle console"
          >
            <Terminal className="h-3 w-3" />
            <span>{consoleEntries.length}</span>
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--bg-muted)]"
              style={{ color: 'var(--text-secondary)' }}
              title="Close live preview"
              aria-label="Close live preview"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          {onReopenAgent && (
            <button
              type="button"
              onClick={onReopenAgent}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors hover:bg-[var(--bg-muted)]"
              style={{ color: 'var(--text-secondary)' }}
              title="Show AI Agent"
            >
              <PanelRightOpen className="h-3.5 w-3.5" />
              <span>Agent</span>
            </button>
          )}
        </div>
      </div>

      {/* Sandboxed Blob Preview Canvas */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-2.5">
        {previewUrl ? (
          <iframe
            key={runNonce}
            ref={frameRef}
            title="Live Code Studio Preview"
            sandbox="allow-scripts allow-pointer-lock allow-forms allow-modals"
            src={previewUrl}
            className={`h-full rounded-[6px] border bg-[#07090D] transition-all ${
              isResizing ? 'pointer-events-none' : ''
            }`}
            style={{
              width: viewport === 'mobile' ? '390px' : '100%',
              maxWidth: '100%',
              borderColor: 'var(--border-hairline)',
            }}
          />
        ) : (
          <div className="max-w-xs text-center">
            <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
              Live Preview
            </p>
            <p className="mt-1 text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {hasCode
                ? 'Press Run Preview (or Ctrl/Cmd+Enter) to compile and play.'
                : 'Ask the Agent to build a game or website, or write code on the left.'}
            </p>
            {hasCode && (
              <button
                type="button"
                onClick={onRunPreview}
                className="mt-3 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[5px] px-3 text-xs font-semibold transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--accent-ink)',
                  color: 'var(--text-inverse)',
                }}
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Run Preview</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Console Output */}
      {consoleOpen && (
        <div
          className="max-h-32 shrink-0 overflow-y-auto border-t px-3 py-2 font-mono text-[11px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div
            className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span>Console</span>
            <button type="button" onClick={onClearConsole} className="cursor-pointer hover:underline">
              Clear
            </button>
          </div>
          {consoleEntries.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)' }}>No output.</div>
          ) : (
            <div className="space-y-0.5">
              {consoleEntries.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    color:
                      entry.level === 'error'
                        ? 'var(--status-error)'
                        : entry.level === 'warn'
                        ? 'var(--tint-amber-fg)'
                        : 'var(--text-primary)',
                  }}
                >
                  [{entry.level}] {entry.message}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* True Edge-to-Edge Fullscreen Play Portal (escapes parent transform) */}
      {fullscreenPlay &&
        previewUrl &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${title || 'Live Preview'} — Fullscreen`}
            className="bento-cinema-enter fixed inset-0 z-[95] h-dvh w-screen overflow-hidden bg-[#07090D]"
          >
            <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onToggleFullscreen(false)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-black/55 px-3 text-xs font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-black/80"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Exit</span>
                <kbd className="ml-0.5 hidden rounded bg-white/15 px-1.5 py-0.5 font-mono text-[9px] text-white/80 sm:inline">
                  Esc
                </kbd>
              </button>
              <button
                type="button"
                onClick={onRestart}
                title="Restart"
                aria-label="Restart"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white/90 backdrop-blur-md transition-colors hover:bg-black/80"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onCaptureCover}
                title="Capture cover snapshot"
                aria-label="Capture cover snapshot"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white/90 backdrop-blur-md transition-colors hover:bg-black/80"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
            </div>
            <iframe
              key={`fs-${runNonce}`}
              ref={fullscreenFrameRef}
              title="Fullscreen Live Game Preview"
              sandbox="allow-scripts allow-pointer-lock allow-forms allow-modals"
              src={previewUrl}
              className="h-full w-full border-0 bg-[#07090D]"
            />
          </div>,
          document.body
        )}
    </div>
  );
}
