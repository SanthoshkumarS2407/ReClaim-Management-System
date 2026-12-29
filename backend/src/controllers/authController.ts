import { RequestHandler } from 'express';
import { extractBearerToken } from '../middleware/authMiddleware';
import { recordAuditLog } from '../services/auditService';
import {
  completePasswordReset,
  loginUser,
  logoutUser,
  refreshUserSession,
  registerUser,
  requestPasswordReset,
  updateOwnProfile,
} from '../services/authService';
import { authenticateDemoAccount } from '../services/demoService';
import { ApiError } from '../utils/ApiError';

export const signup: RequestHandler = async (req, res) => {
  const { email, password, fullName, phone, role } = req.body ?? {};
  const result = await registerUser({ email, password, fullName, phone, role });

  res.status(201).json({
    success: true,
    message: result.requiresEmailConfirmation
      ? 'Account created. Please check your email to verify your address before signing in.'
      : 'Account created successfully.',
    data: result,
  });
};

export const login: RequestHandler = async (req, res) => {
  const { email, password } = req.body ?? {};
  const result = await loginUser({ email, password });

  res.status(200).json({
    success: true,
    message: 'Signed in successfully.',
    data: result,
  });
};

export const demoLogin: RequestHandler = async (req, res) => {
  const { role } = req.body ?? {};
  const result = await authenticateDemoAccount(role);

  res.status(200).json({
    success: true,
    message: `Signed in to isolated ${result.profile.role} demo session.`,
    data: result,
  });
};

export const refreshSession: RequestHandler = async (req, res) => {
  const { refreshToken } = req.body ?? {};
  const result = await refreshUserSession(refreshToken);

  res.status(200).json({
    success: true,
    data: result,
  });
};

export const logout: RequestHandler = async (req, res) => {
  const token = extractBearerToken(req) ?? undefined;
  await logoutUser(token);

  res.status(200).json({
    success: true,
    message: 'Signed out successfully.',
  });
};

export const forgotPassword: RequestHandler = async (req, res) => {
  const { email } = req.body ?? {};
  await requestPasswordReset(email);

  res.status(200).json({
    success: true,
    message: 'If an account exists for that email, a password reset link has been sent.',
  });
};

export const resetPassword: RequestHandler = async (req, res) => {
  const { accessToken, tokenHash, newPassword } = req.body ?? {};
  await completePasswordReset({ accessToken, tokenHash, newPassword });

  res.status(200).json({
    success: true,
    message: 'Your password has been updated. You may now sign in with your new password.',
  });
};

export const getCurrentSession: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  res.status(200).json({
    success: true,
    data: {
      user: {
        id: req.auth.userId,
        email: req.auth.email,
      },
      profile: {
        ...req.auth.profile,
        isDemo: req.auth.isDemo,
      },
    },
  });
};

export const updateProfile: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const { fullName, phone, department, role, isActive, is_active } = req.body ?? {};
  const updated = await updateOwnProfile(req.auth.userId, {
    fullName,
    phone,
    department,
    role,
    isActive: isActive ?? is_active,
  });

  await recordAuditLog({
    actorId: req.auth.userId,
    actorRole: req.auth.profile.role,
    action: 'USER_PROFILE_UPDATED',
    entityType: 'profiles',
    entityId: updated.id,
    req,
  });

  res.status(200).json({
    success: true,
    message: 'Profile updated successfully.',
    data: {
      profile: updated,
    },
  });
};
