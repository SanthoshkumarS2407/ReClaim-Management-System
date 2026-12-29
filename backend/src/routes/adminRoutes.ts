import { Router } from 'express';
import {
  createStandardUser,
  createUser,
  deleteDemoDataset,
  getAdminMediaStatus,
  getAdminReportExport,
  getAuditLogs,
  getUsers,
  patchUserRole,
  postMigrateLegacyMedia,
  postSeedDemoDataset,
} from '../controllers/adminController';
import { requireAuth, requireRole } from '../middleware/authMiddleware';
import { apiWriteRateLimiter } from '../middleware/rateLimitMiddleware';

const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('ADMIN'));

adminRouter.get('/users', getUsers);
adminRouter.post('/users', apiWriteRateLimiter, createUser);
adminRouter.post('/users/user', apiWriteRateLimiter, createStandardUser);
adminRouter.patch('/users/:id/role', apiWriteRateLimiter, patchUserRole);
adminRouter.get('/audit-logs', getAuditLogs);
adminRouter.get('/reports/export', getAdminReportExport);
adminRouter.get('/media/status', getAdminMediaStatus);
adminRouter.post('/media/migrate-legacy', apiWriteRateLimiter, postMigrateLegacyMedia);
adminRouter.post('/demo-dataset/seed', apiWriteRateLimiter, postSeedDemoDataset);
adminRouter.delete('/demo-dataset', apiWriteRateLimiter, deleteDemoDataset);

export default adminRouter;
