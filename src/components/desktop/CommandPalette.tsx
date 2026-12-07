import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  FilePlus2,
  Palette,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { NavRoute } from '../layout/BottomBar.tsx';
import type { Post, ReadingTheme } from '../../types/index.ts';

interface CommandItem {
  id: string;
  group: 'Navigate' | 'Actions' | 'Articles';
  label: string;
  subtitle?: string;
  shortcut?: string;
  badge?: string;
  badgeOwned?: boolean;
  thumbnail?: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  modifierKey: '⌘' | 'Ctrl';
  posts: Post[];
  isSignedIn: boolean;
  isAdmin: boolean;
  canCreatePost: boolean;
  currentTheme: ReadingTheme;
  onClose: () => void;
  onNavigate: (route: NavRoute) => void;
  onOpenPost: (post: Post) => void;
  onOpenComposer: () => void;
  onCycleTheme: () => void;
}

export function CommandPalette({
  open,
  modifierKey,
  posts,
  isSignedIn,
  isAdmin,
  canCreatePost,
  currentTheme,
  onClose,
  onNavigate,
  onOpenPost,
  onOpenComposer,
  onCycleTheme,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const navItems: CommandItem[] = [
      {
        id: 'nav-feed',
        group: 'Navigate',
        label: 'Editorial Feed',
        subtitle: 'Curated essays, dispatches, and community writing',
        shortcut: `${modifierKey}1`,
        icon: BookOpen,
        onSelect: () => onNavigate('feed'),
      },
      {
        id: 'nav-store',
        group: 'Navigate',
        label: 'Store',
        subtitle: 'Articles, lesson packs, games, and indie downloads',
        shortcut: `${modifierKey}2`,
        icon: ShoppingBag,
        onSelect: () => onNavigate('store'),
      },
      {
        id: 'nav-work',
        group: 'Navigate',
        label: 'Work & Apps',
        subtitle: 'Download Companion for Windows, macOS, Linux, and Mobile',
        icon: Briefcase,
        onSelect: () => onNavigate('work'),
      },
      {
        id: 'nav-ai',
        group: 'Navigate',
        label: 'AI Reading Tutor',
        subtitle: 'Ask, summarize, explain, or quiz any topic',
        shortcut: `${modifierKey}3`,
        icon: Sparkles,
        onSelect: () => onNavigate('ai'),
      },
      {
        id: 'nav-profile',
        group: 'Navigate',
        label: 'Profile & Library',
        subtitle: 'Saved bookmarks, reading progress, and activity',
        shortcut: `${modifierKey}4`,
        icon: User,
        onSelect: () => onNavigate('profile'),
      },
    ];

    if (isSignedIn) {
      navItems.push({
        id: 'nav-settings',
        group: 'Navigate',
        label: 'Settings & Desktop Shortcuts',
        subtitle: 'Appearance, keyboard shortcuts, account, and administration',
        shortcut: `${modifierKey},`,
        icon: Settings,
        onSelect: () => onNavigate('settings'),
      });
    }

    const actionItems: CommandItem[] = [
      {
        id: 'action-theme',
        group: 'Actions',
        label: `Cycle Reading Theme (Current: ${currentTheme})`,
        subtitle: 'Switch between Paper, Warm Sepia, and Night Slate',
        shortcut: `${modifierKey}⇧L`,
        icon: Palette,
        onSelect: onCycleTheme,
      },
    ];

    if (canCreatePost) {
      actionItems.unshift({
        id: 'action-compose',
        group: 'Actions',
        label: 'New Editorial Article',
        subtitle: 'Open the AI-assisted writing studio',
        shortcut: `${modifierKey}N`,
        icon: FilePlus2,
        onSelect: onOpenComposer,
      });
    }

    const articleItems: CommandItem[] = posts.slice(0, 12).map((post) => ({
      id: `post-${post.id}`,
      group: 'Articles',
      label: post.title,
      subtitle: `${post.author}${post.category ? ` · ${post.category}` : ''}`,
      thumbnail: post.coverImage || undefined,
      badge:
        post.price > 0
          ? post.hasPurchased
            ? 'Unlocked'
            : `$${post.price.toFixed(2)}`
          : 'Free',
      badgeOwned: Boolean(post.price > 0 && post.hasPurchased),
      icon: BookOpen,
      onSelect: () => onOpenPost(post),
    }));

    // AI Tutor is admin-only.
    const visibleNavItems = navItems.filter((item) => item.id !== 'nav-ai' || isAdmin);

    const all = [...visibleNavItems, ...actionItems, ...articleItems];
    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 12);

    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.subtitle && item.subtitle.toLowerCase().includes(q)) ||
        item.group.toLowerCase().includes(q)
    );
  }, [
    canCreatePost,
    currentTheme,
    isAdmin,
    isSignedIn,
    modifierKey,
    onCycleTheme,
    onNavigate,
    onOpenComposer,
    onOpenPost,
    posts,
    query,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (items.length === 0 ? 0 : (prev + 1) % items.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length === 0 ? 0 : (prev - 1 + items.length) % items.length
        );
      } else if (e.key === 'Enter' && items[selectedIndex]) {
        e.preventDefault();
        const chosen = items[selectedIndex];
        onClose();
        chosen.onSelect();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [items, onClose, open, selectedIndex]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
      style={{ backgroundColor: 'rgba(12, 14, 18, 0.56)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center gap-3 border-b px-4 py-3.5"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-secondary)' }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a section, run an action, or search articles…"
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:opacity-80"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto py-2">
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
              No matching commands or articles found.
            </p>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    onClose();
                    item.onSelect();
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-2.5 text-left transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--bg-muted)' : 'transparent',
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {item.thumbnail ? (
                      <img
                        src={item.thumbnail}
                        alt=""
                        className="h-8 w-11 shrink-0 rounded-lg border object-cover"
                        style={{ borderColor: 'var(--border-hairline)' }}
                      />
                    ) : (
                      <Icon
                        className="h-4 w-4 shrink-0"
                        style={{
                          color: active ? 'var(--accent-brand)' : 'var(--text-secondary)',
                        }}
                      />
                    )}
                    <div className="min-w-0">
                      <p
                        className="truncate text-sm font-medium"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {item.label}
                      </p>
                      {item.subtitle && (
                        <p
                          className="truncate text-xs"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {item.subtitle}
                        </p>
                      )}
                    </div>
                  </div>
                  {item.badge ? (
                    <span
                      className="bento-pill shrink-0 font-mono text-[10px]"
                      style={{
                        backgroundColor: item.badgeOwned
                          ? 'var(--tint-game-bg)'
                          : 'var(--bg-muted)',
                        color: item.badgeOwned
                          ? 'var(--tint-game-fg)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      {item.badge}
                    </span>
                  ) : item.shortcut ? (
                    <kbd
                      className="shrink-0 rounded border px-1.5 py-0.5 font-mono text-[11px] font-medium"
                      style={{
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {item.shortcut}
                    </kbd>
                  ) : null}
                </button>
              );
            })
          )}
        </div>

        <div
          className="flex items-center justify-between border-t px-4 py-2 text-[11px]"
          style={{
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-secondary)',
          }}
        >
          <span>Use ↑ ↓ to navigate · Enter to select</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
}
