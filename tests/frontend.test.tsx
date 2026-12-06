import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { validateSymptomFormInput } from '../src/shared/validation';
import { ApiClientError, createPatientSymptom, fetchPatientSymptoms } from '../src/lib/api';
import { SymptomForm } from '../src/components/SymptomForm';
import { SymptomHistoryTable } from '../src/components/SymptomHistoryTable';
import { SummaryCards } from '../src/components/SummaryCards';
import { computeSummaryMetrics } from '../src/shared/analytics';
import type { SymptomLog } from '../src/shared/types';

test('Frontend form validation rejects empty, whitespace, decimal, and out-of-range inputs', () => {
  const emptyDesc = validateSymptomFormInput({ description: '', severity: 5 });
  assert.equal(emptyDesc.valid, false);
  assert.ok(emptyDesc.errors.description);

  const wsDesc = validateSymptomFormInput({ description: '   \n\t  ', severity: 5 });
  assert.equal(wsDesc.valid, false);
  assert.ok(wsDesc.errors.description);

  const lowSev = validateSymptomFormInput({ description: 'Mild cough', severity: 0 });
  assert.equal(lowSev.valid, false);
  assert.ok(lowSev.errors.severity);

  const highSev = validateSymptomFormInput({ description: 'Severe migraine', severity: 11 });
  assert.equal(highSev.valid, false);
  assert.ok(highSev.errors.severity);

  const decimalSev = validateSymptomFormInput({ description: 'Fatigue', severity: 4.5 });
  assert.equal(decimalSev.valid, false);
  assert.ok(decimalSev.errors.severity);

  const valid = validateSymptomFormInput({
    description: '  Intermittent wrist soreness  ',
    severity: 3,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.data?.description, 'Intermittent wrist soreness');
  assert.equal(valid.data?.severity, 3);
});

test('localDateTimeInputToUtcIso accurately converts local datetime-local values to UTC ISO 8601', async () => {
  const { formatLocalDateTimeInput, localDateTimeInputToUtcIso } = await import(
    '../src/shared/validation'
  );

  const localSample = new Date(2026, 11, 1, 9, 45, 0, 0);
  const formatted = formatLocalDateTimeInput(localSample);
  assert.equal(formatted, '2026-12-01T09:45');

  const converted = localDateTimeInputToUtcIso(formatted);
  assert.equal(converted.ok, true);
  if (converted.ok) {
    assert.equal(converted.iso, localSample.toISOString());
  }

  const invalid = localDateTimeInputToUtcIso('2026-02-30T10:00');
  assert.equal(invalid.ok, false);
});

test('API client sends Bearer token & idempotency key on valid submission and surfaces API failures', async () => {
  const originalFetch = globalThis.fetch;

  try {
    // 1. Successful creation
    let capturedHeaders: Record<string, string> = {};
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedHeaders = (init?.headers as Record<string, string>) || {};
      return new Response(
        JSON.stringify({
          data: {
            id: 'log-123',
            patientId: 'uid_patient_1',
            description: 'Dull tension headache',
            severity: 4,
            timestamp: '2026-12-05T12:00:00.000Z',
            createdAt: '2026-12-05T12:00:01.000Z',
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const result = await createPatientSymptom(
      'uid_patient_1',
      { description: 'Dull tension headache', severity: 4 },
      async () => 'mock-firebase-jwt',
      'idem-client-01',
    );
    assert.equal(result.record.id, 'log-123');
    assert.equal(capturedHeaders.Authorization, 'Bearer mock-firebase-jwt');
    assert.equal(capturedHeaders['X-Idempotency-Key'], 'idem-client-01');

    // 2. API 500 failure feedback
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ error: 'Firestore temporarily unavailable.', code: 'DATABASE_ERROR' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;

    await assert.rejects(
      () =>
        createPatientSymptom(
          'uid_patient_1',
          { description: 'Nausea', severity: 6 },
          async () => 'mock-firebase-jwt',
        ),
      (err: unknown) => {
        assert.ok(err instanceof ApiClientError);
        assert.equal(err.status, 500);
        assert.equal(err.code, 'DATABASE_ERROR');
        assert.match(err.message, /Firestore temporarily unavailable/i);
        return true;
      },
    );

    // 3. Expired session 401 triggers refresh retry then flags isAuthExpired
    let tokenCalls = 0;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ error: 'Token expired.', code: 'AUTH_EXPIRED' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;

    await assert.rejects(
      () =>
        fetchPatientSymptoms('uid_patient_1', async () => {
          tokenCalls += 1;
          return `token-${tokenCalls}`;
        }),
      (err: unknown) => {
        assert.ok(err instanceof ApiClientError);
        assert.equal(err.status, 401);
        assert.equal(err.isAuthExpired, true);
        return true;
      },
    );
    assert.equal(tokenCalls, 2);

    // 4. Network failure feedback
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await assert.rejects(
      () => fetchPatientSymptoms('uid_patient_1', async () => 'mock-jwt'),
      (err: unknown) => {
        assert.ok(err instanceof ApiClientError);
        assert.equal(err.isNetworkError, true);
        assert.match(err.message, /Network error/i);
        return true;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('SymptomForm renders accessible description input and 1-10 severity selector buttons', () => {
  const html = renderToStaticMarkup(
    React.createElement(SymptomForm, {
      onSubmit: async () => ({ ok: true }),
    }),
  );

  assert.match(html, /Record Symptom Entry/);
  assert.match(html, /role="radiogroup"/);
  for (let i = 1; i <= 10; i++) {
    assert.match(html, new RegExp(`aria-label="Severity ${i} out of 10"`));
  }
  assert.match(html, /Save Symptom Entry/);
});

test('SymptomHistoryTable renders newest entries at the bottom and displays error/empty states cleanly', () => {
  const logs: SymptomLog[] = [
    {
      id: 'entry-newer',
      patientId: 'p1',
      description: 'Newest acute migraine symptom',
      severity: 8,
      timestamp: '2026-12-05T10:00:00.000Z',
      createdAt: '2026-12-05T10:00:01.000Z',
    },
    {
      id: 'entry-older',
      patientId: 'p1',
      description: 'Oldest mild morning cough',
      severity: 2,
      timestamp: '2026-12-01T08:00:00.000Z',
      createdAt: '2026-12-01T08:00:01.000Z',
    },
  ];

  const html = renderToStaticMarkup(
    React.createElement(SymptomHistoryTable, {
      logs,
      loading: false,
      error: null,
      seeding: false,
      onRetry: () => {},
      onSeedDemo: () => {},
    }),
  );

  const olderIdx = html.indexOf('Oldest mild morning cough');
  const newerIdx = html.indexOf('Newest acute migraine symptom');
  assert.ok(olderIdx > -1 && newerIdx > -1);
  assert.ok(olderIdx < newerIdx, 'Older entry must appear before newer entry so newest is at bottom');

  // Verify error state renders actionable feedback
  const errHtml = renderToStaticMarkup(
    React.createElement(SymptomHistoryTable, {
      logs: [],
      loading: false,
      error: 'Database connection lost',
      seeding: false,
      onRetry: () => {},
      onSeedDemo: () => {},
    }),
  );
  assert.match(errHtml, /Unable to load symptom history/);
  assert.match(errHtml, /Database connection lost/);
  assert.match(errHtml, /Retry loading/);

  // Verify summary cards render computed metrics
  const metrics = computeSummaryMetrics(logs, new Date('2026-12-05T16:00:00.000Z'));
  const summaryHtml = renderToStaticMarkup(
    React.createElement(SummaryCards, { metrics, loading: false }),
  );
  assert.match(summaryHtml, /5\.0/);
  assert.match(summaryHtml, /Newest acute migraine symptom/);
});
