import { Router } from 'express';
import {
  getMyNotifications,
  patchNotificationRead,
  postMarkAllNotificationsRead,
} from '../controllers/notificationController';
import { requireAuth, requireRole } from '../middleware/authMiddleware';

const notificationRouter = Router();

notificationRouter.use(requireAuth, requireRole('USER', 'STAFF', 'ADMIN'));

notificationRouter.get('/', getMyNotifications);
notificationRouter.patch('/read-all', postMarkAllNotificationsRead);
notificationRouter.patch('/:id/read', patchNotificationRead);

export default notificationRouter;
