-- Smart Lost & Found Management System
-- Safe Additive Migration: Search, Sort & Pagination Performance Indexes
-- Idempotent and non-destructive.

BEGIN;

CREATE INDEX IF NOT EXISTS idx_found_items_status_found_at
  ON public.found_items (status, found_at DESC);

CREATE INDEX IF NOT EXISTS idx_found_items_category_status
  ON public.found_items (category, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lost_items_status_lost_at
  ON public.lost_items (status, lost_at DESC);

CREATE INDEX IF NOT EXISTS idx_lost_items_category_status
  ON public.lost_items (category, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_notif_sidecar
  ON public.audit_logs (action, actor_id, created_at DESC)
  WHERE action IN ('USER_NOTIFICATION_EVENT', 'USER_NOTIFICATION_READ', 'USER_NOTIFICATION_READ_ALL');

COMMIT;
