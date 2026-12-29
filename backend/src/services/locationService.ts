import { getSupabaseClient } from '../config/db';
import { ProfileRow } from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import {
  LocationSource,
  ParsedLocationInput,
  parseLocationFieldsFromInput,
  validateCoordinatePair,
  validateRadiusKm,
} from '../utils/geo';
import { logger } from '../utils/logger';
import { mapPostgresError } from '../utils/supabaseErrors';

export interface GeocodedPlace {
  displayName: string;
  address: string;
  city: string | null;
  area: string | null;
  street: string | null;
  landmark: string | null;
  state: string | null;
  pincode: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
  fallback?: boolean;
}

export interface PreferredUserLocation {
  latitude: number;
  longitude: number;
  address: string;
  city: string | null;
  area: string | null;
  state: string | null;
  country: string | null;
  landmark: string | null;
  pincode: string | null;
  radiusKm: number;
  updatedAt: string;
}

export interface StoredItemGeoMetadata {
  latitude: number | null;
  longitude: number | null;
  location_address: string | null;
  city: string | null;
  area: string | null;
  state: string | null;
  country: string | null;
  landmark: string | null;
  pincode: string | null;
  location_source: string | null;
}

const GEO_CACHE_TTL_MS = 5 * 60 * 1000;
const forwardCache = new Map<string, { expiresAt: number; data: GeocodedPlace[] }>();
const reverseCache = new Map<string, { expiresAt: number; data: GeocodedPlace }>();

export const isMissingSchemaColumnError = (
  error: { code?: string; message?: string } | null | undefined,
): boolean => {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('column') && msg.includes('does not exist')) ||
    msg.includes('schema cache')
  );
};

interface NominatimAddress {
  amenity?: string;
  attraction?: string;
  building?: string;
  public_building?: string;
  tourism?: string;
  leisure?: string;
  shop?: string;
  road?: string;
  pedestrian?: string;
  street?: string;
  neighbourhood?: string;
  suburb?: string;
  quarter?: string;
  city_district?: string;
  locality?: string;
  town?: string;
  city?: string;
  village?: string;
  county?: string;
  state_district?: string;
  state?: string;
  postcode?: string;
  country?: string;
}

interface NominatimResult {
  name?: string;
  lat: string;
  lon: string;
  display_name?: string;
  address?: NominatimAddress;
}

