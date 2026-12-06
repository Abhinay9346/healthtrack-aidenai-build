import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test, { after, afterEach, before } from 'node:test';
import { JSDOM } from 'jsdom';
import React from 'react';
import { createApiApp } from '../server/app';
import { AuthVerificationError, type AuthVerifier, type VerifiedIdentity } from '../server/auth';
import {
  type CreateSymptomRecordInput,
  type SymptomRepository,
} from '../server/firestoreRepository';
import { IdempotencyStore } from '../server/idempotency';
import {
  computeDailyAverageSeries,
  sortSymptomsAscending,
} from '../src/shared/analytics';
import { parseUtcTimestamp } from '../src/shared/validation';
import type { ApiErrorResponse, ApiSuccessResponse, SymptomLog } from '../src/shared/types';

/**
 * Independent AidenAI AI/ML Intern Build Round Acceptance Test Suite
 *
 * Uses synthetic patient records only (zero real PHI).
 * Covers Requirements 1 (Data Model & Persistence Across Restart),
 * 2 (POST API Positive & Negative), 3 (GET API Ordering, Isolation, Pagination, Tie-breaking),
 * 4 (Frontend Interactive Workspace Flow), 5 (Frontend Error Handling 400/401/403/500/503/Network/Double-Click),
 * and 6 (30-Day Severity Trend Analytics & Timezone Boundaries).
 */

class FileBackedSymptomRepository implements SymptomRepository {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify([]), 'utf-8');
    }
  }

  private readAll(): SymptomLog[] {
    const raw = fs.readFileSync(this.filePath, 'utf-8');
    return JSON.parse(raw) as SymptomLog[];
  }

  private writeAll(records: SymptomLog[]): void {
    fs.writeFileSync(this.filePath, JSON.stringify(records, null, 2), 'utf-8');
  }

  async createSymptomLog(record: CreateSymptomRecordInput): Promise<SymptomLog> {
    const records = this.readAll();
    const created: SymptomLog = {
      ...record,
      createdAt: new Date().toISOString(),
    };
    records.push(created);
    this.writeAll(records);
    return created;
  }

  async listSymptomLogsByPatient(patientId: string): Promise<SymptomLog[]> {
    const records = this.readAll().filter((r) => r.patientId === patientId);
    return sortSymptomsAscending(records);
  }
}

const TOKENS: Record<string, VerifiedIdentity> = {
  'tok-patient-1': { uid: 'synth_patient_01', email: 'synth01@demo.invalid', emailVerified: true },
  'tok-patient-2': { uid: 'synth_patient_02', email: 'synth02@demo.invalid', emailVerified: true },
};

const testAuthVerifier: AuthVerifier = {
  async verifyIdToken(token: string): Promise<VerifiedIdentity> {
    if (token === 'tok-expired') {
      throw new AuthVerificationError('Firebase token expired.', 401, 'AUTH_EXPIRED');
    }
    const id = TOKENS[token];
    if (!id) {
      throw new AuthVerificationError('Invalid Firebase token.', 401, 'AUTH_INVALID');
    }
    return id;
  },
};

async function startServer(repo: SymptomRepository): Promise<{ server: http.Server; baseUrl: string }> {
  const app = createApiApp({
    authVerifier: testAuthVerifier,
    repository: repo,
    idempotencyStore: new IdempotencyStore(),
  });
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function stopServer(server: http.Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

// Configure jsdom for Requirements 4 & 5 React Testing Library tests
const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost:3000/',
});

const savedGlobals = {
  window: globalThis.window,
  document: globalThis.document,
  navigator: globalThis.navigator,
  HTMLElement: globalThis.HTMLElement,
  SVGElement: globalThis.SVGElement,
  Node: globalThis.Node,
  Event: globalThis.Event,
  CustomEvent: globalThis.CustomEvent,
  MouseEvent: globalThis.MouseEvent,
  KeyboardEvent: globalThis.KeyboardEvent,
  MutationObserver: globalThis.MutationObserver,
  getComputedStyle: globalThis.getComputedStyle,
  ResizeObserver: globalThis.ResizeObserver,
  fetch: globalThis.fetch,
};

