import { getSupabaseClient } from '../config/db';
import {
  FoundItemRow,
  Json,
  LostItemRow,
  MatchRow,
  MatchStatus,
  ProfileRow,
} from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import { haversineDistanceKm } from '../utils/geo';
import { logger } from '../utils/logger';
import { mapPostgresError } from '../utils/supabaseErrors';
import {
  assertValidUuid,
  isValidMatchStatus,
  parsePaginationParams,
  validateOptionalText,
} from '../utils/validation';
import { recordAuditLog } from './auditService';
import { getDemoProfileScope, isDemoActor } from './demoService';
import { loadGeoMetadataMap, resolveRowGeoFields } from './locationService';
import { notifyRoles, notifyUser } from './notificationService';
import {
  createSignedLostPhotoUrlMap,
  createSignedPhotoUrlMap,
} from './storageService';

export const MATCH_WEIGHTS = {
  image: 0.35,
  text: 0.30,
  location: 0.20,
  time: 0.10,
  category: 0.05,
} as const;

const MIN_CANDIDATE_SCORE = 0.42;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'near',
  'that',
  'this',
  'item',
  'lost',
  'found',
  'into',
  'inside',
  'room',
  'floor',
  'area',
]);

const tokenize = (parts: Array<string | null | undefined>): string[] => {
  const tokens = new Set<string>();
  for (const part of parts) {
    if (!part) continue;
    const words = part
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
    for (const w of words) {
      tokens.add(w);
    }
  }
  return Array.from(tokens);
};

const diceTokenOverlap = (aTokens: string[], bTokens: string[]): { score: number; matched: string[] } => {
  if (aTokens.length === 0 || bTokens.length === 0) {
    return { score: 0, matched: [] };
  }
  const bSet = new Set(bTokens);
  const matched = aTokens.filter((t) => bSet.has(t));
  const score = (2 * matched.length) / (aTokens.length + bTokens.length);
  return { score: Math.min(1, score), matched };
};

