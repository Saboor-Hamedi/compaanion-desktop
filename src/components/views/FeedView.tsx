import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CircleHelp,
  Clock,
  LayoutGrid,
  Library,
  Lightbulb,
  MessagesSquare,
  NotebookPen,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { api } from '../../services/api.ts';
import type { Post } from '../../types/index.ts';
import { estimateReadingTime, formatPrice, stripMarkdownExcerpt, timeAgo } from '../../utils/format.ts';
import { FEED_CATEGORIES } from '../../utils/posts.ts';
import { canManagePosts } from '../../utils/roles.ts';
import { PostCard } from '../posts/PostCard.tsx';
import heroArchitecture from '../../assets/images/editorial_hero_architecture_1796379757228.jpg';

const FEED_CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  All: LayoutGrid,
  'Study Notes': NotebookPen,
  Discussion: MessagesSquare,
  Question: CircleHelp,
  Resources: Library,
  Tips: Lightbulb,
};

interface FeedViewProps {
  posts: Post[];
  loading: boolean;
  connectionError?: boolean;
  onRetry?: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  activeCategory: string;
  searchQuery: string;
  bookmarkedIds: string[];
  onCategoryChange: (category: string) => void;
  onSearchSubmit: (query: string) => void;
  onLoadMore: () => void;
  onOpenPost: (post: Post) => void;
  onToggleLike: (post: Post) => void;
  onToggleBookmark: (post: Post) => void;
  onShare: (post: Post) => void;
  onOpenComposer: () => void;
}

