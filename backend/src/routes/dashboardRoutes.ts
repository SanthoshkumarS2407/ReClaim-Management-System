import { Router } from 'express';
import {
  getAdminDashboard,
  getStaffDashboard,
  getUserDashboard,
} from '../controllers/dashboardController';
import { requireAuth, requireRole } from '../middleware/authMiddleware';

const dashboardRouter = Router();

dashboardRouter.get('/user', requireAuth, requireRole('USER', 'STAFF', 'ADMIN'), getUserDashboard);
dashboardRouter.get('/staff', requireAuth, requireRole('STAFF', 'ADMIN'), getStaffDashboard);
dashboardRouter.get('/admin', requireAuth, requireRole('ADMIN'), getAdminDashboard);

export default dashboardRouter;