const computePairScore = (
  lost: LostItemRow,
  found: FoundItemRow,
): { similarityScore: number; matchReasons: Json } => {
  const lostTextTokens = tokenize([
    lost.title,
    lost.title,
    lost.brand,
    lost.color,
    lost.description,
    lost.distinctive_features,
  ]);
  const foundTextTokens = tokenize([
    found.title,
    found.title,
    found.brand,
    found.color,
    found.description,
    found.distinctive_features,
  ]);

  const textOverlap = diceTokenOverlap(lostTextTokens, foundTextTokens);
  let textScore = textOverlap.score;

  // Boost verified exact brand or color overlap when both sides specify them
  if (
    lost.brand &&
    found.brand &&
    lost.brand.trim().toLowerCase() === found.brand.trim().toLowerCase()
  ) {
    textScore = Math.min(1, textScore + 0.2);
  }
  if (
    lost.color &&
    found.color &&
    lost.color.trim().toLowerCase() === found.color.trim().toLowerCase()
  ) {
    textScore = Math.min(1, textScore + 0.15);
  }

  // Location similarity (Haversine geographic proximity when coordinates are present + text overlap)
  const lostLocTokens = tokenize([lost.lost_location, lost.city, lost.area]);
  const foundLocTokens = tokenize([found.found_location, found.city, found.area]);
  const locOverlap = diceTokenOverlap(lostLocTokens, foundLocTokens);
  let textLocationScore = locOverlap.score;
  const normLostLoc = lost.lost_location.trim().toLowerCase();
  const normFoundLoc = found.found_location.trim().toLowerCase();
  if (
    normLostLoc &&
    normFoundLoc &&
    (normLostLoc.includes(normFoundLoc) || normFoundLoc.includes(normLostLoc))
  ) {
    textLocationScore = Math.max(textLocationScore, 0.85);
  }

  const distanceKm = haversineDistanceKm(
    lost.latitude,
    lost.longitude,
    found.latitude,
    found.longitude,
  );
  let geoScore: number | null = null;
  if (distanceKm !== null) {
    if (distanceKm <= 0.5) geoScore = 1.0;
    else if (distanceKm <= 2) geoScore = 0.9;
    else if (distanceKm <= 5) geoScore = 0.78;
    else if (distanceKm <= 10) geoScore = 0.62;
    else if (distanceKm <= 25) geoScore = 0.4;
    else if (distanceKm <= 50) geoScore = 0.18;
    else geoScore = 0.05;
  }

  let locationScore = textLocationScore;
  if (geoScore !== null) {
    if (distanceKm !== null && distanceKm <= 25) {
      locationScore = Math.max(geoScore, geoScore * 0.7 + textLocationScore * 0.3);
    } else {
      // Far geographic separation dampens coincidentally similar building/venue labels
      locationScore = Math.min(geoScore * 0.75 + textLocationScore * 0.25, 0.35);
    }
  }

  // Time proximity (items found at or shortly after loss receive strongest score)
  const lostMs = new Date(lost.lost_at).getTime();
  const foundMs = new Date(found.found_at).getTime();
  const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);
  let timeScore = 0;
  let timeReason = 'Timestamps could not be correlated.';
  if (!Number.isNaN(lostMs) && !Number.isNaN(foundMs)) {
    if (diffHours >= -6 && diffHours <= 48) {
      timeScore = 1.0;
      timeReason = `Found within ${Math.max(0, Math.round(diffHours))}h of reported loss window.`;
    } else if (diffHours > 48 && diffHours <= 24 * 14) {
      timeScore = Math.max(0.35, 1 - diffHours / (24 * 21));
      timeReason = `Found ~${Math.round(diffHours / 24)} days after reported loss.`;
    } else if (diffHours > 24 * 14 && diffHours <= 24 * 45) {
      timeScore = 0.2;
      timeReason = `Found ~${Math.round(diffHours / 24)} days after reported loss.`;
    } else if (diffHours < -6 && diffHours >= -48) {
      timeScore = 0.25;
      timeReason = 'Found shortly before reported timestamp (possible approximate time entry).';
    } else {
      timeScore = 0;
      timeReason = 'Found timestamp is far outside reported loss timeframe.';
    }
  }

  // Category similarity
  const sameCategory =
    lost.category.trim().toLowerCase() === found.category.trim().toLowerCase();
  const categoryScore = sameCategory
    ? 1.0
    : lost.category.trim().toLowerCase() === 'other' ||
        found.category.trim().toLowerCase() === 'other'
      ? 0.35
      : 0;

  // Image similarity is strictly marked unavailable unless an actual AI image service is integrated
  const availableWeight =
    MATCH_WEIGHTS.text +
    MATCH_WEIGHTS.location +
    MATCH_WEIGHTS.time +
    MATCH_WEIGHTS.category;

  const rawWeightedSum =
    textScore * MATCH_WEIGHTS.text +
    locationScore * MATCH_WEIGHTS.location +
    timeScore * MATCH_WEIGHTS.time +
    categoryScore * MATCH_WEIGHTS.category;

  const normalizedScore =
    availableWeight > 0 ? Math.min(1, Math.max(0, rawWeightedSum / availableWeight)) : 0;
  const similarityScore = Math.round(normalizedScore * 10000) / 10000;

  const reasons: string[] = [];
  if (sameCategory) {
    reasons.push(`Same category (${found.category})`);
  }
  if (textOverlap.matched.length > 0) {
    reasons.push(`Matched descriptors: ${textOverlap.matched.slice(0, 6).join(', ')}`);
  }
  if (distanceKm !== null) {
    if (distanceKm <= 25) {
      reasons.push(`Geographic distance: ${distanceKm} km apart`);
    } else {
      reasons.push(`Geographic distance: ${distanceKm} km apart (outside 25 km local radius)`);
    }
  } else if (locationScore >= 0.4) {
    reasons.push(`Location match (${Math.round(locationScore * 100)}%): "${lost.lost_location}" vs "${found.found_location}"`);
  }
  if (timeScore >= 0.35) {
    reasons.push(timeReason);
  }
  reasons.push('Image similarity unavailable (no image AI service configured); scored on verified text, location, time, and category signals.');

  const matchReasons: Json = {
    weightsConfigured: { ...MATCH_WEIGHTS },
    availableWeightRatio: availableWeight,
    signals: {
      image: {
        available: false,
        weight: MATCH_WEIGHTS.image,
        score: null,
        weightedContribution: 0,
        note: 'Image AI similarity service not configured',
      },
      text: {
        available: true,
        weight: MATCH_WEIGHTS.text,
        score: Math.round(textScore * 10000) / 10000,
        matchedTerms: textOverlap.matched,
      },
      location: {
        available: true,
        weight: MATCH_WEIGHTS.location,
        score: Math.round(locationScore * 10000) / 10000,
        ...(distanceKm !== null ? { distanceKm } : {}),
        ...(geoScore !== null ? { geoScore: Math.round(geoScore * 10000) / 10000 } : {}),
      },
      time: {
        available: true,
        weight: MATCH_WEIGHTS.time,
        score: Math.round(timeScore * 10000) / 10000,
        note: timeReason,
      },
      category: {
        available: true,
        weight: MATCH_WEIGHTS.category,
        score: categoryScore,
      },
    },
    reasons,
  };

  return { similarityScore, matchReasons };
};

