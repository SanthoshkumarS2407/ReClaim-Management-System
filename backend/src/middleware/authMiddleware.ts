import { Request, RequestHandler } from 'express';
import { getSupabaseClient } from '../config/db';
import { ProfileRow, UserRole } from '../models/database.types';
import { fetchOrSyncProfile } from '../services/authService';
import { isDemoEmail } from '../services/demoService';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';
import { mapSupabaseAuthError } from '../utils/supabaseErrors';

export interface AuthenticatedContext {
  userId: string;
  email: string;
  accessToken: string;
  isDemo: boolean;
  profile: ProfileRow;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthenticatedContext;
  }
}

export const extractBearerToken = (req: Request): string | null => {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') {
    return null;
  }
  const [scheme, token] = authHeader.trim().split(/\s+/);
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
    return null;
  }
  return token;
};

export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw new ApiError(401, 'Authentication required. Please sign in.', 'AUTH_REQUIRED');
    }

    const adminClient = getSupabaseClient();
    const { data, error } = await adminClient.auth.getUser(token);

    if (error || !data.user) {
      if (error) {
        logger.warn(`Auth token verification rejected (status=${error.status ?? 'unknown'}, code=${error.code ?? 'none'}): ${error.message}`);
      }
      const mapped = mapSupabaseAuthError(
        error ?? new ApiError(401, 'Session is invalid or expired.', 'SESSION_EXPIRED'),
      );
      if (mapped.code === 'AUTH_NETWORK_ERROR' || mapped.statusCode === 503) {
        throw mapped;
      }
      throw new ApiError(
        401,
        'Session is invalid or has expired. Please sign in again.',
        'SESSION_EXPIRED',
      );
    }

    const profile = await fetchOrSyncProfile(data.user);

    req.auth = {
      userId: data.user.id,
      email: data.user.email ?? profile.email,
      accessToken: token,
      isDemo: isDemoEmail(profile.email),
      profile,
    };

    next();
  } catch (err) {
    next(err);
  }
};

export const requireRole = (...allowedRoles: UserRole[]): RequestHandler => {
  return (req, _res, next) => {
    if (!req.auth) {
      next(new ApiError(401, 'Authentication required.', 'AUTH_REQUIRED'));
      return;
    }

    if (!allowedRoles.includes(req.auth.profile.role)) {
      next(
        new ApiError(
          403,
          `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
          'FORBIDDEN_ROLE',
        ),
      );
      return;
    }

    next();
  };
};
