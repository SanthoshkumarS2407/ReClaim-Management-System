import { getSupabaseClient } from '../config/db';
import {
  ClaimRow,
  FoundItemRow,
  LostItemRow,
  ProfileRow,
} from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import {
  deriveDeterministicUuid,
  generateReferenceCode,
  parseOptionalIdempotencyKey,
} from '../utils/itemHelpers';
import { mapPostgresError } from '../utils/supabaseErrors';
import {
  assertValidUuid,
  isValidClaimStatus,
  parsePaginationParams,
  sanitizePostgrestFilterTerm,
  validateOptionalPhone,
  validateOptionalText,
  validateRequiredText,
} from '../utils/validation';
import { recordAuditLog } from './auditService';
import { getDemoProfileScope, isDemoActor } from './demoService';
import {
  broadcastPartitionOperationsUpdate,
  notifyRoles,
  notifyUser,
} from './notificationService';
import {
  CLAIM_EVIDENCE_BUCKET,
  cleanupUploadedMediaBatch,
  createSignedClaimEvidenceUrlMap,
  createSignedPhotoUrlMap,
  isMissingMetadataColumnError,
  ResolvedMediaAsset,
  resolveMediaPresentation,
  uploadMediaBatch,
} from './storageService';

export interface ClaimWithDetails extends ClaimRow {
  found_item: {
    id: string;
    reference_code: string;
    title: string;
    category: string;
    brand: string | null;
    color: string | null;
    found_location: string;
    found_at: string;
    status: FoundItemRow['status'];
    signed_image_urls: string[];
    thumbnail_urls?: string[];
  } | null;
  lost_item: Pick<
    LostItemRow,
    'id' | 'reference_code' | 'title' | 'status'
  > | null;
  claimant_profile: Pick<
    ProfileRow,
    'id' | 'full_name' | 'email' | 'phone' | 'role'
  > | null;
  reviewer_profile: Pick<
    ProfileRow,
    'id' | 'full_name' | 'role'
  > | null;
  signed_document_urls: string[];
  thumbnail_document_urls?: string[];
  document_assets?: ResolvedMediaAsset[];
}

const CLAIM_SELECT = `
  *,
  found_item:found_items (
    id,
    reference_code,
    title,
    category,
    brand,
    color,
    found_location,
    found_at,
    status,
    image_urls
  ),
  lost_item:lost_items (
    id,
    reference_code,
    title,
    status
  ),
  claimant_profile:profiles!claims_claimant_id_fkey (
    id,
    full_name,
    email,
    phone,
    role
  ),
  reviewer_profile:profiles!claims_reviewed_by_fkey (
    id,
    full_name,
    role
  )
`;

interface RawClaimJoined extends ClaimRow {
  found_item:
    | (Pick<
        FoundItemRow,
        | 'id'
        | 'reference_code'
        | 'title'
        | 'category'
        | 'brand'
        | 'color'
        | 'found_location'
        | 'found_at'
        | 'status'
        | 'image_urls'
      >)
    | null;
  lost_item: Pick<LostItemRow, 'id' | 'reference_code' | 'title' | 'status'> | null;
  claimant_profile: Pick<
    ProfileRow,
    'id' | 'full_name' | 'email' | 'phone' | 'role'
  > | null;
  reviewer_profile: Pick<ProfileRow, 'id' | 'full_name' | 'role'> | null;
}

const inFlightClaims = new Map<
  string,
  Promise<{ claim: ClaimWithDetails; deduplicated: boolean }>
>();

const normalizePhotoFiles = (
  input: Express.Multer.File | Express.Multer.File[] | undefined,
): Express.Multer.File[] => {
  if (!input) return [];
  return Array.isArray(input) ? input : [input];
};

