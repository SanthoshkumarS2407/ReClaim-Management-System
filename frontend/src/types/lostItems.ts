import { UserRole } from './auth';
import { FOUND_ITEM_CATEGORIES } from './foundItems';

export type LostItemStatus =
  | 'OPEN'
  | 'MATCHED'
  | 'RECOVERED'
  | 'CLOSED'
  | 'CANCELLED';

export const LOST_ITEM_STATUSES: readonly LostItemStatus[] = [
  'OPEN',
  'MATCHED',
  'RECOVERED',
  'CLOSED',
  'CANCELLED',
];

export const LOST_ITEM_CATEGORIES = FOUND_ITEM_CATEGORIES;

export interface LostItemRecord {
  id: string;
  reporter_id: string;
  reference_code: string;
  title: string;
  description: string;
  category: string;
  brand: string | null;
  color: string | null;
  distinctive_features: string | null;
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
  location_source?: string | null;
  hasCoordinates?: boolean;
  distanceKm?: number | null;
  lost_at: string;
  image_urls: string[];
  signed_image_urls: string[];
  thumbnail_urls?: string[];
  media_assets?: Array<{
    provider: 'cloudinary' | 'supabase';
    url: string;
    thumbnailUrl: string;
    publicId: string | null;
  }>;
  contact_note: string | null;
  reward_offered: boolean;
  status: LostItemStatus;
  created_at: string;
  updated_at: string;
  reporter_profile: {
    id: string;
    full_name: string;
    email: string;
    role: UserRole;
  } | null;
}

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
  media_assets?: Array<{
    provider: 'cloudinary' | 'supabase';
    url: string;
    thumbnailUrl: string;
    publicId: string | null;
  }>;
  isOwnReport?: boolean;
}
