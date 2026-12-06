import assert from 'node:assert/strict';
import http from 'node:http';
import test, { after, before, beforeEach } from 'node:test';
import { createApiApp } from '../server/app';
import { AuthVerificationError, type AuthVerifier, type VerifiedIdentity } from '../server/auth';
import {
  RepositoryError,
  type CreateSymptomRecordInput,
  type SymptomRepository,
} from '../server/firestoreRepository';
import { IdempotencyStore } from '../server/idempotency';
import { sortSymptomsAscending } from '../src/shared/analytics';
import type { ApiErrorResponse, ApiSuccessResponse, SymptomLog } from '../src/shared/types';

class InMemorySymptomRepository implements SymptomRepository {
  public records: SymptomLog[] = [];
  public failNextWith: RepositoryError | null = null;

  async createSymptomLog(record: CreateSymptomRecordInput): Promise<SymptomLog> {
    if (this.failNextWith) {
      const err = this.failNextWith;
      this.failNextWith = null;
      throw err;
    }
    const created: SymptomLog = {
      ...record,
      createdAt: new Date().toISOString(),
    };
    this.records.push(created);
    return created;
  }

  async listSymptomLogsByPatient(patientId: string): Promise<SymptomLog[]> {
    if (this.failNextWith) {
      const err = this.failNextWith;
      this.failNextWith = null;
      throw err;
    }
    return sortSymptomsAscending(this.records.filter((r) => r.patientId === patientId));
  }
}

const TOKENS: Record<string, VerifiedIdentity> = {
  'token-patient-a': { uid: 'patient_alpha_01', email: 'alpha@demo.invalid', emailVerified: true },
  'token-patient-b': { uid: 'patient_beta_02', email: 'beta@demo.invalid', emailVerified: true },
  'token-unverified': { uid: 'patient_unverified', email: 'unverified@demo.invalid', emailVerified: false },
};

const mockAuthVerifier: AuthVerifier = {
  async verifyIdToken(token: string): Promise<VerifiedIdentity> {
    if (token === 'token-expired') {
      throw new AuthVerificationError('Token expired.', 401, 'AUTH_EXPIRED');
    }
    const identity = TOKENS[token];
    if (!identity) {
      throw new AuthVerificationError('Invalid token.', 401, 'AUTH_INVALID');
    }
    return identity;
  },
};

let server: http.Server;
let baseUrl = '';
let repo: InMemorySymptomRepository;

before(async () => {
  repo = new InMemorySymptomRepository();
  const app = createApiApp({
    authVerifier: mockAuthVerifier,
    repository: repo,
    idempotencyStore: new IdempotencyStore(),
  });

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

beforeEach(() => {
  repo.records = [];
  repo.failNextWith = null;
});

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    idempotencyKey?: string;
  } = {},
): Promise<{ status: number; json: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.idempotencyKey) {
    headers['X-Idempotency-Key'] = options.idempotencyKey;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const json = (await res.json()) as T;
  return { status: res.status, json };
}

test('POST creates valid symptom entry and returns HTTP 201 with trimmed description & UTC timestamps', async () => {
  const { status, json } = await apiRequest<ApiSuccessResponse<SymptomLog>>(
    '/api/patients/patient_alpha_01/symptoms',
    {
      method: 'POST',
      token: 'token-patient-a',
      body: {
        description: '  Mild morning headache behind right eye  ',
        severity: 4,
      },
    },
  );

  assert.equal(status, 201);
  assert.equal(json.data.patientId, 'patient_alpha_01');
  assert.equal(json.data.description, 'Mild morning headache behind right eye');
  assert.equal(json.data.severity, 4);
  assert.ok(json.data.id.length > 0);
  assert.ok(json.data.timestamp.endsWith('Z'));
  assert.ok(json.data.createdAt.endsWith('Z'));
});

test('POST rejects empty and whitespace-only descriptions with HTTP 400', async () => {
  for (const invalidDesc of ['', '   ', '\n\t  ']) {
    const { status, json } = await apiRequest<ApiErrorResponse>(
      '/api/patients/patient_alpha_01/symptoms',
      {
        method: 'POST',
        token: 'token-patient-a',
        body: { description: invalidDesc, severity: 5 },
      },
    );
    assert.equal(status, 400);
    assert.equal(json.code, 'VALIDATION_ERROR');
  }
});

