-- ==========================================
-- Supabase PostgreSQL Schema
-- Project: Companion (AI Reading & Knowledge Platform)
-- Uses public.profiles (never collides with Supabase auth.users)
-- Copy & paste this entire file into Supabase → SQL Editor → Run
-- Safe & idempotent (can be re-run without errors)
-- ==========================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ==========================================
-- ENUMS
-- ==========================================
DO $$ BEGIN CREATE TYPE public.auth_provider_enum AS ENUM ('email', 'google'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE public.user_role_enum AS ENUM ('admin', 'manager', 'reader'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE public.user_role_enum ADD VALUE IF NOT EXISTS 'manager';
DO $$ BEGIN CREATE TYPE public.post_status_enum AS ENUM ('public', 'private'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE public.payment_status_enum AS ENUM ('completed', 'pending', 'failed', 'refunded'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE public.payment_provider_enum AS ENUM ('paypal', 'manual'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ==========================================
-- 1. PROFILES TABLE (Supabase standard — separate from auth.users)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255),
    auth_provider public.auth_provider_enum NOT NULL DEFAULT 'email',
    provider_id VARCHAR(255),
    role public.user_role_enum NOT NULL DEFAULT 'reader',
    full_name VARCHAR(255) NOT NULL,
    avatar_url TEXT,
    token_version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

-- ==========================================
-- 2. POSTS TABLE
-- ==========================================
CREATE TABLE IF NOT EXISTS public.posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    cover_image TEXT,
    youtube_url TEXT,
    prompt_used TEXT,
    tone VARCHAR(50),
    status public.post_status_enum NOT NULL DEFAULT 'public',
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    price DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    likes_count INTEGER NOT NULL DEFAULT 0,
    category VARCHAR(50),
    thumbnail_style VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Ensure columns added in later versions exist on existing databases
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS youtube_url TEXT;

-- Product model: every post is a typed catalogue product (article/lesson/game).
-- Existing rows become 'article'. Purchases, likes and payments keep using post_id.
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS product_type TEXT NOT NULL DEFAULT 'article';
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS preview TEXT;
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$ BEGIN
    ALTER TABLE public.posts
        ADD CONSTRAINT posts_product_type_check
        CHECK (product_type IN ('article', 'lesson', 'game'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_posts_product_type ON public.posts(product_type);
CREATE INDEX IF NOT EXISTS idx_posts_product_type_created_at
    ON public.posts(product_type, created_at DESC);

-- ==========================================
-- 2b. SEARCH HISTORY TABLE
-- ==========================================
CREATE TABLE IF NOT EXISTS public.search_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    query TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ==========================================
-- 3. PURCHASES TABLE (PayPal Ready)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.purchases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    amount_paid DECIMAL(10, 2) NOT NULL,
    currency VARCHAR(10) NOT NULL DEFAULT 'USD',
    payment_provider public.payment_provider_enum NOT NULL DEFAULT 'paypal',
    payment_status public.payment_status_enum NOT NULL DEFAULT 'pending',
    paypal_order_id VARCHAR(255),
    paypal_capture_id VARCHAR(255),
    payer_email VARCHAR(255),
    payer_name VARCHAR(255),
    coupon_code VARCHAR(64),
    note TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_user_post_purchase UNIQUE (user_id, post_id)
);

ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS coupon_code VARCHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_paypal_order_id_unique
    ON public.purchases(paypal_order_id)
    WHERE paypal_order_id IS NOT NULL;

-- ==========================================
-- 3b. PAYMENT TRANSACTIONS TABLE (PayPal Audit Log)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    purchase_id UUID REFERENCES public.purchases(id) ON DELETE SET NULL,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    provider public.payment_provider_enum NOT NULL DEFAULT 'paypal',
    paypal_order_id VARCHAR(255),
    paypal_capture_id VARCHAR(255),
    payer_email VARCHAR(255),
    payer_name VARCHAR(255),
    amount DECIMAL(10, 2) NOT NULL,
    currency VARCHAR(10) NOT NULL DEFAULT 'USD',
    status public.payment_status_enum NOT NULL DEFAULT 'pending',
    raw_payload JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ==========================================
-- 4. LIKES TABLE
-- ==========================================
CREATE TABLE IF NOT EXISTS public.likes (
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, post_id)
);

-- ==========================================
-- 5. PRODUCT ASSETS TABLE (Protected Bundles & Downloads)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.product_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    asset_kind TEXT NOT NULL DEFAULT 'interactive_html',
    label VARCHAR(160) NOT NULL,
    storage_bucket TEXT NOT NULL DEFAULT 'product-assets',
    storage_path TEXT,
    inline_html TEXT,
    mime_type VARCHAR(120) NOT NULL DEFAULT 'text/html',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    sha256 VARCHAR(64),
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

DO $$ BEGIN
    ALTER TABLE public.product_assets
        ADD CONSTRAINT product_assets_kind_check
        CHECK (asset_kind IN ('interactive_html', 'download_zip', 'audio', 'image', 'external_bundle'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ==========================================
-- 6. COUPONS TABLE (Promo & Discount Codes)
-- ==========================================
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

-- ==========================================
-- INDEXES FOR SCALABLE PERFORMANCE
-- ==========================================
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_posts_created_at ON public.posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_is_featured ON public.posts(is_featured);
CREATE INDEX IF NOT EXISTS idx_posts_status ON public.posts(status);
CREATE INDEX IF NOT EXISTS idx_posts_category ON public.posts(category);
CREATE INDEX IF NOT EXISTS idx_posts_author_id ON public.posts(author_id);

CREATE INDEX IF NOT EXISTS posts_title_trgm_idx ON public.posts USING GIN (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS posts_content_trgm_idx ON public.posts USING GIN (content gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_purchases_user_id ON public.purchases(user_id);
CREATE INDEX IF NOT EXISTS idx_purchases_payment_status ON public.purchases(payment_status);
CREATE INDEX IF NOT EXISTS idx_payment_tx_user_id ON public.payment_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_tx_paypal_order_id ON public.payment_transactions(paypal_order_id);
CREATE INDEX IF NOT EXISTS idx_likes_post_id ON public.likes(post_id);
CREATE INDEX IF NOT EXISTS idx_product_assets_post_id ON public.product_assets(post_id);
CREATE INDEX IF NOT EXISTS idx_product_assets_post_primary ON public.product_assets(post_id, is_primary DESC, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_product_assets_kind ON public.product_assets(asset_kind);
CREATE INDEX IF NOT EXISTS idx_coupons_code ON public.coupons(UPPER(code));
CREATE INDEX IF NOT EXISTS idx_coupons_active ON public.coupons(is_active);

-- ==========================================
-- TRIGGERS: auto-update updated_at columns
-- ==========================================
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE 'plpgsql';

DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
CREATE TRIGGER update_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_posts_updated_at ON public.posts;
CREATE TRIGGER update_posts_updated_at
    BEFORE UPDATE ON public.posts
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_purchases_updated_at ON public.purchases;
CREATE TRIGGER update_purchases_updated_at
    BEFORE UPDATE ON public.purchases
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_product_assets_updated_at ON public.product_assets;
CREATE TRIGGER update_product_assets_updated_at
    BEFORE UPDATE ON public.product_assets
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

-- ==========================================
-- ROW-LEVEL SECURITY (PRODUCTION-SECURE)
-- RLS is ENABLED with NO public anon policies:
-- - Direct public Data API access is blocked (removes all "Unrestricted" warnings)
-- - Companion's server API routes use SUPABASE_SERVICE_ROLE_KEY (in .env) cleanly
-- ==========================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_policy" ON public.profiles;
DROP POLICY IF EXISTS "posts_policy" ON public.posts;
DROP POLICY IF EXISTS "search_history_policy" ON public.search_history;
DROP POLICY IF EXISTS "purchases_policy" ON public.purchases;
DROP POLICY IF EXISTS "payment_transactions_policy" ON public.payment_transactions;
DROP POLICY IF EXISTS "likes_policy" ON public.likes;
DROP POLICY IF EXISTS "Allow app access to profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow app access to posts" ON public.posts;
DROP POLICY IF EXISTS "Allow app access to likes" ON public.likes;
DROP POLICY IF EXISTS "Allow app access to purchases" ON public.purchases;
DROP POLICY IF EXISTS "Allow app access to payment_transactions" ON public.payment_transactions;
DROP POLICY IF EXISTS "Allow app access to search_history" ON public.search_history;
DROP POLICY IF EXISTS "product_assets_policy" ON public.product_assets;
DROP POLICY IF EXISTS "Allow app access to product_assets" ON public.product_assets;
DROP POLICY IF EXISTS "coupons_policy" ON public.coupons;
DROP POLICY IF EXISTS "Allow app access to coupons" ON public.coupons;

-- Create private Supabase Storage bucket for paid product files (safe if storage schema absent).
DO $$ BEGIN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('product-assets', 'product-assets', FALSE)
    ON CONFLICT (id) DO UPDATE SET public = FALSE;
EXCEPTION WHEN undefined_table OR invalid_schema_name THEN NULL;
END $$;

-- Intentionally NO public anon/authenticated policies:
-- All reads & writes go through Companion's server API routes using SUPABASE_SERVICE_ROLE_KEY.
