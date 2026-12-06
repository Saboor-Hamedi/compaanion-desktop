import React, { useState } from 'react';
import { Bookmark, BookOpen, Heart, LockOpen, LogOut, Settings } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { CURRICULUM_LESSONS, loadCompletedLessonIds } from '../../data/lessons.ts';
import type { Post } from '../../types/index.ts';
import { formatPrice, timeAgo } from '../../utils/format.ts';
import { ROLE_META } from '../../utils/roles.ts';

interface ProfileViewProps {
  posts: Post[];
  bookmarkedIds: string[];
  onOpenPost: (post: Post) => void;
  onNavigateSettings: () => void;
  onNavigateAuth: () => void;
  onNavigateLessons: () => void;
}

export function ProfileView({
  posts,
  bookmarkedIds,
  onOpenPost,
  onNavigateSettings,
  onNavigateAuth,
  onNavigateLessons,
}: ProfileViewProps) {
  const { user, logout } = useAuth();
  const [libraryTab, setLibraryTab] = useState<'saved' | 'purchased' | 'liked'>('saved');

  const completedLessons = loadCompletedLessonIds();
  const savedPosts = posts.filter((p) => bookmarkedIds.includes(p.id));
  const purchasedPosts = posts.filter((p) => p.hasPurchased);
  const likedPosts = posts.filter((p) => p.isLiked);

  const initials = (user?.fullName || 'Guest Reader')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  const activeList =
    libraryTab === 'saved'
      ? savedPosts
      : libraryTab === 'purchased'
      ? purchasedPosts
      : likedPosts;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-10">
      {/* Identity Card */}
      <section
        className="flex flex-col justify-between gap-5 rounded-xl border p-5 sm:flex-row sm:items-center sm:p-6"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex items-center gap-4">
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
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border font-serif text-lg font-semibold"
              style={{
                backgroundColor: 'var(--bg-muted)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              {initials}
            </div>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1
                className="font-serif text-xl font-semibold sm:text-2xl"
                style={{ color: 'var(--text-primary)' }}
              >
                {user ? user.fullName : 'Guest Reader'}
              </h1>
              {user && (
                <span
                  className="rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-[0.1em] uppercase"
                  style={{
                    borderColor: 'color-mix(in srgb, var(--accent-brand) 35%, var(--border-hairline))',
                    color: 'var(--accent-brand)',
                  }}
                >
                  {ROLE_META[user.role].label}
                </span>
              )}
            </div>
            <p className="mt-1 truncate text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
              {user
                ? user.email
                : 'Sign in to sync likes, PayPal purchases, search history, and profile preferences.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {user ? (
            <>
              <button
                type="button"
                onClick={onNavigateSettings}
                title="Settings"
                aria-label="Settings"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-1"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Settings className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={logout}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-1"
                style={{
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--status-error)',
                }}
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onNavigateAuth}
              className="cursor-pointer rounded-md px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
            >
              Sign In or Create Account
            </button>
          )}
        </div>
      </section>

      {/* 4-column Reading & Learning KPI Strip */}
      <section className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          {
            label: 'Lessons Completed',
            value: `${completedLessons.length}/${CURRICULUM_LESSONS.length}`,
            icon: BookOpen,
          },
          { label: 'Saved Bookmarks', value: String(savedPosts.length), icon: Bookmark },
          { label: 'Unlocked Editions', value: String(purchasedPosts.length), icon: LockOpen },
          { label: 'Liked Articles', value: String(likedPosts.length), icon: Heart },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border p-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <stat.icon className="h-4 w-4" style={{ color: 'var(--text-secondary)' }} />
            <p className="mt-3 font-mono text-2xl font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {stat.value}
            </p>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
              {stat.label}
            </p>
          </div>
        ))}
      </section>

      {/* Weekly Learning Goal */}
      <section
        className="mt-6 rounded-xl border p-6"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
              Weekly Learning Goal
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Complete 3 structured lessons this week to keep your reading momentum steady.
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateLessons}
            className="cursor-pointer text-xs font-semibold underline underline-offset-4"
            style={{ color: 'var(--accent-brand)' }}
          >
            Continue Curriculum
          </button>
        </div>
        <div
          className="mt-4 h-2 w-full overflow-hidden rounded-full"
          style={{ backgroundColor: 'var(--bg-muted)' }}
        >
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${Math.min(100, Math.round((completedLessons.length / 3) * 100))}%`,
              backgroundColor: 'var(--accent-brand)',
            }}
          />
        </div>
      </section>

      {/* Personal Reading Library */}
      <section className="mt-8">
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-hairline)' }}>
          <div className="flex items-center gap-2">
            {(
              [
                { id: 'saved', label: `Saved (${savedPosts.length})` },
                { id: 'purchased', label: `Purchased (${purchasedPosts.length})` },
                { id: 'liked', label: `Liked (${likedPosts.length})` },
              ] as const
            ).map((tab) => {
              const active = libraryTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLibraryTab(tab.id)}
                  className="cursor-pointer rounded-md px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-ink)' : 'transparent',
                    color: active ? 'var(--text-inverse)' : 'var(--text-secondary)',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {activeList.length === 0 ? (
          <div
            className="mt-6 rounded-xl border px-6 py-12 text-center text-sm"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            {libraryTab === 'saved'
              ? 'Articles you bookmark appear here for quick offline-friendly reference.'
              : libraryTab === 'purchased'
              ? 'Premium monographs unlocked via PayPal will stay permanently listed here.'
              : 'Articles you like will be collected here.'}
          </div>
        ) : (
          <div
            className="mt-4 divide-y rounded-xl border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            {activeList.map((post) => (
              <button
                key={post.id}
                type="button"
                onClick={() => onOpenPost(post)}
                className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left transition-opacity hover:opacity-80"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                <div className="min-w-0">
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {post.category || 'Editorial'} · {post.author} · {timeAgo(post.createdAt)}
                  </p>
                  <p className="mt-1 truncate font-serif text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {post.title}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                  {formatPrice(post.price)}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
