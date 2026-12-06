import React from 'react';
import { Bookmark, Heart, Lock, PlayCircle, Share2 } from 'lucide-react';
import type { Post } from '../../types/index.ts';
import {
  estimateReadingTime,
  formatCount,
  formatPrice,
  stripMarkdownExcerpt,
  timeAgo,
} from '../../utils/format.ts';
import { productTypeMeta } from '../../utils/products.ts';
import { extractYouTubeId } from '../../utils/youtube.ts';
import { CoverMedia } from '../ui/CoverMedia.tsx';

interface PostCardProps {
  post: Post;
  variant?: 'lead' | 'grid';
  isBookmarked: boolean;
  onOpen: (post: Post) => void;
  onToggleLike: (post: Post) => void;
  onToggleBookmark: (post: Post) => void;
  onShare: (post: Post) => void;
}

export function PostCard({
  post,
  variant = 'grid',
  isBookmarked,
  onOpen,
  onToggleLike,
  onToggleBookmark,
  onShare,
}: PostCardProps) {
  const typeMeta = productTypeMeta(post.productType);
  const isPaidLocked = post.price > 0 && !post.hasPurchased;
  const hasVideo = Boolean(extractYouTubeId(post.youtubeUrl));
  const readTime = estimateReadingTime(post.content);
  const deck = stripMarkdownExcerpt(post.content, variant === 'lead' ? 210 : 130);

  if (variant === 'lead') {
    return (
      <article
        onClick={() => onOpen(post)}
        className="group grid cursor-pointer grid-cols-1 items-stretch overflow-hidden rounded-xl border transition-colors lg:grid-cols-12"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="lg:col-span-7">
          <CoverMedia
            src={post.coverImage}
            alt={post.title}
            title={post.title}
            category={post.category}
            thumbnailStyle={post.thumbnailStyle}
            className="aspect-[16/10] w-full lg:h-full lg:aspect-auto"
          />
        </div>

        <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-5">
          <div>
            <div
              className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span style={{ color: 'var(--accent-brand)' }}>{post.category || 'Editorial'}</span>
              {post.productType !== 'article' && (
                <span
                  className="rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                  style={{ borderColor: 'var(--border-hairline)', color: typeMeta.accent }}
                >
                  {typeMeta.label}
                </span>
              )}
              <span aria-hidden="true">·</span>
              <span>{post.productType === 'game' ? 'Interactive' : readTime}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatPrice(post.price)}</span>
              {hasVideo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <PlayCircle className="h-3.5 w-3.5" /> Video
                  </span>
                </>
              )}
            </div>

            <h2
              className="mt-3 font-serif text-2xl font-semibold leading-tight tracking-tight text-balance transition-opacity group-hover:opacity-80 sm:text-3xl"
              style={{ color: 'var(--text-primary)' }}
            >
              {post.title}
            </h2>

            <p
              className="mt-4 text-sm leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              {deck}
            </p>
          </div>

          <div
            className="mt-6 flex items-center justify-between border-t pt-4"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <div className="min-w-0 text-xs" style={{ color: 'var(--text-secondary)' }}>
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                {post.author}
              </span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{timeAgo(post.createdAt)}</span>
            </div>

            <div
              className="flex items-center gap-1"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => onToggleLike(post)}
                aria-label="Like article"
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium tabular-nums transition-opacity hover:opacity-75"
                style={{
                  color: post.isLiked ? 'var(--accent-brand)' : 'var(--text-secondary)',
                }}
              >
                <Heart className={`h-4 w-4 ${post.isLiked ? 'fill-current' : ''}`} />
                <span>{formatCount(post.likes)}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleBookmark(post)}
                aria-label="Bookmark article"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md transition-opacity hover:opacity-75"
                style={{
                  color: isBookmarked ? 'var(--accent-brand)' : 'var(--text-secondary)',
                }}
              >
                <Bookmark className={`h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => onShare(post)}
                aria-label="Share article"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md transition-opacity hover:opacity-75"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Share2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      onClick={() => onOpen(post)}
      className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border transition-colors"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <CoverMedia
        src={post.coverImage}
        alt={post.title}
        title={post.title}
        category={post.category}
        thumbnailStyle={post.thumbnailStyle}
        className="aspect-[4/3] w-full"
      />

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <div
            className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span className="font-medium" style={{ color: 'var(--accent-brand)' }}>
              {post.category || 'Post'}
            </span>
            {post.productType !== 'article' && (
              <span
                className="rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                style={{ borderColor: 'var(--border-hairline)', color: typeMeta.accent }}
              >
                {typeMeta.label}
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span>{post.productType === 'game' ? 'Interactive' : readTime}</span>
            {post.price > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {isPaidLocked && <Lock className="h-3 w-3" />}
                  {post.hasPurchased ? 'Unlocked' : formatPrice(post.price)}
                </span>
              </>
            )}
            {post.status === 'private' && (
              <>
                <span aria-hidden="true">·</span>
                <span>Draft</span>
              </>
            )}
          </div>

          <h3
            className="mt-2.5 font-serif text-xl font-semibold leading-snug tracking-tight text-balance transition-opacity group-hover:opacity-80"
            style={{ color: 'var(--text-primary)' }}
          >
            {post.title}
          </h3>

          <p
            className="mt-2.5 line-clamp-3 text-sm leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            {deck}
          </p>
        </div>

        <div
          className="mt-5 flex items-center justify-between border-t pt-3.5"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="min-w-0 truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
              {post.author}
            </span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{timeAgo(post.createdAt)}</span>
          </div>

          <div
            className="flex shrink-0 items-center gap-0.5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => onToggleLike(post)}
              aria-label="Like article"
              className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium tabular-nums transition-opacity hover:opacity-75"
              style={{
                color: post.isLiked ? 'var(--accent-brand)' : 'var(--text-secondary)',
              }}
            >
              <Heart className={`h-3.5 w-3.5 ${post.isLiked ? 'fill-current' : ''}`} />
              <span>{formatCount(post.likes)}</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleBookmark(post)}
              aria-label="Bookmark article"
              className="inline-flex h-9 w-8 cursor-pointer items-center justify-center rounded-md transition-opacity hover:opacity-75"
              style={{
                color: isBookmarked ? 'var(--accent-brand)' : 'var(--text-secondary)',
              }}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => onShare(post)}
              aria-label="Share article"
              className="inline-flex h-9 w-8 cursor-pointer items-center justify-center rounded-md transition-opacity hover:opacity-75"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Share2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
