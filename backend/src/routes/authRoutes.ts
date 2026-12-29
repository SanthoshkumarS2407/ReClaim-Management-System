import { Router } from 'express';
import {
  demoLogin,
  forgotPassword,
  getCurrentSession,
  login,
  logout,
  refreshSession,
  resetPassword,
  signup,
  updateProfile,
} from '../controllers/authController';
import { requireAuth } from '../middleware/authMiddleware';
import {
  authRateLimiter,
  authSensitiveEmailLimiter,
  demoLoginRateLimiter,
} from '../middleware/rateLimitMiddleware';

const authRouter = Router();

authRouter.post('/signup', authRateLimiter, authSensitiveEmailLimiter, signup);
authRouter.post('/login', authRateLimiter, authSensitiveEmailLimiter, login);
authRouter.post('/demo-login', authRateLimiter, demoLoginRateLimiter, demoLogin);
authRouter.post('/refresh', authRateLimiter, refreshSession);
authRouter.post('/logout', logout);
authRouter.post('/forgot-password', authRateLimiter, authSensitiveEmailLimiter, forgotPassword);
authRouter.post('/reset-password', authRateLimiter, resetPassword);

authRouter.get('/me', requireAuth, getCurrentSession);
authRouter.patch('/profile', requireAuth, updateProfile);

export default authRouter;
