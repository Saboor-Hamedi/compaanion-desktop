import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  FileText,
  Gamepad2,
  GraduationCap,
  Loader2,
  LockOpen,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { api } from '../../services/api.ts';
import type { Post, StoreSort } from '../../types/index.ts';
import { PRODUCT_TYPE_META, PRODUCT_TYPE_ORDER, type StoreFilter } from '../../utils/products.ts';
import { canManagePosts } from '../../utils/roles.ts';
import { PostCard } from '../posts/PostCard.tsx';
import { BentoSelect } from '../ui/BentoSelect.tsx';
import { useNotifications } from '../../context/NotificationContext.tsx';

interface StoreViewProps {
  filter: StoreFilter;
  onFilterChange: (filter: StoreFilter) => void;
  bookmarkedIds: string[];
  onOpenPost: (post: Post) => void;
  onToggleLike: (post: Post) => void;
  onToggleBookmark: (post: Post) => void;
  onShare: (post: Post) => void;
  onOpenComposer: () => void;
}

const TYPE_ICONS: Record<StoreFilter, React.ComponentType<{ className?: string }>> = {
  all: BookOpen,
  article: FileText,
  lesson: GraduationCap,
  game: Gamepad2,
};

const SORT_OPTIONS: Array<{ id: StoreSort; label: string }> = [
  { id: 'newest', label: 'Newest first' },
  { id: 'price-low', label: 'Price: low to high' },
  { id: 'price-high', label: 'Price: high to low' },
];

const PAGE_SIZE = 12;

