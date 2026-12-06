import React, { useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Edit3,
  Heart,
  Lock,
  PlayCircle,
  Share2,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type { Post } from '../../types/index.ts';
import { estimateReadingTime, formatCount, formatPrice, timeAgo } from '../../utils/format.ts';
import { isProductLocked, productTypeMeta } from '../../utils/products.ts';
import { canManagePosts } from '../../utils/roles.ts';
import { ConfirmModal } from '../ui/ConfirmModal.tsx';
import { CoverMedia } from '../ui/CoverMedia.tsx';
import { MarkdownContent } from '../ui/MarkdownContent.tsx';
import { AudioReaderBar } from './AudioReaderBar.tsx';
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
    <article className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium transition-opacity hover:opacity-75"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{backLabel}</span>
        </button>

        <div className="flex items-center gap-2">
          {canModify && (
            <>
              <button
                type="button"
                onClick={() => onEdit(post)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-opacity hover:opacity-80"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-opacity hover:opacity-80"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--status-error)',
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            </>
          )}
        </div>
      </div>

      <header className="mt-8 border-b pb-6" style={{ borderColor: 'var(--border-hairline)' }}>
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium"
          style={{ color: 'var(--text-secondary)' }}
        >
          <span style={{ color: 'var(--accent-brand)' }}>{post.category || 'Editorial'}</span>
          {post.productType !== 'article' && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className="rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                style={{ borderColor: 'var(--border-hairline)', color: typeMeta.accent }}
              >
                {typeMeta.label}
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>{post.productType === 'game' ? 'Interactive' : estimateReadingTime(post.content)}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {post.price > 0
              ? post.hasPurchased
                ? `Unlocked (${formatPrice(post.price)})`
                : formatPrice(post.price)
              : 'Free'}
          </span>
          {post.tone && (
            <>
              <span aria-hidden="true">·</span>
              <span>{post.tone} tone</span>
            </>
          )}
        </div>

        <h1
          className="mt-3 font-serif text-3xl font-semibold leading-tight tracking-tight text-balance sm:text-4xl lg:text-[42px]"
          style={{ color: 'var(--text-primary)' }}
        >
          {post.title}
        </h1>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              {post.author}
            </span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Published {timeAgo(post.createdAt)}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleLike(post)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-semibold tabular-nums transition-opacity hover:opacity-80"
              style={{
                borderColor: 'var(--border-hairline)',
                color: post.isLiked ? 'var(--accent-brand)' : 'var(--text-primary)',
              }}
            >
              <Heart className={`h-3.5 w-3.5 ${post.isLiked ? 'fill-current' : ''}`} />
              <span>{formatCount(post.likes)}</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleBookmark(post)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-opacity hover:opacity-80"
              style={{
                borderColor: 'var(--border-hairline)',
                color: isBookmarked ? 'var(--accent-brand)' : 'var(--text-primary)',
              }}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
              <span>{isBookmarked ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              onClick={() => onShare(post)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-opacity hover:opacity-80"
              style={{
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Share</span>
            </button>
          </div>
        </div>
      </header>

      {(post.coverImage || post.thumbnailStyle) && (
        <div className="mt-8 overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border-hairline)' }}>
          <CoverMedia
            src={post.coverImage}
            alt={post.title}
            title={post.title}
            category={post.category}
            thumbnailStyle={post.thumbnailStyle}
            className="aspect-[16/9] w-full"
          />
        </div>
      )}

      {!isLocked && <AudioReaderBar title={post.title} content={post.content} />}

      {!isLocked && post.youtubeUrl && (
        <YouTubeEmbed url={post.youtubeUrl} title={post.title} />
      )}

      {!isLocked && post.productType === 'game' && post.metadata?.gameUrl && (
        <a
          href={String(post.metadata.gameUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex items-center gap-2 rounded-md px-5 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: typeMeta.accent }}
        >
          <PlayCircle className="h-4 w-4" />
          <span>Play {post.title}</span>
        </a>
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

            <div
              className="mt-6 rounded-xl border p-8 text-center"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <Lock className="mx-auto h-7 w-7" style={{ color: 'var(--paypal-blue)' }} />
              <h2
                className="mt-3 font-serif text-2xl font-semibold"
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

              <button
                type="button"
                onClick={() => onOpenPayPal(post)}
                className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-md px-6 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--paypal-blue)' }}
              >
                <span>Unlock with PayPal · {formatPrice(post.price)}</span>
              </button>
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
