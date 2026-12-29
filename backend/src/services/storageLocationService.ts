import { getSupabaseClient } from '../config/db';
import { ProfileRow, StorageLocationRow } from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import { mapPostgresError } from '../utils/supabaseErrors';
import {
  assertValidUuid,
  validateOptionalNonNegativeInteger,
  validateOptionalText,
  validateRequiredText,
} from '../utils/validation';
import { recordAuditLog } from './auditService';
import { isDemoActor, isDemoStorageCode } from './demoService';

export const listStorageLocations = async (options?: {
  includeInactive?: boolean;
  isDemo?: boolean;
}): Promise<StorageLocationRow[]> => {
  const adminClient = getSupabaseClient();
  let query = adminClient
    .from('storage_locations')
    .select('*')
    .order('building', { ascending: true })
    .order('code', { ascending: true });

  if (!options?.includeInactive) {
    query = query.eq('is_active', true);
  }

  if (options?.isDemo) {
    query = query.ilike('code', 'DEMO-%');
  } else {
    query = query.not('code', 'ilike', 'DEMO-%');
  }

  const { data, error } = await query;

  if (error) {
    throw mapPostgresError(error, 'Failed to load storage locations.');
  }

  return (data ?? []) as StorageLocationRow[];
};

export const createStorageLocation = async (
  input: {
    code: unknown;
    name: unknown;
    building: unknown;
    floorOrZone?: unknown;
    description?: unknown;
    capacity?: unknown;
  },
  actor: ProfileRow,
): Promise<StorageLocationRow> => {
  if (isDemoActor(actor)) {
    throw new ApiError(
      403,
      'Demo Admin accounts operate in a protected sandbox and cannot create storage locations.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  const code = validateRequiredText(input.code, 'Location code', 2, 30).toUpperCase();
  if (isDemoStorageCode(code)) {
    throw new ApiError(
      400,
      'Storage codes starting with DEMO- are reserved for demo sandbox environments.',
      'DEMO_CODE_RESERVED',
    );
  }
  const name = validateRequiredText(input.name, 'Location name', 2, 100);
  const building = validateRequiredText(input.building, 'Building', 2, 100);
  const floorOrZone = validateOptionalText(input.floorOrZone, 'Floor or zone', 60);
  const description = validateOptionalText(input.description, 'Description', 500);
  const capacity = validateOptionalNonNegativeInteger(input.capacity, 'Capacity');

  const adminClient = getSupabaseClient();
  const { data, error } = await adminClient
    .from('storage_locations')
    .insert({
      code,
      name,
      building,
      floor_or_zone: floorOrZone,
      description,
      capacity,
      is_active: true,
      managed_by: actor.id,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw mapPostgresError(error, 'Failed to create storage location.');
  }

  const created = data as StorageLocationRow;

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'ADMIN_CREATE_STORAGE_LOCATION',
    entityType: 'storage_locations',
    entityId: created.id,
    metadata: { code: created.code, name: created.name, building: created.building },
  });

  return created;
};

export const updateStorageLocation = async (
  idInput: unknown,
  input: {
    name?: unknown;
    building?: unknown;
    floorOrZone?: unknown;
    description?: unknown;
    capacity?: unknown;
    isActive?: unknown;
  },
  actor: ProfileRow,
): Promise<StorageLocationRow> => {
  if (isDemoActor(actor)) {
    throw new ApiError(
      403,
      'Demo Admin accounts operate in a protected sandbox and cannot modify storage locations.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  const id = assertValidUuid(idInput, 'storage location ID');

  const adminClient = getSupabaseClient();
  const { data: existingLocation, error: existingLocationError } = await adminClient
    .from('storage_locations')
    .select('id, code')
    .eq('id', id)
    .maybeSingle();

  if (existingLocationError) {
    throw mapPostgresError(existingLocationError, 'Failed to inspect storage location.');
  }

  if (!existingLocation) {
    throw new ApiError(404, 'Storage location not found.');
  }

  if (isDemoStorageCode((existingLocation as { code: string }).code)) {
    throw new ApiError(
      403,
      'Demo sandbox storage locations cannot be modified outside sandbox seeding.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }
  const updates: Partial<
    Pick<
      StorageLocationRow,
      'name' | 'building' | 'floor_or_zone' | 'description' | 'capacity' | 'is_active'
    >
  > = {};

  if (input.name !== undefined) {
    updates.name = validateRequiredText(input.name, 'Location name', 2, 100);
  }
  if (input.building !== undefined) {
    updates.building = validateRequiredText(input.building, 'Building', 2, 100);
  }
  if (input.floorOrZone !== undefined) {
    updates.floor_or_zone = validateOptionalText(input.floorOrZone, 'Floor or zone', 60);
  }
  if (input.description !== undefined) {
    updates.description = validateOptionalText(input.description, 'Description', 500);
  }
  if (input.capacity !== undefined) {
    updates.capacity = validateOptionalNonNegativeInteger(input.capacity, 'Capacity');
  }
  if (input.isActive !== undefined) {
    if (typeof input.isActive !== 'boolean') {
      throw new ApiError(400, 'isActive must be a boolean.');
    }
    updates.is_active = input.isActive;
  }

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, 'Provide at least one field to update.');
  }

  const { data, error } = await adminClient
    .from('storage_locations')
    .update(updates)
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, 'Failed to update storage location.');
  }

  if (!data) {
    throw new ApiError(404, 'Storage location not found.');
  }

  const updated = data as StorageLocationRow;

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'ADMIN_UPDATE_STORAGE_LOCATION',
    entityType: 'storage_locations',
    entityId: updated.id,
    metadata: { is_active: updated.is_active },
  });

  return updated;
};
