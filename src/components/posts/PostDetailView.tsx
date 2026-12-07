import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  Heart,
  Lock,
  Maximize2,
  Minimize2,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type { Post } from '../../types/index.ts';
import { estimateReadingTime, formatCount, formatPrice, timeAgo } from '../../utils/format.ts';
import { isProductLocked, productTypeMeta } from '../../utils/products.ts';
import { canManagePosts } from '../../utils/roles.ts';
import { ConfirmModal } from '../ui/ConfirmModal.tsx';
import { CoverMedia } from '../ui/CoverMedia.tsx';
import { DesktopDownloadBanner } from '../ui/DesktopDownloadBanner.tsx';
import { MarkdownContent } from '../ui/MarkdownContent.tsx';
import { AudioReaderBar } from './AudioReaderBar.tsx';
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
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [focusMode, setFocusMode] = useState(false);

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

  return (
    <article
      className={`mx-auto px-4 py-5 transition-all duration-300 sm:px-6 lg:py-8 ${
        focusMode ? 'max-w-2xl' : 'max-w-3xl'
      }`}
    >
      {/* Mobile-style Integrated Editorial Hero — zero heavy shadow or thick border,
          with Back, Focus, Edit, Delete, title, and actions subtly built inside. */}
      <header className="relative overflow-hidden rounded-2xl" style={{ backgroundColor: 'var(--bg-muted)' }}>
        <div className="relative h-[280px] w-full sm:h-[340px]">
          <CoverMedia
            src={post.coverImage}
            alt={post.title}
            title={post.title}
            category={post.category}
            thumbnailStyle={post.thumbnailStyle}
            className="h-full w-full"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/82 via-black/32 to-black/28"
          />

          {/* Top subtle floating controls integrated inside the hero */}
          <div className="absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-black/30 px-3 text-xs font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-black/48"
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
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-black/30 px-3 text-xs font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-black/48"
              >
                {focusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                <span>{focusMode ? 'Exit' : 'Focus'}</span>
              </button>

              {post.coverImage && (
                <button
                  type="button"
                  onClick={() => setLightboxIndex(0)}
                  title="View full image"
                  aria-label="View full image"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/30 text-white/95 backdrop-blur-md transition-colors hover:bg-black/48"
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
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-black/30 px-2.5 text-xs font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-black/48"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    title="Delete post"
                    aria-label="Delete post"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/30 text-red-200 backdrop-blur-md transition-colors hover:bg-red-600/75 hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Bottom editorial title, badges, author & subtle action pills */}
          <div className="absolute inset-x-0 bottom-0 z-10 p-5 text-white sm:p-7">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              <span className="rounded-full bg-white/18 px-2.5 py-0.5 backdrop-blur-md">
                {post.category || 'Editorial'}
              </span>
              {post.productType !== 'article' && (
                <span className="rounded-full bg-white/18 px-2.5 py-0.5 uppercase tracking-wide backdrop-blur-md">
                  {typeMeta.label}
                </span>
              )}
              <span className="rounded-full bg-white/14 px-2.5 py-0.5 backdrop-blur-md">
                {post.productType === 'game' ? 'Interactive' : estimateReadingTime(post.content)}
              </span>
              <span className="rounded-full bg-white/18 px-2.5 py-0.5 font-mono tabular-nums backdrop-blur-md">
                {post.price > 0
                  ? post.hasPurchased
                    ? `Unlocked · ${formatPrice(post.price)}`
                    : formatPrice(post.price)
                  : 'Free'}
              </span>
            </div>

            <h1 className="mt-2.5 font-serif text-2xl font-bold leading-tight tracking-tight text-balance text-white sm:text-3xl lg:text-[36px]">
              {post.title}
            </h1>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-white/80">
                <span className="font-semibold text-white">{post.author}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{timeAgo(post.createdAt)}</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onToggleLike(post)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white/15 px-3 text-xs font-semibold text-white tabular-nums backdrop-blur-md transition-colors hover:bg-white/25"
                >
                  <Heart className={`h-3.5 w-3.5 ${post.isLiked ? 'fill-red-400 text-red-400' : ''}`} />
                  <span>{formatCount(post.likes)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleBookmark(post)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white/15 px-3 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/25"
                >
                  <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-white' : ''}`} />
                  <span>{isBookmarked ? 'Saved' : 'Save'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onShare(post)}
                  aria-label="Share"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition-colors hover:bg-white/25"
                >
                  <Share2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Optional extra preview screenshots strip */}
      {previewImages.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {previewImages.slice(1).map((img, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setLightboxIndex(idx + 1)}
              aria-label={`View screenshot ${idx + 2}`}
              className="h-14 w-24 cursor-pointer overflow-hidden rounded-xl transition-opacity hover:opacity-85"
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

      {!isLocked && <AudioReaderBar title={post.title} content={post.content} />}

      {!isLocked && post.youtubeUrl && (
        <YouTubeEmbed url={post.youtubeUrl} title={post.title} />
      )}

      {!isLocked && (
        <InteractiveProductPlayer
          key={`${post.id}-${post.updatedAt || ''}`}
          post={post}
          accentColor={typeMeta.accent}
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

      {!focusMode && (
        <div className="mt-12">
          <DesktopDownloadBanner compact />
        </div>
      )}

      {lightboxIndex !== null && previewImages[lightboxIndex] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${post.title} full preview`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
          onClick={() => setLightboxIndex(null)}
        >
          <button
            type="button"
            aria-label="Close preview"
            onClick={() => setLightboxIndex(null)}
            className="fixed top-12 right-5 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>

          {previewImages.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous screenshot"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((i) =>
                    i === null ? null : (i - 1 + previewImages.length) % previewImages.length
                  );
                }}
                className="fixed left-4 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="Next screenshot"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((i) => (i === null ? null : (i + 1) % previewImages.length));
                }}
                className="fixed right-4 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}

          <img
            src={previewImages[lightboxIndex]}
            alt={`${post.title} preview ${lightboxIndex + 1}`}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-[90vw] rounded-xl border border-white/15 object-contain shadow-2xl"
          />
        </div>
      )}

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
