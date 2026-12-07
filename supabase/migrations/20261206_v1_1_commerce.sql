-- ============================================================
-- Companion v1.1 — Promo Coupons & Persistent Token Revocation
-- Idempotent: safe to run on an existing database.
-- ============================================================

-- 1. Persistent token revocation version on profiles
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

-- 2. Promo / discount coupons table (admin-managed)
CREATE TABLE IF NOT EXISTS public.coupons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(64) UNIQUE NOT NULL,
    discount_percent INTEGER NOT NULL CHECK (discount_percent >= 1 AND discount_percent <= 100),
    max_uses INTEGER,
    uses_count INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_coupons_code ON public.coupons(UPPER(code));
CREATE INDEX IF NOT EXISTS idx_coupons_active ON public.coupons(is_active);

-- 3. Record applied coupon on purchases
ALTER TABLE public.purchases
    ADD COLUMN IF NOT EXISTS coupon_code VARCHAR(64);

-- Production-secure RLS: NO public anon/authenticated policies.
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "coupons_policy" ON public.coupons;
DROP POLICY IF EXISTS "Allow app access to coupons" ON public.coupons;
