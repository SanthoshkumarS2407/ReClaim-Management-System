import { ApiSuccessResponse } from '../types/auth';
import {
  FoundItemRecord,
  FoundItemStatus,
  StorageLocation,
} from '../types/foundItems';
import {
  FoundCatalogDetailPayload,
  FoundCatalogItem,
  PaginationMeta,
} from '../types/operations';
import { apiClient } from './api';
import { computeUploadTimeoutMs } from './uploadHelpers';

export interface RegisterFoundItemPayload {
  title: string;
  category: string;
  description: string;
  foundLocation: string;
  foundAt: string;
  color: string;
  brand?: string;
  distinctiveFeatures?: string;
  storageLocationId?: string;
  finderName?: string;
  finderContact?: string;
  latitude?: number | null;
  longitude?: number | null;
  locationAddress?: string;
  city?: string;
  area?: string;
  state?: string;
  country?: string;
  landmark?: string;
  pincode?: string;
  locationSource?: string | null;
  photo?: File | null;
  photos?: File[];
  idempotencyKey?: string;
}

export interface FoundItemFilters {
  search?: string;
  category?: string;
  brand?: string;
  color?: string;
  location?: string;
  city?: string;
  area?: string;
  state?: string;
  country?: string;
  landmark?: string;
  pincode?: string;
  lat?: number | null;
  lng?: number | null;
  radiusKm?: number | null;
  usePreferred?: boolean;
  dateFrom?: string;
  dateTo?: string;
  status?: 'ALL' | FoundItemStatus;
  storageLocationId?: string;
  sortBy?: 'created_at' | 'found_at' | 'title' | 'nearest';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface CreateStorageLocationPayload {
  code: string;
  name: string;
  building: string;
  floorOrZone?: string;
  description?: string;
  capacity?: number | null;
}

export const fetchStorageLocations = async (
  includeInactive = false,
): Promise<StorageLocation[]> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ locations: StorageLocation[] }>
  >('/storage-locations', {
    params: includeInactive ? { includeInactive: 'true' } : undefined,
  });
  return response.data.data.locations;
};

export const createStorageLocation = async (
  payload: CreateStorageLocationPayload,
): Promise<StorageLocation> => {
  const response = await apiClient.post<
    ApiSuccessResponse<{ location: StorageLocation }>
  >('/storage-locations', payload);
  return response.data.data.location;
};

export const updateStorageLocation = async (
  id: string,
  payload: { isActive?: boolean; name?: string; building?: string },
): Promise<StorageLocation> => {
  const response = await apiClient.patch<
    ApiSuccessResponse<{ location: StorageLocation }>
  >(`/storage-locations/${id}`, payload);
  return response.data.data.location;
};

export const fetchFoundItemsPaginated = async (
  filters: FoundItemFilters = {},
): Promise<{ items: FoundItemRecord[]; pagination: PaginationMeta }> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ items: FoundItemRecord[]; pagination?: PaginationMeta }>
  >('/found-items', {
    params: {
      ...(filters.search?.trim() ? { search: filters.search.trim() } : {}),
      ...(filters.category && filters.category !== 'ALL'
        ? { category: filters.category }
        : {}),
      ...(filters.brand?.trim() ? { brand: filters.brand.trim() } : {}),
      ...(filters.color?.trim() ? { color: filters.color.trim() } : {}),
      ...(filters.location?.trim() ? { location: filters.location.trim() } : {}),
      ...(filters.city?.trim() ? { city: filters.city.trim() } : {}),
      ...(filters.area?.trim() ? { area: filters.area.trim() } : {}),
      ...(filters.state?.trim() ? { state: filters.state.trim() } : {}),
      ...(filters.country?.trim() ? { country: filters.country.trim() } : {}),
      ...(filters.landmark?.trim() ? { landmark: filters.landmark.trim() } : {}),
      ...(filters.pincode?.trim() ? { pincode: filters.pincode.trim() } : {}),
      ...(typeof filters.lat === 'number' && typeof filters.lng === 'number'
        ? { lat: filters.lat, lng: filters.lng }
        : {}),
      ...(typeof filters.radiusKm === 'number' && filters.radiusKm > 0
        ? { radiusKm: filters.radiusKm }
        : {}),
      ...(filters.dateFrom ? { dateFrom: filters.dateFrom } : {}),
      ...(filters.dateTo ? { dateTo: filters.dateTo } : {}),
      ...(filters.status && filters.status !== 'ALL'
        ? { status: filters.status }
        : {}),
      ...(filters.storageLocationId && filters.storageLocationId !== 'ALL'
        ? { storageLocationId: filters.storageLocationId }
        : {}),
      ...(filters.sortBy ? { sortBy: filters.sortBy } : {}),
      ...(filters.sortOrder ? { sortOrder: filters.sortOrder } : {}),
      ...(filters.page ? { page: filters.page } : {}),
      ...(filters.limit ? { limit: filters.limit } : {}),
    },
  });
  const items = response.data.data.items;
  return {
    items,
    pagination: response.data.data.pagination ?? {
      page: 1,
      limit: items.length || 20,
      total: items.length,
      totalPages: 1,
    },
  };
};

export const fetchFoundItems = async (
  filters: FoundItemFilters = {},
): Promise<FoundItemRecord[]> => {
  const result = await fetchFoundItemsPaginated(filters);
  return result.items;
};

