import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import {
  createSymptomSchema,
  ID_MAX_LENGTH,
  ID_PATTERN,
  patientIdSchema,
} from '../../src/shared/validation';
import type { ApiErrorResponse, ApiSuccessResponse, SymptomLog } from '../../src/shared/types';
import { AuthVerificationError, extractBearerToken, type AuthVerifier } from '../auth';
import { RepositoryError, type SymptomRepository } from '../firestoreRepository';
import { buildSubmissionFingerprint, IdempotencyStore } from '../idempotency';
import { applyRateLimitHeaders, SlidingWindowRateLimiter } from '../rateLimit';

export interface SymptomsRouterDeps {
  authVerifier: AuthVerifier;
  repository: SymptomRepository;
  idempotencyStore?: IdempotencyStore;
  uidReadLimiter?: SlidingWindowRateLimiter;
  uidWriteLimiter?: SlidingWindowRateLimiter;
  now?: () => number;
}

function createUniqueUtcIsoGenerator(nowFn: () => number): () => string {
  let lastGeneratedEpochMs = 0;
  return () => {
    const current = nowFn();
    const next = current <= lastGeneratedEpochMs ? lastGeneratedEpochMs + 1 : current;
    lastGeneratedEpochMs = next;
    return new Date(next).toISOString();
  };
}

function sendError(
  res: Response,
  status: number,
  error: string,
  code: string,
  details?: ApiErrorResponse['details'],
): void {
  const payload: ApiErrorResponse = details ? { error, code, details } : { error, code };
  res.status(status).json(payload);
}

async function authenticateAndAuthorize(
  req: Request,
  res: Response,
  authVerifier: AuthVerifier,
): Promise<{ patientId: string; idToken: string } | null> {
  const rawPatientId = req.params.patientId;
  const parsedPatientId = patientIdSchema.safeParse(rawPatientId);
  if (!parsedPatientId.success) {
    sendError(
      res,
      400,
      'Invalid patient identifier format.',
      'INVALID_PATIENT_ID',
      parsedPatientId.error.issues.map((i) => ({ field: 'patientId', message: i.message })),
    );
    return null;
  }

  const token = extractBearerToken(req.header('authorization'));
  if (!token) {
    sendError(
      res,
      401,
      'Authentication required. Provide a valid Firebase Bearer token.',
      'AUTH_MISSING',
    );
    return null;
  }

  try {
    const identity = await authVerifier.verifyIdToken(token);
    if (!identity.emailVerified) {
      sendError(
        res,
        403,
        'A verified account email is required to access patient symptom records.',
        'EMAIL_UNVERIFIED',
      );
      return null;
    }

    if (identity.uid !== parsedPatientId.data) {
      sendError(
        res,
        403,
        'Forbidden: authenticated patient identity does not match the requested patient ID.',
        'PATIENT_ISOLATION_VIOLATION',
      );
      return null;
    }

    return { patientId: parsedPatientId.data, idToken: token };
  } catch (err) {
    if (err instanceof AuthVerificationError) {
      sendError(res, err.statusCode, err.message, err.code);
      return null;
    }
    sendError(res, 401, 'Authentication verification failed.', 'AUTH_INVALID');
    return null;
  }
}