const enrichClaims = async (rows: RawClaimJoined[]): Promise<ClaimWithDetails[]> => {
  const docPaths = rows.flatMap((r) => r.supporting_document_urls ?? []);
  const foundPaths = rows.flatMap((r) => r.found_item?.image_urls ?? []);

  const [docUrlMap, foundUrlMap] = await Promise.all([
    createSignedClaimEvidenceUrlMap(docPaths),
    createSignedPhotoUrlMap(foundPaths),
  ]);

  return rows.map((row) => {
    const docsResolved = resolveMediaPresentation(
      row.supporting_document_urls ?? [],
      docUrlMap,
      row.supporting_document_metadata,
    );
    const foundResolved = row.found_item
      ? resolveMediaPresentation(row.found_item.image_urls ?? [], foundUrlMap)
      : null;

    return {
      ...row,
      found_item: row.found_item
        ? {
            id: row.found_item.id,
            reference_code: row.found_item.reference_code,
            title: row.found_item.title,
            category: row.found_item.category,
            brand: row.found_item.brand,
            color: row.found_item.color,
            found_location: row.found_item.found_location,
            found_at: row.found_item.found_at,
            status: row.found_item.status,
            signed_image_urls: foundResolved?.signedUrls ?? [],
            thumbnail_urls: foundResolved?.thumbnailUrls ?? [],
          }
        : null,
      signed_document_urls: docsResolved.signedUrls,
      thumbnail_document_urls: docsResolved.thumbnailUrls,
      document_assets: docsResolved.mediaAssets,
    };
  });
};

const findExistingClaimById = async (
  claimId: string,
  claimantId: string,
): Promise<ClaimWithDetails | null> => {
  const adminClient = getSupabaseClient();
  const { data, error } = await adminClient
    .from('claims')
    .select(CLAIM_SELECT)
    .eq('id', claimId)
    .eq('claimant_id', claimantId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, 'Failed to check existing claim.');
  }
  if (!data) {
    return null;
  }
  const [enriched] = await enrichClaims([data as unknown as RawClaimJoined]);
  return enriched;
};

