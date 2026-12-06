import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FirestoreRestRepository,
  mapFirestoreHttpError,
  RepositoryError,
} from '../server/firestoreRepository';
import { computeDailyAverageSeries } from '../src/shared/analytics';

const TEST_CONFIG = {
  projectId: 'demo-healthtrack-proj',
  firestoreDatabaseId: 'ai-studio-test-db',
};

const DOC_ROOT = `projects/${TEST_CONFIG.projectId}/databases/${TEST_CONFIG.firestoreDatabaseId}/documents`;

function makeFirestoreRow(doc: {
  id: string;
  patientId: string;
  description: string;
  severity: number;
  timestamp: string;
  createdAt: string;
}) {
  return {
    document: {
      name: `${DOC_ROOT}/symptomLogs/${doc.id}`,
      fields: {
        id: { stringValue: doc.id },
        patientId: { stringValue: doc.patientId },
        description: { stringValue: doc.description },
        severity: { integerValue: String(doc.severity) },
        timestamp: { timestampValue: doc.timestamp },
        createdAt: { timestampValue: doc.createdAt },
      },
      createTime: doc.createdAt,
      updateTime: doc.createdAt,
    },
  };
}

test('FirestoreRestRepository.createSymptomLog sends exact REST commit payload with REQUEST_TIME transform and Bearer token', async () => {
  let capturedUrl = '';
  let capturedAuth = '';
  let capturedBody: { writes: Array<Record<string, unknown>> } | undefined;

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    const headers = init?.headers as Record<string, string>;
    capturedAuth = headers.Authorization;
    capturedBody = JSON.parse(String(init?.body)) as {
      writes: Array<Record<string, unknown>>;
    };

    return new Response(
      JSON.stringify({
        commitTime: '2026-12-05T18:10:00.250Z',
        writeResults: [{ updateTime: '2026-12-05T18:10:00.250Z' }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  const repo = new FirestoreRestRepository({
    configProvider: () => TEST_CONFIG,
    fetchImpl: mockFetch,
  });

  const saved = await repo.createSymptomLog(
    {
      id: 'log-uuid-001',
      patientId: 'patient_alpha',
      description: 'Mild tension headache after reading',
      severity: 3,
      timestamp: '2026-12-05T18:00:00.000Z',
    },
    'firebase-id-token-xyz',
  );

  assert.equal(capturedUrl, `https://firestore.googleapis.com/v1/${DOC_ROOT}:commit`);
  assert.equal(capturedAuth, 'Bearer firebase-id-token-xyz');
  assert.ok(capturedBody, 'Expected commit request body to be captured');

  const { writes } = capturedBody;
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].currentDocument, { exists: false });
  assert.deepEqual(writes[0].updateTransforms, [
    { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
  ]);

  const updateObj = writes[0].update as {
    name: string;
    fields: Record<string, Record<string, string>>;
  };
  assert.equal(updateObj.name, `${DOC_ROOT}/symptomLogs/log-uuid-001`);
  assert.deepEqual(updateObj.fields, {
    id: { stringValue: 'log-uuid-001' },
    patientId: { stringValue: 'patient_alpha' },
    description: { stringValue: 'Mild tension headache after reading' },
    severity: { integerValue: '3' },
    timestamp: { timestampValue: '2026-12-05T18:00:00.000Z' },
  });

  assert.equal(saved.id, 'log-uuid-001');
  assert.equal(saved.createdAt, '2026-12-05T18:10:00.250Z');
  assert.equal(saved.timestamp, '2026-12-05T18:00:00.000Z');
});

test('FirestoreRestRepository.listSymptomLogsByPatient paginates beyond 500 records without silent truncation and preserves UTC ascending sort', async () => {
  const TOTAL_RECORDS = 650;
  const baseEpoch = Date.UTC(2026, 10, 10, 0, 0, 0);

  // Store docs sorted by document name (__name__ ASC) while intentionally scrambling timestamps
  // so we prove final output is sorted ascending by UTC timestamp across all pages.
  const allRows = Array.from({ length: TOTAL_RECORDS }, (_, idx) => {
    const id = `log_${String(idx + 1).padStart(4, '0')}`;
    const reversedIdx = TOTAL_RECORDS - 1 - idx;
    const ts = new Date(baseEpoch + reversedIdx * 60 * 60 * 1000).toISOString();
    return makeFirestoreRow({
      id,
      patientId: 'patient_high_volume',
      description: `Synthetic entry #${idx + 1}`,
      severity: (idx % 10) + 1,
      timestamp: ts,
      createdAt: ts,
    });
  });

  const queryBodies: Array<Record<string, unknown>> = [];

  const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      structuredQuery: {
        limit: number;
        startAt?: { values: Array<{ referenceValue: string }>; before: boolean };
      };
    };
    queryBodies.push(body.structuredQuery as unknown as Record<string, unknown>);

    let startIndex = 0;
    const cursorRef = body.structuredQuery.startAt?.values?.[0]?.referenceValue;
    if (cursorRef) {
      assert.equal(body.structuredQuery.startAt?.before, false);
      const found = allRows.findIndex((r) => r.document.name === cursorRef);
      startIndex = found >= 0 ? found + 1 : allRows.length;
    }

    const page = allRows.slice(startIndex, startIndex + body.structuredQuery.limit);
    const payload = page.length > 0 ? page : [{ readTime: '2026-12-05T18:00:00.000Z' }];
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const repo = new FirestoreRestRepository({
    configProvider: () => TEST_CONFIG,
    fetchImpl: mockFetch,
    pageSize: 500,
  });

  const results = await repo.listSymptomLogsByPatient('patient_high_volume', 'tok-123');

  assert.equal(queryBodies.length, 2, 'Expected 2 Firestore cursor pages for 650 records');
  assert.equal(results.length, 650, 'All 650 records must be returned with zero truncation');

  // Verify strict ascending UTC timestamp order (log_0650 had earliest timestamp, log_0001 latest)
  assert.equal(results[0].id, 'log_0650');
  assert.equal(results[649].id, 'log_0001');
  for (let i = 1; i < results.length; i++) {
    assert.ok(Date.parse(results[i - 1].timestamp) <= Date.parse(results[i].timestamp));
  }

  // Verify 30-day analytics incorporates the full paginated dataset
  const latestDate = new Date(results[results.length - 1].timestamp);
  const series = computeDailyAverageSeries(results, latestDate, 30);
  const totalCountedIn30Days = series.reduce((sum, pt) => sum + pt.entryCount, 0);
  assert.equal(totalCountedIn30Days, 650);
});

test('FirestoreRestRepository handles exact 500-record page boundary and 1001-record 3-page pagination cleanly', async () => {
  const runForCount = async (count: number, expectedPages: number) => {
    const baseEpoch = Date.UTC(2026, 11, 1, 0, 0, 0);
    const allRows = Array.from({ length: count }, (_, idx) => {
      const id = `rec_${String(idx + 1).padStart(4, '0')}`;
      const ts = new Date(baseEpoch + idx * 1000).toISOString();
      return makeFirestoreRow({
        id,
        patientId: 'patient_boundary',
        description: `Boundary entry ${idx + 1}`,
        severity: 5,
        timestamp: ts,
        createdAt: ts,
      });
    });

    let calls = 0;
    const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      calls += 1;
      const body = JSON.parse(String(init?.body)) as {
        structuredQuery: {
          limit: number;
          startAt?: { values: Array<{ referenceValue: string }> };
        };
      };
      const cursorRef = body.structuredQuery.startAt?.values?.[0]?.referenceValue;
      const startIndex = cursorRef
        ? allRows.findIndex((r) => r.document.name === cursorRef) + 1
        : 0;
      const page = allRows.slice(startIndex, startIndex + body.structuredQuery.limit);
      return new Response(JSON.stringify(page.length ? page : [{ readTime: '2026-12-05T00:00:00Z' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const repo = new FirestoreRestRepository({
      configProvider: () => TEST_CONFIG,
      fetchImpl: mockFetch,
      pageSize: 500,
    });

    const docs = await repo.listSymptomLogsByPatient('patient_boundary', 'tok-b');
    assert.equal(docs.length, count);
    assert.equal(calls, expectedPages);
  };

  // Exact boundary 500 requires 2nd page check (returns empty -> terminates)
  await runForCount(500, 2);
  // 1001 records requires 3 pages (500 + 500 + 1)
  await runForCount(1001, 3);
});

test('FirestoreRestRepository maps Firestore HTTP & network errors cleanly', async () => {
  assert.equal(mapFirestoreHttpError(401, { error: { status: 'UNAUTHENTICATED' } }).code, 'FIRESTORE_UNAUTHENTICATED');
  assert.equal(mapFirestoreHttpError(403, { error: { status: 'PERMISSION_DENIED' } }).code, 'FIRESTORE_PERMISSION_DENIED');
  assert.equal(mapFirestoreHttpError(409, { error: { status: 'ALREADY_EXISTS' } }).code, 'DUPLICATE_RECORD');
  assert.equal(mapFirestoreHttpError(429, { error: { status: 'RESOURCE_EXHAUSTED' } }).code, 'FIRESTORE_QUOTA_EXCEEDED');
  assert.equal(mapFirestoreHttpError(500, { error: { status: 'INTERNAL' } }).code, 'DATABASE_ERROR');

  const offlineRepo = new FirestoreRestRepository({
    configProvider: () => TEST_CONFIG,
    fetchImpl: (async () => {
      throw new TypeError('network down');
    }) as typeof fetch,
  });

  await assert.rejects(
    () => offlineRepo.listSymptomLogsByPatient('patient_a', 'tok'),
    (err: unknown) => err instanceof RepositoryError && err.statusCode === 503 && err.code === 'DATABASE_UNREACHABLE',
  );

  // Also test pagination safety ceiling raises explicit error rather than silently truncating
  const loopingRepo = new FirestoreRestRepository({
    configProvider: () => TEST_CONFIG,
    pageSize: 1,
    maxPages: 2,
    fetchImpl: (async (_u: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body)) as { structuredQuery?: { startAt?: { values?: Array<{ referenceValue: string }> } } };
      const nextId = parsed.structuredQuery?.startAt ? 'doc_2' : 'doc_1';
      return new Response(
        JSON.stringify([
          makeFirestoreRow({
            id: nextId,
            patientId: 'patient_a',
            description: 'Symptom',
            severity: 2,
            timestamp: '2026-12-05T10:00:00.000Z',
            createdAt: '2026-12-05T10:00:00.000Z',
          }),
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch,
  });

  await assert.rejects(
    () => loopingRepo.listSymptomLogsByPatient('patient_a', 'tok'),
    (err: unknown) =>
      err instanceof RepositoryError && err.statusCode === 500 && err.code === 'PAGINATION_LIMIT_EXCEEDED',
  );
});
