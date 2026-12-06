# HealthTrack Security Audit & Production Readiness Assessment

This document records the security architecture, implemented safeguards, verified controls, dependency review, known limitations, and manual pre-production verification steps for **HealthTrack**.

---

## 1. Threat Model & Trust Boundaries

| Boundary | Untrusted Input | Authoritative Enforcement |
| :--- | :--- | :--- |
| Browser → Express API (`/api/*`) | Headers, `:patientId` URL param, JSON body, client clock | `verifyIdToken()` cryptographic check, `uid === patientId`, Zod strict schema validation, IP & UID sliding-window rate limits, two-layer duplicate guard |
| Express API → Cloud Firestore REST v1 | User Bearer ID token + structured commit/query payloads | Deployed `firestore.rules` enforcing `request.auth.uid == patientId`, `email_verified == true`, field allowlist (`hasAll`/`hasOnly`), integer severity `1..10`, `createdAt == request.time`, append-only writes |
| Static Assets (`dist/`) vs. Server Code (`build/server.mjs`) | Arbitrary HTTP `GET` requests | Server bundle compiled into `/build/server.mjs` outside `/dist`; `express.static` serves `/dist` only |

---

## 2. Authentication & Patient Isolation

- **Cryptographic Token Verification (`server/auth.ts`)**:
  - Uses `firebase-admin/auth`'s `getAuth(app).verifyIdToken(token)` to verify RS256 signatures, project audience (`augmented-sign-n8chg`), issuer, and expiration against Google's public x509 certificates.
  - Rejects missing tokens (`401 AUTH_MISSING`), expired tokens (`401 AUTH_EXPIRED`), malformed/invalid tokens (`401 AUTH_INVALID`), and unverified email accounts (`403 EMAIL_UNVERIFIED`).
- **Zero-Trust Patient Isolation (`server/routes/symptoms.ts`)**:
  - Validates `:patientId` against `^[a-zA-Z0-9_-]{1,128}$` before querying.
  - Requires `decodedToken.uid === patientId` (`403 PATIENT_ISOLATION_VIOLATION`); client-supplied `patientId` is never trusted without matching token ownership.
- **No Production Auth Backdoors (`src/context/AuthContext.tsx`)**:
  - Removed the previous `window.__E2E_AUTH_USER__` development override completely. Authentication flows exclusively through Firebase `onAuthStateChanged` and `signInWithPopup(GoogleAuthProvider)`.
- **Token Revocation Limitation (`checkRevoked: false`)**:
  - `verifyIdToken(token)` intentionally does **not** pass `checkRevoked: true` because checking revocation metadata calls the Firebase Auth Identity Toolkit lookup endpoint, which requires `roles/firebaseauth.viewer` IAM permissions that are unavailable on Starter Tier / keyless environments.
  - **Residual Risk**: A revoked or disabled account's already-issued ID token remains accepted until its 1-hour JWT expiration (`exp`).
  - **Production Mitigation**: When deploying to a full GCP/Firebase project with a dedicated runtime service account granted `roles/firebaseauth.viewer`, enable `verifyIdToken(token, true)` and handle `auth/id-token-revoked`.

---

## 3. Cloud Firestore Security Rules (`firestore.rules`)

- **Deployment & Live Probe Status**:
  - `firestore.rules` is deployed to project `augmented-sign-n8chg`, database `ai-studio-8f73650d-aecf-4b5d-9ced-6b18b7534204`, and passes `npm run lint:rules` (`@firebase/eslint-plugin-security-rules`) with `0` errors. No rule modifications were made or deployed during QA.
  - A live unauthenticated HTTP probe (`GET .../databases/ai-studio-8f73650d-aecf-4b5d-9ced-6b18b7534204/documents/symptomLogs`) returned **`403 PERMISSION_DENIED`**, confirming active default-deny enforcement on the live provisioned database.
