import { getSupabaseClient } from '../config/db';
import {
  LostItemRow,
  LostItemStatus,
  ProfileRow,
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
  isValidLostItemStatus,
  parsePaginationParams,
  sanitizePostgrestFilterTerm,
  validateOptionalIsoDateFilter,
  validateOptionalText,
  validatePastOrPresentIsoDate,
  validateRequiredText,
} from '../utils/validation';
import { recordAuditLog } from './auditService';
import { getDemoProfileScope, isDemoActor } from './demoService';
import {
  buildLocationColumnsForInsert,
  getPreferredLocation,
  isMissingSchemaColumnError,
  loadGeoMetadataMap,
  persistItemGeoSidecar,
  resolveRowGeoFields,
} from './locationService';
import { recomputeMatchesForLostItem } from './matchingService';
import { broadcastPartitionOperationsUpdate } from './notificationService';
import {
  cleanupUploadedMediaBatch,
  createSignedLostPhotoUrlMap,
  isMissingMetadataColumnError,
  LOST_ITEM_BUCKET,
  ResolvedMediaAsset,
  resolveMediaPresentation,
  uploadMediaBatch,
} from './storageService';

export interface LostItemWithDetails extends LostItemRow {
  reporter_profile: Pick<ProfileRow, 'id' | 'full_name' | 'email' | 'role'> | null;
  signed_image_urls: string[];
  thumbnail_urls?: string[];
  media_assets?: ResolvedMediaAsset[];
  hasCoordinates?: boolean;
  distanceKm?: number | null;
}

export interface ReportLostItemResult {
  item: LostItemWithDetails;
  deduplicated: boolean;
}

const LOST_ITEM_SELECT = `
  *,
  reporter_profile:profiles!lost_items_reporter_id_fkey (
    id,
    full_name,
    email,
    role
  )
`;

const inFlightLostRegistrations = new Map<string, Promise<ReportLostItemResult>>();

