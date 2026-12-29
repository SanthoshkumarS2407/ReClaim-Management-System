-- Smart Lost & Found Management System
-- Step 2: Initial Database Schema, Constraints, Indexes, Triggers & RLS Policies
-- Target: Supabase PostgreSQL

BEGIN;

-- ============================================================================
-- 1. ENUM TYPES (Roles & Domain Statuses)
-- ============================================================================

CREATE TYPE public.user_role AS ENUM (
  'USER',
  'STAFF',
  'ADMIN'
);

CREATE TYPE public.lost_item_status AS ENUM (
  'OPEN',
  'MATCHED',
  'RECOVERED',
  'CLOSED',
  'CANCELLED'
);

CREATE TYPE public.found_item_status AS ENUM (
  'AVAILABLE',
  'MATCHED',
  'CLAIMED',
  'RETURNED',
  'DISPOSED',
  'ARCHIVED'
);

CREATE TYPE public.match_status AS ENUM (
  'PENDING',
  'CONFIRMED',
  'REJECTED',
  'EXPIRED'
);

CREATE TYPE public.claim_status AS ENUM (
  'PENDING',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'COMPLETED'
);

CREATE TYPE public.handover_status AS ENUM (
  'SCHEDULED',
  'COMPLETED',
  'CANCELLED'
);

-- ============================================================================
-- 2. SHARED TIMESTAMP TRIGGER FUNCTION
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 3. CORE TABLES
-- ============================================================================

-- 3.1 Profiles (1:1 extension of auth.users with RBAC role)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  department TEXT,
  avatar_url TEXT,
  role public.user_role NOT NULL DEFAULT 'USER',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_profiles_email_valid CHECK (
    char_length(trim(email)) > 0
    AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ),
  CONSTRAINT chk_profiles_full_name_nonempty CHECK (char_length(trim(full_name)) >= 2)
);

-- 3.2 Non-recursive SECURITY DEFINER role helpers for RLS
-- Querying public.profiles inside SECURITY DEFINER avoids RLS recursion (42P17).
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid()
    AND is_active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_staff_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    public.current_user_role() IN ('STAFF'::public.user_role, 'ADMIN'::public.user_role),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    public.current_user_role() = 'ADMIN'::public.user_role,
    FALSE
  );
$$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_staff_or_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_staff_or_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

-- Guard against privilege escalation on profiles.role / profiles.is_active
CREATE OR REPLACE FUNCTION public.prevent_non_admin_profile_privilege_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active IS DISTINCT FROM OLD.is_active) THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only ADMIN users may modify profile role or active status.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 3.3 Storage Locations (Custody rooms, lockers, shelves)
CREATE TABLE public.storage_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  building TEXT NOT NULL,
  floor_or_zone TEXT,
  description TEXT,
  capacity INTEGER,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  managed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_storage_locations_code_nonempty CHECK (char_length(trim(code)) > 0),
  CONSTRAINT chk_storage_locations_name_nonempty CHECK (char_length(trim(name)) > 0),
  CONSTRAINT chk_storage_locations_building_nonempty CHECK (char_length(trim(building)) > 0),
  CONSTRAINT chk_storage_locations_capacity_nonnegative CHECK (capacity IS NULL OR capacity >= 0)
);

-- 3.4 Lost Items
CREATE TABLE public.lost_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reference_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  brand TEXT,
  color TEXT,
  distinctive_features TEXT,
  lost_location TEXT NOT NULL,
  lost_at TIMESTAMPTZ NOT NULL,
  image_urls TEXT[] NOT NULL DEFAULT '{}',
  contact_note TEXT,
  reward_offered BOOLEAN NOT NULL DEFAULT FALSE,
  status public.lost_item_status NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_lost_items_reference_nonempty CHECK (char_length(trim(reference_code)) > 0),
  CONSTRAINT chk_lost_items_title_nonempty CHECK (char_length(trim(title)) >= 2),
  CONSTRAINT chk_lost_items_description_nonempty CHECK (char_length(trim(description)) > 0),
  CONSTRAINT chk_lost_items_category_nonempty CHECK (char_length(trim(category)) > 0),
  CONSTRAINT chk_lost_items_location_nonempty CHECK (char_length(trim(lost_location)) > 0)
);

