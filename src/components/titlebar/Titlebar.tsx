import React, { useState } from 'react';
import { Download, Minus, Moon, Search, Square, Sun, X } from 'lucide-react';
import {
  closeDesktopWindow,
  installDownloadedDesktopUpdate,
  isTauriRuntime,
  minimizeDesktopWindow,
  toggleMaximizeDesktopWindow,
  type DesktopPlatform,
  type PendingDesktopUpdate,
} from '../../services/desktop.ts';
import type { ReadingTheme } from '../../types/index.ts';
import './titlebar.css';

interface TitlebarProps {
  platform: DesktopPlatform;
  section: string;
  theme: ReadingTheme;
  modifierKey: '⌘' | 'Ctrl';
  pendingUpdate: PendingDesktopUpdate | null;
  onCycleTheme: () => void;
  onOpenSearch: () => void;
  onOpenUpdatePrompt?: () => void;
}

/**
 * One global titlebar for every platform — a native-feeling 35px fixed
 * overlay bar running parallel to the fixed 35px-wide, full-height
 * activity bar (below md the titlebar spans the full width instead).
 * Content scrolls underneath it; App.tsx adds a 35px spacer.
 *
 * - Left: brand mark + wordmark + current section.
 * - Centre: the ONLY window-drag region on desktop is this empty strip.
 *   Interactive elements are never inside a drag region, so clicking a
 *   button can never drag the window, and the window only moves when the
 *   user deliberately drags empty titlebar space.
 * - Right: search, theme cycle, staged-update button, and — on Windows/
 *   Linux Tauri — native-style caption buttons (46px wide × full 35px bar
 *   height, flush with the top/right edges).
 * - No Sign-in / account controls here: sign-in lives in the activity bar
 *   (desktop) and the island dock (phone); the profile lives there too.
 * - macOS (Tauri): native traffic lights (Overlay titlebar style) are
 *   cleared by left padding; no custom caption buttons are rendered.
 */
export function Titlebar({
  platform,
  section,
  theme,
  modifierKey,
  pendingUpdate,
  onCycleTheme,
  onOpenSearch,
  onOpenUpdatePrompt,
}: TitlebarProps) {
  const [installing, setInstalling] = useState(false);

  const tauri = isTauriRuntime();
  const isMac = platform === 'macos';
  const isNight = theme === 'night';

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
    <header className={`app-titlebar${isMac && tauri ? ' is-mac' : ''}`}>
      <div className="titlebar-left">
        <div className="titlebar-brand">
          <span className="titlebar-mark" aria-hidden="true">
            C
          </span>
          <span className="titlebar-wordmark">Companion</span>
        </div>
        <span className="titlebar-divider" aria-hidden="true" />
        <span className="titlebar-section">{section}</span>
      </div>

      {/* Empty strip: the sole drag region (desktop). Tauri's native drag region
          already handles double-click maximize/restore on Windows, so we must NOT
          attach a second React onDoubleClick handler (which would maximize then
          immediately restore). */}
      <div
        className="titlebar-drag"
        {...(tauri ? { 'data-tauri-drag-region': true as const } : {})}
      />

      <div className="titlebar-actions">
        <button
          type="button"
          className="titlebar-action"
          onClick={onOpenSearch}
          title={`Search & commands (${modifierKey}K)`}
          aria-label="Search and commands"
        >
          <Search aria-hidden="true" />
          <span className="hidden lg:inline">Search</span>
          <kbd className="titlebar-kbd hidden lg:inline">{modifierKey}K</kbd>
        </button>

        <button
          type="button"
          className="titlebar-action"
          onClick={onCycleTheme}
          title={`Reading theme: ${theme}. Click to cycle.`}
          aria-label="Cycle reading theme"
        >
          {isNight ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
        </button>

        {pendingUpdate && (
          <button
            type="button"
            className="titlebar-action"
            onClick={handleInstallClick}
            disabled={installing}
            title={`Companion v${pendingUpdate.version} is ready to install`}
            aria-label={`Install Companion v${pendingUpdate.version}`}
          >
            <Download aria-hidden="true" />
            <span className="hidden xl:inline">
              {installing ? 'Installing…' : `Update v${pendingUpdate.version}`}
            </span>
          </button>
        )}

        {tauri && !isMac && (
          <div className="titlebar-window-controls">
            <button
              type="button"
              aria-label="Minimize window"
              onClick={() => {
                void minimizeDesktopWindow();
              }}
            >
              <Minus aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Maximize or restore window"
              onClick={() => {
                void toggleMaximizeDesktopWindow();
              }}
            >
              <Square aria-hidden="true" />
            </button>
            <button
              type="button"
              className="is-close"
              aria-label="Close window"
              onClick={() => {
                void closeDesktopWindow();
              }}
            >
              <X aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