test('POST rejects invalid severity values (0, 11, negative, decimal, non-number) with HTTP 400', async () => {
  const invalidSeverities: unknown[] = [0, -3, 11, 5.5, 1.01, '5', null];
  for (const sev of invalidSeverities) {
    const { status, json } = await apiRequest<ApiErrorResponse>(
      '/api/patients/patient_alpha_01/symptoms',
      {
        method: 'POST',
        token: 'token-patient-a',
        body: { description: 'Fatigue after noon', severity: sev },
      },
    );
    assert.equal(status, 400, `Expected HTTP 400 for severity ${String(sev)}`);
    assert.equal(json.code, 'VALIDATION_ERROR');
  }
});

test('POST rejects invalid timestamps and unknown shadow fields with HTTP 400', async () => {
  const badDate = await apiRequest<ApiErrorResponse>(
    '/api/patients/patient_alpha_01/symptoms',
    {
      method: 'POST',
      token: 'token-patient-a',
      body: {
        description: 'Back pain',
        severity: 6,
        timestamp: '2026-02-30T10:00:00.000Z',
      },
    },
  );
  assert.equal(badDate.status, 400);

  const shadowField = await apiRequest<ApiErrorResponse>(
    '/api/patients/patient_alpha_01/symptoms',
    {
      method: 'POST',
      token: 'token-patient-a',
      body: {
        description: 'Back pain',
        severity: 6,
        isAdmin: true,
      },
    },
  );
  assert.equal(shadowField.status, 400);
});

test('Multiple rapid POST submissions produce unique IDs and unique UTC timestamps', async () => {
  const created: SymptomLog[] = [];
  for (let i = 0; i < 5; i++) {
    const res = await apiRequest<ApiSuccessResponse<SymptomLog>>(
      '/api/patients/patient_alpha_01/symptoms',
      {
        method: 'POST',
        token: 'token-patient-a',
        body: { description: `Synthetic symptom #${i + 1}`, severity: (i % 10) + 1 },
      },
    );
    assert.equal(res.status, 201);
    created.push(res.json.data);
  }

  const uniqueIds = new Set(created.map((r) => r.id));
  const uniqueTimestamps = new Set(created.map((r) => r.timestamp));
  assert.equal(uniqueIds.size, 5);
  assert.equal(uniqueTimestamps.size, 5);
});

test('GET returns patient symptom logs sorted ascending by UTC timestamp (newest last)', async () => {
  const timestamps = [
    '2026-11-28T15:00:00.000Z',
    '2026-11-20T08:00:00.000Z',
    '2026-12-01T21:30:00.000Z',
    '2026-11-25T12:15:00.000Z',
  ];

  for (let i = 0; i < timestamps.length; i++) {
    const res = await apiRequest<ApiSuccessResponse<SymptomLog>>(
      '/api/patients/patient_alpha_01/symptoms',
      {
        method: 'POST',
        token: 'token-patient-a',
        body: {
          description: `Entry ${i + 1}`,
          severity: i + 2,
          timestamp: timestamps[i],
        },
      },
    );
    assert.equal(res.status, 201);
  }

  const getRes = await apiRequest<ApiSuccessResponse<SymptomLog[]>>(
    '/api/patients/patient_alpha_01/symptoms',
    { token: 'token-patient-a' },
  );

  assert.equal(getRes.status, 200);
  assert.equal(getRes.json.data.length, 4);
  assert.deepEqual(
    getRes.json.data.map((r) => r.timestamp),
    [
      '2026-11-20T08:00:00.000Z',
      '2026-11-25T12:15:00.000Z',
      '2026-11-28T15:00:00.000Z',
      '2026-12-01T21:30:00.000Z',
    ],
  );
  // Newest entry is at the bottom (last index)
  assert.equal(getRes.json.data[getRes.json.data.length - 1].description, 'Entry 3');
});