-- 3.5 Found Items
CREATE TABLE public.found_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  logged_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  storage_location_id UUID REFERENCES public.storage_locations(id) ON DELETE SET NULL,
  reference_code TEXT NOT NULL UNIQUE,
  qr_token TEXT UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  brand TEXT,
  color TEXT,
  distinctive_features TEXT,
  found_location TEXT NOT NULL,
  found_at TIMESTAMPTZ NOT NULL,
  image_urls TEXT[] NOT NULL DEFAULT '{}',
  finder_name TEXT,
  finder_contact TEXT,
  status public.found_item_status NOT NULL DEFAULT 'AVAILABLE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_found_items_reference_nonempty CHECK (char_length(trim(reference_code)) > 0),
  CONSTRAINT chk_found_items_title_nonempty CHECK (char_length(trim(title)) >= 2),
  CONSTRAINT chk_found_items_description_nonempty CHECK (char_length(trim(description)) > 0),
  CONSTRAINT chk_found_items_category_nonempty CHECK (char_length(trim(category)) > 0),
  CONSTRAINT chk_found_items_location_nonempty CHECK (char_length(trim(found_location)) > 0)
);

-- 3.6 Matches (Links a lost_item and a found_item)
CREATE TABLE public.matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lost_item_id UUID NOT NULL REFERENCES public.lost_items(id) ON DELETE CASCADE,
  found_item_id UUID NOT NULL REFERENCES public.found_items(id) ON DELETE CASCADE,
  similarity_score NUMERIC(5, 4) NOT NULL DEFAULT 0.0000,
  match_source TEXT NOT NULL DEFAULT 'MANUAL',
  match_reasons JSONB NOT NULL DEFAULT '{}'::jsonb,
  status public.match_status NOT NULL DEFAULT 'PENDING',
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_matches_lost_found UNIQUE (lost_item_id, found_item_id),
  CONSTRAINT chk_matches_similarity_range CHECK (similarity_score >= 0 AND similarity_score <= 1),
  CONSTRAINT chk_matches_source_valid CHECK (match_source IN ('AI', 'MANUAL', 'RULE_BASED'))
);

-- 3.7 Claims (Private claimant verification & review lifecycle)
CREATE TABLE public.claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_code TEXT NOT NULL UNIQUE,
  found_item_id UUID NOT NULL REFERENCES public.found_items(id) ON DELETE RESTRICT,
  lost_item_id UUID REFERENCES public.lost_items(id) ON DELETE SET NULL,
  match_id UUID REFERENCES public.matches(id) ON DELETE SET NULL,
  claimant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  ownership_proof TEXT NOT NULL,
  supporting_document_urls TEXT[] NOT NULL DEFAULT '{}',
  claimant_contact_phone TEXT,
  claimant_contact_email TEXT,
  status public.claim_status NOT NULL DEFAULT 'PENDING',
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_claims_code_nonempty CHECK (char_length(trim(claim_code)) > 0),
  CONSTRAINT chk_claims_proof_nonempty CHECK (char_length(trim(ownership_proof)) > 0)
);

-- 3.8 Handovers (Physical item release / custody transfer)
CREATE TABLE public.handovers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES public.claims(id) ON DELETE RESTRICT,
  found_item_id UUID NOT NULL REFERENCES public.found_items(id) ON DELETE RESTRICT,
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  staff_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  verification_method TEXT NOT NULL DEFAULT 'QR_CODE',
  verification_code_hash TEXT,
  recipient_id_reference TEXT,
  notes TEXT,
  status public.handover_status NOT NULL DEFAULT 'COMPLETED',
  handed_over_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_handovers_method_valid CHECK (
    verification_method IN ('QR_CODE', 'ID_DOCUMENT', 'OTP', 'STAFF_VERIFIED')
  )
);

