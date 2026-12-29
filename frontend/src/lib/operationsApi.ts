import { ApiSuccessResponse } from '../types/auth';
import { LostItemRecord } from '../types/lostItems';
import {
  AuditLogRecord,
  ClaimRecord,
  ClaimStatus,
  HandoverRecord,
  HandoverVerificationMethod,
  LegacyMigrationResult,
  MatchRecord,
  MatchStatus,
  MediaStorageOverview,
  NotificationRecord,
  PaginationMeta,
} from '../types/operations';
import { apiClient } from './api';
import { computeUploadTimeoutMs } from './uploadHelpers';

export const fetchMatches = async (params?: {
  status?: 'ALL' | MatchStatus;
  page?: number;
  limit?: number;
}): Promise<{ items: MatchRecord[]; pagination: PaginationMeta }> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ items: MatchRecord[]; pagination: PaginationMeta }>
  >('/matches', {
    params: {
      ...(params?.status && params.status !== 'ALL' ? { status: params.status } : {}),
      ...(params?.page ? { page: params.page } : {}),
      ...(params?.limit ? { limit: params.limit } : {}),
    },
  });
  return response.data.data;
};

export const recomputeAllMatches = async (): Promise<{
  pairsEvaluated: number;
  candidatesUpserted: number;
}> => {
  const response = await apiClient.post<
    ApiSuccessResponse<{ pairsEvaluated: number; candidatesUpserted: number }>
  >('/matches/recompute');
  return response.data.data;
};

export const reviewMatchDecision = async (
  matchId: string,
  payload: { status: 'CONFIRMED' | 'REJECTED'; reviewNotes?: string },
): Promise<MatchRecord> => {
  const response = await apiClient.patch<
    ApiSuccessResponse<{ match: MatchRecord }>
  >(`/matches/${matchId}`, payload);
  return response.data.data.match;
};

export const fetchClaims = async (params?: {
  status?: 'ALL' | ClaimStatus;
  search?: string;
  scope?: 'mine';
  page?: number;
  limit?: number;
}): Promise<{ items: ClaimRecord[]; pagination: PaginationMeta }> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ items: ClaimRecord[]; pagination: PaginationMeta }>
  >('/claims', {
    params: {
      ...(params?.status && params.status !== 'ALL' ? { status: params.status } : {}),
      ...(params?.search?.trim() ? { search: params.search.trim() } : {}),
      ...(params?.scope ? { scope: params.scope } : {}),
      ...(params?.page ? { page: params.page } : {}),
      ...(params?.limit ? { limit: params.limit } : {}),
    },
  });
  return response.data.data;
};

export const submitOwnershipClaim = async (payload: {
  foundItemId: string;
  lostItemId?: string;
  matchId?: string;
  ownershipProof: string;
  claimantContactPhone?: string;
  claimantContactEmail?: string;
  evidencePhoto?: File | null;
  evidencePhotos?: File[];
  idempotencyKey?: string;
}): Promise<ClaimRecord> => {
  const formData = new FormData();
  formData.append('foundItemId', payload.foundItemId);
  formData.append('ownershipProof', payload.ownershipProof.trim());

  if (payload.lostItemId?.trim()) formData.append('lostItemId', payload.lostItemId.trim());
  if (payload.matchId?.trim()) formData.append('matchId', payload.matchId.trim());
  if (payload.claimantContactPhone?.trim()) {
    formData.append('claimantContactPhone', payload.claimantContactPhone.trim());
  }
  if (payload.claimantContactEmail?.trim()) {
    formData.append('claimantContactEmail', payload.claimantContactEmail.trim());
  }
  if (payload.idempotencyKey?.trim()) {
    formData.append('idempotencyKey', payload.idempotencyKey.trim());
  }
  const files =
    payload.evidencePhotos && payload.evidencePhotos.length > 0
      ? payload.evidencePhotos
      : payload.evidencePhoto
        ? [payload.evidencePhoto]
        : [];
  for (const f of files) {
    formData.append('photos', f);
  }
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);

  const response = await apiClient.post<
    ApiSuccessResponse<{ claim: ClaimRecord }>
  >('/claims', formData, {
    timeout: computeUploadTimeoutMs(totalBytes),
    headers: payload.idempotencyKey?.trim()
      ? { 'Idempotency-Key': payload.idempotencyKey.trim() }
      : undefined,
  });
  return response.data.data.claim;
};