Object.defineProperty(globalThis, 'window', { value: dom.window, configurable: true, writable: true });
Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true, writable: true });
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true, writable: true });
Object.defineProperty(globalThis, 'HTMLElement', { value: dom.window.HTMLElement, configurable: true, writable: true });
Object.defineProperty(globalThis, 'SVGElement', { value: dom.window.SVGElement, configurable: true, writable: true });
Object.defineProperty(globalThis, 'Node', { value: dom.window.Node, configurable: true, writable: true });
Object.defineProperty(globalThis, 'Event', { value: dom.window.Event, configurable: true, writable: true });
Object.defineProperty(globalThis, 'CustomEvent', { value: dom.window.CustomEvent, configurable: true, writable: true });
Object.defineProperty(globalThis, 'MouseEvent', { value: dom.window.MouseEvent, configurable: true, writable: true });
Object.defineProperty(globalThis, 'KeyboardEvent', { value: dom.window.KeyboardEvent, configurable: true, writable: true });
Object.defineProperty(globalThis, 'MutationObserver', { value: dom.window.MutationObserver, configurable: true, writable: true });
Object.defineProperty(globalThis, 'getComputedStyle', { value: dom.window.getComputedStyle, configurable: true, writable: true });
Object.defineProperty(globalThis, 'ResizeObserver', {
  value: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
  configurable: true,
  writable: true,
});

// Stub scrollTo on jsdom window
dom.window.scrollTo = (() => {}) as typeof window.scrollTo;

let rtl: typeof import('@testing-library/react');
let userEventMod: typeof import('@testing-library/user-event');
let HealthTrackWorkspace: typeof import('../src/components/HealthTrackWorkspace').HealthTrackWorkspace;
let SymptomForm: typeof import('../src/components/SymptomForm').SymptomForm;
let tmpDir: string;

before(async () => {
  rtl = await import('@testing-library/react');
  userEventMod = await import('@testing-library/user-event');
  HealthTrackWorkspace = (await import('../src/components/HealthTrackWorkspace')).HealthTrackWorkspace;
  SymptomForm = (await import('../src/components/SymptomForm')).SymptomForm;
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'healthtrack-aidenai-'));
});

afterEach(() => {
  rtl.cleanup();
  globalThis.fetch = savedGlobals.fetch;
});

after(() => {
  dom.window.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  for (const [key, val] of Object.entries(savedGlobals)) {
    Object.defineProperty(globalThis, key, { value: val, configurable: true, writable: true });
  }
});

