import type { PostTone } from '../types/index.ts';

export const POST_CATEGORIES = [
  'Study Notes',
  'Discussion',
  'Question',
  'Resources',
  'Tips',
] as const;

export const FEED_CATEGORIES = ['All', ...POST_CATEGORIES] as const;

export const POST_TONES: PostTone[] = ['Professional', 'Casual', 'Academic', 'Summary'];

export interface ThumbnailStyleOption {
  id: string;
  label: string;
  gradientClass: string;
}

export const THUMBNAIL_STYLES: ThumbnailStyleOption[] = [
  { id: 'solid-dark', label: 'Obsidian Ink', gradientClass: 'from-slate-900 to-slate-800' },
  { id: 'gradient-blue', label: 'Deep Cobalt', gradientClass: 'from-sky-900 to-slate-800' },
  { id: 'gradient-orange', label: 'Warm Terracotta', gradientClass: 'from-amber-900 to-stone-800' },
  { id: 'gradient-purple', label: 'Archive Plum', gradientClass: 'from-indigo-950 to-slate-900' },
  { id: 'gradient-green', label: 'Botanical Pine', gradientClass: 'from-emerald-950 to-slate-900' },
];

export function getThumbnailGradient(styleId?: string): string {
  return (
    THUMBNAIL_STYLES.find((t) => t.id === styleId)?.gradientClass ??
    'from-stone-800 to-stone-900'
  );
}

const BOOKMARKS_KEY = 'companion_web_bookmarks_v1';

export function loadBookmarkedPostIds(): string[] {
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleBookmarkPostId(postId: string): { ids: string[]; isBookmarked: boolean } {
  const existing = loadBookmarkedPostIds();
  const exists = existing.includes(postId);
  const next = exists ? existing.filter((id) => id !== postId) : [postId, ...existing];
  try {
    window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return { ids: next, isBookmarked: !exists };
}
