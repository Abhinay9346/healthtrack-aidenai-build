import { useId, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Clock, Send } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  DESCRIPTION_MAX_LENGTH,
  formatLocalDateTimeInput,
  localDateTimeInputToUtcIso,
  validateSymptomFormInput,
} from '../shared/validation';
import { getSeverityMeta } from '../shared/analytics';
import type { CreateSymptomPayload } from '../shared/types';
import { CLINICAL_EASE, CLINICAL_SPRING } from './MotionPrimitives';

interface SymptomFormProps {
  onSubmit: (
    payload: CreateSymptomPayload,
    idempotencyKey: string,
  ) => Promise<{ ok: boolean; error?: string; isAuthExpired?: boolean }>;
  onReauthenticate?: () => void;
}

const SEVERITY_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `key_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function SymptomForm({ onSubmit, onReauthenticate }: SymptomFormProps) {
  const descriptionId = useId();
  const timestampId = useId();
  const descriptionErrorId = `${descriptionId}-error`;
  const severityErrorId = `${descriptionId}-severity-error`;
  const timestampErrorId = `${timestampId}-error`;

  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<number>(4);
  const [useCustomTime, setUseCustomTime] = useState(false);
  const [customLocalDateTime, setCustomLocalDateTime] = useState(() => formatLocalDateTimeInput());
  const [idempotencyKey, setIdempotencyKey] = useState<string>(createIdempotencyKey);

  const [fieldErrors, setFieldErrors] = useState<{
    description?: string;
    severity?: string;
    timestamp?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [authExpired, setAuthExpired] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const severityMeta = getSeverityMeta(severity);
  const trimmedLen = description.trim().length;
  const customUtcPreview = useCustomTime ? localDateTimeInputToUtcIso(customLocalDateTime) : null;

  const handleDescriptionChange = (value: string) => {
    setDescription(value);
    setIdempotencyKey(createIdempotencyKey());
    if (fieldErrors.description) {
      setFieldErrors((prev) => ({ ...prev, description: undefined }));
    }
    if (submitError) setSubmitError(null);
    if (successMessage) setSuccessMessage(null);
  };

  const handleSeverityChange = (level: number) => {
    setSeverity(level);
    setIdempotencyKey(createIdempotencyKey());
    if (fieldErrors.severity) {
      setFieldErrors((prev) => ({ ...prev, severity: undefined }));
    }
    if (submitError) setSubmitError(null);
    if (successMessage) setSuccessMessage(null);
  };

  const handleToggleCustomTime = (enabled: boolean) => {
    setUseCustomTime(enabled);
    if (enabled) {
      setCustomLocalDateTime(formatLocalDateTimeInput());
    }
    setIdempotencyKey(createIdempotencyKey());
    setFieldErrors((prev) => ({ ...prev, timestamp: undefined }));
    if (successMessage) setSuccessMessage(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    // Prevent accidental duplicate submissions synchronously even before React state commits
    if (submittingRef.current || submitting) return;

    setSubmitError(null);
    setAuthExpired(false);
    setSuccessMessage(null);

    let isoTimestamp: string | undefined;
    if (useCustomTime) {
      const converted = localDateTimeInputToUtcIso(customLocalDateTime);
      if (!converted.ok) {
        setFieldErrors({ timestamp: converted.message });
        return;
      }
      isoTimestamp = converted.iso;
    }

    const validation = validateSymptomFormInput({
      description,
      severity,
      ...(isoTimestamp !== undefined ? { timestamp: isoTimestamp } : {}),
    });

    if (!validation.valid || !validation.data) {
      setFieldErrors(validation.errors);
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const result = await onSubmit(
        {
          description: validation.data.description,
          severity: validation.data.severity,
          ...(validation.data.timestamp ? { timestamp: validation.data.timestamp } : {}),
        },
        idempotencyKey,
      );

      if (result.ok) {
        setDescription('');
        setSeverity(4);
        setUseCustomTime(false);
        setIdempotencyKey(createIdempotencyKey());
        setSuccessMessage('Symptom entry recorded and synced to Cloud Firestore.');
      } else {
        setSubmitError(result.error || 'Failed to save symptom log. Please try again.');
        setAuthExpired(Boolean(result.isAuthExpired));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Log a new symptom"
      className="bg-white border border-slate-200 rounded-xl p-6 transition-colors duration-200 hover:border-slate-300/90"
    >
      <div className="pb-4 border-b border-slate-100">
        <h2 className="text-base font-semibold text-slate-900">Record Symptom Entry</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Describe your symptom clearly and select an integer severity score from 1 to 10.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
        {/* Description */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={descriptionId} className="block text-sm font-medium text-slate-800">
              Symptom description
            </label>
            <span
              className={`font-mono text-xs tabular-nums transition-colors ${
                trimmedLen > DESCRIPTION_MAX_LENGTH ? 'text-rose-600 font-medium' : 'text-slate-400'
              }`}
            >
              {trimmedLen} / {DESCRIPTION_MAX_LENGTH}
            </span>
          </div>
          <textarea
            id={descriptionId}
            name="description"
            rows={3}
            value={description}
            onChange={(e) => handleDescriptionChange(e.target.value)}
            disabled={submitting}
            placeholder="e.g., Persistent throbbing headache behind left eye with mild nausea after lunch"
            aria-invalid={Boolean(fieldErrors.description)}
            aria-describedby={fieldErrors.description ? descriptionErrorId : undefined}
            className={`mt-1.5 block w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-all duration-150 disabled:bg-slate-50 disabled:text-slate-500 ${
              fieldErrors.description
                ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-200'
                : 'border-slate-300 focus:border-blue-600 focus:ring-blue-100'
            }`}
          />
          <AnimatePresence initial={false}>
            {fieldErrors.description && (
              <motion.p
                key="desc-error"
                id={descriptionErrorId}
                role="alert"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: CLINICAL_EASE }}
                className="mt-1.5 text-xs text-rose-700 flex items-center gap-1.5"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.description}</span>
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* Severity Selector 1-10 */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span id={`${descriptionId}-severity-label`} className="text-sm font-medium text-slate-800">
              Severity level (1–10)
            </span>
            <span
              className={`px-2 py-0.5 rounded-md text-xs font-medium font-mono tabular-nums transition-colors duration-200 ${severityMeta.badgeClass}`}
            >
              {severity}/10 · {severityMeta.label}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-labelledby={`${descriptionId}-severity-label`}
            aria-describedby={fieldErrors.severity ? severityErrorId : undefined}
            className="mt-2 grid grid-cols-5 sm:grid-cols-10 gap-1.5"
          >
            {SEVERITY_LEVELS.map((level) => {
              const selected = severity === level;
              return (
                <motion.button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`Severity ${level} out of 10`}
                  disabled={submitting}
                  onClick={() => handleSeverityChange(level)}
                  whileHover={submitting ? undefined : { y: -1 }}
                  whileTap={submitting ? undefined : { scale: 0.95 }}
                  transition={{ duration: 0.14, ease: CLINICAL_EASE }}
                  className={`min-h-[44px] rounded-lg border font-mono text-sm font-semibold tabular-nums transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0F294A] cursor-pointer disabled:opacity-60 ${
                    selected
                      ? 'bg-[#0F294A] text-white border-[#0F294A] shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-blue-400 hover:bg-blue-50/50'
                  }`}
                >
                  {level}
                </motion.button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-slate-500 transition-colors">{severityMeta.description}</p>
          <AnimatePresence initial={false}>
            {fieldErrors.severity && (
              <motion.p
                key="sev-error"
                id={severityErrorId}
                role="alert"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: CLINICAL_EASE }}
                className="mt-1.5 text-xs text-rose-700 flex items-center gap-1.5"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.severity}</span>
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* Timestamp Mode */}
        <div className="pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              Timestamp (stored in UTC)
            </span>
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => handleToggleCustomTime(false)}
                className={`relative px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  !useCustomTime ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {!useCustomTime && (
                  <motion.span
                    layoutId={`timestamp-mode-pill-${timestampId}`}
                    transition={CLINICAL_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-md bg-white shadow-xs"
                  />
                )}
                <span className="relative z-10">Current time</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleCustomTime(true)}
                className={`relative px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  useCustomTime ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {useCustomTime && (
                  <motion.span
                    layoutId={`timestamp-mode-pill-${timestampId}`}
                    transition={CLINICAL_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-md bg-white shadow-xs"
                  />
                )}
                <span className="relative z-10">Custom time</span>
              </button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {useCustomTime && (
              <motion.div
                key="custom-time-picker"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: CLINICAL_EASE }}
                className="mt-2.5 space-y-1.5"
              >
                <label htmlFor={timestampId} className="sr-only">
                  Symptom occurrence local date and time
                </label>
                <input
                  id={timestampId}
                  type="datetime-local"
                  value={customLocalDateTime}
                  max={formatLocalDateTimeInput()}
                  disabled={submitting}
                  onChange={(e) => {
                    setCustomLocalDateTime(e.target.value);
                    setIdempotencyKey(createIdempotencyKey());
                    setFieldErrors((prev) => ({ ...prev, timestamp: undefined }));
                  }}
                  aria-invalid={Boolean(fieldErrors.timestamp)}
                  aria-describedby={fieldErrors.timestamp ? timestampErrorId : undefined}
                  className="block w-full sm:w-auto rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition-all duration-150"
                />
                {customUtcPreview?.ok && !fieldErrors.timestamp && (
                  <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                    Converted to UTC: {customUtcPreview.iso}
                  </p>
                )}
                {fieldErrors.timestamp && (
                  <p
                    id={timestampErrorId}
                    role="alert"
                    className="text-xs text-rose-700 flex items-center gap-1.5"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{fieldErrors.timestamp}</span>
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Feedback Banners */}
        <AnimatePresence initial={false}>
          {submitError && (
            <motion.div
              key="submit-error"
              role="alert"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: CLINICAL_EASE }}
              className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" aria-hidden="true" />
              <div className="flex-1">
                <p>{submitError}</p>
                {authExpired && onReauthenticate && (
                  <button
                    type="button"
                    onClick={onReauthenticate}
                    className="mt-2 px-3 py-1.5 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-md transition-colors cursor-pointer"
                  >
                    Sign in again
                  </button>
                )}
              </div>
            </motion.div>
          )}

          {successMessage && (
            <motion.div
              key="submit-success"
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: CLINICAL_EASE }}
              className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>{successMessage}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Submit Action */}
        <div className="pt-1 flex items-center justify-end gap-3">
          <motion.button
            type="submit"
            disabled={submitting}
            whileHover={submitting ? undefined : { y: -1 }}
            whileTap={submitting ? undefined : { scale: 0.985 }}
            transition={{ duration: 0.15, ease: CLINICAL_EASE }}
            className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F294A] cursor-pointer whitespace-nowrap shadow-xs"
          >
            {submitting ? (
              <>
                <span
                  className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"
                  aria-hidden="true"
                />
                Saving entry...
              </>
            ) : (
              <>
                <Send className="w-4 h-4" aria-hidden="true" />
                Save Symptom Entry
              </>
            )}
          </motion.button>
        </div>
      </form>
    </section>
  );
}
