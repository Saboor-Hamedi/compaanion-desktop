export type UserRole = 'admin' | 'manager' | 'reader';

export type PostStatus = 'public' | 'private';

export type PostTone = 'Professional' | 'Casual' | 'Academic' | 'Summary';

export type ReadingTheme = 'paper' | 'warm' | 'night';

export type ReadingFontSize = 'small' | 'medium' | 'large';

export type AIMode = 'ask' | 'summarize' | 'explain' | 'quiz';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  avatarUrl?: string;
  createdAt?: string;
}

export interface Post {
  id: string;
  authorId: string;
  title: string;
  content: string;
  prompt?: string;
  tone?: string;
  author: string;
  authorAvatar?: string;
  createdAt: string;
  updatedAt?: string;
  likes: number;
  coverImage?: string;
  youtubeUrl?: string;
  category?: string;
  thumbnailStyle?: string;
  tags: string[];
  isFeatured?: boolean;
  status: PostStatus;
  price: number;
  hasPurchased?: boolean;
  isLiked?: boolean;
}

export interface PostInput {
  title: string;
  content: string;
  prompt?: string;
  tone?: string;
  coverImage?: string;
  youtubeUrl?: string;
  category?: string;
  thumbnailStyle?: string;
  status?: PostStatus;
  price?: number;
  isFeatured?: boolean;
}

export interface ManagedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  avatarUrl?: string;
  createdAt: string;
}

export interface AdminAnalyticsSummary {
  totalUsers: number;
  adminCount: number;
  managerCount: number;
  readerCount: number;
  totalPosts: number;
  paidPostsCount: number;
  freePostsCount: number;
  totalLikes: number;
  totalPurchases: number;
  totalRevenue: number;
}

export interface RankedPurchasedPost {
  id: string;
  title: string;
  category: string;
  price: number;
  author: string;
  coverImage: string | null;
  thumbnailStyle: string | null;
  purchasesCount: number;
  revenue: number;
}

export interface RankedLikedPost {
  id: string;
  title: string;
  category: string;
  likes: number;
  price: number;
  author: string;
  coverImage: string | null;
  thumbnailStyle: string | null;
}

export interface AdminAnalytics {
  summary: AdminAnalyticsSummary;
  mostPurchasedPosts: RankedPurchasedPost[];
  topLikedPosts: RankedLikedPost[];
  recentUsers: ManagedUser[];
}

export interface AIRecommendation {
  id: string;
  title: string;
  snippet: string;
  category: string;
  price: number;
  likes: number;
  coverImage: string | null;
  thumbnailStyle: string | null;
  author: string;
}

export interface UserPreferences {
  readingFontSize: ReadingFontSize;
  readingTheme: ReadingTheme;
  notificationsEnabled: boolean;
  hapticsEnabled: boolean;
  autoplayMedia: boolean;
  dataSaver: boolean;
}

export interface SystemStatus {
  databaseMode: 'supabase' | 'local-preview';
  paypalMode: 'live' | 'sandbox' | 'preview';
  paypalMeHandle: string;
  aiConfigured: boolean;
  aiProvider: string;
}
