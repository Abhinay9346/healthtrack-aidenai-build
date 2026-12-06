import { useId, useMemo, useState } from 'react';
import { AlertCircle, Database, PlusCircle, RotateCcw, Search } from 'lucide-react';
import { motion } from 'motion/react';
import {
  formatLocalTimestamp,
  formatUtcTimestamp,
  getSeverityMeta,
  sortSymptomsAscending,
} from '../shared/analytics';
import type { SymptomLog } from '../shared/types';
import { CLINICAL_EASE, CLINICAL_SPRING } from './MotionPrimitives';

type SeverityFilter = 'all' | 'mild' | 'moderate' | 'severe';

interface SymptomHistoryTableProps {
  logs: SymptomLog[];
  loading: boolean;
  error: string | null;
  seeding: boolean;
  onRetry: () => void;
  onSeedDemo: () => void;
  onFocusForm?: () => void;
}

const FILTER_OPTIONS: Array<{ id: SeverityFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'mild', label: 'Mild (1–3)' },
  { id: 'moderate', label: 'Moderate (4–6)' },
  { id: 'severe', label: 'Severe (7–10)' },
];

export function SymptomHistoryTable({
  logs,
  loading,
  error,
  seeding,
  onRetry,
  onSeedDemo,
  onFocusForm,
}: SymptomHistoryTableProps) {
  const filterGroupId = useId();
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('all');

  // Always preserve ascending timestamp order so newest entries appear at the bottom
  const filteredLogs = useMemo(() => {
    const ascending = sortSymptomsAscending(logs);
    const q = searchQuery.trim().toLowerCase();

    return ascending.filter((entry) => {
      if (severityFilter === 'mild' && entry.severity > 3) return false;
      if (severityFilter === 'moderate' && (entry.severity < 4 || entry.severity > 6)) return false;
      if (severityFilter === 'severe' && entry.severity < 7) return false;

      if (q && !entry.description.toLowerCase().includes(q) && !entry.id.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [logs, searchQuery, severityFilter]);

  return (
    <section
      aria-label="Recent symptom history"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden transition-colors duration-200 hover:border-slate-300/90"
    >
      {/* Header & Filter Bar */}
      <div className="p-6 border-b border-slate-100 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Symptom History</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Sorted ascending by UTC timestamp · Newest entries appear at the bottom
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            Showing {filteredLogs.length} of {logs.length} {logs.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {logs.length > 0 && (
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="symptom-search-input" className="sr-only">
                Search symptom descriptions
              </label>
              <input
                id="symptom-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search descriptions..."
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition-all duration-150"
              />
            </div>

            <div
              role="group"
              aria-label="Filter by severity band"
              className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200/80"
            >
              {FILTER_OPTIONS.map((opt) => {
                const active = severityFilter === opt.id;
                const mobileShort =
                  opt.id === 'all'
                    ? 'All'
                    : opt.id === 'mild'
                      ? 'Mild'
                      : opt.id === 'moderate'
                        ? 'Mod'
                        : 'Severe';
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSeverityFilter(opt.id)}
                    aria-pressed={active}
                    aria-label={opt.label}
                    className={`relative px-2 sm:px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center cursor-pointer ${
                      active ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={`severity-filter-pill-${filterGroupId}`}
                        transition={CLINICAL_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-md bg-white shadow-xs"
                      />
                    )}
                    <span className="relative z-10 sm:hidden" aria-hidden="true">
                      {mobileShort}
                    </span>
                    <span className="relative z-10 hidden sm:inline" aria-hidden="true">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Body States */}
      {loading ? (
        <div className="p-6 space-y-3" aria-label="Loading symptom history">
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="h-12 rounded-lg skeleton-shimmer border border-slate-100"
            />
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="p-8 text-center">
          <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center mx-auto">
            <AlertCircle className="w-5 h-5" aria-hidden="true" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-slate-900">
            Unable to load symptom history
          </h3>
          <p className="mt-1 text-xs text-slate-600 max-w-md mx-auto">{error}</p>
          <motion.button
            type="button"
            onClick={onRetry}
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.14, ease: CLINICAL_EASE }}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F294A] hover:bg-[#163A66] rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry loading
          </motion.button>
        </div>
      ) : logs.length === 0 ? (
        <div className="p-10 text-center">
          <h3 className="text-sm font-semibold text-slate-900">No symptom records yet</h3>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Your Cloud Firestore symptom journal is currently empty. Record your first symptom entry
            or seed six synthetic demo records to explore the 30-day trend chart.
          </p>
          <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-3">
            {onFocusForm && (
              <motion.button
                type="button"
                onClick={onFocusForm}
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                transition={{ duration: 0.15, ease: CLINICAL_EASE }}
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-[#0F294A] hover:bg-[#163A66] rounded-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              >
                <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                Log First Symptom
              </motion.button>
            )}
            <motion.button
              type="button"
              onClick={onSeedDemo}
              disabled={seeding}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.15, ease: CLINICAL_EASE }}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
              {seeding ? 'Seeding synthetic records...' : 'Seed 6 Synthetic Demo Logs'}
            </motion.button>
          </div>
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="p-8 text-center">
          <p className="text-sm font-medium text-slate-700">No matching symptom logs</p>
          <p className="mt-1 text-xs text-slate-500">
            Adjust your search text or severity filter to view your saved entries.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSeverityFilter('all');
            }}
            className="mt-3 text-xs font-medium text-blue-700 hover:text-blue-900 underline cursor-pointer"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <>
          {/* Desktop / Tablet Clinical Data Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse" data-testid="symptom-history-table">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th scope="col" className="py-3 pl-6 pr-3 w-12 text-right font-mono">
                    #
                  </th>
                  <th scope="col" className="py-3 px-4 w-56">
                    Date &amp; Time (UTC)
                  </th>
                  <th scope="col" className="py-3 px-4">
                    Symptom Description
                  </th>
                  <th scope="col" className="py-3 px-4 w-40">
                    Severity
                  </th>
                  <th scope="col" className="py-3 pl-4 pr-6 w-32 text-right">
                    Record ID
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredLogs.map((entry, idx) => {
                  const meta = getSeverityMeta(entry.severity);
                  const isNewest = idx === filteredLogs.length - 1;
                  const localTime = formatLocalTimestamp(entry.timestamp);

                  return (
                    <tr
                      key={entry.id}
                      data-testid="symptom-history-row"
                      className={`transition-colors duration-150 hover:bg-slate-50/90 ${
                        isNewest ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <td className="py-3.5 pl-6 pr-3 text-right font-mono text-xs text-slate-400 tabular-nums align-top">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <div className="font-mono text-xs text-slate-800 tabular-nums">
                          {formatUtcTimestamp(entry.timestamp)}
                        </div>
                        {localTime && (
                          <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                            Local: {localTime}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-800 leading-relaxed align-top">
                        <span>{entry.description}</span>
                        {isNewest && (
                          <span className="ml-2 text-[11px] font-medium text-blue-700">
                            · Latest
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium font-mono tabular-nums ${meta.badgeClass}`}
                        >
                          <span>{entry.severity}/10</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans">{meta.label}</span>
                        </span>
                      </td>
                      <td className="py-3.5 pl-4 pr-6 text-right align-top whitespace-nowrap">
                        <span
                          className="font-mono text-xs text-slate-400"
                          title={entry.id}
                        >
                          {entry.id.slice(0, 8)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked List (zero horizontal scroll) */}
          <ul className="sm:hidden divide-y divide-slate-100" data-testid="symptom-history-mobile-list">
            {filteredLogs.map((entry, idx) => {
              const meta = getSeverityMeta(entry.severity);
              const isNewest = idx === filteredLogs.length - 1;
              return (
                <li
                  key={entry.id}
                  className={`p-4 space-y-2 transition-colors duration-150 ${
                    isNewest ? 'bg-blue-50/40' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      #{idx + 1} · {formatUtcTimestamp(entry.timestamp)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-xs font-medium font-mono tabular-nums ${meta.badgeClass}`}
                    >
                      {entry.severity}/10 {meta.shortLabel}
                    </span>
                  </div>
                  <p className="text-sm text-slate-900 leading-relaxed">{entry.description}</p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
