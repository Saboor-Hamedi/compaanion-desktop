/**
 * @file src/components/posts/PostDetailView.tsx
 * Reader & product detail surface for articles, lessons, and interactive games.
 * Handles hero playback, 20-second free glimpse launching, audio narration,
 * protected downloads, gallery lightbox, and PayPal paywall CTA.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Download,
  Edit3,
  ExternalLink,
  FileArchive,
  Headphones,
  Heart,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  Share2,
  Timer,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useNotifications } from '../../context/NotificationContext.tsx';
import { api } from '../../services/api.ts';
import {
  resolveApiBaseUrl,
  saveFileWithDialog,
} from '../../services/desktop.ts';
import type { Post, ProductAssetSummary } from '../../types/index.ts';
import { estimateReadingTime, formatCount, formatPrice, timeAgo } from '../../utils/format.ts';
import { isProductLocked, productTypeMeta } from '../../utils/products.ts';
import { canManagePosts } from '../../utils/roles.ts';
import { ConfirmModal } from '../ui/ConfirmModal.tsx';
import { CoverMedia } from '../ui/CoverMedia.tsx';
import { MarkdownContent } from '../ui/MarkdownContent.tsx';
import { AudioReaderBar } from './AudioReaderBar.tsx';
import { FreeGlimpseModal } from './FreeGlimpseModal.tsx';
import { ImageLightboxModal } from './ImageLightboxModal.tsx';
import { InteractiveProductPlayer } from './InteractiveProductPlayer.tsx';
import { YouTubeEmbed } from './YouTubeEmbed.tsx';

interface PostDetailViewProps {
  post: Post;
  isBookmarked: boolean;
  backLabel?: string;
  onBack: () => void;
  onToggleLike: (post: Post) => void;
  onToggleBookmark: (post: Post) => void;
  onShare: (post: Post) => void;
  onEdit: (post: Post) => void;
  onDelete: (post: Post) => Promise<void>;
  onOpenPayPal: (post: Post) => void;
  onTagSearch: (tag: string) => void;
}

function toAbsoluteDownloadUrl(pathOrUrl?: string): string | null {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) return pathOrUrl;
  const base = resolveApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
  return base ? `${base}${pathOrUrl}` : pathOrUrl;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PostDetailView({
  post,
  isBookmarked,
  backLabel = 'Back to Feed',
  onBack,
  onToggleLike,
  onToggleBookmark,
  onShare,
  onEdit,
  onDelete,
  onOpenPayPal,
  onTagSearch,
}: PostDetailViewProps) {
  const { user } = useAuth();
  const { notify } = useNotifications();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [downloadableAssets, setDownloadableAssets] = useState<ProductAssetSummary[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadsMenuOpen, setDownloadsMenuOpen] = useState(false);
  const downloadsMenuRef = useRef<HTMLDivElement | null>(null);
  const [glimpseOpen, setGlimpseOpen] = useState(false);

  const freePreviewSeconds =
    typeof post.metadata?.freePreviewSeconds === 'number'
      ? Math.max(0, Math.min(60, Math.round(post.metadata.freePreviewSeconds)))
      : 20;

  useEffect(() => {
    setDownloadableAssets([]);
    setDownloadsMenuOpen(false);
    setGlimpseOpen(false);
  }, [post.id]);

  useEffect(() => {
    if (!downloadsMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (downloadsMenuRef.current && !downloadsMenuRef.current.contains(e.target as Node)) {
        setDownloadsMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDownloadsMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [downloadsMenuOpen]);

  const handleDownloadAsset = useCallback(
    async (asset: ProductAssetSummary) => {
      setDownloadingId(asset.id);
      try {
        const access = await api.getPostAssetAccess(post.id, asset.id);
        const targetDownloadUrl = toAbsoluteDownloadUrl(access.url);
        let blob: Blob | null = null;
        let suggestedName = asset.label.replace(/[^a-zA-Z0-9._ -]/g, '_').trim() || 'download';

        if (targetDownloadUrl) {
          const res = await fetch(targetDownloadUrl);
          if (!res.ok) throw new Error(`Download failed (${res.status}).`);
          blob = await res.blob();
          if (asset.assetKind === 'download_zip' && !/\.zip$/i.test(suggestedName)) {
            suggestedName = `${suggestedName}.zip`;
          }
        } else if (access.html) {
          blob = new Blob([access.html], { type: 'text/html;charset=utf-8' });
          if (!/\.html?$/i.test(suggestedName)) {
            suggestedName = `${suggestedName}.html`;
          }
        }

        if (!blob) {
          throw new Error('Downloadable file content is unavailable.');
        }

        const saved = await saveFileWithDialog(blob, suggestedName, asset.mimeType);
        if (saved.saved) {
          setDownloadsMenuOpen(false);
          notify(
            'File saved',
            saved.path
              ? `Saved to ${saved.path}`
              : `Saved "${suggestedName}" successfully.`,
            'success'
          );
        }
      } catch (err) {
        notify(
          'Download failed',
          err instanceof Error ? err.message : 'Unable to save file.',
          'error'
        );
      } finally {
        setDownloadingId(null);
      }
    },
    [notify, post.id]
  );

  const previewImages = useMemo(() => {
    const imgs: string[] = [];
    if (post.coverImage) imgs.push(post.coverImage);
    if (Array.isArray(post.metadata?.galleryImages)) {
      for (const img of post.metadata.galleryImages) {
        if (typeof img === 'string' && img.trim() && !imgs.includes(img)) {
          imgs.push(img);
        }
      }
    }
    return imgs;
  }, [post.coverImage, post.metadata]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null);
      if (e.key === 'ArrowRight' && previewImages.length > 1) {
        setLightboxIndex((i) => (i === null ? null : (i + 1) % previewImages.length));
      }
      if (e.key === 'ArrowLeft' && previewImages.length > 1) {
        setLightboxIndex((i) =>
          i === null ? null : (i - 1 + previewImages.length) % previewImages.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, previewImages.length]);

  const canModify = canManagePosts(user);

  // The server withholds locked bodies (`isPreview`), so this flag and the API
  // can never disagree. Managers/authors always receive the full body.
  const isLocked = isProductLocked(post) && !canModify;
  const typeMeta = productTypeMeta(post.productType);

  const previewParagraphs = isLocked
    ? post.content
    : post.content.split(/\n{2,}/).slice(0, 2).join('\n\n');

  const unlockCta =
    post.productType === 'game'
      ? 'Unlock this game'
      : post.productType === 'lesson'
      ? 'Unlock this lesson pack'
      : 'Continue reading this premium edition';

  const unlockBody =
    post.productType === 'game'
      ? 'Unlock the full game, all levels, and future updates with a one-time PayPal payment of '
      : post.productType === 'lesson'
      ? 'Unlock the complete lesson pack, exercises, and companion media with a one-time PayPal payment of '
      : 'Unlock the complete monograph, audio narration, and companion video with a one-time PayPal payment of ';

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(post);
      setConfirmDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const isInteractivePost =
    post.productType === 'game' ||
    Boolean(post.metadata?.hasInteractive) ||
    Boolean(post.metadata?.gameUrl);

  const isInteractiveHero = !isLocked && isInteractivePost;

  const heroTopControls = (
    <div className="absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-black/35 px-3 text-xs font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-black/55"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>{backLabel}</span>
      </button>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setFocusMode((v) => !v)}
          aria-pressed={focusMode}
          title={focusMode ? 'Exit focus mode' : 'Focus reading mode'}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-black/35 px-3 text-xs font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-black/55"
        >
          {focusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          <span>{focusMode ? 'Exit' : 'Focus'}</span>
        </button>

        {post.coverImage && !isInteractiveHero && (
          <button
            type="button"
            onClick={() => setLightboxIndex(0)}
            title="View full image"
            aria-label="View full image"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/35 text-white/95 backdrop-blur-md transition-colors hover:bg-black/55"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        )}

        {canModify && (
          <>
            <button
              type="button"
              onClick={() => onEdit(post)}
              title="Edit post"
              aria-label="Edit post"
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-black/35 px-2.5 text-xs font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-black/55"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              title="Delete post"
              aria-label="Delete post"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/35 text-red-200 backdrop-blur-md transition-colors hover:bg-red-600/75 hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <article
      className={`mx-auto px-4 py-5 transition-all duration-300 sm:px-6 lg:py-8 ${
        focusMode ? 'max-w-2xl' : 'max-w-3xl'
      }`}
    >
      {/* Pure unobstructed thumbnail — Play button centered for interactive posts (launches or prompts payment) */}
      {isInteractiveHero ? (
        <InteractiveProductPlayer
          key={`${post.id}-${post.hasPurchased ? 'u' : 'l'}-${post.updatedAt || ''}`}
          post={post}
          accentColor={typeMeta.accent}
          isHero
          heroOverlay={heroTopControls}
          onDownloadsReady={setDownloadableAssets}
        />
      ) : (
        <header className="group relative overflow-hidden rounded-[5px]" style={{ backgroundColor: 'var(--bg-muted)' }}>
          <div className="relative h-[280px] w-full sm:h-[340px]">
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
            {heroTopControls}
            {isInteractivePost && isLocked && (
              <div className="absolute top-1/2 left-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2.5">
                {freePreviewSeconds > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setGlimpseOpen(true)}
                      className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-full bg-black/75 px-5 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition-transform duration-200 hover:scale-105 hover:bg-black/90 active:scale-95"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>Free {freePreviewSeconds}s Glimpse</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenPayPal(post)}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-[11px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/25"
                    >
                      <Lock className="h-3 w-3" />
                      <span>Unlock Full · {formatPrice(post.price)}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenPayPal(post)}
                    aria-label={`Unlock and play ${post.title}`}
                    title={`Unlock for ${formatPrice(post.price)}`}
                    className="inline-flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-transform duration-200 hover:scale-105 hover:bg-black/80 active:scale-95"
                  >
                    <Play className="ml-0.5 h-6 w-6 fill-current" />
                  </button>
                )}
              </div>
            )}
          </div>
        </header>
      )}

      {/* Clean Full-Width Title Below Thumbnail — No overlay layer, identical for admins and readers */}
      <h1
        className="mt-4 w-full font-serif text-xl font-bold leading-snug tracking-tight sm:text-2xl"
        style={{ color: 'var(--text-primary)' }}
      >
        {post.title}
      </h1>

      {/* Unified Badges, Meta & Action Bar — Identical across admin, buyer, and reader views */}
      <div
        className="mt-2.5 flex flex-wrap items-center justify-between gap-3 border-b pb-3.5"
        style={{ borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex flex-wrap items-center gap-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
          {post.productType !== 'article' && (
            <span
              className="bento-pill"
              style={{
                backgroundColor:
                  post.productType === 'game' ? 'var(--tint-game-bg)' : 'var(--tint-lesson-bg)',
                color:
                  post.productType === 'game' ? 'var(--tint-game-fg)' : 'var(--tint-lesson-fg)',
              }}
            >
              {typeMeta.label}
            </span>
          )}
          {post.productType === 'game' || isInteractiveHero || Boolean(post.metadata?.hasInteractive) ? (
            <span
              className="bento-pill"
              style={{
                backgroundColor: 'var(--tint-game-bg)',
                color: 'var(--tint-game-fg)',
              }}
            >
              Interactive
            </span>
          ) : (
            <span>{estimateReadingTime(post.content)}</span>
          )}
          <span
            className="bento-pill font-mono tabular-nums"
            style={{
              backgroundColor:
                post.price > 0 && post.hasPurchased ? 'var(--tint-game-bg)' : 'var(--bg-muted)',
              color:
                post.price > 0 && post.hasPurchased ? 'var(--tint-game-fg)' : 'var(--text-primary)',
            }}
          >
            {post.price > 0
              ? post.hasPurchased
                ? 'Unlocked'
                : formatPrice(post.price)
              : 'Free'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{timeAgo(post.createdAt)}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onToggleLike(post)}
            aria-label="Like post"
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[5px] px-2.5 text-xs font-semibold tabular-nums transition-colors hover:bg-[var(--bg-muted)]"
            style={{ color: post.isLiked ? 'var(--accent-brand)' : 'var(--text-secondary)' }}
          >
            <Heart className={`h-4 w-4 ${post.isLiked ? 'fill-current' : ''}`} />
            <span>{formatCount(post.likes)}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleBookmark(post)}
            aria-label={isBookmarked ? 'Remove bookmark' : 'Save post'}
            title={isBookmarked ? 'Saved' : 'Save'}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--bg-muted)]"
            style={{ color: isBookmarked ? 'var(--accent-brand)' : 'var(--text-secondary)' }}
          >
            <Bookmark className={`h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => onShare(post)}
            aria-label="Share post"
            title="Share"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--bg-muted)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Share2 className="h-4 w-4" />
          </button>

          {!isLocked && isInteractivePost && post.price > 0 && freePreviewSeconds > 0 && (
            <button
              type="button"
              onClick={() => setGlimpseOpen(true)}
              title={`Preview the ${freePreviewSeconds}s free buyer glimpse`}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[5px] px-2 text-xs font-semibold transition-colors hover:bg-[var(--bg-muted)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Timer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{freePreviewSeconds}s Glimpse</span>
            </button>
          )}

          {!isLocked && downloadableAssets.length > 0 && (
            <div ref={downloadsMenuRef} className="relative">
              <button
                type="button"
                disabled={Boolean(downloadingId)}
                onClick={() => {
                  if (downloadableAssets.length === 1) {
                    void handleDownloadAsset(downloadableAssets[0]);
                  } else {
                    setDownloadsMenuOpen((v) => !v);
                  }
                }}
                aria-label={
                  downloadableAssets.length === 1
                    ? `Download ${downloadableAssets[0].label}`
                    : `Download ${downloadableAssets.length} files`
                }
                title={
                  downloadableAssets.length === 1
                    ? `Download ${downloadableAssets[0].label}`
                    : `Downloads (${downloadableAssets.length})`
                }
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[5px] px-2 text-xs font-semibold transition-colors hover:bg-[var(--bg-muted)] disabled:opacity-50"
                style={{ color: 'var(--text-secondary)' }}
              >
                {downloadingId ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {downloadableAssets.length > 1 && (
                  <span className="tabular-nums">{downloadableAssets.length}</span>
                )}
              </button>

              {downloadsMenuOpen && downloadableAssets.length > 1 && (
                <div
                  role="menu"
                  className="absolute right-0 z-30 mt-1.5 w-64 overflow-hidden rounded-[5px] border p-1 shadow-lg"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <div
                    className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Downloads
                  </div>
                  {downloadableAssets.map((asset) => {
                    const Icon = asset.assetKind === 'audio' ? Headphones : FileArchive;
                    const busy = downloadingId === asset.id;
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        onClick={() => void handleDownloadAsset(asset)}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[5px] px-2.5 py-2 text-left text-xs transition-colors hover:bg-[var(--bg-muted)] disabled:opacity-50"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent-brand)' }} />
                          <span className="truncate font-medium">{asset.label}</span>
                        </span>
                        <span className="shrink-0 text-[10px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                          {busy ? '…' : formatBytes(asset.sizeBytes) || 'Get'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {!isLocked && <AudioReaderBar title={post.title} content={post.content} />}
        </div>
      </div>

      {/* Optional extra preview screenshots strip */}
      {previewImages.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {previewImages.slice(1).map((img, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setLightboxIndex(idx + 1)}
              aria-label={`View screenshot ${idx + 2}`}
              className="h-14 w-24 cursor-pointer overflow-hidden rounded-[5px] transition-opacity hover:opacity-85"
            >
              <img
                src={img}
                alt={`${post.title} screenshot ${idx + 2}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}

      {!isLocked && post.youtubeUrl && (
        <YouTubeEmbed url={post.youtubeUrl} title={post.title} />
      )}

      {!isLocked && !isInteractiveHero && (
        <InteractiveProductPlayer
          key={`${post.id}-${post.hasPurchased ? 'u' : 'l'}-${post.updatedAt || ''}`}
          post={post}
          accentColor={typeMeta.accent}
          onDownloadsReady={setDownloadableAssets}
        />
      )}

      <div className="mt-8">
        {isLocked ? (
          <div>
            <div className="relative">
              <MarkdownContent
                content={previewParagraphs}
                enableDropCap
                onTagClick={onTagSearch}
              />
              <div
                className="pointer-events-none absolute right-0 bottom-0 left-0 h-28"
                style={{
                  background:
                    'linear-gradient(to top, var(--bg-canvas), transparent)',
                }}
              />
            </div>

            <div className="bento-tile mt-6 p-8 text-center">
              <span
                className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl"
                style={{ backgroundColor: 'var(--tint-lesson-bg)', color: 'var(--paypal-blue)' }}
              >
                <Lock className="h-6 w-6" />
              </span>
              <h2
                className="mt-3.5 font-serif text-2xl font-bold"
                style={{ color: 'var(--text-primary)' }}
              >
                {unlockCta}
              </h2>
              <p
                className="mx-auto mt-2 max-w-md text-sm leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                {unlockBody}
                <strong className="font-mono" style={{ color: 'var(--text-primary)' }}>
                  {formatPrice(post.price)} USD
                </strong>
                .
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {isInteractivePost && freePreviewSeconds > 0 && (
                  <button
                    type="button"
                    onClick={() => setGlimpseOpen(true)}
                    className="bento-btn-soft h-11 cursor-pointer px-5 text-sm"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Try Free {freePreviewSeconds}s Glimpse</span>
                  </button>
                )}
                {post.metadata?.demoUrl && (
                  <a
                    href={post.metadata.demoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bento-btn-soft h-11 px-5 text-sm no-underline"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>Try Free Demo</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onOpenPayPal(post)}
                  className="bento-btn-primary h-11 cursor-pointer px-6 text-sm"
                  style={{ backgroundColor: 'var(--paypal-blue)' }}
                >
                  <span>Unlock with PayPal · {formatPrice(post.price)}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <MarkdownContent
            content={post.content}
            enableDropCap
            onTagClick={onTagSearch}
          />
        )}
      </div>

      <ImageLightboxModal
        title={post.title}
        images={previewImages}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onSelectIndex={setLightboxIndex}
      />

      <FreeGlimpseModal
        open={glimpseOpen}
        post={post}
        previewSeconds={freePreviewSeconds}
        onClose={() => setGlimpseOpen(false)}
        onUnlock={onOpenPayPal}
      />

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Delete this post?"
        description={`"${post.title}" will be permanently removed from the publication archive.`}
        confirmLabel="Delete Post"
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </article>
  );
}