export interface MatchWithItems extends MatchRow {
  lost_item: (LostItemRow & { signed_image_urls: string[] }) | null;
  found_item: {
    id: string;
    reference_code: string;
    title: string;
    description: string;
    category: string;
    brand: string | null;
    color: string | null;
    found_location: string;
    found_at: string;
    status: FoundItemRow['status'];
    signed_image_urls: string[];
    distinctive_features?: string | null;
  } | null;
}

const upsertCandidateMatch = async (
  lost: LostItemRow,
  found: FoundItemRow,
  similarityScore: number,
  matchReasons: Json,
): Promise<{ createdOrUpdated: boolean; isNewPending: boolean; matchId?: string }> => {
  const adminClient = getSupabaseClient();

  const { data: existing, error: selErr } = await adminClient
    .from('matches')
    .select('id, status')
    .eq('lost_item_id', lost.id)
    .eq('found_item_id', found.id)
    .maybeSingle();

  if (selErr) {
    logger.warn(`Match lookup skipped: ${selErr.message}`);
    return { createdOrUpdated: false, isNewPending: false };
  }

  if (existing && (existing.status === 'CONFIRMED' || existing.status === 'REJECTED')) {
    return { createdOrUpdated: false, isNewPending: false, matchId: existing.id };
  }

  if (similarityScore < MIN_CANDIDATE_SCORE) {
    if (existing && existing.status === 'PENDING') {
      await adminClient
        .from('matches')
        .update({ status: 'EXPIRED', similarity_score: similarityScore, match_reasons: matchReasons })
        .eq('id', existing.id);
    }
    return { createdOrUpdated: false, isNewPending: false };
  }

  if (existing) {
    const { error: updErr } = await adminClient
      .from('matches')
      .update({
        similarity_score: similarityScore,
        match_source: 'RULE_BASED',
        match_reasons: matchReasons,
        status: 'PENDING',
      })
      .eq('id', existing.id);

    if (updErr) {
      logger.warn(`Failed updating pending match ${existing.id}: ${updErr.message}`);
      return { createdOrUpdated: false, isNewPending: false };
    }
    return { createdOrUpdated: true, isNewPending: false, matchId: existing.id };
  }

  const { data: inserted, error: insErr } = await adminClient
    .from('matches')
    .insert({
      lost_item_id: lost.id,
      found_item_id: found.id,
      similarity_score: similarityScore,
      match_source: 'RULE_BASED',
      match_reasons: matchReasons,
      status: 'PENDING',
    })
    .select('id')
    .single();

  if (insErr || !inserted) {
    logger.warn(`Match insert skipped: ${insErr?.message ?? 'empty'}`);
    return { createdOrUpdated: false, isNewPending: false };
  }

  return { createdOrUpdated: true, isNewPending: true, matchId: inserted.id };
};

