import React, { useState } from 'react';
import { Download, Minus, Square, X } from 'lucide-react';
import {
  closeDesktopWindow,
  installDownloadedDesktopUpdate,
  isTauriRuntime,
  minimizeDesktopWindow,
  toggleMaximizeDesktopWindow,
  type DesktopPlatform,
  type PendingDesktopUpdate,
} from '../../services/desktop.ts';

interface DesktopTitleBarProps {
  platform: DesktopPlatform;
  title?: string;
  pendingUpdate: PendingDesktopUpdate | null;
  onOpenUpdatePrompt?: () => void;
}

/**
 * Unified cross-platform Tauri 2.0 desktop titlebar:
 * - macOS (M1–latest & Intel): Overlay titlebar clearing native traffic lights on the left,
 *   centered title, and the Update button right on the titlebar when ready.
 * - Windows & Linux: Unified frameless titlebar with drag region, Update button directly on
 *   the titlebar when ready, and crisp Minimize / Maximize / Close controls on the right.
 * - Web browsers: Renders nothing so the 3-zone Top Bar stays completely clean.
 */
export function DesktopTitleBar({
  platform,
  title,
  pendingUpdate,
  onOpenUpdatePrompt,
}: DesktopTitleBarProps) {
  const [installing, setInstalling] = useState(false);

  if (!isTauriRuntime()) {
    return null;
  }

  const isMac = platform === 'macos';

  const handleInstallClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!pendingUpdate || installing) return;
    if (onOpenUpdatePrompt) {
      onOpenUpdatePrompt();
      return;
    }
    setInstalling(true);
    try {
      await installDownloadedDesktopUpdate(pendingUpdate.filePath);
    } catch {
      setInstalling(false);
    }
  };

  return (
    <div
      data-tauri-drag-region
      onDoubleClick={() => {
        void toggleMaximizeDesktopWindow();
      }}
      className={`sticky top-0 z-50 flex h-9 w-full select-none items-center justify-between border-b text-xs font-medium ${
        isMac ? 'pl-20 pr-3' : 'pl-3 pr-0'
      }`}
      style={{
        backgroundColor: 'var(--bg-canvas)',
        borderColor: 'var(--border-hairline)',
        color: 'var(--text-secondary)',
      }}
    >
      {/* Left title (Windows/Linux) or spacer (macOS) */}
      <div
        data-tauri-drag-region
        className="flex min-w-0 flex-1 items-center gap-2"
      >
        {!isMac && (
          <span
            data-tauri-drag-region
            className="truncate font-serif text-xs font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            {title || 'Companion'}
          </span>
        )}
      </div>

      {/* Centered title on macOS */}
      {isMac && (
        <span
          data-tauri-drag-region
          className="max-w-md truncate text-center font-medium"
          style={{ color: 'var(--text-secondary)' }}
        >
          {title || 'Companion'}
        </span>
      )}

      {/* Right actions: Update button on the titlebar + Windows/Linux window controls */}
      <div className="flex flex-1 items-center justify-end gap-2">
        {pendingUpdate && (
          <button
            type="button"
            onClick={handleInstallClick}
            disabled={installing}
            title={`Companion v${pendingUpdate.version} is downloaded and ready to install`}
            className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded px-2.5 text-[11px] font-semibold whitespace-nowrap transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{
              backgroundColor: 'var(--accent-brand)',
              color: '#FFFFFF',
            }}
          >
            <Download className="h-3 w-3 shrink-0" />
            <span>
              {installing ? 'Installing…' : `Install Update v${pendingUpdate.version}`}
            </span>
          </button>
        )}

        {!isMac && (
          <div className="ml-1 flex h-9 items-center">
            <button
              type="button"
              aria-label="Minimize window"
              onClick={() => {
                void minimizeDesktopWindow();
              }}
              className="inline-flex h-9 w-11 cursor-pointer items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Maximize or restore window"
              onClick={() => {
                void toggleMaximizeDesktopWindow();
              }}
              className="inline-flex h-9 w-11 cursor-pointer items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Square className="h-3 w-3" />
            </button>
            <button
              type="button"
              aria-label="Close window"
              onClick={() => {
                void closeDesktopWindow();
              }}
              className="inline-flex h-9 w-11 cursor-pointer items-center justify-center transition-colors hover:bg-[#C83E37] hover:text-white"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
