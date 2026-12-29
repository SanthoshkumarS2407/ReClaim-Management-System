import { UserRole } from './auth';
import { FoundItemStatus } from './foundItems';
import { LostItemRecord } from './lostItems';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ResolvedMediaAsset {
  provider: 'cloudinary' | 'supabase';
  url: string;
  thumbnailUrl: string;
  publicId: string | null;
}

export interface FoundCatalogItem {
  id: string;
  reference_code: string;
  title: string;
  description: string;
  category: string;
  brand: string | null;
  color: string | null;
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
  hasCoordinates?: boolean;
  distanceKm?: number | null;
  found_at: string;
  status: FoundItemStatus;
  created_at: string;
  signed_image_urls: string[];
  thumbnail_urls?: string[];
  media_assets?: ResolvedMediaAsset[];
}

export interface FoundCatalogDetailPayload {
  item: FoundCatalogItem & {
    canClaim: boolean;
    claimEligibilityReason?: string;
    existingClaimCode?: string | null;
    storageSummary?: {
      code: string;
      name: string;
      building: string;
      floor_or_zone: string | null;
    } | null;
  };
  relatedItems: FoundCatalogItem[];
  confirmedMatchesForUser: Array<{
    matchId: string;
    similarityScore: number;
    lostItemId: string;
    lostReferenceCode: string;
    lostTitle: string;
    reasons: string[];
  }>;
}

export interface MediaStorageOverview {
  cloudinary: {
    configured: boolean;
    cloudName: string | null;
    folders: {
      lostItems: string;
      foundItems: string;
      claimEvidence: string;
    };
  };
  counts: {
    cloudinaryAssets: number;
    legacySupabaseAssets: number;
    recordsWithLegacyAssets: number;
  };
}

export interface LegacyMigrationResult {
  dryRun: boolean;
  scanned: number;
  migrated: number;
  verified: number;
  supabaseObjectsRetained: boolean;
  failures: Array<{ table: string; id: string; reason: string }>;
}

export type MatchStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'EXPIRED';

export interface MatchSignalDetail {
  available: boolean;
  weight: number;
  score: number | null;
  weightedContribution?: number;
  note?: string;
  matchedTerms?: string[];
  distanceKm?: number;
  geoScore?: number;
}

export interface MatchReasonsPayload {
  weightsConfigured?: Record<string, number>;
  availableWeightRatio?: number;
  signals?: {
    image?: MatchSignalDetail;
    text?: MatchSignalDetail;
    location?: MatchSignalDetail;
    time?: MatchSignalDetail;
    category?: MatchSignalDetail;
  };
  reasons?: string[];
}

export interface MatchRecord {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  similarity_score: number;
  match_source: 'AI' | 'MANUAL' | 'RULE_BASED';
  match_reasons: MatchReasonsPayload;
  status: MatchStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
  updated_at: string;
  lost_item: LostItemRecord | null;
  found_item: (FoundCatalogItem & { distinctive_features?: string | null }) | null;
}

export type ClaimStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'COMPLETED';

export const CLAIM_STATUSES: readonly ClaimStatus[] = [
  'PENDING',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'COMPLETED',
];

export interface ClaimRecord {
  id: string;
  claim_code: string;
  found_item_id: string;
  lost_item_id: string | null;
  match_id: string | null;
  claimant_id: string;
  ownership_proof: string;
  supporting_document_urls: string[];
  signed_document_urls: string[];
  thumbnail_document_urls?: string[];
  document_assets?: ResolvedMediaAsset[];
  claimant_contact_phone: string | null;
  claimant_contact_email: string | null;
  status: ClaimStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
  found_item: FoundCatalogItem | null;
  lost_item: {
    id: string;
    reference_code: string;
    title: string;
    status: string;
  } | null;
  claimant_profile: {
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
    role: UserRole;
  } | null;
  reviewer_profile: {
    id: string;
    full_name: string;
    role: UserRole;
  } | null;
}

export type HandoverVerificationMethod =
  | 'QR_CODE'
  | 'ID_DOCUMENT'
  | 'OTP'
  | 'STAFF_VERIFIED';

export const HANDOVER_VERIFICATION_METHODS: readonly HandoverVerificationMethod[] = [
  'QR_CODE',
  'ID_DOCUMENT',
  'OTP',
  'STAFF_VERIFIED',
];

export interface HandoverRecord {
  id: string;
  claim_id: string;
  found_item_id: string;
  recipient_id: string;
  staff_id: string;
  verification_method: HandoverVerificationMethod;
  recipient_id_reference: string | null;
  notes: string | null;
  status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
  handed_over_at: string;
  created_at: string;
  updated_at: string;
  claim: {
    id: string;
    claim_code: string;
    status: ClaimStatus;
    lost_item_id: string | null;
  } | null;
  found_item: {
    id: string;
    reference_code: string;
    title: string;
    category: string;
    status: FoundItemStatus;
    signed_image_urls?: string[];
    thumbnail_urls?: string[];
  } | null;
  recipient_profile: {
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
  } | null;
  staff_profile: {
    id: string;
    full_name: string;
    role: UserRole;
  } | null;
}

export type NotificationType =
  | 'MATCH_FOUND'
  | 'CLAIM_SUBMITTED'
  | 'CLAIM_EVIDENCE_REQUESTED'
  | 'CLAIM_APPROVED'
  | 'CLAIM_REJECTED'
  | 'HANDOVER_READY'
  | 'HANDOVER_COMPLETED'
  | 'STATUS_UPDATED';

export interface NotificationRecord {
  id: string | null;
  user_id?: string;
  type: NotificationType;
  title: string;
  message: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  actor_id: string | null;
  actor_role: UserRole | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
  actor_profile: {
    id: string;
    full_name: string;
    email: string;
    role: UserRole;
  } | null;
}
