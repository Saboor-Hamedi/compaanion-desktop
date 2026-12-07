import { isSupabaseConfigured } from '../config/env.ts';
import { localStore, type StoredCoupon } from '../db/localStore.ts';
import { getSupabaseClient } from '../db/supabase.ts';
import type { CouponValidationResult, PromoCoupon } from '../../src/types/index.ts';

let couponsTableCache: boolean | null = null;

export function normalizeCouponCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function calculateDiscountedPrice(originalPrice: number, discountPercent: number): number {
  const pct = Math.max(0, Math.min(100, Math.round(discountPercent)));
  if (pct >= 100) return 0;
  const discounted = Math.round(originalPrice * (100 - pct)) / 100;
  // PayPal minimum charge is $0.50 unless 100% free
  return discounted > 0 && discounted < 0.5 ? 0.5 : discounted;
}

async function supportsCouponsTable(): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;
  if (couponsTableCache !== null) return couponsTableCache;
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('coupons').select('id').limit(1);
    if (!error) {
      couponsTableCache = true;
      return true;
    }
    couponsTableCache = false;
    return false;
  } catch {
    return false;
  }
}

function mapCoupon(row: {
  id: string;
  code: string;
  discount_percent: number;
  max_uses: number | null;
  uses_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}): PromoCoupon {
  return {
    id: String(row.id),
    code: String(row.code),
    discountPercent: Number(row.discount_percent),
    maxUses: row.max_uses !== null && row.max_uses !== undefined ? Number(row.max_uses) : null,
    usesCount: Number(row.uses_count || 0),
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
  };
}

export async function listCoupons(): Promise<PromoCoupon[]> {
  if (isSupabaseConfigured()) {
    if (!(await supportsCouponsTable())) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('coupons')
      .select('id, code, discount_percent, max_uses, uses_count, expires_at, is_active, created_at')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(mapCoupon);
  }
  return [...localStore.coupons]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(mapCoupon);
}

export async function createCoupon(input: {
  code: string;
  discountPercent: number;
  maxUses?: number | null;
  expiresAt?: string | null;
  createdBy: string;
}): Promise<PromoCoupon> {
  const code = normalizeCouponCode(input.code);
  if (code.length < 3) {
    throw new Error('Coupon code must be at least 3 alphanumeric characters.');
  }
  const discountPercent = Math.round(Number(input.discountPercent));
  if (!Number.isFinite(discountPercent) || discountPercent < 1 || discountPercent > 100) {
    throw new Error('Discount percent must be between 1 and 100.');
  }
  const maxUses =
    input.maxUses !== undefined && input.maxUses !== null && Number(input.maxUses) > 0
      ? Math.floor(Number(input.maxUses))
      : null;
  const expiresAt = input.expiresAt ? new Date(input.expiresAt).toISOString() : null;

  if (isSupabaseConfigured()) {
    if (!(await supportsCouponsTable())) {
      throw new Error(
        'Coupons table is not ready. Run supabase/migrations/20261206_v1_1_commerce.sql in Supabase first.'
      );
    }
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('coupons')
      .insert({
        code,
        discount_percent: discountPercent,
        max_uses: maxUses,
        expires_at: expiresAt,
        is_active: true,
        created_by: input.createdBy,
      })
      .select('id, code, discount_percent, max_uses, uses_count, expires_at, is_active, created_at')
      .single();
    if (error) {
      if (error.code === '23505') throw new Error(`Coupon "${code}" already exists.`);
      throw error;
    }
    return mapCoupon(data);
  }

  if (localStore.coupons.some((c) => c.code.toUpperCase() === code)) {
    throw new Error(`Coupon "${code}" already exists.`);
  }
  const stored: StoredCoupon = {
    id: localStore.nextId(),
    code,
    discount_percent: discountPercent,
    max_uses: maxUses,
    uses_count: 0,
    expires_at: expiresAt,
    is_active: true,
    created_by: input.createdBy,
    created_at: new Date().toISOString(),
  };
  localStore.coupons.push(stored);
  return mapCoupon(stored);
}

export async function deleteCoupon(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    if (!(await supportsCouponsTable())) return false;
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('coupons').delete().eq('id', id);
    if (error) throw error;
    return true;
  }
  const idx = localStore.coupons.findIndex((c) => c.id === id);
  if (idx === -1) return false;
  localStore.coupons.splice(idx, 1);
  return true;
}

export async function validateCoupon(
  rawCode: string,
  originalPrice: number
): Promise<CouponValidationResult> {
  const code = normalizeCouponCode(rawCode);
  if (!code) {
    return {
      valid: false,
      code: '',
      discountPercent: 0,
      originalPrice,
      finalPrice: originalPrice,
      reason: 'Enter a promo code first.',
    };
  }

  let coupon: PromoCoupon | null = null;
  if (isSupabaseConfigured()) {
    if (!(await supportsCouponsTable())) {
      return {
        valid: false,
        code,
        discountPercent: 0,
        originalPrice,
        finalPrice: originalPrice,
        reason: 'Promo codes are not enabled yet.',
      };
    }
    const supabase = getSupabaseClient();
    const { data } = await supabase
      .from('coupons')
      .select('id, code, discount_percent, max_uses, uses_count, expires_at, is_active, created_at')
      .ilike('code', code)
      .maybeSingle();
    if (data) coupon = mapCoupon(data);
  } else {
    const found = localStore.coupons.find((c) => c.code.toUpperCase() === code);
    if (found) coupon = mapCoupon(found);
  }

  if (!coupon || !coupon.isActive) {
    return {
      valid: false,
      code,
      discountPercent: 0,
      originalPrice,
      finalPrice: originalPrice,
      reason: 'Promo code is invalid or inactive.',
    };
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
    return {
      valid: false,
      code: coupon.code,
      discountPercent: 0,
      originalPrice,
      finalPrice: originalPrice,
      reason: 'This promo code has expired.',
    };
  }
  if (coupon.maxUses !== null && coupon.usesCount >= coupon.maxUses) {
    return {
      valid: false,
      code: coupon.code,
      discountPercent: 0,
      originalPrice,
      finalPrice: originalPrice,
      reason: 'This promo code has reached its redemption limit.',
    };
  }

  const finalPrice = calculateDiscountedPrice(originalPrice, coupon.discountPercent);
  return {
    valid: true,
    code: coupon.code,
    discountPercent: coupon.discountPercent,
    originalPrice,
    finalPrice,
  };
}

export async function incrementCouponUse(rawCode: string): Promise<void> {
  const code = normalizeCouponCode(rawCode);
  if (!code) return;
  if (isSupabaseConfigured()) {
    if (!(await supportsCouponsTable())) return;
    const supabase = getSupabaseClient();
    const { data } = await supabase
      .from('coupons')
      .select('id, uses_count')
      .ilike('code', code)
      .maybeSingle();
    if (data) {
      await supabase
        .from('coupons')
        .update({ uses_count: Number(data.uses_count || 0) + 1 })
        .eq('id', data.id);
    }
    return;
  }
  const found = localStore.coupons.find((c) => c.code.toUpperCase() === code);
  if (found) found.uses_count += 1;
}