const mapNominatimResult = (item: NominatimResult): GeocodedPlace | null => {
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  const addr = item.address ?? {};
  const street = addr.road || addr.pedestrian || addr.street || null;
  const area =
    addr.suburb ||
    addr.neighbourhood ||
    addr.quarter ||
    addr.locality ||
    addr.city_district ||
    street ||
    null;
  const city =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.state_district ||
    addr.county ||
    addr.state ||
    null;
  const state = addr.state || null;
  const pincode = addr.postcode || null;
  const country = addr.country || null;
  const candidateLandmark =
    addr.amenity ||
    addr.attraction ||
    addr.public_building ||
    addr.building ||
    addr.tourism ||
    addr.leisure ||
    addr.shop ||
    (item.name && item.name !== street && item.name !== city && item.name !== area
      ? item.name
      : null);
  const landmark = candidateLandmark || null;
  const displayName =
    item.display_name ||
    [street, area, city, state, pincode].filter(Boolean).join(', ') ||
    `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

  const conciseParts = [street, area, city, state, pincode].filter(Boolean);
  const address =
    conciseParts.length > 0 ? conciseParts.join(', ') : displayName;

  return {
    displayName,
    address,
    city,
    area,
    street,
    landmark,
    state,
    pincode,
    country,
    latitude: Math.round(lat * 1_000_000) / 1_000_000,
    longitude: Math.round(lng * 1_000_000) / 1_000_000,
  };
};

export const searchGeocodeAddresses = async (
  rawQuery: unknown,
): Promise<GeocodedPlace[]> => {
  if (typeof rawQuery !== 'string' || rawQuery.trim().length < 2) {
    throw new ApiError(400, 'Enter at least 2 characters to search a location.');
  }

  const query = rawQuery.trim().slice(0, 160);
  const cacheKey = query.toLowerCase();
  const cached = forwardCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', '6');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'SmartLostFoundManagementSystem/1.0',
        Accept: 'application/json',
        'Accept-Language': 'en',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new ApiError(
        503,
        'Address geocoding service returned an error. Please select a location directly on the map.',
        'GEOCODING_UNAVAILABLE',
      );
    }

    const payload = (await response.json()) as NominatimResult[];
    const mapped = Array.isArray(payload)
      ? payload
          .map(mapNominatimResult)
          .filter((entry): entry is GeocodedPlace => entry !== null)
      : [];

    forwardCache.set(cacheKey, {
      expiresAt: Date.now() + GEO_CACHE_TTL_MS,
      data: mapped,
    });
    return mapped;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    logger.warn(`Nominatim address search error: ${err instanceof Error ? err.message : String(err)}`);
    throw new ApiError(
      503,
      'Address search is temporarily unreachable. Click anywhere on the interactive map to drop your pin manually.',
      'GEOCODING_UNAVAILABLE',
    );
  } finally {
    clearTimeout(timer);
  }
};

export const reverseGeocodeCoordinates = async (
  rawLat: unknown,
  rawLng: unknown,
): Promise<GeocodedPlace> => {
  const coords = validateCoordinatePair(rawLat, rawLng, true)!;
  const cacheKey = `${coords.latitude.toFixed(4)},${coords.longitude.toFixed(4)}`;
  const cached = reverseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.searchParams.set('lat', String(coords.latitude));
  url.searchParams.set('lon', String(coords.longitude));
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const response = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'SmartLostFoundManagementSystem/1.0',
        Accept: 'application/json',
        'Accept-Language': 'en',
      },
      signal: controller.signal,
    });

    if (response.ok) {
      const payload = (await response.json()) as NominatimResult;
      const mapped = mapNominatimResult({
        ...payload,
        lat: String(coords.latitude),
        lon: String(coords.longitude),
      });
      if (mapped) {
        reverseCache.set(cacheKey, {
          expiresAt: Date.now() + GEO_CACHE_TTL_MS,
          data: mapped,
        });
        return mapped;
      }
    }
  } catch (err) {
    logger.warn(`Nominatim reverse geocode fallback: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    clearTimeout(timer);
  }

  const label = `Pinned Coordinates (${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)})`;
  return {
    displayName: label,
    address: label,
    city: null,
    area: null,
    street: null,
    landmark: null,
    state: null,
    pincode: null,
    country: null,
    latitude: coords.latitude,
    longitude: coords.longitude,
    fallback: true,
  };
};

