export type UserRole = 'USER' | 'STAFF' | 'ADMIN';

export type LostItemStatus =
  | 'OPEN'
  | 'MATCHED'
  | 'RECOVERED'
  | 'CLOSED'
  | 'CANCELLED';

export type FoundItemStatus =
  | 'AVAILABLE'
  | 'MATCHED'
  | 'CLAIMED'
  | 'RETURNED'
  | 'DISPOSED'
  | 'ARCHIVED';

export type MatchStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'EXPIRED';

export type MatchSource = 'AI' | 'MANUAL' | 'RULE_BASED';

export type ClaimStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'COMPLETED';

export type HandoverStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';

export type HandoverVerificationMethod =
  | 'QR_CODE'
  | 'ID_DOCUMENT'
  | 'OTP'
  | 'STAFF_VERIFIED';

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface MediaAssetMetadata {
  provider: 'cloudinary' | 'supabase';
  public_id: string | null;
  secure_url: string | null;
  thumbnail_url?: string | null;
  display_url?: string | null;
  legacy_supabase_path?: string | null;
  format?: string | null;
  width?: number | null;
  height?: number | null;
  bytes?: number | null;
  uploaded_at?: string;
}

export interface ProfileRow {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  department: string | null;
  avatar_url: string | null;
  role: UserRole;
  is_active: boolean;
  preferred_latitude?: number | null;
  preferred_longitude?: number | null;
  preferred_address?: string | null;
  preferred_city?: string | null;
  preferred_area?: string | null;
  preferred_state?: string | null;
  preferred_country?: string | null;
  preferred_landmark?: string | null;
  preferred_pincode?: string | null;
  preferred_radius_km?: number | null;
  preferred_location_updated_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StorageLocationRow {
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

export interface LostItemRow {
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
  lost_at: string;
  image_urls: string[];
  image_metadata?: MediaAssetMetadata[];
  contact_note: string | null;
  reward_offered: boolean;
  status: LostItemStatus;
  created_at: string;
  updated_at: string;
}

export interface FoundItemRow {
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
  found_at: string;
  image_urls: string[];
  image_metadata?: MediaAssetMetadata[];
  finder_name: string | null;
  finder_contact: string | null;
  status: FoundItemStatus;
  created_at: string;
  updated_at: string;
}

export interface MatchRow {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  similarity_score: number;
  match_source: MatchSource;
  match_reasons: Json;
  status: MatchStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClaimRow {
  id: string;
  claim_code: string;
  found_item_id: string;
  lost_item_id: string | null;
  match_id: string | null;
  claimant_id: string;
  ownership_proof: string;
  supporting_document_urls: string[];
  supporting_document_metadata?: MediaAssetMetadata[];
  claimant_contact_phone: string | null;
  claimant_contact_email: string | null;
  status: ClaimStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface HandoverRow {
  id: string;
  claim_id: string;
  found_item_id: string;
  recipient_id: string;
  staff_id: string;
  verification_method: HandoverVerificationMethod;
  verification_code_hash: string | null;
  recipient_id_reference: string | null;
  notes: string | null;
  status: HandoverStatus;
  handed_over_at: string;
  created_at: string;
  updated_at: string;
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

export interface NotificationRow {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  message: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Json;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface AuditLogRow {
  id: string;
  actor_id: string | null;
  actor_role: UserRole | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Json;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: Omit<ProfileRow, 'role' | 'is_active' | 'created_at' | 'updated_at'> & {
          role?: UserRole;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<ProfileRow, 'id' | 'created_at'>>;
        Relationships: [];
      };
      storage_locations: {
        Row: StorageLocationRow;
        Insert: Omit<StorageLocationRow, 'id' | 'is_active' | 'created_at' | 'updated_at'> & {
          id?: string;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<StorageLocationRow, 'id' | 'created_at'>>;
        Relationships: [];
      };
      lost_items: {
        Row: LostItemRow;
        Insert: Omit<
          LostItemRow,
          'id' | 'image_urls' | 'reward_offered' | 'status' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          image_urls?: string[];
          reward_offered?: boolean;
          status?: LostItemStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<LostItemRow, 'id' | 'created_at'>>;
        Relationships: [];
      };
      found_items: {
        Row: FoundItemRow;
        Insert: Omit<FoundItemRow, 'id' | 'image_urls' | 'status' | 'created_at' | 'updated_at'> & {
          id?: string;
          image_urls?: string[];
          status?: FoundItemStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<FoundItemRow, 'id' | 'created_at'>>;
        Relationships: [];
      };
      matches: {
        Row: MatchRow;
        Insert: Omit<
          MatchRow,
          'id' | 'similarity_score' | 'match_source' | 'match_reasons' | 'status' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          similarity_score?: number;
          match_source?: MatchSource;
          match_reasons?: Json;
          status?: MatchStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<MatchRow, 'id' | 'created_at'>>;
        Relationships: [];
      };
      claims: {
        Row: ClaimRow;
        Insert: Omit<
          ClaimRow,
          'id' | 'supporting_document_urls' | 'status' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          supporting_document_urls?: string[];
          status?: ClaimStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<ClaimRow, 'id' | 'created_at'>>;
        Relationships: [];
      };
      handovers: {
        Row: HandoverRow;
        Insert: Omit<
          HandoverRow,
          'id' | 'verification_method' | 'status' | 'handed_over_at' | 'created_at' | 'updated_at'
        > & {
          id?: string;
          verification_method?: HandoverVerificationMethod;
          status?: HandoverStatus;
          handed_over_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<HandoverRow, 'id' | 'created_at'>>;
        Relationships: [];
      };
      audit_logs: {
        Row: AuditLogRow;
        Insert: Omit<AuditLogRow, 'id' | 'metadata' | 'created_at'> & {
          id?: string;
          metadata?: Json;
          created_at?: string;
        };
        Update: never;
        Relationships: [];
      };
      notifications: {
        Row: NotificationRow;
        Insert: Omit<NotificationRow, 'id' | 'metadata' | 'is_read' | 'read_at' | 'created_at'> & {
          id?: string;
          metadata?: Json;
          is_read?: boolean;
          read_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Pick<NotificationRow, 'is_read' | 'read_at'>>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      current_user_role: {
        Args: Record<PropertyKey, never>;
        Returns: UserRole | null;
      };
      is_staff_or_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      is_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
    };
    Enums: {
      user_role: UserRole;
      lost_item_status: LostItemStatus;
      found_item_status: FoundItemStatus;
      match_status: MatchStatus;
      claim_status: ClaimStatus;
      handover_status: HandoverStatus;
    };
  };
}