- **Core Invariants (`firestore.rules`)**:
  - Default-deny catch-all (`match /{document=**} { allow read, write: if false; }`).
  - Authenticated + verified-email-only access (`isVerified()`).
  - Strict owner isolation on `get`, `list`, and `create` (`existing().patientId == request.auth.uid` / `incoming().patientId == request.auth.uid`).
  - Append-only clinical integrity (`allow update: if false; allow delete: if false;`).
  - Strict field allowlist (`hasAll` + `hasOnly` of `id`, `patientId`, `description`, `severity`, `timestamp`, `createdAt`).
  - Type & domain constraints: `isValidId(logId)` & `data.id == docId`, `description` string 1–1000 non-whitespace chars, `severity is int && 1..10`, `timestamp is timestamp` (future-timestamp > +5m guard enforced by Zod in `src/shared/validation.ts`), `createdAt is timestamp && createdAt == request.time`.
- **Emulator Test Suite (`tests/firestore.rules.emulator.test.ts` + `firebase.json`) — EXECUTED & PASSED (6/6)**:
  - Executed via `npm run test:rules:emulator` against `cloud-firestore-emulator-v1.22.0.jar` on Eclipse Temurin OpenJDK `21.0.13.1`.
  - Verified legitimate owner `create`, `get`, and scoped `list`, plus denial of: unauthenticated reads/lists/writes, unverified email accounts, cross-patient `get`/`list`/unscoped `list`/spoofed `patientId`, empty/whitespace/>1000 descriptions, invalid severities (`0`, `11`, `5.5`, `"5"`), shadow field injection (`isAdmin`), spoofed/string `createdAt`, invalid `timestamp` types (string/number/`null`), missing required fields, mismatched or invalid doc IDs, owner & cross-patient `update`/`delete`, and default-deny on unknown collections.

---

## 4. API Abuse Controls, Rate Limiting & Duplicate Protection

- **HTTP Security Headers (`server/app.ts`)**:
  - Disables `X-Powered-By`.
  - Sets `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` on all responses (`X-Frame-Options` is intentionally omitted to remain compatible with iframe preview hosting).
  - Sets `Cache-Control: no-store` on all `/api/*` responses (verified live against `build/server.mjs`) to prevent browser or proxy caching of patient health data.
  - Restricts JSON body size to `16kb` to prevent payload DoS.
- **Rate Limiting (`server/rateLimit.ts`, `server/app.ts`, `server/routes/symptoms.ts`)**:
  - Global IP sliding window: `120 requests / 60s` per client IP on `/api/*` (`/api/health` exempt).
  - Authenticated UID read limit: `60 requests / 60s` on `GET /api/patients/:patientId/symptoms`.
  - Authenticated UID write limit: `30 requests / 60s` on `POST /api/patients/:patientId/symptoms`.
  - Emits `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`, and `Retry-After` on `429 RATE_LIMIT_EXCEEDED`.
  - *Scaling note*: Current store is in-memory per Node.js instance; migrate to Redis/Memorystore for multi-replica deployments.
- **Two-Layer Duplicate Submission Guard (`server/idempotency.ts`)**:
  1. Explicit `X-Idempotency-Key` (5-minute TTL): replays return `200` with `duplicate: true`; concurrent in-flight keys return `409 DUPLICATE_IN_FLIGHT`.
  2. Automatic payload fingerprint (10-second burst TTL) when `X-Idempotency-Key` is omitted: hashes normalized `(patientId, description, severity, explicitTimestamp)` with SHA-256 and returns `409 DUPLICATE_SUBMISSION` on accidental rapid double-posts.

---

## 5. Timezone & Data Integrity Controls

- **Local-to-UTC Timestamp Conversion (`src/shared/validation.ts`, `src/components/SymptomForm.tsx`)**:
  - `<input type="datetime-local">` values represent browser wall-clock time without a timezone offset. Previously, appending `Z` could shift recorded symptom times by the user's UTC offset.
  - Fixed via `formatLocalDateTimeInput(date)` and `localDateTimeInputToUtcIso(localValue)`, which explicitly parse local wall-clock components and emit canonical UTC ISO 8601 (`toISOString()`), displaying a live UTC preview in the form before submission.