export const recomputeMatchesForLostItem = async (
  lostItemId: string,
): Promise<{ evaluated: number; candidatesUpserted: number }> => {
  const adminClient = getSupabaseClient();
  const { data: lostData, error: lostErr } = await adminClient
    .from('lost_items')
    .select('*')
    .eq('id', lostItemId)
    .maybeSingle();

  if (lostErr || !lostData) {
    return { evaluated: 0, candidatesUpserted: 0 };
  }

  const lost = lostData as LostItemRow;
  if (lost.status !== 'OPEN' && lost.status !== 'MATCHED') {
    return { evaluated: 0, candidatesUpserted: 0 };
  }

  const demoScope = await getDemoProfileScope();
  const lostIsDemo = demoScope.idSet.has(lost.reporter_id);
  if (lostIsDemo && demoScope.ids.length === 0) {
    return { evaluated: 0, candidatesUpserted: 0 };
  }

  let foundQuery = adminClient
    .from('found_items')
    .select('*')
    .in('status', ['AVAILABLE', 'MATCHED'])
    .order('found_at', { ascending: false })
    .limit(100);

  if (lostIsDemo) {
    foundQuery = foundQuery.in('logged_by', demoScope.ids);
  } else if (demoScope.ids.length > 0) {
    foundQuery = foundQuery.not('logged_by', 'in', `(${demoScope.ids.join(',')})`);
  }

  const { data: foundRows, error: foundErr } = await foundQuery;

  if (foundErr || !foundRows) {
    return { evaluated: 0, candidatesUpserted: 0 };
  }

  const [lostGeoMap, foundGeoMap] = await Promise.all([
    loadGeoMetadataMap('lost_items', [lost.id]),
    loadGeoMetadataMap(
      'found_items',
      foundRows.map((f) => String(f.id)),
    ),
  ]);
  const enrichedLost: LostItemRow = {
    ...lost,
    ...resolveRowGeoFields(lost, lostGeoMap),
  };

  let candidatesUpserted = 0;
  for (const rawFound of foundRows) {
    const baseFound = rawFound as FoundItemRow;
    const found: FoundItemRow = {
      ...baseFound,
      ...resolveRowGeoFields(baseFound, foundGeoMap),
    };
    const { similarityScore, matchReasons } = computePairScore(enrichedLost, found);
    const res = await upsertCandidateMatch(lost, found, similarityScore, matchReasons);
    if (res.createdOrUpdated) {
      candidatesUpserted += 1;
      if (res.isNewPending && res.matchId) {
        void notifyRoles(
          ['STAFF', 'ADMIN'],
          {
            type: 'MATCH_FOUND',
            title: `New Match Candidate (${Math.round(similarityScore * 100)}%)`,
            message: `Lost ${lost.reference_code} ("${lost.title}") matched with Found ${found.reference_code} ("${found.title}"). Review required.`,
            entityType: 'matches',
            entityId: res.matchId,
            metadata: {
              lostItemId: lost.id,
              foundItemId: found.id,
              itemTitle: found.title,
              itemCategory: found.category,
              itemReferenceCode: found.reference_code,
            },
          },
          { isDemo: lostIsDemo },
        );
      }
    }
  }

  return { evaluated: foundRows.length, candidatesUpserted };
};

