import {
  ClaimStatus,
  FoundItemStatus,
  HandoverVerificationMethod,
  LostItemStatus,
  MatchStatus,
  UserRole,
} from '../models/database.types';
import { ApiError } from './ApiError';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_REGEX = /^[+\d\s().-]{6,25}$/;

export const VALID_USER_ROLES: readonly UserRole[] = ['USER', 'STAFF', 'ADMIN'];

export const isValidUserRole = (value: unknown): value is UserRole => {
  return typeof value === 'string' && VALID_USER_ROLES.includes(value as UserRole);
};

export const assertValidUuid = (value: unknown, fieldName = 'ID'): string => {
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw new ApiError(400, `Invalid ${fieldName} format.`);
  }
  return value.trim();
};

export const validateEmail = (value: unknown): string => {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'Email address is required.');
  }
  const normalized = value.trim().toLowerCase();
  if (!normalized || !EMAIL_REGEX.test(normalized) || normalized.length > 254) {
    throw new ApiError(400, 'Please enter a valid email address.');
  }
  return normalized;
};

export const validatePassword = (value: unknown): string => {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ApiError(400, 'Password is required.');
  }
  if (value.length < 8) {
    throw new ApiError(400, 'Password must be at least 8 characters long.');
  }
  if (value.length > 128) {
    throw new ApiError(400, 'Password must be at most 128 characters long.');
  }
  if (!/[A-Z]/.test(value) || !/[a-z]/.test(value) || !/\d/.test(value)) {
    throw new ApiError(
      400,
      'Password must include at least one uppercase letter, one lowercase letter, and one number.',
    );
  }
  return value;
};

export const validateNonEmptyPassword = (value: unknown): string => {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ApiError(400, 'Password is required.');
  }
  return value;
};

export const validateFullName = (value: unknown): string => {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'Full name is required.');
  }
  const trimmed = value.trim();
  if (trimmed.length < 2 || trimmed.length > 100) {
    throw new ApiError(400, 'Full name must be between 2 and 100 characters.');
  }
  return trimmed;
};

export const validateOptionalPhone = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ApiError(400, 'Phone number must be a string.');
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (!PHONE_REGEX.test(trimmed)) {
    throw new ApiError(400, 'Please enter a valid phone number (6-25 characters).');
  }
  return trimmed;
};

export const validateOptionalDepartment = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ApiError(400, 'Department must be a string.');
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > 100) {
    throw new ApiError(400, 'Department must be at most 100 characters.');
  }
  return trimmed;
};

export const VALID_FOUND_ITEM_STATUSES: readonly FoundItemStatus[] = [
  'AVAILABLE',
  'MATCHED',
  'CLAIMED',
  'RETURNED',
  'DISPOSED',
  'ARCHIVED',
];

export const isValidFoundItemStatus = (value: unknown): value is FoundItemStatus => {
  return (
    typeof value === 'string' &&
    VALID_FOUND_ITEM_STATUSES.includes(value as FoundItemStatus)
  );
};

export const VALID_LOST_ITEM_STATUSES: readonly LostItemStatus[] = [
  'OPEN',
  'MATCHED',
  'RECOVERED',
  'CLOSED',
  'CANCELLED',
];

export const isValidLostItemStatus = (value: unknown): value is LostItemStatus => {
  return (
    typeof value === 'string' &&
    VALID_LOST_ITEM_STATUSES.includes(value as LostItemStatus)
  );
};

export const validateRequiredText = (
  value: unknown,
  fieldLabel: string,
  minLength: number,
  maxLength: number,
): string => {
  if (typeof value !== 'string') {
    throw new ApiError(400, `${fieldLabel} is required.`);
  }
  const trimmed = value.trim();
  if (trimmed.length < minLength) {
    throw new ApiError(
      400,
      `${fieldLabel} must be at least ${minLength} character${minLength === 1 ? '' : 's'}.`,
    );
  }
  if (trimmed.length > maxLength) {
    throw new ApiError(400, `${fieldLabel} must be at most ${maxLength} characters.`);
  }
  return trimmed;
};

