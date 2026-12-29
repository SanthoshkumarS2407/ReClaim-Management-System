import { getSupabaseClient } from '../config/db';
import {
  FoundItemStatus,
  LostItemStatus,
  ProfileRow,
} from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import {
  haversineDistanceKm,
  validateCoordinatePair,
  validateRadiusKm,
} from '../utils/geo';
import { mapPostgresError } from '../utils/supabaseErrors';
import { assertValidUuid, parsePaginationParams } from '../utils/validation';
import { getDemoProfileScope, isDemoActor } from './demoService';
import { FoundCatalogDetailResult, getFoundCatalogItemDetail } from './foundItemService';
import {
  getPreferredLocation,
  loadGeoMetadataMap,
  PreferredUserLocation,
  resolveRowGeoFields,
} from './locationService';
import {
  createSignedLostPhotoUrlMap,
  createSignedPhotoUrlMap,
  ResolvedMediaAsset,
  resolveMediaPresentation,
} from './storageService';

export type DiscoveryItemType = 'LOST' | 'FOUND';
export type DiscoveryTypeFilter = 'ALL' | DiscoveryItemType;
export type DiscoverySortBy = 'nearest' | 'newest' | 'relevant';

export interface NearbyDiscoveryItem {
  id: string;
  itemType: DiscoveryItemType;
  reference_code: string;
  title: string;
  description: string;
  category: string;
  brand: string | null;
  color: string | null;
  locationLabel: string;
  location_address: string | null;
  city: string | null;
  area: string | null;
  state: string | null;
  country: string | null;
  landmark: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  hasCoordinates: boolean;
  locationUnavailable: boolean;
  locationStatus: 'LOCATED' | 'LOCATION_UNAVAILABLE';
  distanceKm: number | null;
  relevanceScore: number;
  occurredAt: string;
  created_at: string;
  status: FoundItemStatus | LostItemStatus;
  signed_image_urls: string[];
  thumbnail_urls: string[];
  media_assets: ResolvedMediaAsset[];
  isOwnReport?: boolean;
}

export interface NearbyDiscoveryResponse {
  items: NearbyDiscoveryItem[];
  mapMarkers: NearbyDiscoveryItem[];
  locationUnavailableItems: NearbyDiscoveryItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  referencePoint: {
    latitude: number;
    longitude: number;
    radiusKm: number;
    source: 'QUERY' | 'PREFERRED';
    address?: string;
    city?: string | null;
    area?: string | null;
    pincode?: string | null;
  } | null;
  preferredLocation: PreferredUserLocation | null;
  counts: {
    foundCount: number;
    lostCount: number;
    locatedCount: number;
    unavailableCount: number;
  };
}

const matchesTextFilter = (haystackParts: Array<string | null | undefined>, needle: string): boolean => {
  const n = needle.trim().toLowerCase();
  if (!n) return true;
  return haystackParts.some((p) => p && p.toLowerCase().includes(n));
};