-- 3.9 Audit Logs (Immutable system event history)
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role public.user_role,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_audit_logs_action_nonempty CHECK (char_length(trim(action)) > 0),
  CONSTRAINT chk_audit_logs_entity_type_nonempty CHECK (char_length(trim(entity_type)) > 0)
);

-- ============================================================================
-- 4. INDEXES
-- ============================================================================

-- profiles
CREATE INDEX idx_profiles_role ON public.profiles (role);
CREATE INDEX idx_profiles_is_active ON public.profiles (is_active);

-- storage_locations
CREATE INDEX idx_storage_locations_active ON public.storage_locations (is_active);
CREATE INDEX idx_storage_locations_building ON public.storage_locations (building);
CREATE INDEX idx_storage_locations_managed_by ON public.storage_locations (managed_by);

-- lost_items
CREATE INDEX idx_lost_items_reporter_id ON public.lost_items (reporter_id);
CREATE INDEX idx_lost_items_status ON public.lost_items (status);
CREATE INDEX idx_lost_items_category_status ON public.lost_items (category, status);
CREATE INDEX idx_lost_items_lost_at_desc ON public.lost_items (lost_at DESC);

-- found_items
CREATE INDEX idx_found_items_logged_by ON public.found_items (logged_by);
CREATE INDEX idx_found_items_storage_location_id ON public.found_items (storage_location_id);
CREATE INDEX idx_found_items_status ON public.found_items (status);
CREATE INDEX idx_found_items_category_status ON public.found_items (category, status);
CREATE INDEX idx_found_items_found_at_desc ON public.found_items (found_at DESC);

-- matches
CREATE INDEX idx_matches_lost_item_id ON public.matches (lost_item_id);
CREATE INDEX idx_matches_found_item_id ON public.matches (found_item_id);
CREATE INDEX idx_matches_status_score ON public.matches (status, similarity_score DESC);
CREATE INDEX idx_matches_reviewed_by ON public.matches (reviewed_by);

-- claims
CREATE INDEX idx_claims_found_item_id ON public.claims (found_item_id);
CREATE INDEX idx_claims_lost_item_id ON public.claims (lost_item_id);
CREATE INDEX idx_claims_match_id ON public.claims (match_id);
CREATE INDEX idx_claims_claimant_id ON public.claims (claimant_id);
CREATE INDEX idx_claims_reviewed_by ON public.claims (reviewed_by);
CREATE INDEX idx_claims_status_created_at ON public.claims (status, created_at DESC);
CREATE UNIQUE INDEX uq_claims_active_per_claimant_item
  ON public.claims (found_item_id, claimant_id)
  WHERE status IN ('PENDING', 'UNDER_REVIEW', 'APPROVED');

-- handovers
CREATE INDEX idx_handovers_recipient_id ON public.handovers (recipient_id);
CREATE INDEX idx_handovers_staff_id ON public.handovers (staff_id);
CREATE INDEX idx_handovers_handed_over_at_desc ON public.handovers (handed_over_at DESC);
CREATE UNIQUE INDEX uq_handovers_active_claim
  ON public.handovers (claim_id)
  WHERE status <> 'CANCELLED';
CREATE UNIQUE INDEX uq_handovers_active_found_item
  ON public.handovers (found_item_id)
  WHERE status <> 'CANCELLED';

-- audit_logs
CREATE INDEX idx_audit_logs_actor_id ON public.audit_logs (actor_id);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id);
CREATE INDEX idx_audit_logs_created_at_desc ON public.audit_logs (created_at DESC);

-- ============================================================================
-- 5. TRIGGERS (updated_at & role guard)
-- ============================================================================

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_profiles_prevent_privilege_change
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_non_admin_profile_privilege_change();

