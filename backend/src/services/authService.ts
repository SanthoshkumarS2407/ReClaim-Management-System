import { Session, User } from '@supabase/supabase-js';
import { createSupabaseAuthClient, getSupabaseClient } from '../config/db';
import { env } from '../config/env';
import { ProfileRow } from '../models/database.types';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';
import { mapPostgresError, mapSupabaseAuthError } from '../utils/supabaseErrors';
import {
  validateEmail,
  validateFullName,
  validateNonEmptyPassword,
  validateOptionalDepartment,
  validateOptionalPhone,
  validatePassword,
} from '../utils/validation';
import { recordAuditLog } from './auditService';
import { isDemoEmail } from './demoService';

export interface SessionPayload {
  accessToken: string;
  refreshToken: string;
  expiresAt: number | null;
  expiresIn: number | null;
}

export interface AuthUserPayload {
  id: string;
  email: string;
  emailConfirmedAt: string | null;
}

export interface AuthResultPayload {
  requiresEmailConfirmation: boolean;
  session: SessionPayload | null;
  user: AuthUserPayload;
  profile: ProfileRow & { isDemo?: boolean };
}

const formatSession = (session: Session): SessionPayload => ({
  accessToken: session.access_token,
  refreshToken: session.refresh_token,
  expiresAt: session.expires_at ?? null,
  expiresIn: session.expires_in ?? null,
});

const formatAuthUser = (user: User): AuthUserPayload => ({
  id: user.id,
  email: user.email ?? '',
  emailConfirmedAt: user.email_confirmed_at ?? null,
});

const deriveFallbackName = (user: User, explicitFullName?: string): string => {
  if (explicitFullName && explicitFullName.trim().length >= 2) {
    return explicitFullName.trim();
  }
  const metaName = user.user_metadata?.full_name;
  if (typeof metaName === 'string' && metaName.trim().length >= 2) {
    return metaName.trim();
  }
  const emailLocal = (user.email ?? 'user').split('@')[0]?.trim() || 'User';
  return emailLocal.length >= 2 ? emailLocal : 'System User';
};

export const fetchOrSyncProfile = async (
  user: User,
  fallbackMeta?: { fullName?: string; phone?: string | null },
): Promise<ProfileRow> => {
  const adminClient = getSupabaseClient();

  const { data: existingProfile, error: selectError } = await adminClient
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (selectError) {
    throw mapPostgresError(selectError, 'Unable to read user profile.');
  }

  if (existingProfile) {
    const profile = existingProfile as ProfileRow;
    if (!profile.is_active) {
      throw new ApiError(
        403,
        'Your account has been deactivated. Please contact an administrator.',
        'ACCOUNT_INACTIVE',
      );
    }

    if (user.email && profile.email.toLowerCase() !== user.email.toLowerCase()) {
      const { data: synced, error: syncErr } = await adminClient
        .from('profiles')
        .update({ email: user.email.toLowerCase() })
        .eq('id', user.id)
        .select('*')
        .single();

      if (syncErr) {
        throw mapPostgresError(syncErr, 'Failed to synchronize user profile email.');
      }
      return synced as ProfileRow;
    }

    return profile;
  }

  const email = validateEmail(user.email);
  const fullName = deriveFallbackName(user, fallbackMeta?.fullName);
  const phone = fallbackMeta?.phone ?? validateOptionalPhone(user.user_metadata?.phone);

  const { data: created, error: insertError } = await adminClient
    .from('profiles')
    .insert({
      id: user.id,
      email,
      full_name: fullName,
      phone,
      role: 'USER',
      is_active: true,
    })
    .select('*')
    .single();

  if (insertError) {
    throw mapPostgresError(insertError, 'Failed to synchronize user profile.');
  }

  return created as ProfileRow;
};

