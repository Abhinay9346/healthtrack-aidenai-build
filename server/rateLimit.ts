import type { NextFunction, Request, Response } from 'express';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  now?: () => number;
}

/**
 * In-memory sliding-window rate limiter keyed by client IP or authenticated UID.
 */
export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly nowFn: () => number;

  constructor(options: RateLimiterOptions) {
    this.windowMs = options.windowMs;
    this.maxRequests = options.maxRequests;
    this.nowFn = options.now ?? (() => Date.now());
  }

  private pruneMap(cutoff: number): void {
    if (this.hits.size < 1000) return;
    for (const [key, timestamps] of this.hits.entries()) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= cutoff) {
        this.hits.delete(key);
      }
    }
  }

  consume(key: string): RateLimitResult {
    const now = this.nowFn();
    const cutoff = now - this.windowMs;
    this.pruneMap(cutoff);

    const existing = this.hits.get(key) ?? [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      const oldest = active[0];
      const resetAtMs = oldest + this.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - now) / 1000));
      this.hits.set(key, active);
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        resetAtMs,
        retryAfterSeconds,
      };
    }

    active.push(now);
    this.hits.set(key, active);

    const resetAtMs = active[0] + this.windowMs;
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - active.length),
      resetAtMs,
      retryAfterSeconds: 0,
    };
  }
}

export function applyRateLimitHeaders(res: Response, result: RateLimitResult): void {
  res.setHeader('RateLimit-Limit', String(result.limit));
  res.setHeader('RateLimit-Remaining', String(result.remaining));
  res.setHeader('RateLimit-Reset', String(Math.ceil(result.resetAtMs / 1000)));
  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfterSeconds));
  }
}

export function getClientIpKey(req: Request): string {
  const remote = req.ip || req.socket?.remoteAddress || 'unknown';
  return remote.replace(/^::ffff:/, '');
}

/**
 * Express middleware enforcing IP-based API rate limiting (skips /api/health).
 */
export function createIpRateLimitMiddleware(limiter: SlidingWindowRateLimiter) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.path === '/health' || req.path === '/api/health') {
      next();
      return;
    }

    const result = limiter.consume(`ip:${getClientIpKey(req)}`);
    applyRateLimitHeaders(res, result);

    if (!result.allowed) {
      res.status(429).json({
        error: 'Too many requests from this network address. Please wait a moment and try again.',
        code: 'RATE_LIMIT_EXCEEDED',
      });
      return;
    }

    next();
  };
}
