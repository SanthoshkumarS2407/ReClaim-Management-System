import { getSupabaseClient } from '../config/db';
import {
  FoundItemRow,
  FoundItemStatus,
  ProfileRow,
  StorageLocationRow,
} from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import {
  haversineDistanceKm,
  parseLocationFieldsFromInput,
  validateCoordinatePair,
  validateRadiusKm,
} from '../utils/geo';
import {
  deriveDeterministicUuid,
  generateReferenceCode,
  parseOptionalIdempotencyKey,
} from '../utils/itemHelpers';
import { mapPostgresError } from '../utils/supabaseErrors';
import {
  assertValidUuid,
  isValidFoundItemStatus,
  parsePaginationParams,
  sanitizePostgrestFilterTerm,
  validateOptionalIsoDateFilter,
  validateOptionalText,
  validatePastOrPresentIsoDate,
  validateRequiredText,
} from '../utils/validation';
import { recordAuditLog } from './auditService';
import { getDemoProfileScope, isDemoActor, isDemoStorageCode } from './demoService';
import {
  buildLocationColumnsForInsert,
  getPreferredLocation,
  isMissingSchemaColumnError,
  loadGeoMetadataMap,
  persistItemGeoSidecar,
  resolveRowGeoFields,
} from './locationService';
import { recomputeMatchesForFoundItem } from './matchingService';
import {
  broadcastPartitionOperationsUpdate,
  notifyRoles,
} from './notificationService';
import {
  cleanupUploadedMediaBatch,
  createSignedPhotoUrlMap,
  FOUND_ITEM_BUCKET,
  isMissingMetadataColumnError,
  ResolvedMediaAsset,
  resolveMediaPresentation,
  uploadMediaBatch,
} from './storageService';

export interface FoundItemWithDetails extends FoundItemRow {
  storage_location: Pick<
    StorageLocationRow,
    'id' | 'code' | 'name' | 'building' | 'floor_or_zone'
  > | null;
  logged_by_profile: Pick<ProfileRow, 'id' | 'full_name' | 'email' | 'role'> | null;
  signed_image_urls: string[];
  thumbnail_urls?: string[];
  media_assets?: ResolvedMediaAsset[];
  hasCoordinates?: boolean;
  distanceKm?: number | null;
}

const FOUND_ITEM_SELECT = `
  *,
  storage_location:storage_locations (
    id,
    code,
    name,
    building,
    floor_or_zone
  ),
  logged_by_profile:profiles!found_items_logged_by_fkey (
    id,
    full_name,
    email,
    role
  )
`;

export interface RegisterFoundItemResult {
  item: FoundItemWithDetails;
  deduplicated: boolean;
}

const inFlightRegistrations = new Map<string, Promise<RegisterFoundItemResult>>();

const findExistingFoundItemById = async (
  itemId: string,
  actorId: string,
): Promise<FoundItemWithDetails | null> => {
  const adminClient = getSupabaseClient();
  const { data, error } = await adminClient
    .from('found_items')
    .select(FOUND_ITEM_SELECT)
    .eq('id', itemId)
    .eq('logged_by', actorId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, 'Failed to check existing found item registration.');
  }

  if (!data) {
    return null;
  }

  const [enriched] = await attachSignedUrls([
    data as unknown as Omit<FoundItemWithDetails, 'signed_image_urls'>,
  ]);
  return enriched;
};

const attachSignedUrls = async (
  rows: Omit<FoundItemWithDetails, 'signed_image_urls'>[],
): Promise<FoundItemWithDetails[]> => {
  const allPaths = rows.flatMap((row) => row.image_urls ?? []);
  const [signedMap, geoMap] = await Promise.all([
    createSignedPhotoUrlMap(allPaths),
    loadGeoMetadataMap(
      'found_items',
      rows.map((r) => r.id),
    ),
  ]);

  return rows.map((row) => {
    const resolved = resolveMediaPresentation(
      row.image_urls ?? [],
      signedMap,
      row.image_metadata,
    );
    const geo = resolveRowGeoFields(row, geoMap);
    return {
      ...row,
      latitude: geo.latitude,
      longitude: geo.longitude,
      location_address: geo.location_address,
      city: geo.city,
      area: geo.area,
      state: geo.state,
      country: geo.country,
      landmark: geo.landmark,
      pincode: geo.pincode,
      location_source: geo.location_source,
      hasCoordinates: geo.hasCoordinates,
      signed_image_urls: resolved.signedUrls,
      thumbnail_urls: resolved.thumbnailUrls,
      media_assets: resolved.mediaAssets,
    };
  });
};

const normalizePhotoFiles = (
  input: Express.Multer.File | Express.Multer.File[] | undefined,
): Express.Multer.File[] => {
  if (!input) return [];
  return Array.isArray(input) ? input : [input];
};

