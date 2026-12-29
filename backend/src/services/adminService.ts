import { getSupabaseClient } from '../config/db';
import { AuditLogRow, ProfileRow, UserRole } from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';
import { mapPostgresError, mapSupabaseAuthError } from '../utils/supabaseErrors';
import {
  assertValidUuid,
  escapeCsvCell,
  isValidUserRole,
  parsePaginationParams,
  sanitizePostgrestFilterTerm,
  validateEmail,
  validateFullName,
  validateOptionalDepartment,
  validateOptionalPhone,
  validatePassword,
} from '../utils/validation';
import { recordAuditLog } from './auditService';
import { getDemoProfileScope, isDemoActor, isDemoEmail } from './demoService';

export const listManagedUsers = async (
  filters: {
    role?: unknown;
    search?: unknown;
  },
  actor?: ProfileRow,
): Promise<ProfileRow[]> => {
  const adminClient = getSupabaseClient();
  const demoActor = actor ? isDemoActor(actor) : false;
  const demoScope = await getDemoProfileScope();

  if (demoActor && demoScope.ids.length === 0) {
    return [];
  }

  let query = adminClient
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false });

  if (demoActor) {
    query = query.in('id', demoScope.ids);
  } else if (demoScope.ids.length > 0) {
    query = query.not('id', 'in', `(${demoScope.ids.join(',')})`);
  }

  if (filters.role !== undefined && filters.role !== '' && filters.role !== 'ALL') {
    if (!isValidUserRole(filters.role)) {
      throw new ApiError(400, 'Invalid role filter. Must be USER, STAFF, or ADMIN.');
    }
    query = query.eq('role', filters.role);
  }

  if (typeof filters.search === 'string' && filters.search.trim()) {
    const term = sanitizePostgrestFilterTerm(filters.search);
    if (term) {
      query = query.or(`email.ilike.%${term}%,full_name.ilike.%${term}%`);
    }
  }

  const { data, error } = await query;

  if (error) {
    throw mapPostgresError(error, 'Failed to retrieve users.');
  }

  return (data ?? []) as ProfileRow[];
};

export interface CreatedManagedUserResult {
  profile: ProfileRow;
  emailConfirmed: boolean;
}

export const createManagedUser = async (
  input: {
    email: unknown;
    password: unknown;
    fullName: unknown;
    phone?: unknown;
    department?: unknown;
    role: unknown;
  },
  actor: ProfileRow,
): Promise<CreatedManagedUserResult> => {
  if (isDemoActor(actor)) {
    throw new ApiError(
      403,
      'Demo Admin cannot create new user or staff accounts.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  const email = validateEmail(input.email);
  if (isDemoEmail(email)) {
    throw new ApiError(
      403,
      'Reserved demo sandbox email addresses cannot be provisioned manually.',
      'DEMO_EMAIL_RESERVED',
    );
  }
  const password = validatePassword(input.password);
  const fullName = validateFullName(input.fullName);
  const phone = validateOptionalPhone(input.phone);
  const department = validateOptionalDepartment(input.department);

  if (!isValidUserRole(input.role)) {
    throw new ApiError(400, 'Role must be USER, STAFF, or ADMIN.');
  }

  const adminClient = getSupabaseClient();

  const { data: existingProfile, error: existingErr } = await adminClient
    .from('profiles')
    .select('id')
    .eq('email', email)
    .maybeSingle();

  if (existingErr) {
    throw mapPostgresError(existingErr, 'Failed to check existing users.');
  }

  if (existingProfile) {
    throw new ApiError(409, 'An account with this email already exists.', 'EMAIL_ALREADY_EXISTS');
  }

  const { data: createdAuth, error: authError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      ...(phone ? { phone } : {}),
    },
  });

  if (authError || !createdAuth.user) {
    throw mapSupabaseAuthError(authError ?? new Error('Failed to create auth user.'));
  }

  const { data: profileData, error: profileError } = await adminClient
    .from('profiles')
    .insert({
      id: createdAuth.user.id,
      email,
      full_name: fullName,
      phone,
      department,
      role: input.role,
      is_active: true,
    })
    .select('*')
    .single();

  if (profileError || !profileData) {
    try {
      await adminClient.auth.admin.deleteUser(createdAuth.user.id);
      logger.warn(`Rolled back auth user ${createdAuth.user.id} after profile insert failure.`);
    } catch (rollbackErr) {
      const msg = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
      logger.error(`Failed to roll back managed user ${createdAuth.user.id}: ${msg}`);
    }

    if (profileError?.code === '23505') {
      throw new ApiError(409, 'An account with this email already exists.', 'EMAIL_ALREADY_EXISTS');
    }

    throw mapPostgresError(
      profileError ?? new Error('Profile creation returned empty record.'),
      'Failed to create managed profile.',
    );
  }

  const createdProfile = profileData as ProfileRow;

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'ADMIN_CREATE_USER',
    entityType: 'profiles',
    entityId: createdProfile.id,
    metadata: {
      email: createdProfile.email,
      assignedRole: createdProfile.role,
      emailConfirmed: Boolean(createdAuth.user.email_confirmed_at),
    },
  });

  return {
    profile: createdProfile,
    emailConfirmed: Boolean(createdAuth.user.email_confirmed_at),
  };
};

