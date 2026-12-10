import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext.tsx';

export function ToastContainer() {
  const { toasts, dismiss } = useNotifications();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed top-10 right-3 z-[80] flex w-full max-w-[270px] flex-col gap-1.5"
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
            className="pointer-events-auto flex items-start gap-2 rounded-[6px] border px-2.5 py-2 shadow-md"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: iconColor }} />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>
                {toast.title}
              </p>
              {toast.message && (
                <p className="mt-0.5 text-[10.5px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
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
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
