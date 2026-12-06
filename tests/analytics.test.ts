import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSyntheticPayloads,
  computeDailyAverageSeries,
  computeSummaryMetrics,
  sortSymptomsAscending,
} from '../src/shared/analytics';
import type { SymptomLog } from '../src/shared/types';

function makeLog(overrides: Partial<SymptomLog> & { id: string; timestamp: string; severity: number }): SymptomLog {
  return {
    patientId: 'patient_demo_01',
    description: 'Synthetic symptom description',
    createdAt: overrides.timestamp,
    ...overrides,
  };
}

test('computeDailyAverageSeries groups entries by UTC day and leaves missing days null without inventing data', () => {
  const refDate = new Date('2026-12-05T16:00:00.000Z');
  const logs: SymptomLog[] = [
    // Two entries on 2026-12-01 -> average (8 + 4) / 2 = 6
    makeLog({ id: '1', timestamp: '2026-12-01T08:00:00.000Z', severity: 8 }),
    makeLog({ id: '2', timestamp: '2026-12-01T20:00:00.000Z', severity: 4 }),
    // One entry on 2026-12-05 -> average 3
    makeLog({ id: '3', timestamp: '2026-12-05T10:00:00.000Z', severity: 3 }),
    // Entry older than 30 days -> excluded from 30-day chart window
    makeLog({ id: 'old', timestamp: '2026-10-01T10:00:00.000Z', severity: 10 }),
  ];

  const series = computeDailyAverageSeries(logs, refDate, 30);
  assert.equal(series.length, 30);
  assert.equal(series[0].dateKey, '2026-11-06');
  assert.equal(series[29].dateKey, '2026-12-05');

  const dec1 = series.find((d) => d.dateKey === '2026-12-01');
  assert.ok(dec1);
  assert.equal(dec1.averageSeverity, 6);
  assert.equal(dec1.entryCount, 2);
  assert.equal(dec1.minSeverity, 4);
  assert.equal(dec1.maxSeverity, 8);

  const dec5 = series.find((d) => d.dateKey === '2026-12-05');
  assert.ok(dec5);
  assert.equal(dec5.averageSeverity, 3);
  assert.equal(dec5.entryCount, 1);

  // Days without logs must stay strictly null (never 0 or interpolated)
  const dec2 = series.find((d) => d.dateKey === '2026-12-02');
  assert.ok(dec2);
  assert.equal(dec2.averageSeverity, null);
  assert.equal(dec2.entryCount, 0);

  const nonNullDays = series.filter((d) => d.averageSeverity !== null);
  assert.equal(nonNullDays.length, 2);
});

test('computeSummaryMetrics handles empty and populated histories accurately', () => {
  const empty = computeSummaryMetrics([]);
  assert.equal(empty.totalLogs, 0);
  assert.equal(empty.averageSeverity, null);
  assert.equal(empty.latestEntry, null);
  assert.equal(empty.severeCount, 0);
  assert.equal(empty.activeDaysLast30, 0);

  const refDate = new Date('2026-12-05T16:00:00.000Z');
  const logs: SymptomLog[] = [
    makeLog({ id: 'b', timestamp: '2026-12-04T10:00:00.000Z', severity: 8, description: 'Newest symptom' }),
    makeLog({ id: 'a', timestamp: '2026-12-01T10:00:00.000Z', severity: 2, description: 'Oldest symptom' }),
    makeLog({ id: 'c', timestamp: '2026-12-02T10:00:00.000Z', severity: 5, description: 'Middle symptom' }),
  ];

  const metrics = computeSummaryMetrics(logs, refDate);
  assert.equal(metrics.totalLogs, 3);
  assert.equal(metrics.averageSeverity, 5);
  assert.equal(metrics.latestEntry?.id, 'b');
  assert.equal(metrics.severeCount, 1);
  assert.equal(metrics.activeDaysLast30, 3);
});

test('sortSymptomsAscending orders oldest first with deterministic tie-breaking', () => {
  const sorted = sortSymptomsAscending([
    makeLog({ id: 'id-b', timestamp: '2026-12-02T10:00:00.000Z', severity: 3 }),
    makeLog({ id: 'id-a', timestamp: '2026-12-02T10:00:00.000Z', severity: 3 }),
    makeLog({ id: 'id-oldest', timestamp: '2026-12-01T09:00:00.000Z', severity: 2 }),
  ]);

  assert.deepEqual(
    sorted.map((s) => s.id),
    ['id-oldest', 'id-a', 'id-b'],
  );
});

test('buildSyntheticPayloads generates at least 5 synthetic records with unique UTC timestamps', () => {
  const refDate = new Date('2026-12-05T16:00:00.000Z');
  const payloads = buildSyntheticPayloads(refDate);
  assert.ok(payloads.length >= 5);

  const timestamps = new Set(payloads.map((p) => p.timestamp));
  assert.equal(timestamps.size, payloads.length);

  for (const item of payloads) {
    assert.ok(item.description.trim().length > 0);
    assert.ok(Number.isInteger(item.severity) && item.severity >= 1 && item.severity <= 10);
    assert.ok(Date.parse(item.timestamp) <= refDate.getTime());
  }
});
