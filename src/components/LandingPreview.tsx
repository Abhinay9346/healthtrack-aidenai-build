import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CLINICAL_EASE, CLINICAL_SPRING } from './MotionPrimitives';

type PreviewTab = 'trend' | 'entry' | 'timeline';

const PREVIEW_TABS: Array<{ id: PreviewTab; label: string }> = [
  { id: 'trend', label: '30-Day Trend' },
  { id: 'entry', label: 'Severity Scale' },
  { id: 'timeline', label: 'Timeline' },
];

const DEMO_SERIES: Array<{ day: string; avg: number | null; count: number }> = [
  { day: 'Nov 12', avg: 3.0, count: 1 },
  { day: 'Nov 14', avg: 4.5, count: 2 },
  { day: 'Nov 16', avg: null, count: 0 },
  { day: 'Nov 18', avg: 6.0, count: 1 },
  { day: 'Nov 21', avg: 5.0, count: 2 },
  { day: 'Nov 24', avg: null, count: 0 },
  { day: 'Nov 27', avg: 3.5, count: 2 },
  { day: 'Dec 01', avg: 2.5, count: 1 },
  { day: 'Dec 04', avg: 3.0, count: 1 },
];

const DEMO_LOGS = [
  {
    dateLabel: 'Nov 27, 2026 · 8:15 AM',
    description: 'Mild morning tension headache along temples after waking',
    severity: 3,
    band: 'Mild',
    tone: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  },
  {
    dateLabel: 'Dec 1, 2026 · 2:40 PM',
    description: 'Moderate afternoon fatigue and eye strain after screen work',
    severity: 5,
    band: 'Moderate',
    tone: 'text-amber-800 bg-amber-50 border-amber-200',
  },
  {
    dateLabel: 'Dec 4, 2026 · 7:20 PM',
    description: 'Light neck stiffness resolving after stretching and hydration',
    severity: 2,
    band: 'Mild',
    tone: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    latest: true,
  },
];

