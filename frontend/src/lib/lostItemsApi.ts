import { ApiSuccessResponse } from '../types/auth';
import { LostCatalogItem, LostItemRecord, LostItemStatus } from '../types/lostItems';
import { PaginationMeta } from '../types/operations';
import { apiClient } from './api';
import { computeUploadTimeoutMs } from './uploadHelpers';

export interface ReportLostItemPayload {
  title: string;
  category: string;
  description: string;
  brand?: string;
  color?: string;
  lostLocation: string;
  lostAt: string;
  distinctiveFeatures?: string;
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

export interface LostItemFilters {
  search?: string;
  category?: string;
  status?: 'ALL' | LostItemStatus;
  city?: string;
  area?: string;
  state?: string;
  pincode?: string;
  lat?: number | null;
  lng?: number | null;
  radiusKm?: number | null;
}

export interface LostCatalogFilters {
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
  status?: 'ALL' | LostItemStatus;
  sortBy?: 'created_at' | 'lost_at' | 'title' | 'nearest';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export const searchLostCatalog = async (
  filters: LostCatalogFilters = {},
): Promise<{ items: LostCatalogItem[]; pagination: PaginationMeta }> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ items: LostCatalogItem[]; pagination: PaginationMeta }>
  >('/lost-items/catalog', {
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

export const fetchMyLostItems = async (
  filters: LostItemFilters = {},
): Promise<LostItemRecord[]> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ items: LostItemRecord[] }>
  >('/lost-items', {
    params: {
      scope: 'mine',
      ...(filters.search?.trim() ? { search: filters.search.trim() } : {}),
      ...(filters.category && filters.category !== 'ALL'
        ? { category: filters.category }
        : {}),
      ...(filters.status && filters.status !== 'ALL'
        ? { status: filters.status }
        : {}),
      ...(filters.city?.trim() ? { city: filters.city.trim() } : {}),
      ...(filters.area?.trim() ? { area: filters.area.trim() } : {}),
      ...(filters.state?.trim() ? { state: filters.state.trim() } : {}),
      ...(filters.pincode?.trim() ? { pincode: filters.pincode.trim() } : {}),
      ...(typeof filters.lat === 'number' && typeof filters.lng === 'number'
        ? { lat: filters.lat, lng: filters.lng }
        : {}),
      ...(typeof filters.radiusKm === 'number' && filters.radiusKm > 0
        ? { radiusKm: filters.radiusKm }
        : {}),
    },
  });
  return response.data.data.items;
};

export const fetchLostItemById = async (id: string): Promise<LostItemRecord> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ item: LostItemRecord }>
  >(`/lost-items/${id}`);
  return response.data.data.item;
};

export const reportLostItem = async (
  payload: ReportLostItemPayload,
): Promise<LostItemRecord> => {
  const formData = new FormData();
  formData.append('title', payload.title.trim());
  formData.append('category', payload.category.trim());
  formData.append('description', payload.description.trim());
  formData.append('lostLocation', payload.lostLocation.trim());
  formData.append('lostAt', new Date(payload.lostAt).toISOString());

  if (payload.brand?.trim()) {
    formData.append('brand', payload.brand.trim());
  }
  if (payload.color?.trim()) {
    formData.append('color', payload.color.trim());
  }
  if (payload.distinctiveFeatures?.trim()) {
    formData.append('distinctiveFeatures', payload.distinctiveFeatures.trim());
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
    ApiSuccessResponse<{ item: LostItemRecord }>
  >('/lost-items', formData, {
    timeout: computeUploadTimeoutMs(totalBytes),
    headers: payload.idempotencyKey?.trim()
      ? { 'Idempotency-Key': payload.idempotencyKey.trim() }
      : undefined,
  });
  return response.data.data.item;
};

export const cancelLostItemReport = async (id: string): Promise<LostItemRecord> => {
  const response = await apiClient.patch<
    ApiSuccessResponse<{ item: LostItemRecord }>
  >(`/lost-items/${id}`, { status: 'CANCELLED' });
  return response.data.data.item;
};