const attachSignedUrls = async (
  rows: Omit<LostItemWithDetails, 'signed_image_urls'>[],
): Promise<LostItemWithDetails[]> => {
  const allPaths = rows.flatMap((row) => row.image_urls ?? []);
  const [signedMap, geoMap] = await Promise.all([
    createSignedLostPhotoUrlMap(allPaths),
    loadGeoMetadataMap(
      'lost_items',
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

const findExistingLostItemById = async (
  itemId: string,
  reporterId: string,
): Promise<LostItemWithDetails | null> => {
  const adminClient = getSupabaseClient();
  const { data, error } = await adminClient
    .from('lost_items')
    .select(LOST_ITEM_SELECT)
    .eq('id', itemId)
    .eq('reporter_id', reporterId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, 'Failed to check existing lost item report.');
  }

  if (!data) {
    return null;
  }

  const [enriched] = await attachSignedUrls([
    data as unknown as Omit<LostItemWithDetails, 'signed_image_urls'>,
  ]);
  return enriched;
};

const executeReportLostItem = async (
  input: {
    title: unknown;
    category: unknown;
    description: unknown;
    brand?: unknown;
    color?: unknown;
    lostLocation: unknown;
    lostAt: unknown;
    distinctiveFeatures?: unknown;
    contactNote?: unknown;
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
): Promise<ReportLostItemResult> => {
  const title = validateRequiredText(input.title, 'Item name', 2, 150);
  const category = validateRequiredText(input.category, 'Category', 2, 60);
  const description = validateRequiredText(input.description, 'Detailed description', 5, 2000);
  const brand = validateOptionalText(input.brand, 'Brand', 80);
  const color = validateOptionalText(input.color, 'Color', 60);
  const lostLocation = validateRequiredText(input.lostLocation, 'Last seen location', 2, 200);
  const lostAt = validatePastOrPresentIsoDate(input.lostAt, 'Lost date and time');
  const distinctiveFeatures = validateOptionalText(
    input.distinctiveFeatures,
    'Additional identifying details',
    1000,
  );
  const contactNote = validateOptionalText(input.contactNote, 'Contact note', 250);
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

  if (deterministicItemId) {
    const existing = await findExistingLostItemById(deterministicItemId, actor.id);
    if (existing) {
      return { item: existing, deduplicated: true };
    }
  }

  const referenceCode = generateReferenceCode('LST');
  const uploaded =
    photoFiles.length > 0
      ? await uploadMediaBatch({
          domain: 'lost',
          files: photoFiles,
          referenceCode,
          ownerId: actor.id,
        })
      : { storedValues: [], metadataList: [] };

  const adminClient = getSupabaseClient();
  const basePayload = {
    ...(deterministicItemId ? { id: deterministicItemId } : {}),
    reporter_id: actor.id,
    reference_code: referenceCode,
    title,
    description,
    category,
    brand,
    color,
    distinctive_features: distinctiveFeatures,
    lost_location: lostLocation,
    lost_at: lostAt,
    image_urls: uploaded.storedValues,
    contact_note: contactNote,
    reward_offered: false,
    status: 'OPEN' as const,
  };

  const locationPayload = buildLocationColumnsForInsert(parsedGeo, true);
  let { data, error } = await adminClient
    .from('lost_items')
    .insert({
      ...basePayload,
      ...locationPayload,
      image_metadata: uploaded.metadataList,
    })
    .select(LOST_ITEM_SELECT)
    .single();

  if (error && (isMissingMetadataColumnError(error) || isMissingSchemaColumnError(error))) {
    const coreLocationPayload = buildLocationColumnsForInsert(parsedGeo, false);
    ({ data, error } = await adminClient
      .from('lost_items')
      .insert({
        ...basePayload,
        ...coreLocationPayload,
      })
      .select(LOST_ITEM_SELECT)
      .single());
  }

  if (error && isMissingSchemaColumnError(error)) {
    ({ data, error } = await adminClient
      .from('lost_items')
      .insert({
        ...basePayload,
        image_metadata: uploaded.metadataList,
      })
      .select(LOST_ITEM_SELECT)
      .single());

    if (error && isMissingMetadataColumnError(error)) {
      ({ data, error } = await adminClient
        .from('lost_items')
        .insert(basePayload)
        .select(LOST_ITEM_SELECT)
        .single());
    }
  }

  if (error || !data) {
    if (uploaded.storedValues.length > 0) {
      await cleanupUploadedMediaBatch(
        LOST_ITEM_BUCKET,
        uploaded.storedValues,
        uploaded.metadataList,
      );
    }

    if (error?.code === '23505' && deterministicItemId) {
      const existing = await findExistingLostItemById(deterministicItemId, actor.id);
      if (existing) {
        return { item: existing, deduplicated: true };
      }
    }

    throw mapPostgresError(error, 'Failed to submit lost item report.');
  }

  const createdRow = data as unknown as Omit<LostItemWithDetails, 'signed_image_urls'>;

  await persistItemGeoSidecar('lost_items', createdRow.id, actor, parsedGeo);

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'USER_REPORT_LOST_ITEM',
    entityType: 'lost_items',
    entityId: createdRow.id,
    metadata: {
      referenceCode: createdRow.reference_code,
      category: createdRow.category,
      photoCount: uploaded.storedValues.length,
      storageProviders: uploaded.metadataList.map((m) => m.provider),
      ...(idempotencyKey ? { idempotencyKey } : {}),
    },
  });

  const [enriched] = await attachSignedUrls([createdRow]);
  await recomputeMatchesForLostItem(createdRow.id).catch(() => undefined);
  void broadcastPartitionOperationsUpdate(
    ['STAFF', 'ADMIN'],
    { type: 'STATUS_UPDATED', entityType: 'lost_items', entityId: createdRow.id },
    { isDemo: isDemoActor(actor), includeUserId: actor.id },
  );
  return { item: enriched, deduplicated: false };
};

export const reportLostItem = async (
  input: {
    title: unknown;
    category: unknown;
    description: unknown;
    brand?: unknown;
    color?: unknown;
    lostLocation: unknown;
    lostAt: unknown;
    distinctiveFeatures?: unknown;
    contactNote?: unknown;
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
): Promise<ReportLostItemResult> => {
  const photoFiles = normalizePhotoFiles(photoInput);
  const idempotencyKey = parseOptionalIdempotencyKey(input.idempotencyKey);
  const deterministicItemId = idempotencyKey
    ? deriveDeterministicUuid('lost_item', actor.id, idempotencyKey)
    : null;
  const flightKey = idempotencyKey ? `${actor.id}:${idempotencyKey}` : null;

  if (flightKey) {
    const activePromise = inFlightLostRegistrations.get(flightKey);
    if (activePromise) {
      return activePromise;
    }
  }

  const runPromise = executeReportLostItem(
    input,
    idempotencyKey,
    deterministicItemId,
    photoFiles,
    actor,
  ).finally(() => {
    if (flightKey) {
      inFlightLostRegistrations.delete(flightKey);
    }
  });

  if (flightKey) {
    inFlightLostRegistrations.set(flightKey, runPromise);
  }

  return runPromise;
};

export const listLostItems = async (
  filters: {
    search?: unknown;
    category?: unknown;
    status?: unknown;
    scope?: unknown;
    city?: unknown;
    area?: unknown;
    state?: unknown;
    country?: unknown;
    landmark?: unknown;
    pincode?: unknown;
    lat?: unknown;
    lng?: unknown;
    radiusKm?: unknown;
  },
  actor: ProfileRow,
): Promise<LostItemWithDetails[]> => {
  const adminClient = getSupabaseClient();
  let query = adminClient
    .from('lost_items')
    .select(LOST_ITEM_SELECT)
    .order('created_at', { ascending: false });

  // USER role may only access their own reports; STAFF/ADMIN may inspect reports
  // strictly within their own demo/production partition unless scoped to mine.
  if (actor.role === 'USER' || filters.scope === 'mine') {
    query = query.eq('reporter_id', actor.id);
  } else {
    const demoActor = isDemoActor(actor);
    const demoScope = await getDemoProfileScope();
    if (demoActor) {
      if (demoScope.ids.length === 0) {
        return [];
      }
      query = query.in('reporter_id', demoScope.ids);
    } else if (demoScope.ids.length > 0) {
      query = query.not('reporter_id', 'in', `(${demoScope.ids.join(',')})`);
    }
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
    if (!isValidLostItemStatus(filters.status)) {
      throw new ApiError(400, 'Invalid lost item status filter.');
    }
    query = query.eq('status', filters.status);
  }

  if (typeof filters.search === 'string' && filters.search.trim()) {
    const term = sanitizePostgrestFilterTerm(filters.search);
    if (term) {
      query = query.or(
        `reference_code.ilike.%${term}%,title.ilike.%${term}%,description.ilike.%${term}%,brand.ilike.%${term}%,color.ilike.%${term}%,lost_location.ilike.%${term}%,distinctive_features.ilike.%${term}%`,
      );
    }
  }

  const { data, error } = await query;

  if (error) {
    throw mapPostgresError(error, 'Failed to load lost item reports.');
  }

  const rows = (data ?? []) as unknown as Omit<
    LostItemWithDetails,
    'signed_image_urls'
  >[];
  const refCoords = validateCoordinatePair(filters.lat, filters.lng, false);
  const hasRadiusLimit =
    filters.radiusKm !== undefined &&
    filters.radiusKm !== null &&
    String(filters.radiusKm).trim() !== '';
  const radiusLimitKm = hasRadiusLimit ? validateRadiusKm(filters.radiusKm, 10) : null;

  const enriched = (await attachSignedUrls(rows)).map((it) => ({
    ...it,
    distanceKm: refCoords
      ? haversineDistanceKm(refCoords.latitude, refCoords.longitude, it.latitude, it.longitude)
      : null,
  }));

  const cityFilter = typeof filters.city === 'string' ? filters.city.trim().toLowerCase() : '';
  const areaFilter = typeof filters.area === 'string' ? filters.area.trim().toLowerCase() : '';
  const stateFilter = typeof filters.state === 'string' ? filters.state.trim().toLowerCase() : '';
  const countryFilter = typeof filters.country === 'string' ? filters.country.trim().toLowerCase() : '';
  const landmarkFilter = typeof filters.landmark === 'string' ? filters.landmark.trim().toLowerCase() : '';
  const pinFilter = typeof filters.pincode === 'string' ? filters.pincode.trim().toLowerCase() : '';

  if (
    !cityFilter &&
    !areaFilter &&
    !stateFilter &&
    !countryFilter &&
    !landmarkFilter &&
    !pinFilter &&
    !(refCoords && radiusLimitKm !== null)
  ) {
    return enriched;
  }

  return enriched.filter((item) => {
    const hayCity = `${item.city ?? ''} ${item.location_address ?? ''} ${item.lost_location}`.toLowerCase();
    const hayArea = `${item.area ?? ''} ${item.location_address ?? ''} ${item.lost_location}`.toLowerCase();
    const hayState = `${item.state ?? ''} ${item.location_address ?? ''}`.toLowerCase();
    const hayCountry = `${item.country ?? ''} ${item.location_address ?? ''}`.toLowerCase();
    const hayLandmark = `${item.landmark ?? ''} ${item.location_address ?? ''} ${item.lost_location}`.toLowerCase();
    const hayPin = `${item.pincode ?? ''} ${item.location_address ?? ''} ${item.lost_location}`.toLowerCase();
    if (cityFilter && !hayCity.includes(cityFilter)) return false;
    if (areaFilter && !hayArea.includes(areaFilter)) return false;
    if (stateFilter && !hayState.includes(stateFilter)) return false;
    if (countryFilter && !hayCountry.includes(countryFilter)) return false;
    if (landmarkFilter && !hayLandmark.includes(landmarkFilter)) return false;
    if (pinFilter && !hayPin.includes(pinFilter)) return false;
    if (refCoords && radiusLimitKm !== null) {
      if (!item.hasCoordinates || item.distanceKm === null || item.distanceKm > radiusLimitKm) {
        return false;
      }
    }
    return true;
  });
};

export interface LostCatalogItem {
  id: string;
  reference_code: string;
  title: string;
  description: string;
  category: string;
  brand: string | null;
  color: string | null;
  lost_location: string;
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
  lost_at: string;
  status: LostItemStatus;
  created_at: string;
  signed_image_urls: string[];
  thumbnail_urls?: string[];
  media_assets?: ResolvedMediaAsset[];
  isOwnReport?: boolean;
}

export const searchLostCatalog = async (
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
  actor: ProfileRow,
): Promise<{
  items: LostCatalogItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> => {
  const adminClient = getSupabaseClient();
  const { page, limit, from, to } = parsePaginationParams(filters);
  const demoActor = isDemoActor(actor);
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
    !explicitCoords && wantPreferred ? await getPreferredLocation(actor) : null;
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
    filters.sortBy === 'lost_at' || filters.sortBy === 'title'
      ? filters.sortBy
      : 'created_at';
  const ascending = filters.sortOrder === 'asc';

  let query = adminClient
    .from('lost_items')
    .select(
      'id, reporter_id, reference_code, title, description, category, brand, color, lost_location, lost_at, status, created_at, image_urls',
      { count: 'exact' },
    )
    .order(sortCol, { ascending });

  query = needsInMemoryGeoPagination ? query.limit(200) : query.range(from, to);

  if (demoActor) {
    query = query.in('reporter_id', demoScope.ids);
  } else if (demoScope.ids.length > 0) {
    query = query.not('reporter_id', 'in', `(${demoScope.ids.join(',')})`);
  }

  if (filters.status !== undefined && filters.status !== '' && filters.status !== 'ALL') {
    if (!isValidLostItemStatus(filters.status)) {
      throw new ApiError(400, 'Invalid lost item status filter.');
    }
    if (filters.status === 'CANCELLED' || filters.status === 'CLOSED') {
      return {
        items: [],
        pagination: { page, limit, total: 0, totalPages: 1 },
      };
    }
    query = query.eq('status', filters.status);
  } else {
    query = query.in('status', ['OPEN', 'MATCHED', 'RECOVERED']);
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
    if (loc) query = query.ilike('lost_location', `%${loc}%`);
  }

  const dateFromIso = validateOptionalIsoDateFilter(filters.dateFrom, 'Start date');
  const dateToIso = validateOptionalIsoDateFilter(filters.dateTo, 'End date');
  if (dateFromIso) query = query.gte('lost_at', dateFromIso);
  if (dateToIso) query = query.lte('lost_at', dateToIso);

  if (typeof filters.search === 'string' && filters.search.trim()) {
    const term = sanitizePostgrestFilterTerm(filters.search);
    if (term) {
      // Notice distinctive_features, contact_note, reporter details are omitted from public catalog queries
      query = query.or(
        `reference_code.ilike.%${term}%,title.ilike.%${term}%,description.ilike.%${term}%,brand.ilike.%${term}%,color.ilike.%${term}%,lost_location.ilike.%${term}%`,
      );
    }
  }

  const { data, count, error } = await query;
  if (error) {
    throw mapPostgresError(error, 'Failed to search lost items catalog.');
  }

  const rawRows = (data ?? []) as Array<{
    id: string;
    reporter_id: string;
    reference_code: string;
    title: string;
    description: string;
    category: string;
    brand: string | null;
    color: string | null;
    lost_location: string;
    lost_at: string;
    status: LostItemStatus;
    created_at: string;
    image_urls: string[];
  }>;

  const [signedMap, geoMap] = await Promise.all([
    createSignedLostPhotoUrlMap(rawRows.flatMap((r) => r.image_urls ?? [])),
    loadGeoMetadataMap('lost_items', rawRows.map((r) => r.id)),
  ]);

  const allItems: LostCatalogItem[] = rawRows.map(
    ({ image_urls, reporter_id, ...rest }) => {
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
        isOwnReport: reporter_id === actor.id,
      };
    },
  );

  const filteredItems = allItems.filter((it) => {
    const hCity = `${it.city ?? ''} ${it.location_address ?? ''} ${it.lost_location}`.toLowerCase();
    const hArea = `${it.area ?? ''} ${it.location_address ?? ''} ${it.lost_location}`.toLowerCase();
    const hState = `${it.state ?? ''} ${it.location_address ?? ''}`.toLowerCase();
    const hCountry = `${it.country ?? ''} ${it.location_address ?? ''}`.toLowerCase();
    const hLandmark = `${it.landmark ?? ''} ${it.location_address ?? ''} ${it.lost_location}`.toLowerCase();
    const hPin = `${it.pincode ?? ''} ${it.location_address ?? ''} ${it.lost_location}`.toLowerCase();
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
      return new Date(b.lost_at).getTime() - new Date(a.lost_at).getTime();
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

export const getLostItemById = async (
  idInput: unknown,
  actor: ProfileRow,
): Promise<LostItemWithDetails> => {
  const id = assertValidUuid(idInput, 'lost item report ID');
  const adminClient = getSupabaseClient();

  const { data, error } = await adminClient
    .from('lost_items')
    .select(LOST_ITEM_SELECT)
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, 'Failed to load lost item report.');
  }

  if (!data) {
    throw new ApiError(404, 'Lost item report not found.', 'LOST_ITEM_NOT_FOUND');
  }

  const row = data as unknown as Omit<LostItemWithDetails, 'signed_image_urls'>;

  if (actor.role === 'USER' && row.reporter_id !== actor.id) {
    throw new ApiError(
      403,
      'Access denied. You cannot view another user\'s private lost item report.',
      'FORBIDDEN_REPORT_ACCESS',
    );
  }

  const demoScope = await getDemoProfileScope();
  if (demoScope.idSet.has(row.reporter_id) !== isDemoActor(actor)) {
    throw new ApiError(
      403,
      'Access denied across demo sandbox boundary.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  const [enriched] = await attachSignedUrls([row]);
  return enriched;
};

export const updateLostItem = async (
  idInput: unknown,
  input: {
    status?: unknown;
    title?: unknown;
    description?: unknown;
    lostLocation?: unknown;
    brand?: unknown;
    color?: unknown;
    distinctiveFeatures?: unknown;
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
  actor: ProfileRow,
): Promise<LostItemWithDetails> => {
  const id = assertValidUuid(idInput, 'lost item report ID');
  const adminClient = getSupabaseClient();

  const { data: existingData, error: findErr } = await adminClient
    .from('lost_items')
    .select('id, reporter_id, status')
    .eq('id', id)
    .maybeSingle();

  if (findErr) {
    throw mapPostgresError(findErr, 'Failed to verify lost item report.');
  }

  if (!existingData) {
    throw new ApiError(404, 'Lost item report not found.', 'LOST_ITEM_NOT_FOUND');
  }

  const existing = existingData as Pick<LostItemRow, 'id' | 'reporter_id' | 'status'>;

  if (actor.role === 'USER' && existing.reporter_id !== actor.id) {
    throw new ApiError(
      403,
      'Access denied. You cannot modify another user\'s lost item report.',
      'FORBIDDEN_REPORT_ACCESS',
    );
  }

  const demoScope = await getDemoProfileScope();
  if (demoScope.idSet.has(existing.reporter_id) !== isDemoActor(actor)) {
    throw new ApiError(
      403,
      'Access denied across demo sandbox boundary.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  const updates: {
    status?: LostItemStatus;
    title?: string;
    description?: string;
    lost_location?: string;
    brand?: string | null;
    color?: string | null;
    distinctive_features?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    location_address?: string | null;
    city?: string | null;
    area?: string | null;
    state?: string | null;
    country?: string | null;
    landmark?: string | null;
    pincode?: string | null;
    location_source?: string | null;
  } = {};

  if (input.status !== undefined) {
    if (!isValidLostItemStatus(input.status)) {
      throw new ApiError(400, 'Invalid lost item status.');
    }

    if (actor.role === 'USER') {
      if (existing.status !== 'OPEN' && existing.status !== 'MATCHED') {
        throw new ApiError(
          400,
          'Only OPEN or MATCHED reports can be cancelled.',
          'INVALID_STATUS_TRANSITION',
        );
      }
      if (input.status !== 'CANCELLED' && input.status !== existing.status) {
        throw new ApiError(
          403,
          'Users may only cancel their own active reports. Match and recovery statuses are updated by staff.',
          'FORBIDDEN_STATUS_TRANSITION',
        );
      }
    }

    updates.status = input.status;
  }

  if (input.title !== undefined) {
    updates.title = validateRequiredText(input.title, 'Item name', 2, 150);
  }
  if (input.description !== undefined) {
    updates.description = validateRequiredText(input.description, 'Detailed description', 5, 2000);
  }
  if (input.lostLocation !== undefined) {
    updates.lost_location = validateRequiredText(input.lostLocation, 'Last seen location', 2, 200);
  }
  if (input.brand !== undefined) {
    updates.brand = validateOptionalText(input.brand, 'Brand', 80);
  }
  if (input.color !== undefined) {
    updates.color = validateOptionalText(input.color, 'Color', 60);
  }
  if (input.distinctiveFeatures !== undefined) {
    updates.distinctive_features = validateOptionalText(
      input.distinctiveFeatures,
      'Additional identifying details',
      1000,
    );
  }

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

  if (parsedGeo.providedAnyCoordinate) {
    updates.latitude = parsedGeo.latitude;
    updates.longitude = parsedGeo.longitude;
    updates.location_source = parsedGeo.locationSource;
  }
  if (parsedGeo.providedAddressFields) {
    updates.location_address = parsedGeo.locationAddress;
    updates.city = parsedGeo.city;
    updates.area = parsedGeo.area;
    updates.state = parsedGeo.state;
    updates.country = parsedGeo.country;
    updates.landmark = parsedGeo.landmark;
    updates.pincode = parsedGeo.pincode;
  }

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, 'Provide at least one field to update.');
  }

  let { data: updatedData, error: updateErr } = await adminClient
    .from('lost_items')
    .update(updates)
    .eq('id', id)
    .select(LOST_ITEM_SELECT)
    .single();

  if (updateErr && isMissingSchemaColumnError(updateErr)) {
    const coreUpdates = { ...updates };
    delete coreUpdates.latitude;
    delete coreUpdates.longitude;
    delete coreUpdates.location_address;
    delete coreUpdates.city;
    delete coreUpdates.area;
    delete coreUpdates.state;
    delete coreUpdates.country;
    delete coreUpdates.landmark;
    delete coreUpdates.pincode;
    delete coreUpdates.location_source;

    if (Object.keys(coreUpdates).length > 0) {
      ({ data: updatedData, error: updateErr } = await adminClient
        .from('lost_items')
        .update(coreUpdates)
        .eq('id', id)
        .select(LOST_ITEM_SELECT)
        .single());
    } else {
      ({ data: updatedData, error: updateErr } = await adminClient
        .from('lost_items')
        .select(LOST_ITEM_SELECT)
        .eq('id', id)
        .single());
    }
  }

  if (updateErr || !updatedData) {
    throw mapPostgresError(updateErr, 'Failed to update lost item report.');
  }

  const updatedRow = updatedData as unknown as Omit<LostItemWithDetails, 'signed_image_urls'>;

  await persistItemGeoSidecar('lost_items', updatedRow.id, actor, parsedGeo);

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: actor.role === 'USER' ? 'USER_UPDATE_LOST_ITEM' : 'STAFF_UPDATE_LOST_ITEM',
    entityType: 'lost_items',
    entityId: updatedRow.id,
    metadata: {
      status: updatedRow.status,
      updatedFields: Object.keys(updates),
    },
  });

  const [enriched] = await attachSignedUrls([updatedRow]);
  if (updatedRow.status === 'OPEN' || updatedRow.status === 'MATCHED') {
    await recomputeMatchesForLostItem(updatedRow.id).catch(() => undefined);
  }
  return enriched;
};
