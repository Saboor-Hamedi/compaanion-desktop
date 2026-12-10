/**
 * @file src/components/posts/FreeGlimpseModal.tsx
 * True edge-to-edge borderless fullscreen 20-second Free Glimpse theater
 * matching `InteractiveProductPlayer`'s cinema design (floating translucent
 * pills, zero heavy header bar). Enforces countdown + server lock timer and
 * prompts PayPal unlock when the glimpse finishes.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Loader2, Lock, Timer } from 'lucide-react';
import { api } from '../../services/api.ts';
import { resolveApiBaseUrl } from '../../services/desktop.ts';
import type { Post } from '../../types/index.ts';
import { formatPrice } from '../../utils/format.ts';

/** Resolves a relative API render path into an absolute URL for the desktop webview. */
function toAbsoluteApiUrl(pathOrUrl?: string): string | null {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) return pathOrUrl;
  const base = resolveApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
  return base ? `${base}${pathOrUrl}` : pathOrUrl;
}

export interface FreeGlimpseModalProps {
  open: boolean;
  post: Post;
  previewSeconds: number;
  onClose: () => void;
  onUnlock: (post: Post) => void;
}

/**
 * Renders the borderless fullscreen 20-second free playable glimpse overlay.
 */
export function FreeGlimpseModal({
  open,
  post,
  previewSeconds,
  onClose,
  onUnlock,
}: FreeGlimpseModalProps) {
  const [loading, setLoading] = useState(false);
  const [renderUrl, setRenderUrl] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number>(previewSeconds);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState('');
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  /** Requests a fresh single-use preview frame token whenever the modal opens. */
  useEffect(() => {
    if (!open) {
      setRenderUrl(null);
      setEnded(false);
      setError('');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setEnded(false);
    setError('');
    setRenderUrl(null);

    api
      .getPostPreviewGlimpse(post.id)
      .then((res) => {
        if (cancelled) return;
        const absUrl = toAbsoluteApiUrl(res.renderUrl);
        if (!absUrl) throw new Error('Preview URL unavailable.');
        setRenderUrl(absUrl);
        setRemaining(res.previewSeconds || previewSeconds || 20);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to start free preview glimpse.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, post.id, previewSeconds]);

  /** Runs the 1-second countdown and unmounts the iframe when time reaches zero. */
  useEffect(() => {
    if (!open || !renderUrl || ended || remaining <= 0) return;
    const timer = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setEnded(true);
          setRenderUrl(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, renderUrl, ended, remaining]);

  /** Listens for the server-injected `companion:preview-ended` message and Escape key. */
  useEffect(() => {
    if (!open) return;
    const onMessage = (event: MessageEvent) => {
      if (
        frameRef.current &&
        event.source === frameRef.current.contentWindow &&
        event.data &&
        typeof event.data === 'object' &&
        (event.data as { type?: string }).type === 'companion:preview-ended'
      ) {
        setEnded(true);
        setRemaining(0);
        setRenderUrl(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('message', onMessage);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${post.title} — Free Glimpse`}
      className="bento-cinema-enter fixed inset-0 z-[95] h-dvh w-screen overflow-hidden bg-[#07090D] text-white"
    >
      {/* Subtle floating Back pill (top-left, identical to main InteractiveProductPlayer) */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-black/50 px-3 text-xs font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-black/75"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
          <kbd className="ml-0.5 hidden rounded bg-white/15 px-1.5 py-0.5 font-mono text-[9px] text-white/80 sm:inline">
            Esc
          </kbd>
        </button>
      </div>

      {/* Subtle floating Timer + Unlock pills (top-right) */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
        {!ended && !error && (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-black/55 px-3 font-mono text-xs font-semibold tabular-nums text-amber-300 backdrop-blur-md">
            <Timer className="h-3.5 w-3.5" />
            <span>0:{String(Math.max(0, remaining)).padStart(2, '0')}</span>
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            onClose();
            onUnlock(post);
          }}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-white shadow-sm backdrop-blur-md transition-opacity hover:opacity-90"
          style={{ backgroundColor: 'var(--paypal-blue)' }}
        >
          <Lock className="h-3 w-3" />
          <span>Unlock · {formatPrice(post.price)}</span>
        </button>
      </div>

      {/* True Edge-to-Edge Canvas */}
      <div className="relative flex h-full w-full items-center justify-center">
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-white/75">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading {previewSeconds}s free glimpse…</span>
          </div>
        ) : error ? (
          <div className="max-w-sm rounded-[8px] border border-white/10 bg-[#131720] p-6 text-center">
            <p className="text-sm font-semibold text-white">Preview unavailable</p>
            <p className="mt-1.5 text-xs text-white/70">{error}</p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onUnlock(post);
              }}
              className="mt-4 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--paypal-blue)' }}
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Unlock Full Access · {formatPrice(post.price)}</span>
            </button>
          </div>
        ) : ended || !renderUrl ? (
          <div className="max-w-md rounded-[8px] border border-white/10 bg-[#131720] p-7 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-amber-300">
              <Timer className="h-5 w-5" />
            </div>
            <h2 className="font-serif text-lg font-bold text-white">
              Free Glimpse Complete
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/70">
              Unlock <strong>{post.title}</strong> for unlimited play and full downloads with a
              one-time payment of {formatPrice(post.price)}.
            </p>
            <div className="mt-5 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 cursor-pointer items-center rounded-full border border-white/15 px-4 text-xs font-semibold text-white/85 hover:bg-white/10"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onUnlock(post);
                }}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--paypal-blue)' }}
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Unlock · {formatPrice(post.price)}</span>
              </button>
            </div>
          </div>
        ) : (
          <iframe
            ref={frameRef}
            src={renderUrl}
            title={`${post.title} Free Glimpse`}
            sandbox="allow-scripts allow-pointer-lock allow-forms allow-modals"
            className="h-full w-full border-0 bg-[#07090D]"
          />
        )}
      </div>
    </div>,
    document.body
  );
}
