import crypto from 'crypto';
import { getSupabaseClient } from '../config/db';
import {
  ClaimRow,
  FoundItemRow,
  HandoverRow,
  HandoverVerificationMethod,
  ProfileRow,
} from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import { mapPostgresError } from '../utils/supabaseErrors';
import {
  assertValidUuid,
  isValidHandoverMethod,
  parsePaginationParams,
  sanitizePostgrestFilterTerm,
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
  createSignedPhotoUrlMap,
  resolveMediaPresentation,
} from './storageService';

export interface HandoverWithDetails extends HandoverRow {
  claim: Pick<ClaimRow, 'id' | 'claim_code' | 'status' | 'lost_item_id'> | null;
  found_item: (Pick<
    FoundItemRow,
    'id' | 'reference_code' | 'title' | 'category' | 'status'
  > & {
    image_urls?: string[];
    signed_image_urls?: string[];
    thumbnail_urls?: string[];
  }) | null;
  recipient_profile: Pick<
    ProfileRow,
    'id' | 'full_name' | 'email' | 'phone'
  > | null;
  staff_profile: Pick<ProfileRow, 'id' | 'full_name' | 'role'> | null;
}

const HANDOVER_SELECT = `
  *,
  claim:claims (
    id,
    claim_code,
    status,
    lost_item_id
  ),
  found_item:found_items (
    id,
    reference_code,
    title,
    category,
    status,
    image_urls
  ),
  recipient_profile:profiles!handovers_recipient_id_fkey (
    id,
    full_name,
    email,
    phone
  ),
  staff_profile:profiles!handovers_staff_id_fkey (
    id,
    full_name,
    role
  )
`;

