import { z } from 'zod';

// Synced verbatim with firebase-blueprint.json and firestore.rules
export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const ID_MAX_LENGTH = 128;
export const DESCRIPTION_MIN_LENGTH = 1;
export const DESCRIPTION_MAX_LENGTH = 1000;
export const SEVERITY_MIN = 1;
export const SEVERITY_MAX = 10;

export const patientIdSchema = z
  .string()
  .min(1, 'Patient ID is required.')
  .max(ID_MAX_LENGTH, `Patient ID must be at most ${ID_MAX_LENGTH} characters.`)
  .regex(ID_PATTERN, 'Patient ID contains invalid characters.');

/**
 * Validates and normalizes an ISO 8601 timestamp string to canonical UTC ISO format.
 * Rejects unparseable strings, impossible calendar dates (e.g., Feb 30), and extreme outliers.
 */
export function parseUtcTimestamp(raw: string): { ok: true; iso: string } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, message: 'Timestamp cannot be empty.' };
  }

  // Require explicit ISO 8601 date-time structure with timezone offset or Z suffix
  const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;
  if (!isoPattern.test(trimmed)) {
    return {
      ok: false,
      message: 'Timestamp must be a valid ISO 8601 UTC date-time (e.g., 2026-12-05T14:30:00.000Z).',
    };
  }

  // Verify calendar date components did not silently roll over (e.g., 2026-02-30 -> March 2)
  const [datePart] = trimmed.split('T');
  const [yearStr, monthStr, dayStr] = datePart.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { ok: false, message: 'Timestamp contains an invalid calendar date.' };
  }

  const checkDate = new Date(Date.UTC(year, month - 1, day));
  if (
    checkDate.getUTCFullYear() !== year ||
    checkDate.getUTCMonth() !== month - 1 ||
    checkDate.getUTCDate() !== day
  ) {
    return { ok: false, message: 'Timestamp contains a non-existent calendar date.' };
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, message: 'Timestamp is not a valid date.' };
  }

  // Reject dates far in the future (> 5 minutes clock skew) or before 2000-01-01
  const minEpoch = Date.UTC(2000, 0, 1);
  const maxEpoch = Date.now() + 5 * 60 * 1000;
  if (parsed.getTime() < minEpoch) {
    return { ok: false, message: 'Timestamp cannot be earlier than year 2000.' };
  }
  if (parsed.getTime() > maxEpoch) {
    return { ok: false, message: 'Timestamp cannot be set in the future.' };
  }

  return { ok: true, iso: parsed.toISOString() };
}

/**
 * Formats a Date into the local YYYY-MM-DDTHH:mm string expected by <input type="datetime-local">.
 */
export function formatLocalDateTimeInput(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/**
 * Converts a browser <input type="datetime-local"> value (which represents local wall-clock time)
 * accurately into a canonical UTC ISO 8601 string without naively appending "Z".
 */
export function localDateTimeInputToUtcIso(
  localInput: string,
): { ok: true; iso: string } | { ok: false; message: string } {
  const trimmed = localInput.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (!match) {
    return { ok: false, message: 'Please select a valid local date and time.' };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hours = Number(match[4]);
  const minutes = Number(match[5]);
  const seconds = match[6] ? Number(match[6]) : 0;

  if (month < 1 || month > 12 || day < 1 || day > 31 || hours > 23 || minutes > 59 || seconds > 59) {
    return { ok: false, message: 'Date and time components are out of range.' };
  }

  const localDate = new Date(year, month - 1, day, hours, minutes, seconds, 0);
  if (
    Number.isNaN(localDate.getTime()) ||
    localDate.getFullYear() !== year ||
    localDate.getMonth() !== month - 1 ||
    localDate.getDate() !== day
  ) {
    return { ok: false, message: 'Selected calendar date does not exist.' };
  }

  return parseUtcTimestamp(localDate.toISOString());
}

export const createSymptomSchema = z
  .object({
    description: z
      .string({ error: 'Symptom description must be a string.' })
      .transform((val) => val.trim())
      .refine((val) => val.length >= DESCRIPTION_MIN_LENGTH, {
        message: 'Please enter a symptom description (whitespace-only entries are not allowed).',
      })
      .refine((val) => val.length <= DESCRIPTION_MAX_LENGTH, {
        message: `Symptom description must be ${DESCRIPTION_MAX_LENGTH} characters or fewer.`,
      }),
    severity: z
      .number({ error: 'Severity must be a whole number between 1 and 10.' })
      .refine((val) => Number.isFinite(val), {
        message: 'Severity must be a finite whole number between 1 and 10.',
      })
      .int({ message: 'Severity must be a whole integer (decimals are not allowed).' })
      .min(SEVERITY_MIN, { message: `Severity must be at least ${SEVERITY_MIN}.` })
      .max(SEVERITY_MAX, { message: `Severity cannot exceed ${SEVERITY_MAX}.` }),
    timestamp: z
      .string({ error: 'Timestamp must be an ISO 8601 string.' })
      .optional()
      .superRefine((val, ctx) => {
        if (val === undefined) return;
        const result = parseUtcTimestamp(val);
        if (!result.ok) {
          ctx.addIssue({
            code: 'custom',
            message: result.message,
          });
        }
      })
      .transform((val) => {
        if (val === undefined) return undefined;
        const result = parseUtcTimestamp(val);
        return result.ok ? result.iso : val;
      }),
  })
  .strict();

export type ValidatedCreateSymptom = z.infer<typeof createSymptomSchema>;

export interface FormValidationResult {
  valid: boolean;
  errors: {
    description?: string;
    severity?: string;
    timestamp?: string;
  };
  data?: ValidatedCreateSymptom;
}

export function validateSymptomFormInput(input: {
  description: string;
  severity: number | null;
  timestamp?: string;
}): FormValidationResult {
  const errors: FormValidationResult['errors'] = {};

  if (input.severity === null || input.severity === undefined) {
    errors.severity = 'Please select a severity rating from 1 to 10.';
  }

  const parsed = createSymptomSchema.safeParse({
    description: input.description,
    severity: input.severity,
    ...(input.timestamp !== undefined ? { timestamp: input.timestamp } : {}),
  });

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'description') as keyof FormValidationResult['errors'];
      if (!errors[key]) {
        errors[key] = issue.message;
      }
    }
    return { valid: false, errors };
  }

  return { valid: true, errors: {}, data: parsed.data };
}
