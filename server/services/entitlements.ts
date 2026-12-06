import { stripMarkdownExcerpt } from '../../src/utils/format.ts';
import type { ProductType, UserRole } from '../../src/types/index.ts';

export const PRODUCT_TYPES: readonly ProductType[] = ['article', 'lesson', 'game'];

/** Anything unrecognised (or missing on legacy rows) is treated as an article. */
export function normalizeProductType(value: unknown): ProductType {
  const raw = String(value ?? '').toLowerCase().trim();
  return (PRODUCT_TYPES as readonly string[]).includes(raw) ? (raw as ProductType) : 'article';
}

export function isProductType(value: unknown): value is ProductType {
  return (PRODUCT_TYPES as readonly string[]).includes(String(value ?? '').toLowerCase().trim());
}

/**
 * A "manager" of the catalogue (admin or manager) can always read the full
 * body, because they need it to edit. Everyone else must own the product.
 */
export function canManageCatalogue(role?: UserRole | null): boolean {
  return role === 'admin' || role === 'manager';
}

export interface ProductAccessContext {
  price: number;
  hasPurchased: boolean;
  isAuthor: boolean;
  role?: UserRole | null;
}

/**
 * The single source of truth for "may this viewer read the full body?".
 * Used by the repository for every list/detail response, so the UI's lock
 * badge and the API can never disagree.
 */
export function canViewFullContent(ctx: ProductAccessContext): boolean {
  if (!Number.isFinite(ctx.price) || ctx.price <= 0) return true;
  if (ctx.hasPurchased) return true;
  if (ctx.isAuthor) return true;
  return canManageCatalogue(ctx.role);
}

export const DEFAULT_PREVIEW_LENGTH = 320;

/**
 * Teaser served in place of the body for locked paid products. Prefers the
 * author-written preview, otherwise derives a plain-text excerpt.
 */
export function buildProductPreview(
  content: string,
  explicitPreview?: string | null,
  maxLength = DEFAULT_PREVIEW_LENGTH
): string {
  const authored = String(explicitPreview ?? '').trim();
  if (authored) return authored;
  return stripMarkdownExcerpt(content, maxLength);
}
