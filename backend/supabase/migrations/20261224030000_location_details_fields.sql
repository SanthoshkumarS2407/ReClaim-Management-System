-- Smart Lost & Found Management System
-- Safe Additive Migration: Country, State & Nearby Landmark Location Fields
-- Preserves all existing tables, rows, buckets, RLS policies, and earlier migrations.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferred_country TEXT DEFAULT 'India',
  ADD COLUMN IF NOT EXISTS preferred_state TEXT,
  ADD COLUMN IF NOT EXISTS preferred_landmark TEXT;

ALTER TABLE public.lost_items
  ADD COLUMN IF NOT EXISTS country TEXT DEFAULT 'India',
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS landmark TEXT;

ALTER TABLE public.found_items
  ADD COLUMN IF NOT EXISTS country TEXT DEFAULT 'India',
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS landmark TEXT;

CREATE INDEX IF NOT EXISTS idx_lost_items_state_city
  ON public.lost_items (lower(state), lower(city));

CREATE INDEX IF NOT EXISTS idx_found_items_state_city
  ON public.found_items (lower(state), lower(city));

COMMIT;