// ============================================================================
// REQUIREMENT 1: DATA MODEL (MUST) — 5+ logs, unique timestamps, restart persistence
// ============================================================================
test('REQ-1: Stores 5+ synthetic symptom logs with unique timestamps and persists across server restart', async () => {
  const storeFile = path.join(tmpDir, 'req1-persistence.json');
  const repo1 = new FileBackedSymptomRepository(storeFile);
  const { server: server1, baseUrl: url1 } = await startServer(repo1);

  const syntheticInputs = [
    { description: 'Synthetic mild morning headache', severity: 1, timestamp: '2026-11-26T08:00:00.000Z' },
    { description: 'Synthetic afternoon fatigue', severity: 4, timestamp: '2026-11-28T14:30:00.000Z' },
    { description: 'Synthetic moderate knee stiffness', severity: 5, timestamp: '2026-11-30T19:15:00.000Z' },
    { description: 'Synthetic sharp migraine episode', severity: 8, timestamp: '2026-12-02T11:45:00.000Z' },
    { description: 'Synthetic severe acute chest tightness', severity: 10, timestamp: '2026-12-04T22:10:00.000Z' },
  ];

  const createdIds: string[] = [];
  try {
    for (const input of syntheticInputs) {
      const res = await savedGlobals.fetch(`${url1}/api/patients/synth_patient_01/symptoms`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-patient-1',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(input),
      });
      assert.equal(res.status, 201);
      const body = (await res.json()) as ApiSuccessResponse<SymptomLog>;
      assert.equal(body.data.patientId, 'synth_patient_01');
      assert.equal(body.data.description, input.description);
      assert.equal(body.data.severity, input.severity);
      assert.equal(body.data.timestamp, input.timestamp);
      createdIds.push(body.data.id);
    }
  } finally {
    // Fully shut down Express Server Instance #1 (simulating application restart)
    await stopServer(server1);
  }

  // Start fresh Express Server Instance #2 pointing at persisted storage
  const repo2 = new FileBackedSymptomRepository(storeFile);
  const { server: server2, baseUrl: url2 } = await startServer(repo2);
  try {
    const getRes = await savedGlobals.fetch(`${url2}/api/patients/synth_patient_01/symptoms`, {
      headers: { Authorization: 'Bearer tok-patient-1' },
    });
    assert.equal(getRes.status, 200);
    const body = (await getRes.json()) as ApiSuccessResponse<SymptomLog[]>;
    assert.equal(body.data.length, 5);

    const uniqueTimestamps = new Set(body.data.map((r) => r.timestamp));
    assert.equal(uniqueTimestamps.size, 5, 'All 5 persisted logs must have unique timestamps');
    assert.deepEqual(
      body.data.map((r) => r.id),
      createdIds,
      'Exact IDs must survive full server restart',
    );
    assert.deepEqual(
      body.data.map((r) => r.severity),
      [1, 4, 5, 8, 10],
    );
  } finally {
    await stopServer(server2);
  }
});