const computeDiscoveryRelevance = (
  item: {
    title: string;
    description: string;
    category: string;
    brand: string | null;
    color: string | null;
    locationLabel: string;
    city: string | null;
    area: string | null;
    pincode: string | null;
    occurredAt: string;
    distanceKm: number | null;
    hasCoordinates: boolean;
  },
  query: {
    search: string;
    category: string;
    city: string;
    area: string;
    pincode: string;
    radiusKm: number;
  },
): number => {
  let score = 0.25;

  const terms = query.search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  if (terms.length > 0) {
    const combined = [
      item.title,
      item.description,
      item.brand,
      item.color,
      item.category,
      item.locationLabel,
      item.city,
      item.area,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    const hits = terms.filter((t) => combined.includes(t)).length;
    score += 0.45 * (hits / terms.length);
  }

  if (
    query.category &&
    query.category !== 'ALL' &&
    item.category.toLowerCase() === query.category.toLowerCase()
  ) {
    score += 0.15;
  }

  if (item.hasCoordinates && item.distanceKm !== null) {
    const distFactor = Math.max(0, 1 - item.distanceKm / Math.max(query.radiusKm, 1));
    score += 0.2 * distFactor;
  }

  const ageDays = Math.max(
    0,
    (Date.now() - new Date(item.occurredAt).getTime()) / (1000 * 60 * 60 * 24),
  );
  if (Number.isFinite(ageDays)) {
    score += 0.1 * Math.max(0, 1 - ageDays / 45);
  }

  return Math.round(Math.min(1, score) * 1000) / 1000;
};

export const searchNearbyDiscovery = async (
  filters: {
    type?: unknown;
    lat?: unknown;
    lng?: unknown;
    latitude?: unknown;
    longitude?: unknown;
    radiusKm?: unknown;
    search?: unknown;
    category?: unknown;
    city?: unknown;
    area?: unknown;
    pincode?: unknown;
    sortBy?: unknown;
    usePreferred?: unknown;
    includeUnavailable?: unknown;
    page?: unknown;
    limit?: unknown;
  },
  actor: ProfileRow,
): Promise<NearbyDiscoveryResponse> => {
  const adminClient = getSupabaseClient();
  const { page, limit, from, to } = parsePaginationParams(filters);
  const demoActor = isDemoActor(actor);
  const demoScope = await getDemoProfileScope();

  const rawType = typeof filters.type === 'string' ? filters.type.trim().toUpperCase() : 'ALL';
  if (rawType !== 'ALL' && rawType !== 'LOST' && rawType !== 'FOUND') {
    throw new ApiError(400, 'Type filter must be ALL, LOST, or FOUND.');
  }
  const typeFilter = rawType as DiscoveryTypeFilter;

  const sortRaw =
    typeof filters.sortBy === 'string' ? filters.sortBy.trim().toLowerCase() : 'nearest';
  const sortBy: DiscoverySortBy =
    sortRaw === 'newest' || sortRaw === 'relevant' || sortRaw === 'nearest'
      ? sortRaw
      : 'nearest';

  const explicitCoords = validateCoordinatePair(
    filters.lat ?? filters.latitude,
    filters.lng ?? filters.longitude,
    false,
  );
  const preferredLocation = await getPreferredLocation(actor);
  const usePreferredFallback = filters.usePreferred !== 'false';
  const radiusKm = validateRadiusKm(
    filters.radiusKm,
    preferredLocation?.radiusKm ?? 10,
  );

  const referencePoint: NearbyDiscoveryResponse['referencePoint'] = explicitCoords
    ? {
        latitude: explicitCoords.latitude,
        longitude: explicitCoords.longitude,
        radiusKm,
        source: 'QUERY',
      }
    : usePreferredFallback && preferredLocation
      ? {
          latitude: preferredLocation.latitude,
          longitude: preferredLocation.longitude,
          radiusKm,
          source: 'PREFERRED',
          address: preferredLocation.address,
          city: preferredLocation.city,
          area: preferredLocation.area,
          pincode: preferredLocation.pincode,
        }
      : null;

  if (demoActor && demoScope.ids.length === 0) {
    return {
      items: [],
      mapMarkers: [],
      locationUnavailableItems: [],
      pagination: { page, limit, total: 0, totalPages: 1 },
      referencePoint,
      preferredLocation,
      counts: { foundCount: 0, lostCount: 0, locatedCount: 0, unavailableCount: 0 },
    };
  }

  const searchStr = typeof filters.search === 'string' ? filters.search.trim() : '';
  const categoryStr =
    typeof filters.category === 'string' && filters.category.trim() !== 'ALL'
      ? filters.category.trim()
      : '';
  const cityStr = typeof filters.city === 'string' ? filters.city.trim() : '';
  const areaStr = typeof filters.area === 'string' ? filters.area.trim() : '';
  const pincodeStr = typeof filters.pincode === 'string' ? filters.pincode.trim() : '';

  const applyDemoFilter = <
    Q extends {
      in: (col: string, vals: readonly string[]) => Q;
      not: (col: string, op: string, val: string) => Q;
    },
  >(
    q: Q,
    ownerCol: string,
  ): Q => {
    if (demoActor) {
      return q.in(ownerCol, demoScope.ids);
    }
    if (demoScope.ids.length > 0) {
      return q.not(ownerCol, 'in', `(${demoScope.ids.join(',')})`);
    }
    return q;
  };

  let foundRows: Array<Record<string, unknown>> = [];
  let lostRows: Array<Record<string, unknown>> = [];

  if (typeFilter === 'ALL' || typeFilter === 'FOUND') {
    let fQuery = adminClient
      .from('found_items')
      .select('*')
      .in('status', ['AVAILABLE', 'MATCHED', 'CLAIMED'])
      .order('found_at', { ascending: false })
      .limit(200);
    fQuery = applyDemoFilter(fQuery, 'logged_by');
    if (categoryStr) fQuery = fQuery.eq('category', categoryStr);
    const { data, error } = await fQuery;
    if (error) {
      throw mapPostgresError(error, 'Failed to load found items for discovery.');
    }
    foundRows = (data ?? []) as Array<Record<string, unknown>>;
  }

  if (typeFilter === 'ALL' || typeFilter === 'LOST') {
    let lQuery = adminClient
      .from('lost_items')
      .select('*')
      .in('status', ['OPEN', 'MATCHED'])
      .order('lost_at', { ascending: false })
      .limit(200);
    lQuery = applyDemoFilter(lQuery, 'reporter_id');
    if (categoryStr) lQuery = lQuery.eq('category', categoryStr);
    const { data, error } = await lQuery;
    if (error) {
      throw mapPostgresError(error, 'Failed to load lost items for discovery.');
    }
    lostRows = (data ?? []) as Array<Record<string, unknown>>;
  }

  const foundIds = foundRows.map((r) => String(r.id));
  const lostIds = lostRows.map((r) => String(r.id));
  const [foundGeoMap, lostGeoMap, foundSignedMap, lostSignedMap] = await Promise.all([
    loadGeoMetadataMap('found_items', foundIds),
    loadGeoMetadataMap('lost_items', lostIds),
    createSignedPhotoUrlMap(
      foundRows.flatMap((r) => ((r.image_urls as string[] | undefined) ?? [])),
    ),
    createSignedLostPhotoUrlMap(
      lostRows.flatMap((r) => ((r.image_urls as string[] | undefined) ?? [])),
    ),
  ]);

  const combined: NearbyDiscoveryItem[] = [];

  for (const r of foundRows) {
    const id = String(r.id);
    const geo = resolveRowGeoFields(r as { id: string }, foundGeoMap);
    const locationLabel = String(r.found_location ?? '');
    const title = String(r.title ?? '');
    const description = String(r.description ?? '');
    const brand = (r.brand as string | null) ?? null;
    const color = (r.color as string | null) ?? null;
    const category = String(r.category ?? '');
    const refCode = String(r.reference_code ?? '');

    if (
      !matchesTextFilter(
        [
          title,
          description,
          brand,
          color,
          category,
          refCode,
          locationLabel,
          geo.city,
          geo.area,
          geo.state,
          geo.landmark,
          geo.pincode,
        ],
        searchStr,
      ) ||
      !matchesTextFilter([geo.city, geo.location_address, locationLabel], cityStr) ||
      !matchesTextFilter([geo.area, geo.landmark, geo.location_address, locationLabel], areaStr) ||
      !matchesTextFilter([geo.pincode, geo.location_address, locationLabel], pincodeStr)
    ) {
      continue;
    }

    const media = resolveMediaPresentation(
      (r.image_urls as string[] | undefined) ?? [],
      foundSignedMap,
      r.image_metadata as undefined,
    );

    const distanceKm = referencePoint
      ? haversineDistanceKm(
          referencePoint.latitude,
          referencePoint.longitude,
          geo.latitude,
          geo.longitude,
        )
      : null;

    const occurredAt = String(r.found_at);
    combined.push({
      id,
      itemType: 'FOUND',
      reference_code: refCode,
      title,
      description,
      category,
      brand,
      color,
      locationLabel,
      location_address: geo.location_address,
      city: geo.city,
      area: geo.area,
      state: geo.state,
      country: geo.country,
      landmark: geo.landmark,
      pincode: geo.pincode,
      latitude: geo.latitude,
      longitude: geo.longitude,
      hasCoordinates: geo.hasCoordinates,
      locationUnavailable: !geo.hasCoordinates,
      locationStatus: geo.hasCoordinates ? 'LOCATED' : 'LOCATION_UNAVAILABLE',
      distanceKm,
      relevanceScore: computeDiscoveryRelevance(
        {
          title,
          description,
          category,
          brand,
          color,
          locationLabel,
          city: geo.city,
          area: geo.area,
          pincode: geo.pincode,
          occurredAt,
          distanceKm,
          hasCoordinates: geo.hasCoordinates,
        },
        {
          search: searchStr,
          category: categoryStr,
          city: cityStr,
          area: areaStr,
          pincode: pincodeStr,
          radiusKm,
        },
      ),
      occurredAt,
      created_at: String(r.created_at),
      status: r.status as FoundItemStatus,
      signed_image_urls: media.signedUrls,
      thumbnail_urls: media.thumbnailUrls,
      media_assets: media.mediaAssets,
    });
  }

  for (const r of lostRows) {
    const id = String(r.id);
    const geo = resolveRowGeoFields(r as { id: string }, lostGeoMap);
    const locationLabel = String(r.lost_location ?? '');
    const title = String(r.title ?? '');
    const description = String(r.description ?? '');
    const brand = (r.brand as string | null) ?? null;
    const color = (r.color as string | null) ?? null;
    const category = String(r.category ?? '');
    const refCode = String(r.reference_code ?? '');

    if (
      !matchesTextFilter(
        [
          title,
          description,
          brand,
          color,
          category,
          refCode,
          locationLabel,
          geo.city,
          geo.area,
          geo.state,
          geo.landmark,
          geo.pincode,
        ],
        searchStr,
      ) ||
      !matchesTextFilter([geo.city, geo.location_address, locationLabel], cityStr) ||
      !matchesTextFilter([geo.area, geo.landmark, geo.location_address, locationLabel], areaStr) ||
      !matchesTextFilter([geo.pincode, geo.location_address, locationLabel], pincodeStr)
    ) {
      continue;
    }

    const media = resolveMediaPresentation(
      (r.image_urls as string[] | undefined) ?? [],
      lostSignedMap,
      r.image_metadata as undefined,
    );

    const distanceKm = referencePoint
      ? haversineDistanceKm(
          referencePoint.latitude,
          referencePoint.longitude,
          geo.latitude,
          geo.longitude,
        )
      : null;

    const occurredAt = String(r.lost_at);
    // Notice: private reporter_id, reporter_profile, distinctive_features, and contact_note
    // are intentionally omitted from discovery cards.
    combined.push({
      id,
      itemType: 'LOST',
      reference_code: refCode,
      title,
      description,
      category,
      brand,
      color,
      locationLabel,
      location_address: geo.location_address,
      city: geo.city,
      area: geo.area,
      state: geo.state,
      country: geo.country,
      landmark: geo.landmark,
      pincode: geo.pincode,
      latitude: geo.latitude,
      longitude: geo.longitude,
      hasCoordinates: geo.hasCoordinates,
      locationUnavailable: !geo.hasCoordinates,
      locationStatus: geo.hasCoordinates ? 'LOCATED' : 'LOCATION_UNAVAILABLE',
      distanceKm,
      relevanceScore: computeDiscoveryRelevance(
        {
          title,
          description,
          category,
          brand,
          color,
          locationLabel,
          city: geo.city,
          area: geo.area,
          pincode: geo.pincode,
          occurredAt,
          distanceKm,
          hasCoordinates: geo.hasCoordinates,
        },
        {
          search: searchStr,
          category: categoryStr,
          city: cityStr,
          area: areaStr,
          pincode: pincodeStr,
          radiusKm,
        },
      ),
      occurredAt,
      created_at: String(r.created_at),
      status: r.status as LostItemStatus,
      signed_image_urls: media.signedUrls,
      thumbnail_urls: media.thumbnailUrls,
      media_assets: media.mediaAssets,
      isOwnReport: String(r.reporter_id) === actor.id,
    });
  }

  let locatedItems: NearbyDiscoveryItem[];
  let locationUnavailableItems: NearbyDiscoveryItem[];

  if (referencePoint) {
    locatedItems = combined.filter(
      (item) =>
        item.hasCoordinates &&
        item.distanceKm !== null &&
        item.distanceKm <= radiusKm,
    );
    locationUnavailableItems = combined.filter((item) => !item.hasCoordinates);
  } else {
    locatedItems = combined.filter((item) => item.hasCoordinates);
    locationUnavailableItems = combined.filter((item) => !item.hasCoordinates);
  }

  const comparator = (a: NearbyDiscoveryItem, b: NearbyDiscoveryItem): number => {
    if (sortBy === 'nearest' && referencePoint) {
      if (a.distanceKm !== null && b.distanceKm !== null) {
        if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
      } else if (a.distanceKm !== null) {
        return -1;
      } else if (b.distanceKm !== null) {
        return 1;
      }
    }
    if (sortBy === 'relevant') {
      if (a.relevanceScore !== b.relevanceScore) {
        return b.relevanceScore - a.relevanceScore;
      }
    }
    return new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime();
  };

  locatedItems.sort(comparator);
  locationUnavailableItems.sort(
    (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
  );

  // If no reference point is selected yet, include unlocated records inside main results
  // clearly marked as LOCATION_UNAVAILABLE unless caller opts out.
  const includeUnavailableInMain =
    !referencePoint && filters.includeUnavailable !== 'false';
  const mainPool = includeUnavailableInMain
    ? [...locatedItems, ...locationUnavailableItems]
    : locatedItems;

  const total = mainPool.length;
  const pagedItems = mainPool.slice(from, to + 1);
  const mapMarkers = locatedItems.slice(0, 150);

  return {
    items: pagedItems,
    mapMarkers,
    locationUnavailableItems,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    referencePoint,
    preferredLocation,
    counts: {
      foundCount: mainPool.filter((i) => i.itemType === 'FOUND').length,
      lostCount: mainPool.filter((i) => i.itemType === 'LOST').length,
      locatedCount: locatedItems.length,
      unavailableCount: locationUnavailableItems.length,
    },
  };
};

export interface DiscoveryLostDetailResult {
  itemType: 'LOST';
  item: {
    id: string;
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
    latitude: number | null;
    longitude: number | null;
    location_address: string | null;
    city: string | null;
    area: string | null;
    state: string | null;
    country: string | null;
    landmark: string | null;
    pincode: string | null;
    hasCoordinates: boolean;
    signed_image_urls: string[];
    thumbnail_urls: string[];
    media_assets: ResolvedMediaAsset[];
    isOwnReport: boolean;
    distinctive_features?: string | null;
    contact_note?: string | null;
    reporter_profile?: {
      full_name: string;
      email: string;
      role: string;
    } | null;
  };
}

export type DiscoveryDetailResult =
  | (FoundCatalogDetailResult & {
      itemType: 'FOUND';
      geo: {
        latitude: number | null;
        longitude: number | null;
        location_address: string | null;
        city: string | null;
        area: string | null;
        state: string | null;
        country: string | null;
        landmark: string | null;
        pincode: string | null;
        hasCoordinates: boolean;
      };
    })
  | DiscoveryLostDetailResult;

export const getSanitizedDiscoveryItemDetail = async (
  rawType: unknown,
  itemIdInput: unknown,
  actor: ProfileRow,
): Promise<DiscoveryDetailResult> => {
  const itemType = String(rawType ?? '').trim().toUpperCase();
  const id = assertValidUuid(itemIdInput, 'item ID');

  if (itemType === 'FOUND') {
    const foundDetail = await getFoundCatalogItemDetail(id, actor);
    const adminClient = getSupabaseClient();
    const [{ data: rawRow }, geoMap] = await Promise.all([
      adminClient.from('found_items').select('*').eq('id', id).maybeSingle(),
      loadGeoMetadataMap('found_items', [id]),
    ]);
    const geo = resolveRowGeoFields(
      (rawRow as { id: string } | null) ?? { id },
      geoMap,
    );
    return {
      itemType: 'FOUND',
      ...foundDetail,
      geo: {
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
      },
    };
  }

  if (itemType !== 'LOST') {
    throw new ApiError(400, 'Item type must be FOUND or LOST.');
  }

  const adminClient = getSupabaseClient();
  const { data: rowData, error } = await adminClient
    .from('lost_items')
    .select(
      `
      *,
      reporter_profile:profiles!lost_items_reporter_id_fkey (
        id,
        full_name,
        email,
        role
      )
    `,
    )
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, 'Failed to load lost item details.');
  }
  if (!rowData) {
    throw new ApiError(404, 'Lost item report not found.');
  }

  const row = rowData as unknown as {
    id: string;
    reporter_id: string;
    reference_code: string;
    title: string;
    description: string;
    category: string;
    brand: string | null;
    color: string | null;
    distinctive_features: string | null;
    contact_note: string | null;
    lost_location: string;
    lost_at: string;
    status: LostItemStatus;
    created_at: string;
    image_urls: string[];
    image_metadata?: unknown;
    reporter_profile: {
      id: string;
      full_name: string;
      email: string;
      role: string;
    } | null;
  };

  const demoActor = isDemoActor(actor);
  const demoScope = await getDemoProfileScope();
  if (demoScope.idSet.has(row.reporter_id) !== demoActor) {
    throw new ApiError(
      403,
      'Access denied across demo sandbox boundary.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  const isOwnReport = row.reporter_id === actor.id;
  const isPrivileged = actor.role === 'STAFF' || actor.role === 'ADMIN';

  if (
    !isOwnReport &&
    !isPrivileged &&
    (row.status === 'CANCELLED' || row.status === 'CLOSED')
  ) {
    throw new ApiError(404, 'Lost item report not found.');
  }

  const [geoMap, signedMap] = await Promise.all([
    loadGeoMetadataMap('lost_items', [row.id]),
    createSignedLostPhotoUrlMap(row.image_urls ?? []),
  ]);

  const geo = resolveRowGeoFields(row, geoMap);
  const media = resolveMediaPresentation(
    row.image_urls ?? [],
    signedMap,
    row.image_metadata as undefined,
  );

  return {
    itemType: 'LOST',
    item: {
      id: row.id,
      reference_code: row.reference_code,
      title: row.title,
      description: row.description,
      category: row.category,
      brand: row.brand,
      color: row.color,
      lost_location: row.lost_location,
      lost_at: row.lost_at,
      status: row.status,
      created_at: row.created_at,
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
      signed_image_urls: media.signedUrls,
      thumbnail_urls: media.thumbnailUrls,
      media_assets: media.mediaAssets,
      isOwnReport,
      ...(isOwnReport || isPrivileged
        ? {
            distinctive_features: row.distinctive_features,
            contact_note: row.contact_note,
            reporter_profile: row.reporter_profile
              ? {
                  full_name: row.reporter_profile.full_name,
                  email: row.reporter_profile.email,
                  role: row.reporter_profile.role,
                }
              : null,
          }
        : {}),
    },
  };
};
