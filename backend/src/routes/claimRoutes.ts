import { Router } from 'express';
import {
  getClaims,
  patchClaimCancel,
  patchClaimEvidence,
  patchClaimReview,
  postClaim,
} from '../controllers/claimController';
import { requireAuth, requireRole } from '../middleware/authMiddleware';
import { apiWriteRateLimiter } from '../middleware/rateLimitMiddleware';
import { uploadSingleFoundPhoto } from '../middleware/uploadMiddleware';

const claimRouter = Router();

claimRouter.use(requireAuth);

claimRouter.get('/', requireRole('USER', 'STAFF', 'ADMIN'), getClaims);
claimRouter.post(
  '/',
  requireRole('USER', 'STAFF', 'ADMIN'),
  apiWriteRateLimiter,
  uploadSingleFoundPhoto,
  postClaim,
);
claimRouter.patch(
  '/:id/evidence',
  requireRole('USER', 'STAFF', 'ADMIN'),
  apiWriteRateLimiter,
  uploadSingleFoundPhoto,
  patchClaimEvidence,
);
claimRouter.patch(
  '/:id/cancel',
  requireRole('USER', 'STAFF', 'ADMIN'),
  apiWriteRateLimiter,
  patchClaimCancel,
);
claimRouter.patch(
  '/:id/review',
  requireRole('STAFF', 'ADMIN'),
  apiWriteRateLimiter,
  patchClaimReview,
);

export default claimRouter;
