import { Router } from 'express';
import adminRouter from './adminRoutes';
import authRouter from './authRoutes';
import claimRouter from './claimRoutes';
import dashboardRouter from './dashboardRoutes';
import discoveryRouter from './discoveryRoutes';
import foundItemRouter from './foundItemRoutes';
import handoverRouter from './handoverRoutes';
import healthRouter from './healthRoutes';
import locationRouter from './locationRoutes';
import lostItemRouter from './lostItemRoutes';
import matchRouter from './matchRoutes';
import notificationRouter from './notificationRoutes';
import storageLocationRouter from './storageLocationRoutes';

const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/dashboard', dashboardRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/storage-locations', storageLocationRouter);
apiRouter.use('/found-items', foundItemRouter);
apiRouter.use('/lost-items', lostItemRouter);
apiRouter.use('/matches', matchRouter);
apiRouter.use('/claims', claimRouter);
apiRouter.use('/handovers', handoverRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/location', locationRouter);
apiRouter.use('/discovery', discoveryRouter);

export default apiRouter;
