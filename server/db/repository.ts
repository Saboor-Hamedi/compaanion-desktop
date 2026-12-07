import { isSupabaseConfigured } from '../config/env.ts';
import { getSupabaseClient } from './supabase.ts';
import {
  localStore,
  type StoredPost,
  type StoredProfile,
  type StoredPurchase,
} from './localStore.ts';
import {
  attachYouTubeFallback,
  normalizeImageUrl,
  normalizeYouTubeUrl,
  stripYouTubeFallback,
} from '../../src/utils/youtube.ts';
import {
  buildProductPreview,
  canViewFullContent,
  normalizeProductType,
  sanitizeMetadataForPreview,
} from '../services/entitlements.ts';
import type {
  AdminAnalytics,
  AIRecommendation,
  ManagedUser,
  Post,
  PostInput,
  PostStatus,
  ProductMetadata,
  ProductType,
  StoreSort,
  UserProfile,
  UserRole,
} from '../../src/types/index.ts';

const POST_BASE_SELECT =
  'id, author_id, title, content, prompt_used, tone, cover_image, created_at, updated_at, likes_count, is_featured, price, status, category, thumbnail_style, profiles!posts_author_id_fkey(full_name, avatar_url)';
const POST_EXTENDED_SELECT =
  'id, author_id, title, content, prompt_used, tone, cover_image, youtube_url, created_at, updated_at, likes_count, is_featured, price, status, category, thumbnail_style, profiles!posts_author_id_fkey(full_name, avatar_url)';

// Product columns are optional at runtime: the app keeps working (treating
// everything as an article) until the SQL migration is applied.
const POST_PRODUCT_SELECT =
  'id, author_id, title, content, prompt_used, tone, cover_image, youtube_url, product_type, preview, metadata, created_at, updated_at, likes_count, is_featured, price, status, category, thumbnail_style, profiles!posts_author_id_fkey(full_name, avatar_url)';
const POST_PRODUCT_BASE_SELECT =
  'id, author_id, title, content, prompt_used, tone, cover_image, product_type, preview, metadata, created_at, updated_at, likes_count, is_featured, price, status, category, thumbnail_style, profiles!posts_author_id_fkey(full_name, avatar_url)';

function isMissingYoutubeColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return err.code === '42703' || msg.includes('youtube_url');
}

let productColumnsCache: boolean | null = null;
let bookmarksTableCache: boolean | null = null;

async function supportsBookmarksTable(): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;
  if (bookmarksTableCache !== null) return bookmarksTableCache;
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('bookmarks').select('post_id').limit(1);
    bookmarksTableCache = !error;
    return bookmarksTableCache;
  } catch {
    return false;
  }
}

/** Probes once whether the product-model migration has been applied. */
async function supportsProductColumns(): Promise<boolean> {
  if (productColumnsCache !== null) return productColumnsCache;
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('posts').select('product_type, preview, metadata').limit(1);
    if (!error) {
      productColumnsCache = true;
      return true;
    }
    const msg = String(error.message || '').toLowerCase();
    if (
      error.code === '42703' ||
      msg.includes('product_type') ||
      msg.includes('preview') ||
      msg.includes('metadata')
    ) {
      productColumnsCache = false;
      return false;
    }
    return false;
  } catch {
    return false;
  }
}

function toProductMetadata(value: unknown): ProductMetadata | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return value as ProductMetadata;
}

function normalizeRole(role?: string | null): UserRole {
  const r = String(role || '').toLowerCase().trim();
  if (r === 'admin') return 'admin';
  if (r === 'manager') return 'manager';
  return 'reader';
}