export const recomputeMatchesForFoundItem = async (
  foundItemId: string,
): Promise<{ evaluated: number; candidatesUpserted: number }> => {
  const adminClient = getSupabaseClient();
  const { data: foundData, error: foundErr } = await adminClient
    .from('found_items')
    .select('*')
    .eq('id', foundItemId)
    .maybeSingle();

  if (foundErr || !foundData) {
    return { evaluated: 0, candidatesUpserted: 0 };
  }

  const found = foundData as FoundItemRow;
  if (found.status !== 'AVAILABLE' && found.status !== 'MATCHED') {
    return { evaluated: 0, candidatesUpserted: 0 };
  }

  const demoScope = await getDemoProfileScope();
  const foundIsDemo = demoScope.idSet.has(found.logged_by);
  if (foundIsDemo && demoScope.ids.length === 0) {
    return { evaluated: 0, candidatesUpserted: 0 };
  }

  let lostQuery = adminClient
    .from('lost_items')
    .select('*')
    .in('status', ['OPEN', 'MATCHED'])
    .order('lost_at', { ascending: false })
    .limit(100);

  if (foundIsDemo) {
    lostQuery = lostQuery.in('reporter_id', demoScope.ids);
  } else if (demoScope.ids.length > 0) {
    lostQuery = lostQuery.not('reporter_id', 'in', `(${demoScope.ids.join(',')})`);
  }

  const { data: lostRows, error: lostErr } = await lostQuery;

  if (lostErr || !lostRows) {
    return { evaluated: 0, candidatesUpserted: 0 };
  }

  const [foundGeoMap, lostGeoMap] = await Promise.all([
    loadGeoMetadataMap('found_items', [found.id]),
    loadGeoMetadataMap(
      'lost_items',
      lostRows.map((l) => String(l.id)),
    ),
  ]);
  const enrichedFound: FoundItemRow = {
    ...found,
    ...resolveRowGeoFields(found, foundGeoMap),
  };

  let candidatesUpserted = 0;
  for (const rawLost of lostRows) {
    const baseLost = rawLost as LostItemRow;
    const lost: LostItemRow = {
      ...baseLost,
      ...resolveRowGeoFields(baseLost, lostGeoMap),
    };
    const { similarityScore, matchReasons } = computePairScore(lost, enrichedFound);
    const res = await upsertCandidateMatch(lost, found, similarityScore, matchReasons);
    if (res.createdOrUpdated) {
      candidatesUpserted += 1;
      if (res.isNewPending && res.matchId) {
        void notifyRoles(
          ['STAFF', 'ADMIN'],
          {
            type: 'MATCH_FOUND',
            title: `New Match Candidate (${Math.round(similarityScore * 100)}%)`,
            message: `Found ${found.reference_code} ("${found.title}") matched with Lost ${lost.reference_code} ("${lost.title}"). Review required.`,
            entityType: 'matches',
            entityId: res.matchId,
            metadata: {
              lostItemId: lost.id,
              foundItemId: found.id,
              itemTitle: found.title,
              itemCategory: found.category,
              itemReferenceCode: found.reference_code,
            },
          },
          { isDemo: foundIsDemo },
        );
      }
    }
  }

  return { evaluated: lostRows.length, candidatesUpserted };
};