- **Complete Paginated History (`server/firestoreRepository.ts`)**:
  - Replaced single-query `limit: 500` with Firestore REST v1 cursor pagination (`orderBy __name__ ASC` + `startAt` reference cursor) so patients with >500 logs never experience silent history truncation or distorted 30-day averages.
  - Exceeding the configured safety ceiling (`maxPages = 100`, 50,000 docs) throws an explicit `500 PAGINATION_LIMIT_EXCEEDED` instead of silently truncating.

---

## 6. Secrets Hygiene & Dependency Review

- **Secrets Hygiene**:
  - `.env*` is excluded via `.gitignore` (only `.env.example` with placeholders exists in the workspace).
  - Static scan confirmed zero private keys, service account JSON files, `dangerouslySetInnerHTML`, `eval()`, or auth bypass hooks (`__E2E_AUTH_USER__`) anywhere in `src/` or `server/`.
  - `firebase-applet-config.json` contains only public Firebase Web SDK configuration values (no private keys or OAuth client secrets).
  - `src/lib/firebase.ts` retains `testConnection()` and `handleFirestoreError()` as required by the Firebase client integration contract; neither exposes secrets.
- **Dependency Hygiene (`package.json`)**:
  - Build/lint/test tooling (`vite`, `esbuild`, `eslint`, `@tailwindcss/vite`, `@vitejs/plugin-react`, `@firebase/eslint-plugin-security-rules`, `@firebase/rules-unit-testing`, Testing Library, `jsdom`, `@google/genai`) are isolated in `devDependencies`.
  - **Transitive Advisory Notice (`@grpc/grpc-js`)**: `firebase@13.4.0` and `firebase-admin@14.5.1` transitively pull `@grpc/grpc-js@1.9.16, 1.14.7`, carrying upstream advisories (`GHSA-m9gg-hp2v-232j`, `GHSA-f596-whhp-79r4`).
    - *Exposure Assessment*: HealthTrack's server does **not** use the gRPC Firestore client; all Firestore operations use HTTPS REST v1 via native `fetch` (`server/firestoreRepository.ts`), and `firebase-admin` is used solely for local JWT verification (`verifyIdToken()`).
    - *Recommendation*: Upgrade `firebase` / `firebase-admin` as soon as upstream releases bump `@grpc/grpc-js` to a patched minor without breaking Node 22 / Firebase SDK compatibility.

---

## 7. Remaining Manual Pre-Production Verification Checklist

All automated tests (36/36 main suite + 6/6 Firestore Emulator adversarial rules) and Node 22 production startup checks have been executed and passed. Only interactive human-authenticated OAuth verification remains:

1. **Verify Firebase Console Authorized Domains**:
   - Confirm production domain(s) and `localhost` are listed under **Firebase Console → Authentication → Settings → Authorized domains** for project `augmented-sign-n8chg`.
2. **Verify Live Google Sign-In & Cloud Firestore E2E (Synthetic Data Only)**:
   - Open the running app (`npm run build && NODE_ENV=production npm start` or the hosted preview URL), sign in with a test Google account, click **"Seed 6 Synthetic Demo Logs"**, reload the page to confirm persistence from Cloud Firestore (`ai-studio-8f73650d-aecf-4b5d-9ced-6b18b7534204`), confirm ascending sort and 30-day averages, and verify cross-patient `GET /api/patients/other-uid/symptoms` returns `403 PATIENT_ISOLATION_VIOLATION`.
3. **Optional Enterprise Hardening**:
   - Configure a dedicated GCP service account with `roles/firebaseauth.viewer` and switch `verifyIdToken(token)` to `verifyIdToken(token, true)` for immediate revocation enforcement.
   - Replace in-memory `SlidingWindowRateLimiter` and `IdempotencyStore` with a shared Redis store when scaling beyond 1 Node.js instance.
