import type {
  DailySeverityPoint,
  SeverityMeta,
  SymptomLog,
  SymptomSummaryMetrics,
} from './types';

/**
 * Sorts symptom logs in ascending chronological order by UTC timestamp
 * (oldest first, newest at the bottom of the history table).
 */
export function sortSymptomsAscending(logs: readonly SymptomLog[]): SymptomLog[] {
  return [...logs].sort((a, b) => {
    const timeDiff = Date.parse(a.timestamp) - Date.parse(b.timestamp);
    if (timeDiff !== 0) return timeDiff;

    const createdDiff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (createdDiff !== 0) return createdDiff;

    return a.id.localeCompare(b.id);
  });
}

/**
 * Returns the UTC calendar date key (YYYY-MM-DD) for an ISO timestamp or Date.
 */
export function toUtcDateKey(input: string | Date): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatUtcDateShort(dateKey: string): string {
  const [, monthStr, dayStr] = dateKey.split('-');
  const monthIndex = Number(monthStr) - 1;
  const day = Number(dayStr);
  return `${SHORT_MONTHS[monthIndex] ?? monthStr} ${day}`;
}

/**
 * Computes daily average symptom severity across the last `days` UTC calendar days
 * ending on `referenceDate` (inclusive).
 *
 * Days with no recorded logs have `averageSeverity: null` and `entryCount: 0` so
 * charts never invent or interpolate missing clinical data.
 */
export function computeDailyAverageSeries(
  logs: readonly SymptomLog[],
  referenceDate: Date = new Date(),
  days: number = 30,
): DailySeverityPoint[] {
  const endUtcMidnight = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );
  const startUtcMidnight = endUtcMidnight - (days - 1) * 24 * 60 * 60 * 1000;

  const buckets = new Map<string, number[]>();

  for (const log of logs) {
    const parsed = Date.parse(log.timestamp);
    if (Number.isNaN(parsed)) continue;
    const key = toUtcDateKey(new Date(parsed));
    const list = buckets.get(key);
    if (list) {
      list.push(log.severity);
    } else {
      buckets.set(key, [log.severity]);
    }
  }

  const series: DailySeverityPoint[] = [];
  for (let i = 0; i < days; i++) {
    const dayDate = new Date(startUtcMidnight + i * 24 * 60 * 60 * 1000);
    const dateKey = toUtcDateKey(dayDate);
    const values = buckets.get(dateKey);

    if (!values || values.length === 0) {
      series.push({
        dateKey,
        label: formatUtcDateShort(dateKey),
        averageSeverity: null,
        entryCount: 0,
        minSeverity: null,
        maxSeverity: null,
      });
    } else {
      const sum = values.reduce((acc, v) => acc + v, 0);
      const mean = Math.round((sum / values.length) * 100) / 100;
      series.push({
        dateKey,
        label: formatUtcDateShort(dateKey),
        averageSeverity: mean,
        entryCount: values.length,
        minSeverity: Math.min(...values),
        maxSeverity: Math.max(...values),
      });
    }
  }

  return series;
}

/**
 * Computes summary KPI metrics directly from actual persisted symptom records.
 */
export function computeSummaryMetrics(
  logs: readonly SymptomLog[],
  referenceDate: Date = new Date(),
): SymptomSummaryMetrics {
  if (logs.length === 0) {
    return {
      totalLogs: 0,
      averageSeverity: null,
      latestEntry: null,
      severeCount: 0,
      activeDaysLast30: 0,
    };
  }

  const sorted = sortSymptomsAscending(logs);
  const sum = sorted.reduce((acc, item) => acc + item.severity, 0);
  const averageSeverity = Math.round((sum / sorted.length) * 10) / 10;
  const latestEntry = sorted[sorted.length - 1];
  const severeCount = sorted.filter((item) => item.severity >= 7).length;

  const series = computeDailyAverageSeries(sorted, referenceDate, 30);
  const activeDaysLast30 = series.filter((pt) => pt.entryCount > 0).length;

  return {
    totalLogs: sorted.length,
    averageSeverity,
    latestEntry,
    severeCount,
    activeDaysLast30,
  };
}

/**
 * Maps an integer severity (1-10) to clinical band labels and accessible visual classes.
 * Never relies on hue alone — always paired with explicit text labels and numeric scores.
 */
