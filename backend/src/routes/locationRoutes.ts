import { Router } from 'express';
import {
  getMyPreferredLocation,
  getReverseLocation,
  getSearchLocations,
  putMyPreferredLocation,
} from '../controllers/locationController';
import { requireAuth } from '../middleware/authMiddleware';
import { apiWriteRateLimiter } from '../middleware/rateLimitMiddleware';

const locationRouter = Router();

locationRouter.use(requireAuth);

locationRouter.get('/search', getSearchLocations);
locationRouter.get('/reverse', getReverseLocation);
locationRouter.get('/preferred', getMyPreferredLocation);
locationRouter.put('/preferred', apiWriteRateLimiter, putMyPreferredLocation);

export default locationRouter;
