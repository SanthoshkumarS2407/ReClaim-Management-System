import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

const backendEnvPath = path.resolve(__dirname, '../../.env');
const rootEnvPath = path.resolve(__dirname, '../../../.env');

if (fs.existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath });
}
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}

const parsePort = (value: string | undefined, fallback: number): number => {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed) || parsed < 1 || parsed > 65535) {
    return fallback;
  }
  return parsed;
};

const parsePositiveInt = (value: string | undefined, fallback: number): number => {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed) || parsed <= 0) {
    return fallback;
  }
  return parsed;
};

const validateHttpUrl = (name: string, rawValue: string | undefined): string => {
  const trimmed = rawValue?.trim() ?? '';
  if (!trimmed) {
    return '';
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid URL configured for ${name}.`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${name} must use http or https protocol.`);
  }

  return trimmed.replace(/\/+$/, '');
};

const supabaseUrl = validateHttpUrl('SUPABASE_URL', process.env.SUPABASE_URL);
const supabaseJwksUrl =
  validateHttpUrl('SUPABASE_JWKS_URL', process.env.SUPABASE_JWKS_URL) ||
  (supabaseUrl ? `${supabaseUrl}/auth/v1/.well-known/jwks.json` : '');

const rawClientOrigins = (process.env.CLIENT_URL ?? 'http://localhost:5173')
  .split(',')
  .map((entry) => entry.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const clientUrls =
  rawClientOrigins.length > 0 ? rawClientOrigins : ['http://localhost:5173'];

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parsePort(process.env.PORT, 5000),
  clientUrl: clientUrls[0],
  clientUrls,
  supabaseUrl,
  supabasePublishableKey: process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? '',
  supabaseSecretKey: process.env.SUPABASE_SECRET_KEY?.trim() ?? '',
  supabaseJwksUrl,
  jwtSecret: process.env.JWT_SECRET ?? '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  uploadDir: path.resolve(
    path.resolve(__dirname, '../..'),
    process.env.UPLOAD_DIR ?? '../uploads',
  ),
  maxFileSizeMb: parsePositiveInt(process.env.MAX_FILE_SIZE_MB, 5),
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? '',
    apiKey: process.env.CLOUDINARY_API_KEY?.trim() ?? '',
    apiSecret: process.env.CLOUDINARY_API_SECRET?.trim() ?? '',
  },
  aiServiceUrl: process.env.AI_SERVICE_URL ?? 'http://localhost:8000',
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: parsePort(process.env.SMTP_PORT, 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.EMAIL_FROM ?? '',
  },
} as const;

export const isAllowedCorsOrigin = (origin: string | undefined): boolean => {
  if (!origin) {
    return true;
  }
  const normalized = origin.trim().replace(/\/+$/, '');
  if (env.clientUrls.includes(normalized)) {
    return true;
  }
  if (env.nodeEnv !== 'production') {
    try {
      const parsed = new URL(normalized);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
      ) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
};

export interface EnvValidationResult {
  isSupabaseConfigured: boolean;
  missingSupabaseVars: string[];
}

export const validateSupabaseEnv = (): EnvValidationResult => {
  const missingSupabaseVars: string[] = [];

  if (!env.supabaseUrl) {
    missingSupabaseVars.push('SUPABASE_URL');
  }
  if (!env.supabaseSecretKey) {
    missingSupabaseVars.push('SUPABASE_SECRET_KEY');
  }

  if (missingSupabaseVars.length > 0 && env.nodeEnv === 'production') {
    throw new Error(
      `Missing required Supabase environment variables: ${missingSupabaseVars.join(', ')}`,
    );
  }

  return {
    isSupabaseConfigured: missingSupabaseVars.length === 0,
    missingSupabaseVars,
  };
};

export const isCloudinaryConfigured = (): boolean =>
  Boolean(
    env.cloudinary.cloudName &&
      env.cloudinary.apiKey &&
      env.cloudinary.apiSecret,
  );

export const getCloudinaryStatusSummary = () => ({
  configured: isCloudinaryConfigured(),
  cloudName: env.cloudinary.cloudName || null,
  folders: {
    lostItems: 'smart-lost-found/lost-items',
    foundItems: 'smart-lost-found/found-items',
    claimEvidence: 'smart-lost-found/claim-evidence',
  },
});
