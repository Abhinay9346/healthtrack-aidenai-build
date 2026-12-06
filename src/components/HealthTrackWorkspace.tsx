import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Database, Menu, RefreshCw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  buildSyntheticPayloads,
  computeDailyAverageSeries,
  computeSummaryMetrics,
  getSeverityMeta,
  sortSymptomsAscending,
} from '../shared/analytics';
import type { CreateSymptomPayload, PatientUser, SymptomLog } from '../shared/types';
import { ApiClientError, createPatientSymptom, fetchPatientSymptoms, type TokenProvider } from '../lib/api';
import {
  CLINICAL_EASE,
  ScrollProgressBar,
  ScrollReveal,
  supportsScrollObserver,
} from './MotionPrimitives';
import { Sidebar, type NavSection } from './Sidebar';
import { SummaryCards } from './SummaryCards';
import { SeverityChart } from './SeverityChart';
import { SymptomForm } from './SymptomForm';
import { SymptomHistoryTable } from './SymptomHistoryTable';

interface HealthTrackWorkspaceProps {
  user: PatientUser;
  getIdToken: TokenProvider;
  onSignOut: () => Promise<void>;
  onReauthenticate: () => Promise<void>;
}

const SECTION_TITLES: Record<NavSection, { title: string; subtitle: string }> = {
  overview: {
    title: 'Patient Overview',
    subtitle: 'Monitor your 30-day symptom trajectory and log daily entries in UTC.',
  },
  log: {
    title: 'Log Symptom',
    subtitle: 'Record a new validated symptom description and 1–10 severity rating.',
  },
  history: {
    title: 'Symptom History',
    subtitle: 'Complete chronological log sorted ascending with newest entries at the bottom.',
  },
  analytics: {
    title: '30-Day Analytics',
    subtitle: 'Daily average severity trends and clinical severity distribution from stored records.',
  },
};

