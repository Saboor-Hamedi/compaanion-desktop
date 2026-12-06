-- ============================================================
-- Companion product model (articles / lessons / games)
-- Idempotent: safe to run on an existing database.
--
-- Every catalogue item lives in public.posts (purchases, likes, payments and
-- analytics already reference post_id). These columns turn a post into a
-- typed product without breaking existing rows: everything defaults to
-- 'article'.
-- ============================================================

ALTER TABLE public.posts
    ADD COLUMN IF NOT EXISTS product_type TEXT NOT NULL DEFAULT 'article';

ALTER TABLE public.posts
    ADD COLUMN IF NOT EXISTS preview TEXT;

ALTER TABLE public.posts
    ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$ BEGIN
    ALTER TABLE public.posts
        ADD CONSTRAINT posts_product_type_check
        CHECK (product_type IN ('article', 'lesson', 'game'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_posts_product_type
    ON public.posts(product_type);

CREATE INDEX IF NOT EXISTS idx_posts_product_type_created_at
    ON public.posts(product_type, created_at DESC);
