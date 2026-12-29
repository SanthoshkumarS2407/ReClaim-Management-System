import { FoundItemStatus } from './foundItems';
import { LostItemStatus } from './lostItems';
import { ResolvedMediaAsset } from './operations';

export type LocationSource = 'GPS' | 'MAP_PICKER' | 'ADDRESS_SEARCH' | 'MANUAL';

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

export interface LocationSelectionValue {
  latitude: number | null;
  longitude: number | null;
  locationAddress: string;
  city: string;
  area: string;
  state: string;
  country: string;
  landmark: string;
  pincode: string;
  locationSource: LocationSource | null;
}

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
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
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

export interface DiscoveryLostItemDetail {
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