export const recordHandover = async (
  input: {
    claimId: unknown;
    foundItemReferenceCode: unknown;
    verificationMethod: unknown;
    recipientIdReference?: unknown;
    verificationCode?: unknown;
    notes?: unknown;
  },
  actor: ProfileRow,
): Promise<HandoverWithDetails> => {
  const claimId = assertValidUuid(input.claimId, 'claim ID');
  const providedRef = validateRequiredText(
    input.foundItemReferenceCode,
    'Found item reference code',
    4,
    60,
  ).toUpperCase();

  if (!isValidHandoverMethod(input.verificationMethod)) {
    throw new ApiError(
      400,
      'Verification method must be QR_CODE, ID_DOCUMENT, OTP, or STAFF_VERIFIED.',
    );
  }
  const verificationMethod: HandoverVerificationMethod = input.verificationMethod;
  const recipientIdReference = validateOptionalText(
    input.recipientIdReference,
    'Recipient ID reference',
    100,
  );
  const rawVerificationCode = validateOptionalText(
    input.verificationCode,
    'Verification code',
    120,
  );
  const notes = validateOptionalText(input.notes, 'Handover notes', 1000);

  const adminClient = getSupabaseClient();

  const { data: claimData, error: claimErr } = await adminClient
    .from('claims')
    .select('*')
    .eq('id', claimId)
    .maybeSingle();

  if (claimErr) {
    throw mapPostgresError(claimErr, 'Failed to read approved claim.');
  }
  if (!claimData) {
    throw new ApiError(404, 'Claim record not found.');
  }

  const claim = claimData as ClaimRow;
  if (claim.status !== 'APPROVED') {
    throw new ApiError(
      409,
      `Handover requires an APPROVED claim. Current claim status is ${claim.status}.`,
      'CLAIM_NOT_APPROVED',
    );
  }

  if (claim.claimant_id === actor.id && actor.role !== 'ADMIN') {
    throw new ApiError(
      403,
      'Staff members cannot record a handover for their own claim.',
      'SELF_HANDOVER_FORBIDDEN',
    );
  }

  const { data: foundData, error: foundErr } = await adminClient
    .from('found_items')
    .select('id, reference_code, title, category, status, logged_by')
    .eq('id', claim.found_item_id)
    .maybeSingle();

  if (foundErr) {
    throw mapPostgresError(foundErr, 'Failed to verify found item.');
  }
  if (!foundData) {
    throw new ApiError(404, 'Found item record not found.');
  }

  const demoScope = await getDemoProfileScope();
  const actorIsDemo = isDemoActor(actor);
  if (
    demoScope.idSet.has(claim.claimant_id) !== actorIsDemo ||
    demoScope.idSet.has((foundData as { logged_by: string }).logged_by) !== actorIsDemo
  ) {
    throw new ApiError(
      403,
      'Access denied across demo sandbox boundary.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  if (foundData.reference_code.toUpperCase() !== providedRef) {
    throw new ApiError(
      400,
      `Found item reference code mismatch. Expected ${foundData.reference_code}.`,
      'REFERENCE_CODE_MISMATCH',
    );
  }

  if (foundData.status === 'RETURNED') {
    throw new ApiError(
      409,
      `Found item ${foundData.reference_code} has already been marked RETURNED.`,
      'ALREADY_RETURNED',
    );
  }

  const { data: recipientProfile, error: recErr } = await adminClient
    .from('profiles')
    .select('id, email, is_active')
    .eq('id', claim.claimant_id)
    .maybeSingle();

  if (recErr || !recipientProfile || !recipientProfile.is_active) {
    throw new ApiError(
      400,
      'Verified active recipient account could not be confirmed.',
    );
  }

  const verificationCodeHash = rawVerificationCode
    ? crypto.createHash('sha256').update(rawVerificationCode).digest('hex')
    : null;

  const { data: inserted, error: insertErr } = await adminClient
    .from('handovers')
    .insert({
      claim_id: claim.id,
      found_item_id: foundData.id,
      recipient_id: claim.claimant_id,
      staff_id: actor.id,
      verification_method: verificationMethod,
      verification_code_hash: verificationCodeHash,
      recipient_id_reference: recipientIdReference,
      notes,
      status: 'COMPLETED',
      handed_over_at: new Date().toISOString(),
    })
    .select(HANDOVER_SELECT)
    .single();

  if (insertErr || !inserted) {
    if (insertErr?.code === '23505') {
      throw new ApiError(
        409,
        `Handover already completed for claim ${claim.claim_code} or item ${foundData.reference_code}.`,
        'HANDOVER_ALREADY_RECORDED',
      );
    }
    throw mapPostgresError(insertErr, 'Failed to record handover.');
  }

  // Consistently update claim, found item, and any linked lost report(s)
  await adminClient
    .from('claims')
    .update({ status: 'COMPLETED' })
    .eq('id', claim.id);

  await adminClient
    .from('found_items')
    .update({ status: 'RETURNED' })
    .eq('id', foundData.id);

  const recoveredLostIds = new Set<string>();
  if (claim.lost_item_id) {
    recoveredLostIds.add(claim.lost_item_id);
  }
  const { data: confirmedMatches } = await adminClient
    .from('matches')
    .select('lost_item_id')
    .eq('found_item_id', foundData.id)
    .eq('status', 'CONFIRMED');

  for (const m of confirmedMatches ?? []) {
    recoveredLostIds.add(m.lost_item_id);
  }

  if (recoveredLostIds.size > 0) {
    await adminClient
      .from('lost_items')
      .update({ status: 'RECOVERED' })
      .in('id', Array.from(recoveredLostIds))
      .eq('reporter_id', claim.claimant_id);
  }

  const baseHandover = inserted as unknown as HandoverWithDetails;
  const handoverMediaMap = await createSignedPhotoUrlMap(
    baseHandover.found_item?.image_urls ?? [],
  );
  const handoverMedia = resolveMediaPresentation(
    baseHandover.found_item?.image_urls ?? [],
    handoverMediaMap,
  );
  const handover: HandoverWithDetails = {
    ...baseHandover,
    found_item: baseHandover.found_item
      ? {
          ...baseHandover.found_item,
          signed_image_urls: handoverMedia.signedUrls,
          thumbnail_urls: handoverMedia.thumbnailUrls,
        }
      : null,
  };

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'STAFF_RECORD_HANDOVER',
    entityType: 'handovers',
    entityId: handover.id,
    metadata: {
      claimCode: claim.claim_code,
      foundReferenceCode: foundData.reference_code,
      verificationMethod,
      recipientId: claim.claimant_id,
    },
  });

  await notifyUser({
    userId: claim.claimant_id,
    type: 'HANDOVER_COMPLETED',
    title: `Item Returned & Recovered (${foundData.reference_code})`,
    message: `Custody handover completed for "${foundData.title}" (${foundData.reference_code}) under claim ${claim.claim_code}. Your item status is now RECOVERED.`,
    entityType: 'handovers',
    entityId: handover.id,
    metadata: {
      claimId: claim.id,
      foundItemId: foundData.id,
      itemTitle: foundData.title,
      itemCategory: foundData.category,
      itemReferenceCode: foundData.reference_code,
    },
    sendEmailTo: recipientProfile.email,
  });

  await notifyRoles(
    ['ADMIN'],
    {
      type: 'HANDOVER_COMPLETED',
      title: `Handover Completed (${foundData.reference_code})`,
      message: `Staff completed custody release for ${foundData.reference_code} (Claim ${claim.claim_code}).`,
      entityType: 'handovers',
      entityId: handover.id,
      metadata: {
        claimId: claim.id,
        foundItemId: foundData.id,
        itemTitle: foundData.title,
        itemCategory: foundData.category,
        itemReferenceCode: foundData.reference_code,
      },
    },
    { isDemo: actorIsDemo },
  );

  void broadcastPartitionOperationsUpdate(
    ['STAFF'],
    { type: 'HANDOVER_COMPLETED', entityType: 'handovers', entityId: handover.id },
    { isDemo: actorIsDemo },
  );

  return handover;
};

