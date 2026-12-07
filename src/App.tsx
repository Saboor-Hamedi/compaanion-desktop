import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CommandPalette } from './components/desktop/CommandPalette.tsx';
import { UpdatePromptModal } from './components/desktop/UpdatePromptModal.tsx';
import { ActivityBar } from './components/layout/ActivityBar.tsx';
import { BottomBar, type NavRoute } from './components/layout/BottomBar.tsx';
import { Titlebar } from './components/titlebar/Titlebar.tsx';
import { PayPalCheckoutModal } from './components/payments/PayPalCheckoutModal.tsx';
import { PostCreatorModal } from './components/posts/PostCreatorModal.tsx';
import { PostDetailView } from './components/posts/PostDetailView.tsx';
import { ErrorBoundary } from './components/ui/ErrorBoundary.tsx';
import { ToastContainer } from './components/ui/ToastContainer.tsx';
import { AiTutorView } from './components/views/AiTutorView.tsx';
import { AuthView } from './components/views/AuthView.tsx';
import { FeedView } from './components/views/FeedView.tsx';
import { ProfileView } from './components/views/ProfileView.tsx';
import { SettingsView } from './components/views/SettingsView.tsx';
import { StoreView } from './components/views/StoreView.tsx';
import { WorkView } from './components/views/WorkView.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { NotificationProvider, useNotifications } from './context/NotificationContext.tsx';
import { ThemeProvider, useTheme } from './context/ThemeContext.tsx';
import { api } from './services/api.ts';
import {
  APP_VERSION,
  checkForDesktopUpdates,
  detectPlatformSync,
  getDesktopEnvironment,
  getModifierKeyLabel,
  getPendingDesktopUpdate,
  isTauriRuntime,
  setDesktopWindowTitle,
  subscribeDesktopMenuEvents,
  type DesktopEnvironmentInfo,
  type PendingDesktopUpdate,
} from './services/desktop.ts';
import type { Post, ReadingTheme } from './types/index.ts';
import { getOfflinePost, removeOfflinePost, saveOfflinePost } from './utils/offlineCache.ts';
import { loadBookmarkedPostIds, toggleBookmarkPostId } from './utils/posts.ts';
import type { StoreFilter } from './utils/products.ts';
import { canManagePosts, isAdmin } from './utils/roles.ts';

const THEME_CYCLE: ReadingTheme[] = ['paper', 'warm', 'night'];

