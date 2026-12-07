import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileArchive,
  Headphones,
  Loader2,
  Maximize2,
  Minimize2,
  PlayCircle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext.tsx';
import { api } from '../../services/api.ts';
import { isTauriRuntime, openExternalLink, resolveApiBaseUrl } from '../../services/desktop.ts';
import type { Post, ProductAssetAccess, ProductAssetSummary } from '../../types/index.ts';
import { isSafeHttpUrl } from '../../utils/youtube.ts';
import { BentoSelect } from '../ui/BentoSelect.tsx';

function toAbsoluteApiUrl(pathOrUrl?: string): string | null {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) return pathOrUrl;
  const base = resolveApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
  return base ? `${base}${pathOrUrl}` : pathOrUrl;
}

interface InteractiveProductPlayerProps {
  post: Post;
  accentColor: string;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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
  accentColor,
}: InteractiveProductPlayerProps) {
  const { notify } = useNotifications();
  const [assets, setAssets] = useState<ProductAssetSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeAssetId, setActiveAssetId] = useState<string | null>(null);
  const [loadedAccess, setLoadedAccess] = useState<ProductAssetAccess | null>(null);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [showExternalEmbed, setShowExternalEmbed] = useState(false);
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
        const primaryInteractive = res.assets.find(
          (a) => a.assetKind === 'interactive_html' || a.assetKind === 'external_bundle'
        );
        if (primaryInteractive && !res.locked) {
          setActiveAssetId(primaryInteractive.id);
        }
      })
      .catch(() => {
        if (!cancelled) setAssets([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });

    return () => {
      cancelled = true;
    };
  }, [post.id]);

  useEffect(() => {
    if (!activeAssetId) {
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
  }, [post.id, activeAssetId, reloadNonce]);

  const interactiveAssets = assets.filter(
    (a) => a.assetKind === 'interactive_html' || a.assetKind === 'external_bundle'
  );
  const downloadableAssets = assets.filter(
    (a) => a.assetKind === 'download_zip' || a.assetKind === 'audio' || a.assetKind === 'image'
  );

  const handleDownload = async (asset: ProductAssetSummary) => {
    setDownloadingId(asset.id);
    setError('');
    try {
      const access = await api.getPostAssetAccess(post.id, asset.id);
      const targetDownloadUrl = toAbsoluteApiUrl(access.url);
      if (targetDownloadUrl) {
        if (isTauriRuntime()) {
          await openExternalLink(targetDownloadUrl);
        } else {
          const anchor = document.createElement('a');
          anchor.href = targetDownloadUrl;
          anchor.download = asset.label;
          anchor.rel = 'noopener noreferrer';
          anchor.target = '_blank';
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
        }
        notify('Download started', `Saved "${asset.label}" to your downloads folder.`, 'success');
      } else if (access.html) {
        const blob = new Blob([access.html], { type: 'text/html;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = blobUrl;
        anchor.download = `${asset.label.replace(/[^a-zA-Z0-9._-]/g, '_')}.html`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
        notify('Download started', `Saved "${asset.label}.html".`, 'success');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch signed download link.');
    } finally {
      setDownloadingId(null);
    }
  };

  if (loadingList && !safeGameUrl) return null;
  if (interactiveAssets.length === 0 && downloadableAssets.length === 0 && !safeGameUrl) {
    return null;
  }

  return (
    <section
      aria-label="Interactive product player and protected downloads"
      className="mt-6 space-y-4"
    >
      {/* Interactive HTML5 / Game Stage — crisp 5px studio browser */}
      {(interactiveAssets.length > 0 || safeGameUrl) && (
        <div
          className={`overflow-hidden rounded-[5px] border ${
            expanded ? 'fixed inset-3 z-50 flex flex-col shadow-2xl' : ''
          }`}
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2"
            style={{
              borderColor: 'var(--border-hairline)',
              backgroundColor: 'var(--bg-muted)',
            }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Sparkles className="h-3.5 w-3.5" style={{ color: accentColor }} />
              <span style={{ color: 'var(--text-primary)' }}>
                {loadedAccess?.label || post.metadata?.genre || `Interactive · ${post.title}`}
              </span>
              <span
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }}
              >
                <ShieldCheck className="h-3 w-3" />
                <span>Sandboxed</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5">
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
                  align="right"
                  className="max-w-[190px]"
                />
              )}

              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                title="Restart interactive module"
                aria-label="Restart interactive module"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[5px] border transition-colors hover:bg-[var(--bg-surface)]"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                title={expanded ? 'Exit full view' : 'Expand player'}
                aria-label={expanded ? 'Exit full view' : 'Expand player'}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[5px] border px-2 text-[11px] font-semibold transition-colors hover:bg-[var(--bg-surface)]"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{expanded ? 'Exit' : 'Expand'}</span>
              </button>
            </div>
          </div>

          {/* Stage content */}
          {interactiveAssets.length > 0 ? (
            <div className={expanded ? 'relative flex-1' : 'relative h-[560px] w-full sm:h-[640px]'}>
              {loadingAccess ? (
                <div
                  className="flex h-full items-center justify-center gap-2 text-xs"
                  style={{ color: 'var(--text-secondary)' }}
                >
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
              ) : null}
            </div>
          ) : safeGameUrl ? (
            <div className="p-4">
              {showExternalEmbed ? (
                <div className={expanded ? 'h-full min-h-[460px]' : 'h-[480px] w-full'}>
                  <iframe
                    key={`ext-${reloadNonce}`}
                    title={post.title}
                    src={safeGameUrl}
                    allow="autoplay; fullscreen"
                    sandbox="allow-scripts allow-forms allow-pointer-lock"
                    referrerPolicy="no-referrer"
                    className="h-full w-full rounded-lg border-0 bg-white"
                  />
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Play directly inside Companion or launch in your browser.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowExternalEmbed(true)}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                      style={{ backgroundColor: accentColor }}
                    >
                      <PlayCircle className="h-4 w-4" />
                      <span>Play inside Companion</span>
                    </button>
                    <a
                      href={safeGameUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-semibold transition-opacity hover:opacity-80"
                      style={{
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Open externally</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* Protected Downloads (Website ZIPs, Audio Narration, Media Packs) */}
      {downloadableAssets.length > 0 && (
        <div
          className="rounded-xl border p-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>
              Included files &amp; downloads
            </h3>
            <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              Short-lived signed links
            </span>
          </div>

          <ul className="mt-3 space-y-2">
            {downloadableAssets.map((asset) => {
              const Icon = asset.assetKind === 'audio' ? Headphones : FileArchive;
              const busy = downloadingId === asset.id;
              return (
                <li
                  key={asset.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
                    <div className="min-w-0">
                      <p
                        className="truncate text-xs font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {asset.label}
                      </p>
                      <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {asset.mimeType}
                        {asset.sizeBytes > 0 ? ` · ${formatBytes(asset.sizeBytes)}` : ''}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDownload(asset)}
                    disabled={busy}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-80 disabled:opacity-50"
                    style={{
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>{busy ? 'Preparing…' : 'Download'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {error && (
        <p className="text-xs font-medium" style={{ color: 'var(--status-error)' }}>
          {error}
        </p>
      )}
    </section>
  );
}