CREATE TRIGGER trg_storage_locations_updated_at
  BEFORE UPDATE ON public.storage_locations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_lost_items_updated_at
  BEFORE UPDATE ON public.lost_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_found_items_updated_at
  BEFORE UPDATE ON public.found_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_matches_updated_at
  BEFORE UPDATE ON public.matches
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_claims_updated_at
  BEFORE UPDATE ON public.claims
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.guard_claims_immutable_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.claim_code IS DISTINCT FROM OLD.claim_code
       OR NEW.found_item_id IS DISTINCT FROM OLD.found_item_id
       OR NEW.claimant_id IS DISTINCT FROM OLD.claimant_id THEN
      RAISE EXCEPTION 'Claim code, found item, and claimant cannot be reassigned.'
        USING ERRCODE = '42501';
    END IF;

    IF public.current_user_role() = 'STAFF'::public.user_role THEN
      IF NEW.ownership_proof IS DISTINCT FROM OLD.ownership_proof
         OR NEW.supporting_document_urls IS DISTINCT FROM OLD.supporting_document_urls
         OR NEW.claimant_contact_phone IS DISTINCT FROM OLD.claimant_contact_phone
         OR NEW.claimant_contact_email IS DISTINCT FROM OLD.claimant_contact_email THEN
        RAISE EXCEPTION 'Staff reviewers cannot modify claimant proof or contact details.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_claims_guard_immutable_fields
  BEFORE UPDATE ON public.claims
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_claims_immutable_fields();

CREATE TRIGGER trg_handovers_updated_at
  BEFORE UPDATE ON public.handovers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lost_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.found_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 6.1 profiles policies
CREATE POLICY profiles_select_own
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid());

CREATE POLICY profiles_staff_select_claimants
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_role() = 'STAFF'::public.user_role
    AND EXISTS (
      SELECT 1
      FROM public.claims c
      WHERE c.claimant_id = profiles.id
    )
  );

CREATE POLICY profiles_insert_own
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    id = auth.uid()
    AND role = 'USER'::public.user_role
    AND is_active = TRUE
  );

CREATE POLICY profiles_update_own
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid() AND is_active = TRUE)
  WITH CHECK (id = auth.uid());

CREATE POLICY profiles_admin_all
  ON public.profiles
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.2 storage_locations policies
CREATE POLICY storage_locations_staff_select
  ON public.storage_locations
  FOR SELECT
  TO authenticated
  USING (public.is_staff_or_admin());

CREATE POLICY storage_locations_admin_all
  ON public.storage_locations
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.3 lost_items policies
CREATE POLICY lost_items_user_select_own
  ON public.lost_items
  FOR SELECT
  TO authenticated
  USING (reporter_id = auth.uid());

CREATE POLICY lost_items_staff_select_all
  ON public.lost_items
  FOR SELECT
  TO authenticated
  USING (public.is_staff_or_admin());

CREATE POLICY lost_items_user_insert_own
  ON public.lost_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    reporter_id = auth.uid()
    AND status = 'OPEN'::public.lost_item_status
  );

CREATE POLICY lost_items_user_update_own
  ON public.lost_items
  FOR UPDATE
  TO authenticated
  USING (
    reporter_id = auth.uid()
    AND status IN ('OPEN'::public.lost_item_status, 'MATCHED'::public.lost_item_status)
  )
  WITH CHECK (
    reporter_id = auth.uid()
    AND status IN ('OPEN'::public.lost_item_status, 'MATCHED'::public.lost_item_status, 'CANCELLED'::public.lost_item_status)
  );

CREATE POLICY lost_items_staff_update_status
  ON public.lost_items
  FOR UPDATE
  TO authenticated
  USING (public.is_staff_or_admin())
  WITH CHECK (public.is_staff_or_admin());

CREATE POLICY lost_items_user_delete_own_open
  ON public.lost_items
  FOR DELETE
  TO authenticated
  USING (
    reporter_id = auth.uid()
    AND status = 'OPEN'::public.lost_item_status
  );

CREATE POLICY lost_items_admin_all
  ON public.lost_items
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.4 found_items policies
CREATE POLICY found_items_staff_select
  ON public.found_items
  FOR SELECT
  TO authenticated
  USING (public.is_staff_or_admin());