test('Enforces authentication (401) and strict patient isolation (403)', async () => {
  // 1. Missing token -> 401
  const noAuth = await apiRequest<ApiErrorResponse>('/api/patients/patient_alpha_01/symptoms');
  assert.equal(noAuth.status, 401);
  assert.equal(noAuth.json.code, 'AUTH_MISSING');

  // 2. Expired token -> 401
  const expiredAuth = await apiRequest<ApiErrorResponse>(
    '/api/patients/patient_alpha_01/symptoms',
    { token: 'token-expired' },
  );
  assert.equal(expiredAuth.status, 401);
  assert.equal(expiredAuth.json.code, 'AUTH_EXPIRED');

  // 3. Unverified email -> 403
  const unverified = await apiRequest<ApiErrorResponse>(
    '/api/patients/patient_unverified/symptoms',
    { token: 'token-unverified' },
  );
  assert.equal(unverified.status, 403);
  assert.equal(unverified.json.code, 'EMAIL_UNVERIFIED');

  // 4. Patient A creates a log
  await apiRequest('/api/patients/patient_alpha_01/symptoms', {
    method: 'POST',
    token: 'token-patient-a',
    body: { description: 'Patient A private symptom', severity: 7 },
  });

  // 5. Patient B attempts to READ Patient A's logs -> 403
  const crossRead = await apiRequest<ApiErrorResponse>(
    '/api/patients/patient_alpha_01/symptoms',
    { token: 'token-patient-b' },
  );
  assert.equal(crossRead.status, 403);
  assert.equal(crossRead.json.code, 'PATIENT_ISOLATION_VIOLATION');

  // 6. Patient B attempts to CREATE inside Patient A's path -> 403
  const crossWrite = await apiRequest<ApiErrorResponse>(
    '/api/patients/patient_alpha_01/symptoms',
    {
      method: 'POST',
      token: 'token-patient-b',
      body: { description: 'Spoofed entry', severity: 3 },
    },
  );
  assert.equal(crossWrite.status, 403);
  assert.equal(crossWrite.json.code, 'PATIENT_ISOLATION_VIOLATION');

  // 7. Patient B's own list is completely empty (isolated from Patient A)
  const patientBList = await apiRequest<ApiSuccessResponse<SymptomLog[]>>(
    '/api/patients/patient_beta_02/symptoms',
    { token: 'token-patient-b' },
  );
  assert.equal(patientBList.status, 200);
  assert.equal(patientBList.json.data.length, 0);
});

test('Prevents duplicate records when the same X-Idempotency-Key is retried', async () => {
  const first = await apiRequest<ApiSuccessResponse<SymptomLog>>(
    '/api/patients/patient_alpha_01/symptoms',
    {
      method: 'POST',
      token: 'token-patient-a',
      idempotencyKey: 'idem-test-001',
      body: { description: 'Nausea after dinner', severity: 6 },
    },
  );
  assert.equal(first.status, 201);

  const retry = await apiRequest<ApiSuccessResponse<SymptomLog>>(
    '/api/patients/patient_alpha_01/symptoms',
    {
      method: 'POST',
      token: 'token-patient-a',
      idempotencyKey: 'idem-test-001',
      body: { description: 'Nausea after dinner', severity: 6 },
    },
  );
  assert.equal(retry.status, 200);
  assert.equal(retry.json.data.id, first.json.data.id);
  assert.equal(retry.json.meta?.duplicate, true);
  assert.equal(repo.records.length, 1);
});

test('Surfaces HTTP 500 when database persistence fails', async () => {
  repo.failNextWith = new RepositoryError('Simulated Firestore failure', 500, 'DATABASE_ERROR');

  const res = await apiRequest<ApiErrorResponse>('/api/patients/patient_alpha_01/symptoms', {
    method: 'POST',
    token: 'token-patient-a',
    body: { description: 'Joint stiffness', severity: 4 },
  });

  assert.equal(res.status, 500);
  assert.equal(res.json.code, 'DATABASE_ERROR');
});

