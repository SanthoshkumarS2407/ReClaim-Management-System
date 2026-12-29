import { Router } from 'express';
import { getHandovers, postHandover } from '../controllers/handoverController';
import { requireAuth, requireRole } from '../middleware/authMiddleware';
import { apiWriteRateLimiter } from '../middleware/rateLimitMiddleware';

const handoverRouter = Router();

handoverRouter.use(requireAuth);

handoverRouter.get('/', requireRole('USER', 'STAFF', 'ADMIN'), getHandovers);
handoverRouter.post(
  '/',
  requireRole('STAFF', 'ADMIN'),
  apiWriteRateLimiter,
  postHandover,
);

export default handoverRouter;
