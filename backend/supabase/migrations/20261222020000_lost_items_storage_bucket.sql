-- Smart Lost & Found Management System
-- Step 17: User Lost Item Reporting Reference Photos (Private Bucket & RLS)
-- Preserves all existing tables, triggers, buckets, and RLS policies untouched.

BEGIN;

-- Create private bucket for user lost-item reference photos (5 MB max per file, images only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'lost-item-photos',
  'lost-item-photos',
  FALSE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Restrict direct storage object access: reporter owns lost-items/<auth.uid()>/...,
-- STAFF/ADMIN may read for match verification, and ADMIN/owner may manage deletes.
CREATE POLICY lost_item_photos_owner_or_staff_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'lost-item-photos'
    AND (
      public.is_staff_or_admin()
      OR (
        (storage.foldername(name))[1] = 'lost-items'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

CREATE POLICY lost_item_photos_owner_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'lost-item-photos'
    AND (storage.foldername(name))[1] = 'lost-items'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

CREATE POLICY lost_item_photos_owner_or_admin_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'lost-item-photos'
    AND (
      public.is_admin()
      OR (
        (storage.foldername(name))[1] = 'lost-items'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  )
  WITH CHECK (
    bucket_id = 'lost-item-photos'
    AND (
      public.is_admin()
      OR (
        (storage.foldername(name))[1] = 'lost-items'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

CREATE POLICY lost_item_photos_owner_or_admin_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'lost-item-photos'
    AND (
      public.is_admin()
      OR (
        (storage.foldername(name))[1] = 'lost-items'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

COMMIT;
