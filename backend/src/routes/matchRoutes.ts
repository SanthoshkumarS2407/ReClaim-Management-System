import { Router } from 'express';
import {
  getMatches,
  patchMatchReview,
  postRecomputeMatches,
} from '../controllers/matchController';
import { requireAuth, requireRole } from '../middleware/authMiddleware';
import { apiWriteRateLimiter } from '../middleware/rateLimitMiddleware';

const matchRouter = Router();

matchRouter.use(requireAuth);

matchRouter.get('/', requireRole('USER', 'STAFF', 'ADMIN'), getMatches);
matchRouter.post(
  '/recompute',
  requireRole('STAFF', 'ADMIN'),
  apiWriteRateLimiter,
  postRecomputeMatches,
);
matchRouter.patch(
  '/:id',
  requireRole('STAFF', 'ADMIN'),
  apiWriteRateLimiter,
  patchMatchReview,
);

export default matchRouter;
