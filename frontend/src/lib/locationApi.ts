import { ApiSuccessResponse } from '../types/auth';
import {
  DiscoveryDetailResult,
} from '../types/discoveryExtra';
import {
  DiscoverySortBy,
  DiscoveryTypeFilter,
  GeocodedPlace,
  NearbyDiscoveryResponse,
  PreferredUserLocation,
} from '../types/location';
import { apiClient } from './api';

export const searchAddressLocations = async (
  query: string,
): Promise<GeocodedPlace[]> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ results: GeocodedPlace[] }>
  >('/location/search', {
    params: { q: query.trim() },
  });
  return response.data.data.results;
};

export const reverseGeocodePin = async (
  latitude: number,
  longitude: number,
): Promise<GeocodedPlace> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ location: GeocodedPlace }>
  >('/location/reverse', {
    params: { lat: latitude, lng: longitude },
  });
  return response.data.data.location;
};

export const fetchPreferredLocation = async (): Promise<PreferredUserLocation | null> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ location: PreferredUserLocation | null }>
  >('/location/preferred');
  return response.data.data.location;
};

export const savePreferredLocation = async (payload: {
  latitude: number;
  longitude: number;
  address?: string;
  city?: string | null;
  area?: string | null;
  state?: string | null;
  country?: string | null;
  landmark?: string | null;
  pincode?: string | null;
  radiusKm?: number;
}): Promise<{
  location: PreferredUserLocation;
  schemaColumnsPersisted: boolean;
}> => {
  const response = await apiClient.put<
    ApiSuccessResponse<{
      location: PreferredUserLocation;
      schemaColumnsPersisted: boolean;
    }>
  >('/location/preferred', payload);
  return response.data.data;
};

export interface NearbySearchParams {
  type?: DiscoveryTypeFilter;
  lat?: number | null;
  lng?: number | null;
  radiusKm?: number;
  search?: string;
  category?: string;
  city?: string;
  area?: string;
  pincode?: string;
  sortBy?: DiscoverySortBy;
  usePreferred?: boolean;
  includeUnavailable?: boolean;
  page?: number;
  limit?: number;
}

export const searchNearbyItems = async (
  params: NearbySearchParams = {},
): Promise<NearbyDiscoveryResponse> => {
  const response = await apiClient.get<
    ApiSuccessResponse<NearbyDiscoveryResponse>
  >('/discovery/nearby', {
    params: {
      ...(params.type ? { type: params.type } : {}),
      ...(typeof params.lat === 'number' && typeof params.lng === 'number'
        ? { lat: params.lat, lng: params.lng }
        : {}),
      ...(params.radiusKm !== undefined ? { radiusKm: params.radiusKm } : {}),
      ...(params.search?.trim() ? { search: params.search.trim() } : {}),
      ...(params.category && params.category !== 'ALL'
        ? { category: params.category }
        : {}),
      ...(params.city?.trim() ? { city: params.city.trim() } : {}),
      ...(params.area?.trim() ? { area: params.area.trim() } : {}),
      ...(params.pincode?.trim() ? { pincode: params.pincode.trim() } : {}),
      ...(params.sortBy ? { sortBy: params.sortBy } : {}),
      ...(params.usePreferred === false ? { usePreferred: 'false' } : {}),
      ...(params.includeUnavailable === false
        ? { includeUnavailable: 'false' }
        : {}),
      ...(params.page ? { page: params.page } : {}),
      ...(params.limit ? { limit: params.limit } : {}),
    },
  });
  return response.data.data;
};

export const fetchDiscoveryItemDetail = async (
  itemType: 'FOUND' | 'LOST',
  id: string,
): Promise<DiscoveryDetailResult> => {
  const response = await apiClient.get<ApiSuccessResponse<DiscoveryDetailResult>>(
    `/discovery/items/${itemType}/${id}`,
  );
  return response.data.data;
};
