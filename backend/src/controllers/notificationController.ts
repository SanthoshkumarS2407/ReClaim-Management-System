import { RequestHandler } from 'express';
import {
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationService';
import { ApiError } from '../utils/ApiError';

export const getMyNotifications: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const unreadOnly = req.query.unreadOnly === 'true';
  const rawLimit =
    typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 25;
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? rawLimit : 25;

  const result = await listNotificationsForUser(req.auth.userId, {
    unreadOnly,
    limit,
  });

  res.status(200).json({
    success: true,
    data: result,
  });
};

export const patchNotificationRead: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const result = await markNotificationRead(req.params.id, req.auth.userId);

  res.status(200).json({
    success: true,
    data: result,
  });
};

export const postMarkAllNotificationsRead: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new ApiError(401, 'Authentication required.');
  }

  const result = await markAllNotificationsRead(req.auth.userId);

  res.status(200).json({
    success: true,
    data: result,
  });
};