const SCALE_BANDS: Record<number, { label: string; note: string; tone: string }> = {
  1: { label: 'Mild', note: 'Barely noticeable, zero disruption to routine activity', tone: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  2: { label: 'Mild', note: 'Light discomfort that remains easy to ignore', tone: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  3: { label: 'Mild', note: 'Noticeable symptom with minimal daily impact', tone: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  4: { label: 'Moderate', note: 'Distracting discomfort noticeable during focused work', tone: 'text-amber-800 bg-amber-50 border-amber-200' },
  5: { label: 'Moderate', note: 'Persistent symptom requiring brief rest or relief', tone: 'text-amber-800 bg-amber-50 border-amber-200' },
  6: { label: 'Moderate', note: 'Interferes noticeably with normal daily pace', tone: 'text-amber-800 bg-amber-50 border-amber-200' },
  7: { label: 'Severe', note: 'Limits concentration and routine tasks significantly', tone: 'text-orange-800 bg-orange-50 border-orange-200' },
  8: { label: 'Severe', note: 'Intense symptom making routine activity difficult', tone: 'text-orange-800 bg-orange-50 border-orange-200' },
  9: { label: 'Critical', note: 'Severe acute symptom warranting prompt clinical advice', tone: 'text-rose-800 bg-rose-50 border-rose-200' },
  10: { label: 'Critical', note: 'Peak acute intensity; seek immediate medical attention', tone: 'text-rose-800 bg-rose-50 border-rose-200' },
};

export function LandingPreview() {
  const [activeTab, setActiveTab] = useState<PreviewTab>('trend');
  const [selectedSeverity, setSelectedSeverity] = useState<number>(4);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeScale = SCALE_BANDS[selectedSeverity];

  // Build non-interpolated SVG path segments (splits cleanly across null days)
  const width = 640;
  const height = 180;
  const padX = 28;
  const padY = 20;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const coords = DEMO_SERIES.map((pt, i) => {
    const x = padX + (i / (DEMO_SERIES.length - 1)) * plotW;
    const y = pt.avg === null ? null : padY + ((10 - pt.avg) / 9) * plotH;
    return { ...pt, x, y };
  });

  const segments: Array<Array<{ x: number; y: number }>> = [];
  let currentSegment: Array<{ x: number; y: number }> = [];
  for (const pt of coords) {
    if (pt.y === null) {
      if (currentSegment.length > 0) {
        segments.push(currentSegment);
        currentSegment = [];
      }
    } else {
      currentSegment.push({ x: pt.x, y: pt.y });
    }
  }
  if (currentSegment.length > 0) {
    segments.push(currentSegment);
  }

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_12px_40px_rgba(15,23,42,0.06)] overflow-hidden">
      {/* Minimalist Browser / App Chrome */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200/80 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
          </div>
          <span className="text-xs font-medium text-slate-500">
            HealthTrack · Sample Patient View
          </span>
        </div>

        {/* Interactive Tab Switcher */}
        <div
          role="tablist"
          aria-label="Interactive product preview views"
          className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex items-center p-1 rounded-lg bg-slate-200/60 border border-slate-200/80"
        >
          {PREVIEW_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-2 sm:px-3 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center cursor-pointer ${
                  isActive ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="landing-preview-tab-pill"
                    transition={CLINICAL_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-md bg-white shadow-xs"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Preview Body */}
      <div className="p-5 sm:p-7">
        {/* Quiet Metric Summary Strip */}
        <div className="grid grid-cols-3 gap-4 pb-6 border-b border-slate-100">
          <div>
            <p className="text-xs text-slate-500">Total Entries</p>
            <p className="mt-1 font-mono text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
              10
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">30-Day Average</p>
            <p className="mt-1 font-mono text-xl sm:text-2xl font-bold text-blue-800 tabular-nums">
              3.9 <span className="text-xs font-normal text-slate-400">/ 10</span>
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Days Tracked</p>
            <p className="mt-1 font-mono text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
              7 <span className="text-xs font-normal text-slate-400">of 30</span>
            </p>
          </div>
        </div>

        <AnimatePresence mode="wait">
          {activeTab === 'trend' && (
            <motion.div
              key="preview-trend"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: CLINICAL_EASE }}
              className="pt-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Daily Average Severity
                  </p>
                  <p className="text-xs text-slate-500">
                    Days without check-ins stay open so your trend stays true to life
                  </p>
                </div>
                <p className="font-mono text-xs text-slate-600 tabular-nums min-h-[18px]">
                  {hoveredIdx !== null
                    ? coords[hoveredIdx].avg !== null
                      ? `${coords[hoveredIdx].day}: ${coords[hoveredIdx].avg?.toFixed(1)} / 10 (${coords[hoveredIdx].count} ${coords[hoveredIdx].count === 1 ? 'entry' : 'entries'})`
                      : `${coords[hoveredIdx].day}: No check-ins recorded`
                    : 'Hover a day to inspect'}
                </p>
              </div>

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${width} ${height + 24}`}
                  className="w-full h-auto min-w-[460px]"
                  role="img"
                  aria-label="Sample 30-day symptom severity chart showing gaps on unrecorded days"
                >
                  {/* Horizontal subtle grid lines */}
                  {[2, 4, 6, 8, 10].map((val) => {
                    const y = padY + ((10 - val) / 9) * plotH;
                    return (
                      <g key={val}>
                        <line
                          x1={padX}
                          y1={y}
                          x2={width - padX}
                          y2={y}
                          stroke="#E2E8F0"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={6}
                          y={y + 4}
                          fontSize="10"
                          fill="#94A3B8"
                          fontFamily="var(--font-mono)"
                        >
                          {val}
                        </text>
                      </g>
                    );
                  })}

                  {/* Non-interpolated line segments */}
                  {segments.map((seg, sIdx) => {
                    if (seg.length < 2) return null;
                    const d = seg
                      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                      .join(' ');
                    return (
                      <motion.path
                        key={sIdx}
                        d={d}
                        fill="none"
                        stroke="#1D4ED8"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: 0, opacity: 0.4 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{ duration: 0.7, delay: sIdx * 0.12, ease: CLINICAL_EASE }}
                      />
                    );
                  })}

                  {/* Data points & X-axis labels */}
                  {coords.map((pt, i) => (
                    <g
                      key={pt.day}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(i)}
                      onMouseLeave={() => setHoveredIdx(null)}
                    >
                      <rect
                        x={pt.x - 24}
                        y={padY - 8}
                        width={48}
                        height={plotH + 34}
                        fill="transparent"
                      />
                      {pt.y !== null ? (
                        <>
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={hoveredIdx === i ? 6.5 : 4.5}
                            fill={hoveredIdx === i ? '#2563EB' : '#1D4ED8'}
                            stroke="#FFFFFF"
                            strokeWidth="2"
                            className="transition-all duration-150"
                          />
                        </>
                      ) : (
                        <line
                          x1={pt.x}
                          y1={padY + plotH - 8}
                          x2={pt.x}
                          y2={padY + plotH}
                          stroke="#CBD5E1"
                          strokeWidth="1.5"
                          strokeDasharray="2 2"
                        />
                      )}
                      <text
                        x={pt.x}
                        y={height + 14}
                        textAnchor="middle"
                        fontSize="10.5"
                        fill={hoveredIdx === i ? '#0F172A' : '#64748B'}
                        fontWeight={hoveredIdx === i ? '600' : '400'}
                        fontFamily="var(--font-mono)"
                      >
                        {pt.day}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            </motion.div>
          )}

          {activeTab === 'entry' && (
            <motion.div
              key="preview-entry"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: CLINICAL_EASE }}
              className="pt-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Guided 1–10 Severity Scale
                  </p>
                  <p className="text-xs text-slate-500">
                    Tap any number to preview how each level is described
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-md border text-xs font-mono font-medium tabular-nums ${activeScale.tone}`}
                >
                  {selectedSeverity}/10 · {activeScale.label}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Preview severity selector"
                className="grid grid-cols-5 sm:grid-cols-10 gap-2"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                  const selected = selectedSeverity === num;
                  return (
                    <motion.button
                      key={num}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setSelectedSeverity(num)}
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.95 }}
                      transition={{ duration: 0.14, ease: CLINICAL_EASE }}
                      className={`min-h-[42px] rounded-lg border font-mono text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#0F294A] text-white border-[#0F294A] shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-blue-400 hover:bg-blue-50/50'
                      }`}
                    >
                      {num}
                    </motion.button>
                  );
                })}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <p className="text-sm text-slate-700">{activeScale.note}</p>
                <span className="text-xs text-slate-400 whitespace-nowrap">
                  Consistent everyday care scale
                </span>
              </div>
            </motion.div>
          )}

          {activeTab === 'timeline' && (
            <motion.div
              key="preview-timeline"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: CLINICAL_EASE }}
              className="pt-5"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <p className="text-sm font-semibold text-slate-900">
                  Symptom Timeline
                </p>
                <span className="text-xs text-slate-500">Ordered from earliest to latest</span>
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
                {DEMO_LOGS.map((row) => (
                  <div
                    key={row.dateLabel}
                    className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm ${
                      row.latest ? 'bg-blue-50/40' : 'bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-slate-800">
                        {row.description}
                        {row.latest && (
                          <span className="ml-2 text-xs font-medium text-blue-700">· Latest</span>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                        {row.dateLabel}
                      </p>
                    </div>
                    <span
                      className={`self-start sm:self-center px-2 py-0.5 rounded-md border text-xs font-mono font-medium whitespace-nowrap tabular-nums ${row.tone}`}
                    >
                      {row.severity}/10 · {row.band}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