export const submitAdditionalClaimEvidence = async (
  claimId: string,
  payload: { ownershipProof?: string; evidencePhoto?: File | null; evidencePhotos?: File[] },
): Promise<ClaimRecord> => {
  const formData = new FormData();
  if (payload.ownershipProof?.trim()) {
    formData.append('ownershipProof', payload.ownershipProof.trim());
  }
  const files =
    payload.evidencePhotos && payload.evidencePhotos.length > 0
      ? payload.evidencePhotos
      : payload.evidencePhoto
        ? [payload.evidencePhoto]
        : [];
  for (const f of files) {
    formData.append('photos', f);
  }
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);

  const response = await apiClient.patch<
    ApiSuccessResponse<{ claim: ClaimRecord }>
  >(`/claims/${claimId}/evidence`, formData, {
    timeout: computeUploadTimeoutMs(totalBytes),
  });
  return response.data.data.claim;
};

export const cancelOwnershipClaim = async (claimId: string): Promise<ClaimRecord> => {
  const response = await apiClient.patch<
    ApiSuccessResponse<{ claim: ClaimRecord }>
  >(`/claims/${claimId}/cancel`);
  return response.data.data.claim;
};

export const reviewOwnershipClaim = async (
  claimId: string,
  payload: {
    action: 'REQUEST_EVIDENCE' | 'APPROVE' | 'REJECT';
    reviewNotes?: string;
    rejectionReason?: string;
  },
): Promise<ClaimRecord> => {
  const response = await apiClient.patch<
    ApiSuccessResponse<{ claim: ClaimRecord }>
  >(`/claims/${claimId}/review`, payload);
  return response.data.data.claim;
};

export const fetchHandovers = async (params?: {
  search?: string;
  scope?: 'mine';
  page?: number;
  limit?: number;
}): Promise<{ items: HandoverRecord[]; pagination: PaginationMeta }> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ items: HandoverRecord[]; pagination: PaginationMeta }>
  >('/handovers', {
    params: {
      ...(params?.search?.trim() ? { search: params.search.trim() } : {}),
      ...(params?.scope ? { scope: params.scope } : {}),
      ...(params?.page ? { page: params.page } : {}),
      ...(params?.limit ? { limit: params.limit } : {}),
    },
  });
  return response.data.data;
};

export const recordClaimHandover = async (payload: {
  claimId: string;
  foundItemReferenceCode: string;
  verificationMethod: HandoverVerificationMethod;
  recipientIdReference?: string;
  verificationCode?: string;
  notes?: string;
}): Promise<HandoverRecord> => {
  const response = await apiClient.post<
    ApiSuccessResponse<{ handover: HandoverRecord }>
  >('/handovers', payload);
  return response.data.data.handover;
};

export const fetchAllLostReportsForOps = async (params?: {
  search?: string;
  category?: string;
  status?: string;
  city?: string;
  area?: string;
  pincode?: string;
  lat?: number | null;
  lng?: number | null;
  radiusKm?: number | null;
}): Promise<LostItemRecord[]> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ items: LostItemRecord[] }>
  >('/lost-items', {
    params: {
      ...(params?.search?.trim() ? { search: params.search.trim() } : {}),
      ...(params?.category && params.category !== 'ALL' ? { category: params.category } : {}),
      ...(params?.status && params.status !== 'ALL' ? { status: params.status } : {}),
      ...(params?.city?.trim() ? { city: params.city.trim() } : {}),
      ...(params?.area?.trim() ? { area: params.area.trim() } : {}),
      ...(params?.pincode?.trim() ? { pincode: params.pincode.trim() } : {}),
      ...(typeof params?.lat === 'number' && typeof params?.lng === 'number'
        ? { lat: params.lat, lng: params.lng }
        : {}),
      ...(typeof params?.radiusKm === 'number' && params.radiusKm > 0
        ? { radiusKm: params.radiusKm }
        : {}),
    },
  });
  return response.data.data.items;
};