export const validateOptionalText = (
  value: unknown,
  fieldLabel: string,
  maxLength: number,
): string | null => {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ApiError(400, `${fieldLabel} must be text.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > maxLength) {
    throw new ApiError(400, `${fieldLabel} must be at most ${maxLength} characters.`);
  }
  return trimmed;
};

export const validatePastOrPresentIsoDate = (
  value: unknown,
  fieldLabel = 'Date and time',
): string => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ApiError(400, `${fieldLabel} is required.`);
  }
  const parsed = new Date(value.trim());
  if (Number.isNaN(parsed.getTime())) {
    throw new ApiError(400, `Please provide a valid ${fieldLabel.toLowerCase()}.`);
  }
  // Allow 5 minutes of client clock skew.
  if (parsed.getTime() > Date.now() + 5 * 60 * 1000) {
    throw new ApiError(400, `${fieldLabel} cannot be in the future.`);
  }
  return parsed.toISOString();
};

export const validateOptionalNonNegativeInteger = (
  value: unknown,
  fieldLabel: string,
): number | null => {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100000) {
    throw new ApiError(400, `${fieldLabel} must be a non-negative whole number.`);
  }
  return parsed;
};

export const sanitizePostgrestFilterTerm = (raw: string): string => {
  return raw.trim().replace(/[%_,()\\]/g, '');
};

export const VALID_MATCH_STATUSES: readonly MatchStatus[] = [
  'PENDING',
  'CONFIRMED',
  'REJECTED',
  'EXPIRED',
];

export const isValidMatchStatus = (value: unknown): value is MatchStatus => {
  return (
    typeof value === 'string' &&
    VALID_MATCH_STATUSES.includes(value as MatchStatus)
  );
};

export const VALID_CLAIM_STATUSES: readonly ClaimStatus[] = [
  'PENDING',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'COMPLETED',
];

export const isValidClaimStatus = (value: unknown): value is ClaimStatus => {
  return (
    typeof value === 'string' &&
    VALID_CLAIM_STATUSES.includes(value as ClaimStatus)
  );
};

export const VALID_HANDOVER_METHODS: readonly HandoverVerificationMethod[] = [
  'QR_CODE',
  'ID_DOCUMENT',
  'OTP',
  'STAFF_VERIFIED',
];

export const isValidHandoverMethod = (
  value: unknown,
): value is HandoverVerificationMethod => {
  return (
    typeof value === 'string' &&
    VALID_HANDOVER_METHODS.includes(value as HandoverVerificationMethod)
  );
};

export const validateOptionalIsoDateFilter = (
  value: unknown,
  fieldLabel = 'Date filter',
): string | null => {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ApiError(400, `${fieldLabel} must be a valid date string.`);
  }
  const parsed = new Date(value.trim());
  if (Number.isNaN(parsed.getTime())) {
    throw new ApiError(400, `Invalid ${fieldLabel.toLowerCase()}.`);
  }
  return parsed.toISOString();
};

export const parsePaginationParams = (query: {
  page?: unknown;
  limit?: unknown;
}): { page: number; limit: number; from: number; to: number } => {
  const rawPage = typeof query.page === 'string' ? Number.parseInt(query.page, 10) : 1;
  const rawLimit = typeof query.limit === 'string' ? Number.parseInt(query.limit, 10) : 20;
  const page = Number.isInteger(rawPage) && rawPage > 0 ? Math.min(rawPage, 1000) : 1;
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 50) : 20;
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  return { page, limit, from, to };
};

export const escapeCsvCell = (value: unknown): string => {
  if (value === null || value === undefined) {
    return '';
  }
  const raw = String(value);
  // Mitigate spreadsheet formula injection while RFC 4180 quoting commas/quotes/newlines.
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
};