export const recomputeAllOpenMatches = async (actor?: ProfileRow): Promise<{
  pairsEvaluated: number;
  candidatesUpserted: number;
}> => {
  const adminClient = getSupabaseClient();
  const demoScope = await getDemoProfileScope();
  const actorIsDemo = actor ? isDemoActor(actor) : undefined;

  if (actorIsDemo === true && demoScope.ids.length === 0) {
    return { pairsEvaluated: 0, candidatesUpserted: 0 };
  }

  let lostQuery = adminClient
    .from('lost_items')
    .select('*')
    .in('status', ['OPEN', 'MATCHED'])
    .limit(100);
  let foundQuery = adminClient
    .from('found_items')
    .select('*')
    .in('status', ['AVAILABLE', 'MATCHED'])
    .limit(100);

  if (actorIsDemo === true) {
    lostQuery = lostQuery.in('reporter_id', demoScope.ids);
    foundQuery = foundQuery.in('logged_by', demoScope.ids);
  } else if (actorIsDemo === false && demoScope.ids.length > 0) {
    lostQuery = lostQuery.not('reporter_id', 'in', `(${demoScope.ids.join(',')})`);
    foundQuery = foundQuery.not('logged_by', 'in', `(${demoScope.ids.join(',')})`);
  }

  const [{ data: lostRows }, { data: foundRows }] = await Promise.all([
    lostQuery,
    foundQuery,
  ]);

  const baseLostList = (lostRows ?? []) as LostItemRow[];
  const baseFoundList = (foundRows ?? []) as FoundItemRow[];

  const [lostGeoMap, foundGeoMap] = await Promise.all([
    loadGeoMetadataMap(
      'lost_items',
      baseLostList.map((l) => l.id),
    ),
    loadGeoMetadataMap(
      'found_items',
      baseFoundList.map((f) => f.id),
    ),
  ]);

  const lostList = baseLostList.map((l) => ({
    ...l,
    ...resolveRowGeoFields(l, lostGeoMap),
  }));
  const foundList = baseFoundList.map((f) => ({
    ...f,
    ...resolveRowGeoFields(f, foundGeoMap),
  }));

  let pairsEvaluated = 0;
  let candidatesUpserted = 0;
  for (const lost of lostList) {
    const lostIsDemo = demoScope.idSet.has(lost.reporter_id);
    for (const found of foundList) {
      if (lostIsDemo !== demoScope.idSet.has(found.logged_by)) {
        continue;
      }
      pairsEvaluated += 1;
      const { similarityScore, matchReasons } = computePairScore(lost, found);
      const res = await upsertCandidateMatch(lost, found, similarityScore, matchReasons);
      if (res.createdOrUpdated) {
        candidatesUpserted += 1;
      }
    }
  }

  return {
    pairsEvaluated,
    candidatesUpserted,
  };
};

