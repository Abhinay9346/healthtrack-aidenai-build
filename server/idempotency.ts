import crypto from 'node:crypto';
import type { SymptomLog } from '../src/shared/types';

interface StoredEntry {
  record: SymptomLog;
  expiresAt: number;
}

export interface IdempotencyStoreOptions {
  /** TTL for explicit X-Idempotency-Key deduplication (default 5 minutes). */
  keyTtlMs?: number;
  /** Short burst deduplication window when clients omit X-Idempotency-Key (default 10 seconds). */
  fingerprintTtlMs?: number;
  now?: () => number;
}

/**
 * Builds a deterministic server-side fingerprint for burst duplicate protection
 * when callers do not supply an X-Idempotency-Key header.
 */
export function buildSubmissionFingerprint(input: {
  patientId: string;
  description: string;
  severity: number;
  explicitTimestamp?: string;
}): string {
  const normalizedDescription = input.description.trim().replace(/\s+/g, ' ').toLowerCase();
  const payload = JSON.stringify([
    input.patientId,
    normalizedDescription,
    input.severity,
    input.explicitTimestamp ?? '',
  ]);
  const digest = crypto.createHash('sha256').update(payload).digest('hex').slice(0, 32);
  return `fp:${input.patientId}:${digest}`;
}

/**
 * Prevents accidental duplicate symptom submissions via:
 * 1. Explicit `X-Idempotency-Key` header (5-minute TTL, returns original record on retry).
 * 2. Short-window content-fingerprint burst guard (10-second TTL) when `X-Idempotency-Key`
 *    is omitted, blocking rapid double-submits without blocking distinct symptoms or later re-logs.
 */
export class IdempotencyStore {
  private readonly completedKeys = new Map<string, StoredEntry>();
  private readonly completedFingerprints = new Map<string, StoredEntry>();
  private readonly inFlight = new Set<string>();
  private readonly keyTtlMs: number;
  private readonly fingerprintTtlMs: number;
  private readonly nowFn: () => number;

  constructor(options: IdempotencyStoreOptions | number = {}) {
    if (typeof options === 'number') {
      this.keyTtlMs = options;
      this.fingerprintTtlMs = 10_000;
      this.nowFn = () => Date.now();
    } else {
      this.keyTtlMs = options.keyTtlMs ?? 5 * 60 * 1000;
      this.fingerprintTtlMs = options.fingerprintTtlMs ?? 10_000;
      this.nowFn = options.now ?? (() => Date.now());
    }
  }

  private prune(store: Map<string, StoredEntry>, now: number): void {
    if (store.size < 200) return;
    for (const [key, entry] of store.entries()) {
      if (entry.expiresAt <= now) {
        store.delete(key);
      }
    }
  }

  getCompleted(compositeKey: string): SymptomLog | null {
    const now = this.nowFn();
    const entry = this.completedKeys.get(compositeKey);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.completedKeys.delete(compositeKey);
      return null;
    }
    return entry.record;
  }

  getRecentFingerprint(fingerprintKey: string): SymptomLog | null {
    const now = this.nowFn();
    const entry = this.completedFingerprints.get(fingerprintKey);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.completedFingerprints.delete(fingerprintKey);
      return null;
    }
    return entry.record;
  }

  beginInFlight(lockKey: string): boolean {
    if (this.inFlight.has(lockKey)) {
      return false;
    }
    this.inFlight.add(lockKey);
    return true;
  }

  finishInFlight(lockKey: string, record?: SymptomLog, mode: 'key' | 'fingerprint' = 'key'): void {
    this.inFlight.delete(lockKey);
    if (record) {
      const now = this.nowFn();
      if (mode === 'key') {
        this.prune(this.completedKeys, now);
        this.completedKeys.set(lockKey, {
          record,
          expiresAt: now + this.keyTtlMs,
        });
      } else {
        this.prune(this.completedFingerprints, now);
        this.completedFingerprints.set(lockKey, {
          record,
          expiresAt: now + this.fingerprintTtlMs,
        });
      }
    }
  }
}
