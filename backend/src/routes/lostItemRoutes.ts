import { Router } from 'express';
import {
  getLostCatalog,
  getLostItem,
  getLostItems,
  patchLostItem,
  postLostItem,
} from '../controllers/lostItemController';
import { requireAuth, requireRole } from '../middleware/authMiddleware';
import { apiWriteRateLimiter } from '../middleware/rateLimitMiddleware';
import { uploadSingleFoundPhoto } from '../middleware/uploadMiddleware';

const lostItemRouter = Router();

lostItemRouter.use(requireAuth, requireRole('USER', 'STAFF', 'ADMIN'));

lostItemRouter.get('/', getLostItems);
lostItemRouter.get('/catalog', getLostCatalog);
lostItemRouter.get('/:id', getLostItem);
lostItemRouter.post('/', apiWriteRateLimiter, uploadSingleFoundPhoto, postLostItem);
lostItemRouter.patch('/:id', apiWriteRateLimiter, patchLostItem);

export default lostItemRouter;
