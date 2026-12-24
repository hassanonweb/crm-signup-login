import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';

export interface RateLimitRule {
  windowMs: number;
  limit: number;
}

export const RATE_LIMITS = {
  capture: { windowMs: 10 * 60_000, limit: 30 },
  signIn: { windowMs: 15 * 60_000, limit: 10 },
  passwordReset: { windowMs: 15 * 60_000, limit: 5 },
} satisfies Record<string, RateLimitRule>;

export type RateLimits = Record<keyof typeof RATE_LIMITS, RateLimitRule>;

const passThrough: RequestHandler = (_req, _res, next) => {
  next();
};

/**
 * In-memory limiter per client IP. Behind several servers, give it a shared store (Redis) so the
 * limit is global; the interface stays the same.
 */
export function limiter(rule: RateLimitRule, enabled: boolean): RequestHandler {
  if (!enabled) return passThrough;
  return rateLimit({
    ...rule,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many attempts. Please wait a few minutes and try again.',
        },
      });
    },
  });
}
