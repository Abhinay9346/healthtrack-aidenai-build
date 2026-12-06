export interface SymptomLog {
  id: string;
  patientId: string;
  description: string;
  severity: number;
  /** UTC ISO 8601 timestamp indicating when the symptom occurred */
  timestamp: string;
  /** UTC ISO 8601 server timestamp indicating when the record was created */
  createdAt: string;
}

export interface CreateSymptomPayload {
  description: string;
  severity: number;
  /** Optional UTC ISO 8601 timestamp; server defaults to current UTC time if omitted */
  timestamp?: string;
}

export interface ApiSuccessResponse<T> {
  data: T;
  meta?: {
    count?: number;
    patientId?: string;
    sort?: 'timestamp_asc';
    duplicate?: boolean;
  };
}

export interface ApiErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorResponse {
  error: string;
  code: string;
  details?: ApiErrorDetail[];
}

export interface DailySeverityPoint {
  /** UTC calendar date key YYYY-MM-DD */
  dateKey: string;
  /** Short human-readable label (e.g., "Nov 12") */
  label: string;
  /** Arithmetic mean of severity for entries on this UTC day, or null when no entries exist */
  averageSeverity: number | null;
  /** Number of entries recorded on this UTC day */
  entryCount: number;
  minSeverity: number | null;
  maxSeverity: number | null;
}

export interface SymptomSummaryMetrics {
  totalLogs: number;
  averageSeverity: number | null;
  latestEntry: SymptomLog | null;
  severeCount: number;
  activeDaysLast30: number;
}

export type SeverityBand = 'mild' | 'moderate' | 'severe' | 'critical';

export interface SeverityMeta {
  band: SeverityBand;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  dotClass: string;
}

export interface PatientUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  emailVerified: boolean;
}