export const fetchNotifications = async (params?: {
  unreadOnly?: boolean;
  limit?: number;
}): Promise<{
  items: NotificationRecord[];
  unreadCount: number;
  persistenceAvailable: boolean;
}> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{
      items: NotificationRecord[];
      unreadCount: number;
      persistenceAvailable: boolean;
    }>
  >('/notifications', {
    params: {
      ...(params?.unreadOnly ? { unreadOnly: 'true' } : {}),
      ...(params?.limit ? { limit: params.limit } : {}),
    },
  });
  return response.data.data;
};

export const markNotificationAsRead = async (id: string): Promise<void> => {
  await apiClient.patch(`/notifications/${id}/read`);
};

export const markAllNotificationsAsRead = async (): Promise<void> => {
  await apiClient.patch('/notifications/read-all');
};

export const fetchAuditLogs = async (params?: {
  search?: string;
  entityType?: string;
  page?: number;
  limit?: number;
}): Promise<{ items: AuditLogRecord[]; pagination: PaginationMeta }> => {
  const response = await apiClient.get<
    ApiSuccessResponse<{ items: AuditLogRecord[]; pagination: PaginationMeta }>
  >('/admin/audit-logs', {
    params: {
      ...(params?.search?.trim() ? { search: params.search.trim() } : {}),
      ...(params?.entityType && params.entityType !== 'ALL'
        ? { entityType: params.entityType }
        : {}),
      ...(params?.page ? { page: params.page } : {}),
      ...(params?.limit ? { limit: params.limit } : {}),
    },
  });
  return response.data.data;
};

export const downloadAdminCsvReport = async (
  dataset: 'found_items' | 'lost_items' | 'claims' | 'handovers',
): Promise<void> => {
  const response = await apiClient.get<Blob>('/admin/reports/export', {
    params: { dataset },
    responseType: 'blob',
  });
  const url = URL.createObjectURL(response.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${dataset}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

export const fetchAdminMediaStatus = async (): Promise<MediaStorageOverview> => {
  const response = await apiClient.get<
    ApiSuccessResponse<MediaStorageOverview>
  >('/admin/media/status');
  return response.data.data;
};

export const triggerLegacyMediaMigration = async (options: {
  dryRun?: boolean;
  limit?: number;
}): Promise<LegacyMigrationResult> => {
  const response = await apiClient.post<
    ApiSuccessResponse<LegacyMigrationResult>
  >('/admin/media/migrate-legacy', options);
  return response.data.data;
};

export const seedDemoDatasetApi = async (): Promise<string> => {
  const response = await apiClient.post<ApiSuccessResponse<unknown>>(
    '/admin/demo-dataset/seed',
  );
  return response.data.message ?? 'Demo dataset synchronized.';
};

export const removeDemoDatasetApi = async (
  mode: 'TN_SAMPLE_ONLY' | 'ALL_DEMO_RECORDS' = 'TN_SAMPLE_ONLY',
): Promise<{
  removedLostCount: number;
  removedFoundCount: number;
  preservedProductionRecords: boolean;
}> => {
  const response = await apiClient.delete<
    ApiSuccessResponse<{
      removedLostCount: number;
      removedFoundCount: number;
      preservedProductionRecords: boolean;
    }>
  >('/admin/demo-dataset', { params: { mode } });
  return response.data.data;
};
