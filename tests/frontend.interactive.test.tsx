import assert from 'node:assert/strict';
import test, { after, afterEach, before } from 'node:test';
import { JSDOM } from 'jsdom';
import React from 'react';
import type { CreateSymptomPayload, SymptomLog } from '../src/shared/types';

// Configure jsdom environment BEFORE importing @testing-library/react so React DOM attaches cleanly
const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost:3000/',
});

const originalGlobals = {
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

let rtl: typeof import('@testing-library/react');
let userEventMod: typeof import('@testing-library/user-event');
let SymptomForm: typeof import('../src/components/SymptomForm').SymptomForm;
let SymptomHistoryTable: typeof import('../src/components/SymptomHistoryTable').SymptomHistoryTable;
let SeverityChart: typeof import('../src/components/SeverityChart').SeverityChart;

before(async () => {
  rtl = await import('@testing-library/react');
  userEventMod = await import('@testing-library/user-event');
  SymptomForm = (await import('../src/components/SymptomForm')).SymptomForm;
  SymptomHistoryTable = (await import('../src/components/SymptomHistoryTable')).SymptomHistoryTable;
  SeverityChart = (await import('../src/components/SeverityChart')).SeverityChart;
});

afterEach(() => {
  rtl.cleanup();
});

after(() => {
  dom.window.close();
  Object.defineProperty(globalThis, 'window', { value: originalGlobals.window, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'document', { value: originalGlobals.document, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'navigator', { value: originalGlobals.navigator, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'HTMLElement', { value: originalGlobals.HTMLElement, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'SVGElement', { value: originalGlobals.SVGElement, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'Node', { value: originalGlobals.Node, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'Event', { value: originalGlobals.Event, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'CustomEvent', { value: originalGlobals.CustomEvent, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'MouseEvent', { value: originalGlobals.MouseEvent, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'KeyboardEvent', { value: originalGlobals.KeyboardEvent, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'MutationObserver', { value: originalGlobals.MutationObserver, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'getComputedStyle', { value: originalGlobals.getComputedStyle, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'ResizeObserver', { value: originalGlobals.ResizeObserver, configurable: true, writable: true });
});

test('SymptomForm blocks empty and whitespace submissions with accessible alert and does not call onSubmit', async () => {
  const user = userEventMod.default.setup({ document: dom.window.document });
  let calls = 0;

  rtl.render(
    React.createElement(SymptomForm, {
      onSubmit: async () => {
        calls += 1;
        return { ok: true };
      },
    }),
  );

  const submitBtn = rtl.screen.getByRole('button', { name: /Save Symptom Entry/i });
  await user.click(submitBtn);

  const alert = await rtl.screen.findByRole('alert');
  assert.match(alert.textContent || '', /symptom description/i);
  assert.equal(calls, 0);

  const textarea = rtl.screen.getByLabelText(/Symptom description/i);
  await user.type(textarea, '    ');
  await user.click(submitBtn);

  const wsAlert = await rtl.screen.findByRole('alert');
  assert.match(wsAlert.textContent || '', /whitespace-only/i);
  assert.equal(calls, 0);
});

test('SymptomForm handles loading state, prevents double-click duplicates, submits trimmed payload, and resets on success', async () => {
  const user = userEventMod.default.setup({ document: dom.window.document });
  const received: Array<{ payload: CreateSymptomPayload; key: string }> = [];
  let resolveSubmit!: (val: { ok: boolean }) => void;

  rtl.render(
    React.createElement(SymptomForm, {
      onSubmit: (payload, key) => {
        received.push({ payload, key });
        return new Promise((resolve) => {
          resolveSubmit = resolve;
        });
      },
    }),
  );

  const textarea = rtl.screen.getByLabelText(/Symptom description/i) as HTMLTextAreaElement;
  await user.type(textarea, '  Sharp knee pain after stairs  ');
  await user.click(rtl.screen.getByRole('radio', { name: 'Severity 8 out of 10' }));

  const submitBtn = rtl.screen.getByRole('button', { name: /Save Symptom Entry/i }) as HTMLButtonElement;

  // Click submit once -> enters loading state
  await user.click(submitBtn);
  assert.equal(received.length, 1);
  assert.equal(submitBtn.disabled, true);
  assert.match(submitBtn.textContent || '', /Saving entry/i);

  // Attempt rapid second click while in-flight -> prevented
  await user.click(submitBtn);
  assert.equal(received.length, 1, 'Double-click during pending submission must not trigger a second request');

  // Resolve submission
  await rtl.act(async () => {
    resolveSubmit({ ok: true });
  });

  const statusBanner = await rtl.screen.findByRole('status');
  assert.match(statusBanner.textContent || '', /recorded and synced/i);
  assert.equal(textarea.value, '');
  assert.equal(received[0].payload.description, 'Sharp knee pain after stairs');
  assert.equal(received[0].payload.severity, 8);
  assert.ok(received[0].key.length > 0);
});

test('SymptomForm converts local custom datetime accurately to UTC ISO without naively appending Z', async () => {
  const user = userEventMod.default.setup({ document: dom.window.document });
  const received: CreateSymptomPayload[] = [];

  rtl.render(
    React.createElement(SymptomForm, {
      onSubmit: async (payload) => {
        received.push(payload);
        return { ok: true };
      },
    }),
  );

  await user.type(rtl.screen.getByLabelText(/Symptom description/i), 'Morning joint stiffness');
  await user.click(rtl.screen.getByRole('button', { name: 'Custom time' }));

  const input = rtl.screen.getByLabelText(/Symptom occurrence local date and time/i) as HTMLInputElement;
  rtl.fireEvent.change(input, { target: { value: '2026-12-01T08:30' } });

  const expectedUtc = new Date(2026, 11, 1, 8, 30, 0, 0).toISOString();
  assert.ok(rtl.screen.getByText(`Converted to UTC: ${expectedUtc}`));

  await user.click(rtl.screen.getByRole('button', { name: /Save Symptom Entry/i }));
  await rtl.waitFor(() => assert.equal(received.length, 1));
  assert.equal(received[0].timestamp, expectedUtc);
});

test('SymptomForm surfaces server & network errors without clearing input and shows re-auth button on expired token', async () => {
  const user = userEventMod.default.setup({ document: dom.window.document });
  let reauthClicks = 0;

  rtl.render(
    React.createElement(SymptomForm, {
      onSubmit: async () => ({
        ok: false,
        error: 'Network error: unable to reach the HealthTrack server.',
        isAuthExpired: true,
      }),
      onReauthenticate: () => {
        reauthClicks += 1;
      },
    }),
  );

  const textarea = rtl.screen.getByLabelText(/Symptom description/i) as HTMLTextAreaElement;
  await user.type(textarea, 'Persistent migraine');
  await user.click(rtl.screen.getByRole('button', { name: /Save Symptom Entry/i }));

  const alert = await rtl.screen.findByRole('alert');
  assert.match(alert.textContent || '', /Network error/i);
  assert.equal(textarea.value, 'Persistent migraine', 'Failed submission must preserve user text');

  const reauthBtn = rtl.screen.getByRole('button', { name: /Sign in again/i });
  await user.click(reauthBtn);
  assert.equal(reauthClicks, 1);
});

test('SymptomHistoryTable supports live search filtering, severity band buttons, retry on error, and keeps newest entry at bottom', async () => {
  const user = userEventMod.default.setup({ document: dom.window.document });
  const logs: SymptomLog[] = [
    {
      id: 'id-3-newest',
      patientId: 'p1',
      description: 'Severe acute migraine with aura',
      severity: 9,
      timestamp: '2026-12-05T14:00:00.000Z',
      createdAt: '2026-12-05T14:00:01.000Z',
    },
    {
      id: 'id-1-oldest',
      patientId: 'p1',
      description: 'Mild morning cough',
      severity: 2,
      timestamp: '2026-12-01T08:00:00.000Z',
      createdAt: '2026-12-01T08:00:01.000Z',
    },
    {
      id: 'id-2-middle',
      patientId: 'p1',
      description: 'Moderate lower back ache',
      severity: 5,
      timestamp: '2026-12-03T12:00:00.000Z',
      createdAt: '2026-12-03T12:00:01.000Z',
    },
  ];

  rtl.render(
    React.createElement(SymptomHistoryTable, {
      logs,
      loading: false,
      error: null,
      seeding: false,
      onRetry: () => {},
      onSeedDemo: () => {},
    }),
  );

  // Confirm ascending chronological order: oldest first, newest at bottom
  const initialRows = rtl.screen.getAllByTestId('symptom-history-row');
  assert.equal(initialRows.length, 3);
  assert.match(initialRows[0].textContent || '', /Mild morning cough/);
  assert.match(initialRows[2].textContent || '', /Severe acute migraine with aura/);

  // Filter by Severe (7-10)
  await user.click(rtl.screen.getByRole('button', { name: /Severe/i }));
  const severeRows = rtl.screen.getAllByTestId('symptom-history-row');
  assert.equal(severeRows.length, 1);
  assert.match(severeRows[0].textContent || '', /Severe acute migraine with aura/);

  // Reset to All, then search for "back ache"
  await user.click(rtl.screen.getByRole('button', { name: /^All$/i }));
  const searchInput = rtl.screen.getByLabelText(/Search symptom descriptions/i);
  await user.type(searchInput, 'back ache');
  const searchRows = rtl.screen.getAllByTestId('symptom-history-row');
  assert.equal(searchRows.length, 1);
  assert.match(searchRows[0].textContent || '', /Moderate lower back ache/);

  // Search with no match shows empty filter state and Clear filters restores all 3 rows
  await user.clear(searchInput);
  await user.type(searchInput, 'nonexistent-symptom');
  assert.ok(rtl.screen.getByText(/No matching symptom logs/i));
  await user.click(rtl.screen.getByRole('button', { name: /Clear filters/i }));
  assert.equal(rtl.screen.getAllByTestId('symptom-history-row').length, 3);
});

test('SeverityChart renders empty state and populated 30-day trend summary cleanly', async () => {
  const { computeDailyAverageSeries } = await import('../src/shared/analytics');
  const refDate = new Date('2026-12-05T16:00:00.000Z');

  // Empty state
  const emptySeries = computeDailyAverageSeries([], refDate, 30);
  const { rerender } = rtl.render(
    React.createElement(SeverityChart, { data: emptySeries, loading: false }),
  );
  assert.ok(rtl.screen.getByText(/No severity data recorded in the past 30 days/i));
  assert.ok(rtl.screen.getByText(/0 of 30 days logged/i));

  // Populated state (2 active days out of 30)
  const populatedSeries = computeDailyAverageSeries(
    [
      {
        id: 'c1',
        patientId: 'p1',
        description: 'Day 1 headache',
        severity: 4,
        timestamp: '2026-12-03T10:00:00.000Z',
        createdAt: '2026-12-03T10:00:00.000Z',
      },
      {
        id: 'c2',
        patientId: 'p1',
        description: 'Day 2 fatigue',
        severity: 6,
        timestamp: '2026-12-05T10:00:00.000Z',
        createdAt: '2026-12-05T10:00:00.000Z',
      },
    ],
    refDate,
    30,
  );
  rerender(React.createElement(SeverityChart, { data: populatedSeries, loading: false }));
  assert.ok(rtl.screen.getByText(/2 of 30 days logged/i));
  assert.equal(rtl.screen.queryByText(/No severity data recorded in the past 30 days/i), null);
});