export const submitClaim = async (
  input: {
    foundItemId: unknown;
    lostItemId?: unknown;
    matchId?: unknown;
    ownershipProof: unknown;
    claimantContactPhone?: unknown;
    claimantContactEmail?: unknown;
    idempotencyKey?: unknown;
  },
  evidenceInput: Express.Multer.File | Express.Multer.File[] | undefined,
  actor: ProfileRow,
): Promise<{ claim: ClaimWithDetails; deduplicated: boolean }> => {
  const evidenceFiles = normalizePhotoFiles(evidenceInput);
  const idempotencyKey = parseOptionalIdempotencyKey(input.idempotencyKey);
  const deterministicId = idempotencyKey
    ? deriveDeterministicUuid('claim', actor.id, idempotencyKey)
    : null;
  const flightKey = idempotencyKey ? `${actor.id}:${idempotencyKey}` : null;

  if (flightKey && inFlightClaims.has(flightKey)) {
    return inFlightClaims.get(flightKey)!;
  }

  const runPromise = (async (): Promise<{
    claim: ClaimWithDetails;
    deduplicated: boolean;
  }> => {
    const foundItemId = assertValidUuid(input.foundItemId, 'found item ID');
    const ownershipProof = validateRequiredText(
      input.ownershipProof,
      'Ownership proof details',
      10,
      2000,
    );
    const contactPhone =
      validateOptionalPhone(input.claimantContactPhone) ?? actor.phone ?? null;
    const contactEmail =
      validateOptionalText(input.claimantContactEmail, 'Contact email', 254) ??
      actor.email;

    let lostItemId: string | null = null;
    if (
      input.lostItemId !== undefined &&
      input.lostItemId !== null &&
      String(input.lostItemId).trim() !== ''
    ) {
      lostItemId = assertValidUuid(input.lostItemId, 'lost item ID');
    }

    let matchId: string | null = null;
    if (
      input.matchId !== undefined &&
      input.matchId !== null &&
      String(input.matchId).trim() !== ''
    ) {
      matchId = assertValidUuid(input.matchId, 'match ID');
    }

    if (deterministicId) {
      const existingById = await findExistingClaimById(deterministicId, actor.id);
      if (existingById) {
        return { claim: existingById, deduplicated: true };
      }
    }

    const adminClient = getSupabaseClient();

    const { data: foundRow, error: foundErr } = await adminClient
      .from('found_items')
      .select('id, reference_code, title, category, status, logged_by')
      .eq('id', foundItemId)
      .maybeSingle();

    if (foundErr) {
      throw mapPostgresError(foundErr, 'Failed to inspect target found item.');
    }
    if (!foundRow) {
      throw new ApiError(404, 'Target found item does not exist.');
    }

    const demoScope = await getDemoProfileScope();
    const actorIsDemo = isDemoActor(actor);
    if (demoScope.idSet.has((foundRow as { logged_by: string }).logged_by) !== actorIsDemo) {
      throw new ApiError(
        403,
        'Access denied across demo sandbox boundary.',
        'DEMO_SANDBOX_RESTRICTION',
      );
    }
    if (foundRow.status !== 'AVAILABLE' && foundRow.status !== 'MATCHED') {
      throw new ApiError(
        409,
        `This found item is currently ${foundRow.status} and cannot accept new claims.`,
        'FOUND_ITEM_UNCLAIMABLE',
      );
    }

    // Security check: user can NEVER link another user's private lost_items report
    if (lostItemId) {
      const { data: lostRow, error: lostErr } = await adminClient
        .from('lost_items')
        .select('id, reporter_id')
        .eq('id', lostItemId)
        .maybeSingle();

      if (lostErr) {
        throw mapPostgresError(lostErr, 'Failed to verify linked lost report.');
      }
      if (!lostRow) {
        throw new ApiError(404, 'Linked lost item report was not found.');
      }
      if (lostRow.reporter_id !== actor.id && actor.role === 'USER') {
        throw new ApiError(
          403,
          'You cannot link another user\'s private lost report to a claim.',
          'FORBIDDEN_LOST_ITEM_LINK',
        );
      }
    }

    if (matchId) {
      const { data: matchRow, error: matchErr } = await adminClient
        .from('matches')
        .select('id, found_item_id, lost_item_id, status')
        .eq('id', matchId)
        .maybeSingle();

      if (matchErr) {
        throw mapPostgresError(matchErr, 'Failed to verify match link.');
      }
      if (!matchRow || matchRow.found_item_id !== foundItemId) {
        throw new ApiError(400, 'Selected match does not belong to this found item.');
      }
      if (!lostItemId) {
        lostItemId = matchRow.lost_item_id;
      }
    }

    // Explicit active-claim duplicate guard matching uq_claims_active_per_claimant_item
    const { data: activeExisting, error: activeErr } = await adminClient
      .from('claims')
      .select('id, claim_code, status')
      .eq('found_item_id', foundItemId)
      .eq('claimant_id', actor.id)
      .in('status', ['PENDING', 'UNDER_REVIEW', 'APPROVED'])
      .maybeSingle();

    if (activeErr) {
      throw mapPostgresError(activeErr, 'Failed to check active claims.');
    }
    if (activeExisting) {
      throw new ApiError(
        409,
        `You already have an active claim (${activeExisting.claim_code} · ${activeExisting.status}) for this item.`,
        'ACTIVE_CLAIM_EXISTS',
      );
    }

    const claimCode = generateReferenceCode('CLM');
    const uploaded =
      evidenceFiles.length > 0
        ? await uploadMediaBatch({
            domain: 'claim',
            files: evidenceFiles,
            referenceCode: claimCode,
            ownerId: actor.id,
          })
        : { storedValues: [], metadataList: [] };

    const baseClaimPayload = {
      ...(deterministicId ? { id: deterministicId } : {}),
      claim_code: claimCode,
      found_item_id: foundItemId,
      lost_item_id: lostItemId,
      match_id: matchId,
      claimant_id: actor.id,
      ownership_proof: ownershipProof,
      supporting_document_urls: uploaded.storedValues,
      claimant_contact_phone: contactPhone,
      claimant_contact_email: contactEmail,
      status: 'PENDING' as const,
    };

    let { data: inserted, error: insertErr } = await adminClient
      .from('claims')
      .insert({
        ...baseClaimPayload,
        supporting_document_metadata: uploaded.metadataList,
      })
      .select(CLAIM_SELECT)
      .single();

    if (insertErr && isMissingMetadataColumnError(insertErr)) {
      ({ data: inserted, error: insertErr } = await adminClient
        .from('claims')
        .insert(baseClaimPayload)
        .select(CLAIM_SELECT)
        .single());
    }

    if (insertErr || !inserted) {
      if (uploaded.storedValues.length > 0) {
        await cleanupUploadedMediaBatch(
          CLAIM_EVIDENCE_BUCKET,
          uploaded.storedValues,
          uploaded.metadataList,
        );
      }

      if (insertErr?.code === '23505' && deterministicId) {
        const raced = await findExistingClaimById(deterministicId, actor.id);
        if (raced) {
          return { claim: raced, deduplicated: true };
        }
      }
      if (insertErr?.code === '23505') {
        throw new ApiError(
          409,
          'You already have an active claim for this found item.',
          'ACTIVE_CLAIM_EXISTS',
        );
      }
      throw mapPostgresError(insertErr, 'Failed to submit ownership claim.');
    }

    const [claim] = await enrichClaims([inserted as unknown as RawClaimJoined]);

    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'USER_SUBMIT_CLAIM',
      entityType: 'claims',
      entityId: claim.id,
      metadata: {
        claimCode: claim.claim_code,
        foundItemId,
        foundReferenceCode: foundRow.reference_code,
        evidenceCount: uploaded.storedValues.length,
        storageProviders: uploaded.metadataList.map((m) => m.provider),
      },
    });

    await notifyRoles(
      ['STAFF', 'ADMIN'],
      {
        type: 'CLAIM_SUBMITTED',
        title: `New Ownership Claim (${claim.claim_code})`,
        message: `A new ownership claim was submitted for custody item ${foundRow.reference_code} ("${foundRow.title}"). Review required.`,
        entityType: 'claims',
        entityId: claim.id,
        metadata: {
          claimCode: claim.claim_code,
          foundItemId,
          itemTitle: foundRow.title,
          itemCategory: foundRow.category,
          itemReferenceCode: foundRow.reference_code,
        },
      },
      { isDemo: actorIsDemo },
    );

    return { claim, deduplicated: false };
  })().finally(() => {
    if (flightKey) {
      inFlightClaims.delete(flightKey);
    }
  });

  if (flightKey) {
    inFlightClaims.set(flightKey, runPromise);
  }

  return runPromise;
};

