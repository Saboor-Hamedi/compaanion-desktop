import type {
  AdminAnalytics,
  AIMode,
  AIRecommendation,
  ManagedUser,
  Post,
  PostInput,
  ProductType,
  StoreSort,
  SystemStatus,
  UserProfile,
  UserRole,
} from '../types/index.ts';
import { resolveApiBaseUrl } from './desktop.ts';

let memoryToken: string | null = null;

export function setMemoryAuthToken(token: string | null) {
  memoryToken = token;
}

export function getMemoryAuthToken(): string | null {
  return memoryToken;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (memoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const baseUrl = resolveApiBaseUrl();
  const targetUrl = url.startsWith('http') ? url : `${baseUrl}${url}`;
  const res = await fetch(targetUrl, { ...options, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }

  if (!res.ok) {
    const message =
      typeof data.error === 'string' && data.error
        ? data.error
        : `Request failed (${res.status})`;
    throw new Error(message);
  }

  return data as T;
}

export const api = {
  getSystemStatus(): Promise<SystemStatus> {
    return request<SystemStatus>('/api/system/status');
  },

  // Auth
  login(email: string, password: string): Promise<{ token: string; user: UserProfile }> {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  register(
    fullName: string,
    email: string,
    password: string
  ): Promise<{ token: string; user: UserProfile }> {
    return request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ fullName, email, password }),
    });
  },

  logout(): Promise<{ success: boolean }> {
    return request('/api/auth/logout', { method: 'POST' });
  },

  getProfile(): Promise<{ token: string; user: UserProfile }> {
    return request('/api/auth/profile');
  },

  updateProfile(payload: {
    fullName: string;
    avatarUrl?: string | null;
  }): Promise<{ success: boolean; token: string; user: UserProfile }> {
    return request('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  changePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; token?: string }> {
    return request('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },

  deleteAccount(): Promise<{ success: boolean }> {
    return request('/api/auth/account', { method: 'DELETE' });
  },

  // Posts
  listPosts(params: {
    category?: string;
    search?: string;
    cursor?: string | null;
    limit?: number;
    includePrivate?: boolean;
    productType?: ProductType | 'all';
    sort?: StoreSort;
  }): Promise<{ posts: Post[]; hasMore: boolean; nextCursor: string | null }> {
    const qs = new URLSearchParams();
    if (params.category && params.category !== 'All') qs.set('category', params.category);
    if (params.search?.trim()) qs.set('search', params.search.trim());
    if (params.cursor) qs.set('cursor', params.cursor);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.includePrivate) qs.set('includePrivate', 'true');
    if (params.productType && params.productType !== 'all') qs.set('type', params.productType);
    if (params.sort && params.sort !== 'newest') qs.set('sort', params.sort);
    const queryStr = qs.toString();
    return request(`/api/posts${queryStr ? `?${queryStr}` : ''}`);
  },

  getPost(id: string): Promise<Post> {
    return request(`/api/post/${encodeURIComponent(id)}`);
  },

  createPost(input: PostInput): Promise<{ success: boolean; post: Post }> {
    return request('/api/posts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updatePost(id: string, input: Partial<PostInput>): Promise<{ success: boolean; post: Post }> {
    return request(`/api/post/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },

  deletePost(id: string): Promise<{ success: boolean }> {
    return request(`/api/post/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  toggleLike(id: string): Promise<{ success: boolean; isLiked: boolean; likes: number }> {
    return request(`/api/post/${encodeURIComponent(id)}/like`, { method: 'POST' });
  },

  // Search history
  getSearchHistory(): Promise<Array<{ query: string }>> {
    return request('/api/search/history');
  },

  deleteSearchHistory(query?: string): Promise<{ success: boolean }> {
    const qs = query ? `?query=${encodeURIComponent(query)}` : '';
    return request(`/api/search/history${qs}`, { method: 'DELETE' });
  },

  // PayPal
  createPayPalOrder(payload: {
    postId: string;
    payerName?: string;
    payerEmail?: string;
    note?: string;
  }): Promise<{
    success: boolean;
    orderId: string;
    approvalUrl: string | null;
    mode: 'live' | 'sandbox' | 'preview';
    amount: number;
    currency: string;
  }> {
    return request('/api/payments/paypal/create-order', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  capturePayPalOrder(payload: {
    orderId: string;
    postId: string;
    payerName?: string;
    payerEmail?: string;
    note?: string;
  }): Promise<{
    success: boolean;
    verified: boolean;
    orderId: string;
    captureId: string;
    status: string;
  }> {
    return request('/api/payments/paypal/capture-order', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // AI
  aiChat(payload: {
    message: string;
    mode: AIMode;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  }): Promise<{ answer: string; followUps: string[]; recommendations: AIRecommendation[] }> {
    return request('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  aiGenerateDraft(payload: {
    prompt: string;
    tone: string;
  }): Promise<{ title: string; content: string; category: string; tags: string[] }> {
    return request('/api/ai/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Admin
  adminListUsers(search?: string): Promise<{ users: ManagedUser[] }> {
    const qs = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    return request(`/api/admin/users${qs}`);
  },

  adminUpdateUserRole(
    targetUserId: string,
    role: UserRole
  ): Promise<{ success: boolean; user: ManagedUser }> {
    return request('/api/admin/users', {
      method: 'PATCH',
      body: JSON.stringify({ targetUserId, role }),
    });
  },

  adminGetAnalytics(): Promise<AdminAnalytics> {
    return request('/api/admin/analytics');
  },
};