export function createSymptomsRouter(deps: SymptomsRouterDeps): Router {
  const router = Router();
  const nowFn = deps.now ?? (() => Date.now());
  const generateUniqueUtcIso = createUniqueUtcIsoGenerator(nowFn);
  const idempotencyStore = deps.idempotencyStore ?? new IdempotencyStore({ now: nowFn });
  const uidReadLimiter =
    deps.uidReadLimiter ?? new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 60, now: nowFn });
  const uidWriteLimiter =
    deps.uidWriteLimiter ?? new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 30, now: nowFn });

  // GET /api/patients/:patientId/symptoms
  router.get('/patients/:patientId/symptoms', async (req: Request, res: Response) => {
    const authContext = await authenticateAndAuthorize(req, res, deps.authVerifier);
    if (!authContext) return;

    const rateResult = uidReadLimiter.consume(`uid:read:${authContext.patientId}`);
    applyRateLimitHeaders(res, rateResult);
    if (!rateResult.allowed) {
      sendError(
        res,
        429,
        'Too many symptom history requests for this account. Please retry shortly.',
        'RATE_LIMIT_EXCEEDED',
      );
      return;
    }

    try {
      const logs = await deps.repository.listSymptomLogsByPatient(
        authContext.patientId,
        authContext.idToken,
      );
      const body: ApiSuccessResponse<SymptomLog[]> = {
        data: logs,
        meta: {
          count: logs.length,
          patientId: authContext.patientId,
          sort: 'timestamp_asc',
        },
      };
      res.status(200).json(body);
    } catch (err) {
      if (err instanceof RepositoryError) {
        sendError(res, err.statusCode, err.message, err.code);
        return;
      }
      sendError(res, 500, 'An unexpected error occurred while retrieving symptom logs.', 'INTERNAL_ERROR');
    }
  });

  // POST /api/patients/:patientId/symptoms
  router.post('/patients/:patientId/symptoms', async (req: Request, res: Response) => {
    const authContext = await authenticateAndAuthorize(req, res, deps.authVerifier);
    if (!authContext) return;

    const rateResult = uidWriteLimiter.consume(`uid:write:${authContext.patientId}`);
    applyRateLimitHeaders(res, rateResult);
    if (!rateResult.allowed) {
      sendError(
        res,
        429,
        'Too many symptom submissions for this account. Please wait a moment before submitting again.',
        'RATE_LIMIT_EXCEEDED',
      );
      return;
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      sendError(res, 400, 'Request body must be a JSON object.', 'INVALID_PAYLOAD');
      return;
    }

    const parsed = createSymptomSchema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        field: issue.path.length > 0 ? issue.path.join('.') : 'body',
        message: issue.message,
      }));
      sendError(
        res,
        400,
        details[0]?.message || 'Invalid symptom entry payload.',
        'VALIDATION_ERROR',
        details,
      );
      return;
    }

    const rawIdempotencyKey = req.header('x-idempotency-key')?.trim();
    let lockKey: string;
    let lockMode: 'key' | 'fingerprint';

    if (rawIdempotencyKey) {
      if (rawIdempotencyKey.length > ID_MAX_LENGTH || !ID_PATTERN.test(rawIdempotencyKey)) {
        sendError(res, 400, 'Invalid X-Idempotency-Key header format.', 'INVALID_IDEMPOTENCY_KEY');
        return;
      }
      lockMode = 'key';
      lockKey = `key:${authContext.patientId}:${rawIdempotencyKey}`;

      const existingRecord = idempotencyStore.getCompleted(lockKey);
      if (existingRecord) {
        res.status(200).json({
          data: existingRecord,
          meta: { duplicate: true },
        } satisfies ApiSuccessResponse<SymptomLog>);
        return;
      }
    } else {
      // Server-side burst duplicate guard when client omits X-Idempotency-Key
      lockMode = 'fingerprint';
      lockKey = buildSubmissionFingerprint({
        patientId: authContext.patientId,
        description: parsed.data.description,
        severity: parsed.data.severity,
        explicitTimestamp: parsed.data.timestamp,
      });

      const recentDuplicate = idempotencyStore.getRecentFingerprint(lockKey);
      if (recentDuplicate) {
        sendError(
          res,
          409,
          'An identical symptom entry was just recorded. Wait a few seconds or supply a unique X-Idempotency-Key if this is a separate event.',
          'DUPLICATE_SUBMISSION',
        );
        return;
      }
    }

    if (!idempotencyStore.beginInFlight(lockKey)) {
      sendError(
        res,
        409,
        'A duplicate symptom submission is already being processed.',
        'DUPLICATE_IN_FLIGHT',
      );
      return;
    }

    try {
      const recordId = crypto.randomUUID();
      const timestampIso = parsed.data.timestamp ?? generateUniqueUtcIso();

      const created = await deps.repository.createSymptomLog(
        {
          id: recordId,
          patientId: authContext.patientId,
          description: parsed.data.description,
          severity: parsed.data.severity,
          timestamp: timestampIso,
        },
        authContext.idToken,
      );

      idempotencyStore.finishInFlight(lockKey, created, lockMode);

      const body: ApiSuccessResponse<SymptomLog> = {
        data: created,
      };
      res.status(201).json(body);
    } catch (err) {
      idempotencyStore.finishInFlight(lockKey);
      if (err instanceof RepositoryError) {
        sendError(res, err.statusCode, err.message, err.code);
        return;
      }
      sendError(res, 500, 'An unexpected error occurred while saving the symptom log.', 'INTERNAL_ERROR');
    }
  });

  return router;
}