test('Prevents accidental rapid duplicate POST submissions even when X-Idempotency-Key is omitted', async () => {
  let fakeNow = Date.UTC(2026, 11, 5, 12, 0, 0);
  const localRepo = new InMemorySymptomRepository();
  const localApp = createApiApp({
    authVerifier: mockAuthVerifier,
    repository: localRepo,
    idempotencyStore: new IdempotencyStore({ fingerprintTtlMs: 10_000, now: () => fakeNow }),
    now: () => fakeNow,
  });

  const localServer = await new Promise<http.Server>((resolve) => {
    const s = localApp.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = localServer.address();
    const url = `http://127.0.0.1:${(addr as { port: number }).port}/api/patients/patient_alpha_01/symptoms`;

    const postNoKey = (body: unknown) =>
      fetch(url, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-patient-a',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

    // 1. Initial submission succeeds (201)
    const first = await postNoKey({ description: 'Sudden dizziness standing up', severity: 5 });
    assert.equal(first.status, 201);

    // 2. Identical submission 2 seconds later without X-Idempotency-Key is blocked (409)
    fakeNow += 2_000;
    const dup = await postNoKey({ description: '  sudden   dizziness standing up ', severity: 5 });
    assert.equal(dup.status, 409);
    const dupJson = (await dup.json()) as ApiErrorResponse;
    assert.equal(dupJson.code, 'DUPLICATE_SUBMISSION');
    assert.equal(localRepo.records.length, 1);

    // 3. Different symptom immediately after still succeeds (201)
    const distinct = await postNoKey({ description: 'Mild dry cough', severity: 2 });
    assert.equal(distinct.status, 201);
    assert.equal(localRepo.records.length, 2);

    // 4. Same symptom logged legitimately after 10-second burst window expires succeeds (201)
    fakeNow += 11_000;
    const laterLegit = await postNoKey({ description: 'Sudden dizziness standing up', severity: 5 });
    assert.equal(laterLegit.status, 201);
    assert.equal(localRepo.records.length, 3);
  } finally {
    await new Promise<void>((resolve, reject) => localServer.close((e) => (e ? reject(e) : resolve())));
  }
});

test('Enforces IP-based and authenticated UID-based rate limits with HTTP 429 while keeping /api/health exempt', async () => {
  const { SlidingWindowRateLimiter } = await import('../server/rateLimit');
  const localRepo = new InMemorySymptomRepository();
  const localApp = createApiApp({
    authVerifier: mockAuthVerifier,
    repository: localRepo,
    ipRateLimiter: new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 5 }),
    uidReadLimiter: new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 2 }),
  });

  const localServer = await new Promise<http.Server>((resolve) => {
    const s = localApp.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = (localServer.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;

    // Patient A makes 2 GETs -> allowed
    const r1 = await fetch(`${base}/api/patients/patient_alpha_01/symptoms`, {
      headers: { Authorization: 'Bearer token-patient-a' },
    });
    const r2 = await fetch(`${base}/api/patients/patient_alpha_01/symptoms`, {
      headers: { Authorization: 'Bearer token-patient-a' },
    });
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);

    // Patient A 3rd GET -> UID rate limited (429) with Retry-After header
    const r3 = await fetch(`${base}/api/patients/patient_alpha_01/symptoms`, {
      headers: { Authorization: 'Bearer token-patient-a' },
    });
    assert.equal(r3.status, 429);
    assert.ok(Number(r3.headers.get('retry-after')) >= 1);
    const r3Body = (await r3.json()) as ApiErrorResponse;
    assert.equal(r3Body.code, 'RATE_LIMIT_EXCEEDED');

    // Patient B still succeeds (UID bucket is isolated per patient!)
    const r4 = await fetch(`${base}/api/patients/patient_beta_02/symptoms`, {
      headers: { Authorization: 'Bearer token-patient-b' },
    });
    assert.equal(r4.status, 200);

    // 5th total IP request (Patient B 2nd GET) succeeds; 6th triggers IP rate limit (429)
    const r5 = await fetch(`${base}/api/patients/patient_beta_02/symptoms`, {
      headers: { Authorization: 'Bearer token-patient-b' },
    });
    assert.equal(r5.status, 200);

    const r6 = await fetch(`${base}/api/patients/patient_beta_02/symptoms`, {
      headers: { Authorization: 'Bearer token-patient-b' },
    });
    assert.equal(r6.status, 429);

    // /api/health remains exempt from IP rate limiting
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => localServer.close((e) => (e ? reject(e) : resolve())));
  }
});