// ============================================================================
// REQUIREMENT 2: POST API (MUST) — Full positive & negative boundary matrix
// ============================================================================
test('REQ-2: POST API accepts boundary severities (1, 5, 10) and rejects every invalid payload without persisting', async () => {
  const storeFile = path.join(tmpDir, 'req2-post.json');
  const repo = new FileBackedSymptomRepository(storeFile);
  const { server, baseUrl } = await startServer(repo);
  const endpoint = `${baseUrl}/api/patients/synth_patient_01/symptoms`;

  try {
    // 1. Negative cases BEFORE any valid write — database must remain 0 records throughout
    const negativeJsonPayloads: Array<{ label: string; body: unknown; expectedStatus: number }> = [
      { label: 'empty description', body: { description: '', severity: 5 }, expectedStatus: 400 },
      { label: 'whitespace-only description', body: { description: '   \t\n ', severity: 5 }, expectedStatus: 400 },
      { label: 'missing description', body: { severity: 5 }, expectedStatus: 400 },
      { label: 'missing severity', body: { description: 'Headache' }, expectedStatus: 400 },
      { label: 'severity 0', body: { description: 'Headache', severity: 0 }, expectedStatus: 400 },
      { label: 'severity 11', body: { description: 'Headache', severity: 11 }, expectedStatus: 400 },
      { label: 'negative severity', body: { description: 'Headache', severity: -2 }, expectedStatus: 400 },
      { label: 'decimal severity', body: { description: 'Headache', severity: 5.5 }, expectedStatus: 400 },
      { label: 'string severity', body: { description: 'Headache', severity: '5' }, expectedStatus: 400 },
      { label: 'array body', body: ['Headache', 5], expectedStatus: 400 },
      { label: 'null body', body: null, expectedStatus: 400 },
      { label: 'string primitive body', body: 'Headache', expectedStatus: 400 },
    ];

    for (const tc of negativeJsonPayloads) {
      const res = await savedGlobals.fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-patient-1',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(tc.body),
      });
      assert.equal(res.status, tc.expectedStatus, `Failed negative case: ${tc.label}`);
      const errBody = (await res.json()) as ApiErrorResponse;
      assert.ok(errBody.error && errBody.code, `Expected meaningful error for ${tc.label}`);
    }

    // Malformed raw JSON syntax -> 400
    const badJsonRes = await savedGlobals.fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-patient-1',
        'Content-Type': 'application/json',
      },
      body: '{"description": "broken json',
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonBody = (await badJsonRes.json()) as ApiErrorResponse;
    assert.equal(badJsonBody.code, 'INVALID_JSON');

    // Oversized JSON (> 16kb) -> 413 PAYLOAD_TOO_LARGE
    const hugeRes = await savedGlobals.fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-patient-1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ description: 'a'.repeat(20_000), severity: 5 }),
    });
    assert.equal(hugeRes.status, 413, 'Oversized request body must return HTTP 413, not 500');
    const hugeBody = (await hugeRes.json()) as ApiErrorResponse;
    assert.equal(hugeBody.code, 'PAYLOAD_TOO_LARGE');

    // Unauthorized request (no token) -> 401
    const unauthRes = await savedGlobals.fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: 'Valid text', severity: 5 }),
    });
    assert.equal(unauthRes.status, 401);

    // Confirm ZERO invalid records were persisted
    const emptyCheck = await savedGlobals.fetch(endpoint, {
      headers: { Authorization: 'Bearer tok-patient-1' },
    });
    const emptyBody = (await emptyCheck.json()) as ApiSuccessResponse<SymptomLog[]>;
    assert.equal(emptyBody.data.length, 0, 'Invalid POST payloads must never persist any record');

    // 2. Positive boundary severities: 1, 5, 10
    for (const severity of [1, 5, 10]) {
      const res = await savedGlobals.fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-patient-1',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          description: `Synthetic positive test severity ${severity}`,
          severity,
        }),
      });
      assert.equal(res.status, 201, `Expected HTTP 201 for valid severity ${severity}`);
    }

    const persistedRes = await savedGlobals.fetch(endpoint, {
      headers: { Authorization: 'Bearer tok-patient-1' },
    });
    const persistedBody = (await persistedRes.json()) as ApiSuccessResponse<SymptomLog[]>;
    assert.equal(persistedBody.data.length, 3);
    assert.deepEqual(
      persistedBody.data.map((r) => r.severity),
      [1, 5, 10],
    );
  } finally {
    await stopServer(server);
  }
});

