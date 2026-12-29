import { Router } from 'express';
import {
  getFoundCatalog,
  getFoundItemDetail,
  getFoundItems,
  patchFoundItem,
  postFoundItem,
} from '../controllers/foundItemController';
import { requireAuth, requireRole } from '../middleware/authMiddleware';
import { apiWriteRateLimiter } from '../middleware/rateLimitMiddleware';
import { uploadItemPhotos } from '../middleware/uploadMiddleware';

const foundItemRouter = Router();

foundItemRouter.use(requireAuth);

// Public-safe found catalog search & detail view for authenticated USER/STAFF/ADMIN
foundItemRouter.get('/catalog', requireRole('USER', 'STAFF', 'ADMIN'), getFoundCatalog);
foundItemRouter.get('/catalog/:id', requireRole('USER', 'STAFF', 'ADMIN'), getFoundItemDetail);

// Custody queue and item intake strictly restricted to STAFF/ADMIN
foundItemRouter.get('/', requireRole('STAFF', 'ADMIN'), getFoundItems);
foundItemRouter.get('/:id', requireRole('USER', 'STAFF', 'ADMIN'), getFoundItemDetail);
foundItemRouter.post(
  '/',
  requireRole('STAFF', 'ADMIN'),
  apiWriteRateLimiter,
  uploadItemPhotos,
  postFoundItem,
);
foundItemRouter.patch(
  '/:id',
  requireRole('STAFF', 'ADMIN'),
  apiWriteRateLimiter,
  patchFoundItem,
);

export default foundItemRouter;
