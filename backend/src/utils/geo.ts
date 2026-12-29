import { ApiError } from './ApiError';

export type LocationSource = 'GPS' | 'MAP_PICKER' | 'ADDRESS_SEARCH' | 'MANUAL';

export interface CoordinatesPair {
  latitude: number;
  longitude: number;
}

export interface ParsedLocationInput {
  latitude: number | null;
  longitude: number | null;
  locationAddress: string | null;
  city: string | null;
  area: string | null;
  state: string | null;
  country: string | null;
  landmark: string | null;
  pincode: string | null;
  locationSource: LocationSource | null;
  providedAnyCoordinate: boolean;
  providedAddressFields: boolean;
}

const VALID_LOCATION_SOURCES = new Set<string>([
  'GPS',
  'MAP_PICKER',
  'ADDRESS_SEARCH',
  'MANUAL',
]);

const EARTH_RADIUS_KM = 6371.0;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/**
 * Calculates great-circle distance in kilometers using the Haversine formula.
 * Returns null if either coordinate pair is incomplete or invalid.
 */
export const haversineDistanceKm = (
  lat1: number | null | undefined,
  lng1: number | null | undefined,
  lat2: number | null | undefined,
  lng2: number | null | undefined,
): number | null => {
  if (
    typeof lat1 !== 'number' ||
    typeof lng1 !== 'number' ||
    typeof lat2 !== 'number' ||
    typeof lng2 !== 'number' ||
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return null;
  }

  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);

  const a =
    sinHalfLat * sinHalfLat +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      sinHalfLng *
      sinHalfLng;

  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
};

const parseSingleCoordinate = (
  raw: unknown,
  label: 'Latitude' | 'Longitude',
  min: number,
  max: number,
): number => {
  const num =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw.trim())
        : Number.NaN;

  if (!Number.isFinite(num) || num < min || num > max) {
    throw new ApiError(
      400,
      `${label} must be a valid finite number between ${min} and ${max}.`,
      'INVALID_COORDINATES',
    );
  }

  return Math.round(num * 1_000_000) / 1_000_000;
};

export const validateCoordinatePair = (
  rawLat: unknown,
  rawLng: unknown,
  required = false,
): CoordinatesPair | null => {
  const hasLat =
    rawLat !== undefined && rawLat !== null && String(rawLat).trim() !== '';
  const hasLng =
    rawLng !== undefined && rawLng !== null && String(rawLng).trim() !== '';

  if (!hasLat && !hasLng) {
    if (required) {
      throw new ApiError(
        400,
        'Both latitude and longitude are required.',
        'MISSING_COORDINATES',
      );
    }
    return null;
  }

  if (hasLat !== hasLng) {
    throw new ApiError(
      400,
      'Provide both latitude and longitude together.',
      'INCOMPLETE_COORDINATES',
    );
  }

  return {
    latitude: parseSingleCoordinate(rawLat, 'Latitude', -90, 90),
    longitude: parseSingleCoordinate(rawLng, 'Longitude', -180, 180),
  };
};

export const validateRadiusKm = (raw: unknown, defaultKm = 10): number => {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return defaultKm;
  }
  const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(num) || num < 0.1 || num > 500) {
    throw new ApiError(
      400,
      'Search radius must be between 0.1 km and 500 km.',
      'INVALID_RADIUS',
    );
  }
  return Math.round(num * 100) / 100;
};

const cleanOptionalGeoString = (
  raw: unknown,
  label: string,
  maxLength: number,
): { provided: boolean; value: string | null } => {
  if (raw === undefined) {
    return { provided: false, value: null };
  }
  if (raw === null) {
    return { provided: true, value: null };
  }
  if (typeof raw !== 'string') {
    throw new ApiError(400, `${label} must be text.`);
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { provided: true, value: null };
  }
  if (trimmed.length > maxLength) {
    throw new ApiError(400, `${label} must be at most ${maxLength} characters.`);
  }
  return { provided: true, value: trimmed };
};

export const parseLocationFieldsFromInput = (input: {
  latitude?: unknown;
  longitude?: unknown;
  locationAddress?: unknown;
  location_address?: unknown;
  address?: unknown;
  city?: unknown;
  area?: unknown;
  state?: unknown;
  country?: unknown;
  landmark?: unknown;
  pincode?: unknown;
  locationSource?: unknown;
  location_source?: unknown;
}): ParsedLocationInput => {
  const coords = validateCoordinatePair(input.latitude, input.longitude, false);
  const addressRes = cleanOptionalGeoString(
    input.locationAddress ?? input.location_address ?? input.address,
    'Location address',
    300,
  );
  const cityRes = cleanOptionalGeoString(input.city, 'City', 100);
  const areaRes = cleanOptionalGeoString(input.area, 'Area', 120);
  const stateRes = cleanOptionalGeoString(input.state, 'State', 100);
  const countryRes = cleanOptionalGeoString(input.country, 'Country', 100);
  const landmarkRes = cleanOptionalGeoString(input.landmark, 'Nearby landmark', 160);
  const pinRes = cleanOptionalGeoString(input.pincode, 'Pincode', 20);

  if (pinRes.value && !/^[a-zA-Z0-9\s-]{3,16}$/.test(pinRes.value)) {
    throw new ApiError(400, 'Pincode / postal code format is invalid.', 'INVALID_PINCODE');
  }

  const rawSource = input.locationSource ?? input.location_source;
  let locationSource: LocationSource | null = null;
  if (rawSource !== undefined && rawSource !== null && String(rawSource).trim() !== '') {
    const normalized = String(rawSource).trim().toUpperCase();
    if (!VALID_LOCATION_SOURCES.has(normalized)) {
      throw new ApiError(400, 'Invalid location source.', 'INVALID_LOCATION_SOURCE');
    }
    locationSource = normalized as LocationSource;
  } else if (coords) {
    locationSource = 'MANUAL';
  }

  const hasAddressFields =
    addressRes.provided ||
    cityRes.provided ||
    areaRes.provided ||
    stateRes.provided ||
    countryRes.provided ||
    landmarkRes.provided ||
    pinRes.provided;

  return {
    latitude: coords?.latitude ?? null,
    longitude: coords?.longitude ?? null,
    locationAddress: addressRes.value,
    city: cityRes.value,
    area: areaRes.value,
    state: stateRes.value,
    country: countryRes.value ?? (coords || hasAddressFields ? 'India' : null),
    landmark: landmarkRes.value,
    pincode: pinRes.value,
    locationSource,
    providedAnyCoordinate: coords !== null,
    providedAddressFields: hasAddressFields,
  };
};