// ============================================================================
// REQUIREMENT 3: GET API (MUST) — Empty, Ascending, Isolation, Identical Timestamps
// ============================================================================
test('REQ-3: GET API returns empty array for new patient, enforces isolation, and deterministically orders identical timestamps', async () => {
  const storeFile = path.join(tmpDir, 'req3-get.json');
  const repo = new FileBackedSymptomRepository(storeFile);
  const { server, baseUrl } = await startServer(repo);

  try {
    // Empty history -> 200 with []
    const emptyRes = await savedGlobals.fetch(`${baseUrl}/api/patients/synth_patient_01/symptoms`, {
      headers: { Authorization: 'Bearer tok-patient-1' },
    });
    assert.equal(emptyRes.status, 200);
    const emptyBody = (await emptyRes.json()) as ApiSuccessResponse<SymptomLog[]>;
    assert.deepEqual(emptyBody.data, []);
    assert.equal(emptyBody.meta?.count, 0);

    // Patient 2 writes a private record
    await savedGlobals.fetch(`${baseUrl}/api/patients/synth_patient_02/symptoms`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-patient-2', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: 'Patient 2 confidential symptom',
        severity: 7,
        timestamp: '2026-12-04T12:00:00.000Z',
      }),
    });

    // Patient 1 writes 3 distinct entries with the EXACT SAME timestamp
    const sharedTs = '2026-12-04T12:00:00.000Z';
    const sameTsPayloads = [
      { description: 'Same-timestamp entry Alpha', severity: 3, timestamp: sharedTs },
      { description: 'Same-timestamp entry Beta', severity: 6, timestamp: sharedTs },
      { description: 'Same-timestamp entry Gamma', severity: 9, timestamp: sharedTs },
    ];
    for (const payload of sameTsPayloads) {
      const res = await savedGlobals.fetch(`${baseUrl}/api/patients/synth_patient_01/symptoms`, {
        method: 'POST',
        headers: { Authorization: 'Bearer tok-patient-1', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 201);
    }

    // Retrieve Patient 1 records twice and confirm deterministic identical order + zero Patient 2 leakage
    const get1 = (await (
      await savedGlobals.fetch(`${baseUrl}/api/patients/synth_patient_01/symptoms`, {
        headers: { Authorization: 'Bearer tok-patient-1' },
      })
    ).json()) as ApiSuccessResponse<SymptomLog[]>;
    const get2 = (await (
      await savedGlobals.fetch(`${baseUrl}/api/patients/synth_patient_01/symptoms`, {
        headers: { Authorization: 'Bearer tok-patient-1' },
      })
    ).json()) as ApiSuccessResponse<SymptomLog[]>;

    assert.equal(get1.data.length, 3);
    assert.ok(get1.data.every((r) => r.patientId === 'synth_patient_01'));
    assert.deepEqual(
      get1.data.map((r) => r.id),
      get2.data.map((r) => r.id),
      'Repeated GET requests with identical timestamps must return deterministic ordering',
    );
  } finally {
    await stopServer(server);
  }
});

// ============================================================================
// REQUIREMENT 4: FRONTEND INTERACTIVE FULL WORKSPACE FLOW (SHOULD)
// ============================================================================
test('REQ-4: Full HealthTrackWorkspace renders empty state, submits entries with loading state, appends newest at bottom, and updates chart count', async () => {
  const storeFile = path.join(tmpDir, 'req4-workspace.json');
  const repo = new FileBackedSymptomRepository(storeFile);
  const { server, baseUrl } = await startServer(repo);
  const user = userEventMod.default.setup({ document: dom.window.document });

  let holdPostResolve: (() => void) | null = null;
  let postDelayArmed = true;

  // Proxy relative /api/* fetches from React workspace directly to the real local Express server
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = String(input);
    const targetUrl = rawUrl.startsWith('/') ? `${baseUrl}${rawUrl}` : rawUrl;
    if (init?.method === 'POST' && postDelayArmed) {
      postDelayArmed = false;
      await new Promise<void>((resolve) => {
        holdPostResolve = resolve;
      });
    }
    return savedGlobals.fetch(targetUrl, init);
  }) as typeof fetch;

  try {
    rtl.render(
      React.createElement(HealthTrackWorkspace, {
        user: {
          uid: 'synth_patient_01',
          displayName: 'Synthetic Demo Patient',
          email: 'synth01@demo.invalid',
          photoURL: null,
          emailVerified: true,
        },
        getIdToken: async () => 'tok-patient-1',
        onSignOut: async () => {},
        onReauthenticate: async () => {},
      }),
    );

    // 1. Empty state renders cleanly after initial GET []
    await rtl.screen.findByText(/No symptom records yet/i);
    assert.ok(rtl.screen.getByText(/0 of 30 days logged/i));

    // 2. Symptom form is visible; fill description & select severity 3
    const textarea = rtl.screen.getByLabelText(/Symptom description/i);
    await user.type(textarea, 'First synthetic mild dizziness');
    await user.click(rtl.screen.getByRole('radio', { name: 'Severity 3 out of 10' }));

    const submitBtn = rtl.screen.getByRole('button', { name: /Save Symptom Entry/i }) as HTMLButtonElement;
    await user.click(submitBtn);

    // 3. Loading state visible while POST is in flight
    await rtl.waitFor(() => {
      assert.equal(submitBtn.disabled, true);
      assert.match(submitBtn.textContent || '', /Saving entry/i);
    });

    // Release delayed POST
    await rtl.act(async () => {
      holdPostResolve?.();
    });

    // 4. Success feedback displayed & record appears in history table
    await rtl.screen.findByText(/Symptom entry recorded and synced/i);
    await rtl.waitFor(() => {
      const rows = rtl.screen.getAllByTestId('symptom-history-row');
      assert.equal(rows.length, 1);
      assert.match(rows[0].textContent || '', /First synthetic mild dizziness/);
    });

    // 5. Submit a second, newer record (severity 8) and verify newest appears at bottom
    await user.type(textarea, 'Second newer acute migraine');
    await user.click(rtl.screen.getByRole('radio', { name: 'Severity 8 out of 10' }));
    await user.click(rtl.screen.getByRole('button', { name: /Save Symptom Entry/i }));

    await rtl.waitFor(() => {
      const rows = rtl.screen.getAllByTestId('symptom-history-row');
      assert.equal(rows.length, 2);
      assert.match(rows[0].textContent || '', /First synthetic mild dizziness/);
      assert.match(rows[1].textContent || '', /Second newer acute migraine/);
    });

    // 6. 30-day chart summary reflects persisted data (1 active UTC day logged)
    assert.ok(rtl.screen.getByText(/1 of 30 days logged/i));
  } finally {
    await stopServer(server);
  }
});