CREATE POLICY found_items_staff_insert
  ON public.found_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_staff_or_admin()
    AND logged_by = auth.uid()
  );

CREATE POLICY found_items_staff_update
  ON public.found_items
  FOR UPDATE
  TO authenticated
  USING (public.is_staff_or_admin())
  WITH CHECK (public.is_staff_or_admin());

CREATE POLICY found_items_admin_all
  ON public.found_items
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.5 matches policies
CREATE POLICY matches_user_select_own_confirmed
  ON public.matches
  FOR SELECT
  TO authenticated
  USING (
    status = 'CONFIRMED'::public.match_status
    AND EXISTS (
      SELECT 1
      FROM public.lost_items li
      WHERE li.id = matches.lost_item_id
        AND li.reporter_id = auth.uid()
    )
  );

CREATE POLICY matches_staff_manage
  ON public.matches
  FOR SELECT
  TO authenticated
  USING (public.is_staff_or_admin());

CREATE POLICY matches_staff_insert
  ON public.matches
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_staff_or_admin());

CREATE POLICY matches_staff_update
  ON public.matches
  FOR UPDATE
  TO authenticated
  USING (public.is_staff_or_admin())
  WITH CHECK (public.is_staff_or_admin());

CREATE POLICY matches_admin_all
  ON public.matches
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.6 claims policies (Strict protection of private claimant information)
CREATE POLICY claims_user_select_own
  ON public.claims
  FOR SELECT
  TO authenticated
  USING (claimant_id = auth.uid());

CREATE POLICY claims_staff_select_all
  ON public.claims
  FOR SELECT
  TO authenticated
  USING (public.is_staff_or_admin());

CREATE POLICY claims_user_insert_own
  ON public.claims
  FOR INSERT
  TO authenticated
  WITH CHECK (
    claimant_id = auth.uid()
    AND status = 'PENDING'::public.claim_status
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

CREATE POLICY claims_user_update_own
  ON public.claims
  FOR UPDATE
  TO authenticated
  USING (
    claimant_id = auth.uid()
    AND status IN ('PENDING'::public.claim_status, 'UNDER_REVIEW'::public.claim_status)
  )
  WITH CHECK (
    claimant_id = auth.uid()
    AND status IN ('PENDING'::public.claim_status, 'CANCELLED'::public.claim_status)
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

CREATE POLICY claims_staff_review_update
  ON public.claims
  FOR UPDATE
  TO authenticated
  USING (
    public.current_user_role() = 'STAFF'::public.user_role
    AND status IN (
      'PENDING'::public.claim_status,
      'UNDER_REVIEW'::public.claim_status,
      'APPROVED'::public.claim_status
    )
  )
  WITH CHECK (
    public.current_user_role() = 'STAFF'::public.user_role
    AND status IN (
      'UNDER_REVIEW'::public.claim_status,
      'APPROVED'::public.claim_status,
      'REJECTED'::public.claim_status,
      'COMPLETED'::public.claim_status
    )
  );

CREATE POLICY claims_admin_all
  ON public.claims
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.7 handovers policies
CREATE POLICY handovers_recipient_select_own
  ON public.handovers
  FOR SELECT
  TO authenticated
  USING (recipient_id = auth.uid());

CREATE POLICY handovers_staff_select
  ON public.handovers
  FOR SELECT
  TO authenticated
  USING (public.is_staff_or_admin());

CREATE POLICY handovers_staff_insert
  ON public.handovers
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_staff_or_admin()
    AND staff_id = auth.uid()
  );

CREATE POLICY handovers_staff_update
  ON public.handovers
  FOR UPDATE
  TO authenticated
  USING (public.is_staff_or_admin())
  WITH CHECK (public.is_staff_or_admin());

CREATE POLICY handovers_admin_all
  ON public.handovers
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6.8 audit_logs policies (Immutable append-only for authenticated actors; read restricted to ADMIN)
CREATE POLICY audit_logs_admin_select
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY audit_logs_authenticated_insert
  ON public.audit_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (actor_id = auth.uid() OR public.is_admin());

COMMIT;
