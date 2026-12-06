import { formatUtcTimestamp, getSeverityMeta } from '../shared/analytics';
import type { SymptomSummaryMetrics } from '../shared/types';
import { StaggerGroup, StaggerItem } from './MotionPrimitives';

interface SummaryCardsProps {
  metrics: SymptomSummaryMetrics;
  loading: boolean;
}

export function SummaryCards({ metrics, loading }: SummaryCardsProps) {
  if (loading) {
    return (
      <section aria-label="Symptom summary metrics" className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="bg-white border border-slate-200 rounded-xl p-5 min-h-[126px]"
          >
            <div className="h-3.5 w-24 skeleton-shimmer rounded" />
            <div className="mt-4 h-8 w-28 skeleton-shimmer rounded" />
            <div className="mt-3 h-3.5 w-40 skeleton-shimmer rounded" />
          </div>
        ))}
      </section>
    );
  }

  const avgMeta =
    metrics.averageSeverity !== null ? getSeverityMeta(Math.round(metrics.averageSeverity)) : null;
  const latestMeta = metrics.latestEntry ? getSeverityMeta(metrics.latestEntry.severity) : null;

  return (
    <section aria-label="Symptom summary metrics">
      <StaggerGroup
        scrollTriggered={false}
        staggerDelay={0.06}
        delayChildren={0.02}
        className="grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        {/* Total Logs */}
        <StaggerItem>
          <div className="h-full bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between min-h-[126px] transition-all duration-200 hover:border-blue-200/90 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(15,23,42,0.04)]">
            <p className="text-xs font-medium text-slate-500">Total Symptom Logs</p>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span
                data-testid="metric-total-logs"
                className="font-display text-3xl font-bold tracking-tight text-slate-900 font-mono tabular-nums"
              >
                {metrics.totalLogs}
              </span>
              <span className="text-xs text-slate-500">
                {metrics.totalLogs === 1 ? 'recorded entry' : 'recorded entries'}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {metrics.activeDaysLast30 > 0
                ? `${metrics.activeDaysLast30} active ${metrics.activeDaysLast30 === 1 ? 'day' : 'days'} in the last 30 days`
                : 'No entries in the last 30 days'}
            </p>
          </div>
        </StaggerItem>

        {/* Average Severity */}
        <StaggerItem>
          <div className="h-full bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between min-h-[126px] transition-all duration-200 hover:border-blue-200/90 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(15,23,42,0.04)]">
            <p className="text-xs font-medium text-slate-500">Average Severity</p>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span
                data-testid="metric-avg-severity"
                className="font-display text-3xl font-bold tracking-tight text-slate-900 font-mono tabular-nums"
              >
                {metrics.averageSeverity !== null ? metrics.averageSeverity.toFixed(1) : '—'}
              </span>
              {metrics.averageSeverity !== null && (
                <span className="text-xs text-slate-500 font-mono tabular-nums">/ 10</span>
              )}
            </div>
            <div className="mt-2 flex items-center gap-2 text-xs text-slate-600">
              {avgMeta ? (
                <>
                  <span className={`px-2 py-0.5 rounded-md font-medium ${avgMeta.badgeClass}`}>
                    {avgMeta.label}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="tabular-nums">
                    {metrics.severeCount} high-severity (&ge;7)
                  </span>
                </>
              ) : (
                <span className="text-slate-500">Calculated once symptoms are logged</span>
              )}
            </div>
          </div>
        </StaggerItem>

        {/* Latest Entry */}
        <StaggerItem>
          <div className="h-full bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between min-h-[126px] transition-all duration-200 hover:border-blue-200/90 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">Latest Entry</p>
              {metrics.latestEntry && latestMeta && (
                <span
                  className={`px-2 py-0.5 rounded-md text-xs font-medium font-mono tabular-nums ${latestMeta.badgeClass}`}
                >
                  {metrics.latestEntry.severity}/10 · {latestMeta.shortLabel}
                </span>
              )}
            </div>

            {metrics.latestEntry ? (
              <>
                <p
                  data-testid="metric-latest-entry"
                  className="mt-2 text-sm font-medium text-slate-900 line-clamp-2 leading-snug"
                  title={metrics.latestEntry.description}
                >
                  {metrics.latestEntry.description}
                </p>
                <p className="mt-2 font-mono text-xs text-slate-500 tabular-nums">
                  {formatUtcTimestamp(metrics.latestEntry.timestamp)}
                </p>
              </>
            ) : (
              <>
                <p data-testid="metric-latest-entry" className="mt-2 text-base font-medium text-slate-400">
                  No entries yet
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Submit your first symptom record below
                </p>
              </>
            )}
          </div>
        </StaggerItem>
      </StaggerGroup>
    </section>
  );
}
