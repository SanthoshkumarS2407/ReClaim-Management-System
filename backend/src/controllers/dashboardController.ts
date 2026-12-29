import { RequestHandler } from 'express';
import { getSupabaseClient } from '../config/db';
import { getCloudinaryStatusSummary } from '../config/env';
import { ProfileRow, UserRole } from '../models/database.types';
import { getDemoProfileScope, isDemoActor } from '../services/demoService';
import { getSmtpStatusSummary } from '../services/emailService';
import { ApiError } from '../utils/ApiError';
import { mapPostgresError } from '../utils/supabaseErrors';

export interface DashboardChartsPayload {
  categoryBreakdown: Array<{ category: string; lost: number; found: number }>;
  statusDistribution: Array<{ status: string; count: number }>;
  dailyActivity: Array<{ date: string; lost: number; found: number; claims: number }>;
}

const buildDashboardCharts = (options: {
  lostRows: Array<{ category: string; status: string; created_at: string }>;
  foundRows: Array<{ category: string; status: string; created_at: string }>;
  claimRows: Array<{ status: string; created_at: string }>;
}): DashboardChartsPayload => {
  const categoryMap = new Map<string, { lost: number; found: number }>();
  for (const row of options.lostRows) {
    const entry = categoryMap.get(row.category) ?? { lost: 0, found: 0 };
    entry.lost += 1;
    categoryMap.set(row.category, entry);
  }
  for (const row of options.foundRows) {
    const entry = categoryMap.get(row.category) ?? { lost: 0, found: 0 };
    entry.found += 1;
    categoryMap.set(row.category, entry);
  }
  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([category, counts]) => ({ category, ...counts }))
    .sort((a, b) => b.lost + b.found - (a.lost + a.found))
    .slice(0, 8);

  const statusMap = new Map<string, number>();
  for (const row of options.foundRows) {
    statusMap.set(`FOUND:${row.status}`, (statusMap.get(`FOUND:${row.status}`) ?? 0) + 1);
  }
  for (const row of options.lostRows) {
    statusMap.set(`LOST:${row.status}`, (statusMap.get(`LOST:${row.status}`) ?? 0) + 1);
  }
  for (const row of options.claimRows) {
    statusMap.set(`CLAIM:${row.status}`, (statusMap.get(`CLAIM:${row.status}`) ?? 0) + 1);
  }
  const statusDistribution = Array.from(statusMap.entries())
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const days: string[] = [];
  const dailyMap = new Map<string, { lost: number; found: number; claims: number }>();
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(Date.now() - offset * 86400 * 1000).toISOString().slice(0, 10);
    days.push(d);
    dailyMap.set(d, { lost: 0, found: 0, claims: 0 });
  }
  for (const row of options.lostRows) {
    const key = row.created_at.slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) bucket.lost += 1;
  }
  for (const row of options.foundRows) {
    const key = row.created_at.slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) bucket.found += 1;
  }
  for (const row of options.claimRows) {
    const key = row.created_at.slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) bucket.claims += 1;
  }
  const dailyActivity = days.map((date) => ({
    date: date.slice(5),
    ...(dailyMap.get(date) ?? { lost: 0, found: 0, claims: 0 }),
  }));

  return {
    categoryBreakdown,
    statusDistribution,
    dailyActivity,
  };
};

interface FilterChain {
  in: (col: string, vals: string[]) => FilterChain;
  not: (col: string, op: string, val: string) => FilterChain;
  eq: (col: string, val: string) => FilterChain;
}

const applyDemoUuidPartition = <Q>(
  query: Q,
  column: string,
  demoActor: boolean,
  demoIds: string[],
): Q => {
  const chain = query as unknown as FilterChain;
  if (demoActor) {
    if (demoIds.length === 0) {
      return chain.eq(column, '00000000-0000-0000-0000-000000000000') as unknown as Q;
    }
    return chain.in(column, demoIds) as unknown as Q;
  }
  if (demoIds.length > 0) {
    return chain.not(column, 'in', `(${demoIds.join(',')})`) as unknown as Q;
  }
  return query;
};

