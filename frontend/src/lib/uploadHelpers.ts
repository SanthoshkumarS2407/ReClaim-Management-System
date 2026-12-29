const BASE_UPLOAD_TIMEOUT_MS = 20000;
const MIN_UPLOAD_TIMEOUT_MS = 25000;
const MAX_UPLOAD_TIMEOUT_MS = 180000;
const CONSERVATIVE_UPLOAD_BYTES_PER_SEC = 24 * 1024;

export const computeUploadTimeoutMs = (photoBytes: number): number => {
  if (photoBytes <= 0) {
    return MIN_UPLOAD_TIMEOUT_MS;
  }
  const transferBudgetMs = Math.ceil(
    (photoBytes / CONSERVATIVE_UPLOAD_BYTES_PER_SEC) * 1000,
  );
  return Math.min(
    MAX_UPLOAD_TIMEOUT_MS,
    Math.max(MIN_UPLOAD_TIMEOUT_MS, BASE_UPLOAD_TIMEOUT_MS + transferBudgetMs),
  );
};

export const createClientRequestId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};

export const formatFileSize = (bytes: number): string => {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
};
