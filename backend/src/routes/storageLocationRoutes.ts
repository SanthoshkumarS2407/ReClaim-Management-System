import { Router } from 'express';
import {
  getStorageLocations,
  patchStorageLocation,
  postStorageLocation,
} from '../controllers/storageLocationController';
import { requireAuth, requireRole } from '../middleware/authMiddleware';
import { apiWriteRateLimiter } from '../middleware/rateLimitMiddleware';

const storageLocationRouter = Router();

storageLocationRouter.use(requireAuth);

storageLocationRouter.get('/', requireRole('STAFF', 'ADMIN'), getStorageLocations);
storageLocationRouter.post('/', requireRole('ADMIN'), apiWriteRateLimiter, postStorageLocation);
storageLocationRouter.patch('/:id', requireRole('ADMIN'), apiWriteRateLimiter, patchStorageLocation);

export default storageLocationRouter;
