-- ============================================================
-- Companion protected product assets (Private Storage + HTML5 bundles)
-- Idempotent: safe to run on an existing database.
--
-- Stores interactive HTML5 bundles (Iqra animations, interactive English,
-- mini-games, website templates) and private Supabase Storage references
-- (ZIPs, audio, illustrations). Access is strictly gated by the Express
-- server via entitlements.canViewFullContent() and short-lived signed URLs.
-- ============================================================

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

CREATE INDEX IF NOT EXISTS idx_product_assets_post_id
    ON public.product_assets(post_id);

CREATE INDEX IF NOT EXISTS idx_product_assets_post_primary
    ON public.product_assets(post_id, is_primary DESC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_product_assets_kind
    ON public.product_assets(asset_kind);

DROP TRIGGER IF EXISTS update_product_assets_updated_at ON public.product_assets;
CREATE TRIGGER update_product_assets_updated_at
    BEFORE UPDATE ON public.product_assets
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

-- Production-secure RLS: NO public anon/authenticated policies.
-- All reads, uploads, and signed URL generation go through Companion's server API.
ALTER TABLE public.product_assets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "product_assets_policy" ON public.product_assets;
DROP POLICY IF EXISTS "Allow app access to product_assets" ON public.product_assets;

-- Create private Supabase Storage bucket for paid product files (safe if storage schema absent).
DO $$ BEGIN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('product-assets', 'product-assets', FALSE)
    ON CONFLICT (id) DO UPDATE SET public = FALSE;
EXCEPTION WHEN undefined_table OR invalid_schema_name THEN NULL;
END $$;