export function getSeverityMeta(severity: number): SeverityMeta {
  if (severity <= 3) {
    return {
      band: 'mild',
      label: 'Mild',
      shortLabel: 'Mild',
      description: 'Noticeable but does not interfere with routine activities',
      badgeClass: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
      dotClass: 'bg-emerald-600',
    };
  }
  if (severity <= 6) {
    return {
      band: 'moderate',
      label: 'Moderate',
      shortLabel: 'Moderate',
      description: 'Persistent discomfort affecting focus or comfort',
      badgeClass: 'bg-amber-50 text-amber-800 border border-amber-200',
      dotClass: 'bg-amber-600',
    };
  }
  if (severity <= 8) {
    return {
      band: 'severe',
      label: 'Severe',
      shortLabel: 'Severe',
      description: 'Substantial symptoms limiting normal daily function',
      badgeClass: 'bg-orange-50 text-orange-800 border border-orange-200',
      dotClass: 'bg-orange-600',
    };
  }
  return {
    band: 'critical',
    label: 'Critical',
    shortLabel: 'Critical',
    description: 'Intense acute symptoms requiring prompt clinical review',
    badgeClass: 'bg-rose-50 text-rose-800 border border-rose-200',
    dotClass: 'bg-rose-600',
  };
}

/**
 * Formats an ISO 8601 timestamp in clean, deterministic UTC display format.
 */
export function formatUtcTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const year = d.getUTCFullYear();
  const month = SHORT_MONTHS[d.getUTCMonth()];
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${month} ${day}, ${year} · ${hh}:${mm} UTC`;
}

/**
 * Formats an ISO 8601 timestamp in the viewer's local timezone for convenience.
 */
export function formatLocalTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

export interface SyntheticSymptomTemplate {
  description: string;
  severity: number;
  /** Number of days ago from current UTC time */
  daysAgo: number;
  /** Hour offset (0-23) in UTC */
  utcHour: number;
  /** Minute offset (0-59) */
  utcMinute: number;
}

/**
 * Synthetic demo templates (zero real patient data) used for seeding at least 5
 * realistic longitudinal symptom logs with unique UTC timestamps.
 */
export const SYNTHETIC_DEMO_LOGS: readonly SyntheticSymptomTemplate[] = [
  {
    description: 'Mild morning tension headache along temples after waking; improved after hydration.',
    severity: 3,
    daysAgo: 12,
    utcHour: 8,
    utcMinute: 15,
  },
  {
    description: 'Persistent afternoon fatigue and slight dizziness when standing quickly.',
    severity: 5,
    daysAgo: 9,
    utcHour: 15,
    utcMinute: 40,
  },
  {
    description: 'Sharp intermittent migraine with mild light sensitivity lasting roughly two hours.',
    severity: 8,
    daysAgo: 6,
    utcHour: 11,
    utcMinute: 20,
  },
  {
    description: 'Follow-up headache check after rest; dull ache remained manageable through evening.',
    severity: 4,
    daysAgo: 6,
    utcHour: 19,
    utcMinute: 5,
  },
  {
    description: 'Lower back stiffness after prolonged desk work; eased following light stretching.',
    severity: 4,
    daysAgo: 3,
    utcHour: 17,
    utcMinute: 30,
  },
  {
    description: 'Mild throat dryness and nasal congestion upon waking; no fever observed.',
    severity: 2,
    daysAgo: 1,
    utcHour: 7,
    utcMinute: 50,
  },
];

/**
 * Builds concrete synthetic symptom payloads with guaranteed unique UTC timestamps
 * relative to a given reference date.
 */
export function buildSyntheticPayloads(referenceDate: Date = new Date()): Array<{
  description: string;
  severity: number;
  timestamp: string;
}> {
  const baseUtcMidnight = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );
  const nowMs = referenceDate.getTime();

  return SYNTHETIC_DEMO_LOGS.map((tpl, index) => {
    const candidateMs =
      baseUtcMidnight -
      tpl.daysAgo * 24 * 60 * 60 * 1000 +
      tpl.utcHour * 60 * 60 * 1000 +
      tpl.utcMinute * 60 * 1000 +
      index * 1000;
    // Ensure timestamp is never in the future
    const safeMs = Math.min(candidateMs, nowMs - (SYNTHETIC_DEMO_LOGS.length - index) * 60 * 1000);
    return {
      description: tpl.description,
      severity: tpl.severity,
      timestamp: new Date(safeMs).toISOString(),
    };
  });
}
