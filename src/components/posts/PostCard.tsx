import React, { useEffect, useState } from 'react';
import { Bookmark, Heart, Lock, LockOpen, PlayCircle, Share2 } from 'lucide-react';
import type { Post, ProductType } from '../../types/index.ts';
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

function getProductTint(type: ProductType): { bg: string; fg: string } {
  switch (type) {
    case 'game':
      return { bg: 'var(--tint-game-bg)', fg: 'var(--tint-game-fg)' };
    case 'lesson':
      return { bg: 'var(--tint-lesson-bg)', fg: 'var(--tint-lesson-fg)' };
    default:
      return { bg: 'var(--tint-article-bg)', fg: 'var(--tint-article-fg)' };
  }
}

function getCategoryTint(category?: string): { bg: string; fg: string } {
  const key = (category || '').toLowerCase();
  if (key.includes('study') || key.includes('tips')) {
    return { bg: 'var(--tint-amber-bg)', fg: 'var(--tint-amber-fg)' };
  }
  if (key.includes('resource')) {
    return { bg: 'var(--tint-game-bg)', fg: 'var(--tint-game-fg)' };
  }
  if (key.includes('question')) {
    return { bg: 'var(--tint-lesson-bg)', fg: 'var(--tint-lesson-fg)' };
  }
  if (key.includes('discussion')) {
    return { bg: 'var(--tint-rose-bg)', fg: 'var(--tint-rose-fg)' };
  }
  return { bg: 'var(--tint-article-bg)', fg: 'var(--tint-article-fg)' };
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
  const typeTint = getProductTint(post.productType);
  const catTint = getCategoryTint(post.category);
  const isPaidLocked = post.price > 0 && !post.hasPurchased;
  const hasVideo = Boolean(extractYouTubeId(post.youtubeUrl));
  const readTime = estimateReadingTime(post.content);
  const deck = stripMarkdownExcerpt(post.content, variant === 'lead' ? 200 : 125);
  const authorInitial = (post.author || 'C').trim()[0]?.toUpperCase() || 'C';
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [post.authorAvatar]);

  const showAuthorAvatar = Boolean(post.authorAvatar) && !avatarFailed;

  if (variant === 'lead') {
    return (
      <article
        onClick={() => onOpen(post)}
        className="bento-tile bento-tile-interactive group grid grid-cols-1 items-stretch overflow-hidden p-3 sm:p-3.5 lg:grid-cols-12 lg:gap-2"
      >
        <div className="relative overflow-hidden rounded-[16px] lg:col-span-7">
          <CoverMedia
            src={post.coverImage}
            alt={post.title}
            title={post.title}
            category={post.category}
            thumbnailStyle={post.thumbnailStyle}
            className="aspect-[16/10] w-full transition-transform duration-500 ease-out group-hover:scale-[1.03] lg:h-full lg:aspect-auto"
          />
          {post.price > 0 && (
            <span
              className="bento-pill absolute top-3 right-3 backdrop-blur-md"
              style={{
                backgroundColor: post.hasPurchased
                  ? 'var(--tint-game-bg)'
                  : 'color-mix(in srgb, var(--bg-surface) 88%, transparent)',
                color: post.hasPurchased ? 'var(--tint-game-fg)' : 'var(--text-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {isPaidLocked ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3" />}
              <span className="font-mono tabular-nums">
                {post.hasPurchased ? 'Unlocked' : formatPrice(post.price)}
              </span>
            </span>
          )}
        </div>

        <div className="flex flex-col justify-between p-4 sm:p-6 lg:col-span-5">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="bento-pill"
                style={{ backgroundColor: catTint.bg, color: catTint.fg }}
              >
                {post.category || 'Editorial'}
              </span>
              {post.productType !== 'article' && (
                <span
                  className="bento-pill uppercase"
                  style={{ backgroundColor: typeTint.bg, color: typeTint.fg }}
                >
                  {typeMeta.label}
                </span>
              )}
              {hasVideo && (
                <span
                  className="bento-pill"
                  style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-secondary)' }}
                >
                  <PlayCircle className="h-3 w-3" />
                  Video
                </span>
              )}
            </div>

            <h2
              className="mt-3.5 font-serif text-2xl font-bold leading-snug tracking-tight text-balance sm:text-[1.75rem]"
              style={{ color: 'var(--text-primary)' }}
            >
              {post.title}
            </h2>

            <p
              className="mt-3 text-sm leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              {deck}
            </p>
          </div>

          <div
            className="mt-6 flex items-center justify-between gap-2 rounded-2xl px-3 py-2"
            style={{
              backgroundColor: 'var(--bg-muted)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <div className="flex min-w-0 items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
              {showAuthorAvatar ? (
                <img
                  src={post.authorAvatar}
                  alt={post.author}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-6 w-6 shrink-0 rounded-full object-cover"
                  style={{ border: '1px solid var(--border-hairline)' }}
                />
              ) : (
                <span
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                  style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border-hairline)' }}
                >
                  {authorInitial}
                </span>
              )}
              <div className="min-w-0 truncate">
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {post.author}
                </span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{post.productType === 'game' ? 'Interactive' : readTime}</span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => onToggleLike(post)}
                aria-label="Like article"
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full px-2 text-xs font-medium tabular-nums transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                style={{ color: post.isLiked ? 'var(--accent-brand)' : 'var(--text-secondary)' }}
              >
                <Heart className={`h-3.5 w-3.5 ${post.isLiked ? 'fill-current' : ''}`} />
                <span>{formatCount(post.likes)}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleBookmark(post)}
                aria-label="Bookmark article"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                style={{ color: isBookmarked ? 'var(--accent-brand)' : 'var(--text-secondary)' }}
              >
                <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => onShare(post)}
                aria-label="Share article"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/5"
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

  return (
    <article
      onClick={() => onOpen(post)}
      className="bento-tile bento-tile-interactive group flex h-full flex-col overflow-hidden"
    >
      {/* Inset 5px Media Frame */}
      <div className="p-2 pb-0">
        <div
          className="relative overflow-hidden rounded-[5px]"
          style={{ border: '1px solid var(--border-hairline)' }}
        >
          <CoverMedia
            src={post.coverImage}
            alt={post.title}
            title={post.title}
            category={post.category}
            thumbnailStyle={post.thumbnailStyle}
            className="aspect-[16/10] w-full transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />

          {/* Top-left floating product / draft badge */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5">
            {post.productType !== 'article' && (
              <span
                className="bento-pill backdrop-blur-md"
                style={{
                  backgroundColor: typeTint.bg,
                  color: typeTint.fg,
                  border: '1px solid var(--border-hairline)',
                }}
              >
                {typeMeta.label}
              </span>
            )}
            {post.status === 'private' && (
              <span
                className="bento-pill backdrop-blur-md"
                style={{
                  backgroundColor: 'var(--tint-amber-bg)',
                  color: 'var(--tint-amber-fg)',
                }}
              >
                Draft
              </span>
            )}
          </div>

          {/* Top-right floating price / unlocked pill */}
          {post.price > 0 && (
            <span
              className="bento-pill pointer-events-none absolute top-2.5 right-2.5 backdrop-blur-md"
              style={{
                backgroundColor: post.hasPurchased
                  ? 'var(--tint-game-bg)'
                  : 'color-mix(in srgb, var(--bg-surface) 90%, transparent)',
                color: post.hasPurchased ? 'var(--tint-game-fg)' : 'var(--text-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {isPaidLocked ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3" />}
              <span className="font-mono tabular-nums">
                {post.hasPurchased ? 'Unlocked' : formatPrice(post.price)}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between p-4 pt-3.5">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className="bento-pill"
              style={{ backgroundColor: catTint.bg, color: catTint.fg }}
            >
              {post.category || 'Post'}
            </span>
            <span style={{ color: 'var(--text-secondary)' }}>
              {post.productType === 'game' ? 'Interactive' : readTime}
            </span>
            {hasVideo && (
              <span
                className="inline-flex items-center gap-1"
                style={{ color: 'var(--text-secondary)' }}
              >
                · <PlayCircle className="h-3 w-3" />
              </span>
            )}
          </div>

          <h3
            className="mt-2.5 font-serif text-[1.125rem] font-bold leading-snug tracking-tight text-balance transition-colors"
            style={{ color: 'var(--text-primary)' }}
          >
            {post.title}
          </h3>

          <p
            className="mt-2 line-clamp-2 text-[13px] leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            {deck}
          </p>
        </div>

        {/* Bottom tactile strip */}
        <div
          className="mt-4 flex items-center justify-between gap-2 border-t pt-3"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex min-w-0 items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            {showAuthorAvatar ? (
              <img
                src={post.authorAvatar}
                alt={post.author}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="h-5 w-5 shrink-0 rounded-full object-cover"
                style={{ border: '1px solid var(--border-hairline)' }}
              />
            ) : (
              <span
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold"
                style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-primary)' }}
              >
                {authorInitial}
              </span>
            )}
            <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
              {post.author}
            </span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0">{timeAgo(post.createdAt)}</span>
          </div>

          <div
            className="flex shrink-0 items-center gap-0.5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => onToggleLike(post)}
              aria-label="Like article"
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full px-2 text-xs font-medium tabular-nums transition-colors hover:bg-black/5 dark:hover:bg-white/5"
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
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/5"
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
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/5"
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
