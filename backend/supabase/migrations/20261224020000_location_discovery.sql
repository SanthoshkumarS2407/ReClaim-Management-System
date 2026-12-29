-- Smart Lost & Found Management System
-- Safe Additive Migration: Geolocation Columns, Haversine Distance & Discovery Indexes
-- Preserves all existing tables, rows, buckets, and legacy location strings untouched.

BEGIN;

-- ============================================================================
-- 1. ADDITIVE LOCATION COLUMNS ON PROFILES, LOST_ITEMS & FOUND_ITEMS
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferred_latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS preferred_longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS preferred_address TEXT,
  ADD COLUMN IF NOT EXISTS preferred_city TEXT,
  ADD COLUMN IF NOT EXISTS preferred_area TEXT,
  ADD COLUMN IF NOT EXISTS preferred_pincode TEXT,
  ADD COLUMN IF NOT EXISTS preferred_radius_km DOUBLE PRECISION DEFAULT 10,
  ADD COLUMN IF NOT EXISTS preferred_location_updated_at TIMESTAMPTZ;

ALTER TABLE public.lost_items
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS location_address TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS area TEXT,
  ADD COLUMN IF NOT EXISTS pincode TEXT,
  ADD COLUMN IF NOT EXISTS location_source TEXT;

ALTER TABLE public.found_items
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS location_address TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS area TEXT,
  ADD COLUMN IF NOT EXISTS pincode TEXT,
  ADD COLUMN IF NOT EXISTS location_source TEXT;

-- ============================================================================
-- 2. COORDINATE VALIDATION CHECK CONSTRAINTS (IDEMPOTENT)
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_preferred_coords_valid'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_preferred_coords_valid CHECK (
        (preferred_latitude IS NULL AND preferred_longitude IS NULL)
        OR (
          preferred_latitude IS NOT NULL
          AND preferred_longitude IS NOT NULL
          AND preferred_latitude >= -90 AND preferred_latitude <= 90
          AND preferred_longitude >= -180 AND preferred_longitude <= 180
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_preferred_radius_valid'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_preferred_radius_valid CHECK (
        preferred_radius_km IS NULL
        OR (preferred_radius_km >= 0.1 AND preferred_radius_km <= 500)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_lost_items_coords_valid'
  ) THEN
    ALTER TABLE public.lost_items
      ADD CONSTRAINT chk_lost_items_coords_valid CHECK (
        (latitude IS NULL AND longitude IS NULL)
        OR (
          latitude IS NOT NULL
          AND longitude IS NOT NULL
          AND latitude >= -90 AND latitude <= 90
          AND longitude >= -180 AND longitude <= 180
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_found_items_coords_valid'
  ) THEN
    ALTER TABLE public.found_items
      ADD CONSTRAINT chk_found_items_coords_valid CHECK (
        (latitude IS NULL AND longitude IS NULL)
        OR (
          latitude IS NOT NULL
          AND longitude IS NOT NULL
          AND latitude >= -90 AND latitude <= 90
          AND longitude >= -180 AND longitude <= 180
        )
      );
  END IF;
END
$$;

-- ============================================================================
-- 3. ACCURATE HAVERSINE DISTANCE SQL FUNCTION (EARTH RADIUS = 6371 KM)
-- Works reliably on every PostgreSQL instance without requiring superuser PostGIS privileges.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.haversine_km(
  lat1 DOUBLE PRECISION,
  lon1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION,
  lon2 DOUBLE PRECISION
)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = public, pg_temp
AS $$
  SELECT 6371.0 * 2.0 * ASIN(
    SQRT(
      LEAST(
        1.0,
        POWER(SIN(RADIANS(lat2 - lat1) / 2.0), 2)
        + COS(RADIANS(lat1)) * COS(RADIANS(lat2)) * POWER(SIN(RADIANS(lon2 - lon1) / 2.0), 2)
      )
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.haversine_km(
  DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION
) TO authenticated, service_role;

-- ============================================================================
-- 4. PARTIAL GEOGRAPHIC & CITY/AREA/PINCODE INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_lost_items_coords
  ON public.lost_items (latitude, longitude)
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_found_items_coords
  ON public.found_items (latitude, longitude)
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_lost_items_city_area_pin
  ON public.lost_items (lower(city), lower(area), pincode);

CREATE INDEX IF NOT EXISTS idx_found_items_city_area_pin
  ON public.found_items (lower(city), lower(area), pincode);

COMMIT;
