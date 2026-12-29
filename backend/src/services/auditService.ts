import { Request } from 'express';
import { getSupabaseClient } from '../config/db';
import { Json, UserRole } from '../models/database.types';
import { logger } from '../utils/logger';

interface AuditLogInput {
  actorId: string | null;
  actorRole: UserRole | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Json;
  req?: Request;
}

export const recordAuditLog = async (input: AuditLogInput): Promise<void> => {
  try {
    const supabase = getSupabaseClient();
    const rawIp = input.req?.ip ?? input.req?.socket.remoteAddress ?? null;
    const ipAddress = rawIp ? rawIp.replace(/^::ffff:/, '') : null;
    const userAgentHeader = input.req?.headers['user-agent'];
    const userAgent = typeof userAgentHeader === 'string' ? userAgentHeader.slice(0, 500) : null;

    const { error } = await supabase.from('audit_logs').insert({
      actor_id: input.actorId,
      actor_role: input.actorRole,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      metadata: input.metadata ?? {},
      ip_address: ipAddress,
      user_agent: userAgent,
    });

    if (error) {
      logger.warn(`Audit log insert skipped (${input.action}): ${error.message}`);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.warn(`Audit log error (${input.action}): ${message}`);
  }
};