export const listClaims = async (
  filters: {
    status?: unknown;
    search?: unknown;
    scope?: unknown;
    page?: unknown;
    limit?: unknown;
  },
  actor: ProfileRow,
): Promise<{
  items: ClaimWithDetails[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> => {
  const adminClient = getSupabaseClient();
  const { page, limit, from, to } = parsePaginationParams(filters);
  const isPrivileged = actor.role === 'STAFF' || actor.role === 'ADMIN';
  const actorIsDemo = isDemoActor(actor);
  const demoScope = await getDemoProfileScope();

  if (isPrivileged && filters.scope !== 'mine' && actorIsDemo && demoScope.ids.length === 0) {
    return {
      items: [],
      pagination: { page, limit, total: 0, totalPages: 1 },
    };
  }

  let query = adminClient
    .from('claims')
    .select(CLAIM_SELECT, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (!isPrivileged || filters.scope === 'mine') {
    query = query.eq('claimant_id', actor.id);
  } else if (actorIsDemo) {
    query = query.in('claimant_id', demoScope.ids);
  } else if (demoScope.ids.length > 0) {
    query = query.not('claimant_id', 'in', `(${demoScope.ids.join(',')})`);
  }

  if (filters.status !== undefined && filters.status !== '' && filters.status !== 'ALL') {
    if (!isValidClaimStatus(filters.status)) {
      throw new ApiError(400, 'Invalid claim status filter.');
    }
    query = query.eq('status', filters.status);
  }

  if (typeof filters.search === 'string' && filters.search.trim()) {
    const term = sanitizePostgrestFilterTerm(filters.search);
    if (term) {
      query = query.or(
        `claim_code.ilike.%${term}%,ownership_proof.ilike.%${term}%,review_notes.ilike.%${term}%`,
      );
    }
  }

  const { data, count, error } = await query;
  if (error) {
    throw mapPostgresError(error, 'Failed to load claims.');
  }

  const items = await enrichClaims((data ?? []) as unknown as RawClaimJoined[]);
  const total = count ?? items.length;
  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const addClaimEvidence = async (
  claimIdInput: unknown,
  input: { ownershipProof?: unknown },
  evidenceInput: Express.Multer.File | Express.Multer.File[] | undefined,
  actor: ProfileRow,
): Promise<ClaimWithDetails> => {
  const claimId = assertValidUuid(claimIdInput, 'claim ID');
  const evidenceFiles = normalizePhotoFiles(evidenceInput);
  const adminClient = getSupabaseClient();

  const { data: existingData, error: findErr } = await adminClient
    .from('claims')
    .select('*')
    .eq('id', claimId)
    .maybeSingle();

  if (findErr) {
    throw mapPostgresError(findErr, 'Failed to inspect claim.');
  }
  if (!existingData) {
    throw new ApiError(404, 'Claim not found.');
  }

  const existing = existingData as ClaimRow;
  if (existing.claimant_id !== actor.id) {
    throw new ApiError(
      403,
      'Access denied. You may only submit evidence on your own claim.',
      'FORBIDDEN_CLAIM_ACCESS',
    );
  }

  if (existing.status !== 'PENDING' && existing.status !== 'UNDER_REVIEW') {
    throw new ApiError(
      400,
      `Cannot update evidence while claim is ${existing.status}.`,
      'INVALID_STATUS_TRANSITION',
    );
  }

  const additionalText = validateOptionalText(
    input.ownershipProof,
    'Additional ownership proof',
    1500,
  );
  if (!additionalText && evidenceFiles.length === 0) {
    throw new ApiError(
      400,
      'Provide updated ownership proof details or attach at least one evidence image.',
    );
  }

  const uploaded =
    evidenceFiles.length > 0
      ? await uploadMediaBatch({
          domain: 'claim',
          files: evidenceFiles,
          referenceCode: existing.claim_code,
          ownerId: actor.id,
        })
      : { storedValues: [], metadataList: [] };

  const updatedProof = additionalText
    ? `${existing.ownership_proof}\n\n[Additional Evidence ${new Date().toISOString()}]:\n${additionalText}`
    : existing.ownership_proof;

  const updatedDocs = [
    ...(existing.supporting_document_urls ?? []),
    ...uploaded.storedValues,
  ];
  const updatedDocMeta = [
    ...(existing.supporting_document_metadata ?? []),
    ...uploaded.metadataList,
  ];

  let { data: updated, error: updErr } = await adminClient
    .from('claims')
    .update({
      ownership_proof: updatedProof,
      supporting_document_urls: updatedDocs,
      supporting_document_metadata: updatedDocMeta,
      status: 'PENDING',
    })
    .eq('id', claimId)
    .select(CLAIM_SELECT)
    .single();

  if (updErr && isMissingMetadataColumnError(updErr)) {
    ({ data: updated, error: updErr } = await adminClient
      .from('claims')
      .update({
        ownership_proof: updatedProof,
        supporting_document_urls: updatedDocs,
        status: 'PENDING',
      })
      .eq('id', claimId)
      .select(CLAIM_SELECT)
      .single());
  }

  if (updErr || !updated) {
    if (uploaded.storedValues.length > 0) {
      await cleanupUploadedMediaBatch(
        CLAIM_EVIDENCE_BUCKET,
        uploaded.storedValues,
        uploaded.metadataList,
      );
    }
    throw mapPostgresError(updErr, 'Failed to attach supporting evidence.');
  }

  const [claim] = await enrichClaims([updated as unknown as RawClaimJoined]);

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'USER_SUBMIT_CLAIM_EVIDENCE',
    entityType: 'claims',
    entityId: claim.id,
    metadata: {
      claimCode: claim.claim_code,
      addedFiles: uploaded.storedValues.length,
    },
  });

  await notifyRoles(
    ['STAFF', 'ADMIN'],
    {
      type: 'CLAIM_SUBMITTED',
      title: `Evidence Added to Claim ${claim.claim_code}`,
      message: `The claimant submitted additional proof for ${claim.claim_code}. Ready for staff review.`,
      entityType: 'claims',
      entityId: claim.id,
      metadata: {
        claimCode: claim.claim_code,
        foundItemId: existing.found_item_id,
      },
    },
    { isDemo: isDemoActor(actor) },
  );

  return claim;
};

export const cancelOwnClaim = async (
  claimIdInput: unknown,
  actor: ProfileRow,
): Promise<ClaimWithDetails> => {
  const claimId = assertValidUuid(claimIdInput, 'claim ID');
  const adminClient = getSupabaseClient();

  const { data: existingData, error: findErr } = await adminClient
    .from('claims')
    .select('*')
    .eq('id', claimId)
    .maybeSingle();

  if (findErr) {
    throw mapPostgresError(findErr, 'Failed to load claim.');
  }
  if (!existingData) {
    throw new ApiError(404, 'Claim not found.');
  }

  const existing = existingData as ClaimRow;
  if (existing.claimant_id !== actor.id) {
    throw new ApiError(
      403,
      'Access denied. You may only cancel your own claims.',
      'FORBIDDEN_CLAIM_ACCESS',
    );
  }
  if (existing.status !== 'PENDING' && existing.status !== 'UNDER_REVIEW') {
    throw new ApiError(
      400,
      `Claim ${existing.claim_code} cannot be cancelled while ${existing.status}.`,
    );
  }

  const { data: updated, error: updErr } = await adminClient
    .from('claims')
    .update({ status: 'CANCELLED' })
    .eq('id', claimId)
    .select(CLAIM_SELECT)
    .single();

  if (updErr || !updated) {
    throw mapPostgresError(updErr, 'Failed to cancel claim.');
  }

  const [claim] = await enrichClaims([updated as unknown as RawClaimJoined]);

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'USER_CANCEL_CLAIM',
    entityType: 'claims',
    entityId: claim.id,
    metadata: { claimCode: claim.claim_code },
  });

  return claim;
};