const ROLE_CAPABILITIES: Record<UserRole, string[]> = {
  USER: [
    'Submit and manage own lost item reports',
    'Search sanitized found item catalog and inspect confirmed matches',
    'Submit ownership claims, attach evidence, and track recovery',
  ],
  STAFF: [
    'Log and manage found item custody inventory',
    'Review candidate matches and verify submitted ownership claims',
    'Record verified physical item handovers and inspect operational history',
  ],
  ADMIN: [
    'Manage all users, staff accounts, and role assignments',
    'Configure storage locations and oversee all system records',
    'Review system audit logs, disputes, handovers, and export reports',
  ],
};

export const getUserDashboard: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const userId = req.auth.userId;
  const adminClient = getSupabaseClient();

  const [
    lostRes,
    pendingClaimsRes,
    approvedClaimsRes,
    recoveredLostRes,
    completedHandoversRes,
    userLostIdsRes,
    activityRes,
  ] = await Promise.all([
    adminClient
      .from('lost_items')
      .select('id', { count: 'exact', head: true })
      .eq('reporter_id', userId),
    adminClient
      .from('claims')
      .select('id', { count: 'exact', head: true })
      .eq('claimant_id', userId)
      .in('status', ['PENDING', 'UNDER_REVIEW']),
    adminClient
      .from('claims')
      .select('id', { count: 'exact', head: true })
      .eq('claimant_id', userId)
      .eq('status', 'APPROVED'),
    adminClient
      .from('lost_items')
      .select('id', { count: 'exact', head: true })
      .eq('reporter_id', userId)
      .eq('status', 'RECOVERED'),
    adminClient
      .from('handovers')
      .select('id', { count: 'exact', head: true })
      .eq('recipient_id', userId)
      .eq('status', 'COMPLETED'),
    adminClient.from('lost_items').select('id').eq('reporter_id', userId),
    adminClient
      .from('audit_logs')
      .select('id, action, entity_type, entity_id, metadata, created_at')
      .eq('actor_id', userId)
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  let matchingCandidates = 0;
  const lostIds = (userLostIdsRes.data ?? []).map((r) => r.id);
  if (lostIds.length > 0) {
    const { count: matchCount } = await adminClient
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .in('lost_item_id', lostIds)
      .eq('status', 'CONFIRMED');
    matchingCandidates = matchCount ?? 0;
  }

  const [ownLostChartRes, ownClaimsChartRes] = await Promise.all([
    adminClient
      .from('lost_items')
      .select('category, status, created_at')
      .eq('reporter_id', userId)
      .order('created_at', { ascending: false })
      .limit(200),
    adminClient
      .from('claims')
      .select('status, created_at')
      .eq('claimant_id', userId)
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  res.status(200).json({
    success: true,
    data: {
      scope: 'USER',
      profile: {
        ...req.auth.profile,
        isDemo: isDemoActor(req.auth.profile),
      },
      capabilities: ROLE_CAPABILITIES[req.auth.profile.role],
      userMetrics: {
        myLostReports: lostRes.count ?? 0,
        matchingCandidates,
        pendingClaims: pendingClaimsRes.count ?? 0,
        approvedClaims: approvedClaimsRes.count ?? 0,
        recoveredItems: Math.max(
          recoveredLostRes.count ?? 0,
          completedHandoversRes.count ?? 0,
        ),
      },
      charts: buildDashboardCharts({
        lostRows: ownLostChartRes.data ?? [],
        foundRows: [],
        claimRows: ownClaimsChartRes.data ?? [],
      }),
      recentActivity: activityRes.data ?? [],
    },
  });
};

export const getStaffDashboard: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const staffId = req.auth.userId;
  const adminClient = getSupabaseClient();
  const demoActor = isDemoActor(req.auth.profile);
  const demoScope = await getDemoProfileScope();

  let demoLostIds: string[] = [];
  if (demoScope.ids.length > 0) {
    const { data: demoLostRows } = await adminClient
      .from('lost_items')
      .select('id')
      .in('reporter_id', demoScope.ids);
    demoLostIds = (demoLostRows ?? []).map((r) => r.id);
  }

  const foundBase = applyDemoUuidPartition(
    adminClient.from('found_items').select('id', { count: 'exact', head: true }),
    'logged_by',
    demoActor,
    demoScope.ids,
  );
  const pendingClaimsBase = applyDemoUuidPartition(
    adminClient
      .from('claims')
      .select('id', { count: 'exact', head: true })
      .in('status', ['PENDING', 'UNDER_REVIEW']),
    'claimant_id',
    demoActor,
    demoScope.ids,
  );
  const awaitingHandoverBase = applyDemoUuidPartition(
    adminClient
      .from('claims')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'APPROVED'),
    'claimant_id',
    demoActor,
    demoScope.ids,
  );
  const pendingMatchesBase = applyDemoUuidPartition(
    adminClient
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'PENDING'),
    'lost_item_id',
    demoActor,
    demoLostIds,
  );
  const lostOpenBase = applyDemoUuidPartition(
    adminClient
      .from('lost_items')
      .select('id', { count: 'exact', head: true })
      .in('status', ['OPEN', 'MATCHED']),
    'reporter_id',
    demoActor,
    demoScope.ids,
  );

  const [
    foundCountRes,
    pendingClaimsRes,
    awaitingHandoverRes,
    pendingMatchesRes,
    lostOpenRes,
    activityRes,
  ] = await Promise.all([
    foundBase,
    pendingClaimsBase,
    awaitingHandoverBase,
    pendingMatchesBase,
    lostOpenBase,
    adminClient
      .from('audit_logs')
      .select('id, action, entity_type, entity_id, metadata, created_at')
      .eq('actor_id', staffId)
      .order('created_at', { ascending: false })
      .limit(12),
  ]);

  const [lostChartRes, foundChartRes, claimsChartRes] = await Promise.all([
    applyDemoUuidPartition(
      adminClient.from('lost_items').select('category, status, created_at').limit(300),
      'reporter_id',
      demoActor,
      demoScope.ids,
    ),
    applyDemoUuidPartition(
      adminClient.from('found_items').select('category, status, created_at').limit(300),
      'logged_by',
      demoActor,
      demoScope.ids,
    ),
    applyDemoUuidPartition(
      adminClient.from('claims').select('status, created_at').limit(300),
      'claimant_id',
      demoActor,
      demoScope.ids,
    ),
  ]);

  res.status(200).json({
    success: true,
    data: {
      scope: 'STAFF',
      profile: {
        ...req.auth.profile,
        isDemo: demoActor,
      },
      capabilities: ROLE_CAPABILITIES.STAFF,
      staffMetrics: {
        registeredFoundItems: foundCountRes.count ?? 0,
        pendingClaims: pendingClaimsRes.count ?? 0,
        itemsAwaitingHandover: awaitingHandoverRes.count ?? 0,
        pendingMatches: pendingMatchesRes.count ?? 0,
        activeLostReports: lostOpenRes.count ?? 0,
      },
      charts: buildDashboardCharts({
        lostRows: (lostChartRes as unknown as { data: Array<{ category: string; status: string; created_at: string }> | null }).data ?? [],
        foundRows: (foundChartRes as unknown as { data: Array<{ category: string; status: string; created_at: string }> | null }).data ?? [],
        claimRows: (claimsChartRes as unknown as { data: Array<{ status: string; created_at: string }> | null }).data ?? [],
      }),
      recentActivity: activityRes.data ?? [],
    },
  });
};