// ============================================================================
// REQUIREMENT 5: FRONTEND ERROR HANDLING (SHOULD) — 400, 401, 403, 500, 503, Network, Sync Double-Submit
// ============================================================================
test('REQ-5: Frontend gracefully handles HTTP 400, 401, 403, 500, 503, network failure, and synchronous rapid double-submit', async () => {
  const user = userEventMod.default.setup({ document: dom.window.document });

  const errorScenarios: Array<{
    name: string;
    handler: () => Promise<Response>;
    expectedPattern: RegExp;
    expectReauth?: boolean;
  }> = [
    {
      name: 'HTTP 400 validation error',
      handler: async () =>
        new Response(JSON.stringify({ error: 'Severity must be between 1 and 10.', code: 'VALIDATION_ERROR' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }),
      expectedPattern: /Severity must be between 1 and 10/i,
    },
    {
      name: 'HTTP 401 unauthorized / expired token',
      handler: async () =>
        new Response(JSON.stringify({ error: 'Token expired. Please sign in again.', code: 'AUTH_EXPIRED' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      expectedPattern: /Token expired/i,
      expectReauth: true,
    },
    {
      name: 'HTTP 403 forbidden isolation error',
      handler: async () =>
        new Response(JSON.stringify({ error: 'Access denied for this patient ID.', code: 'PATIENT_ISOLATION_VIOLATION' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }),
      expectedPattern: /Access denied/i,
    },
    {
      name: 'HTTP 500 internal server error',
      handler: async () =>
        new Response(JSON.stringify({ error: 'Internal database write failure.', code: 'DATABASE_ERROR' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }),
      expectedPattern: /Internal database write failure/i,
    },
    {
      name: 'HTTP 503 server unavailable',
      handler: async () =>
        new Response(JSON.stringify({ error: 'Cloud Firestore is temporarily unreachable.', code: 'DATABASE_UNREACHABLE' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
      expectedPattern: /temporarily unreachable/i,
    },
    {
      name: 'Network failure (TypeError)',
      handler: async () => {
        throw new TypeError('Failed to fetch');
      },
      expectedPattern: /Network error: unable to reach/i,
    },
  ];

  for (const scenario of errorScenarios) {
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (!init?.method || init.method === 'GET') {
        return new Response(JSON.stringify({ data: [], meta: { count: 0 } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return scenario.handler();
    }) as typeof fetch;

    const { unmount } = rtl.render(
      React.createElement(HealthTrackWorkspace, {
        user: {
          uid: 'synth_patient_01',
          displayName: 'Synthetic Demo',
          email: 'synth01@demo.invalid',
          photoURL: null,
          emailVerified: true,
        },
        getIdToken: async () => 'tok-patient-1',
        onSignOut: async () => {},
        onReauthenticate: async () => {},
      }),
    );

    await rtl.screen.findByText(/No symptom records yet/i);
    const textarea = rtl.screen.getByLabelText(/Symptom description/i) as HTMLTextAreaElement;
    await user.type(textarea, `Trigger ${scenario.name}`);
    const submitBtn = rtl.screen.getByRole('button', { name: /Save Symptom Entry/i }) as HTMLButtonElement;
    await user.click(submitBtn);

    const alerts = await rtl.screen.findAllByRole('alert');
    const combinedText = alerts.map((a) => a.textContent || '').join(' ');
    assert.match(combinedText, scenario.expectedPattern, `Missing feedback for ${scenario.name}`);

    // Loading state MUST terminate and user's typed text MUST be preserved
    assert.equal(submitBtn.disabled, false, `Loading state stuck after ${scenario.name}`);
    assert.equal(textarea.value, `Trigger ${scenario.name}`, `Input lost after ${scenario.name}`);

    if (scenario.expectReauth) {
      assert.ok(rtl.screen.getByRole('button', { name: /Sign in again/i }));
    }

    unmount();
  }

  // Test synchronous rapid double-submit within same event tick (before React state commits)
  let submitCalls = 0;
  let releaseSubmit!: (v: { ok: boolean }) => void;

  rtl.render(
    React.createElement(SymptomForm, {
      onSubmit: () => {
        submitCalls += 1;
        return new Promise<{ ok: boolean }>((resolve) => {
          releaseSubmit = resolve;
        });
      },
    }),
  );

  const textarea = rtl.screen.getByLabelText(/Symptom description/i);
  rtl.fireEvent.change(textarea, { target: { value: 'Synchronous double click check' } });
  const form = textarea.closest('form')!;

  // Fire two submit events back-to-back synchronously before React re-renders
  rtl.fireEvent.submit(form);
  rtl.fireEvent.submit(form);
  assert.equal(submitCalls, 1, 'Synchronous double-submit must be blocked by ref guard');

  await rtl.act(async () => {
    releaseSubmit({ ok: true });
  });
});

// ============================================================================
// REQUIREMENT 6: 30-DAY SEVERITY TREND CHART ANALYTICS & TIMEZONE BOUNDARIES (COULD)
// ============================================================================
test('REQ-6: 30-day chart analytics calculates daily averages, excludes >30-day records, handles empty state, and respects UTC timezone boundaries', () => {
  const refDate = new Date('2026-12-05T18:00:00.000Z');

  // 1. Empty dataset -> 30 points, all null
  const emptySeries = computeDailyAverageSeries([], refDate, 30);
  assert.equal(emptySeries.length, 30);
  assert.ok(emptySeries.every((pt) => pt.averageSeverity === null && pt.entryCount === 0));

  // 2. Timezone offset normalization & exact UTC day boundary test
  //    2026-12-04T23:30:00-05:00 == 2026-12-05T04:30:00.000Z (MUST bucket into UTC 2026-12-05)
  //    2026-12-05T00:15:00+02:00 == 2026-12-04T22:15:00.000Z (MUST bucket into UTC 2026-12-04)
  const tzEastToNextUtcDay = parseUtcTimestamp('2026-12-04T23:30:00-05:00');
  const tzWestToPrevUtcDay = parseUtcTimestamp('2026-12-05T00:15:00+02:00');
  assert.equal(tzEastToNextUtcDay.ok, true);
  assert.equal(tzWestToPrevUtcDay.ok, true);
  if (!tzEastToNextUtcDay.ok || !tzWestToPrevUtcDay.ok) return;

  assert.equal(tzEastToNextUtcDay.iso, '2026-12-05T04:30:00.000Z');
  assert.equal(tzWestToPrevUtcDay.iso, '2026-12-04T22:15:00.000Z');

  const logs: SymptomLog[] = [
    // Multiple symptoms on UTC 2026-12-05: severities 2, 5, 8 -> avg = 5.00
    {
      id: 'tz-1',
      patientId: 'p1',
      description: 'Late EST evening -> UTC next day',
      severity: 2,
      timestamp: tzEastToNextUtcDay.iso,
      createdAt: tzEastToNextUtcDay.iso,
    },
    {
      id: 'day-5-b',
      patientId: 'p1',
      description: 'Midday UTC symptom',
      severity: 5,
      timestamp: '2026-12-05T12:00:00.000Z',
      createdAt: '2026-12-05T12:00:00.000Z',
    },
    {
      id: 'day-5-c',
      patientId: 'p1',
      description: 'Evening UTC symptom',
      severity: 8,
      timestamp: '2026-12-05T17:59:59.000Z',
      createdAt: '2026-12-05T17:59:59.000Z',
    },
    // Multiple symptoms on UTC 2026-12-04: severities 4, 9 -> avg = 6.50
    {
      id: 'tz-2',
      patientId: 'p1',
      description: 'Early +02:00 -> UTC previous day',
      severity: 4,
      timestamp: tzWestToPrevUtcDay.iso,
      createdAt: tzWestToPrevUtcDay.iso,
    },
    {
      id: 'day-4-last-ms',
      patientId: 'p1',
      description: 'Exact UTC midnight boundary (23:59:59.999Z)',
      severity: 9,
      timestamp: '2026-12-04T23:59:59.999Z',
      createdAt: '2026-12-04T23:59:59.999Z',
    },
    // Boundary INCLUDED: exact 29 days prior to 2026-12-05 -> 2026-11-06
    {
      id: 'day-29-included',
      patientId: 'p1',
      description: 'Oldest day inside 30-day inclusive window',
      severity: 1,
      timestamp: '2026-11-06T00:00:00.000Z',
      createdAt: '2026-11-06T00:00:00.000Z',
    },
    // Boundary EXCLUDED: 30 days prior -> 2026-11-05 (outside 30-day window ending 2026-12-05)
    {
      id: 'day-30-excluded',
      patientId: 'p1',
      description: 'Just outside 30-day window',
      severity: 10,
      timestamp: '2026-11-05T23:59:59.999Z',
      createdAt: '2026-11-05T23:59:59.999Z',
    },
  ];

  const series = computeDailyAverageSeries(logs, refDate, 30);
  assert.equal(series.length, 30);
  assert.equal(series[0].dateKey, '2026-11-06');
  assert.equal(series[29].dateKey, '2026-12-05');

  const dec5 = series.find((d) => d.dateKey === '2026-12-05')!;
  assert.equal(dec5.entryCount, 3);
  assert.equal(dec5.averageSeverity, 5);
  assert.equal(dec5.minSeverity, 2);
  assert.equal(dec5.maxSeverity, 8);

  const dec4 = series.find((d) => d.dateKey === '2026-12-04')!;
  assert.equal(dec4.entryCount, 2);
  assert.equal(dec4.averageSeverity, 6.5);
  assert.equal(dec4.minSeverity, 4);
  assert.equal(dec4.maxSeverity, 9);

  const nov6 = series.find((d) => d.dateKey === '2026-11-06')!;
  assert.equal(nov6.entryCount, 1);
  assert.equal(nov6.averageSeverity, 1);

  // 2026-11-05 MUST be excluded -> total counted across 30 days = 6 (not 7)
  const totalCounted = series.reduce((sum, pt) => sum + pt.entryCount, 0);
  assert.equal(totalCounted, 6);
});