export const createManagedUserAccountOnly = async (
  input: {
    email: unknown;
    password: unknown;
    fullName: unknown;
    phone?: unknown;
    department?: unknown;
    role?: unknown;
  },
  actor: ProfileRow,
): Promise<CreatedManagedUserResult> => {
  if (isDemoActor(actor)) {
    throw new ApiError(
      403,
      'Demo Admin cannot create new user accounts.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  if (input.role !== undefined && input.role !== 'USER') {
    throw new ApiError(
      403,
      'This endpoint strictly provisions USER-role accounts.',
      'ROLE_RESTRICTION_VIOLATION',
    );
  }

  return createManagedUser(
    {
      email: input.email,
      password: input.password,
      fullName: input.fullName,
      phone: input.phone,
      department: input.department,
      role: 'USER',
    },
    actor,
  );
};

export const updateUserRoleAndStatus = async (
  targetUserIdInput: unknown,
  input: {
    role?: unknown;
    isActive?: unknown;
  },
  actor: ProfileRow,
): Promise<ProfileRow> => {
  if (isDemoActor(actor)) {
    throw new ApiError(
      403,
      'Demo Admin cannot modify user roles or account activation status.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  const targetUserId = assertValidUuid(targetUserIdInput, 'user ID');

  const updates: { role?: UserRole; is_active?: boolean } = {};

  if (input.role !== undefined) {
    if (!isValidUserRole(input.role)) {
      throw new ApiError(400, 'Role must be USER, STAFF, or ADMIN.');
    }
    updates.role = input.role;
  }

  if (input.isActive !== undefined) {
    if (typeof input.isActive !== 'boolean') {
      throw new ApiError(400, 'isActive must be a boolean.');
    }
    updates.is_active = input.isActive;
  }

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, 'Provide role or isActive to update.');
  }

  if (targetUserId === actor.id) {
    if (updates.role && updates.role !== 'ADMIN') {
      throw new ApiError(400, 'Administrators cannot remove their own ADMIN role.');
    }
    if (updates.is_active === false) {
      throw new ApiError(400, 'Administrators cannot deactivate their own account.');
    }
  }

  const adminClient = getSupabaseClient();
  const { data: existing, error: fetchError } = await adminClient
    .from('profiles')
    .select('*')
    .eq('id', targetUserId)
    .maybeSingle();

  if (fetchError) {
    throw mapPostgresError(fetchError, 'Failed to load target user.');
  }

  if (!existing) {
    throw new ApiError(404, 'User profile not found.');
  }

  if (isDemoEmail((existing as ProfileRow).email)) {
    throw new ApiError(
      403,
      'Demo sandbox accounts cannot be modified through production user management.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  const { data: updated, error: updateError } = await adminClient
    .from('profiles')
    .update(updates)
    .eq('id', targetUserId)
    .select('*')
    .single();

  if (updateError || !updated) {
    throw mapPostgresError(updateError, 'Failed to update user role or status.');
  }

  const updatedProfile = updated as ProfileRow;

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'ADMIN_UPDATE_USER_ACCESS',
    entityType: 'profiles',
    entityId: updatedProfile.id,
    metadata: {
      previousRole: (existing as ProfileRow).role,
      newRole: updatedProfile.role,
      previousIsActive: (existing as ProfileRow).is_active,
      newIsActive: updatedProfile.is_active,
    },
  });

  return updatedProfile;
};

export interface AuditLogWithActor extends AuditLogRow {
  actor_profile: Pick<ProfileRow, 'id' | 'full_name' | 'email' | 'role'> | null;
}

export const listAuditLogs = async (
  filters: {
    search?: unknown;
    action?: unknown;
    entityType?: unknown;
    page?: unknown;
    limit?: unknown;
  },
  actor?: ProfileRow,
): Promise<{
  items: AuditLogWithActor[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> => {
  const adminClient = getSupabaseClient();
  const { page, limit, from, to } = parsePaginationParams(filters);
  const demoActor = actor ? isDemoActor(actor) : false;
  const demoScope = await getDemoProfileScope();

  if (demoActor && demoScope.ids.length === 0) {
    return {
      items: [],
      pagination: { page, limit, total: 0, totalPages: 1 },
    };
  }

  let query = adminClient
    .from('audit_logs')
    .select(
      `
      *,
      actor_profile:profiles!audit_logs_actor_id_fkey (
        id,
        full_name,
        email,
        role
      )
    `,
      { count: 'exact' },
    )
    .order('created_at', { ascending: false });

  if (demoActor) {
    query = query.in('actor_id', demoScope.ids);
  } else if (demoScope.ids.length > 0) {
    query = query.or(`actor_id.is.null,actor_id.not.in.(${demoScope.ids.join(',')})`);
  }

  query = query.range(from, to);

  if (typeof filters.entityType === 'string' && filters.entityType.trim() && filters.entityType.trim() !== 'ALL') {
    query = query.eq('entity_type', filters.entityType.trim());
  }

  if (typeof filters.action === 'string' && filters.action.trim()) {
    const act = sanitizePostgrestFilterTerm(filters.action);
    if (act) query = query.ilike('action', `%${act}%`);
  }

  if (typeof filters.search === 'string' && filters.search.trim()) {
    const term = sanitizePostgrestFilterTerm(filters.search);
    if (term) {
      query = query.or(`action.ilike.%${term}%,entity_type.ilike.%${term}%`);
    }
  }

  const { data, count, error } = await query;
  if (error) {
    throw mapPostgresError(error, 'Failed to load audit logs.');
  }

  const items = (data ?? []) as unknown as AuditLogWithActor[];
  const total = count ?? items.length;
  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const exportAdminCsvReport = async (
  datasetInput: unknown,
  actor: ProfileRow,
): Promise<{ filename: string; csv: string }> => {
  const adminClient = getSupabaseClient();
  const dataset = typeof datasetInput === 'string' ? datasetInput.trim() : 'found_items';
  const demoActor = isDemoActor(actor);
  const demoScope = await getDemoProfileScope();

  const applyPartition = <T extends { in: (col: string, vals: string[]) => T; not: (col: string, op: string, val: string) => T; eq: (col: string, val: string) => T }>(
    query: T,
    column: string,
  ): T => {
    if (demoActor) {
      if (demoScope.ids.length === 0) {
        return query.eq(column, '00000000-0000-0000-0000-000000000000');
      }
      return query.in(column, demoScope.ids);
    }
    if (demoScope.ids.length > 0) {
      return query.not(column, 'in', `(${demoScope.ids.join(',')})`);
    }
    return query;
  };

  if (dataset === 'found_items') {
    const baseQuery = adminClient
      .from('found_items')
      .select('reference_code, title, category, brand, color, found_location, found_at, status, created_at')
      .order('created_at', { ascending: false })
      .limit(1000);
    const { data, error } = await applyPartition(baseQuery, 'logged_by');
    if (error) throw mapPostgresError(error, 'Failed to export found items.');
    const headers = ['Reference Code', 'Title', 'Category', 'Brand', 'Color', 'Found Location', 'Found At', 'Status', 'Created At'];
    const lines = [headers.join(',')];
    for (const r of data ?? []) {
      lines.push(
        [r.reference_code, r.title, r.category, r.brand, r.color, r.found_location, r.found_at, r.status, r.created_at]
          .map(escapeCsvCell)
          .join(','),
      );
    }
    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_EXPORT_REPORT',
      entityType: 'found_items',
      metadata: { dataset, rowCount: (data ?? []).length },
    });
    return { filename: `found-items-${new Date().toISOString().slice(0, 10)}.csv`, csv: lines.join('\r\n') };
  }

  if (dataset === 'lost_items') {
    const baseQuery = adminClient
      .from('lost_items')
      .select('reference_code, title, category, brand, color, lost_location, lost_at, status, created_at')
      .order('created_at', { ascending: false })
      .limit(1000);
    const { data, error } = await applyPartition(baseQuery, 'reporter_id');
    if (error) throw mapPostgresError(error, 'Failed to export lost items.');
    const headers = ['Reference Code', 'Title', 'Category', 'Brand', 'Color', 'Last Seen Location', 'Lost At', 'Status', 'Created At'];
    const lines = [headers.join(',')];
    for (const r of data ?? []) {
      lines.push(
        [r.reference_code, r.title, r.category, r.brand, r.color, r.lost_location, r.lost_at, r.status, r.created_at]
          .map(escapeCsvCell)
          .join(','),
      );
    }
    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_EXPORT_REPORT',
      entityType: 'lost_items',
      metadata: { dataset, rowCount: (data ?? []).length },
    });
    return { filename: `lost-items-${new Date().toISOString().slice(0, 10)}.csv`, csv: lines.join('\r\n') };
  }

  if (dataset === 'claims') {
    const baseQuery = adminClient
      .from('claims')
      .select('claim_code, status, reviewed_at, review_notes, rejection_reason, created_at')
      .order('created_at', { ascending: false })
      .limit(1000);
    const { data, error } = await applyPartition(baseQuery, 'claimant_id');
    if (error) throw mapPostgresError(error, 'Failed to export claims.');
    const headers = ['Claim Code', 'Status', 'Reviewed At', 'Review Notes', 'Rejection Reason', 'Submitted At'];
    const lines = [headers.join(',')];
    for (const r of data ?? []) {
      lines.push(
        [r.claim_code, r.status, r.reviewed_at, r.review_notes, r.rejection_reason, r.created_at]
          .map(escapeCsvCell)
          .join(','),
      );
    }
    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_EXPORT_REPORT',
      entityType: 'claims',
      metadata: { dataset, rowCount: (data ?? []).length },
    });
    return { filename: `claims-${new Date().toISOString().slice(0, 10)}.csv`, csv: lines.join('\r\n') };
  }

  if (dataset === 'handovers') {
    const baseQuery = adminClient
      .from('handovers')
      .select('id, verification_method, recipient_id_reference, notes, status, handed_over_at')
      .order('handed_over_at', { ascending: false })
      .limit(1000);
    const { data, error } = await applyPartition(baseQuery, 'recipient_id');
    if (error) throw mapPostgresError(error, 'Failed to export handovers.');
    const headers = ['Handover ID', 'Verification Method', 'Recipient Ref', 'Notes', 'Status', 'Handed Over At'];
    const lines = [headers.join(',')];
    for (const r of data ?? []) {
      lines.push(
        [r.id, r.verification_method, r.recipient_id_reference, r.notes, r.status, r.handed_over_at]
          .map(escapeCsvCell)
          .join(','),
      );
    }
    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_EXPORT_REPORT',
      entityType: 'handovers',
      metadata: { dataset, rowCount: (data ?? []).length },
    });
    return { filename: `handovers-${new Date().toISOString().slice(0, 10)}.csv`, csv: lines.join('\r\n') };
  }

  throw new ApiError(400, 'Invalid report dataset. Choose found_items, lost_items, claims, or handovers.');
};