export function HealthTrackWorkspace({
  user,
  getIdToken,
  onSignOut,
  onReauthenticate,
}: HealthTrackWorkspaceProps) {
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [logs, setLogs] = useState<SymptomLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [authExpiredBanner, setAuthExpiredBanner] = useState(false);

  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleSelectSection = useCallback((section: NavSection) => {
    setActiveSection(section);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadSymptoms = useCallback(
    async (isManualRefresh: boolean = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);
      setAuthExpiredBanner(false);

      try {
        const fetched = await fetchPatientSymptoms(user.uid, getIdToken);
        setLogs(sortSymptomsAscending(fetched));
      } catch (err) {
        if (err instanceof ApiClientError) {
          setLoadError(err.message);
          if (err.isAuthExpired) {
            setAuthExpiredBanner(true);
          }
        } else {
          setLoadError('Unable to load symptom logs. Please try refreshing.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user.uid, getIdToken],
  );

  useEffect(() => {
    void loadSymptoms(false);
  }, [loadSymptoms]);

  const handleSubmitSymptom = useCallback(
    async (payload: CreateSymptomPayload, idempotencyKey: string) => {
      try {
        const { record, duplicate } = await createPatientSymptom(
          user.uid,
          payload,
          getIdToken,
          idempotencyKey,
        );

        setLogs((prev) => {
          const exists = prev.some((item) => item.id === record.id);
          const next = exists ? prev : [...prev, record];
          return sortSymptomsAscending(next);
        });

        setAuthExpiredBanner(false);
        if (duplicate) {
          showToast('success', 'Duplicate submission prevented; existing symptom record retained.');
        }
        return { ok: true };
      } catch (err) {
        if (err instanceof ApiClientError) {
          if (err.isAuthExpired) {
            setAuthExpiredBanner(true);
          }
          return {
            ok: false,
            error: err.message,
            isAuthExpired: err.isAuthExpired,
          };
        }
        return {
          ok: false,
          error: 'An unexpected error occurred while saving your symptom entry.',
        };
      }
    },
    [user.uid, getIdToken, showToast],
  );

  const handleSeedDemoLogs = useCallback(async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      const syntheticPayloads = buildSyntheticPayloads(new Date());
      const createdRecords: SymptomLog[] = [];

      for (let i = 0; i < syntheticPayloads.length; i++) {
        const payload = syntheticPayloads[i];
        const key = `seed_${user.uid.slice(0, 12)}_${Date.now()}_${i}`;
        const { record } = await createPatientSymptom(user.uid, payload, getIdToken, key);
        createdRecords.push(record);
      }

      setLogs((prev) => {
        const byId = new Map(prev.map((item) => [item.id, item]));
        for (const item of createdRecords) {
          byId.set(item.id, item);
        }
        return sortSymptomsAscending(Array.from(byId.values()));
      });

      showToast('success', `Seeded ${createdRecords.length} synthetic demo symptom logs into Cloud Firestore.`);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Failed to seed synthetic demo records.';
      showToast('error', msg);
    } finally {
      setSeeding(false);
    }
  }, [seeding, user.uid, getIdToken, showToast]);

  const summaryMetrics = useMemo(() => computeSummaryMetrics(logs), [logs]);
  const dailySeries = useMemo(() => computeDailyAverageSeries(logs, new Date(), 30), [logs]);

  const severityDistribution = useMemo(() => {
    const counts = { mild: 0, moderate: 0, severe: 0, critical: 0 };
    for (const log of logs) {
      const { band } = getSeverityMeta(log.severity);
      counts[band] += 1;
    }
    return [
      { band: 'Mild (1–3)', count: counts.mild, barClass: 'bg-emerald-600' },
      { band: 'Moderate (4–6)', count: counts.moderate, barClass: 'bg-amber-500' },
      { band: 'Severe (7–8)', count: counts.severe, barClass: 'bg-orange-600' },
      { band: 'Critical (9–10)', count: counts.critical, barClass: 'bg-rose-600' },
    ];
  }, [logs]);

  const sectionMeta = SECTION_TITLES[activeSection];
  const canScrollAnimate = supportsScrollObserver();

  return (
    <div className="min-h-screen bg-[#F7F9FC] flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        user={user}
        totalLogs={logs.length}
        onSignOut={() => void onSignOut()}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Translucent Dashboard Header */}
        <header className="sticky top-0 z-20 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <p className="text-xs text-slate-500 truncate">
                  HealthTrack / <span className="text-slate-800 font-medium">{sectionMeta.title}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {logs.length === 0 && !loading && (
                <motion.button
                  type="button"
                  onClick={() => void handleSeedDemoLogs()}
                  disabled={seeding}
                  whileTap={{ scale: 0.97 }}
                  transition={{ duration: 0.14, ease: CLINICAL_EASE }}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Database className="w-3.5 h-3.5" aria-hidden="true" />
                  {seeding ? 'Seeding...' : 'Seed Demo Data'}
                </motion.button>
              )}
              <motion.button
                type="button"
                onClick={() => void loadSymptoms(true)}
                disabled={refreshing || loading}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.14, ease: CLINICAL_EASE }}
                aria-label="Refresh symptom records"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-slate-500 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">{refreshing ? 'Syncing...' : 'Refresh'}</span>
              </motion.button>
            </div>
          </div>
          <ScrollProgressBar />
        </header>

        {/* Main Viewport */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {/* Page Heading + Patient Identity Strip */}
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {sectionMeta.title}
              </h1>
              <p className="mt-1 text-sm text-slate-600">{sectionMeta.subtitle}</p>
            </div>
            <div className="text-xs text-slate-500 flex items-center gap-2 whitespace-nowrap">
              <span>Patient: {user.displayName || user.email || 'Authenticated User'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">UTC</span>
            </div>
          </div>

          {/* Auth Expired Alert */}
          <AnimatePresence initial={false}>
            {authExpiredBanner && (
              <motion.div
                key="auth-expired-banner"
                role="alert"
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24, ease: CLINICAL_EASE }}
                className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                  <span>
                    Your Firebase authentication token has expired. Sign in again to continue reading
                    and recording symptoms.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void onReauthenticate()}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-amber-800 hover:bg-amber-900 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  Re-authenticate
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Global Toast Notification */}
          <AnimatePresence initial={false}>
            {toast && (
              <motion.div
                key={`toast-${toast.message}`}
                role={toast.type === 'error' ? 'alert' : 'status'}
                aria-live="polite"
                initial={{ opacity: 0, y: -10, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.99 }}
                transition={{ duration: 0.24, ease: CLINICAL_EASE }}
                className={`p-3.5 rounded-xl border text-sm flex items-center justify-between gap-3 shadow-xs ${
                  toast.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {toast.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-700" aria-hidden="true" />
                  )}
                  <span>{toast.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  className="text-xs font-medium underline opacity-80 hover:opacity-100 cursor-pointer"
                >
                  Dismiss
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Animated Section Views */}
          <AnimatePresence mode="wait">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: CLINICAL_EASE }}
              className="space-y-6"
            >
              {activeSection === 'overview' && (
                <>
                  <SummaryCards metrics={summaryMetrics} loading={loading} />

                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
                    <ScrollReveal className="xl:col-span-7 flex flex-col" delay={0.04}>
                      <SeverityChart data={dailySeries} loading={loading} />
                    </ScrollReveal>
                    <ScrollReveal className="xl:col-span-5 flex flex-col" delay={0.09}>
                      <SymptomForm
                        onSubmit={handleSubmitSymptom}
                        onReauthenticate={() => void onReauthenticate()}
                      />
                    </ScrollReveal>
                  </div>

                  <ScrollReveal delay={0.06}>
                    <SymptomHistoryTable
                      logs={logs}
                      loading={loading}
                      error={loadError}
                      seeding={seeding}
                      onRetry={() => void loadSymptoms(true)}
                      onSeedDemo={() => void handleSeedDemoLogs()}
                      onFocusForm={() => handleSelectSection('log')}
                    />
                  </ScrollReveal>
                </>
              )}

              {activeSection === 'log' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7">
                    <SymptomForm
                      onSubmit={handleSubmitSymptom}
                      onReauthenticate={() => void onReauthenticate()}
                    />
                  </div>
                  <ScrollReveal delay={0.08} className="lg:col-span-5">
                    <aside className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <h2 className="text-base font-semibold text-slate-900">
                        Clinical Severity Scale Guide
                      </h2>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Consistent self-rating improves 30-day trend accuracy. Select the whole number
                        that best reflects symptom intensity at the recorded UTC time.
                      </p>
                      <dl className="divide-y divide-slate-100 text-xs">
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="font-semibold text-emerald-800 whitespace-nowrap">1–3 · Mild</dt>
                          <dd className="text-slate-600 text-right">
                            Noticeable, minimal impact on routine tasks
                          </dd>
                        </div>
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="font-semibold text-amber-800 whitespace-nowrap">4–6 · Moderate</dt>
                          <dd className="text-slate-600 text-right">
                            Persistent discomfort requiring rest or relief
                          </dd>
                        </div>
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="font-semibold text-orange-800 whitespace-nowrap">7–8 · Severe</dt>
                          <dd className="text-slate-600 text-right">
                            Significantly limits concentration or daily activity
                          </dd>
                        </div>
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="font-semibold text-rose-800 whitespace-nowrap">9–10 · Critical</dt>
                          <dd className="text-slate-600 text-right">
                            Intense acute symptoms; seek prompt clinical care
                          </dd>
                        </div>
                      </dl>
                    </aside>
                  </ScrollReveal>
                </div>
              )}

              {activeSection === 'history' && (
                <>
                  <SummaryCards metrics={summaryMetrics} loading={loading} />
                  <ScrollReveal delay={0.05}>
                    <SymptomHistoryTable
                      logs={logs}
                      loading={loading}
                      error={loadError}
                      seeding={seeding}
                      onRetry={() => void loadSymptoms(true)}
                      onSeedDemo={() => void handleSeedDemoLogs()}
                      onFocusForm={() => handleSelectSection('log')}
                    />
                  </ScrollReveal>
                </>
              )}

              {activeSection === 'analytics' && (
                <>
                  <SummaryCards metrics={summaryMetrics} loading={loading} />
                  <ScrollReveal delay={0.04}>
                    <SeverityChart data={dailySeries} loading={loading} expanded />
                  </ScrollReveal>

                  <ScrollReveal delay={0.08}>
                    <section
                      aria-label="Severity band distribution"
                      className="bg-white border border-slate-200 rounded-xl p-6"
                    >
                      <h2 className="text-base font-semibold text-slate-900">
                        Severity Band Breakdown
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Distribution computed directly from all {logs.length} persisted symptom logs
                      </p>

                      <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {severityDistribution.map((row, idx) => {
                          const pct = logs.length > 0 ? Math.round((row.count / logs.length) * 100) : 0;
                          return (
                            <div
                              key={row.band}
                              className="p-4 rounded-lg bg-slate-50/80 border border-slate-200/80 transition-colors duration-200 hover:bg-white hover:border-slate-300/80"
                            >
                              <p className="text-xs font-medium text-slate-600">{row.band}</p>
                              <div className="mt-2 flex items-baseline justify-between">
                                <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                                  {row.count}
                                </span>
                                <span className="font-mono text-xs text-slate-500 tabular-nums">
                                  {pct}%
                                </span>
                              </div>
                              <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                                {canScrollAnimate ? (
                                  <motion.div
                                    initial={{ scaleX: 0 }}
                                    whileInView={{ scaleX: pct / 100 }}
                                    viewport={{ once: true, amount: 0.4 }}
                                    transition={{
                                      duration: 0.6,
                                      delay: 0.08 + idx * 0.06,
                                      ease: CLINICAL_EASE,
                                    }}
                                    className={`h-full w-full origin-left rounded-full ${row.barClass}`}
                                  />
                                ) : (
                                  <div
                                    className={`h-full rounded-full ${row.barClass}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  </ScrollReveal>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
