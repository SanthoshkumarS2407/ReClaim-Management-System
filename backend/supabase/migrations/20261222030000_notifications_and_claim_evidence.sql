-- Smart Lost & Found Management System
-- Safe Idempotent Migration: Persisted Notifications, Claim Evidence Storage, and Search Indexes
-- Preserves all existing tables, rows, triggers, buckets, and policies untouched.

BEGIN;

-- ============================================================================
-- 1. PERSISTED NOTIFICATIONS TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  entity_type TEXT,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_notifications_type_valid CHECK (
    type IN (
      'MATCH_FOUND',
      'CLAIM_SUBMITTED',
      'CLAIM_EVIDENCE_REQUESTED',
      'CLAIM_APPROVED',
      'CLAIM_REJECTED',
      'HANDOVER_READY',
      'HANDOVER_COMPLETED',
      'STATUS_UPDATED'
    )
  ),
  CONSTRAINT chk_notifications_title_nonempty CHECK (char_length(trim(title)) > 0),
  CONSTRAINT chk_notifications_message_nonempty CHECK (char_length(trim(message)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created_desc
  ON public.notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread_desc
  ON public.notifications (user_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_found_items_created_at_desc
  ON public.found_items (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lost_items_created_at_desc
  ON public.lost_items (created_at DESC);

CREATE OR REPLACE FUNCTION public.guard_notifications_immutable_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.type IS DISTINCT FROM OLD.type
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.message IS DISTINCT FROM OLD.message
       OR NEW.entity_type IS DISTINCT FROM OLD.entity_type
       OR NEW.entity_id IS DISTINCT FROM OLD.entity_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Only notification read state may be updated by recipient.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notifications_guard_immutable_fields ON public.notifications;
CREATE TRIGGER trg_notifications_guard_immutable_fields
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_notifications_immutable_fields();

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notifications_user_select_own ON public.notifications;
CREATE POLICY notifications_user_select_own
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS notifications_user_update_own ON public.notifications;
CREATE POLICY notifications_user_update_own
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS notifications_staff_insert ON public.notifications;
CREATE POLICY notifications_staff_insert
  ON public.notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_staff_or_admin() OR user_id = auth.uid());

DROP POLICY IF EXISTS notifications_admin_all ON public.notifications;
CREATE POLICY notifications_admin_all
  ON public.notifications
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

GRANT SELECT, INSERT, UPDATE ON TABLE public.notifications TO authenticated;
GRANT ALL ON TABLE public.notifications TO service_role;
REVOKE ALL ON TABLE public.notifications FROM anon;

-- ============================================================================
-- 2. PRIVATE CLAIM EVIDENCE STORAGE BUCKET & RLS POLICIES
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'claim-evidence',
  'claim-evidence',
  FALSE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS claim_evidence_owner_or_staff_select ON storage.objects;
CREATE POLICY claim_evidence_owner_or_staff_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'claim-evidence'
    AND (
      public.is_staff_or_admin()
      OR (
        (storage.foldername(name))[1] = 'claims'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

DROP POLICY IF EXISTS claim_evidence_owner_insert ON storage.objects;
CREATE POLICY claim_evidence_owner_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'claim-evidence'
    AND (storage.foldername(name))[1] = 'claims'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

DROP POLICY IF EXISTS claim_evidence_owner_or_admin_update ON storage.objects;
CREATE POLICY claim_evidence_owner_or_admin_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'claim-evidence'
    AND (
      public.is_admin()
      OR (
        (storage.foldername(name))[1] = 'claims'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  )
  WITH CHECK (
    bucket_id = 'claim-evidence'
    AND (
      public.is_admin()
      OR (
        (storage.foldername(name))[1] = 'claims'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

DROP POLICY IF EXISTS claim_evidence_owner_or_admin_delete ON storage.objects;
CREATE POLICY claim_evidence_owner_or_admin_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'claim-evidence'
    AND (
      public.is_admin()
      OR (
        (storage.foldername(name))[1] = 'claims'
        AND (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

COMMIT;
