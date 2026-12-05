import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import {
  installDownloadedDesktopUpdate,
  type PendingDesktopUpdate,
} from '../../services/desktop.ts';

interface UpdatePromptModalProps {
  update: PendingDesktopUpdate | null;
  onDismiss: () => void;
}

/**
 * VS Code-style desktop update installation prompt.
 * Only shown inside Tauri 2.0 desktop when an update has already been
 * downloaded silently in the background and is ready to install.
 */
export function UpdatePromptModal({ update, onDismiss }: UpdatePromptModalProps) {
  const [installing, setInstalling] = useState(false);
  const [error, setError] = useState('');

  if (!update) return null;

  const handleInstall = async () => {
    setInstalling(true);
    setError('');
    try {
      await installDownloadedDesktopUpdate(update.filePath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch installer.');
      setInstalling(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-ready-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(12, 14, 18, 0.56)' }}
      onClick={onDismiss}
    >
      <div
        className="w-full max-w-md rounded-xl border p-6 shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p
              className="font-mono text-xs font-medium"
              style={{ color: 'var(--accent-brand)' }}
            >
              Update ready · v{update.currentVersion} → v{update.version}
            </p>
            <h2
              id="update-ready-title"
              className="mt-1 font-serif text-2xl font-semibold tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              Install Companion v{update.version}
            </h2>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss update prompt"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md hover:opacity-75"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p
          className="mt-3 text-sm leading-relaxed"
          style={{ color: 'var(--text-secondary)' }}
        >
          The new version was downloaded silently in the background. Click Install &amp; Restart to launch the guided installer without interruption.
        </p>

        {update.notes && (
          <div
            className="mt-4 max-h-36 overflow-y-auto rounded-lg border p-3 text-xs leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            {update.notes}
          </div>
        )}

        {error && (
          <p className="mt-3 text-xs font-medium" style={{ color: 'var(--status-error)' }}>
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onDismiss}
            disabled={installing}
            className="cursor-pointer rounded-md border px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-80"
            style={{
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            Later
          </button>
          <button
            type="button"
            onClick={handleInstall}
            disabled={installing}
            className="inline-flex cursor-pointer items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--text-inverse)',
            }}
          >
            <Download className="h-3.5 w-3.5" />
            <span>{installing ? 'Launching Installer…' : 'Install & Restart'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