export const listMatches = async (
  filters: { status?: unknown; page?: unknown; limit?: unknown },
  actor: ProfileRow,
): Promise<{
  items: MatchWithItems[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> => {
  const adminClient = getSupabaseClient();
  const { page, limit, from, to } = parsePaginationParams(filters);
  const isPrivileged = actor.role === 'STAFF' || actor.role === 'ADMIN';
  const actorIsDemo = isDemoActor(actor);
  const demoScope = await getDemoProfileScope();

  let allowedLostIds: string[] | null = null;
  let demoLostIds: string[] = [];

  if (!isPrivileged) {
    const { data: ownLost, error: ownErr } = await adminClient
      .from('lost_items')
      .select('id')
      .eq('reporter_id', actor.id);

    if (ownErr) {
      throw mapPostgresError(ownErr, 'Failed to resolve user lost reports.');
    }

    allowedLostIds = (ownLost ?? []).map((r) => r.id);
    if (allowedLostIds.length === 0) {
      return {
        items: [],
        pagination: { page, limit, total: 0, totalPages: 1 },
      };
    }
  } else if (demoScope.ids.length > 0) {
    const { data: demoLostRows, error: demoLostErr } = await adminClient
      .from('lost_items')
      .select('id')
      .in('reporter_id', demoScope.ids);

    if (demoLostErr) {
      throw mapPostgresError(demoLostErr, 'Failed to resolve demo match partition.');
    }

    demoLostIds = (demoLostRows ?? []).map((r) => r.id);
    if (actorIsDemo && demoLostIds.length === 0) {
      return {
        items: [],
        pagination: { page, limit, total: 0, totalPages: 1 },
      };
    }
  } else if (actorIsDemo) {
    return {
      items: [],
      pagination: { page, limit, total: 0, totalPages: 1 },
    };
  }

  let query = adminClient
    .from('matches')
    .select(
      `
      *,
      lost_item:lost_items (*),
      found_item:found_items (*)
    `,
      { count: 'exact' },
    )
    .order('similarity_score', { ascending: false })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (!isPrivileged && allowedLostIds) {
    // Strictly align with RLS matches_user_select_own_confirmed: USER sees only CONFIRMED own matches
    query = query.in('lost_item_id', allowedLostIds).eq('status', 'CONFIRMED');
  } else {
    if (actorIsDemo) {
      query = query.in('lost_item_id', demoLostIds);
    } else if (demoLostIds.length > 0) {
      query = query.not('lost_item_id', 'in', `(${demoLostIds.join(',')})`);
    }

    if (filters.status !== undefined && filters.status !== '' && filters.status !== 'ALL') {
      if (!isValidMatchStatus(filters.status)) {
        throw new ApiError(400, 'Invalid match status filter.');
      }
      query = query.eq('status', filters.status);
    }
  }

  const { data, count, error } = await query;
  if (error) {
    throw mapPostgresError(error, 'Failed to load matches.');
  }

  const rawRows = (data ?? []) as unknown as Array<
    MatchRow & { lost_item: LostItemRow | null; found_item: FoundItemRow | null }
  >;

  const foundPaths = rawRows.flatMap((r) => r.found_item?.image_urls ?? []);
  const lostPaths = rawRows.flatMap((r) => r.lost_item?.image_urls ?? []);
  const [foundUrlMap, lostUrlMap] = await Promise.all([
    createSignedPhotoUrlMap(foundPaths),
    createSignedLostPhotoUrlMap(lostPaths),
  ]);

  const items: MatchWithItems[] = rawRows.map((row) => ({
    ...row,
    lost_item: row.lost_item
      ? {
          ...row.lost_item,
          signed_image_urls: (row.lost_item.image_urls ?? [])
            .map((p) => lostUrlMap[p])
            .filter((u): u is string => Boolean(u)),
        }
      : null,
    found_item: row.found_item
      ? {
          id: row.found_item.id,
          reference_code: row.found_item.reference_code,
          title: row.found_item.title,
          description: row.found_item.description,
          category: row.found_item.category,
          brand: row.found_item.brand,
          color: row.found_item.color,
          found_location: row.found_item.found_location,
          found_at: row.found_item.found_at,
          status: row.found_item.status,
          ...(isPrivileged
            ? { distinctive_features: row.found_item.distinctive_features }
            : {}),
          signed_image_urls: (row.found_item.image_urls ?? [])
            .map((p) => foundUrlMap[p])
            .filter((u): u is string => Boolean(u)),
        }
      : null,
  }));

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

export const reviewMatch = async (
  matchIdInput: unknown,
  input: { status: unknown; reviewNotes?: unknown },
  actor: ProfileRow,
): Promise<MatchWithItems> => {
  const matchId = assertValidUuid(matchIdInput, 'match ID');
  if (input.status !== 'CONFIRMED' && input.status !== 'REJECTED') {
    throw new ApiError(400, 'Match review decision must be CONFIRMED or REJECTED.');
  }
  const decision: MatchStatus = input.status;
  const reviewNotes = validateOptionalText(input.reviewNotes, 'Review notes', 1000);

  const adminClient = getSupabaseClient();
  const { data: existingData, error: fetchErr } = await adminClient
    .from('matches')
    .select(
      `
      *,
      lost_item:lost_items (*),
      found_item:found_items (*)
    `,
    )
    .eq('id', matchId)
    .maybeSingle();

  if (fetchErr) {
    throw mapPostgresError(fetchErr, 'Failed to read match record.');
  }
  if (!existingData) {
    throw new ApiError(404, 'Match record not found.');
  }

  const existing = existingData as unknown as MatchRow & {
    lost_item: LostItemRow | null;
    found_item: FoundItemRow | null;
  };

  const demoScope = await getDemoProfileScope();
  const actorIsDemo = isDemoActor(actor);
  const lostIsDemo = existing.lost_item
    ? demoScope.idSet.has(existing.lost_item.reporter_id)
    : actorIsDemo;
  const foundIsDemo = existing.found_item
    ? demoScope.idSet.has(existing.found_item.logged_by)
    : actorIsDemo;
  if (lostIsDemo !== actorIsDemo || foundIsDemo !== actorIsDemo) {
    throw new ApiError(
      403,
      'Access denied across demo sandbox boundary.',
      'DEMO_SANDBOX_RESTRICTION',
    );
  }

  if (
    existing.lost_item &&
    existing.lost_item.reporter_id === actor.id &&
    actor.role !== 'ADMIN'
  ) {
    throw new ApiError(
      403,
      'You cannot review a match associated with your own lost item report.',
      'SELF_MATCH_REVIEW_FORBIDDEN',
    );
  }

  const { data: updated, error: updErr } = await adminClient
    .from('matches')
    .update({
      status: decision,
      reviewed_by: actor.id,
      reviewed_at: new Date().toISOString(),
      review_notes: reviewNotes,
    })
    .eq('id', matchId)
    .select(
      `
      *,
      lost_item:lost_items (*),
      found_item:found_items (*)
    `,
    )
    .single();

  if (updErr || !updated) {
    throw mapPostgresError(updErr, 'Failed to update match status.');
  }

  const updatedMatch = updated as unknown as MatchRow & {
    lost_item: LostItemRow | null;
    found_item: FoundItemRow | null;
  };

  if (decision === 'CONFIRMED') {
    if (existing.lost_item?.status === 'OPEN') {
      await adminClient
        .from('lost_items')
        .update({ status: 'MATCHED' })
        .eq('id', existing.lost_item.id)
        .eq('status', 'OPEN');
    }
    if (existing.found_item?.status === 'AVAILABLE') {
      await adminClient
        .from('found_items')
        .update({ status: 'MATCHED' })
        .eq('id', existing.found_item.id)
        .eq('status', 'AVAILABLE');
    }

    if (existing.lost_item) {
      const { data: reporter } = await adminClient
        .from('profiles')
        .select('email')
        .eq('id', existing.lost_item.reporter_id)
        .maybeSingle();

      const scorePct = Math.round(Number(existing.similarity_score) * 100);
      await notifyUser({
        userId: existing.lost_item.reporter_id,
        type: 'MATCH_FOUND',
        title: `Match Confirmed for ${existing.lost_item.reference_code} (${scorePct}%)`,
        message: `Staff identified a potential custody match (${existing.found_item?.reference_code ?? 'Found Item'}: "${existing.found_item?.title ?? ''}"). Sign in to review and submit an ownership claim.`,
        entityType: 'matches',
        entityId: updatedMatch.id,
        metadata: {
          lostItemId: existing.lost_item_id,
          foundItemId: existing.found_item_id,
          similarityScore: existing.similarity_score,
        },
        sendEmailTo: reporter?.email ?? null,
      });
    }
  }

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: `STAFF_MATCH_${decision}`,
    entityType: 'matches',
    entityId: updatedMatch.id,
    metadata: {
      lostItemId: updatedMatch.lost_item_id,
      foundItemId: updatedMatch.found_item_id,
      similarityScore: updatedMatch.similarity_score,
      reviewNotes,
    },
  });

  const [foundUrlMap, lostUrlMap] = await Promise.all([
    createSignedPhotoUrlMap(updatedMatch.found_item?.image_urls ?? []),
    createSignedLostPhotoUrlMap(updatedMatch.lost_item?.image_urls ?? []),
  ]);

  return {
    ...updatedMatch,
    lost_item: updatedMatch.lost_item
      ? {
          ...updatedMatch.lost_item,
          signed_image_urls: (updatedMatch.lost_item.image_urls ?? [])
            .map((p) => lostUrlMap[p])
            .filter((u): u is string => Boolean(u)),
        }
      : null,
    found_item: updatedMatch.found_item
      ? {
          id: updatedMatch.found_item.id,
          reference_code: updatedMatch.found_item.reference_code,
          title: updatedMatch.found_item.title,
          description: updatedMatch.found_item.description,
          category: updatedMatch.found_item.category,
          brand: updatedMatch.found_item.brand,
          color: updatedMatch.found_item.color,
          found_location: updatedMatch.found_item.found_location,
          found_at: updatedMatch.found_item.found_at,
          status: updatedMatch.found_item.status,
          distinctive_features: updatedMatch.found_item.distinctive_features,
          signed_image_urls: (updatedMatch.found_item.image_urls ?? [])
            .map((p) => foundUrlMap[p])
            .filter((u): u is string => Boolean(u)),
        }
      : null,
  };
};