test('Rejects concurrent duplicate in-flight requests with HTTP 409 DUPLICATE_IN_FLIGHT', async () => {
  let releaseWrite!: () => void;
  const blockingRepo: SymptomRepository = {
    async createSymptomLog(record) {
      await new Promise<void>((resolve) => {
        releaseWrite = resolve;
      });
      return { ...record, createdAt: new Date().toISOString() };
    },
    async listSymptomLogsByPatient() {
      return [];
    },
  };

  const localApp = createApiApp({
    authVerifier: mockAuthVerifier,
    repository: blockingRepo,
    idempotencyStore: new IdempotencyStore(),
  });

  const localServer = await new Promise<http.Server>((resolve) => {
    const s = localApp.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = (localServer.address() as { port: number }).port;
    const url = `http://127.0.0.1:${port}/api/patients/patient_alpha_01/symptoms`;
    const headers = {
      Authorization: 'Bearer token-patient-a',
      'Content-Type': 'application/json',
      'X-Idempotency-Key': 'concurrent-key-01',
    };
    const body = JSON.stringify({ description: 'Concurrent chest ache', severity: 6 });

    const firstPromise = fetch(url, { method: 'POST', headers, body });
    // Wait a tick so first request enters repository.createSymptomLog
    await new Promise((r) => setTimeout(r, 25));

    const secondRes = await fetch(url, { method: 'POST', headers, body });
    assert.equal(secondRes.status, 409);
    const secondJson = (await secondRes.json()) as ApiErrorResponse;
    assert.equal(secondJson.code, 'DUPLICATE_IN_FLIGHT');

    releaseWrite();
    const firstRes = await firstPromise;
    assert.equal(firstRes.status, 201);
  } finally {
    await new Promise<void>((resolve, reject) => localServer.close((e) => (e ? reject(e) : resolve())));
  }
});

test('Rejects oversized descriptions (>1000 chars), future/pre-2000 timestamps, non-JSON content types, and invalid patientId params', async () => {
  const overLen = await apiRequest<ApiErrorResponse>('/api/patients/patient_alpha_01/symptoms', {
    method: 'POST',
    token: 'token-patient-a',
    body: { description: 'x'.repeat(1001), severity: 5 },
  });
  assert.equal(overLen.status, 400);
  assert.equal(overLen.json.code, 'VALIDATION_ERROR');

  const futureTs = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const futureRes = await apiRequest<ApiErrorResponse>('/api/patients/patient_alpha_01/symptoms', {
    method: 'POST',
    token: 'token-patient-a',
    body: { description: 'Future symptom', severity: 3, timestamp: futureTs },
  });
  assert.equal(futureRes.status, 400);
  assert.equal(futureRes.json.code, 'VALIDATION_ERROR');

  const pre2000Res = await apiRequest<ApiErrorResponse>('/api/patients/patient_alpha_01/symptoms', {
    method: 'POST',
    token: 'token-patient-a',
    body: { description: 'Ancient symptom', severity: 3, timestamp: '1999-12-31T23:59:59.000Z' },
  });
  assert.equal(pre2000Res.status, 400);
  assert.equal(pre2000Res.json.code, 'VALIDATION_ERROR');

  const plainTextRes = await fetch(`${baseUrl}/api/patients/patient_alpha_01/symptoms`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer token-patient-a',
      'Content-Type': 'text/plain',
    },
    body: JSON.stringify({ description: 'Headache', severity: 4 }),
  });
  assert.equal(plainTextRes.status, 400);
  const plainJson = (await plainTextRes.json()) as ApiErrorResponse;
  assert.equal(plainJson.code, 'VALIDATION_ERROR');

  const badIdRes = await apiRequest<ApiErrorResponse>('/api/patients/bad$id/symptoms', {
    token: 'token-patient-a',
  });
  assert.equal(badIdRes.status, 400);
  assert.equal(badIdRes.json.code, 'INVALID_PATIENT_ID');
});

test('Monotonic timestamp generator is isolated per router instance when clocks differ', async () => {
  const { createApiApp: makeApp } = await import('../server/app');
  const futureNow = Date.UTC(2026, 11, 6, 12, 0, 0);
  const pastNow = Date.UTC(2026, 11, 1, 8, 0, 0);

  const repoFuture = new InMemorySymptomRepository();
  const appFuture = makeApp({
    authVerifier: mockAuthVerifier,
    repository: repoFuture,
    now: () => futureNow,
  });
  const srvFuture = await new Promise<http.Server>((resolve) => {
    const s = appFuture.listen(0, '127.0.0.1', () => resolve(s));
  });

  const repoPast = new InMemorySymptomRepository();
  const appPast = makeApp({
    authVerifier: mockAuthVerifier,
    repository: repoPast,
    now: () => pastNow,
  });
  const srvPast = await new Promise<http.Server>((resolve) => {
    const s = appPast.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const portFuture = (srvFuture.address() as { port: number }).port;
    const portPast = (srvPast.address() as { port: number }).port;

    const r1 = await fetch(`http://127.0.0.1:${portFuture}/api/patients/patient_alpha_01/symptoms`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-patient-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: 'Future clock log', severity: 3 }),
    });
    assert.equal(r1.status, 201);
    const j1 = (await r1.json()) as ApiSuccessResponse<SymptomLog>;
    assert.equal(j1.data.timestamp, new Date(futureNow).toISOString());

    const r2 = await fetch(`http://127.0.0.1:${portPast}/api/patients/patient_alpha_01/symptoms`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-patient-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: 'Earlier clock log', severity: 4 }),
    });
    assert.equal(r2.status, 201);
    const j2 = (await r2.json()) as ApiSuccessResponse<SymptomLog>;
    assert.equal(j2.data.timestamp, new Date(pastNow).toISOString());
  } finally {
    await Promise.all([
      new Promise<void>((resolve, reject) => srvFuture.close((e) => (e ? reject(e) : resolve()))),
      new Promise<void>((resolve, reject) => srvPast.close((e) => (e ? reject(e) : resolve()))),
    ]);
  }
});
