import { Request, RequestHandler } from 'express';
import { ApiError } from '../utils/ApiError';

interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  message: string;
  keyResolver?: (req: Request) => string;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

const stores = new Map<string, Map<string, BucketEntry>>();

const sweepTimer = setInterval(() => {
  const now = Date.now();
  for (const store of stores.values()) {
    for (const [key, entry] of store.entries()) {
      if (entry.resetAt <= now) {
        store.delete(key);
      }
    }
  }
}, 60 * 1000);
sweepTimer.unref();

const resolveClientIp = (req: Request): string => {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return (req.ip ?? req.socket.remoteAddress ?? 'unknown').replace(/^::ffff:/, '');
};

export const createRateLimiter = (options: RateLimitOptions): RequestHandler => {
  const store = new Map<string, BucketEntry>();
  stores.set(options.keyPrefix, store);

  return (req, res, next) => {
    const now = Date.now();
    const customKey = options.keyResolver ? options.keyResolver(req) : resolveClientIp(req);
    const key = `${options.keyPrefix}:${customKey}`;

    const existing = store.get(key);
    if (!existing || existing.resetAt <= now) {
      const nextEntry: BucketEntry = {
        count: 1,
        resetAt: now + options.windowMs,
      };
      store.set(key, nextEntry);
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - 1)));
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      next(new ApiError(429, options.message, 'RATE_LIMITED'));
      return;
    }

    existing.count += 1;
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.maxRequests - existing.count)));
    next();
  };
};

export const authRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxRequests: 60,
  keyPrefix: 'auth',
  message: 'Too many authentication requests from this address. Please wait before retrying.',
});

export const authSensitiveEmailLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'auth-email',
  message: 'Too many attempts for this account email. Please wait a few minutes and try again.',
  keyResolver: (req) => {
    const rawEmail =
      req.body && typeof req.body === 'object' && typeof (req.body as { email?: unknown }).email === 'string'
        ? (req.body as { email: string }).email.trim().toLowerCase()
        : 'anonymous';
    return `${resolveClientIp(req)}:${rawEmail}`;
  },
});

export const apiWriteRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 90,
  keyPrefix: 'api-write',
  message: 'Write rate limit exceeded. Please pause briefly before submitting again.',
  keyResolver: (req) => req.auth?.userId ?? resolveClientIp(req),
});

export const demoLoginRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'demo-login',
  message: 'Too many demo session requests. Please wait a moment and try again.',
});
