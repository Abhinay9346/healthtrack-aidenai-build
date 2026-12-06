import { useReducedMotion } from 'motion/react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getSeverityMeta } from '../shared/analytics';
import type { DailySeverityPoint } from '../shared/types';

interface SeverityChartProps {
  data: DailySeverityPoint[];
  loading: boolean;
  expanded?: boolean;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: DailySeverityPoint }>;
}

function SeverityTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;

  if (point.averageSeverity === null) {
    return (
      <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm text-xs">
        <p className="font-semibold text-slate-900">{point.dateKey} (UTC)</p>
        <p className="mt-1 text-slate-500">No symptom entries recorded</p>
      </div>
    );
  }

  const meta = getSeverityMeta(Math.round(point.averageSeverity));

  return (
    <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg px-3.5 py-2.5 shadow-sm text-xs space-y-1.5">
      <div className="flex items-center justify-between gap-4">
        <span className="font-semibold text-slate-900">{point.dateKey} (UTC)</span>
        <span className={`px-1.5 py-0.5 rounded font-medium ${meta.badgeClass}`}>
          {meta.label}
        </span>
      </div>
      <p className="font-mono text-sm font-semibold text-blue-800 tabular-nums">
        Avg: {point.averageSeverity.toFixed(2)} / 10
      </p>
      <p className="text-slate-600 tabular-nums">
        {point.entryCount} {point.entryCount === 1 ? 'entry' : 'entries'}
        {point.minSeverity !== null &&
          point.maxSeverity !== null &&
          point.entryCount > 1 &&
          ` · Range ${point.minSeverity}–${point.maxSeverity}`}
      </p>
    </div>
  );
}

export function SeverityChart({ data, loading, expanded = false }: SeverityChartProps) {
  const prefersReducedMotion = useReducedMotion();
  const daysWithData = data.filter((d) => d.averageSeverity !== null);
  const chartHeight = expanded ? 340 : 270;

  return (
    <section
      aria-label="Daily average symptom severity over the last 30 days"
      className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col flex-1 h-full transition-colors duration-200 hover:border-slate-300/90"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-5 border-b border-slate-100">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Daily Average Severity (Last 30 Days)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Grouped by UTC calendar day from persisted logs · Days without records remain blank
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap shrink-0">
          <span>
            {daysWithData.length} of {data.length} days logged
          </span>
        </div>
      </div>

      {loading ? (
        <div
          style={{ minHeight: chartHeight }}
          className="mt-5 flex-1 rounded-lg skeleton-shimmer border border-slate-100 flex items-center justify-center"
        >
          <span className="text-xs text-slate-500 bg-white/80 px-3 py-1 rounded-md">
            Loading 30-day trend data...
          </span>
        </div>
      ) : daysWithData.length === 0 ? (
        <div
          style={{ minHeight: chartHeight }}
          className="mt-5 flex-1 rounded-lg bg-slate-50/70 border border-dashed border-slate-200 flex flex-col items-center justify-center text-center px-6"
        >
          <p className="text-sm font-medium text-slate-700">
            No severity data recorded in the past 30 days
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-sm">
            Log a symptom entry or load synthetic demo logs to visualize daily average severity
            trends. Unrecorded days are never interpolated.
          </p>
        </div>
      ) : (
        <div className="mt-5 w-full flex-1 flex flex-col justify-center">
          <div className="w-full" style={{ height: expanded ? 340 : 300 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 12, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={{ stroke: '#CBD5E1' }}
                  interval={4}
                />
                <YAxis
                  domain={[1, 10]}
                  ticks={[1, 2, 4, 6, 8, 10]}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={false}
                />
                <ReferenceLine
                  y={4}
                  stroke="#D97706"
                  strokeOpacity={0.25}
                  strokeDasharray="4 4"
                />
                <ReferenceLine
                  y={7}
                  stroke="#DC2626"
                  strokeOpacity={0.25}
                  strokeDasharray="4 4"
                />
                <Tooltip content={<SeverityTooltip />} />
                <Line
                  type="monotone"
                  dataKey="averageSeverity"
                  name="Daily Avg Severity"
                  stroke="#1D4ED8"
                  strokeWidth={2.25}
                  connectNulls={false}
                  isAnimationActive={!prefersReducedMotion}
                  animationDuration={650}
                  animationEasing="ease-out"
                  dot={{
                    r: 4.5,
                    fill: '#1D4ED8',
                    stroke: '#FFFFFF',
                    strokeWidth: 2,
                  }}
                  activeDot={{
                    r: 6,
                    fill: '#2563EB',
                    stroke: '#FFFFFF',
                    strokeWidth: 2,
                  }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Severity threshold legend */}
      <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
        <span>Scale 1–10:</span>
        <span>1–3 Mild</span>
        <span aria-hidden="true">·</span>
        <span>4–6 Moderate</span>
        <span aria-hidden="true">·</span>
        <span>7–8 Severe</span>
        <span aria-hidden="true">·</span>
        <span>9–10 Critical</span>
      </div>
    </section>
  );
}