export const listHandovers = async (
  filters: { search?: unknown; scope?: unknown; page?: unknown; limit?: unknown },
  actor: ProfileRow,
): Promise<{
  items: HandoverWithDetails[];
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
    .from('handovers')
    .select(HANDOVER_SELECT, { count: 'exact' })
    .order('handed_over_at', { ascending: false })
    .range(from, to);

  if (!isPrivileged || filters.scope === 'mine') {
    query = query.eq('recipient_id', actor.id);
  } else if (actorIsDemo) {
    query = query.in('recipient_id', demoScope.ids);
  } else if (demoScope.ids.length > 0) {
    query = query.not('recipient_id', 'in', `(${demoScope.ids.join(',')})`);
  }

  if (typeof filters.search === 'string' && filters.search.trim()) {
    const term = sanitizePostgrestFilterTerm(filters.search);
    if (term) {
      query = query.or(
        `recipient_id_reference.ilike.%${term}%,notes.ilike.%${term}%,verification_method.ilike.%${term}%`,
      );
    }
  }

  const { data, count, error } = await query;
  if (error) {
    throw mapPostgresError(error, 'Failed to load handovers.');
  }

  const rawItems = (data ?? []) as unknown as HandoverWithDetails[];
  const allPaths = Array.from(
    new Set(rawItems.flatMap((h) => h.found_item?.image_urls ?? []).filter(Boolean)),
  );
  const urlMap = await createSignedPhotoUrlMap(allPaths);
  const items = rawItems.map((h) => {
    if (!h.found_item) return h;
    const media = resolveMediaPresentation(h.found_item.image_urls ?? [], urlMap);
    return {
      ...h,
      found_item: {
        ...h.found_item,
        signed_image_urls: media.signedUrls,
        thumbnail_urls: media.thumbnailUrls,
      },
    };
  });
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
