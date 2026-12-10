export type UserRole = 'admin' | 'manager' | 'reader';

export type PostStatus = 'public' | 'private';

/**
 * Everything in the catalogue is a product. Articles are long-form reading,
 * lessons are structured learning packs, and games are interactive builds.
 * They share one purchase/entitlement pipeline (`purchases.post_id`).
 */
export type ProductType = 'article' | 'lesson' | 'game';

export type StoreSort = 'newest' | 'price-low' | 'price-high';

export type ProductAssetKind =
  | 'interactive_html'
  | 'download_zip'
  | 'audio'
  | 'image'
  | 'external_bundle';

export interface ProductAssetSummary {
  id: string;
  postId: string;
  assetKind: ProductAssetKind;
  label: string;
  mimeType: string;
  sizeBytes: number;
  sha256?: string;
  isPrimary: boolean;
  locked: boolean;
  createdAt: string;
}

export interface ProductAssetAccess {
  assetId: string;
  assetKind: ProductAssetKind;
  label: string;
  mimeType: string;
  sha256?: string;
  accessType: 'signed_url' | 'inline_html';
  url?: string;
  expiresIn?: number;
  html?: string;
  /** Short-lived single-use signed HTTP endpoint for rendering interactive HTML in sandboxed iframes. */
  renderUrl?: string;
}

export interface PromoCoupon {
  id: string;
  code: string;
  discountPercent: number;
  maxUses: number | null;
  usesCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface CouponValidationResult {
  valid: boolean;
  code: string;
  discountPercent: number;
  originalPrice: number;
  finalPrice: number;
  reason?: string;
}

export interface StudioProjectFiles {
  html: string;
  css: string;
  js: string;
}

export interface ProductMetadata {
  /** Lesson packs: id of the interactive curriculum lesson to launch. */
  lessonId?: string;
  /** Games / interactive lessons: optional external playable build (https only, buyers only). */
  gameUrl?: string;
  /** Optional public preview/demo URL (safe to show before purchase). */
  demoUrl?: string;
  /** Free-form badge, e.g. "Iqra Animation", "Short English", "Arcade Game". */
  genre?: string;
  /** True when the product has an embedded interactive HTML5 experience. */
  hasInteractive?: boolean;
  /** Up to 4 preview screenshots shown to both locked and unlocked viewers. */
  galleryImages?: string[];
  /** Separate source files from the Code Studio so re-editing preserves tabs cleanly. */
  studioFiles?: StudioProjectFiles;
  /** Free playable glimpse duration in seconds for paid interactive products (default 20, 0 disables). */
  freePreviewSeconds?: number;
  [key: string]: unknown;
}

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
  /** Catalogue product kind (defaults to `article` for legacy rows). */
  productType: ProductType;
  /** Author-written teaser shown to readers who have not unlocked the product. */
  preview?: string;
  /** Type-specific configuration (lesson id, game build, genre, ...). */
  metadata?: ProductMetadata;
  /**
   * True when the server withheld the full body because the viewer has not
   * purchased this paid product. The client must not treat `content` as full.
   */
  isPreview?: boolean;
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
  productType?: ProductType;
  preview?: string;
  metadata?: ProductMetadata;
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
  /** False until the product-model SQL migration is applied. */
  productModelReady: boolean;
  /** False until the product_assets SQL migration is applied. */
  assetsModelReady?: boolean;
}