const normalizeStoredPreferred = (
  raw: Record<string, unknown> | null | undefined,
): PreferredUserLocation | null => {
  if (!raw) return null;
  const lat = Number(raw.latitude ?? raw.preferred_latitude);
  const lng = Number(raw.longitude ?? raw.preferred_longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  const radius = Number(raw.radiusKm ?? raw.preferred_radius_km ?? 10);
  const address =
    typeof raw.address === 'string' && raw.address.trim()
      ? raw.address.trim()
      : typeof raw.preferred_address === 'string' && raw.preferred_address.trim()
        ? raw.preferred_address.trim()
        : `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

  return {
    latitude: lat,
    longitude: lng,
    address,
    city: typeof raw.city === 'string' ? raw.city : typeof raw.preferred_city === 'string' ? raw.preferred_city : null,
    area: typeof raw.area === 'string' ? raw.area : typeof raw.preferred_area === 'string' ? raw.preferred_area : null,
    state:
      typeof raw.state === 'string'
        ? raw.state
        : typeof raw.preferred_state === 'string'
          ? raw.preferred_state
          : null,
    country:
      typeof raw.country === 'string'
        ? raw.country
        : typeof raw.preferred_country === 'string'
          ? raw.preferred_country
          : 'India',
    landmark:
      typeof raw.landmark === 'string'
        ? raw.landmark
        : typeof raw.preferred_landmark === 'string'
          ? raw.preferred_landmark
          : null,
    pincode:
      typeof raw.pincode === 'string'
        ? raw.pincode
        : typeof raw.preferred_pincode === 'string'
          ? raw.preferred_pincode
          : null,
    radiusKm: Number.isFinite(radius) && radius >= 0.1 && radius <= 500 ? radius : 10,
    updatedAt:
      typeof raw.updatedAt === 'string'
        ? raw.updatedAt
        : typeof raw.preferred_location_updated_at === 'string'
          ? raw.preferred_location_updated_at
          : new Date().toISOString(),
  };
};

export const getPreferredLocation = async (
  actor: ProfileRow,
): Promise<PreferredUserLocation | null> => {
  const fromProfile = normalizeStoredPreferred(actor as unknown as Record<string, unknown>);
  if (fromProfile) {
    return fromProfile;
  }

  const adminClient = getSupabaseClient();
  const { data: userRes, error: userErr } = await adminClient.auth.admin.getUserById(
    actor.id,
  );
  if (userErr || !userRes?.user) {
    return null;
  }

  const metaLoc = userRes.user.user_metadata?.preferred_location as
    | Record<string, unknown>
    | undefined;
  return normalizeStoredPreferred(metaLoc);
};

export const savePreferredLocation = async (
  actor: ProfileRow,
  input: {
    latitude?: unknown;
    longitude?: unknown;
    address?: unknown;
    city?: unknown;
    area?: unknown;
    state?: unknown;
    country?: unknown;
    landmark?: unknown;
    pincode?: unknown;
    radiusKm?: unknown;
  },
): Promise<{
  location: PreferredUserLocation;
  schemaColumnsPersisted: boolean;
}> => {
  const coords = validateCoordinatePair(input.latitude, input.longitude, true)!;
  const parsed = parseLocationFieldsFromInput({
    latitude: coords.latitude,
    longitude: coords.longitude,
    locationAddress: input.address,
    city: input.city,
    area: input.area,
    state: input.state,
    country: input.country,
    landmark: input.landmark,
    pincode: input.pincode,
    locationSource: 'MAP_PICKER',
  });
  const radiusKm = validateRadiusKm(input.radiusKm, 10);
  const address =
    parsed.locationAddress ||
    [parsed.landmark, parsed.area, parsed.city, parsed.state, parsed.pincode]
      .filter(Boolean)
      .join(', ') ||
    `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`;
  const nowIso = new Date().toISOString();

  const preferred: PreferredUserLocation = {
    latitude: coords.latitude,
    longitude: coords.longitude,
    address,
    city: parsed.city,
    area: parsed.area,
    state: parsed.state,
    country: parsed.country ?? 'India',
    landmark: parsed.landmark,
    pincode: parsed.pincode,
    radiusKm,
    updatedAt: nowIso,
  };

  const adminClient = getSupabaseClient();
  let schemaColumnsPersisted = true;

  let { error: profErr } = await adminClient
    .from('profiles')
    .update({
      preferred_latitude: preferred.latitude,
      preferred_longitude: preferred.longitude,
      preferred_address: preferred.address,
      preferred_city: preferred.city,
      preferred_area: preferred.area,
      preferred_state: preferred.state,
      preferred_country: preferred.country,
      preferred_landmark: preferred.landmark,
      preferred_pincode: preferred.pincode,
      preferred_radius_km: preferred.radiusKm,
      preferred_location_updated_at: nowIso,
    })
    .eq('id', actor.id);

  if (profErr && isMissingSchemaColumnError(profErr)) {
    ({ error: profErr } = await adminClient
      .from('profiles')
      .update({
        preferred_latitude: preferred.latitude,
        preferred_longitude: preferred.longitude,
        preferred_address: preferred.address,
        preferred_city: preferred.city,
        preferred_area: preferred.area,
        preferred_pincode: preferred.pincode,
        preferred_radius_km: preferred.radiusKm,
        preferred_location_updated_at: nowIso,
      })
      .eq('id', actor.id));
  }

  if (profErr) {
    if (isMissingSchemaColumnError(profErr)) {
      schemaColumnsPersisted = false;
    } else {
      throw mapPostgresError(profErr, 'Failed to save preferred search location.');
    }
  }

  // Always keep Supabase auth user_metadata synchronized so saved location persists reliably
  const { data: existingAuth } = await adminClient.auth.admin.getUserById(actor.id);
  const currentMeta =
    (existingAuth?.user?.user_metadata as Record<string, unknown> | undefined) ?? {};
  const { error: metaErr } = await adminClient.auth.admin.updateUserById(actor.id, {
    user_metadata: {
      ...currentMeta,
      preferred_location: preferred,
    },
  });

  if (metaErr && !schemaColumnsPersisted) {
    throw new ApiError(500, 'Failed to persist preferred search location.');
  }

  return {
    location: preferred,
    schemaColumnsPersisted,
  };
};

export const buildLocationColumnsForInsert = (
  parsed: ParsedLocationInput,
  includeExtendedDetails = true,
): Record<string, unknown> => {
  if (!parsed.providedAnyCoordinate && !parsed.providedAddressFields) {
    return {};
  }
  return {
    latitude: parsed.latitude,
    longitude: parsed.longitude,
    location_address: parsed.locationAddress,
    city: parsed.city,
    area: parsed.area,
    pincode: parsed.pincode,
    location_source: parsed.locationSource as LocationSource | null,
    ...(includeExtendedDetails
      ? {
          state: parsed.state,
          country: parsed.country,
          landmark: parsed.landmark,
        }
      : {}),
  };
};

export const persistItemGeoSidecar = async (
  entityType: 'lost_items' | 'found_items',
  entityId: string,
  actor: ProfileRow,
  parsed: ParsedLocationInput,
): Promise<void> => {
  if (!parsed.providedAnyCoordinate && !parsed.providedAddressFields) {
    return;
  }

  const adminClient = getSupabaseClient();
  const { error } = await adminClient.from('audit_logs').insert({
    actor_id: actor.id,
    actor_role: actor.role,
    action: 'ITEM_GEO_METADATA',
    entity_type: entityType,
    entity_id: entityId,
    metadata: {
      latitude: parsed.latitude,
      longitude: parsed.longitude,
      location_address: parsed.locationAddress,
      city: parsed.city,
      area: parsed.area,
      state: parsed.state,
      country: parsed.country,
      landmark: parsed.landmark,
      pincode: parsed.pincode,
      location_source: parsed.locationSource,
    },
  });

  if (error) {
    logger.warn(`Geo metadata sidecar skipped (${entityType}/${entityId}): ${error.message}`);
  }
};

export const loadGeoMetadataMap = async (
  entityType: 'lost_items' | 'found_items',
  entityIds: string[],
): Promise<Map<string, StoredItemGeoMetadata>> => {
  const result = new Map<string, StoredItemGeoMetadata>();
  if (entityIds.length === 0) {
    return result;
  }

  const adminClient = getSupabaseClient();
  const { data, error } = await adminClient
    .from('audit_logs')
    .select('entity_id, metadata, created_at')
    .eq('action', 'ITEM_GEO_METADATA')
    .eq('entity_type', entityType)
    .in('entity_id', entityIds)
    .order('created_at', { ascending: false });

  if (error || !data) {
    return result;
  }

  for (const row of data) {
    if (!row.entity_id || result.has(row.entity_id)) {
      continue;
    }
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    const latRaw = meta.latitude;
    const lngRaw = meta.longitude;
    const lat = typeof latRaw === 'number' && Number.isFinite(latRaw) ? latRaw : null;
    const lng = typeof lngRaw === 'number' && Number.isFinite(lngRaw) ? lngRaw : null;

    result.set(row.entity_id, {
      latitude: lat,
      longitude: lng,
      location_address:
        typeof meta.location_address === 'string' ? meta.location_address : null,
      city: typeof meta.city === 'string' ? meta.city : null,
      area: typeof meta.area === 'string' ? meta.area : null,
      state: typeof meta.state === 'string' ? meta.state : null,
      country: typeof meta.country === 'string' ? meta.country : null,
      landmark: typeof meta.landmark === 'string' ? meta.landmark : null,
      pincode: typeof meta.pincode === 'string' ? meta.pincode : null,
      location_source:
        typeof meta.location_source === 'string' ? meta.location_source : null,
    });
  }

  return result;
};

export const resolveRowGeoFields = <
  T extends {
    id: string;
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
  },
>(
  row: T,
  sidecarMap?: Map<string, StoredItemGeoMetadata>,
): StoredItemGeoMetadata & { hasCoordinates: boolean } => {
  const sidecar = sidecarMap?.get(row.id);
  const latitude =
    typeof row.latitude === 'number' && Number.isFinite(row.latitude)
      ? row.latitude
      : sidecar?.latitude ?? null;
  const longitude =
    typeof row.longitude === 'number' && Number.isFinite(row.longitude)
      ? row.longitude
      : sidecar?.longitude ?? null;
  const hasCoordinates =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude);

  return {
    latitude: hasCoordinates ? latitude : null,
    longitude: hasCoordinates ? longitude : null,
    location_address: row.location_address ?? sidecar?.location_address ?? null,
    city: row.city ?? sidecar?.city ?? null,
    area: row.area ?? sidecar?.area ?? null,
    state: row.state ?? sidecar?.state ?? null,
    country: row.country ?? sidecar?.country ?? null,
    landmark: row.landmark ?? sidecar?.landmark ?? null,
    pincode: row.pincode ?? sidecar?.pincode ?? null,
    location_source: row.location_source ?? sidecar?.location_source ?? null,
    hasCoordinates,
  };
};
