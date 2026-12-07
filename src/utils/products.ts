import type { ProductType } from '../types/index.ts';

/** Store filter value: one product kind, or every kind. */
export type StoreFilter = ProductType | 'all';

export interface ProductTypeMeta {
  id: ProductType;
  label: string;
  plural: string;
  short: string;
  accent: string;
}

export const PRODUCT_TYPE_META: Record<ProductType, ProductTypeMeta> = {
  article: {
    id: 'article',
    label: 'Article',
    plural: 'Articles',
    short: 'Read',
    accent: 'var(--accent-brand)',
  },
  lesson: {
    id: 'lesson',
    label: 'Lesson pack',
    plural: 'Lessons',
    short: 'Learn',
    accent: '#7c5cff',
  },
  game: {
    id: 'game',
    label: 'Game',
    plural: 'Games',
    short: 'Play',
    accent: '#e0653a',
  },
};

export const PRODUCT_TYPE_ORDER: ProductType[] = ['article', 'lesson', 'game'];

export function productTypeMeta(value?: ProductType | null): ProductTypeMeta {
  return PRODUCT_TYPE_META[value || 'article'] || PRODUCT_TYPE_META.article;
}

/** True when this product's body is withheld by the server. */
export function isProductLocked(post: {
  price: number;
  hasPurchased?: boolean;
  isPreview?: boolean;
}): boolean {
  if (post.hasPurchased) return false;
  if (post.isPreview !== undefined) return post.isPreview;
  return post.price > 0;
}

export function formatProductPrice(post: { price: number; hasPurchased?: boolean }): string {
  if (post.price <= 0) return 'Free';
  if (post.hasPurchased) return 'Owned';
  return `$${post.price.toFixed(2)}`;
}