const assertActiveStorageLocation = async (
  storageLocationId: string,
  actor: ProfileRow,
): Promise<void> => {
  const adminClient = getSupabaseClient();
  const { data, error } = await adminClient
    .from('storage_locations')
    .select('id, code, is_active')
    .eq('id', storageLocationId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, 'Failed to verify storage location.');
  }

  if (!data) {
    throw new ApiError(400, 'Selected storage location does not exist.');
  }

  if (!data.is_active) {
    throw new ApiError(400, 'Selected storage location is currently inactive.');
  }

  const locationIsDemo = isDemoStorageCode((data as { code: string }).code);
  if (isDemoActor(actor) && !locationIsDemo) {
    throw new ApiError(
      403,
      'Demo accounts may only assign items to demo sandbox storage locations.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }
  if (!isDemoActor(actor) && locationIsDemo) {
    throw new ApiError(
      403,
      'Production items cannot be stored in demo sandbox storage locations.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }
};

const executeRegisterFoundItem = async (
  input: {
    title: unknown;
    category: unknown;
    description: unknown;
    foundLocation: unknown;
    foundAt: unknown;
    color: unknown;
    distinctiveFeatures?: unknown;
    storageLocationId?: unknown;
    brand?: unknown;
    finderName?: unknown;
    finderContact?: unknown;
    latitude?: unknown;
    longitude?: unknown;
    locationAddress?: unknown;
    city?: unknown;
    area?: unknown;
    state?: unknown;
    country?: unknown;
    landmark?: unknown;
    pincode?: unknown;
    locationSource?: unknown;
  },
  idempotencyKey: string | null,
  deterministicItemId: string | null,
  photoFiles: Express.Multer.File[],
  actor: ProfileRow,
): Promise<RegisterFoundItemResult> => {
  const title = validateRequiredText(input.title, 'Item name/title', 2, 150);
  const category = validateRequiredText(input.category, 'Category', 2, 60);
  const description = validateRequiredText(input.description, 'Detailed description', 5, 2000);
  const foundLocation = validateRequiredText(input.foundLocation, 'Found location', 2, 200);
  const foundAt = validatePastOrPresentIsoDate(input.foundAt, 'Found date and time');
  const color = validateRequiredText(input.color, 'Item color', 1, 60);
  const distinctiveFeatures = validateOptionalText(
    input.distinctiveFeatures,
    'Identifying marks',
    1000,
  );
  const brand = validateOptionalText(input.brand, 'Brand', 80);
  const finderName = validateOptionalText(input.finderName, 'Finder name', 100);
  const finderContact = validateOptionalText(input.finderContact, 'Finder contact', 150);
  const parsedGeo = parseLocationFieldsFromInput({
    latitude: input.latitude,
    longitude: input.longitude,
    locationAddress: input.locationAddress,
    city: input.city,
    area: input.area,
    state: input.state,
    country: input.country,
    landmark: input.landmark,
    pincode: input.pincode,
    locationSource: input.locationSource,
  });

  let storageLocationId: string | null = null;
  if (
    input.storageLocationId !== undefined &&
    input.storageLocationId !== null &&
    String(input.storageLocationId).trim() !== ''
  ) {
    storageLocationId = assertValidUuid(input.storageLocationId, 'storage location ID');
    await assertActiveStorageLocation(storageLocationId, actor);
  }

  if (deterministicItemId) {
    const existing = await findExistingFoundItemById(deterministicItemId, actor.id);
    if (existing) {
      return { item: existing, deduplicated: true };
    }
  }

  const referenceCode = generateReferenceCode('FND');
  const qrToken = deriveDeterministicUuid('found_item', actor.id, `${referenceCode}-${Date.now()}`);
  const uploaded =
    photoFiles.length > 0
      ? await uploadMediaBatch({
          domain: 'found',
          files: photoFiles,
          referenceCode,
          ownerId: actor.id,
        })
      : { storedValues: [], metadataList: [] };

  const adminClient = getSupabaseClient();
  const basePayload = {
    ...(deterministicItemId ? { id: deterministicItemId } : {}),
    logged_by: actor.id,
    storage_location_id: storageLocationId,
    reference_code: referenceCode,
    qr_token: qrToken,
    title,
    description,
    category,
    brand,
    color,
    distinctive_features: distinctiveFeatures,
    found_location: foundLocation,
    found_at: foundAt,
    image_urls: uploaded.storedValues,
    finder_name: finderName,
    finder_contact: finderContact,
    status: 'AVAILABLE' as const,
  };

  const locationPayload = buildLocationColumnsForInsert(parsedGeo, true);
  let { data, error } = await adminClient
    .from('found_items')
    .insert({
      ...basePayload,
      ...locationPayload,
      image_metadata: uploaded.metadataList,
    })
    .select(FOUND_ITEM_SELECT)
    .single();

  if (error && (isMissingMetadataColumnError(error) || isMissingSchemaColumnError(error))) {
    const coreLocationPayload = buildLocationColumnsForInsert(parsedGeo, false);
    ({ data, error } = await adminClient
      .from('found_items')
      .insert({
        ...basePayload,
        ...coreLocationPayload,
      })
      .select(FOUND_ITEM_SELECT)
      .single());
  }

  if (error && isMissingSchemaColumnError(error)) {
    ({ data, error } = await adminClient
      .from('found_items')
      .insert({
        ...basePayload,
        image_metadata: uploaded.metadataList,
      })
      .select(FOUND_ITEM_SELECT)
      .single());

    if (error && isMissingMetadataColumnError(error)) {
      ({ data, error } = await adminClient
        .from('found_items')
        .insert(basePayload)
        .select(FOUND_ITEM_SELECT)
        .single());
    }
  }

  if (error || !data) {
    if (uploaded.storedValues.length > 0) {
      await cleanupUploadedMediaBatch(
        FOUND_ITEM_BUCKET,
        uploaded.storedValues,
        uploaded.metadataList,
      );
    }

    if (error?.code === '23505' && deterministicItemId) {
      const existing = await findExistingFoundItemById(deterministicItemId, actor.id);
      if (existing) {
        return { item: existing, deduplicated: true };
      }
    }

    throw mapPostgresError(error, 'Failed to register found item.');
  }

  const createdRow = data as unknown as Omit<FoundItemWithDetails, 'signed_image_urls'>;

  await persistItemGeoSidecar('found_items', createdRow.id, actor, parsedGeo);

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'STAFF_REGISTER_FOUND_ITEM',
    entityType: 'found_items',
    entityId: createdRow.id,
    metadata: {
      referenceCode: createdRow.reference_code,
      category: createdRow.category,
      storageLocationId: createdRow.storage_location_id,
      photoCount: uploaded.storedValues.length,
      storageProviders: uploaded.metadataList.map((m) => m.provider),
      ...(idempotencyKey ? { idempotencyKey } : {}),
    },
  });

  const [enriched] = await attachSignedUrls([createdRow]);
  await recomputeMatchesForFoundItem(createdRow.id).catch(() => undefined);
  void broadcastPartitionOperationsUpdate(
    ['USER', 'STAFF', 'ADMIN'],
    { type: 'STATUS_UPDATED', entityType: 'found_items', entityId: createdRow.id },
    { isDemo: isDemoActor(actor) },
  );
  void notifyRoles(
    ['STAFF', 'ADMIN'],
    {
      type: 'STATUS_UPDATED',
      title: 'New Found Item Registered',
      message: `${createdRow.reference_code} (${createdRow.title}) was logged at ${createdRow.found_location}.`,
      entityType: 'found_items',
      entityId: createdRow.id,
      metadata: {
        foundItemId: createdRow.id,
        itemTitle: createdRow.title,
        itemCategory: createdRow.category,
        itemReferenceCode: createdRow.reference_code,
      },
    },
    { isDemo: isDemoActor(actor) },
  );
  return { item: enriched, deduplicated: false };
};

export const registerFoundItem = async (
  input: {
    title: unknown;
    category: unknown;
    description: unknown;
    foundLocation: unknown;
    foundAt: unknown;
    color: unknown;
    distinctiveFeatures?: unknown;
    storageLocationId?: unknown;
    brand?: unknown;
    finderName?: unknown;
    finderContact?: unknown;
    latitude?: unknown;
    longitude?: unknown;
    locationAddress?: unknown;
    city?: unknown;
    area?: unknown;
    state?: unknown;
    country?: unknown;
    landmark?: unknown;
    pincode?: unknown;
    locationSource?: unknown;
    idempotencyKey?: unknown;
  },
  photoInput: Express.Multer.File | Express.Multer.File[] | undefined,
  actor: ProfileRow,
): Promise<RegisterFoundItemResult> => {
  const photoFiles = normalizePhotoFiles(photoInput);
  const idempotencyKey = parseOptionalIdempotencyKey(input.idempotencyKey);
  const deterministicItemId = idempotencyKey
    ? deriveDeterministicUuid('found_item', actor.id, idempotencyKey)
    : null;
  const flightKey = idempotencyKey ? `${actor.id}:${idempotencyKey}` : null;

  if (flightKey) {
    const activePromise = inFlightRegistrations.get(flightKey);
    if (activePromise) {
      return activePromise;
    }
  }

  const runPromise = executeRegisterFoundItem(
    input,
    idempotencyKey,
    deterministicItemId,
    photoFiles,
    actor,
  ).finally(() => {
    if (flightKey) {
      inFlightRegistrations.delete(flightKey);
    }
  });

  if (flightKey) {
    inFlightRegistrations.set(flightKey, runPromise);
  }

  return runPromise;
};

export interface FoundCatalogItem {
  id: string;
  reference_code: string;
  title: string;
  description: string;
  category: string;
  brand: string | null;
  color: string | null;
  found_location: string;
  latitude?: number | null;
  longitude?: number | null;
  location_address?: string | null;
  city?: string | null;
  area?: string | null;
  state?: string | null;
  country?: string | null;
  landmark?: string | null;
  pincode?: string | null;
  hasCoordinates?: boolean;
  distanceKm?: number | null;
  found_at: string;
  status: FoundItemStatus;
  created_at: string;
  signed_image_urls: string[];
  thumbnail_urls?: string[];
  media_assets?: ResolvedMediaAsset[];
}

export const searchFoundCatalog = async (
  filters: {
    search?: unknown;
    category?: unknown;
    brand?: unknown;
    color?: unknown;
    location?: unknown;
    city?: unknown;
    area?: unknown;
    state?: unknown;
    country?: unknown;
    landmark?: unknown;
    pincode?: unknown;
    lat?: unknown;
    lng?: unknown;
    radiusKm?: unknown;
    usePreferred?: unknown;
    dateFrom?: unknown;
    dateTo?: unknown;
    status?: unknown;
    sortBy?: unknown;
    sortOrder?: unknown;
    page?: unknown;
    limit?: unknown;
  },
  actor?: ProfileRow,
): Promise<{
  items: FoundCatalogItem[];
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

  const cityFilter = typeof filters.city === 'string' ? filters.city.trim().toLowerCase() : '';
  const areaFilter = typeof filters.area === 'string' ? filters.area.trim().toLowerCase() : '';
  const stateFilter = typeof filters.state === 'string' ? filters.state.trim().toLowerCase() : '';
  const countryFilter = typeof filters.country === 'string' ? filters.country.trim().toLowerCase() : '';
  const landmarkFilter = typeof filters.landmark === 'string' ? filters.landmark.trim().toLowerCase() : '';
  const pinFilter = typeof filters.pincode === 'string' ? filters.pincode.trim().toLowerCase() : '';

  const explicitCoords = validateCoordinatePair(filters.lat, filters.lng, false);
  const wantPreferred =
    filters.usePreferred === 'true' ||
    filters.usePreferred === true ||
    (!explicitCoords &&
      filters.radiusKm !== undefined &&
      String(filters.radiusKm).trim() !== '');
  const preferredLoc =
    !explicitCoords && wantPreferred && actor ? await getPreferredLocation(actor) : null;
  const refPoint = explicitCoords
    ? { latitude: explicitCoords.latitude, longitude: explicitCoords.longitude }
    : preferredLoc
      ? { latitude: preferredLoc.latitude, longitude: preferredLoc.longitude }
      : null;

  const hasRadiusLimit =
    filters.radiusKm !== undefined &&
    filters.radiusKm !== null &&
    String(filters.radiusKm).trim() !== '';
  const radiusLimitKm = hasRadiusLimit ? validateRadiusKm(filters.radiusKm, 10) : null;
  const sortByNearest = filters.sortBy === 'nearest' && refPoint !== null;
  const needsInMemoryGeoPagination =
    Boolean(cityFilter || areaFilter || stateFilter || countryFilter || landmarkFilter || pinFilter) ||
    (refPoint !== null && (radiusLimitKm !== null || sortByNearest));

  const sortCol =
    filters.sortBy === 'found_at' || filters.sortBy === 'title'
      ? filters.sortBy
      : 'created_at';
  const ascending = filters.sortOrder === 'asc';

  let query = adminClient
    .from('found_items')
    .select(
      'id, reference_code, title, description, category, brand, color, found_location, found_at, status, created_at, image_urls',
      { count: 'exact' },
    )
    .order(sortCol, { ascending });

  query = needsInMemoryGeoPagination ? query.limit(200) : query.range(from, to);

  if (demoActor) {
    query = query.in('logged_by', demoScope.ids);
  } else if (demoScope.ids.length > 0) {
    query = query.not('logged_by', 'in', `(${demoScope.ids.join(',')})`);
  }

  if (filters.status !== undefined && filters.status !== '' && filters.status !== 'ALL') {
    if (!isValidFoundItemStatus(filters.status)) {
      throw new ApiError(400, 'Invalid status filter.');
    }
    if (filters.status === 'DISPOSED' || filters.status === 'ARCHIVED') {
      return {
        items: [],
        pagination: { page, limit, total: 0, totalPages: 1 },
      };
    }
    query = query.eq('status', filters.status);
  } else {
    query = query.in('status', ['AVAILABLE', 'MATCHED', 'CLAIMED', 'RETURNED']);
  }

  if (typeof filters.category === 'string' && filters.category.trim() && filters.category.trim() !== 'ALL') {
    query = query.eq('category', filters.category.trim());
  }

  if (typeof filters.brand === 'string' && filters.brand.trim()) {
    const b = sanitizePostgrestFilterTerm(filters.brand);
    if (b) query = query.ilike('brand', `%${b}%`);
  }

  if (typeof filters.color === 'string' && filters.color.trim()) {
    const c = sanitizePostgrestFilterTerm(filters.color);
    if (c) query = query.ilike('color', `%${c}%`);
  }

  if (typeof filters.location === 'string' && filters.location.trim()) {
    const loc = sanitizePostgrestFilterTerm(filters.location);
    if (loc) query = query.ilike('found_location', `%${loc}%`);
  }

  const dateFromIso = validateOptionalIsoDateFilter(filters.dateFrom, 'Start date');
  const dateToIso = validateOptionalIsoDateFilter(filters.dateTo, 'End date');
  if (dateFromIso) {
    query = query.gte('found_at', dateFromIso);
  }
  if (dateToIso) {
    query = query.lte('found_at', dateToIso);
  }

  if (typeof filters.search === 'string' && filters.search.trim()) {
    const term = sanitizePostgrestFilterTerm(filters.search);
    if (term) {
      // Notice distinctive_features, finder_name, finder_contact are intentionally excluded from public search
      query = query.or(
        `reference_code.ilike.%${term}%,title.ilike.%${term}%,description.ilike.%${term}%,brand.ilike.%${term}%,color.ilike.%${term}%,found_location.ilike.%${term}%`,
      );
    }
  }

  const { data, count, error } = await query;
  if (error) {
    throw mapPostgresError(error, 'Failed to search found item catalog.');
  }

  const rawRows = (data ?? []) as Array<{
    id: string;
    reference_code: string;
    title: string;
    description: string;
    category: string;
    brand: string | null;
    color: string | null;
    found_location: string;
    found_at: string;
    status: FoundItemStatus;
    created_at: string;
    image_urls: string[];
  }>;

  const signedMap = await createSignedPhotoUrlMap(rawRows.flatMap((r) => r.image_urls ?? []));
  const geoMap = await loadGeoMetadataMap(
    'found_items',
    rawRows.map((r) => r.id),
  );
  const allItems: FoundCatalogItem[] = rawRows.map(({ image_urls, ...rest }) => {
    const resolved = resolveMediaPresentation(image_urls ?? [], signedMap);
    const geo = resolveRowGeoFields(rest, geoMap);
    const distanceKm = refPoint
      ? haversineDistanceKm(
          refPoint.latitude,
          refPoint.longitude,
          geo.latitude,
          geo.longitude,
        )
      : null;
    return {
      ...rest,
      latitude: geo.latitude,
      longitude: geo.longitude,
      location_address: geo.location_address,
      city: geo.city,
      area: geo.area,
      state: geo.state,
      country: geo.country,
      landmark: geo.landmark,
      pincode: geo.pincode,
      hasCoordinates: geo.hasCoordinates,
      distanceKm,
      signed_image_urls: resolved.signedUrls,
      thumbnail_urls: resolved.thumbnailUrls,
      media_assets: resolved.mediaAssets,
    };
  });

  const filteredItems = allItems.filter((it) => {
    const hCity = `${it.city ?? ''} ${it.location_address ?? ''} ${it.found_location}`.toLowerCase();
    const hArea = `${it.area ?? ''} ${it.location_address ?? ''} ${it.found_location}`.toLowerCase();
    const hState = `${it.state ?? ''} ${it.location_address ?? ''}`.toLowerCase();
    const hCountry = `${it.country ?? ''} ${it.location_address ?? ''}`.toLowerCase();
    const hLandmark = `${it.landmark ?? ''} ${it.location_address ?? ''} ${it.found_location}`.toLowerCase();
    const hPin = `${it.pincode ?? ''} ${it.location_address ?? ''} ${it.found_location}`.toLowerCase();
    if (cityFilter && !hCity.includes(cityFilter)) return false;
    if (areaFilter && !hArea.includes(areaFilter)) return false;
    if (stateFilter && !hState.includes(stateFilter)) return false;
    if (countryFilter && !hCountry.includes(countryFilter)) return false;
    if (landmarkFilter && !hLandmark.includes(landmarkFilter)) return false;
    if (pinFilter && !hPin.includes(pinFilter)) return false;
    if (refPoint && radiusLimitKm !== null) {
      if (
        !it.hasCoordinates ||
        typeof it.distanceKm !== 'number' ||
        it.distanceKm > radiusLimitKm
      ) {
        return false;
      }
    }
    return true;
  });

  if (sortByNearest) {
    filteredItems.sort((a, b) => {
      if (typeof a.distanceKm === 'number' && typeof b.distanceKm === 'number') {
        if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
      } else if (typeof a.distanceKm === 'number') {
        return -1;
      } else if (typeof b.distanceKm === 'number') {
        return 1;
      }
      return new Date(b.found_at).getTime() - new Date(a.found_at).getTime();
    });
  }

  const total = needsInMemoryGeoPagination
    ? filteredItems.length
    : count ?? filteredItems.length;
  const items = needsInMemoryGeoPagination
    ? filteredItems.slice(from, to + 1)
    : filteredItems;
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

export interface FoundCatalogDetailResult {
  item: FoundCatalogItem & {
    canClaim: boolean;
    claimEligibilityReason?: string;
    existingClaimCode?: string | null;
    storageSummary?: {
      code: string;
      name: string;
      building: string;
      floor_or_zone: string | null;
    } | null;
  };
  relatedItems: FoundCatalogItem[];
  confirmedMatchesForUser: Array<{
    matchId: string;
    similarityScore: number;
    lostItemId: string;
    lostReferenceCode: string;
    lostTitle: string;
    reasons: string[];
  }>;
}

export const getFoundCatalogItemDetail = async (
  itemIdInput: unknown,
  actor: ProfileRow,
): Promise<FoundCatalogDetailResult> => {
  const id = assertValidUuid(itemIdInput, 'found item ID');
  const adminClient = getSupabaseClient();
  const demoActor = isDemoActor(actor);
  const demoScope = await getDemoProfileScope();

  const { data: rowData, error } = await adminClient
    .from('found_items')
    .select(
      `
      id,
      logged_by,
      reference_code,
      title,
      description,
      category,
      brand,
      color,
      found_location,
      found_at,
      status,
      created_at,
      image_urls,
      storage_location:storage_locations (
        code,
        name,
        building,
        floor_or_zone
      )
    `,
    )
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, 'Failed to load found item details.');
  }
  if (!rowData) {
    throw new ApiError(404, 'Found item record not found.');
  }

  const row = rowData as unknown as {
    id: string;
    logged_by: string;
    reference_code: string;
    title: string;
    description: string;
    category: string;
    brand: string | null;
    color: string | null;
    found_location: string;
    found_at: string;
    status: FoundItemStatus;
    created_at: string;
    image_urls: string[];
    storage_location: {
      code: string;
      name: string;
      building: string;
      floor_or_zone: string | null;
    } | null;
  };

  if (demoScope.idSet.has(row.logged_by) !== demoActor) {
    throw new ApiError(
      403,
      'Access denied across demo sandbox boundary.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  if (
    actor.role === 'USER' &&
    (row.status === 'DISPOSED' || row.status === 'ARCHIVED')
  ) {
    throw new ApiError(404, 'Found item record not found.');
  }

  let relatedQuery = adminClient
    .from('found_items')
    .select(
      'id, reference_code, title, description, category, brand, color, found_location, found_at, status, created_at, image_urls',
    )
    .neq('id', row.id)
    .eq('category', row.category)
    .in('status', ['AVAILABLE', 'MATCHED'])
    .order('found_at', { ascending: false })
    .limit(4);

  if (demoActor) {
    relatedQuery =
      demoScope.ids.length > 0
        ? relatedQuery.in('logged_by', demoScope.ids)
        : relatedQuery.eq('logged_by', '00000000-0000-0000-0000-000000000000');
  } else if (demoScope.ids.length > 0) {
    relatedQuery = relatedQuery.not('logged_by', 'in', `(${demoScope.ids.join(',')})`);
  }

  const [{ data: relatedRows }, { data: activeOwnClaim }, { data: ownLostRows }, detailGeoMap] =
    await Promise.all([
      relatedQuery,
      adminClient
        .from('claims')
        .select('claim_code, status')
        .eq('found_item_id', row.id)
        .eq('claimant_id', actor.id)
        .in('status', ['PENDING', 'UNDER_REVIEW', 'APPROVED'])
        .maybeSingle(),
      adminClient
        .from('lost_items')
        .select('id, reference_code, title')
        .eq('reporter_id', actor.id),
      loadGeoMetadataMap('found_items', [row.id]),
    ]);
  const detailGeo = resolveRowGeoFields(row as { id: string }, detailGeoMap);

  const ownLostIds = (ownLostRows ?? []).map((r) => r.id);
  const confirmedMatchesForUser: FoundCatalogDetailResult['confirmedMatchesForUser'] = [];
  if (ownLostIds.length > 0) {
    const { data: matchRows } = await adminClient
      .from('matches')
      .select('id, lost_item_id, similarity_score, match_reasons')
      .eq('found_item_id', row.id)
      .eq('status', 'CONFIRMED')
      .in('lost_item_id', ownLostIds);

    const lostLookup = new Map(
      (ownLostRows ?? []).map((l) => [l.id, l]),
    );
    for (const m of matchRows ?? []) {
      const lostRef = lostLookup.get(m.lost_item_id);
      if (!lostRef) continue;
      const reasons = Array.isArray((m.match_reasons as { reasons?: unknown })?.reasons)
        ? ((m.match_reasons as { reasons: string[] }).reasons ?? [])
        : [];
      confirmedMatchesForUser.push({
        matchId: m.id,
        similarityScore: Number(m.similarity_score),
        lostItemId: m.lost_item_id,
        lostReferenceCode: lostRef.reference_code,
        lostTitle: lostRef.title,
        reasons,
      });
    }
  }

  const relList = (relatedRows ?? []) as Array<{
    id: string;
    reference_code: string;
    title: string;
    description: string;
    category: string;
    brand: string | null;
    color: string | null;
    found_location: string;
    found_at: string;
    status: FoundItemStatus;
    created_at: string;
    image_urls: string[];
  }>;

  const allPaths = [
    ...(row.image_urls ?? []),
    ...relList.flatMap((r) => r.image_urls ?? []),
  ];
  const signedMap = await createSignedPhotoUrlMap(allPaths);
  const resolvedMain = resolveMediaPresentation(row.image_urls ?? [], signedMap);

  const isClaimableStatus = row.status === 'AVAILABLE' || row.status === 'MATCHED';
  const canClaim = isClaimableStatus && !activeOwnClaim;

  return {
    item: {
      id: row.id,
      reference_code: row.reference_code,
      title: row.title,
      description: row.description,
      category: row.category,
      brand: row.brand,
      color: row.color,
      found_location: row.found_location,
      latitude: detailGeo.latitude,
      longitude: detailGeo.longitude,
      location_address: detailGeo.location_address,
      city: detailGeo.city,
      area: detailGeo.area,
      state: detailGeo.state,
      country: detailGeo.country,
      landmark: detailGeo.landmark,
      pincode: detailGeo.pincode,
      hasCoordinates: detailGeo.hasCoordinates,
      found_at: row.found_at,
      status: row.status,
      created_at: row.created_at,
      signed_image_urls: resolvedMain.signedUrls,
      thumbnail_urls: resolvedMain.thumbnailUrls,
      media_assets: resolvedMain.mediaAssets,
      canClaim,
      claimEligibilityReason: activeOwnClaim
        ? `Active claim ${activeOwnClaim.claim_code} (${activeOwnClaim.status}) already submitted.`
        : !isClaimableStatus
          ? `Item is currently ${row.status}.`
          : undefined,
      existingClaimCode: activeOwnClaim?.claim_code ?? null,
      ...(actor.role !== 'USER' && row.storage_location
        ? { storageSummary: row.storage_location }
        : {}),
    },
    relatedItems: relList.map(({ image_urls, ...rest }) => {
      const resolvedRel = resolveMediaPresentation(image_urls ?? [], signedMap);
      return {
        ...rest,
        signed_image_urls: resolvedRel.signedUrls,
        thumbnail_urls: resolvedRel.thumbnailUrls,
        media_assets: resolvedRel.mediaAssets,
      };
    }),
    confirmedMatchesForUser,
  };
};

export const listFoundItems = async (
  filters: {
    search?: unknown;
    category?: unknown;
    status?: unknown;
    storageLocationId?: unknown;
    brand?: unknown;
    color?: unknown;
    location?: unknown;
    city?: unknown;
    area?: unknown;
    state?: unknown;
    country?: unknown;
    landmark?: unknown;
    pincode?: unknown;
    lat?: unknown;
    lng?: unknown;
    radiusKm?: unknown;
    dateFrom?: unknown;
    dateTo?: unknown;
    sortBy?: unknown;
    sortOrder?: unknown;
    page?: unknown;
    limit?: unknown;
  },
  actor?: ProfileRow,
): Promise<{
  items: FoundItemWithDetails[];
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

  const cityFilter = typeof filters.city === 'string' ? filters.city.trim().toLowerCase() : '';
  const areaFilter = typeof filters.area === 'string' ? filters.area.trim().toLowerCase() : '';
  const stateFilter = typeof filters.state === 'string' ? filters.state.trim().toLowerCase() : '';
  const countryFilter = typeof filters.country === 'string' ? filters.country.trim().toLowerCase() : '';
  const landmarkFilter = typeof filters.landmark === 'string' ? filters.landmark.trim().toLowerCase() : '';
  const pinFilter = typeof filters.pincode === 'string' ? filters.pincode.trim().toLowerCase() : '';
  const refCoords = validateCoordinatePair(filters.lat, filters.lng, false);
  const hasRadiusLimit =
    filters.radiusKm !== undefined &&
    filters.radiusKm !== null &&
    String(filters.radiusKm).trim() !== '';
  const radiusLimitKm = hasRadiusLimit ? validateRadiusKm(filters.radiusKm, 10) : null;
  const needsInMemoryGeoPagination =
    Boolean(cityFilter || areaFilter || stateFilter || countryFilter || landmarkFilter || pinFilter) ||
    (refCoords !== null && radiusLimitKm !== null);

  const sortCol =
    filters.sortBy === 'found_at' || filters.sortBy === 'title'
      ? filters.sortBy
      : 'created_at';
  const ascending = filters.sortOrder === 'asc';

  let query = adminClient
    .from('found_items')
    .select(FOUND_ITEM_SELECT, { count: 'exact' })
    .order(sortCol, { ascending });

  query = needsInMemoryGeoPagination ? query.limit(200) : query.range(from, to);

  if (demoActor) {
    query = query.in('logged_by', demoScope.ids);
  } else if (demoScope.ids.length > 0) {
    query = query.not('logged_by', 'in', `(${demoScope.ids.join(',')})`);
  }

  if (
    typeof filters.category === 'string' &&
    filters.category.trim() &&
    filters.category.trim() !== 'ALL'
  ) {
    query = query.eq('category', filters.category.trim());
  }

  if (
    filters.status !== undefined &&
    filters.status !== '' &&
    filters.status !== 'ALL'
  ) {
    if (!isValidFoundItemStatus(filters.status)) {
      throw new ApiError(400, 'Invalid found item status filter.');
    }
    query = query.eq('status', filters.status);
  }

  if (
    typeof filters.storageLocationId === 'string' &&
    filters.storageLocationId.trim() &&
    filters.storageLocationId.trim() !== 'ALL'
  ) {
    const locId = assertValidUuid(filters.storageLocationId, 'storage location filter');
    query = query.eq('storage_location_id', locId);
  }

  if (typeof filters.brand === 'string' && filters.brand.trim()) {
    const b = sanitizePostgrestFilterTerm(filters.brand);
    if (b) query = query.ilike('brand', `%${b}%`);
  }

  if (typeof filters.color === 'string' && filters.color.trim()) {
    const c = sanitizePostgrestFilterTerm(filters.color);
    if (c) query = query.ilike('color', `%${c}%`);
  }

  if (typeof filters.location === 'string' && filters.location.trim()) {
    const loc = sanitizePostgrestFilterTerm(filters.location);
    if (loc) query = query.ilike('found_location', `%${loc}%`);
  }

  const dateFromIso = validateOptionalIsoDateFilter(filters.dateFrom, 'Start date');
  const dateToIso = validateOptionalIsoDateFilter(filters.dateTo, 'End date');
  if (dateFromIso) query = query.gte('found_at', dateFromIso);
  if (dateToIso) query = query.lte('found_at', dateToIso);

  if (typeof filters.search === 'string' && filters.search.trim()) {
    const term = sanitizePostgrestFilterTerm(filters.search);
    if (term) {
      query = query.or(
        `reference_code.ilike.%${term}%,title.ilike.%${term}%,description.ilike.%${term}%,brand.ilike.%${term}%,found_location.ilike.%${term}%,color.ilike.%${term}%,distinctive_features.ilike.%${term}%`,
      );
    }
  }

  const { data, count, error } = await query;

  if (error) {
    throw mapPostgresError(error, 'Failed to load found items queue.');
  }

  const rows = (data ?? []) as unknown as Omit<
    FoundItemWithDetails,
    'signed_image_urls'
  >[];
  const enrichedItems = (await attachSignedUrls(rows)).map((it) => ({
    ...it,
    distanceKm: refCoords
      ? haversineDistanceKm(refCoords.latitude, refCoords.longitude, it.latitude, it.longitude)
      : null,
  }));

  const filtered = enrichedItems.filter((it) => {
    const hCity = `${it.city ?? ''} ${it.location_address ?? ''} ${it.found_location}`.toLowerCase();
    const hArea = `${it.area ?? ''} ${it.location_address ?? ''} ${it.found_location}`.toLowerCase();
    const hState = `${it.state ?? ''} ${it.location_address ?? ''}`.toLowerCase();
    const hCountry = `${it.country ?? ''} ${it.location_address ?? ''}`.toLowerCase();
    const hLandmark = `${it.landmark ?? ''} ${it.location_address ?? ''} ${it.found_location}`.toLowerCase();
    const hPin = `${it.pincode ?? ''} ${it.location_address ?? ''} ${it.found_location}`.toLowerCase();
    if (cityFilter && !hCity.includes(cityFilter)) return false;
    if (areaFilter && !hArea.includes(areaFilter)) return false;
    if (stateFilter && !hState.includes(stateFilter)) return false;
    if (countryFilter && !hCountry.includes(countryFilter)) return false;
    if (landmarkFilter && !hLandmark.includes(landmarkFilter)) return false;
    if (pinFilter && !hPin.includes(pinFilter)) return false;
    if (refCoords && radiusLimitKm !== null) {
      if (!it.hasCoordinates || it.distanceKm === null || it.distanceKm > radiusLimitKm) {
        return false;
      }
    }
    return true;
  });

  const total = needsInMemoryGeoPagination
    ? filtered.length
    : count ?? filtered.length;
  const items = needsInMemoryGeoPagination
    ? filtered.slice(from, to + 1)
    : filtered;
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

export const updateFoundItem = async (
  idInput: unknown,
  input: {
    status?: unknown;
    storageLocationId?: unknown;
  },
  actor: ProfileRow,
): Promise<FoundItemWithDetails> => {
  const id = assertValidUuid(idInput, 'found item ID');
  const updates: { status?: FoundItemStatus; storage_location_id?: string | null } = {};

  if (input.status !== undefined) {
    if (!isValidFoundItemStatus(input.status)) {
      throw new ApiError(400, 'Invalid found item status.');
    }
    updates.status = input.status;
  }

  if (input.storageLocationId !== undefined) {
    if (input.storageLocationId === null || input.storageLocationId === '') {
      updates.storage_location_id = null;
    } else {
      const locId = assertValidUuid(input.storageLocationId, 'storage location ID');
      await assertActiveStorageLocation(locId, actor);
      updates.storage_location_id = locId;
    }
  }

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, 'Provide status or storageLocationId to update.');
  }

  const adminClient = getSupabaseClient();
  const { data: existingFound, error: existingErr } = await adminClient
    .from('found_items')
    .select('id, logged_by')
    .eq('id', id)
    .maybeSingle();

  if (existingErr) {
    throw mapPostgresError(existingErr, 'Failed to check found item.');
  }

  if (!existingFound) {
    throw new ApiError(404, 'Found item not found.');
  }

  const demoScope = await getDemoProfileScope();
  const targetIsDemo = demoScope.idSet.has((existingFound as { logged_by: string }).logged_by);
  if (targetIsDemo !== isDemoActor(actor)) {
    throw new ApiError(
      403,
      'Access denied across demo sandbox boundary.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  const { data, error } = await adminClient
    .from('found_items')
    .update(updates)
    .eq('id', id)
    .select(FOUND_ITEM_SELECT)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, 'Failed to update found item.');
  }

  if (!data) {
    throw new ApiError(404, 'Found item not found.');
  }

  const updatedRow = data as unknown as Omit<FoundItemWithDetails, 'signed_image_urls'>;

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'STAFF_UPDATE_FOUND_ITEM',
    entityType: 'found_items',
    entityId: updatedRow.id,
    metadata: {
      status: updatedRow.status,
      storageLocationId: updatedRow.storage_location_id,
    },
  });

  const [enriched] = await attachSignedUrls([updatedRow]);
  await recomputeMatchesForFoundItem(updatedRow.id).catch(() => undefined);
  void broadcastPartitionOperationsUpdate(
    ['USER', 'STAFF', 'ADMIN'],
    { type: 'STATUS_UPDATED', entityType: 'found_items', entityId: updatedRow.id },
    { isDemo: isDemoActor(actor) },
  );
  return enriched;
};