function extractTagsFromContent(content: string): string[] {
  const matches = content.match(/#([a-zA-Z0-9_]{2,32})/g) || [];
  return Array.from(new Set(matches)).slice(0, 5);
}

function mapSupabasePost(
  row: Record<string, unknown>,
  likedSet: Set<string>,
  purchasedSet: Set<string>,
  access?: { userId?: string; role?: UserRole }
): Post {
  const profilesField = row.profiles as
    | { full_name?: string; avatar_url?: string }
    | Array<{ full_name?: string; avatar_url?: string }>
    | null
    | undefined;
  const authorObj = Array.isArray(profilesField) ? profilesField[0] : profilesField;
  const stripped = stripYouTubeFallback(String(row.content || ''));
  const id = String(row.id);
  const price = parseFloat(String(row.price || '0')) || 0;
  const hasPurchased = purchasedSet.has(id);
  const explicitPreview = row.preview ? String(row.preview) : undefined;

  // Entitlement decision is made here, once, for every response. Locked paid
  // products only ever leave the server as a teaser + metadata.
  const fullContent = canViewFullContent({
    price,
    hasPurchased,
    isAuthor: Boolean(access?.userId) && String(row.author_id) === access?.userId,
    role: access?.role,
  });
  const content = fullContent
    ? stripped.content
    : buildProductPreview(stripped.content, explicitPreview);

  return {
    id,
    authorId: String(row.author_id),
    title: String(row.title || ''),
    content,
    prompt: String(row.prompt_used || ''),
    tone: String(row.tone || ''),
    author: authorObj?.full_name || 'Companion',
    authorAvatar: authorObj?.avatar_url || undefined,
    createdAt: String(row.created_at),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
    likes: Number(row.likes_count || 0),
    coverImage: row.cover_image ? String(row.cover_image) : undefined,
    youtubeUrl: (row.youtube_url ? String(row.youtube_url) : undefined) || stripped.youtubeUrl,
    category: row.category ? String(row.category) : undefined,
    thumbnailStyle: row.thumbnail_style ? String(row.thumbnail_style) : undefined,
    tags: extractTagsFromContent(stripped.content),
    isFeatured: Boolean(row.is_featured),
    status: row.status === 'private' ? 'private' : 'public',
    price,
    hasPurchased,
    isLiked: likedSet.has(id),
    productType: normalizeProductType(row.product_type),
    preview: explicitPreview,
    metadata: fullContent
      ? toProductMetadata(row.metadata)
      : sanitizeMetadataForPreview(toProductMetadata(row.metadata)),
    isPreview: !fullContent,
  };
}

function mapLocalPost(row: StoredPost, userId?: string, role?: UserRole): Post {
  const author = localStore.profiles.find((p) => p.id === row.author_id);
  const stripped = stripYouTubeFallback(row.content);
  const isLiked = userId ? localStore.likes.has(`${userId}:${row.id}`) : false;
  const hasPurchased = userId
    ? localStore.purchases.some(
        (pu) =>
          pu.user_id === userId &&
          pu.post_id === row.id &&
          pu.payment_status === 'completed'
      )
    : false;
  const explicitPreview = row.preview || undefined;
  const fullContent = canViewFullContent({
    price: row.price,
    hasPurchased,
    isAuthor: Boolean(userId) && row.author_id === userId,
    role,
  });

  return {
    id: row.id,
    authorId: row.author_id,
    title: row.title,
    content: fullContent ? stripped.content : buildProductPreview(stripped.content, explicitPreview),
    prompt: row.prompt_used || '',
    tone: row.tone || '',
    author: author?.full_name || 'Companion',
    authorAvatar: author?.avatar_url || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    likes: row.likes_count,
    coverImage: row.cover_image || undefined,
    youtubeUrl: row.youtube_url || stripped.youtubeUrl || undefined,
    category: row.category || undefined,
    thumbnailStyle: row.thumbnail_style || undefined,
    tags: extractTagsFromContent(stripped.content),
    isFeatured: row.is_featured,
    status: row.status,
    price: row.price,
    hasPurchased,
    isLiked,
    productType: normalizeProductType(row.product_type),
    preview: explicitPreview,
    metadata: fullContent
      ? toProductMetadata(row.metadata)
      : sanitizeMetadataForPreview(toProductMetadata(row.metadata)),
    isPreview: !fullContent,
  };
}

export const repository = {
  /**
   * Whether the product-model migration (product_type/preview/metadata) has
   * been applied. The app degrades to article-only when it has not.
   */
  async productModelReady(): Promise<boolean> {
    if (!isSupabaseConfigured()) return true;
    return supportsProductColumns();
  },

  // ---------------- PROFILES & AUTH ----------------
  async findProfileByEmail(email: string): Promise<StoredProfile | null> {
    const normalized = email.toLowerCase().trim();
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, password_hash, auth_provider, role, full_name, avatar_url, created_at, updated_at')
        .ilike('email', normalized)
        .limit(10);
      if (error) throw error;
      const rows = (data as StoredProfile[] | null) ?? [];
      return rows.find((row) => row.email.toLowerCase().trim() === normalized) ?? null;
    }

    return localStore.profiles.find((p) => p.email.toLowerCase() === normalized) ?? null;
  },

  async findProfileById(id: string): Promise<StoredProfile | null> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, password_hash, auth_provider, role, full_name, avatar_url, created_at, updated_at')
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      return (data as StoredProfile | null) ?? null;
    }

    return localStore.profiles.find((p) => p.id === id) ?? null;
  },

  async hasAnyAdmin(): Promise<boolean> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { count, error } = await supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'admin');
      if (error) return false;
      return (count ?? 0) > 0;
    }
    return localStore.profiles.some((p) => p.role === 'admin');
  },

  async createProfile(input: {
    email: string;
    passwordHash: string;
    fullName: string;
    role?: UserRole;
  }): Promise<UserProfile> {
    const normalizedEmail = input.email.toLowerCase().trim();
    const role: UserRole = input.role ?? 'reader';

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('profiles')
        .insert({
          email: normalizedEmail,
          password_hash: input.passwordHash,
          full_name: input.fullName.trim(),
          auth_provider: 'email',
          role,
        })
        .select('id, email, full_name, role, avatar_url, created_at')
        .single();
      if (error) throw error;
      return {
        id: data.id,
        email: data.email,
        fullName: data.full_name,
        role: normalizeRole(data.role),
        avatarUrl: data.avatar_url || undefined,
        createdAt: data.created_at,
      };
    }

    if (localStore.profiles.some((p) => p.email.toLowerCase() === normalizedEmail)) {
      const err = new Error('An account with this email already exists.') as Error & { code?: string };
      err.code = '23505';
      throw err;
    }

    const nowIso = new Date().toISOString();
    const profile: StoredProfile = {
      id: localStore.nextId(),
      email: normalizedEmail,
      password_hash: input.passwordHash,
      auth_provider: 'email',
      role,
      full_name: input.fullName.trim(),
      avatar_url: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    localStore.profiles.unshift(profile);

    return {
      id: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      role: profile.role,
      avatarUrl: profile.avatar_url || undefined,
      createdAt: profile.created_at,
    };
  },

  async updateProfile(
    userId: string,
    updates: { fullName: string; avatarUrl?: string | null }
  ): Promise<UserProfile | null> {
    const safeAvatar = updates.avatarUrl ? normalizeImageUrl(updates.avatarUrl) : null;

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('profiles')
        .update({
          full_name: updates.fullName.trim(),
          avatar_url: safeAvatar,
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId)
        .select('id, email, full_name, role, avatar_url, created_at')
        .single();
      if (error) throw error;
      return {
        id: data.id,
        email: data.email,
        fullName: data.full_name,
        role: normalizeRole(data.role),
        avatarUrl: data.avatar_url || undefined,
        createdAt: data.created_at,
      };
    }

    const found = localStore.profiles.find((p) => p.id === userId);
    if (!found) return null;
    found.full_name = updates.fullName.trim();
    found.avatar_url = safeAvatar;
    found.updated_at = new Date().toISOString();
    return {
      id: found.id,
      email: found.email,
      fullName: found.full_name,
      role: found.role,
      avatarUrl: found.avatar_url || undefined,
      createdAt: found.created_at,
    };
  },

  async updatePasswordHash(userId: string, newHash: string): Promise<void> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('profiles')
        .update({ password_hash: newHash, updated_at: new Date().toISOString() })
        .eq('id', userId);
      if (error) throw error;
      return;
    }

    const found = localStore.profiles.find((p) => p.id === userId);
    if (found) {
      found.password_hash = newHash;
      found.updated_at = new Date().toISOString();
    }
  },

  async deleteAccount(userId: string): Promise<void> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from('profiles').delete().eq('id', userId);
      if (error) throw error;
      return;
    }

    localStore.profiles = localStore.profiles.filter((p) => p.id !== userId);
    localStore.posts = localStore.posts.filter((p) => p.author_id !== userId);
    localStore.purchases = localStore.purchases.filter((pu) => pu.user_id !== userId);
    localStore.searchHistory = localStore.searchHistory.filter((s) => s.user_id !== userId);
  },

  async updateUserRole(targetUserId: string, nextRole: UserRole): Promise<ManagedUser | null> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('profiles')
        .update({ role: nextRole, updated_at: new Date().toISOString() })
        .eq('id', targetUserId)
        .select('id, email, full_name, role, avatar_url, created_at')
        .single();
      if (error) throw error;
      return {
        id: data.id,
        email: data.email,
        fullName: data.full_name || 'Reader',
        role: normalizeRole(data.role),
        avatarUrl: data.avatar_url || undefined,
        createdAt: data.created_at,
      };
    }

    const found = localStore.profiles.find((p) => p.id === targetUserId);
    if (!found) return null;
    found.role = nextRole;
    found.updated_at = new Date().toISOString();
    return {
      id: found.id,
      email: found.email,
      fullName: found.full_name,
      role: found.role,
      avatarUrl: found.avatar_url || undefined,
      createdAt: found.created_at,
    };
  },

  async listUsers(search?: string): Promise<ManagedUser[]> {
    const cleanSearch = (search || '').trim().toLowerCase();

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      let query = supabase
        .from('profiles')
        .select('id, email, full_name, role, avatar_url, created_at')
        .order('created_at', { ascending: false });

      if (cleanSearch) {
        const safe = cleanSearch.replace(/[,()]/g, ' ');
        query = query.or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%`);
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data || []).map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.full_name || 'Reader',
        role: normalizeRole(u.role),
        avatarUrl: u.avatar_url || undefined,
        createdAt: u.created_at,
      }));
    }

    return localStore.profiles
      .filter((u) => {
        if (!cleanSearch) return true;
        return (
          u.full_name.toLowerCase().includes(cleanSearch) ||
          u.email.toLowerCase().includes(cleanSearch)
        );
      })
      .map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        role: u.role,
        avatarUrl: u.avatar_url || undefined,
        createdAt: u.created_at,
      }));
  },

  // ---------------- POSTS ----------------
  async listPosts(params: {
    userId?: string;
    userRole?: UserRole;
    search?: string;
    category?: string;
    limit?: number;
    cursor?: string;
    includePrivate?: boolean;
    /** Restrict to one catalogue kind; omit/`all` returns every product. */
    productType?: ProductType | 'all';
    sort?: StoreSort;
  }): Promise<{ posts: Post[]; hasMore: boolean; nextCursor: string | null }> {
    const limit = Math.min(Math.max(params.limit || 15, 1), 50);
    const search = (params.search || '').trim();
    const sort: StoreSort = params.sort || 'newest';

    if (search && params.userId) {
      this.recordSearchHistory(params.userId, search).catch(() => {});
    }

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const canSeePrivate =
        params.includePrivate &&
        (params.userRole === 'admin' || params.userRole === 'manager');
      const hasProductCols = await supportsProductColumns();
      const typeFilter =
        params.productType && params.productType !== 'all' ? params.productType : null;

      const buildQuery = (cols: string) => {
        let q = supabase.from('posts').select(cols);

        if (sort === 'price-low') {
          q = q.order('price', { ascending: true }).order('created_at', { ascending: false });
        } else if (sort === 'price-high') {
          q = q.order('price', { ascending: false }).order('created_at', { ascending: false });
        } else {
          q = q.order('created_at', { ascending: false });
        }

        if (!canSeePrivate) {
          q = q.eq('status', 'public');
        }
        // Cursor paging is only stable for the newest-first ordering.
        if (params.cursor && sort === 'newest') {
          q = q.lt('created_at', params.cursor);
        }
        q = q.limit(limit + 1);

        if (params.category && params.category !== 'All') {
          q = q.eq('category', params.category);
        }
        if (typeFilter && hasProductCols) {
          q = q.eq('product_type', typeFilter);
        }
        if (search) {
          const safe = search.replace(/[,()]/g, ' ');
          if (safe.startsWith('#') && safe.length > 1) {
            const bare = safe.slice(1);
            q = q.or(`title.ilike.%${bare}%,content.ilike.%${safe}%,content.ilike.%${bare}%`);
          } else {
            q = q.or(`title.ilike.%${safe}%,content.ilike.%${safe}%`);
          }
        }
        return q;
      };

      let { data: rows, error } = await buildQuery(
        hasProductCols ? POST_PRODUCT_SELECT : POST_EXTENDED_SELECT
      );
      if (error && isMissingYoutubeColumnError(error)) {
        const retry = await buildQuery(
          hasProductCols ? POST_PRODUCT_BASE_SELECT : POST_BASE_SELECT
        );
        rows = retry.data;
        error = retry.error;
      }
      if (error) throw error;

      const list = (rows || []) as unknown as Record<string, unknown>[];
      const hasMore = list.length > limit;
      const pageRows = hasMore ? list.slice(0, limit) : list;

      let likedSet = new Set<string>();
      let purchasedSet = new Set<string>();

      if (params.userId && pageRows.length > 0) {
        const postIds = pageRows.map((r) => String(r.id));
        const [likesRes, purchasesRes] = await Promise.all([
          supabase
            .from('likes')
            .select('post_id')
            .eq('user_id', params.userId)
            .in('post_id', postIds),
          supabase
            .from('purchases')
            .select('post_id')
            .eq('user_id', params.userId)
            .eq('payment_status', 'completed')
            .in('post_id', postIds),
        ]);
        likedSet = new Set((likesRes.data || []).map((l) => String(l.post_id)));
        purchasedSet = new Set((purchasesRes.data || []).map((p) => String(p.post_id)));
      }

      const posts = pageRows.map((r) =>
        mapSupabasePost(r, likedSet, purchasedSet, {
          userId: params.userId,
          role: params.userRole,
        })
      );
      const nextCursor =
        hasMore && posts.length > 0 && sort === 'newest'
          ? posts[posts.length - 1].createdAt
          : null;
      return { posts, hasMore, nextCursor };
    }

    // Local preview mode
    const canSeePrivate =
      params.includePrivate &&
      (params.userRole === 'admin' || params.userRole === 'manager');
    const typeFilter =
      params.productType && params.productType !== 'all' ? params.productType : null;

    let filtered = [...localStore.posts].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    if (sort === 'price-low') {
      filtered.sort((a, b) => a.price - b.price);
    } else if (sort === 'price-high') {
      filtered.sort((a, b) => b.price - a.price);
    }

    if (!canSeePrivate) {
      filtered = filtered.filter((p) => p.status === 'public');
    }
    if (typeFilter) {
      filtered = filtered.filter((p) => normalizeProductType(p.product_type) === typeFilter);
    }
    if (params.category && params.category !== 'All') {
      filtered = filtered.filter((p) => p.category === params.category);
    }
    if (search) {
      const qLower = search.toLowerCase().replace(/^#/, '');
      filtered = filtered.filter(
        (p) =>
          p.title.toLowerCase().includes(qLower) ||
          p.content.toLowerCase().includes(qLower) ||
          (p.category || '').toLowerCase().includes(qLower)
      );
    }
    if (params.cursor && sort === 'newest') {
      const cursorMs = new Date(params.cursor).getTime();
      filtered = filtered.filter((p) => new Date(p.created_at).getTime() < cursorMs);
    }

    const hasMore = filtered.length > limit;
    const pageRows = hasMore ? filtered.slice(0, limit) : filtered;
    const posts = pageRows.map((row) => mapLocalPost(row, params.userId, params.userRole));
    const nextCursor =
      hasMore && posts.length > 0 && sort === 'newest'
        ? posts[posts.length - 1].createdAt
        : null;
    return { posts, hasMore, nextCursor };
  },

  async getPostById(id: string, userId?: string, role?: UserRole): Promise<Post | null> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const hasProductCols = await supportsProductColumns();
      let { data: row, error } = await supabase
        .from('posts')
        .select(hasProductCols ? POST_PRODUCT_SELECT : POST_EXTENDED_SELECT)
        .eq('id', id)
        .maybeSingle();

      if (error && isMissingYoutubeColumnError(error)) {
        const retry = await supabase
          .from('posts')
          .select(hasProductCols ? POST_PRODUCT_BASE_SELECT : POST_BASE_SELECT)
          .eq('id', id)
          .maybeSingle();
        row = retry.data as typeof row;
        error = retry.error;
      }
      if (error) throw error;
      if (!row) return null;

      const likedSet = new Set<string>();
      const purchasedSet = new Set<string>();
      if (userId) {
        const [likeRes, purchaseRes] = await Promise.all([
          supabase
            .from('likes')
            .select('post_id')
            .eq('post_id', id)
            .eq('user_id', userId)
            .maybeSingle(),
          supabase
            .from('purchases')
            .select('post_id')
            .eq('post_id', id)
            .eq('user_id', userId)
            .eq('payment_status', 'completed')
            .maybeSingle(),
        ]);
        if (likeRes.data) likedSet.add(id);
        if (purchaseRes.data) purchasedSet.add(id);
      }

      return mapSupabasePost(row as unknown as Record<string, unknown>, likedSet, purchasedSet, {
        userId,
        role,
      });
    }

    const row = localStore.posts.find((p) => p.id === id);
    if (!row) return null;
    return mapLocalPost(row, userId, role);
  },

  async createPost(authorId: string, input: PostInput): Promise<Post> {
    const safeCover = input.coverImage ? normalizeImageUrl(input.coverImage) : null;
    const normalizedYt = normalizeYouTubeUrl(input.youtubeUrl);
    const priceValue = Math.max(0, Number(input.price || 0) || 0);
    const statusValue: PostStatus = input.status === 'private' ? 'private' : 'public';
    const productType = normalizeProductType(input.productType);
    const previewValue = input.preview?.trim() ? input.preview.trim() : null;
    const metadataValue = toProductMetadata(input.metadata) || null;

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const basePayload = {
        author_id: authorId,
        title: input.title.trim(),
        content: input.content.trim(),
        prompt_used: input.prompt || '',
        tone: input.tone || 'Professional',
        cover_image: safeCover,
        category: input.category || 'Study Notes',
        thumbnail_style: input.thumbnailStyle || null,
        is_featured: Boolean(input.isFeatured),
        status: statusValue,
        price: priceValue,
      };
      const productPayload = {
        ...basePayload,
        product_type: productType,
        preview: previewValue,
        metadata: metadataValue || {},
      };
      const hasProductCols = await supportsProductColumns();

      let { data, error } = await supabase
        .from('posts')
        .insert({
          ...(hasProductCols ? productPayload : basePayload),
          youtube_url: normalizedYt,
        })
        .select('id')
        .single();

      if (error && isMissingYoutubeColumnError(error)) {
        const retry = await supabase
          .from('posts')
          .insert({
            ...(hasProductCols ? productPayload : basePayload),
            content: attachYouTubeFallback(basePayload.content, normalizedYt),
          })
          .select('id')
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error || !data) throw error || new Error('Failed to create post');
      const created = await this.getPostById(data.id, authorId);
      if (!created) throw new Error('Created post could not be loaded.');
      return created;
    }

    const nowIso = new Date().toISOString();
    const newPost: StoredPost = {
      id: localStore.nextId(),
      author_id: authorId,
      title: input.title.trim(),
      content: input.content.trim(),
      prompt_used: input.prompt || '',
      tone: input.tone || 'Professional',
      cover_image: safeCover,
      youtube_url: normalizedYt,
      category: input.category || 'Study Notes',
      thumbnail_style: input.thumbnailStyle || 'solid-dark',
      is_featured: Boolean(input.isFeatured),
      status: statusValue,
      price: priceValue,
      product_type: productType,
      preview: previewValue,
      metadata: metadataValue || {},
      likes_count: 0,
      created_at: nowIso,
      updated_at: nowIso,
    };
    localStore.posts.unshift(newPost);
    return mapLocalPost(newPost, authorId, 'admin');
  },

  async updatePost(id: string, input: Partial<PostInput>): Promise<Post | null> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const updatePayload: Record<string, unknown> = {};
      if (input.title !== undefined) updatePayload.title = input.title.trim();
      if (input.content !== undefined) updatePayload.content = input.content.trim();
      if (input.prompt !== undefined) updatePayload.prompt_used = input.prompt;
      if (input.tone !== undefined) updatePayload.tone = input.tone;
      if (input.coverImage !== undefined) {
        updatePayload.cover_image = input.coverImage ? normalizeImageUrl(input.coverImage) : null;
      }
      if (input.youtubeUrl !== undefined) {
        updatePayload.youtube_url = normalizeYouTubeUrl(input.youtubeUrl);
      }
      if (input.category !== undefined) updatePayload.category = input.category;
      if (input.thumbnailStyle !== undefined) {
        updatePayload.thumbnail_style = input.thumbnailStyle || null;
      }
      if (input.status !== undefined) {
        updatePayload.status = input.status === 'private' ? 'private' : 'public';
      }
      if (input.price !== undefined) {
        updatePayload.price = Math.max(0, Number(input.price) || 0);
      }
      if (input.isFeatured !== undefined) {
        updatePayload.is_featured = Boolean(input.isFeatured);
      }
      if (input.productType !== undefined) {
        updatePayload.product_type = normalizeProductType(input.productType);
      }
      if (input.preview !== undefined) {
        updatePayload.preview = input.preview?.trim() ? input.preview.trim() : null;
      }
      if (input.metadata !== undefined) {
        updatePayload.metadata = toProductMetadata(input.metadata) || {};
      }

      // Drop product columns if the migration hasn't been applied yet.
      if (!(await supportsProductColumns())) {
        delete updatePayload.product_type;
        delete updatePayload.preview;
        delete updatePayload.metadata;
      }

      let { error } = await supabase.from('posts').update(updatePayload).eq('id', id);
      if (error && isMissingYoutubeColumnError(error)) {
        const { youtube_url, ...fallback } = updatePayload;
        if (input.youtubeUrl !== undefined) {
          const existing = await this.getPostById(id, undefined, 'admin');
          fallback.content = attachYouTubeFallback(
            String(fallback.content ?? existing?.content ?? ''),
            youtube_url ? String(youtube_url) : null
          );
        }
        const retry = await supabase.from('posts').update(fallback).eq('id', id);
        error = retry.error;
      }
      if (error) throw error;
      return this.getPostById(id, undefined, 'admin');
    }

    const found = localStore.posts.find((p) => p.id === id);
    if (!found) return null;

    if (input.title !== undefined) found.title = input.title.trim();
    if (input.content !== undefined) found.content = input.content.trim();
    if (input.prompt !== undefined) found.prompt_used = input.prompt;
    if (input.tone !== undefined) found.tone = input.tone;
    if (input.coverImage !== undefined) {
      found.cover_image = input.coverImage ? normalizeImageUrl(input.coverImage) : null;
    }
    if (input.youtubeUrl !== undefined) {
      found.youtube_url = normalizeYouTubeUrl(input.youtubeUrl);
    }
    if (input.category !== undefined) found.category = input.category;
    if (input.thumbnailStyle !== undefined) found.thumbnail_style = input.thumbnailStyle || null;
    if (input.status !== undefined) {
      found.status = input.status === 'private' ? 'private' : 'public';
    }
    if (input.price !== undefined) found.price = Math.max(0, Number(input.price) || 0);
    if (input.isFeatured !== undefined) found.is_featured = Boolean(input.isFeatured);
    if (input.productType !== undefined) {
      found.product_type = normalizeProductType(input.productType);
    }
    if (input.preview !== undefined) {
      found.preview = input.preview?.trim() ? input.preview.trim() : null;
    }
    if (input.metadata !== undefined) {
      found.metadata = toProductMetadata(input.metadata) || {};
    }
    found.updated_at = new Date().toISOString();

    return mapLocalPost(found, undefined, 'admin');
  },

  async deletePost(id: string): Promise<void> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from('posts').delete().eq('id', id);
      if (error) throw error;
      return;
    }
    localStore.posts = localStore.posts.filter((p) => p.id !== id);
  },

  async toggleLike(postId: string, userId: string): Promise<{ isLiked: boolean; likes: number }> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data: existing } = await supabase
        .from('likes')
        .select('user_id')
        .eq('post_id', postId)
        .eq('user_id', userId)
        .maybeSingle();

      const { data: postRow } = await supabase
        .from('posts')
        .select('likes_count')
        .eq('id', postId)
        .maybeSingle();

      const currentLikes = Number(postRow?.likes_count || 0);
      if (existing) {
        await supabase.from('likes').delete().eq('post_id', postId).eq('user_id', userId);
        const nextLikes = Math.max(0, currentLikes - 1);
        await supabase.from('posts').update({ likes_count: nextLikes }).eq('id', postId);
        return { isLiked: false, likes: nextLikes };
      } else {
        await supabase.from('likes').insert({ post_id: postId, user_id: userId });
        const nextLikes = currentLikes + 1;
        await supabase.from('posts').update({ likes_count: nextLikes }).eq('id', postId);
        return { isLiked: true, likes: nextLikes };
      }
    }

    const post = localStore.posts.find((p) => p.id === postId);
    if (!post) throw new Error('Post not found');
    const key = `${userId}:${postId}`;
    if (localStore.likes.has(key)) {
      localStore.likes.delete(key);
      post.likes_count = Math.max(0, post.likes_count - 1);
      return { isLiked: false, likes: post.likes_count };
    } else {
      localStore.likes.add(key);
      post.likes_count += 1;
      return { isLiked: true, likes: post.likes_count };
    }
  },

  // ---------------- PURCHASES & PAYPAL AUDIT LOG ----------------
  async upsertPurchaseAndTransaction(params: {
    userId: string;
    postId: string;
    amount: number;
    currency: string;
    status: 'pending' | 'completed' | 'failed' | 'refunded';
    paypalOrderId?: string | null;
    paypalCaptureId?: string | null;
    payerEmail?: string | null;
    payerName?: string | null;
    note?: string | null;
    rawPayload?: unknown;
  }): Promise<{ purchaseId: string }> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data: purchase, error: upsertErr } = await supabase
        .from('purchases')
        .upsert(
          {
            user_id: params.userId,
            post_id: params.postId,
            amount_paid: params.amount,
            currency: params.currency,
            payment_provider: 'paypal',
            payment_status: params.status,
            paypal_order_id: params.paypalOrderId || null,
            paypal_capture_id: params.paypalCaptureId || null,
            payer_email: params.payerEmail || null,
            payer_name: params.payerName || null,
            note: params.note || null,
          },
          { onConflict: 'user_id,post_id' }
        )
        .select('id')
        .maybeSingle();

      if (upsertErr) throw upsertErr;

      await supabase.from('payment_transactions').insert({
        purchase_id: purchase?.id || null,
        user_id: params.userId,
        post_id: params.postId,
        provider: 'paypal',
        paypal_order_id: params.paypalOrderId || null,
        paypal_capture_id: params.paypalCaptureId || null,
        payer_email: params.payerEmail || null,
        payer_name: params.payerName || null,
        amount: params.amount,
        currency: params.currency,
        status: params.status,
        raw_payload: params.rawPayload ?? null,
      });

      return { purchaseId: purchase?.id || '' };
    }

    const nowIso = new Date().toISOString();
    let existing = localStore.purchases.find(
      (p) => p.user_id === params.userId && p.post_id === params.postId
    );
    if (existing) {
      existing.amount_paid = params.amount;
      existing.currency = params.currency;
      existing.payment_status = params.status;
      existing.paypal_order_id = params.paypalOrderId ?? existing.paypal_order_id;
      existing.paypal_capture_id = params.paypalCaptureId ?? existing.paypal_capture_id;
      existing.payer_email = params.payerEmail ?? existing.payer_email;
      existing.payer_name = params.payerName ?? existing.payer_name;
      existing.note = params.note ?? existing.note;
      existing.updated_at = nowIso;
    } else {
      existing = {
        id: localStore.nextId(),
        user_id: params.userId,
        post_id: params.postId,
        amount_paid: params.amount,
        currency: params.currency,
        payment_provider: 'paypal',
        payment_status: params.status,
        paypal_order_id: params.paypalOrderId || null,
        paypal_capture_id: params.paypalCaptureId || null,
        payer_email: params.payerEmail || null,
        payer_name: params.payerName || null,
        note: params.note || null,
        created_at: nowIso,
        updated_at: nowIso,
      };
      localStore.purchases.push(existing);
    }

    localStore.paymentTransactions.push({
      id: localStore.nextId(),
      purchase_id: existing.id,
      user_id: params.userId,
      post_id: params.postId,
      provider: 'paypal',
      paypal_order_id: params.paypalOrderId || null,
      paypal_capture_id: params.paypalCaptureId || null,
      payer_email: params.payerEmail || null,
      payer_name: params.payerName || null,
      amount: params.amount,
      currency: params.currency,
      status: params.status,
      raw_payload: params.rawPayload ?? null,
      created_at: nowIso,
    });

    return { purchaseId: existing.id };
  },

  async findPurchaseByOrderId(orderId: string): Promise<StoredPurchase | null> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from('purchases')
        .select('*')
        .eq('paypal_order_id', orderId)
        .maybeSingle();
      return (data as StoredPurchase | null) ?? null;
    }
    return localStore.purchases.find((p) => p.paypal_order_id === orderId) ?? null;
  },

  // ---------------- SEARCH HISTORY ----------------
  async recordSearchHistory(userId: string, query: string): Promise<void> {
    const clean = query.trim();
    if (!clean) return;
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      await supabase.from('search_history').insert({ user_id: userId, query: clean });
      return;
    }
    localStore.searchHistory.unshift({
      id: localStore.nextId(),
      user_id: userId,
      query: clean,
      created_at: new Date().toISOString(),
    });
  },

  async getSearchHistory(userId: string): Promise<{ query: string }[]> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('search_history')
        .select('query, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) return [];
      const seen = new Set<string>();
      const unique: { query: string }[] = [];
      for (const row of data || []) {
        const q = String(row.query || '').trim();
        if (q && !seen.has(q.toLowerCase())) {
          seen.add(q.toLowerCase());
          unique.push({ query: q });
          if (unique.length >= 10) break;
        }
      }
      return unique;
    }

    const seen = new Set<string>();
    const unique: { query: string }[] = [];
    for (const row of localStore.searchHistory) {
      if (row.user_id !== userId) continue;
      const q = row.query.trim();
      if (q && !seen.has(q.toLowerCase())) {
        seen.add(q.toLowerCase());
        unique.push({ query: q });
        if (unique.length >= 10) break;
      }
    }
    return unique;
  },

  async deleteSearchHistory(userId: string, query?: string): Promise<void> {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      let del = supabase.from('search_history').delete().eq('user_id', userId);
      if (query) del = del.eq('query', query);
      await del;
      return;
    }
    localStore.searchHistory = localStore.searchHistory.filter((row) => {
      if (row.user_id !== userId) return true;
      if (query) return row.query !== query;
      return false;
    });
  },

  // ---------------- RECOMMENDATIONS ----------------
  async recommendPosts(queryText: string, limit = 4): Promise<{ posts: AIRecommendation[]; intent: string }> {
    const clean = queryText.trim();
    if (!clean) return { posts: [], intent: 'none' };

    const lower = clean.toLowerCase();
    const isLatest = /\b(latest|newest|recent|new)\b/.test(lower);
    const isPopular = /\b(popular|trending|top|best|most liked)\b/.test(lower);
    const isPaid = /\b(paid|premium|buy|purchase)\b/.test(lower);
    const isFree = /\b(free)\b/.test(lower);

    const stopwords = new Set([
      'a', 'an', 'the', 'is', 'are', 'was', 'were', 'to', 'of', 'in', 'on', 'at', 'for',
      'with', 'about', 'by', 'from', 'and', 'or', 'but', 'how', 'what', 'why', 'when',
      'where', 'who', 'can', 'could', 'would', 'should', 'me', 'my', 'you', 'your', 'we',
      'find', 'search', 'show', 'give', 'tell', 'explain', 'summarize', 'post', 'posts',
      'article', 'articles', 'note', 'notes', 'read', 'reading', 'please', 'help', 'any',
      'latest', 'newest', 'recent', 'new', 'popular', 'trending', 'top', 'best', 'paid',
      'premium', 'free',
    ]);

    const keywords = Array.from(
      new Set(
        lower
          .replace(/[^\w\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 2 && !stopwords.has(w))
      )
    ).slice(0, 5);

    const { posts: allPublic } = await this.listPosts({ limit: 50 });

    let filtered = allPublic;
    if (isPaid) filtered = filtered.filter((p) => p.price > 0);
    if (isFree) filtered = filtered.filter((p) => p.price === 0);
    if (keywords.length > 0) {
      const matched = filtered.filter((p) => {
        const hay = `${p.title} ${p.category || ''} ${p.content}`.toLowerCase();
        return keywords.some((kw) => hay.includes(kw));
      });
      if (matched.length > 0) {
        filtered = matched;
      } else if (!isLatest && !isPopular && !isPaid && !isFree) {
        return { posts: [], intent: 'general' };
      }
    } else if (!isLatest && !isPopular && !isPaid && !isFree) {
      return { posts: [], intent: 'general' };
    }

    filtered = [...filtered].sort((a, b) =>
      isLatest
        ? new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        : b.likes - a.likes || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const intent = isLatest
      ? 'latest'
      : isPopular
      ? 'popular'
      : isPaid
      ? 'paid'
      : isFree
      ? 'free'
      : 'topic';

    const posts: AIRecommendation[] = filtered.slice(0, limit).map((p) => ({
      id: p.id,
      title: p.title,
      snippet: p.content.replace(/[#>*_`]/g, '').slice(0, 120).trim() + '…',
      category: p.category || 'Post',
      price: p.price,
      likes: p.likes,
      coverImage: p.coverImage || null,
      thumbnailStyle: p.thumbnailStyle || null,
      author: p.author,
    }));

    return { posts, intent };
  },

  // ---------------- ADMIN ANALYTICS ----------------
  async getAdminAnalytics(): Promise<AdminAnalytics> {
    let profiles: ManagedUser[] = [];
    let posts: Array<{
      id: string;
      title: string;
      category: string;
      price: number;
      likes: number;
      author: string;
      coverImage: string | null;
      thumbnailStyle: string | null;
    }> = [];
    let purchases: Array<{ postId: string; amountPaid: number }> = [];

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const [profilesRes, postsRes, purchasesRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, email, full_name, role, avatar_url, created_at')
          .order('created_at', { ascending: false }),
        supabase
          .from('posts')
          .select(
            'id, title, category, price, likes_count, cover_image, thumbnail_style, profiles!posts_author_id_fkey(full_name)'
          )
          .order('likes_count', { ascending: false }),
        supabase
          .from('purchases')
          .select('post_id, amount_paid')
          .eq('payment_status', 'completed'),
      ]);

      if (profilesRes.error) throw profilesRes.error;
      if (postsRes.error) throw postsRes.error;
      if (purchasesRes.error) throw purchasesRes.error;

      profiles = (profilesRes.data || []).map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.full_name || 'Reader',
        role: normalizeRole(u.role),
        avatarUrl: u.avatar_url || undefined,
        createdAt: u.created_at,
      }));

      posts = (postsRes.data || []).map((p: Record<string, unknown>) => {
        const authorField = p.profiles as { full_name?: string } | Array<{ full_name?: string }> | null;
        const authorObj = Array.isArray(authorField) ? authorField[0] : authorField;
        return {
          id: String(p.id),
          title: String(p.title || ''),
          category: String(p.category || 'Post'),
          price: parseFloat(String(p.price || '0')) || 0,
          likes: Number(p.likes_count || 0),
          author: authorObj?.full_name || 'Companion',
          coverImage: p.cover_image ? String(p.cover_image) : null,
          thumbnailStyle: p.thumbnail_style ? String(p.thumbnail_style) : null,
        };
      });

      purchases = (purchasesRes.data || []).map((pu) => ({
        postId: String(pu.post_id),
        amountPaid: parseFloat(String(pu.amount_paid || '0')) || 0,
      }));
    } else {
      profiles = localStore.profiles.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        role: u.role,
        avatarUrl: u.avatar_url || undefined,
        createdAt: u.created_at,
      }));

      posts = [...localStore.posts]
        .sort((a, b) => b.likes_count - a.likes_count)
        .map((p) => {
          const author = localStore.profiles.find((u) => u.id === p.author_id);
          return {
            id: p.id,
            title: p.title,
            category: p.category || 'Post',
            price: p.price,
            likes: p.likes_count,
            author: author?.full_name || 'Companion',
            coverImage: p.cover_image,
            thumbnailStyle: p.thumbnail_style,
          };
        });

      purchases = localStore.purchases
        .filter((pu) => pu.payment_status === 'completed')
        .map((pu) => ({
          postId: pu.post_id,
          amountPaid: pu.amount_paid,
        }));
    }

    const totalUsers = profiles.length;
    const adminCount = profiles.filter((u) => u.role === 'admin').length;
    const managerCount = profiles.filter((u) => u.role === 'manager').length;
    const readerCount = Math.max(0, totalUsers - adminCount - managerCount);

    const totalPosts = posts.length;
    const paidPostsCount = posts.filter((p) => p.price > 0).length;
    const freePostsCount = totalPosts - paidPostsCount;
    const totalLikes = posts.reduce((sum, p) => sum + p.likes, 0);
    const totalPurchases = purchases.length;
    const totalRevenue = Number(
      purchases.reduce((sum, pu) => sum + pu.amountPaid, 0).toFixed(2)
    );

    const purchaseMap = new Map<string, { count: number; revenue: number }>();
    for (const pu of purchases) {
      const current = purchaseMap.get(pu.postId) || { count: 0, revenue: 0 };
      current.count += 1;
      current.revenue += pu.amountPaid;
      purchaseMap.set(pu.postId, current);
    }

    const postById = new Map(posts.map((p) => [p.id, p]));
    const mostPurchasedPosts = Array.from(purchaseMap.entries())
      .map(([postId, stats]) => {
        const p = postById.get(postId);
        if (!p) return null;
        return {
          id: p.id,
          title: p.title,
          category: p.category,
          price: p.price,
          author: p.author,
          coverImage: p.coverImage,
          thumbnailStyle: p.thumbnailStyle,
          purchasesCount: stats.count,
          revenue: Number(stats.revenue.toFixed(2)),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.purchasesCount - a.purchasesCount || b.revenue - a.revenue)
      .slice(0, 5);

    const topLikedPosts = posts.slice(0, 5);
    const recentUsers = profiles.slice(0, 6);

    return {
      summary: {
        totalUsers,
        adminCount,
        managerCount,
        readerCount,
        totalPosts,
        paidPostsCount,
        freePostsCount,
        totalLikes,
        totalPurchases,
        totalRevenue,
      },
      mostPurchasedPosts,
      topLikedPosts,
      recentUsers,
    };
  },

  /**
   * Immediately revokes a buyer's access when PayPal sends a refund or chargeback
   * reversal webhook (`PAYMENT.CAPTURE.REFUNDED` / `PAYMENT.CAPTURE.REVERSED`).
   * Because every entitlement check requires `payment_status = 'completed'`,
   * flipping to `'refunded'` locks the post body, interactive game frames, and
   * protected downloads immediately.
   */
  async revokePurchaseByPayPalIds(params: {
    orderId?: string | null;
    captureId?: string | null;
    reason?: string;
    rawPayload?: unknown;
  }): Promise<{ revoked: boolean; userId?: string; postId?: string }> {
    const orderId = params.orderId?.trim() || null;
    const captureId = params.captureId?.trim() || null;
    if (!orderId && !captureId) return { revoked: false };

    const note = params.reason || 'Revoked via PayPal refund/reversal webhook';

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      type RevokeRow = {
        id: string;
        user_id: string;
        post_id: string;
        amount_paid: number;
        currency: string;
      };
      let row: RevokeRow | null = null;

      if (captureId) {
        const res = await supabase
          .from('purchases')
          .select('id, user_id, post_id, amount_paid, currency')
          .eq('paypal_capture_id', captureId)
          .maybeSingle();
        if (res.data) row = res.data as unknown as RevokeRow;
      }
      if (!row && orderId) {
        const res = await supabase
          .from('purchases')
          .select('id, user_id, post_id, amount_paid, currency')
          .eq('paypal_order_id', orderId)
          .maybeSingle();
        if (res.data) row = res.data as unknown as RevokeRow;
      }
      if (!row) return { revoked: false };

      await supabase
        .from('purchases')
        .update({ payment_status: 'refunded', note })
        .eq('id', row.id);

      await supabase.from('payment_transactions').insert({
        purchase_id: row.id,
        user_id: row.user_id,
        post_id: row.post_id,
        provider: 'paypal',
        paypal_order_id: orderId,
        paypal_capture_id: captureId,
        amount: Number(row.amount_paid || 0),
        currency: row.currency || 'USD',
        status: 'refunded',
        raw_payload: params.rawPayload ?? null,
      });

      return { revoked: true, userId: String(row.user_id), postId: String(row.post_id) };
    }

    const row = localStore.purchases.find(
      (p) =>
        (captureId && p.paypal_capture_id === captureId) ||
        (orderId && p.paypal_order_id === orderId)
    );
    if (!row) return { revoked: false };
    row.payment_status = 'refunded';
    row.note = note;
    row.updated_at = new Date().toISOString();
    localStore.paymentTransactions.unshift({
      id: localStore.nextId(),
      purchase_id: row.id,
      user_id: row.user_id,
      post_id: row.post_id,
      provider: 'paypal',
      paypal_order_id: orderId,
      paypal_capture_id: captureId,
      payer_email: row.payer_email,
      payer_name: row.payer_name,
      amount: row.amount_paid,
      currency: row.currency,
      status: 'refunded',
      raw_payload: params.rawPayload ?? null,
      created_at: new Date().toISOString(),
    });
    return { revoked: true, userId: row.user_id, postId: row.post_id };
  },

  /**
   * Looks up a purchase by PayPal order ID alone (used when the buyer scans a
   * QR code on their phone and PayPal redirects the phone browser to /payment/success).
   */
  async findPurchaseByPayPalOrderId(orderId: string): Promise<{
    userId: string;
    postId: string;
    expectedAmount: number;
    status: string;
    couponCode?: string;
  } | null> {
    const extractCoupon = (note?: string | null): string | undefined => {
      if (!note) return undefined;
      const m = note.match(/Coupon\s+([A-Z0-9_-]{3,32})/i);
      return m ? m[1].toUpperCase() : undefined;
    };

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('purchases')
        .select('user_id, post_id, amount_paid, payment_status, note')
        .eq('paypal_order_id', orderId)
        .maybeSingle();
      if (error || !data) return null;
      const amount = Number(data.amount_paid);
      if (!Number.isFinite(amount) || amount < 0) return null;
      return {
        userId: String(data.user_id),
        postId: String(data.post_id),
        expectedAmount: amount,
        status: String(data.payment_status || 'pending'),
        couponCode: extractCoupon(data.note as string | null),
      };
    }

    const row = localStore.purchases.find((p) => p.paypal_order_id === orderId);
    if (!row) return null;
    return {
      userId: row.user_id,
      postId: row.post_id,
      expectedAmount: row.amount_paid,
      status: row.payment_status,
      couponCode: extractCoupon(row.note),
    };
  },

  /**
   * Recovers a pending purchase row by PayPal order ID so checkout amounts and
   * applied promo codes survive server restarts and multi-instance deployments.
   */
  async findPendingPurchaseByOrderId(
    orderId: string,
    userId: string,
    postId: string
  ): Promise<{ expectedAmount: number; couponCode?: string } | null> {
    const extractCoupon = (note?: string | null): string | undefined => {
      if (!note) return undefined;
      const m = note.match(/Coupon\s+([A-Z0-9_-]{3,32})/i);
      return m ? m[1].toUpperCase() : undefined;
    };

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('purchases')
        .select('amount_paid, note')
        .eq('paypal_order_id', orderId)
        .eq('user_id', userId)
        .eq('post_id', postId)
        .maybeSingle();
      if (error || !data) return null;
      const amount = Number(data.amount_paid);
      if (!Number.isFinite(amount) || amount < 0) return null;
      return {
        expectedAmount: amount,
        couponCode: extractCoupon(data.note as string | null),
      };
    }

    const row = localStore.purchases.find(
      (p) => p.paypal_order_id === orderId && p.user_id === userId && p.post_id === postId
    );
    if (!row) return null;
    return {
      expectedAmount: row.amount_paid,
      couponCode: extractCoupon(row.note),
    };
  },

  async listBookmarkedPostIds(userId: string): Promise<string[]> {
    if (isSupabaseConfigured()) {
      if (!(await supportsBookmarksTable())) return [];
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('bookmarks')
        .select('post_id')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) return [];
      return (data ?? []).map((r) => String(r.post_id));
    }
    const prefix = `${userId}:`;
    const ids: string[] = [];
    for (const key of localStore.bookmarks) {
      if (key.startsWith(prefix)) ids.push(key.slice(prefix.length));
    }
    return ids;
  },

  async toggleBookmark(
    userId: string,
    postId: string
  ): Promise<{ isBookmarked: boolean; ids: string[]; persisted: boolean }> {
    if (isSupabaseConfigured()) {
      if (!(await supportsBookmarksTable())) {
        return { isBookmarked: false, ids: [], persisted: false };
      }
      const supabase = getSupabaseClient();
      const { data: existing } = await supabase
        .from('bookmarks')
        .select('post_id')
        .eq('user_id', userId)
        .eq('post_id', postId)
        .maybeSingle();

      if (existing) {
        await supabase.from('bookmarks').delete().eq('user_id', userId).eq('post_id', postId);
        const ids = await this.listBookmarkedPostIds(userId);
        return { isBookmarked: false, ids, persisted: true };
      }
      await supabase.from('bookmarks').insert({ user_id: userId, post_id: postId });
      const ids = await this.listBookmarkedPostIds(userId);
      return { isBookmarked: true, ids, persisted: true };
    }

    const key = `${userId}:${postId}`;
    const existed = localStore.bookmarks.has(key);
    if (existed) {
      localStore.bookmarks.delete(key);
    } else {
      localStore.bookmarks.add(key);
    }
    const ids = await this.listBookmarkedPostIds(userId);
    return { isBookmarked: !existed, ids, persisted: true };
  },

  /**
   * Single-call Profile Library loader: returns authored, owned (purchased),
   * liked, and saved posts + bookmarked IDs without forcing the client to scan
   * paginated global feed endpoints.
   */
  async getUserLibrary(
    userId: string,
    role: UserRole
  ): Promise<{
    authored: Post[];
    owned: Post[];
    liked: Post[];
    saved: Post[];
    savedIds: string[];
  }> {
    const canAuthor = role === 'admin' || role === 'manager';

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const [purchasesRes, likesRes, savedIds, authoredRes] = await Promise.all([
        supabase
          .from('purchases')
          .select('post_id')
          .eq('user_id', userId)
          .eq('payment_status', 'completed')
          .limit(200),
        supabase.from('likes').select('post_id').eq('user_id', userId).limit(200),
        this.listBookmarkedPostIds(userId),
        canAuthor
          ? supabase
              .from('posts')
              .select('id')
              .eq('author_id', userId)
              .order('created_at', { ascending: false })
              .limit(200)
          : Promise.resolve({ data: [] as Array<{ id: string }>, error: null }),
      ]);

      const ownedIds = (purchasesRes.data ?? []).map((r) => String(r.post_id));
      const likedIds = (likesRes.data ?? []).map((r) => String(r.post_id));
      const authoredIds = (authoredRes.data ?? []).map((r) => String(r.id));

      const uniqueIds = Array.from(new Set([...authoredIds, ...ownedIds, ...likedIds, ...savedIds]));
      if (uniqueIds.length === 0) {
        return { authored: [], owned: [], liked: [], saved: [], savedIds };
      }

      const hasProductCols = await supportsProductColumns();
      let { data: rows, error } = await supabase
        .from('posts')
        .select(hasProductCols ? POST_PRODUCT_SELECT : POST_EXTENDED_SELECT)
        .in('id', uniqueIds)
        .order('created_at', { ascending: false });

      if (error && isMissingYoutubeColumnError(error)) {
        const retry = await supabase
          .from('posts')
          .select(hasProductCols ? POST_PRODUCT_BASE_SELECT : POST_BASE_SELECT)
          .in('id', uniqueIds)
          .order('created_at', { ascending: false });
        rows = retry.data as typeof rows;
        error = retry.error;
      }
      if (error) throw error;

      const likedSet = new Set(likedIds);
      const ownedSet = new Set(ownedIds);
      const savedSet = new Set(savedIds);
      const mapped = (rows ?? []).map((row) =>
        mapSupabasePost(row as unknown as Record<string, unknown>, likedSet, ownedSet, {
          userId,
          role,
        })
      );

      return {
        authored: canAuthor ? mapped.filter((p) => p.authorId === userId) : [],
        owned: mapped.filter((p) => ownedSet.has(p.id) && p.price > 0),
        liked: mapped.filter((p) => likedSet.has(p.id)),
        saved: mapped.filter((p) => savedSet.has(p.id)),
        savedIds,
      };
    }

    const savedIds = await this.listBookmarkedPostIds(userId);
    const savedSet = new Set(savedIds);
    const mapped = [...localStore.posts]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((row) => mapLocalPost(row, userId, role));

    return {
      authored: canAuthor ? mapped.filter((p) => p.authorId === userId) : [],
      owned: mapped.filter((p) => p.hasPurchased && p.price > 0),
      liked: mapped.filter((p) => p.isLiked),
      saved: mapped.filter((p) => savedSet.has(p.id)),
      savedIds,
    };
  },
};