function CompanionShell() {
  const { user } = useAuth();
  const { notify } = useNotifications();
  const { mode, setThemeMode } = useTheme();

  const [route, setRoute] = useState<NavRoute>('feed');
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);

  const FEED_CACHE_KEY = 'companion_cached_feed_v1';
  const [posts, setPosts] = useState<Post[]>(() => {
    try {
      const raw = window.localStorage.getItem(FEED_CACHE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Post[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [loadingPosts, setLoadingPosts] = useState(() => posts.length === 0);
  const [feedError, setFeedError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState('All');
  const [storeFilter, setStoreFilter] = useState<StoreFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>(loadBookmarkedPostIds);
  const inFlightLikesRef = useRef<Set<string>>(new Set());

  // Hydrate server-synced bookmarks when signed in
  useEffect(() => {
    if (!user) return;
    let active = true;
    api
      .getMyLibrary()
      .then((lib) => {
        if (!active || !Array.isArray(lib.savedIds) || lib.savedIds.length === 0) return;
        setBookmarkedIds((prev) => Array.from(new Set([...lib.savedIds, ...prev])));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<Post | null>(null);
  const [paypalPost, setPaypalPost] = useState<Post | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState<PendingDesktopUpdate | null>(null);
  const [updatePromptVisible, setUpdatePromptVisible] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);

  const [desktopEnv, setDesktopEnv] = useState<DesktopEnvironmentInfo>(() => {
    const detected = detectPlatformSync();
    return {
      platform: detected,
      arch: 'browser',
      modifierKey: getModifierKeyLabel(detected),
      tauriVersion: null,
      appVersion: APP_VERSION,
      isDesktop: false,
    };
  });

  useEffect(() => {
    let active = true;
    getDesktopEnvironment().then((env) => {
      if (active) setDesktopEnv(env);
    });
    // VS Code-style startup check: if a previous session silently downloaded an update,
    // immediately offer installation when the user opens the app.
    getPendingDesktopUpdate().then((staged) => {
      if (active && staged) {
        setPendingUpdate(staged);
        setUpdatePromptVisible(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleCheckForUpdates = useCallback(async () => {
    if (checkingUpdates) return;
    setCheckingUpdates(true);
    try {
      const res = await checkForDesktopUpdates();
      if (res.status === 'ready' && res.pending) {
        setPendingUpdate(res.pending);
        setUpdatePromptVisible(true);
      } else if (res.status === 'error') {
        notify('Update check failed', res.error || 'Could not reach GitHub Releases.', 'error');
      } else {
        notify(
          'Companion is up to date',
          `You are running the latest version (v${res.currentVersion}).`,
          'info'
        );
      }
    } catch (err) {
      notify(
        'Update check failed',
        err instanceof Error ? err.message : 'Unable to check for updates right now.',
        'error'
      );
    } finally {
      setCheckingUpdates(false);
    }
  }, [checkingUpdates, notify]);

  const fetchFeed = useCallback(
    async (opts?: { cursor?: string | null; append?: boolean }) => {
      if (opts?.append) {
        setLoadingMore(true);
      } else {
        setFeedError(false);
        setLoadingPosts((prev) => prev || posts.length === 0);
      }
      try {
        const res = await api.listPosts({
          category: activeCategory,
          search: searchQuery,
          cursor: opts?.cursor ?? null,
          limit: 12,
          includePrivate: canManagePosts(user),
        });
        setPosts((prev) => (opts?.append ? [...prev, ...res.posts] : res.posts));
        setHasMore(res.hasMore);
        setNextCursor(res.nextCursor);
        setFeedError(false);
        if (!opts?.append && activeCategory === 'All' && !searchQuery) {
          try {
            window.localStorage.setItem(FEED_CACHE_KEY, JSON.stringify(res.posts));
          } catch {
            // Ignore quota errors
          }
        }
      } catch {
        setFeedError(true);
      } finally {
        setLoadingPosts(false);
        setLoadingMore(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeCategory, searchQuery, user]
  );

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  // Sync window title across Web, macOS, Windows, and Linux desktop windows
  useEffect(() => {
    const title = selectedPost
      ? `${selectedPost.title} — Companion`
      : route === 'store'
      ? 'Store — Companion'
      : route === 'ai'
      ? 'AI Tutor — Companion'
      : route === 'profile'
      ? 'Profile & Library — Companion'
      : route === 'settings'
      ? 'Settings — Companion'
      : 'Companion — AI Reading & Knowledge Platform';
    void setDesktopWindowTitle(title);
  }, [route, selectedPost]);

  // Handle deep links like /post/:id or /payment/success?postId=...&token=...
  useEffect(() => {
    const { pathname, search } = window.location;
    const params = new URLSearchParams(search);

    if (pathname.startsWith('/post/')) {
      const id = pathname.replace('/post/', '').trim();
      if (id) {
        api
          .getPost(id)
          .then((post) => {
            setSelectedPost(post);
            setRoute('feed');
          })
          .catch(() => {});
      }
    } else if (pathname === '/payment/success') {
      const postId = params.get('postId');
      if (postId) {
        notify(
          'Returned from PayPal',
          'Open the article and click Verify PayPal Payment if not already unlocked.',
          'info',
          true
        );
        api
          .getPost(postId)
          .then((post) => {
            setSelectedPost(post);
            if (!post.hasPurchased) setPaypalPost(post);
          })
          .catch(() => {});
      }
    } else if (pathname === '/payment/cancel') {
      notify('Checkout canceled', 'You can unlock the edition anytime via PayPal.', 'info', true);
    }
  }, [notify]);

  // Logout must close privileged surfaces: settings and the admin-only AI
  // Tutor both fall back to the feed when the session ends.
  useEffect(() => {
    if (!user && (route === 'settings' || route === 'ai')) {
      setSelectedPost(null);
      setRoute('feed');
    }
  }, [route, user]);

  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const scrollToTop = useCallback(() => {
    scrollViewportRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigate = useCallback(
    (nextRoute: NavRoute) => {
      if (nextRoute === 'settings' && !user) {
        setSelectedPost(null);
        setRoute('auth');
        scrollToTop();
        return;
      }
      // AI Tutor is admin-only — silently redirect everyone else.
      if (nextRoute === 'ai' && !isAdmin(user)) {
        setSelectedPost(null);
        setRoute('feed');
        scrollToTop();
        return;
      }
      setSelectedPost(null);
      setRoute(nextRoute);
      scrollToTop();
    },
    [scrollToTop, user]
  );

  const cycleTheme = useCallback(() => {
    const nextIdx = (THEME_CYCLE.indexOf(mode) + 1) % THEME_CYCLE.length;
    setThemeMode(THEME_CYCLE[nextIdx]);
  }, [mode, setThemeMode]);

  const handleFeedCategory = useCallback((category: string) => {
    setSelectedPost(null);
    setActiveCategory(category);
  }, []);

  const handleStoreFilter = useCallback((filter: StoreFilter) => {
    setSelectedPost(null);
    setStoreFilter(filter);
  }, []);

  const sectionLabel = selectedPost
    ? 'Reading'
    : route === 'store'
    ? 'Store'
    : route === 'work'
    ? 'Work'
    : route === 'ai'
    ? 'AI Reading Tutor'
    : route === 'profile'
    ? 'Profile & Library'
    : route === 'settings'
    ? 'Settings'
    : route === 'auth'
    ? 'Sign In'
    : 'Feed';

  const openComposerIfAllowed = useCallback(() => {
    if (canManagePosts(user)) {
      setEditingPost(null);
      setComposerOpen(true);
    } else if (!user) {
      navigate('auth');
    } else {
      notify(
        'Creator permissions required',
        'Publishing articles is available to Manager and Admin roles.',
        'info'
      );
    }
  }, [navigate, notify, user]);

  // Suppress the native Tauri/WebView2 right-click context menu on app chrome
  // and surfaces. On production Desktop, always suppress it so WebView2's
  // native "Inspect" entry can never open DevTools (copy/paste shortcuts remain active).
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      if (import.meta.env.PROD && isTauriRuntime()) {
        e.preventDefault();
        return;
      }
      const target = e.target as HTMLElement | null;
      const isEditable =
        Boolean(target) &&
        (target?.tagName === 'INPUT' ||
          target?.tagName === 'TEXTAREA' ||
          target?.isContentEditable ||
          Boolean(target?.closest('input, textarea, [contenteditable="true"]')));
      const hasSelection = Boolean(window.getSelection()?.toString().trim());
      if (!isEditable && !hasSelection) {
        e.preventDefault();
      }
    };
    window.addEventListener('contextmenu', onContextMenu);
    return () => window.removeEventListener('contextmenu', onContextMenu);
  }, []);

  // Cross-platform keyboard shortcuts (macOS Cmd, Windows/Linux Ctrl)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();

      // Block DevTools / View-Source shortcuts in production Desktop builds
      if (import.meta.env.PROD && isTauriRuntime()) {
        const isDevToolsShortcut =
          e.key === 'F12' ||
          ((e.ctrlKey || e.metaKey) && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) ||
          (e.metaKey && e.altKey && (key === 'i' || key === 'j' || key === 'c')) ||
          ((e.ctrlKey || e.metaKey) && key === 'u');
        if (isDevToolsShortcut) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }

      const mod = desktopEnv.platform === 'macos' ? e.metaKey : e.ctrlKey || e.metaKey;
      if (!mod) return;

      if (key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditable =
        Boolean(target) &&
        (target?.tagName === 'INPUT' ||
          target?.tagName === 'TEXTAREA' ||
          target?.tagName === 'SELECT' ||
          target?.isContentEditable);
      if (isEditable) return;

      if (key === '1') {
        e.preventDefault();
        navigate('feed');
      } else if (key === '2') {
        e.preventDefault();
        navigate('store');
      } else if (key === '3') {
        e.preventDefault();
        navigate('ai');
      } else if (key === '4') {
        e.preventDefault();
        navigate('profile');
      } else if (key === ',') {
        e.preventDefault();
        navigate('settings');
      } else if (e.shiftKey && key === 'l') {
        e.preventDefault();
        cycleTheme();
      } else if (key === 'n' && canManagePosts(user)) {
        e.preventDefault();
        openComposerIfAllowed();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cycleTheme, desktopEnv.platform, navigate, openComposerIfAllowed, user]);

  // Native Tauri 2.0 application menu bar events (macOS, Windows, Linux)
  useEffect(() => {
    let cleanup = () => {};
    let disposed = false;

    subscribeDesktopMenuEvents({
      onNavigate: (next) => {
        if (
          next === 'feed' ||
          next === 'store' ||
          next === 'ai' ||
          next === 'profile' ||
          next === 'settings' ||
          next === 'auth'
        ) {
          navigate(next);
        }
      },
      onOpenCommandPalette: () => setCommandPaletteOpen(true),
      onNewArticle: () => openComposerIfAllowed(),
      onToggleTheme: () => cycleTheme(),
      onCheckUpdates: () => {
        void handleCheckForUpdates();
      },
      onUpdateReady: (staged) => {
        setPendingUpdate(staged);
      },
    }).then((unsub) => {
      if (disposed) {
        unsub();
      } else {
        cleanup = unsub;
      }
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, [cycleTheme, handleCheckForUpdates, navigate, openComposerIfAllowed]);

  const openPost = async (post: Post) => {
    const offlineCopy = getOfflinePost(post.id);
    setSelectedPost(offlineCopy && !offlineCopy.isPreview ? offlineCopy : post);
    // Detail view is shared by the feed and the store; keep the user in the
    // section they opened the product from.
    setRoute((prev) => (prev === 'store' ? 'store' : 'feed'));
    scrollToTop();
    try {
      const fresh = await api.getPost(post.id);
      setSelectedPost(fresh);
      if (fresh.isPreview) {
        removeOfflinePost(post.id);
      } else {
        saveOfflinePost(fresh);
      }
    } catch {
      // Keep cached/offline copy if offline
    }
  };

  const openPostById = async (postId: string) => {
    const offlineCopy = getOfflinePost(postId);
    try {
      const post = await api.getPost(postId);
      setSelectedPost(post);
      if (!post.isPreview) saveOfflinePost(post);
      setRoute('feed');
      scrollToTop();
    } catch {
      if (offlineCopy) {
        setSelectedPost(offlineCopy);
        setRoute('feed');
        scrollToTop();
        return;
      }
      notify('Article unavailable', 'Could not open the requested post.', 'error');
    }
  };

  const handleToggleLike = async (post: Post) => {
    if (!user) {
      // Silent redirect to sign-in — no notification on the login flow.
      setRoute('auth');
      setSelectedPost(null);
      return;
    }

    // Per-post in-flight coalescing prevents overlapping toggles from racing
    if (inFlightLikesRef.current.has(post.id)) return;
    inFlightLikesRef.current.add(post.id);

    // Instant optimistic update so liking feels lightweight and zero-latency
    const wasLiked = Boolean(post.isLiked);
    const optimisticLiked = !wasLiked;
    const optimisticLikes = Math.max(0, post.likes + (optimisticLiked ? 1 : -1));

    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id ? { ...p, isLiked: optimisticLiked, likes: optimisticLikes } : p
      )
    );
    setSelectedPost((prev) =>
      prev && prev.id === post.id
        ? { ...prev, isLiked: optimisticLiked, likes: optimisticLikes }
        : prev
    );

    try {
      const res = await api.toggleLike(post.id);
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, isLiked: res.isLiked, likes: res.likes } : p))
      );
      setSelectedPost((prev) =>
        prev && prev.id === post.id ? { ...prev, isLiked: res.isLiked, likes: res.likes } : prev
      );
    } catch {
      // Silently revert optimistic state on failure (no toast spam)
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, isLiked: wasLiked, likes: post.likes } : p))
      );
      setSelectedPost((prev) =>
        prev && prev.id === post.id ? { ...prev, isLiked: wasLiked, likes: post.likes } : prev
      );
    } finally {
      inFlightLikesRef.current.delete(post.id);
    }
  };

  const handleToggleBookmark = (post: Post) => {
    const res = toggleBookmarkPostId(post.id);
    setBookmarkedIds(res.ids);
    if (user) {
      api
        .toggleBookmark(post.id)
        .then((srv) => {
          if (srv.persisted) {
            setBookmarkedIds(srv.ids);
          }
        })
        .catch(() => {});
    }
  };

  const handleShare = async (post: Post) => {
    const shareUrl = `${window.location.origin}/post/${post.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: post.title, url: shareUrl });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        notify('Link copied', 'Article link copied to your clipboard.', 'success');
      }
    } catch {
      // User dismissed share sheet
    }
  };

  const handleDeletePost = async (post: Post) => {
    await api.deletePost(post.id);
    removeOfflinePost(post.id);
    setPosts((prev) => prev.filter((p) => p.id !== post.id));
    setSelectedPost(null);
    notify('Post deleted', `"${post.title}" has been removed.`, 'info');
  };

  const handlePostSaved = (saved: Post) => {
    setPosts((prev) => {
      const exists = prev.some((p) => p.id === saved.id);
      return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev];
    });
    if (selectedPost?.id === saved.id) {
      setSelectedPost(saved);
    }
  };

  const closePost = useCallback(() => {
    setSelectedPost(null);
    scrollToTop();
  }, [scrollToTop]);

  const handleUnlocked = async (postId: string) => {
    // Immediately unlock in UI (clearing isPreview) and dismiss checkout modal
    setPaypalPost(null);
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, hasPurchased: true, isPreview: false } : p))
    );
    setSelectedPost((prev) =>
      prev && prev.id === postId ? { ...prev, hasPurchased: true, isPreview: false } : prev
    );
    // The server withheld the body while locked, so immediately re-fetch to
    // hydrate the full content, interactive metadata, and downloadable assets.
    try {
      const fresh = await api.getPost(postId);
      const unlockedFresh: Post = { ...fresh, hasPurchased: true, isPreview: false };
      setPosts((prev) => {
        const next = prev.map((p) => (p.id === postId ? unlockedFresh : p));
        try {
          window.localStorage.setItem(FEED_CACHE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
      setSelectedPost((prev) => (prev && prev.id === postId ? unlockedFresh : prev));
    } catch {
      // Keep the optimistic unlocked flag; content reloads on next open.
    }
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <Titlebar
        platform={desktopEnv.platform}
        section={sectionLabel}
        theme={mode}
        modifierKey={desktopEnv.modifierKey}
        pendingUpdate={pendingUpdate}
        onCycleTheme={cycleTheme}
        onOpenSearch={() => setCommandPaletteOpen(true)}
        onOpenUpdatePrompt={() => setUpdatePromptVisible(true)}
      />

      {/* 32px spacer for the fixed titlebar overlay so the scrollable viewport
          and its scrollbar begin cleanly underneath the titlebar. */}
      <div aria-hidden="true" className="h-[var(--titlebar-h)] shrink-0" />

      {/* md: sidebar clears the fixed 40px activity strip (parallel chrome) */}
      <div className="flex min-h-0 flex-1 overflow-hidden md:ml-[var(--activitybar-w)]">
        <ActivityBar
          activeRoute={route}
          onNavigate={navigate}
          onOpenComposer={openComposerIfAllowed}
          feedCategory={activeCategory}
          onFeedCategory={handleFeedCategory}
          storeFilter={storeFilter}
          onStoreFilter={handleStoreFilter}
          platform={desktopEnv.platform}
        />

        <div
          ref={scrollViewportRef}
          className={
            route === 'ai'
              ? 'flex min-w-0 flex-1 flex-col overflow-hidden'
              : 'app-scroll-viewport flex min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto'
          }
        >
          <main key={selectedPost ? `post-${selectedPost.id}` : route} className="bento-view-enter flex-1">
        {(route === 'feed' || route === 'store') && selectedPost ? (
          <PostDetailView
            post={selectedPost}
            isBookmarked={bookmarkedIds.includes(selectedPost.id)}
            backLabel={route === 'store' ? 'Back to Store' : 'Back to Feed'}
            onBack={closePost}
            onToggleLike={handleToggleLike}
            onToggleBookmark={handleToggleBookmark}
            onShare={handleShare}
            onEdit={(p) => {
              setEditingPost(p);
              setComposerOpen(true);
            }}
            onDelete={handleDeletePost}
            onOpenPayPal={(p) => setPaypalPost(p)}
            onTagSearch={(tag) => {
              setSelectedPost(null);
              setSearchQuery(tag);
            }}
          />
        ) : route === 'feed' ? (
          <FeedView
            posts={posts}
            loading={loadingPosts}
            connectionError={feedError && posts.length === 0}
            onRetry={() => fetchFeed()}
            hasMore={hasMore}
            loadingMore={loadingMore}
            activeCategory={activeCategory}
            searchQuery={searchQuery}
            bookmarkedIds={bookmarkedIds}
            onCategoryChange={handleFeedCategory}
            onSearchSubmit={(q) => setSearchQuery(q)}
            onLoadMore={() => fetchFeed({ cursor: nextCursor, append: true })}
            onOpenPost={openPost}
            onToggleLike={handleToggleLike}
            onToggleBookmark={handleToggleBookmark}
            onShare={handleShare}
            onOpenComposer={() => {
              setEditingPost(null);
              setComposerOpen(true);
            }}
          />
        ) : route === 'store' ? (
          <StoreView
            filter={storeFilter}
            onFilterChange={handleStoreFilter}
            bookmarkedIds={bookmarkedIds}
            onOpenPost={openPost}
            onToggleLike={handleToggleLike}
            onToggleBookmark={handleToggleBookmark}
            onShare={handleShare}
            onOpenComposer={() => {
              setEditingPost(null);
              setComposerOpen(true);
            }}
          />
        ) : route === 'work' ? (
          <WorkView />
        ) : route === 'ai' && isAdmin(user) ? (
          <AiTutorView onOpenPostById={openPostById} onBack={() => navigate('feed')} />
        ) : route === 'profile' ? (
          <ProfileView
            posts={posts}
            bookmarkedIds={bookmarkedIds}
            onOpenPost={openPost}
            onNavigateSettings={() => navigate('settings')}
            onNavigateAuth={() => navigate('auth')}
            onNavigateStore={() => navigate('store')}
          />
        ) : route === 'settings' && user ? (
          <SettingsView
            onNavigateAuth={() => navigate('auth')}
            onOpenPostById={openPostById}
            desktopEnv={desktopEnv}
            pendingUpdate={pendingUpdate}
            checkingUpdates={checkingUpdates}
            onCheckForUpdates={handleCheckForUpdates}
            onOpenUpdatePrompt={() => setUpdatePromptVisible(true)}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          />
        ) : (
          <AuthView onSuccess={() => navigate('feed')} />
        )}
      </main>

      {/* No footer on the AI chat route: it is a full-height chat surface
          whose composer stays pinned to the bottom, with nothing below it. */}
      {route !== 'ai' && (
        <>
      <footer
        className="mt-16 border-t py-8"
        style={{
          borderColor: 'var(--border-hairline)',
          color: 'var(--text-secondary)',
        }}
      >
        <div className="mx-auto max-w-6xl space-y-6 px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center justify-between gap-4 text-xs sm:flex-row">
          <span className="font-serif text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Companion
          </span>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => navigate('feed')} className="cursor-pointer hover:underline">
              Feed
            </button>
            <button type="button" onClick={() => navigate('store')} className="cursor-pointer hover:underline">
              Store
            </button>
            <button type="button" onClick={() => navigate('work')} className="cursor-pointer hover:underline">
              Work
            </button>
            {isAdmin(user) && (
              <button type="button" onClick={() => navigate('ai')} className="cursor-pointer hover:underline">
                AI Tutor
              </button>
            )}
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="cursor-pointer hover:underline"
            >
              Command Palette ({desktopEnv.modifierKey}K)
            </button>
            {user && (
              <button type="button" onClick={() => navigate('settings')} className="cursor-pointer hover:underline">
                Settings &amp; Legal
              </button>
            )}
          </div>
          <span>© {new Date().getFullYear()} Companion · Windows, macOS &amp; Linux</span>
          </div>
        </div>
      </footer>

          {/* Space so the mobile dock never covers the footer at page end */}
          <div aria-hidden="true" className="h-24 shrink-0 md:hidden" />
        </>
      )}
        </div>
      </div>

      {route !== 'ai' && (
        <BottomBar
          activeRoute={route}
          onNavigate={navigate}
          onOpenComposer={() => {
            setEditingPost(null);
            setComposerOpen(true);
          }}
        />
      )}

      <CommandPalette
        open={commandPaletteOpen}
        modifierKey={desktopEnv.modifierKey}
        posts={posts}
        isSignedIn={Boolean(user)}
        isAdmin={isAdmin(user)}
        canCreatePost={canManagePosts(user)}
        currentTheme={mode}
        onClose={() => setCommandPaletteOpen(false)}
        onNavigate={navigate}
        onOpenPost={openPost}
        onOpenComposer={openComposerIfAllowed}
        onCycleTheme={cycleTheme}
      />

      <PostCreatorModal
        open={composerOpen}
        initialPost={editingPost}
        onClose={() => {
          setComposerOpen(false);
          setEditingPost(null);
        }}
        onSaved={handlePostSaved}
      />

      <PayPalCheckoutModal
        open={Boolean(paypalPost)}
        post={paypalPost}
        onClose={() => setPaypalPost(null)}
        onUnlocked={handleUnlocked}
        onRequireAuth={() => {
          setPaypalPost(null);
          setSelectedPost(null);
          setRoute('auth');
        }}
      />

      <UpdatePromptModal
        update={updatePromptVisible ? pendingUpdate : null}
        onDismiss={() => setUpdatePromptVisible(false)}
      />

      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <NotificationProvider>
          <AuthProvider>
            <CompanionShell />
          </AuthProvider>
        </NotificationProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
