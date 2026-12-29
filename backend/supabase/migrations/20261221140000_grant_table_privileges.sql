-- Smart Lost & Found Management System
-- Step 3 Prerequisite: Grant PostgreSQL table & schema privileges for Supabase roles
-- Preserves 20261219022500_initial_schema.sql untouched.
-- RLS policies still strictly enforce row-level access for the authenticated role.

BEGIN;

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

-- Backend service_role (bypasses RLS) needs full table/sequence privileges
GRANT ALL ON TABLE
  public.profiles,
  public.storage_locations,
  public.lost_items,
  public.found_items,
  public.matches,
  public.claims,
  public.handovers,
  public.audit_logs
TO service_role;

GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Authenticated role privileges (governed by row-level security policies)
GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.storage_locations,
  public.lost_items,
  public.found_items,
  public.matches,
  public.claims,
  public.handovers
TO authenticated;
GRANT SELECT, INSERT ON TABLE public.audit_logs TO authenticated;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Anonymous role should not directly query private system tables
REVOKE ALL ON TABLE
  public.profiles,
  public.storage_locations,
  public.lost_items,
  public.found_items,
  public.matches,
  public.claims,
  public.handovers,
  public.audit_logs
FROM anon;

COMMIT;
