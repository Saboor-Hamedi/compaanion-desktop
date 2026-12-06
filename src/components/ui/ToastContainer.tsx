import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext.tsx';

export function ToastContainer() {
  const { toasts, dismiss } = useNotifications();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-24 z-50 flex w-full max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'error'
            ? AlertCircle
            : Info;
        const iconColor =
          toast.tone === 'success'
            ? 'var(--status-success)'
            : toast.tone === 'error'
            ? 'var(--status-error)'
            : 'var(--accent-brand)';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-3 rounded-lg border p-3.5 shadow-lg"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: iconColor }} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                {toast.title}
              </p>
              {toast.message && (
                <p className="mt-0.5 text-xs leading-snug" style={{ color: 'var(--text-secondary)' }}>
                  {toast.message}
                </p>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
              className="cursor-pointer rounded p-0.5 transition-opacity hover:opacity-70"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
