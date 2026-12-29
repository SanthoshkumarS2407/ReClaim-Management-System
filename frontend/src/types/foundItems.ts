import { UserRole } from './auth';
import {
  ALL_SUPPORTED_CATEGORIES,
  CANONICAL_ITEM_CATEGORIES,
} from '../data/categories';

export type FoundItemStatus =
  | 'AVAILABLE'
  | 'MATCHED'
  | 'CLAIMED'
  | 'RETURNED'
  | 'DISPOSED'
  | 'ARCHIVED';

export const FOUND_ITEM_STATUSES: readonly FoundItemStatus[] = [
  'AVAILABLE',
  'MATCHED',
  'CLAIMED',
  'RETURNED',
  'DISPOSED',
  'ARCHIVED',
];

export const FOUND_ITEM_CATEGORIES: readonly string[] = ALL_SUPPORTED_CATEGORIES;
export const ITEM_FORM_CATEGORIES: readonly string[] = CANONICAL_ITEM_CATEGORIES;

export interface StorageLocation {
  id: string;
  code: string;
  name: string;
  building: string;
  floor_or_zone: string | null;
  description: string | null;
  capacity: number | null;
  is_active: boolean;
  managed_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface FoundItemRecord {
  id: string;
  logged_by: string;
  storage_location_id: string | null;
  reference_code: string;
  qr_token: string | null;
  title: string;
  description: string;
  category: string;
  brand: string | null;
  color: string | null;
  distinctive_features: string | null;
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
  location_source?: string | null;
  hasCoordinates?: boolean;
  distanceKm?: number | null;
  found_at: string;
  image_urls: string[];
  signed_image_urls: string[];
  thumbnail_urls?: string[];
  media_assets?: Array<{
    provider: 'cloudinary' | 'supabase';
    url: string;
    thumbnailUrl: string;
    publicId: string | null;
  }>;
  finder_name: string | null;
  finder_contact: string | null;
  status: FoundItemStatus;
  created_at: string;
  updated_at: string;
  storage_location: Pick<
    StorageLocation,
    'id' | 'code' | 'name' | 'building' | 'floor_or_zone'
  > | null;
  logged_by_profile: {
    id: string;
    full_name: string;
    email: string;
    role: UserRole;
  } | null;
}