export const getAdminDashboard: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const adminClient = getSupabaseClient();
  const demoActor = isDemoActor(req.auth.profile);
  const demoScope = await getDemoProfileScope();

  let demoLostIds: string[] = [];
  if (demoScope.ids.length > 0) {
    const { data: demoLostRows } = await adminClient
      .from('lost_items')
      .select('id')
      .in('reporter_id', demoScope.ids);
    demoLostIds = (demoLostRows ?? []).map((r) => r.id);
  }

  const profilesBase = applyDemoUuidPartition(
    adminClient.from('profiles').select('role, is_active'),
    'id',
    demoActor,
    demoScope.ids,
  );
  const lostCountBase = applyDemoUuidPartition(
    adminClient.from('lost_items').select('id', { count: 'exact', head: true }),
    'reporter_id',
    demoActor,
    demoScope.ids,
  );
  const foundCountBase = applyDemoUuidPartition(
    adminClient.from('found_items').select('id', { count: 'exact', head: true }),
    'logged_by',
    demoActor,
    demoScope.ids,
  );
  const pendingClaimsBase = applyDemoUuidPartition(
    adminClient
      .from('claims')
      .select('id', { count: 'exact', head: true })
      .in('status', ['PENDING', 'UNDER_REVIEW']),
    'claimant_id',
    demoActor,
    demoScope.ids,
  );
  const completedHandoversBase = applyDemoUuidPartition(
    adminClient
      .from('handovers')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'COMPLETED'),
    'recipient_id',
    demoActor,
    demoScope.ids,
  );
  const pendingMatchesBase = applyDemoUuidPartition(
    adminClient
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'PENDING'),
    'lost_item_id',
    demoActor,
    demoLostIds,
  );
  const storageBase = demoActor
    ? adminClient
        .from('storage_locations')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true)
        .ilike('code', 'DEMO-%')
    : adminClient
        .from('storage_locations')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true)
        .not('code', 'ilike', 'DEMO-%');

  let activityBase = adminClient
    .from('audit_logs')
    .select(
      `
        id,
        actor_id,
        actor_role,
        action,
        entity_type,
        entity_id,
        metadata,
        created_at,
        actor_profile:profiles!audit_logs_actor_id_fkey (
          full_name,
          email
        )
      `,
    )
    .order('created_at', { ascending: false })
    .limit(15);

  if (demoActor) {
    activityBase =
      demoScope.ids.length > 0
        ? activityBase.in('actor_id', demoScope.ids)
        : activityBase.eq('actor_id', '00000000-0000-0000-0000-000000000000');
  } else if (demoScope.ids.length > 0) {
    activityBase = activityBase.or(
      `actor_id.is.null,actor_id.not.in.(${demoScope.ids.join(',')})`,
    );
  }

  const [
    profilesRes,
    lostCountRes,
    foundCountRes,
    pendingClaimsRes,
    completedHandoversRes,
    pendingMatchesRes,
    storageCountRes,
    activityRes,
  ] = await Promise.all([
    profilesBase,
    lostCountBase,
    foundCountBase,
    pendingClaimsBase,
    completedHandoversBase,
    pendingMatchesBase,
    storageBase,
    activityBase,
  ]);

  if (profilesRes.error) {
    throw mapPostgresError(profilesRes.error, 'Failed to load admin summary.');
  }

  const rows = (profilesRes.data ?? []) as Pick<ProfileRow, 'role' | 'is_active'>[];
  let activeStaff = 0;
  const roleCounts = rows.reduce(
    (acc, row) => {
      acc.total += 1;
      if (row.is_active) {
        acc.active += 1;
        if (row.role === 'STAFF') {
          activeStaff += 1;
        }
      }
      acc[row.role] += 1;
      return acc;
    },
    { total: 0, active: 0, USER: 0, STAFF: 0, ADMIN: 0 },
  );

  const [lostChartRes, foundChartRes, claimsChartRes] = await Promise.all([
    applyDemoUuidPartition(
      adminClient.from('lost_items').select('category, status, created_at').limit(400),
      'reporter_id',
      demoActor,
      demoScope.ids,
    ),
    applyDemoUuidPartition(
      adminClient.from('found_items').select('category, status, created_at').limit(400),
      'logged_by',
      demoActor,
      demoScope.ids,
    ),
    applyDemoUuidPartition(
      adminClient.from('claims').select('status, created_at').limit(400),
      'claimant_id',
      demoActor,
      demoScope.ids,
    ),
  ]);

  res.status(200).json({
    success: true,
    data: {
      scope: 'ADMIN',
      profile: {
        ...req.auth.profile,
        isDemo: demoActor,
      },
      capabilities: ROLE_CAPABILITIES.ADMIN,
      userSummary: roleCounts,
      adminMetrics: {
        totalUsers: roleCounts.total,
        activeStaff,
        lostItems: lostCountRes.count ?? 0,
        foundItems: foundCountRes.count ?? 0,
        pendingClaims: pendingClaimsRes.count ?? 0,
        completedRecoveries: completedHandoversRes.count ?? 0,
        pendingMatches: pendingMatchesRes.count ?? 0,
        activeStorageLocations: storageCountRes.count ?? 0,
      },
      charts: buildDashboardCharts({
        lostRows: (lostChartRes as unknown as { data: Array<{ category: string; status: string; created_at: string }> | null }).data ?? [],
        foundRows: (foundChartRes as unknown as { data: Array<{ category: string; status: string; created_at: string }> | null }).data ?? [],
        claimRows: (claimsChartRes as unknown as { data: Array<{ status: string; created_at: string }> | null }).data ?? [],
      }),
      recentActivity: activityRes.data ?? [],
      smtpStatus: getSmtpStatusSummary(),
      cloudinaryStatus: getCloudinaryStatusSummary(),
    },
  });
};
