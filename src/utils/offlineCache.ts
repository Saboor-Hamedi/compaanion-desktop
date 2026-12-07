import type { Post } from '../types/index.ts';

const OFFLINE_POSTS_KEY = 'companion_offline_posts_v1';
const MAX_CACHED_POSTS = 25;

interface OfflinePostEntry {
  post: Post;
  savedAt: number;
}

function readMap(): Record<string, OfflinePostEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(OFFLINE_POSTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, OfflinePostEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeMap(map: Record<string, OfflinePostEntry>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OFFLINE_POSTS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Caches an unlocked post locally so paying readers can re-open it instantly
 * even when offline or while the backend is waking up.
 */
export function saveOfflinePost(post: Post): void {
  if (post.isPreview) return;
  const map = readMap();
  map[post.id] = { post, savedAt: Date.now() };
  const keys = Object.keys(map);
  if (keys.length > MAX_CACHED_POSTS) {
    keys
      .sort((a, b) => (map[a]?.savedAt || 0) - (map[b]?.savedAt || 0))
      .slice(0, keys.length - MAX_CACHED_POSTS)
      .forEach((k) => delete map[k]);
  }
  writeMap(map);
}

export function getOfflinePost(postId: string): Post | null {
  const map = readMap();
  return map[postId]?.post || null;
}

export function removeOfflinePost(postId: string): void {
  const map = readMap();
  if (postId in map) {
    delete map[postId];
    writeMap(map);
  }
}
