import crypto from 'crypto';
import { getSupabaseClient } from '../config/db';
import { getSocketServer, userRoom } from '../config/socket';
import {
  Json,
  NotificationRow,
  NotificationType,
  UserRole,
} from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';
import { mapPostgresError } from '../utils/supabaseErrors';
import { assertValidUuid } from '../utils/validation';
import { sendTransactionalEmail } from './emailService';
import {
  createSignedLostPhotoUrlMap,
  createSignedPhotoUrlMap,
  resolveMediaPresentation,
} from './storageService';

export interface NotifyUserInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Json;
  sendEmailTo?: string | null;
}

const AUDIT_NOTIFICATION_ACTION = 'USER_NOTIFICATION_EVENT';
const AUDIT_NOTIFICATION_READ_ACTION = 'USER_NOTIFICATION_READ';
const AUDIT_NOTIFICATION_READ_ALL_ACTION = 'USER_NOTIFICATION_READ_ALL';

const isMissingNotificationsTableError = (
  err: { code?: string; message?: string } | null,
): boolean => {
  if (!err) return false;
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    (err.message?.toLowerCase().includes('public.notifications') ?? false)
  );
};

let loggedMissingTableWarning = false;

const persistSidecarNotification = async (
  input: NotifyUserInput,
): Promise<NotificationRow | null> => {
  const adminClient = getSupabaseClient();
  const notificationId = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  const payloadRow: NotificationRow = {
    id: notificationId,
    user_id: input.userId,
    type: input.type,
    title: input.title,
    message: input.message,
    entity_type: input.entityType ?? null,
    entity_id: input.entityId ?? null,
    metadata: input.metadata ?? {},
    is_read: false,
    read_at: null,
    created_at: nowIso,
  };

  const { error } = await adminClient.from('audit_logs').insert({
    actor_id: input.userId,
    actor_role: 'USER',
    action: AUDIT_NOTIFICATION_ACTION,
    entity_type: 'notifications',
    entity_id: notificationId,
    metadata: payloadRow as unknown as Json,
  });

  if (error) {
    logger.warn(`Audit notification fallback insert failed (${input.type}): ${error.message}`);
    return null;
  }

  return payloadRow;
};

const listSidecarNotifications = async (
  userId: string,
  options?: { unreadOnly?: boolean; limit?: number },
): Promise<{
  items: NotificationRow[];
  unreadCount: number;
  persistenceAvailable: boolean;
  nativeTableAvailable: boolean;
}> => {
  const adminClient = getSupabaseClient();
  const limit = Math.min(Math.max(options?.limit ?? 25, 1), 100);

  const [{ data: events }, { data: readEvents }, { data: readAllEvents }] =
    await Promise.all([
      adminClient
        .from('audit_logs')
        .select('entity_id, metadata, created_at')
        .eq('action', AUDIT_NOTIFICATION_ACTION)
        .eq('actor_id', userId)
        .order('created_at', { ascending: false })
        .limit(120),
      adminClient
        .from('audit_logs')
        .select('entity_id, created_at')
        .eq('action', AUDIT_NOTIFICATION_READ_ACTION)
        .eq('actor_id', userId)
        .order('created_at', { ascending: false })
        .limit(200),
      adminClient
        .from('audit_logs')
        .select('created_at')
        .eq('action', AUDIT_NOTIFICATION_READ_ALL_ACTION)
        .eq('actor_id', userId)
        .order('created_at', { ascending: false })
        .limit(1),
    ]);

  const readAtById = new Map<string, string>();
  for (const r of readEvents ?? []) {
    if (r.entity_id && !readAtById.has(r.entity_id)) {
      readAtById.set(r.entity_id, r.created_at);
    }
  }

  const lastReadAllTime =
    readAllEvents && readAllEvents[0]
      ? new Date(readAllEvents[0].created_at).getTime()
      : 0;

  const allItems: NotificationRow[] = [];
  for (const row of events ?? []) {
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    const id =
      typeof meta.id === 'string'
        ? meta.id
        : row.entity_id ?? crypto.randomUUID();
    const createdAt =
      typeof meta.created_at === 'string' ? meta.created_at : row.created_at;
    const readReceipt = readAtById.get(id);
    const createdMs = new Date(createdAt).getTime();
    const isRead = Boolean(readReceipt) || (lastReadAllTime > 0 && createdMs <= lastReadAllTime);

    allItems.push({
      id,
      user_id: userId,
      type: (meta.type as NotificationType) ?? 'SYSTEM_ALERT',
      title: typeof meta.title === 'string' ? meta.title : 'Notification',
      message: typeof meta.message === 'string' ? meta.message : '',
      entity_type: typeof meta.entity_type === 'string' ? meta.entity_type : null,
      entity_id: typeof meta.entity_id === 'string' ? meta.entity_id : null,
      metadata: (meta.metadata as Json) ?? {},
      is_read: isRead,
      read_at:
        readReceipt ??
        (isRead && readAllEvents?.[0]?.created_at
          ? readAllEvents[0].created_at
          : null),
      created_at: createdAt,
    });
  }

  const unreadCount = allItems.filter((n) => !n.is_read).length;
  const filtered = options?.unreadOnly
    ? allItems.filter((n) => !n.is_read)
    : allItems;

  return {
    items: filtered.slice(0, limit),
    unreadCount,
    persistenceAvailable: true,
    nativeTableAvailable: false,
  };
};

