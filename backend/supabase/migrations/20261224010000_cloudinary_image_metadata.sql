-- Smart Lost & Found Management System
-- Safe Additive Migration: Cloudinary Image Metadata & Discovery Indexes
-- Preserves all existing tables, rows, buckets, and Supabase Storage objects untouched.

BEGIN;

ALTER TABLE public.lost_items
  ADD COLUMN IF NOT EXISTS image_metadata JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.found_items
  ADD COLUMN IF NOT EXISTS image_metadata JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.claims
  ADD COLUMN IF NOT EXISTS supporting_document_metadata JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_found_items_status_found_at_desc
  ON public.found_items (status, found_at DESC);

CREATE INDEX IF NOT EXISTS idx_claims_status_created_desc
  ON public.claims (status, created_at DESC);

COMMIT;
