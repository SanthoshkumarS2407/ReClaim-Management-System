import crypto from 'crypto';
import { assertValidUuid } from './validation';

/**
 * Generates a unique date-stamped reference code (e.g., FND-20261222-A1B2C3 or LST-20261222-A1B2C3).
 */
export const generateReferenceCode = (prefix: 'FND' | 'LST' | 'CLM'): string => {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${randomPart}`;
};

/**
 * Parses and validates an optional client idempotency key as a UUID.
 */
export const parseOptionalIdempotencyKey = (value: unknown): string | null => {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }
  return assertValidUuid(value, 'idempotency key');
};

/**
 * Derives a deterministic RFC 4122 v4-compatible UUID scoped by namespace, actor, and idempotency key
 * so PostgreSQL PRIMARY KEY guarantees atomic deduplication without extra schema columns.
 */
export const deriveDeterministicUuid = (
  namespace: 'found_item' | 'lost_item' | 'claim',
  actorId: string,
  idempotencyKey: string,
): string => {
  const hash = crypto
    .createHash('sha256')
    .update(`${namespace}:${actorId}:${idempotencyKey}`)
    .digest();
  hash[6] = (hash[6] & 0x0f) | 0x40;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};
