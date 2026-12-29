export type UserRole = 'USER' | 'STAFF' | 'ADMIN';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  department: string | null;
  avatar_url: string | null;
  role: UserRole;
  is_active: boolean;
  isDemo?: boolean;
  created_at: string;
  updated_at: string;
}

export const isDemoProfile = (profile?: UserProfile | null): boolean =>
  Boolean(
    profile?.isDemo ||
      profile?.email?.toLowerCase().endsWith('@demo.example.com'),
  );

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number | null;
  expiresIn: number | null;
}

export interface AuthUser {
  id: string;
  email: string;
  emailConfirmedAt?: string | null;
}

export interface AuthResult {
  requiresEmailConfirmation: boolean;
  session: AuthSession | null;
  user: AuthUser;
  profile: UserProfile;
}

export interface ApiSuccessResponse<T> {
  success: true;
  message?: string;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  code?: string;
}

export interface RecentActivityItem {
  id: string;
  actor_id?: string | null;
  actor_role?: UserRole | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  actor_profile?: {
    full_name: string;
    email: string;
  } | null;
}

export interface DashboardChartCategoryRow {
  category: string;
  lost: number;
  found: number;
}

export interface DashboardChartStatusRow {
  status: string;
  count: number;
}

export interface DashboardChartDailyRow {
  date: string;
  lost: number;
  found: number;
  claims: number;
}

export interface DashboardChartsPayload {
  categoryBreakdown: DashboardChartCategoryRow[];
  statusDistribution: DashboardChartStatusRow[];
  dailyActivity: DashboardChartDailyRow[];
}

export interface CloudinaryStatusSummary {
  configured: boolean;
  cloudName: string | null;
  folders: {
    lostItems: string;
    foundItems: string;
    claimEvidence: string;
  };
}

export interface DashboardPayload {
  scope: UserRole;
  profile: UserProfile;
  capabilities: string[];
  userSummary?: {
    total: number;
    active: number;
    USER: number;
    STAFF: number;
    ADMIN: number;
  };
  userMetrics?: {
    myLostReports: number;
    matchingCandidates: number;
    pendingClaims: number;
    approvedClaims: number;
    recoveredItems: number;
  };
  staffMetrics?: {
    registeredFoundItems: number;
    pendingClaims: number;
    itemsAwaitingHandover: number;
    pendingMatches: number;
    activeLostReports: number;
  };
  adminMetrics?: {
    totalUsers: number;
    activeStaff: number;
    lostItems: number;
    foundItems: number;
    pendingClaims: number;
    completedRecoveries: number;
    pendingMatches: number;
    activeStorageLocations: number;
  };
  charts?: DashboardChartsPayload;
  recentActivity?: RecentActivityItem[];
  smtpStatus?: {
    transactionalSmtpConfigured: boolean;
    host: string | null;
    port: number;
    senderAddress: string | null;
    sandboxSenderWarning: boolean;
  };
  cloudinaryStatus?: CloudinaryStatusSummary;
}
