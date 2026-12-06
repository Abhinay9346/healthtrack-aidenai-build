import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { firebaseAuthVerifier, type AuthVerifier } from './auth';
import { FirestoreRestRepository, type SymptomRepository } from './firestoreRepository';
import { IdempotencyStore } from './idempotency';
import { createIpRateLimitMiddleware, SlidingWindowRateLimiter } from './rateLimit';
import { createSymptomsRouter } from './routes/symptoms';

export interface AppDependencies {
  authVerifier?: AuthVerifier;
  repository?: SymptomRepository;
  idempotencyStore?: IdempotencyStore;
  ipRateLimiter?: SlidingWindowRateLimiter;
  uidReadLimiter?: SlidingWindowRateLimiter;
  uidWriteLimiter?: SlidingWindowRateLimiter;
  now?: () => number;
}

export function createApiApp(deps: AppDependencies = {}): Express {
  const app = express();
  app.disable('x-powered-by');

  // Security headers compatible with iframe preview
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Strict JSON body limit to defend against oversized payloads
  app.use(express.json({ limit: '16kb' }));

  // Handle malformed JSON (400) and oversized request bodies (413) cleanly
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    const httpErr = err as { status?: number; type?: string };
    if (httpErr?.type === 'entity.too.large' || httpErr?.status === 413) {
      res.status(413).json({
        error: 'Request body exceeds the 16KB maximum size limit.',
        code: 'PAYLOAD_TOO_LARGE',
      });
      return;
    }
    if (err instanceof SyntaxError && httpErr?.status === 400) {
      res.status(400).json({
        error: 'Malformed JSON request body.',
        code: 'INVALID_JSON',
      });
      return;
    }
    next(err);
  });

  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', service: 'healthtrack-api', timestamp: new Date().toISOString() });
  });

  const ipRateLimiter =
    deps.ipRateLimiter ??
    new SlidingWindowRateLimiter({
      windowMs: 60_000,
      maxRequests: 120,
      now: deps.now,
    });

  const authVerifier = deps.authVerifier ?? firebaseAuthVerifier;
  const repository = deps.repository ?? new FirestoreRestRepository();

  app.use(
    '/api',
    createIpRateLimitMiddleware(ipRateLimiter),
    createSymptomsRouter({
      authVerifier,
      repository,
      idempotencyStore: deps.idempotencyStore,
      uidReadLimiter: deps.uidReadLimiter,
      uidWriteLimiter: deps.uidWriteLimiter,
      now: deps.now,
    }),
  );

  // JSON 404 for unknown API paths
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      error: 'API endpoint not found.',
      code: 'NOT_FOUND',
    });
  });

  // Final API error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const safeMessage = err instanceof Error ? err.message : 'Unexpected server error';
    console.error('Unhandled API error:', safeMessage);
    res.status(500).json({
      error: 'Internal server error.',
      code: 'INTERNAL_ERROR',
    });
  });

  return app;
}