export const searchFoundCatalog = async (
  filters: FoundItemFilters = {},
): Promise<{ items: FoundCatalogItem[]; pagination: PaginationMeta }> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ items: FoundCatalogItem[]; pagination: PaginationMeta }>
  >('/found-items/catalog', {
    params: {
      ...(filters.search?.trim() ? { search: filters.search.trim() } : {}),
      ...(filters.category && filters.category !== 'ALL'
        ? { category: filters.category }
        : {}),
      ...(filters.brand?.trim() ? { brand: filters.brand.trim() } : {}),
      ...(filters.color?.trim() ? { color: filters.color.trim() } : {}),
      ...(filters.location?.trim() ? { location: filters.location.trim() } : {}),
      ...(filters.city?.trim() ? { city: filters.city.trim() } : {}),
      ...(filters.area?.trim() ? { area: filters.area.trim() } : {}),
      ...(filters.state?.trim() ? { state: filters.state.trim() } : {}),
      ...(filters.country?.trim() ? { country: filters.country.trim() } : {}),
      ...(filters.landmark?.trim() ? { landmark: filters.landmark.trim() } : {}),
      ...(filters.pincode?.trim() ? { pincode: filters.pincode.trim() } : {}),
      ...(typeof filters.lat === 'number' && typeof filters.lng === 'number'
        ? { lat: filters.lat, lng: filters.lng }
        : {}),
      ...(typeof filters.radiusKm === 'number' && filters.radiusKm > 0
        ? { radiusKm: filters.radiusKm }
        : {}),
      ...(filters.usePreferred ? { usePreferred: 'true' } : {}),
      ...(filters.dateFrom ? { dateFrom: filters.dateFrom } : {}),
      ...(filters.dateTo ? { dateTo: filters.dateTo } : {}),
      ...(filters.status && filters.status !== 'ALL'
        ? { status: filters.status }
        : {}),
      ...(filters.sortBy ? { sortBy: filters.sortBy } : {}),
      ...(filters.sortOrder ? { sortOrder: filters.sortOrder } : {}),
      ...(filters.page ? { page: filters.page } : {}),
      ...(filters.limit ? { limit: filters.limit } : {}),
    },
  });
  return response.data.data;
};

export const fetchFoundItemDetail = async (
  id: string,
): Promise<FoundCatalogDetailPayload> => {
  const response = await apiClient.get<
    ApiSuccessResponse<FoundCatalogDetailPayload>
  >(`/found-items/catalog/${id}`);
  return response.data.data;
};

export const registerFoundItem = async (
  payload: RegisterFoundItemPayload,
): Promise<FoundItemRecord> => {
  const formData = new FormData();
  formData.append('title', payload.title.trim());
  formData.append('category', payload.category.trim());
  formData.append('description', payload.description.trim());
  formData.append('foundLocation', payload.foundLocation.trim());
  formData.append('foundAt', new Date(payload.foundAt).toISOString());
  formData.append('color', payload.color.trim());

  if (payload.brand?.trim()) {
    formData.append('brand', payload.brand.trim());
  }
  if (payload.distinctiveFeatures?.trim()) {
    formData.append('distinctiveFeatures', payload.distinctiveFeatures.trim());
  }
  if (payload.storageLocationId?.trim()) {
    formData.append('storageLocationId', payload.storageLocationId.trim());
  }
  if (payload.finderName?.trim()) {
    formData.append('finderName', payload.finderName.trim());
  }
  if (payload.finderContact?.trim()) {
    formData.append('finderContact', payload.finderContact.trim());
  }
  if (
    typeof payload.latitude === 'number' &&
    typeof payload.longitude === 'number'
  ) {
    formData.append('latitude', String(payload.latitude));
    formData.append('longitude', String(payload.longitude));
  }
  if (payload.locationAddress?.trim()) {
    formData.append('locationAddress', payload.locationAddress.trim());
  }
  if (payload.city?.trim()) {
    formData.append('city', payload.city.trim());
  }
  if (payload.area?.trim()) {
    formData.append('area', payload.area.trim());
  }
  if (payload.state?.trim()) {
    formData.append('state', payload.state.trim());
  }
  if (payload.country?.trim()) {
    formData.append('country', payload.country.trim());
  }
  if (payload.landmark?.trim()) {
    formData.append('landmark', payload.landmark.trim());
  }
  if (payload.pincode?.trim()) {
    formData.append('pincode', payload.pincode.trim());
  }
  if (payload.locationSource?.trim()) {
    formData.append('locationSource', payload.locationSource.trim());
  }
  if (payload.idempotencyKey?.trim()) {
    formData.append('idempotencyKey', payload.idempotencyKey.trim());
  }
  const files =
    payload.photos && payload.photos.length > 0
      ? payload.photos
      : payload.photo
        ? [payload.photo]
        : [];
  for (const file of files) {
    formData.append('photos', file);
  }
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);

  const response = await apiClient.post<
    ApiSuccessResponse<{ item: FoundItemRecord }>
  >('/found-items', formData, {
    timeout: computeUploadTimeoutMs(totalBytes),
    headers: payload.idempotencyKey?.trim()
      ? { 'Idempotency-Key': payload.idempotencyKey.trim() }
      : undefined,
  });
  return response.data.data.item;
};

export const updateFoundItem = async (
  id: string,
  payload: { status?: FoundItemStatus; storageLocationId?: string | null },
): Promise<FoundItemRecord> => {
  const response = await apiClient.patch<
    ApiSuccessResponse<{ item: FoundItemRecord }>
  >(`/found-items/${id}`, payload);
  return response.data.data.item;
};
