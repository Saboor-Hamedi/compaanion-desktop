import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  FileText,
  Gamepad2,
  GraduationCap,
  Heart,
  LayoutGrid,
  List,
  Loader2,
  LockOpen,
  LogOut,
  Settings,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { api } from '../../services/api.ts';
import type { Post } from '../../types/index.ts';
import { formatPrice, timeAgo } from '../../utils/format.ts';
import { productTypeMeta } from '../../utils/products.ts';
import { canManagePosts, ROLE_META } from '../../utils/roles.ts';
import { CoverMedia } from '../ui/CoverMedia.tsx';

interface ProfileViewProps {
  posts: Post[];
  bookmarkedIds: string[];
  onOpenPost: (post: Post) => void;
  onNavigateSettings: () => void;
  onNavigateAuth: () => void;
  onNavigateStore?: () => void;
}

export function ProfileView({
  posts,
  bookmarkedIds,
  onOpenPost,
  onNavigateSettings,
  onNavigateAuth,
  onNavigateStore,
}: ProfileViewProps) {
  const { user, logout } = useAuth();
  const isCreator = canManagePosts(user);
  const [libraryTab, setLibraryTab] = useState<'authored' | 'purchased' | 'saved' | 'liked'>(
    isCreator ? 'authored' : 'purchased'
  );
  const PROFILE_LAYOUT_KEY = 'companion_profile_layout';
  const [viewLayout, setViewLayout] = useState<'grid' | 'list'>(() => {
    try {
      return window.localStorage.getItem(PROFILE_LAYOUT_KEY) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const handleSetLayout = (next: 'grid' | 'list') => {
    setViewLayout(next);
    try {
      window.localStorage.setItem(PROFILE_LAYOUT_KEY, next);
    } catch {
      // Ignore storage error
    }
  };
  const [serverLibrary, setServerLibrary] = useState<{
    authored: Post[];
    owned: Post[];
    liked: Post[];
    saved: Post[];
  } | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  useEffect(() => {
    setLibraryTab(isCreator ? 'authored' : 'purchased');
  }, [isCreator]);

  useEffect(() => {
    if (!user) {
      setServerLibrary(null);
      return;
    }
    let active = true;
    setLoadingCatalog(true);
    api
      .getMyLibrary()
      .then((lib) => {
        if (active) {
          setServerLibrary({
            authored: lib.authored,
            owned: lib.owned,
            liked: lib.liked,
            saved: lib.saved,
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, [isCreator, user]);

  const allKnownPosts = useMemo(() => {
    const byId = new Map<string, Post>();
    if (serverLibrary) {
      for (const p of [
        ...serverLibrary.authored,
        ...serverLibrary.owned,
        ...serverLibrary.liked,
        ...serverLibrary.saved,
      ]) {
        byId.set(p.id, p);
      }
    }
    for (const p of posts) byId.set(p.id, p);
    return Array.from(byId.values());
  }, [serverLibrary, posts]);

  const authoredPosts = useMemo(
    () =>
      user && isCreator
        ? serverLibrary
          ? serverLibrary.authored
          : allKnownPosts.filter((p) => p.authorId === user.id)
        : [],
    [allKnownPosts, isCreator, serverLibrary, user]
  );
  const purchasedPosts = useMemo(
    () =>
      serverLibrary
        ? serverLibrary.owned
        : allKnownPosts.filter((p) => p.hasPurchased && p.price > 0),
    [allKnownPosts, serverLibrary]
  );
  const savedPosts = useMemo(() => {
    const map = new Map<string, Post>();
    if (serverLibrary) {
      for (const p of serverLibrary.saved) map.set(p.id, p);
    }
    for (const p of allKnownPosts) {
      if (bookmarkedIds.includes(p.id)) map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [allKnownPosts, bookmarkedIds, serverLibrary]);
  const likedPosts = useMemo(
    () => (serverLibrary ? serverLibrary.liked : allKnownPosts.filter((p) => p.isLiked)),
    [allKnownPosts, serverLibrary]
  );

  const initials = (user?.fullName || 'Guest Reader')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  const activeList =
    libraryTab === 'authored'
      ? authoredPosts
      : libraryTab === 'purchased'
      ? purchasedPosts
      : libraryTab === 'saved'
      ? savedPosts
      : likedPosts;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
      {/* Borderless, shadowless 5px Profile Hero */}
      <section className="rounded-[5px] p-5 sm:p-6" style={{ backgroundColor: 'var(--bg-surface)' }}>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5">
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.fullName}
                referrerPolicy="no-referrer"
                className="h-14 w-14 rounded-full border object-cover"
                style={{ borderColor: 'var(--border-hairline)' }}
              />
            ) : (
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border font-serif text-lg font-bold"
                style={{
                  backgroundColor: 'var(--tint-rose-bg)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--tint-rose-fg)',
                }}
              >
                {initials}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  className="font-serif text-xl font-bold tracking-tight sm:text-2xl"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {user ? user.fullName : 'Guest Reader'}
                </h1>
                {user && (
                  <span
                    className="bento-pill uppercase"
                    style={{
                      backgroundColor: 'var(--tint-accent-bg)',
                      color: 'var(--accent-brand)',
                    }}
                  >
                    {ROLE_META[user.role].label}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
                {user
                  ? user.email
                  : 'Sign in to unlock games, sync bookmarks, and keep your purchases forever.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={onNavigateSettings}
                  className="bento-btn-soft h-9 cursor-pointer px-3.5 text-xs"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>Settings</span>
                </button>
                <button
                  type="button"
                  onClick={logout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="bento-btn-soft h-9 w-9 cursor-pointer p-0"
                  style={{ color: 'var(--status-error)' }}
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onNavigateAuth}
                className="bento-btn-primary h-9 cursor-pointer px-4 text-xs"
              >
                Sign In or Create Account
              </button>
            )}
          </div>
        </div>

        {/* Clean unified inline vault tabs inside the identity tile */}
        <div
          className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="bento-well inline-flex flex-wrap items-center gap-1 rounded-full p-1">
            {[
              ...(isCreator
                ? [
                    {
                      id: 'authored' as const,
                      label: 'My Posts',
                      count: authoredPosts.length,
                      icon: FileText,
                      tintBg: 'var(--tint-lesson-bg)',
                      tintFg: 'var(--tint-lesson-fg)',
                    },
                  ]
                : []),
              {
                id: 'purchased' as const,
                label: 'Owned',
                count: purchasedPosts.length,
                icon: LockOpen,
                tintBg: 'var(--tint-game-bg)',
                tintFg: 'var(--tint-game-fg)',
              },
              {
                id: 'saved' as const,
                label: 'Saved',
                count: savedPosts.length,
                icon: Bookmark,
                tintBg: 'var(--tint-amber-bg)',
                tintFg: 'var(--tint-amber-fg)',
              },
              {
                id: 'liked' as const,
                label: 'Liked',
                count: likedPosts.length,
                icon: Heart,
                tintBg: 'var(--tint-rose-bg)',
                tintFg: 'var(--tint-rose-fg)',
              },
            ].map((tab) => {
              const active = libraryTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLibraryTab(tab.id)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all"
                  style={{
                    backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: active ? '0 2px 8px -4px rgba(0,0,0,0.18)' : 'none',
                  }}
                >
                  <Icon className="h-3.5 w-3.5" style={{ color: active ? tab.tintFg : undefined }} />
                  <span>{tab.label}</span>
                  <span
                    className="rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums"
                    style={{
                      backgroundColor: active ? tab.tintBg : 'transparent',
                      color: active ? tab.tintFg : 'var(--text-secondary)',
                    }}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {loadingCatalog && (
              <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Syncing…
              </span>
            )}
            <div
              className="inline-flex items-center gap-0.5 rounded-[5px] p-0.5"
              style={{ backgroundColor: 'var(--bg-muted)' }}
              role="group"
              aria-label="Profile post layout"
            >
              <button
                type="button"
                onClick={() => handleSetLayout('grid')}
                aria-pressed={viewLayout === 'grid'}
                title="Grid view"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[5px] transition-colors"
                style={{
                  backgroundColor: viewLayout === 'grid' ? 'var(--bg-surface)' : 'transparent',
                  color: viewLayout === 'grid' ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleSetLayout('list')}
                aria-pressed={viewLayout === 'list'}
                title="List view"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[5px] transition-colors"
                style={{
                  backgroundColor: viewLayout === 'list' ? 'var(--bg-surface)' : 'transparent',
                  color: viewLayout === 'list' ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Single Unified Visual Bento Vault Grid (zero duplicate lists) */}
      <section className="mt-5">
        {activeList.length === 0 ? (
          <div className="bento-tile flex flex-col items-center px-6 py-12 text-center">
            <span
              className="inline-flex h-12 w-12 items-center justify-center rounded-2xl"
              style={{
                backgroundColor:
                  libraryTab === 'purchased'
                    ? 'var(--tint-game-bg)'
                    : libraryTab === 'saved'
                    ? 'var(--tint-amber-bg)'
                    : 'var(--tint-rose-bg)',
                color:
                  libraryTab === 'purchased'
                    ? 'var(--tint-game-fg)'
                    : libraryTab === 'saved'
                    ? 'var(--tint-amber-fg)'
                    : 'var(--tint-rose-fg)',
              }}
            >
              {libraryTab === 'purchased' ? (
                <ShoppingBag className="h-5 w-5" />
              ) : libraryTab === 'saved' ? (
                <Bookmark className="h-5 w-5" />
              ) : (
                <Heart className="h-5 w-5" />
              )}
            </span>
            <h2 className="mt-3.5 font-serif text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
              {libraryTab === 'purchased'
                ? 'Your Personal Vault is ready'
                : libraryTab === 'saved'
                ? 'No saved bookmarks yet'
                : 'No liked editions yet'}
            </h2>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {libraryTab === 'purchased'
                ? 'Unlock interactive games, lessons, and premium editions once — play and read them forever across desktop, web, and mobile.'
                : libraryTab === 'saved'
                ? 'Tap the bookmark icon on any post or product to keep it right here.'
                : 'Posts you appreciate will be collected in this tab.'}
            </p>
            {libraryTab === 'purchased' && onNavigateStore && (
              <button
                type="button"
                onClick={onNavigateStore}
                className="bento-btn-primary mt-5 h-9 cursor-pointer px-5 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Explore the Store</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ) : (
          <div
            className={
              viewLayout === 'list'
                ? 'flex flex-col gap-2.5'
                : 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'
            }
          >
            {activeList.map((post) => {
              const meta = productTypeMeta(post.productType);
              const isOwned = post.hasPurchased && post.price > 0;
              const typeTint =
                post.productType === 'game'
                  ? { bg: 'var(--tint-game-bg)', fg: 'var(--tint-game-fg)' }
                  : post.productType === 'lesson'
                  ? { bg: 'var(--tint-lesson-bg)', fg: 'var(--tint-lesson-fg)' }
                  : { bg: 'var(--tint-article-bg)', fg: 'var(--tint-article-fg)' };

              if (viewLayout === 'grid') {
                return (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => onOpenPost(post)}
                    className="bento-tile bento-tile-interactive group flex h-full flex-col overflow-hidden text-left"
                  >
                    <div className="p-2 pb-0">
                      <div className="relative overflow-hidden rounded-[5px]">
                        <CoverMedia
                          src={post.coverImage}
                          alt={post.title}
                          title={post.title}
                          category={post.category}
                          thumbnailStyle={post.thumbnailStyle}
                          className="aspect-[16/10] w-full transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      </div>
                    </div>
                    <div className="flex flex-1 flex-col justify-between p-3.5">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className="bento-pill text-[10px]"
                            style={{ backgroundColor: typeTint.bg, color: typeTint.fg }}
                          >
                            {meta.label}
                          </span>
                          {post.status === 'private' && (
                            <span
                              className="bento-pill text-[10px]"
                              style={{ backgroundColor: 'var(--tint-amber-bg)', color: 'var(--tint-amber-fg)' }}
                            >
                              Draft
                            </span>
                          )}
                        </div>
                        <p
                          className="mt-2 line-clamp-2 font-serif text-[15px] font-bold leading-snug"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {post.title}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                          <span
                            className="font-mono font-medium"
                            style={{ color: isOwned ? 'var(--tint-game-fg)' : 'var(--text-secondary)' }}
                          >
                            {isOwned ? 'Unlocked' : post.price > 0 ? formatPrice(post.price) : 'Free'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{timeAgo(post.createdAt)}</span>
                        </div>
                      </div>
                      <div className="mt-3 flex items-center justify-end text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--accent-brand)' }}>
                          {post.productType === 'game' ? 'Play' : 'Open'}
                          <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </div>
                  </button>
                );
              }

              return (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => onOpenPost(post)}
                  className="bento-tile bento-tile-interactive group flex items-center gap-3.5 p-2.5 text-left"
                >
                  <div
                    className="h-16 w-24 shrink-0 overflow-hidden rounded-[5px]"
                    style={{ border: '1px solid var(--border-hairline)' }}
                  >
                    <CoverMedia
                      src={post.coverImage}
                      alt={post.title}
                      title={post.title}
                      category={post.category}
                      thumbnailStyle={post.thumbnailStyle}
                      className="h-full w-full transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="bento-pill text-[10px]"
                        style={{ backgroundColor: typeTint.bg, color: typeTint.fg }}
                      >
                        {post.productType === 'game' ? (
                          <Gamepad2 className="h-3 w-3" />
                        ) : post.productType === 'lesson' ? (
                          <GraduationCap className="h-3 w-3" />
                        ) : null}
                        {meta.label}
                      </span>
                      {post.status === 'private' && (
                        <span
                          className="bento-pill text-[10px]"
                          style={{ backgroundColor: 'var(--tint-amber-bg)', color: 'var(--tint-amber-fg)' }}
                        >
                          Draft
                        </span>
                      )}
                    </div>
                    <p
                      className="mt-1 truncate font-serif text-[15px] font-bold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {post.title}
                    </p>
                    <div
                      className="mt-0.5 flex items-center justify-between text-[10px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span
                          className="font-mono font-medium"
                          style={{ color: isOwned ? 'var(--tint-game-fg)' : 'var(--text-secondary)' }}
                        >
                          {isOwned ? 'Unlocked' : post.price > 0 ? formatPrice(post.price) : 'Free'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{timeAgo(post.createdAt)}</span>
                      </span>
                      <span
                        className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold"
                        style={{ color: 'var(--accent-brand)' }}
                      >
                        {post.productType === 'game' ? 'Play' : 'Open'}
                        <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
