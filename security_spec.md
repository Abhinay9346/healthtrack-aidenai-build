# HealthTrack Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Strict Patient Isolation (Read & List)**: A `symptomLogs/{logId}` document can only be read (`get`) or queried (`list`) by an authenticated, email-verified user whose `request.auth.uid` strictly equals `resource.data.patientId`.
2. **Strict Ownership on Create**: A user can only create a `symptomLogs/{logId}` document where `request.resource.data.patientId == request.auth.uid` and `request.resource.data.id == logId`.
3. **Schema & Volumetric Integrity**: Every `symptomLogs` document must contain exactly `['id', 'patientId', 'description', 'severity', 'timestamp', 'createdAt']` — no extra or shadow fields are permitted.
4. **Domain Value Bounds**:
   - `id` and `patientId` must match `^[a-zA-Z0-9_\-]+$` and be 1–128 characters.
   - `description` must be a non-empty string (1–1000 chars) containing at least one non-whitespace character.
   - `severity` must be an integer (`is int`) between `1` and `10` inclusive (floats, strings, `0`, and `11` are rejected).
   - `timestamp` must be a native Firestore `timestamp`.
   - `createdAt` must equal the server-evaluated `request.time`.
5. **Audit Immutability**: Once recorded, symptom logs cannot be modified (`update`) or deleted (`delete`) directly by clients.
6. **Global Default Deny**: Any path not explicitly matched is denied for all reads and writes.

## 2. The "Dirty Dozen" Adversarial Payloads

Every payload below MUST evaluate to `PERMISSION_DENIED`:

1. **Unauthenticated Read**: `GET /symptomLogs/log-1` with `request.auth == null`.
2. **Cross-Patient Read (IDOR)**: `GET /symptomLogs/log-victim` where `resource.data.patientId == "patient-B"` by user `"patient-A"`.
3. **Unscoped List Scraping**: `LIST /symptomLogs` without a `where("patientId", "==", uid)` filter (or querying another patient's ID).
4. **Cross-Patient Impersonation Create**: `CREATE /symptomLogs/log-2` with `patientId: "patient-B"` by user `"patient-A"`.
5. **Unverified Email Spoof**: `CREATE /symptomLogs/log-3` where `request.auth.token.email_verified == false`.
6. **Shadow Field Injection**: `CREATE /symptomLogs/log-4` including all valid fields plus `"isVerified": true` or `"role": "admin"`.
7. **Empty / Whitespace Description**: `CREATE /symptomLogs/log-5` with `description: "   \n\t  "`.
8. **Oversized Payload (Denial of Wallet)**: `CREATE /symptomLogs/log-6` with `description` of length `1001` characters.
9. **Severity Out of Bounds (Low / High)**: `CREATE /symptomLogs/log-7` with `severity: 0` or `severity: 11`.
10. **Non-Integer Severity (Decimal Poisoning)**: `CREATE /symptomLogs/log-8` with `severity: 5.5` (float instead of int).
11. **Backdated/Spoofed Server Timestamp**: `CREATE /symptomLogs/log-9` where `createdAt != request.time`.
12. **Document ID Poisoning / Mismatch**: `CREATE /symptomLogs/bad$id/..` or `docId != data.id`, plus any `UPDATE` or `DELETE` attempt on an existing `symptomLogs/{logId}` document.