export const reviewClaim = async (
  claimIdInput: unknown,
  input: {
    action: unknown;
    reviewNotes?: unknown;
    rejectionReason?: unknown;
  },
  actor: ProfileRow,
): Promise<ClaimWithDetails> => {
  const claimId = assertValidUuid(claimIdInput, 'claim ID');
  if (
    input.action !== 'REQUEST_EVIDENCE' &&
    input.action !== 'APPROVE' &&
    input.action !== 'REJECT'
  ) {
    throw new ApiError(
      400,
      'Review action must be REQUEST_EVIDENCE, APPROVE, or REJECT.',
    );
  }

  const reviewNotes = validateOptionalText(input.reviewNotes, 'Review notes', 1000);
  const rejectionReason = validateOptionalText(
    input.rejectionReason,
    'Rejection reason',
    1000,
  );

  if (input.action === 'REQUEST_EVIDENCE' && (!reviewNotes || reviewNotes.length < 5)) {
    throw new ApiError(
      400,
      'Provide clear instructions (at least 5 characters) explaining what additional evidence is needed.',
    );
  }
  if (input.action === 'REJECT' && (!rejectionReason || rejectionReason.length < 5)) {
    throw new ApiError(
      400,
      'Provide a rejection reason (at least 5 characters).',
    );
  }

  const adminClient = getSupabaseClient();
  const { data: existingData, error: findErr } = await adminClient
    .from('claims')
    .select(CLAIM_SELECT)
    .eq('id', claimId)
    .maybeSingle();

  if (findErr) {
    throw mapPostgresError(findErr, 'Failed to inspect claim.');
  }
  if (!existingData) {
    throw new ApiError(404, 'Claim not found.');
  }

  const existing = existingData as unknown as RawClaimJoined;

  const demoScope = await getDemoProfileScope();
  if (demoScope.idSet.has(existing.claimant_id) !== isDemoActor(actor)) {
    throw new ApiError(
      403,
      'Access denied across demo sandbox boundary.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  // Hard security rule: a user can never review or approve their own claim
  if (existing.claimant_id === actor.id) {
    throw new ApiError(
      403,
      'Security policy forbids reviewing or approving your own ownership claim.',
      'SELF_CLAIM_REVIEW_FORBIDDEN',
    );
  }

  if (existing.status === 'COMPLETED' || existing.status === 'CANCELLED') {
    throw new ApiError(
      400,
      `Claim ${existing.claim_code} is already ${existing.status}.`,
    );
  }

  let nextStatus: ClaimRow['status'];
  if (input.action === 'REQUEST_EVIDENCE') {
    if (existing.status === 'APPROVED' || existing.status === 'REJECTED') {
      throw new ApiError(400, `Cannot request evidence for a ${existing.status} claim.`);
    }
    nextStatus = 'UNDER_REVIEW';
  } else if (input.action === 'APPROVE') {
    if (existing.status === 'APPROVED') {
      throw new ApiError(409, `Claim ${existing.claim_code} is already APPROVED.`);
    }
    // Check item hasn't already been claimed/returned or approved under another claim
    const { data: otherApproved } = await adminClient
      .from('claims')
      .select('id, claim_code')
      .eq('found_item_id', existing.found_item_id)
      .eq('status', 'APPROVED')
      .neq('id', claimId)
      .maybeSingle();

    if (otherApproved) {
      throw new ApiError(
        409,
        `Another claim (${otherApproved.claim_code}) is already APPROVED for this found item.`,
        'CONCURRENT_APPROVED_CLAIM',
      );
    }

    if (
      existing.found_item &&
      existing.found_item.status !== 'AVAILABLE' &&
      existing.found_item.status !== 'MATCHED'
    ) {
      throw new ApiError(
        409,
        `Found item is currently ${existing.found_item.status} and cannot be approved for release.`,
      );
    }
    nextStatus = 'APPROVED';
  } else {
    nextStatus = 'REJECTED';
  }

  const { data: updated, error: updErr } = await adminClient
    .from('claims')
    .update({
      status: nextStatus,
      reviewed_by: actor.id,
      reviewed_at: new Date().toISOString(),
      review_notes: reviewNotes,
      rejection_reason: input.action === 'REJECT' ? rejectionReason : existing.rejection_reason,
    })
    .eq('id', claimId)
    .select(CLAIM_SELECT)
    .single();

  if (updErr || !updated) {
    throw mapPostgresError(updErr, 'Failed to update claim review decision.');
  }

  if (nextStatus === 'APPROVED') {
    await adminClient
      .from('found_items')
      .update({ status: 'CLAIMED' })
      .eq('id', existing.found_item_id)
      .in('status', ['AVAILABLE', 'MATCHED']);
  }

  const [claim] = await enrichClaims([updated as unknown as RawClaimJoined]);

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: `STAFF_CLAIM_${input.action}`,
    entityType: 'claims',
    entityId: claim.id,
    metadata: {
      claimCode: claim.claim_code,
      foundItemId: claim.found_item_id,
      nextStatus,
      reviewNotes,
      rejectionReason: input.action === 'REJECT' ? rejectionReason : null,
    },
  });

  const claimantEmail = existing.claimant_profile?.email ?? null;
  const claimNotifMeta = {
    claimCode: claim.claim_code,
    foundItemId: claim.found_item_id,
    itemTitle: claim.found_item?.title ?? null,
    itemCategory: claim.found_item?.category ?? null,
    itemReferenceCode: claim.found_item?.reference_code ?? null,
  };
  if (input.action === 'REQUEST_EVIDENCE') {
    await notifyUser({
      userId: existing.claimant_id,
      type: 'CLAIM_EVIDENCE_REQUESTED',
      title: `Additional Evidence Requested (${claim.claim_code})`,
      message: `Staff requested more details for ${claim.claim_code}: ${reviewNotes}`,
      entityType: 'claims',
      entityId: claim.id,
      metadata: claimNotifMeta,
      sendEmailTo: claimantEmail,
    });
  } else if (input.action === 'APPROVE') {
    await notifyUser({
      userId: existing.claimant_id,
      type: 'CLAIM_APPROVED',
      title: `Claim Approved & Ready for Handover (${claim.claim_code})`,
      message: `Your claim for ${claim.found_item?.reference_code ?? 'custody item'} ("${claim.found_item?.title ?? ''}") is approved. Visit custody desk with verification ID/reference code ${claim.found_item?.reference_code ?? ''}.`,
      entityType: 'claims',
      entityId: claim.id,
      metadata: claimNotifMeta,
      sendEmailTo: claimantEmail,
    });
  } else {
    await notifyUser({
      userId: existing.claimant_id,
      type: 'CLAIM_REJECTED',
      title: `Claim Decision Update (${claim.claim_code})`,
      message: `Claim ${claim.claim_code} was declined: ${rejectionReason}`,
      entityType: 'claims',
      entityId: claim.id,
      metadata: claimNotifMeta,
      sendEmailTo: claimantEmail,
    });
  }

  void broadcastPartitionOperationsUpdate(
    ['STAFF', 'ADMIN'],
    { type: 'STATUS_UPDATED', entityType: 'claims', entityId: claim.id },
    { isDemo: isDemoActor(actor) },
  );

  return claim;
};
