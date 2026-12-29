import { Router } from 'express';
import {
  getDiscoveryItemDetail,
  getNearbyDiscovery,
} from '../controllers/discoveryController';
import { requireAuth, requireRole } from '../middleware/authMiddleware';

const discoveryRouter = Router();

discoveryRouter.use(requireAuth, requireRole('USER', 'STAFF', 'ADMIN'));

discoveryRouter.get('/nearby', getNearbyDiscovery);
discoveryRouter.get('/items/:itemType/:id', getDiscoveryItemDetail);

export default discoveryRouter;