export const registerUser = async (input: {
  email: unknown;
  password: unknown;
  fullName: unknown;
  phone?: unknown;
  role?: unknown;
}): Promise<AuthResultPayload> => {
  if (input.role !== undefined && input.role !== 'USER') {
    throw new ApiError(
      403,
      'Self-registration is restricted to USER accounts. Elevated roles can only be assigned by an ADMIN.',
      'ROLE_SELF_ASSIGNMENT_FORBIDDEN',
    );
  }

  const email = validateEmail(input.email);
  if (isDemoEmail(email)) {
    throw new ApiError(
      403,
      'Reserved demo addresses cannot be used for public signup. Use Demo Login instead.',
      'DEMO_EMAIL_RESERVED',
    );
  }
  const password = validatePassword(input.password);
  const fullName = validateFullName(input.fullName);
  const phone = validateOptionalPhone(input.phone);

  const adminClient = getSupabaseClient();
  const authClient = createSupabaseAuthClient();

  const { data: existingProfile, error: existingErr } = await adminClient
    .from('profiles')
    .select('id')
    .eq('email', email)
    .maybeSingle();

  if (existingErr) {
    throw mapPostgresError(existingErr, 'Failed to verify existing user accounts.');
  }

  if (existingProfile) {
    throw new ApiError(409, 'An account with this email already exists.', 'EMAIL_ALREADY_EXISTS');
  }

  const { data: signUpData, error: signUpError } = await authClient.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${env.clientUrl}/login`,
      data: {
        full_name: fullName,
        ...(phone ? { phone } : {}),
      },
    },
  });

  if (signUpError) {
    logger.warn(
      `Supabase signup rejected (name=${signUpError.name ?? 'none'}, status=${signUpError.status ?? 'unknown'}, code=${signUpError.code ?? 'none'}): ${signUpError.message}`,
    );
    throw mapSupabaseAuthError(signUpError);
  }

  if (!signUpData.user) {
    throw new ApiError(500, 'Registration did not return a user record.');
  }

  // Supabase obfuscates duplicate confirmed signups with an empty identities array.
  if (Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0) {
    throw new ApiError(409, 'An account with this email already exists.', 'EMAIL_ALREADY_EXISTS');
  }

  const createdUser = signUpData.user;

  const { data: profileData, error: profileError } = await adminClient
    .from('profiles')
    .insert({
      id: createdUser.id,
      email,
      full_name: fullName,
      phone,
      role: 'USER',
      is_active: true,
    })
    .select('*')
    .single();

  if (profileError || !profileData) {
    if (profileError?.code === '23505') {
      throw new ApiError(409, 'An account with this email already exists.', 'EMAIL_ALREADY_EXISTS');
    }

    try {
      await adminClient.auth.admin.deleteUser(createdUser.id);
      logger.warn(`Rolled back auth user ${createdUser.id} after profile creation failure.`);
    } catch (rollbackErr) {
      const msg = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
      logger.error(`Failed to roll back auth user ${createdUser.id}: ${msg}`);
    }

    throw mapPostgresError(
      profileError ?? new Error('Profile creation returned empty record.'),
      'Failed to create user profile. Account creation was rolled back.',
    );
  }

  const profile = profileData as ProfileRow;

  await recordAuditLog({
    actorId: profile.id,
    actorRole: profile.role,
    action: 'USER_REGISTERED',
    entityType: 'profiles',
    entityId: profile.id,
    metadata: { email: profile.email },
  });

  return {
    requiresEmailConfirmation: !signUpData.session,
    session: signUpData.session ? formatSession(signUpData.session) : null,
    user: formatAuthUser(createdUser),
    profile: { ...profile, isDemo: false },
  };
};

export const loginUser = async (input: {
  email: unknown;
  password: unknown;
}): Promise<AuthResultPayload> => {
  const email = validateEmail(input.email);
  const password = validateNonEmptyPassword(input.password);

  const authClient = createSupabaseAuthClient();
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });

  if (error) {
    throw mapSupabaseAuthError(error);
  }

  if (!data.user || !data.session) {
    throw new ApiError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  try {
    const profile = await fetchOrSyncProfile(data.user);

    await recordAuditLog({
      actorId: profile.id,
      actorRole: profile.role,
      action: 'USER_LOGGED_IN',
      entityType: 'profiles',
      entityId: profile.id,
    });

    return {
      requiresEmailConfirmation: false,
      session: formatSession(data.session),
      user: formatAuthUser(data.user),
      profile: { ...profile, isDemo: isDemoEmail(profile.email) },
    };
  } catch (err) {
    try {
      await getSupabaseClient().auth.admin.signOut(data.session.access_token);
    } catch {
      // Ignore cleanup failure if profile check failed.
    }
    throw err;
  }
};

export const refreshUserSession = async (refreshTokenInput: unknown): Promise<AuthResultPayload> => {
  if (typeof refreshTokenInput !== 'string' || !refreshTokenInput.trim()) {
    throw new ApiError(400, 'Refresh token is required.', 'REFRESH_TOKEN_REQUIRED');
  }

  const authClient = createSupabaseAuthClient();
  const { data, error } = await authClient.auth.refreshSession({
    refresh_token: refreshTokenInput.trim(),
  });

  if (error) {
    throw mapSupabaseAuthError(error);
  }

  if (!data.session || !data.user) {
    throw new ApiError(401, 'Session has expired. Please sign in again.', 'SESSION_EXPIRED');
  }

  const profile = await fetchOrSyncProfile(data.user);

  return {
    requiresEmailConfirmation: false,
    session: formatSession(data.session),
    user: formatAuthUser(data.user),
    profile: { ...profile, isDemo: isDemoEmail(profile.email) },
  };
};

export const logoutUser = async (accessToken: string | undefined): Promise<void> => {
  if (!accessToken) {
    return;
  }

  const adminClient = getSupabaseClient();
  const { error } = await adminClient.auth.admin.signOut(accessToken, 'global');

  if (error) {
    const mapped = mapSupabaseAuthError(error);
    // Allow client logout to succeed cleanly if session was already expired/revoked.
    if (mapped.statusCode === 401) {
      return;
    }
    throw mapped;
  }
};

export const requestPasswordReset = async (emailInput: unknown): Promise<void> => {
  const email = validateEmail(emailInput);
  if (isDemoEmail(email)) {
    // Do not dispatch reset emails for reserved demo sandbox accounts.
    return;
  }
  const authClient = createSupabaseAuthClient();

  const { error } = await authClient.auth.resetPasswordForEmail(email, {
    redirectTo: `${env.clientUrl}/reset-password`,
  });

  if (error) {
    const mapped = mapSupabaseAuthError(error);
    if (mapped.statusCode >= 500 || mapped.statusCode === 429) {
      throw mapped;
    }
  }
};

export const completePasswordReset = async (input: {
  accessToken?: unknown;
  tokenHash?: unknown;
  newPassword: unknown;
}): Promise<void> => {
  const newPassword = validatePassword(input.newPassword);
  const adminClient = getSupabaseClient();
  const authClient = createSupabaseAuthClient();

  const accessToken =
    typeof input.accessToken === 'string' && input.accessToken.trim()
      ? input.accessToken.trim()
      : null;
  const tokenHash =
    typeof input.tokenHash === 'string' && input.tokenHash.trim()
      ? input.tokenHash.trim()
      : null;

  if (!accessToken && !tokenHash) {
    throw new ApiError(
      400,
      'A valid password reset token is required. Please request a new reset link.',
      'RESET_TOKEN_REQUIRED',
    );
  }

  let verifiedUser: User | null = null;

  if (tokenHash) {
    const { data, error } = await authClient.auth.verifyOtp({
      token_hash: tokenHash,
      type: 'recovery',
    });
    if (error || !data.user) {
      throw new ApiError(
        401,
        'Password reset link is invalid or has expired. Please request a new one.',
        'INVALID_RESET_TOKEN',
      );
    }
    verifiedUser = data.user;
  } else if (accessToken) {
    const { data, error } = await adminClient.auth.getUser(accessToken);
    if (error || !data.user) {
      throw new ApiError(
        401,
        'Password reset link is invalid or has expired. Please request a new one.',
        'INVALID_RESET_TOKEN',
      );
    }
    verifiedUser = data.user;
  }

  if (!verifiedUser) {
    throw new ApiError(401, 'Unable to verify recovery session.', 'INVALID_RESET_TOKEN');
  }

  const { error: updateError } = await adminClient.auth.admin.updateUserById(verifiedUser.id, {
    password: newPassword,
  });

  if (updateError) {
    throw mapSupabaseAuthError(updateError);
  }

  if (accessToken) {
    try {
      await adminClient.auth.admin.signOut(accessToken, 'global');
    } catch {
      // Best-effort revocation of the recovery token.
    }
  }

  await recordAuditLog({
    actorId: verifiedUser.id,
    actorRole: null,
    action: 'USER_PASSWORD_RESET',
    entityType: 'profiles',
    entityId: verifiedUser.id,
  });
};

export const updateOwnProfile = async (
  userId: string,
  input: {
    fullName?: unknown;
    phone?: unknown;
    department?: unknown;
    role?: unknown;
    isActive?: unknown;
  },
): Promise<ProfileRow> => {
  if (input.role !== undefined || input.isActive !== undefined) {
    throw new ApiError(
      403,
      'You are not permitted to modify your own role or account activation status.',
      'ROLE_SELF_ASSIGNMENT_FORBIDDEN',
    );
  }

  const updates: Partial<Pick<ProfileRow, 'full_name' | 'phone' | 'department'>> = {};

  if (input.fullName !== undefined) {
    updates.full_name = validateFullName(input.fullName);
  }
  if (input.phone !== undefined) {
    updates.phone = validateOptionalPhone(input.phone);
  }
  if (input.department !== undefined) {
    updates.department = validateOptionalDepartment(input.department);
  }

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, 'Provide at least one profile field to update.');
  }

  const adminClient = getSupabaseClient();
  const { data, error } = await adminClient
    .from('profiles')
    .update(updates)
    .eq('id', userId)
    .select('*')
    .single();

  if (error || !data) {
    throw mapPostgresError(error, 'Failed to update profile.');
  }

  return {
    ...(data as ProfileRow),
    isDemo: isDemoEmail((data as ProfileRow).email),
  } as ProfileRow;
};