export const notifyUser = async (
  input: NotifyUserInput,
): Promise<{ notification: NotificationRow | null; persisted: boolean }> => {
  let notification: NotificationRow | null = null;
  let persisted = false;

  try {
    const adminClient = getSupabaseClient();
    const { data, error } = await adminClient
      .from('notifications')
      .insert({
        user_id: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        entity_type: input.entityType ?? null,
        entity_id: input.entityId ?? null,
        metadata: input.metadata ?? {},
      })
      .select('*')
      .single();

    if (error) {
      if (isMissingNotificationsTableError(error)) {
        if (!loggedMissingTableWarning) {
          loggedMissingTableWarning = true;
          logger.warn(
            'public.notifications table not found yet; persisting notifications via PostgreSQL audit_logs sidecar until migration 20261222030000 runs.',
          );
        }
        notification = await persistSidecarNotification(input);
        persisted = Boolean(notification);
      } else {
        logger.warn(`Failed to insert notification (${input.type}): ${error.message}`);
      }
    } else if (data) {
      notification = data as NotificationRow;
      persisted = true;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(`Notification persistence error (${input.type}): ${msg}`);
  }

  const io = getSocketServer();
  if (io) {
    io.to(userRoom(input.userId)).emit('notification:new', {
      id: notification?.id ?? null,
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      metadata: input.metadata ?? {},
      isRead: false,
      persisted,
      createdAt: notification?.created_at ?? new Date().toISOString(),
    });
    io.to(userRoom(input.userId)).emit('operations:updated', {
      type: input.type,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      timestamp: new Date().toISOString(),
    });
  }

  if (input.sendEmailTo) {
    void sendTransactionalEmail({
      to: input.sendEmailTo,
      subject: `[ReClaim] ${input.title}`,
      text: `${input.title}\n\n${input.message}\n\nSign in to your ReClaim dashboard to view full status details.`,
    });
  }

  return { notification, persisted };
};

export const broadcastPartitionOperationsUpdate = async (
  roles: UserRole[],
  payload: {
    type: string;
    entityType?: string | null;
    entityId?: string | null;
  },
  options?: { isDemo?: boolean; includeUserId?: string },
): Promise<void> => {
  try {
    const io = getSocketServer();
    if (!io) return;

    const adminClient = getSupabaseClient();
    const { data, error } = await adminClient
      .from('profiles')
      .select('id, email')
      .in('role', roles)
      .eq('is_active', true);

    if (error || !data) return;

    const wantDemo = Boolean(options?.isDemo);
    const recipientIds = new Set<string>();
    for (const row of data) {
      if (row.email.toLowerCase().endsWith('@demo.example.com') === wantDemo) {
        recipientIds.add(row.id);
      }
    }
    if (options?.includeUserId) {
      recipientIds.add(options.includeUserId);
    }

    const eventPayload = {
      type: payload.type,
      entityType: payload.entityType ?? null,
      entityId: payload.entityId ?? null,
      timestamp: new Date().toISOString(),
    };
    for (const uid of recipientIds) {
      io.to(userRoom(uid)).emit('operations:updated', eventPayload);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(`Operational socket broadcast failed: ${msg}`);
  }
};

export const notifyRoles = async (
  roles: UserRole[],
  payload: Omit<NotifyUserInput, 'userId' | 'sendEmailTo'> & { isDemo?: boolean },
  options?: { isDemo?: boolean },
): Promise<void> => {
  try {
    const adminClient = getSupabaseClient();
    const { data, error } = await adminClient
      .from('profiles')
      .select('id, email, role')
      .in('role', roles)
      .eq('is_active', true);

    if (error || !data) {
      return;
    }

    const wantDemo = Boolean(options?.isDemo ?? payload.isDemo);
    const recipients = data.filter(
      (row) => row.email.toLowerCase().endsWith('@demo.example.com') === wantDemo,
    );

    const { isDemo: _ignored, ...basePayload } = payload;
    await Promise.all(
      recipients.map((row) =>
        notifyUser({
          ...basePayload,
          userId: row.id,
        }),
      ),
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(`Role notification broadcast failed: ${msg}`);
  }
};

const enrichNotificationsWithItemPreviews = async (
  items: NotificationRow[],
): Promise<NotificationRow[]> => {
  if (items.length === 0) return items;

  const adminClient = getSupabaseClient();
  const directFoundIds = new Set<string>();
  const directLostIds = new Set<string>();
  const claimIdsToResolve = new Set<string>();
  const matchIdsToResolve = new Set<string>();

  for (const item of items) {
    const meta = (item.metadata ?? {}) as Record<string, unknown>;
    if (typeof meta.foundItemId === 'string') {
      directFoundIds.add(meta.foundItemId);
    } else if (item.entity_type === 'found_items' && item.entity_id) {
      directFoundIds.add(item.entity_id);
    }

    if (typeof meta.lostItemId === 'string') {
      directLostIds.add(meta.lostItemId);
    } else if (item.entity_type === 'lost_items' && item.entity_id) {
      directLostIds.add(item.entity_id);
    }

    if (!meta.foundItemId && item.entity_type === 'claims' && item.entity_id) {
      claimIdsToResolve.add(item.entity_id);
    }
    if (!meta.foundItemId && item.entity_type === 'matches' && item.entity_id) {
      matchIdsToResolve.add(item.entity_id);
    }
  }

  const claimToItemIds = new Map<string, { foundId: string | null; lostId: string | null }>();
  if (claimIdsToResolve.size > 0) {
    const { data } = await adminClient
      .from('claims')
      .select('id, found_item_id, lost_item_id')
      .in('id', Array.from(claimIdsToResolve));
    for (const row of data ?? []) {
      claimToItemIds.set(row.id, {
        foundId: row.found_item_id ?? null,
        lostId: row.lost_item_id ?? null,
      });
      if (row.found_item_id) directFoundIds.add(row.found_item_id);
      if (row.lost_item_id) directLostIds.add(row.lost_item_id);
    }
  }

  const matchToItemIds = new Map<string, { foundId: string | null; lostId: string | null }>();
  if (matchIdsToResolve.size > 0) {
    const { data } = await adminClient
      .from('matches')
      .select('id, found_item_id, lost_item_id')
      .in('id', Array.from(matchIdsToResolve));
    for (const row of data ?? []) {
      matchToItemIds.set(row.id, {
        foundId: row.found_item_id ?? null,
        lostId: row.lost_item_id ?? null,
      });
      if (row.found_item_id) directFoundIds.add(row.found_item_id);
      if (row.lost_item_id) directLostIds.add(row.lost_item_id);
    }
  }

  const foundMap = new Map<
    string,
    { id: string; reference_code: string; title: string; category: string; image_urls: string[] }
  >();
  if (directFoundIds.size > 0) {
    const { data } = await adminClient
      .from('found_items')
      .select('id, reference_code, title, category, image_urls')
      .in('id', Array.from(directFoundIds));
    for (const row of data ?? []) {
      foundMap.set(row.id, row);
    }
  }

  const lostMap = new Map<
    string,
    { id: string; reference_code: string; title: string; category: string; image_urls: string[] }
  >();
  if (directLostIds.size > 0) {
    const { data } = await adminClient
      .from('lost_items')
      .select('id, reference_code, title, category, image_urls')
      .in('id', Array.from(directLostIds));
    for (const row of data ?? []) {
      lostMap.set(row.id, row);
    }
  }

  const foundPaths = Array.from(
    new Set(Array.from(foundMap.values()).flatMap((f) => f.image_urls ?? []).filter(Boolean)),
  );
  const lostPaths = Array.from(
    new Set(Array.from(lostMap.values()).flatMap((l) => l.image_urls ?? []).filter(Boolean)),
  );

  const [foundUrlMap, lostUrlMap] = await Promise.all([
    createSignedPhotoUrlMap(foundPaths),
    createSignedLostPhotoUrlMap(lostPaths),
  ]);

  return items.map((item) => {
    const meta = (item.metadata ?? {}) as Record<string, unknown>;
    let foundId =
      typeof meta.foundItemId === 'string'
        ? meta.foundItemId
        : item.entity_type === 'found_items'
          ? item.entity_id
          : null;
    let lostId =
      typeof meta.lostItemId === 'string'
        ? meta.lostItemId
        : item.entity_type === 'lost_items'
          ? item.entity_id
          : null;

    if (!foundId && item.entity_type === 'claims' && item.entity_id) {
      const linked = claimToItemIds.get(item.entity_id);
      if (linked) {
        foundId = foundId ?? linked.foundId;
        lostId = lostId ?? linked.lostId;
      }
    }
    if (!foundId && item.entity_type === 'matches' && item.entity_id) {
      const linked = matchToItemIds.get(item.entity_id);
      if (linked) {
        foundId = foundId ?? linked.foundId;
        lostId = lostId ?? linked.lostId;
      }
    }

    const foundRow = foundId ? foundMap.get(foundId) : undefined;
    const lostRow = !foundRow && lostId ? lostMap.get(lostId) : undefined;
    const targetRow = foundRow ?? lostRow;
    if (!targetRow) {
      return item;
    }

    const media = resolveMediaPresentation(
      targetRow.image_urls ?? [],
      foundRow ? foundUrlMap : lostUrlMap,
    );

    return {
      ...item,
      metadata: {
        ...meta,
        foundItemId: foundId ?? undefined,
        lostItemId: lostId ?? undefined,
        previewUrl: media.thumbnailUrls[0] ?? media.signedUrls[0] ?? null,
        fullPreviewUrl: media.signedUrls[0] ?? null,
        itemTitle: targetRow.title,
        itemCategory: targetRow.category,
        itemReferenceCode: targetRow.reference_code,
      } as Json,
    };
  });
};

export const listNotificationsForUser = async (
  userId: string,
  options?: { unreadOnly?: boolean; limit?: number },
): Promise<{
  items: NotificationRow[];
  unreadCount: number;
  persistenceAvailable: boolean;
  nativeTableAvailable?: boolean;
}> => {
  const adminClient = getSupabaseClient();
  const limit = Math.min(Math.max(options?.limit ?? 25, 1), 100);

  let query = adminClient
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (options?.unreadOnly) {
    query = query.eq('is_read', false);
  }

  const [{ data, error }, { count: unreadCount, error: countErr }] =
    await Promise.all([
      query,
      adminClient
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('is_read', false),
    ]);

  if (error || countErr) {
    const err = error ?? countErr;
    if (isMissingNotificationsTableError(err)) {
      const sidecar = await listSidecarNotifications(userId, options);
      return {
        ...sidecar,
        items: await enrichNotificationsWithItemPreviews(sidecar.items),
      };
    }
    throw mapPostgresError(err, 'Failed to load notifications.');
  }

  const enrichedItems = await enrichNotificationsWithItemPreviews(
    (data ?? []) as NotificationRow[],
  );

  return {
    items: enrichedItems,
    unreadCount: unreadCount ?? 0,
    persistenceAvailable: true,
    nativeTableAvailable: true,
  };
};

export const markNotificationRead = async (
  notificationIdInput: unknown,
  actorId: string,
): Promise<{ item: NotificationRow | null; persistenceAvailable: boolean }> => {
  const id = assertValidUuid(notificationIdInput, 'notification ID');
  const adminClient = getSupabaseClient();

  const { data: existing, error: fetchErr } = await adminClient
    .from('notifications')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (fetchErr) {
    if (isMissingNotificationsTableError(fetchErr)) {
      const sidecar = await listSidecarNotifications(actorId, { limit: 100 });
      const target = sidecar.items.find((n) => n.id === id);
      if (!target) {
        throw new ApiError(404, 'Notification not found.');
      }
      const readAt = target.read_at ?? new Date().toISOString();
      if (!target.is_read) {
        await adminClient.from('audit_logs').insert({
          actor_id: actorId,
          actor_role: 'USER',
          action: AUDIT_NOTIFICATION_READ_ACTION,
          entity_type: 'notifications',
          entity_id: id,
          metadata: { read_at: readAt },
        });
      }
      return {
        item: { ...target, is_read: true, read_at: readAt },
        persistenceAvailable: true,
      };
    }
    throw mapPostgresError(fetchErr, 'Failed to read notification.');
  }

  if (!existing) {
    throw new ApiError(404, 'Notification not found.');
  }

  const row = existing as NotificationRow;
  if (row.user_id !== actorId) {
    throw new ApiError(403, 'Access denied. You may only manage your own notifications.');
  }

  const { data: updated, error: updateErr } = await adminClient
    .from('notifications')
    .update({ is_read: true, read_at: row.read_at ?? new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', actorId)
    .select('*')
    .single();

  if (updateErr || !updated) {
    throw mapPostgresError(updateErr, 'Failed to mark notification as read.');
  }

  return { item: updated as NotificationRow, persistenceAvailable: true };
};

export const markAllNotificationsRead = async (
  actorId: string,
): Promise<{ updatedCount: number; persistenceAvailable: boolean }> => {
  const adminClient = getSupabaseClient();
  const { data, error } = await adminClient
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('user_id', actorId)
    .eq('is_read', false)
    .select('id');

  if (error) {
    if (isMissingNotificationsTableError(error)) {
      const sidecar = await listSidecarNotifications(actorId, {
        unreadOnly: true,
        limit: 100,
      });
      await adminClient.from('audit_logs').insert({
        actor_id: actorId,
        actor_role: 'USER',
        action: AUDIT_NOTIFICATION_READ_ALL_ACTION,
        entity_type: 'notifications',
        metadata: { markedCount: sidecar.unreadCount },
      });
      return { updatedCount: sidecar.unreadCount, persistenceAvailable: true };
    }
    throw mapPostgresError(error, 'Failed to mark notifications as read.');
  }

  return { updatedCount: (data ?? []).length, persistenceAvailable: true };
};