export function StoreView({
  filter,
  onFilterChange,
  bookmarkedIds,
  onOpenPost,
  onToggleLike,
  onToggleBookmark,
  onShare,
  onOpenComposer,
}: StoreViewProps) {
  const { user } = useAuth();
  const { notify } = useNotifications();
  const canPublish = canManagePosts(user);

  const [sort, setSort] = useState<StoreSort>('newest');
  const [purchasedOnly, setPurchasedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [searchDraft, setSearchDraft] = useState('');
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [productModelReady, setProductModelReady] = useState<boolean | null>(null);

  const requestId = useRef(0);

  useEffect(() => {
    let active = true;
    api
      .getSystemStatus()
      .then((status) => {
        if (active) setProductModelReady(status.productModelReady);
      })
      .catch(() => {
        if (active) setProductModelReady(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const load = useCallback(
    async (reset: boolean) => {
      const id = ++requestId.current;
      if (reset) {
        setLoading(true);
        setPosts([]);
        setNextCursor(null);
        setHasMore(false);
      } else {
        setLoadingMore(true);
      }

      try {
        const res = await api.listPosts({
          productType: filter,
          sort,
          search: query || undefined,
          limit: sort === 'newest' ? PAGE_SIZE : 50,
          cursor: reset ? null : nextCursor,
          includePrivate: canPublish,
        });
        if (id !== requestId.current) return;
        setPosts((prev) => (reset ? res.posts : [...prev, ...res.posts]));
        setHasMore(res.hasMore);
        setNextCursor(res.nextCursor);
      } catch (err) {
        if (id !== requestId.current) return;
        notify(
          'Could not load the store',
          err instanceof Error ? err.message : 'Please try again shortly.',
          'error'
        );
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [filter, sort, query, nextCursor, canPublish, notify]
  );

  useEffect(() => {
    void load(true);
    // Only re-run for filter/sort/search changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, sort, query]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setQuery(searchDraft.trim());
  };

  const clearSearch = () => {
    setSearchDraft('');
    setQuery('');
  };

  const counts = useMemo(() => {
    const result: Record<StoreFilter, number> = { all: posts.length, article: 0, lesson: 0, game: 0 };
    for (const post of posts) {
      result[post.productType] += 1;
    }
    return result;
  }, [posts]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <section className="pb-6">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <span
              className="bento-pill"
              style={{
                backgroundColor: 'var(--tint-lesson-bg)',
                color: 'var(--tint-lesson-fg)',
              }}
            >
              The Companion Store
            </span>
            <h1
              className="mt-3 font-serif text-3xl font-bold tracking-tight text-balance sm:text-[2.25rem] sm:leading-[1.15]"
              style={{ color: 'var(--text-primary)' }}
            >
              Interactive fiction, games, lessons &amp; indie downloads
            </h1>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              One library across web, mobile, and desktop. Buy once, then read, play, or learn
              on any device.
            </p>
          </div>

          {canPublish && (
            <button
              type="button"
              onClick={onOpenComposer}
              className="bento-btn-primary h-10 shrink-0 cursor-pointer px-5 text-sm"
            >
              <Plus className="h-4 w-4" />
              Publish a product
            </button>
          )}
        </div>

        <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Product type"
            className="flex flex-wrap items-center gap-1.5 md:hidden"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              onClick={() => onFilterChange('all')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors"
              style={{
                borderColor: filter === 'all' ? 'var(--accent-brand)' : 'var(--border-hairline)',
                backgroundColor: filter === 'all' ? 'var(--accent-brand)' : 'transparent',
                color: filter === 'all' ? '#fff' : 'var(--text-secondary)',
              }}
            >
              <BookOpen className="h-3.5 w-3.5" />
              All
              {filter === 'all' && counts.all > 0 && (
                <span className="tabular-nums opacity-75">{counts.all}</span>
              )}
            </button>
            {PRODUCT_TYPE_ORDER.map((type) => {
              const Icon = TYPE_ICONS[type];
              const meta = PRODUCT_TYPE_META[type];
              const active = filter === type;
              return (
                <button
                  key={type}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onFilterChange(type)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors"
                  style={{
                    borderColor: active ? meta.accent : 'var(--border-hairline)',
                    backgroundColor: active ? meta.accent : 'transparent',
                    color: active ? '#fff' : 'var(--text-secondary)',
                  }}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {meta.plural}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <form onSubmit={handleSearch} className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--text-secondary)' }}
              />
              <input
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder="Search the store"
                aria-label="Search the store"
                className="bento-input h-9 w-full rounded-full pr-8 pl-9 text-sm sm:w-60"
              />
              {searchDraft && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </form>

            <BentoSelect
              id="store-sort"
              ariaLabel="Sort products"
              value={sort}
              onChange={(next) => setSort(next as StoreSort)}
              options={SORT_OPTIONS.map((option) => ({
                value: option.id,
                label: option.label,
              }))}
              className="min-w-[172px]"
            />

            {user && (
              <button
                type="button"
                onClick={() => setPurchasedOnly((v) => !v)}
                aria-pressed={purchasedOnly}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap transition-all"
                style={{
                  backgroundColor: purchasedOnly ? 'var(--tint-game-bg)' : 'var(--bg-muted)',
                  borderColor: purchasedOnly ? 'var(--tint-game-fg)' : 'var(--border-hairline)',
                  color: purchasedOnly ? 'var(--tint-game-fg)' : 'var(--text-primary)',
                }}
              >
                <LockOpen className="h-3.5 w-3.5" />
                <span>Purchased</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {canPublish && productModelReady === false && (
        <div
          className="mt-6 flex items-start gap-3 rounded-lg border p-4 text-sm"
          style={{
            borderColor: '#d9a441',
            backgroundColor: 'color-mix(in srgb, #d9a441 12%, var(--bg-surface))',
            color: 'var(--text-primary)',
          }}
          role="status"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: '#b47a12' }} />
          <div>
            <p className="font-semibold">Product model migration not applied</p>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Lessons and games currently save as articles. Run
              <code className="mx-1 rounded px-1 py-0.5" style={{ backgroundColor: 'var(--bg-muted)' }}>
                supabase/migrations/20261206_products.sql
              </code>
              in the Supabase SQL editor, then restart the server.
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20" style={{ color: 'var(--text-secondary)' }}>
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          <span className="text-sm">Loading the catalogue…</span>
        </div>
      ) : (purchasedOnly ? posts.filter((p) => p.hasPurchased) : posts).length === 0 ? (
        <div className="py-20 text-center">
          <p className="font-serif text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>
            Nothing here yet
          </p>
          <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
            {purchasedOnly
              ? 'You have not purchased any products matching this filter yet.'
              : query
              ? `No products match “${query}”. Try another search.`
              : 'New products will appear here as soon as they are published.'}
          </p>
        </div>
      ) : (
        <>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {(purchasedOnly ? posts.filter((p) => p.hasPurchased) : posts).map((post) => (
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

          {hasMore && sort === 'newest' && (
            <div className="mt-10 flex justify-center">
              <button
                type="button"
                onClick={() => void load(false)}
                disabled={loadingMore}
                className="bento-btn-soft h-10 cursor-pointer px-6 text-sm disabled:cursor-wait disabled:opacity-60"
              >
                {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
                Load more
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