export function FeedView({
  posts,
  loading,
  connectionError = false,
  onRetry,
  hasMore,
  loadingMore,
  activeCategory,
  searchQuery,
  bookmarkedIds,
  onCategoryChange,
  onSearchSubmit,
  onLoadMore,
  onOpenPost,
  onToggleLike,
  onToggleBookmark,
  onShare,
  onOpenComposer,
}: FeedViewProps) {
  const { user } = useAuth();
  const [searchDraft, setSearchDraft] = useState(searchQuery);
  const [recentSearches, setRecentSearches] = useState<Array<{ query: string }>>([]);
  const [searchFocused, setSearchFocused] = useState(false);

  useEffect(() => {
    setSearchDraft(searchQuery);
  }, [searchQuery]);

  const fetchHistory = useCallback(async () => {
    if (!user) {
      setRecentSearches([]);
      return;
    }
    try {
      const items = await api.getSearchHistory();
      setRecentSearches(items);
    } catch {
      setRecentSearches([]);
    }
  }, [user]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory, searchQuery]);

  const handleSearchForm = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchFocused(false);
    onSearchSubmit(searchDraft.trim());
  };

  const handleDeleteHistory = async (query?: string) => {
    try {
      await api.deleteSearchHistory(query);
      if (query) {
        setRecentSearches((prev) => prev.filter((item) => item.query !== query));
      } else {
        setRecentSearches([]);
      }
    } catch {
      // Ignore
    }
  };

  const leadPost =
    !searchQuery && activeCategory === 'All'
      ? posts.find((p) => p.isFeatured) || posts[0]
      : null;

  const secondaryPosts = leadPost
    ? posts.filter((p) => p.id !== leadPost.id)
    : posts;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Clean, borderless Masthead — zero heavy shadow */}
      <section className="pb-6">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <span
              className="bento-pill"
              style={{
                backgroundColor: 'var(--tint-rose-bg)',
                color: 'var(--tint-rose-fg)',
              }}
            >
              Companion Atelier
            </span>
            <h1
              className="mt-3 font-serif text-3xl font-bold tracking-tight text-balance sm:text-[2.25rem] sm:leading-[1.15]"
              style={{ color: 'var(--text-primary)' }}
            >
              Essays, study monographs &amp; structured knowledge
            </h1>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Curated reading with neural audio narration, interactive editions, AI study companion, and instant unlocks.
            </p>
          </div>

          <form onSubmit={handleSearchForm} className="relative w-full lg:w-80">
            <div className="bento-input flex items-center rounded-full px-3.5">
              <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-secondary)' }} />
              <input
                type="search"
                value={searchDraft}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder="Search essays or #tags…"
                className="h-10 w-full bg-transparent px-2.5 text-sm outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
              {searchDraft && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchDraft('');
                    onSearchSubmit('');
                  }}
                  className="cursor-pointer rounded-full p-1 hover:bg-black/5 dark:hover:bg-white/5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {searchFocused && recentSearches.length > 0 && (
              <div
                className="absolute right-0 left-0 z-20 mt-1.5 rounded-lg border p-2 shadow-lg"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div className="flex items-center justify-between px-2 py-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  <span>Recent searches</span>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleDeleteHistory();
                    }}
                    className="cursor-pointer hover:underline"
                  >
                    Clear all
                  </button>
                </div>
                {recentSearches.map((item) => (
                  <div
                    key={item.query}
                    className="flex items-center justify-between rounded px-2 py-1.5 text-xs hover:opacity-80"
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSearchDraft(item.query);
                        onSearchSubmit(item.query);
                        setSearchFocused(false);
                      }}
                      className="flex flex-1 cursor-pointer items-center gap-2 text-left"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Clock className="h-3 w-3" style={{ color: 'var(--text-secondary)' }} />
                      <span className="truncate">{item.query}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${item.query}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleDeleteHistory(item.query);
                      }}
                      className="cursor-pointer p-1"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </form>
        </div>

        {/* Interactive category filter segmented bar */}
        <div
          role="tablist"
          aria-label="Filter articles by category"
          className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-1 md:hidden"
        >
          {FEED_CATEGORIES.map((cat) => {
            const active = activeCategory === cat;
            const Icon = FEED_CATEGORY_ICONS[cat] ?? LayoutGrid;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onCategoryChange(cat)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-all"
                style={{
                  backgroundColor: active ? 'var(--accent-ink)' : 'var(--bg-muted)',
                  color: active ? 'var(--text-inverse)' : 'var(--text-secondary)',
                }}
              >
                <Icon className="h-3.5 w-3.5" />
                {cat}
              </button>
            );
          })}
        </div>
      </section>

      {/* Active search indicator */}
      {searchQuery && (
        <div className="mt-5 flex items-center justify-between text-xs" style={{ color: 'var(--text-secondary)' }}>
          <span>
            Showing results for <strong style={{ color: 'var(--text-primary)' }}>“{searchQuery}”</strong>
          </span>
          <button
            type="button"
            onClick={() => onSearchSubmit('')}
            className="cursor-pointer font-semibold underline underline-offset-4"
            style={{ color: 'var(--accent-brand)' }}
          >
            Reset search
          </button>
        </div>
      )}

      {/* Loading skeleton */}
      {loading ? (
        <>
          <div
            className="mt-6 h-[280px] animate-pulse rounded-xl border sm:h-[340px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          />
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-80 animate-pulse rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            />
            ))}
          </div>
        </>
      ) : connectionError && posts.length === 0 ? (
        <div className="bento-tile mt-10 px-6 py-14 text-center">
          <h2 className="font-serif text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Waking up Companion…
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm" style={{ color: 'var(--text-secondary)' }}>
            The server took a little longer to respond. Tap below to reconnect immediately.
          </p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="bento-btn-primary mt-5 h-9 cursor-pointer px-5 text-xs"
            >
              Reconnect Now
            </button>
          )}
        </div>
      ) : posts.length === 0 ? (
        <div
          className="mt-10 rounded-xl border px-6 py-16 text-center"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <h2 className="font-serif text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>
            No matching articles found
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm" style={{ color: 'var(--text-secondary)' }}>
            Try clearing your filter or search terms, or publish a fresh essay to start this collection.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            {(searchQuery || activeCategory !== 'All') && (
              <button
                type="button"
                onClick={() => {
                  onCategoryChange('All');
                  onSearchSubmit('');
                }}
                className="cursor-pointer rounded-md border px-4 py-2 text-xs font-semibold"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
              >
                Show All Articles
              </button>
            )}
            {canManagePosts(user) && (
              <button
                type="button"
                onClick={onOpenComposer}
                className="cursor-pointer rounded-md px-4 py-2 text-xs font-semibold"
                style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
              >
                Write First Post
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-6 space-y-10">
          {/* Tier 1: contained hero — a rounded image inside the page gutter
              (never edge-to-edge, never full-screen), featuring the lead
              edition. The post cover wins; the bundled editorial photo is
              the fallback. Everything below sits under this hero. */}
          {leadPost && (
            <article
              onClick={() => onOpenPost(leadPost)}
              className="group relative h-[270px] cursor-pointer overflow-hidden rounded-[5px] sm:h-[340px] lg:h-[380px]"
              style={{ backgroundColor: 'var(--bg-muted)' }}
            >
              <img
                src={leadPost.coverImage || heroArchitecture}
                alt={leadPost.title}
                loading="eager"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (!img.dataset.fallback) {
                    img.dataset.fallback = 'true';
                    img.src = heroArchitecture;
                  }
                }}
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/28 to-black/5"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 text-white sm:p-7">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white/18 px-3 py-1 text-[10px] font-bold tracking-[0.12em] uppercase backdrop-blur-md">
                    Featured edition
                  </span>
                  <span className="rounded-full bg-white/14 px-3 py-1 text-[10px] font-semibold tracking-[0.08em] uppercase backdrop-blur-md">
                    {leadPost.category || 'Editorial'}
                  </span>
                </div>
                <h2 className="mt-3 max-w-2xl font-serif text-2xl leading-tight font-bold tracking-tight text-balance sm:text-4xl">
                  {leadPost.title}
                </h2>
                <p className="mt-2 hidden max-w-2xl text-sm leading-relaxed text-white/85 sm:line-clamp-2">
                  {stripMarkdownExcerpt(leadPost.content, 180)}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-white/85">
                  <span className="font-semibold text-white">{leadPost.author}</span>
                  <span aria-hidden="true">·</span>
                  <span>{timeAgo(leadPost.createdAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {leadPost.productType === 'game'
                      ? 'Interactive'
                      : estimateReadingTime(leadPost.content)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatPrice(leadPost.price)}</span>
                  <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black transition-transform group-hover:translate-x-0.5">
                    Read now
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </article>
          )}

          {/* Tier 2: Secondary Editorial Grid */}
          {secondaryPosts.length > 0 && (
            <section>
              {leadPost && (
                <div className="mb-5 flex items-baseline justify-between">
                  <h2
                    className="font-serif text-xl font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Latest from the archive
                  </h2>
                  <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                    {posts.length} editions
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3">
                {secondaryPosts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    variant="grid"
                    isBookmarked={bookmarkedIds.includes(post.id)}
                    onOpen={onOpenPost}
                    onToggleLike={onToggleLike}
                    onToggleBookmark={onToggleBookmark}
                    onShare={onShare}
                  />
                ))}
              </div>
            </section>
          )}

          {hasMore && (
            <div className="flex justify-center pt-4">
              <button
                type="button"
                onClick={onLoadMore}
                disabled={loadingMore}
                className="bento-btn-soft cursor-pointer px-6 py-2.5 text-xs disabled:opacity-50"
              >
                {loadingMore ? 'Loading more…' : 'Load More Editions'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
