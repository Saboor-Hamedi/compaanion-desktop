import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ExternalLink,
  Loader2,
  Play,
  RotateCcw,
} from 'lucide-react';
import { api } from '../../services/api.ts';
import { resolveApiBaseUrl } from '../../services/desktop.ts';
import type { Post, ProductAssetAccess, ProductAssetSummary } from '../../types/index.ts';
import { isSafeHttpUrl } from '../../utils/youtube.ts';
import { BentoSelect } from '../ui/BentoSelect.tsx';
import { CoverMedia } from '../ui/CoverMedia.tsx';

function toAbsoluteApiUrl(pathOrUrl?: string): string | null {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) return pathOrUrl;
  const base = resolveApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
  return base ? `${base}${pathOrUrl}` : pathOrUrl;
}

interface InteractiveProductPlayerProps {
  post: Post;
  accentColor: string;
  isHero?: boolean;
  heroOverlay?: React.ReactNode;
  onDownloadsReady?: (downloads: ProductAssetSummary[]) => void;
}

/**
 * Injects a tiny sandbox-safe shim so AI-generated games/animations never crash
 * when touching localStorage inside an opaque-origin sandboxed iframe, and
 * surfaces any script error visibly instead of showing a silent blank frame.
 */
function prepareSandboxedHtml(rawHtml: string): string {
  const shim = `<script>(function(){try{void window.localStorage}catch(_){var m={};var s={getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}}};try{Object.defineProperty(window,'localStorage',{value:s});Object.defineProperty(window,'sessionStorage',{value:s})}catch(__){}}window.addEventListener('error',function(e){if(!document.body||document.body.innerText.trim())return;var d=document.createElement('div');d.style.cssText='font-family:system-ui,sans-serif;padding:16px;color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;margin:16px;font-size:13px;';d.textContent='Interactive module error: '+(e.message||'Script failed to initialize.');document.body.appendChild(d);});})();</script>`;
  if (/<head[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<head([^>]*)>/i, `<head$1>${shim}`);
  }
  if (/<html[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<html([^>]*)>/i, `<html$1><head>${shim}</head>`);
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${shim}</head><body>${rawHtml}</body></html>`;
}

/**
 * Renders entitled interactive HTML5 bundles (Iqra animations, interactive
 * English lessons, mini-games, website previews) inside a strictly sandboxed
 * iframe and exposes on-demand short-lived signed downloads for paid files.
 *
 * Only ever mounted by PostDetailView when `!isLocked`. The server still
 * re-verifies entitlement on every `/access` call.
 */
export function InteractiveProductPlayer({
  post,
  isHero = false,
  heroOverlay,
  onDownloadsReady,
}: InteractiveProductPlayerProps) {
  const [assets, setAssets] = useState<ProductAssetSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeAssetId, setActiveAssetId] = useState<string | null>(null);
  const [loadedAccess, setLoadedAccess] = useState<ProductAssetAccess | null>(null);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [error, setError] = useState('');
  const [cinemaOpen, setCinemaOpen] = useState(false);
  const [cinemaClosing, setCinemaClosing] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const closeTimerRef = useRef<number | null>(null);

  const openCinema = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setCinemaClosing(false);
    setCinemaOpen(true);
  };

  const closeCinema = () => {
    if (!cinemaOpen || cinemaClosing) return;
    setCinemaClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setCinemaOpen(false);
      setCinemaClosing(false);
      closeTimerRef.current = null;
    }, 180);
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Close Cinematic Theater cleanly on Escape with unified smooth exit
  useEffect(() => {
    if (!cinemaOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeCinema();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cinemaOpen, cinemaClosing]);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const bridgeAudioRef = useRef<HTMLAudioElement | null>(null);
  const bridgeUrlRef = useRef<string | null>(null);

  const iframeRenderUrl = toAbsoluteApiUrl(loadedAccess?.renderUrl);

  // Bridge speechSynthesis calls from inside the sandboxed lesson iframe to
  // Companion's Neural Edge TTS endpoint so flashcards & Iqra lessons sound natural.
  useEffect(() => {
    const stopBridgeAudio = () => {
      if (bridgeAudioRef.current) {
        bridgeAudioRef.current.pause();
        bridgeAudioRef.current.src = '';
        bridgeAudioRef.current = null;
      }
      if (bridgeUrlRef.current) {
        URL.revokeObjectURL(bridgeUrlRef.current);
        bridgeUrlRef.current = null;
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (!frameRef.current || event.source !== frameRef.current.contentWindow) return;
      const msg = event.data as {
        type?: string;
        action?: string;
        text?: string;
        lang?: string;
        rate?: number;
      } | null;
      if (!msg || msg.type !== 'companion:tts') return;

      if (msg.action === 'cancel') {
        stopBridgeAudio();
        return;
      }

      if (msg.action === 'speak' && typeof msg.text === 'string' && msg.text.trim()) {
        stopBridgeAudio();
        const savedVoice =
          typeof window !== 'undefined'
            ? (() => {
                try {
                  const v = window.localStorage.getItem('companion_tts_voice');
                  return v && v !== 'auto' ? v : undefined;
                } catch {
                  return undefined;
                }
              })()
            : undefined;
        const base = resolveApiBaseUrl();
        fetch(`${base}/api/tts/speak`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: msg.text.trim().slice(0, 800),
            voice: savedVoice,
            lang: msg.lang || undefined,
            rate: typeof msg.rate === 'number' ? msg.rate : 1,
          }),
        })
          .then((res) => (res.ok ? res.blob() : Promise.reject(new Error('TTS failed'))))
          .then((blob) => {
            stopBridgeAudio();
            const url = URL.createObjectURL(blob);
            bridgeUrlRef.current = url;
            const audio = new Audio(url);
            bridgeAudioRef.current = audio;
            audio.onended = () => stopBridgeAudio();
            void audio.play();
          })
          .catch(() => {
            // Silently ignore if offline
          });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopBridgeAudio();
    };
  }, []);

  const safeGameUrl =
    typeof post.metadata?.gameUrl === 'string' && isSafeHttpUrl(post.metadata.gameUrl)
      ? post.metadata.gameUrl
      : null;

  useEffect(() => {
    let cancelled = false;
    setLoadingList(true);
    setError('');
    setLoadedAccess(null);
    setActiveAssetId(null);

    api
      .listPostAssets(post.id)
      .then((res) => {
        if (cancelled) return;
        setAssets(res.assets);
        const downloads = res.assets.filter(
          (a) =>
            a.assetKind === 'download_zip' ||
            a.assetKind === 'interactive_html' ||
            a.assetKind === 'audio' ||
            a.assetKind === 'image'
        );
        onDownloadsReady?.(res.locked ? [] : downloads);
        const primaryInteractive = res.assets.find(
          (a) => a.assetKind === 'interactive_html' || a.assetKind === 'external_bundle'
        );
        if (primaryInteractive && !res.locked) {
          setActiveAssetId(primaryInteractive.id);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAssets([]);
          onDownloadsReady?.([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });

    return () => {
      cancelled = true;
    };
  }, [post.id]);

  // Mint a fresh single-use frame token ONLY when entering Cinema Theater or restarting
  useEffect(() => {
    if (!cinemaOpen || !activeAssetId) {
      setLoadedAccess(null);
      return;
    }
    let cancelled = false;
    setLoadingAccess(true);
    setError('');

    api
      .getPostAssetAccess(post.id, activeAssetId)
      .then((access) => {
        if (!cancelled) setLoadedAccess(access);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load interactive experience.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingAccess(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cinemaOpen, post.id, activeAssetId, reloadNonce]);

  const interactiveAssets = assets.filter(
    (a) => a.assetKind === 'interactive_html' || a.assetKind === 'external_bundle'
  );

  if (loadingList && !safeGameUrl) return null;
  if (interactiveAssets.length === 0 && !safeGameUrl) {
    return null;
  }

  return (
    <section
      aria-label="Interactive product player and protected downloads"
      className={isHero ? 'space-y-4' : 'mt-6 space-y-4'}
    >
      {/* Pure unobstructed thumbnail stage with subtle hover glide and dead-center Play button */}
      {(interactiveAssets.length > 0 || safeGameUrl) && (
        <div
          className={`group relative overflow-hidden rounded-[5px] ${
            isHero ? 'h-[280px] sm:h-[340px]' : 'h-[220px] sm:h-[260px]'
          }`}
          style={{ backgroundColor: 'var(--bg-muted)' }}
        >
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <CoverMedia
              src={post.coverImage}
              alt={post.title}
              title={post.title}
              category={post.category}
              thumbnailStyle={post.thumbnailStyle}
              hideFallbackTitle
              className="h-full w-full transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
          </div>

          {isHero && heroOverlay}

          <button
            type="button"
            onClick={openCinema}
            aria-label={`Play ${post.title}`}
            title="Play interactive experience"
            className="absolute top-1/2 left-1/2 z-10 inline-flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-transform duration-200 hover:scale-105 hover:bg-black/80 active:scale-95"
          >
            <Play className="ml-0.5 h-6 w-6 fill-current" />
          </button>

          {(interactiveAssets.length > 1 || (safeGameUrl && interactiveAssets.length === 0)) && (
            <div className="absolute right-3 bottom-3 z-10 flex items-center gap-2">
              {interactiveAssets.length > 1 && (
                <BentoSelect
                  ariaLabel="Select interactive module"
                  size="sm"
                  value={activeAssetId || ''}
                  onChange={(next) => setActiveAssetId(next)}
                  options={interactiveAssets.map((a) => ({
                    value: a.id,
                    label: a.label,
                  }))}
                  className="max-w-[190px]"
                />
              )}

              {safeGameUrl && interactiveAssets.length === 0 && (
                <a
                  href={safeGameUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-black/60 px-3 text-xs font-semibold text-white no-underline backdrop-blur-sm transition-colors hover:bg-black/80"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open</span>
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {/* True Edge-to-Edge Full-Screen Borderless Theater (Desktop & Web) */}
      {cinemaOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${post.title} — Interactive Theater`}
            className={`fixed inset-0 z-[95] h-dvh w-screen overflow-hidden bg-[#07090D] ${
              cinemaClosing ? 'bento-cinema-exit' : 'bento-cinema-enter'
            }`}
          >
            {/* Subtle floating Back & Restart pills inside the top-left corner of the fullscreen canvas */}
            <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5">
              <button
                type="button"
                onClick={closeCinema}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-black/45 px-3 text-xs font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-black/70"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
                <kbd className="ml-0.5 hidden rounded bg-white/15 px-1.5 py-0.5 font-mono text-[9px] text-white/80 sm:inline">
                  Esc
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                title="Restart experience"
                aria-label="Restart experience"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/50 text-white/90 backdrop-blur-md transition-colors hover:bg-black/75 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Full-viewport 100% edge-to-edge borderless game/lesson canvas */}
            <div className="relative h-full w-full overflow-hidden bg-[#07090D]">
              {interactiveAssets.length > 0 ? (
                loadingAccess ? (
                  <div className="flex h-full items-center justify-center gap-2 text-xs text-white/70">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading interactive experience…</span>
                  </div>
                ) : loadedAccess?.accessType === 'inline_html' && iframeRenderUrl ? (
                  <iframe
                    ref={frameRef}
                    key={`${loadedAccess.assetId}-${reloadNonce}`}
                    title={loadedAccess.label}
                    src={iframeRenderUrl}
                    allow="autoplay; fullscreen"
                    sandbox="allow-scripts allow-forms allow-pointer-lock"
                    referrerPolicy="no-referrer"
                    className="h-full w-full border-0 bg-white"
                  />
                ) : loadedAccess?.accessType === 'inline_html' && loadedAccess.html ? (
                  <iframe
                    ref={frameRef}
                    key={`${loadedAccess.assetId}-${reloadNonce}`}
                    title={loadedAccess.label}
                    srcDoc={prepareSandboxedHtml(loadedAccess.html)}
                    allow="autoplay; fullscreen"
                    sandbox="allow-scripts allow-forms allow-pointer-lock"
                    referrerPolicy="no-referrer"
                    className="h-full w-full border-0 bg-white"
                  />
                ) : loadedAccess?.accessType === 'signed_url' && loadedAccess.url ? (
                  <iframe
                    ref={frameRef}
                    key={`${loadedAccess.assetId}-${reloadNonce}`}
                    title={loadedAccess.label}
                    src={loadedAccess.url}
                    allow="autoplay; fullscreen"
                    sandbox="allow-scripts allow-forms allow-pointer-lock"
                    referrerPolicy="no-referrer"
                    className="h-full w-full border-0 bg-white"
                  />
                ) : null
              ) : safeGameUrl ? (
                <iframe
                  key={`ext-${reloadNonce}`}
                  title={post.title}
                  src={safeGameUrl}
                  allow="autoplay; fullscreen"
                  sandbox="allow-scripts allow-forms allow-pointer-lock"
                  referrerPolicy="no-referrer"
                  className="h-full w-full border-0 bg-white"
                />
              ) : null}
            </div>
          </div>,
          document.body
        )}

      {error && (
        <p className="text-xs font-medium" style={{ color: 'var(--status-error)' }}>
          {error}
        </p>
      )}
    </section>
  );
}
