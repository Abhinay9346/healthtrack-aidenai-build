# HealthTrack — Clinical Patient Symptom Tracking & Analytics

HealthTrack is a full-stack healthcare symptom tracking web application built for longitudinal patient self-reporting and 30-day severity analytics. Every symptom entry is validated with Zod, converted cleanly from local input to canonical UTC ISO 8601, isolated per authenticated Firebase user on both the Node.js server and Cloud Firestore, retrieved with complete cursor pagination (no 500-record silent truncation), and visualized with Recharts without inventing data on unrecorded days.

---

## 1. Architecture Overview

HealthTrack is built as a modular TypeScript full-stack application with a Vite React frontend (`dist/`) and an `esbuild`-bundled Node.js ESM Express server (`build/server.mjs`):

```text
├── server.ts                              # Express entry point (lazy Vite in dev, dist/ static in production)
├── build/                                 # Production server bundle output (gitignored; isolated from dist/)
│   └── server.mjs                         # Node 22-compatible ESM bundle built via esbuild
├── server/
│   ├── app.ts                             # Express app factory (security headers, IP rate limit, JSON parsing)
│   ├── auth.ts                            # Firebase Admin Auth verifyIdToken() + injectable verifier factory
│   ├── config.ts                          # Server-side Firebase config loader (firebase-applet-config.json / env)
│   ├── firestoreRepository.ts             # Paginated Cloud Firestore REST v1 adapter (REQUEST_TIME + __name__ cursor)
│   ├── idempotency.ts                     # Two-layer duplicate guard (X-Idempotency-Key + 10s payload fingerprint)
│   ├── rateLimit.ts                       # Sliding-window IP & authenticated-UID API rate limiter
│   └── routes/
│       └── symptoms.ts                    # GET & POST /api/patients/:patientId/symptoms
├── src/
│   ├── shared/
│   │   ├── types.ts                       # Shared domain, API, analytics, and patient TypeScript interfaces
│   │   ├── validation.ts                  # Zod schemas, strict UTC ISO 8601 validator, local-to-UTC helpers
│   │   └── analytics.ts                   # 30-day UTC daily average engine, ascending sorter, KPI calculators
│   ├── lib/
│   │   ├── firebase.ts                    # Firebase Client SDK init, startup testConnection(), error wrapper
│   │   └── api.ts                         # Typed fetch client with Bearer auth, 401 refresh retry, error typing
│   ├── context/
│   │   └── AuthContext.tsx                # Firebase Google Auth (signInWithPopup + onAuthStateChanged)
│   ├── components/
│   │   ├── BrandLogo.tsx                  # Vector HealthTrack brand mark & lockup
│   │   ├── BrandSplashScreen.tsx          # Animated startup splash synchronized with asset/auth load
│   │   ├── ErrorBoundary.tsx              # React error boundary for graceful recovery
│   │   ├── LandingHero.tsx                # Public landing hero typography & primary CTA
│   │   ├── LandingPreview.tsx             # Interactive 30-day trend, severity scale & timeline preview
│   │   ├── MotionPrimitives.tsx           # Scroll progress bar, reveal animations & easing tokens
│   │   ├── SignInView.tsx                 # Public landing page & Google sign-in entry flow
│   │   ├── Sidebar.tsx                    # Desktop rail & mobile drawer navigation + patient identity card
│   │   ├── SummaryCards.tsx               # Total Logs, Average Severity, and Latest Entry KPI cards
│   │   ├── SeverityChart.tsx              # Recharts 30-day daily average line chart (connectNulls={false})
│   │   ├── SymptomForm.tsx                # Validated entry form, 1–10 severity radio group, local->UTC picker
│   │   ├── SymptomHistoryTable.tsx        # Ascending chronological table (newest at bottom) + search/filter
│   │   └── HealthTrackWorkspace.tsx       # Top-level authenticated dashboard orchestrator
├── public/
│   └── favicon.svg                        # Brand vector favicon matching BrandLogo
├── scripts/
│   └── seed.ts                            # CLI synthetic demo seeder (6 unique UTC logs, zero real PHI)
├── tests/
│   ├── acceptance.aidenai.test.tsx        # Independent AidenAI acceptance suite (Req 1–6 end-to-end)
│   ├── api.test.ts                        # Express HTTP integration tests (auth, isolation, idempotency, rate limit)
│   ├── analytics.test.ts                  # Pure 30-day average, summary metric, and synthetic payload unit tests
│   ├── auth.test.ts                       # Direct FirebaseAuthVerifier & Bearer token extraction unit tests
│   ├── firestoreRepository.test.ts        # Direct Firestore REST payload, >500 pagination, and error mapping tests
│   ├── firestore.rules.test.ts            # Static Firestore rules invariant verification suite
│   ├── firestore.rules.emulator.test.ts   # Adversarial & persistence @firebase/rules-unit-testing Emulator suite
│   ├── frontend.test.tsx                  # Validation, local->UTC conversion, API client, and SSR ordering tests
│   └── frontend.interactive.test.tsx      # React Testing Library + jsdom interactive form & table filter tests
├── firebase.json                          # Firebase Firestore Emulator configuration (127.0.0.1:8080)
├── firebase-blueprint.json                # Intermediate JSON schema blueprint synced with rules & Zod
├── firestore.rules                        # Deployed Cloud Firestore security rules (ESLint-verified)
├── security_spec.md                       # Data invariants & adversarial payload specification
├── SECURITY_AUDIT.md                      # Production security audit, controls matrix, and deployment checklist
├── AIDENAI_ACCEPTANCE_REPORT.md           # Full requirement-by-requirement QA acceptance report
├── AIDENAI_SCORECARD.md                   # Independent rubric grading & deduction breakdown
└── AIDENAI_FINAL_CHECKLIST.md             # Remaining pre-submission checklist (Git, demo video, live OAuth)
```

### Key Technical Decisions

1. **Server-Side Token Verification + User-Token Firestore Forwarding (Defense-in-Depth)**: Rather than allowing direct unmediated browser writes OR using an overly privileged Admin SDK service account that bypasses Firestore Rules, the Express API cryptographically verifies the Firebase ID token via `firebase-admin/auth`, enforces `uid === patientId`, and forwards the same Bearer token to Cloud Firestore REST v1. This guarantees both the Node.js API and deployed `firestore.rules` enforce strict patient isolation independently.
2. **Firestore Cursor Pagination (`__name__ ASC`, 500/page)**: Cloud Firestore REST queries without pagination silently cap at 500 documents, corrupting longitudinal patient histories and 30-day averages. `FirestoreRestRepository` loops with `startAt` document-reference cursors (up to a fail-loud 50,000-record ceiling) and sorts deterministically in ascending UTC timestamp order.
3. **Canonical UTC Storage with Accurate Local Conversion**: Browsers submit `<input type="datetime-local">` values as timezone-naive local wall-clock strings. HealthTrack converts local components accurately via `localDateTimeInputToUtcIso()`, normalizes timezone offsets (`±HH:MM`) via `parseUtcTimestamp()`, stores Firestore `Timestamp` values in UTC, and groups 30-day analytics strictly by UTC calendar day (`YYYY-MM-DD`).
4. **Clinical Data Honesty (`connectNulls={false}` & Append-Only Integrity)**: Days without symptom logs remain `null` on the 30-day chart rather than being zero-filled or linearly interpolated, and `firestore.rules` blocks `update`/`delete` to preserve an auditable clinical trail.
5. **Node 22 Production Packaging (`esbuild` ESM Bundle)**: Node 22 native TypeScript execution fails on extensionless relative imports; `npm run build` compiles the React client to `dist/` and bundles `server.ts` into a single `build/server.mjs` artifact that starts cleanly with `NODE_ENV=production npm start`.

### Defense-in-Depth Patient Isolation & Security Controls

1. **Client Authentication**: Users sign in via Firebase Authentication (`GoogleAuthProvider` with `signInWithPopup`). No development or E2E auth bypass hooks exist in production code.
2. **Server Token Verification**: Every `/api/patients/:patientId/symptoms` request must include `Authorization: Bearer <Firebase ID Token>`. The Node.js API cryptographically verifies the JWT signature, issuer, audience, and expiry via `firebase-admin/auth`'s `verifyIdToken()` against Google's public x509 certificates.
3. **UID Ownership Check**: The server rejects any request where `decodedToken.uid !== req.params.patientId` with `HTTP 403 PATIENT_ISOLATION_VIOLATION` and requires `email_verified === true`.
4. **Rate Limiting**: All `/api/*` routes enforce a sliding-window IP rate limit (`120 req/min`, `/api/health` exempt), plus per-authenticated-UID limits on symptom reads (`60 req/min`) and writes (`30 req/min`), returning standard `RateLimit-*` and `Retry-After` headers.
5. **Two-Layer Duplicate Submission Protection**: Clients send a per-intent `X-Idempotency-Key` (5-minute replay window returning `200` with `duplicate: true` or `409 DUPLICATE_IN_FLIGHT`). If a caller omits `X-Idempotency-Key`, the server hashes the normalized `(patientId, description, severity, timestamp)` payload and rejects identical rapid retries within 10 seconds (`409 DUPLICATE_SUBMISSION`).
6. **Paginated Cloud Firestore Access & Rules**: The server forwards the verified user Bearer token to the Cloud Firestore REST v1 API (`:commit` with server-side `REQUEST_TIME` and cursor-paginated `:runQuery` ordered by `__name__ ASC`), ensuring deployed `firestore.rules` enforce ownership, field allowlists, integer severity, and immutable timestamps at the database layer without silently truncating histories past 500 records.

---

## 2. Technology Stack

| Layer | Technology |
| :--- | :--- |
| Frontend | React 19, TypeScript, Tailwind CSS v4, Lucide Icons |
| Charts | Recharts (`ResponsiveContainer`, `LineChart`) |
| Validation | Zod v4 (shared schemas across frontend form & Express API) |
| Backend API | Node.js 22+, Express 4, TypeScript (`tsx` in dev, `esbuild` ESM bundle in production) |
| Authentication | Firebase Authentication (Google Sign-In + `firebase-admin/auth` token verification) |
| Database | Cloud Firestore (`symptomLogs` collection) with ESLint-audited `firestore.rules` |
| Testing | Node.js `node:test`, React Testing Library + `@testing-library/user-event` + `jsdom`, `@firebase/rules-unit-testing` |

---

## 3. Database Schema (`symptomLogs`)

Collection path: `/symptomLogs/{logId}`

| Field | Firestore Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | `^[a-zA-Z0-9_-]{1,128}$`, equals `{logId}` | Server-generated UUID |
| `patientId` | `string` | `^[a-zA-Z0-9_-]{1,128}$`, equals `request.auth.uid` | Owning patient's Firebase UID |
| `description` | `string` | Trimmed, 1–1000 chars, non-whitespace | Patient-reported symptom text |
| `severity` | `integer` | Integer `1` through `10` inclusive | Standardized clinical severity score |
| `timestamp` | `timestamp` | Valid UTC Firestore Timestamp (future timestamps > +5m rejected by Zod API/client schema) | When the symptom occurred (UTC) |
| `createdAt` | `timestamp` | Strictly equals Firestore `request.time` | Immutable server creation time (UTC) |

Symptom logs are append-only in `firestore.rules` (`allow update, delete: if false`) to maintain an auditable clinical record.

---

## 4. API Endpoint Documentation

All `/api/patients/:patientId/symptoms` endpoints require:
- Header: `Authorization: Bearer <Firebase ID Token>`
- Path parameter `:patientId` matching the authenticated user's Firebase UID (`^[a-zA-Z0-9_-]{1,128}$`).

### `POST /api/patients/:patientId/symptoms`

Creates a new symptom entry for the authenticated patient. Supports `X-Idempotency-Key` (recommended) and automatic 10-second burst payload fingerprinting when omitted.

**Sample Request**

```http
POST /api/patients/uid_patient_123/symptoms HTTP/1.1
Authorization: Bearer <firebase-id-token>
Content-Type: application/json
X-Idempotency-Key: 9b2e74a1-4c7a-4b11-94da-40903a281c52

{
  "description": "Mild morning tension headache along temples",
  "severity": 3,
  "timestamp": "2026-12-05T08:15:00.000Z"
}
```

**Sample Success Response (`201 Created`)**

```json
{
  "data": {
    "id": "d8c7f192-9214-4d05-8d2c-7e58c9987a20",
    "patientId": "uid_patient_123",
    "description": "Mild morning tension headache along temples",
    "severity": 3,
    "timestamp": "2026-12-05T08:15:00.000Z",
    "createdAt": "2026-12-05T14:22:10.418Z"
  }
}
```

**Status Codes**
- `201 Created`: Entry created and persisted to Cloud Firestore.
- `200 OK` (`duplicate: true`): Replayed `X-Idempotency-Key` within 5 minutes returns the previously stored entry.
- `400 Bad Request` (`VALIDATION_ERROR`, `INVALID_JSON`, `INVALID_PATIENT_ID`): Invalid payload, empty/whitespace description, decimal or out-of-range severity, or invalid/future timestamp.
- `401 Unauthorized` (`AUTH_MISSING`, `AUTH_EXPIRED`, `AUTH_INVALID`): Missing, expired, or invalid Firebase token.
- `403 Forbidden` (`PATIENT_ISOLATION_VIOLATION`, `EMAIL_UNVERIFIED`): Token UID does not match `:patientId`, or email is unverified.
- `409 Conflict` (`DUPLICATE_IN_FLIGHT`, `DUPLICATE_SUBMISSION`): Concurrent submission or identical unkeyed burst retry within 10 seconds.
- `413 Payload Too Large` (`PAYLOAD_TOO_LARGE`): Request body exceeds the strict 16KB maximum size limit.
- `429 Too Many Requests` (`RATE_LIMIT_EXCEEDED`): IP or authenticated-UID sliding window limit exceeded (includes `Retry-After` and `RateLimit-*` headers).
- `500 Internal Server Error` / `503 Service Unavailable`: Cloud Firestore error or unreachable database.

### `GET /api/patients/:patientId/symptoms`

Returns **all** symptom entries for the authenticated patient (fetched via Firestore REST cursor pagination so histories >500 entries are never silently truncated), sorted **ascending by UTC `timestamp`** (oldest first, newest last).

**Sample Success Response (`200 OK`)**

```json
{
  "data": [
    {
      "id": "a1b2c3d4-0001-4000-8000-000000000001",
      "patientId": "uid_patient_123",
      "description": "Mild morning tension headache along temples",
      "severity": 3,
      "timestamp": "2026-12-01T08:15:00.000Z",
      "createdAt": "2026-12-01T08:15:02.110Z"
    }
  ],
  "meta": {
    "count": 1,
    "patientId": "uid_patient_123",
    "sort": "timestamp_asc"
  }
}
```

### `GET /api/health`

Returns `{ "status": "ok", "service": "healthtrack-api", "timestamp": "..." }` (`200 OK`, `Cache-Control: no-store`, exempt from IP rate limiting) for load balancer and container liveness checks.

---

## 5. Environment & Firebase Setup

1. **Provisioned Firebase Project**:
   - Project ID: `augmented-sign-n8chg`
   - Firestore Database ID: `ai-studio-8f73650d-aecf-4b5d-9ced-6b18b7534204`
   - Auth Domain: `augmented-sign-n8chg.firebaseapp.com`
   - Configuration lives in `firebase-applet-config.json` (public client SDK metadata only; zero private keys or client secrets).
2. **Authorized Domains for Google Sign-In**:
   Ensure the hosting domains are listed under **Firebase Console → Authentication → Settings → Authorized domains**:
   - `localhost` (local development)
   - Your deployed production / preview domain (e.g., Cloud Run or AI Studio preview hostnames).
3. **Standalone / Local Overrides**:
   Copy `.env.example` to `.env` if you need to override `PORT` or target a different Firebase project. `.env*` is gitignored and must never be committed.
4. **Firestore Rules**:
   Review `firestore.rules`, `security_spec.md`, `SECURITY_AUDIT.md`, and `FINAL_RELEASE_REPORT.md` before modifying any rule, and run `npm run lint:rules` plus `npm run test:rules:emulator` after changes.

---

## 6. Local Development, Production Build & Seeding

### Development Mode

```bash
npm install
npm run dev
# Serves Express API + Vite dev middleware on http://localhost:3000
```

### Production Build & Startup (Node 22+)

```bash
# Builds React frontend to dist/ AND bundles server.ts into build/server.mjs
npm run build

# macOS / Linux (bash/zsh):
NODE_ENV=production npm start

# Windows PowerShell:
$env:NODE_ENV="production"; npm start
```

Verify liveness:
```bash
curl -i http://localhost:3000/api/health
```

### Seeding Synthetic Demo Data (6 Records, Unique UTC Timestamps)

Never use real patient data. Seed 6 synthetic demo symptom logs spanning the past 14 days in either of two ways:

1. **In-App (Recommended)**: Sign in with Google, then click **"Seed 6 Synthetic Demo Logs"** in the empty state (or **"Seed Demo Data"** in the header).
2. **CLI Script (`scripts/seed.ts`)**:
   ```bash
   # Preview the 6 synthetic payloads with unique UTC timestamps (no credentials needed)
   npx tsx scripts/seed.ts --dry-run

   # Seed against a running server for an authenticated demo user
   DEMO_PATIENT_ID="<your-firebase-uid>" \
   DEMO_FIREBASE_ID_TOKEN="<your-firebase-id-token>" \
   npm run seed
   ```

---

## 7. Testing & Linting

```bash
# Run all unit, repository pagination, auth, API integration, static rules, interactive RTL, and AidenAI acceptance tests (46/46 PASS)
npm test

# Run live Firestore Security Rules adversarial & persistence tests against Firebase Emulator Suite
# Prerequisites: Java 21+ AND Firebase CLI (`npm install -g firebase-tools`)
npm run test:rules:emulator

# Type-check the full TypeScript codebase (0 errors)
npm run lint

# Lint Firestore security rules with @firebase/eslint-plugin-security-rules (0 errors)
npm run lint:rules
```

---

## 8. Known Limitations & Remaining Operational Notes

- **Live Google OAuth Interactive E2E**: Automated checks cannot complete interactive Google OAuth sign-in without a human-authorized Google session. All offline tests (`46/46` unit/integration/UI/acceptance) passed; live Google Sign-In and live Cloud Firestore persistence remain pending manual human verification (see `RELEASE_CHECKLIST.md`).
- **Firestore Emulator CLI Prerequisite**: `npm run test:rules:emulator` requires `firebase-tools` (`firebase` CLI) on `PATH` plus Java 21+. If `firebase` is not installed globally, `npm run test:rules:emulator` will fail until installed.
- **Token Revocation Checking (`checkRevoked`)**: `server/auth.ts` calls `verifyIdToken(token)` without `checkRevoked: true` because revocation lookup requires Google Cloud IAM permissions (`roles/firebaseauth.viewer`) unavailable on Starter Tier projects without a privileged service account. Tokens remain cryptographically verified against Google's x509 certificates and expire after 1 hour. See `SECURITY_AUDIT.md` for details.
- **In-Memory Rate Limit & Idempotency Stores**: `SlidingWindowRateLimiter` and `IdempotencyStore` live in Node.js process memory. Multi-instance horizontal scaling should back both with Redis or Cloud Memorystore.
- **Append-Only Clinical Entries**: Updating or deleting historical entries is intentionally disabled in `firestore.rules` to preserve clinical audit integrity.
- **Pagination Safety Cap**: `FirestoreRestRepository` paginates across 500-document pages up to a configurable safety ceiling (`maxPages = 100`, i.e., 50,000 logs per patient) and fails loudly (`500 PAGINATION_LIMIT_EXCEEDED`) instead of silently returning partial history.

---

## 9. AI Usage Disclosure

AI coding assistants assisted with scaffolding, implementing, auditing, and hardening HealthTrack across the full stack (Express API, paginated Firestore REST adapter, Zod schemas, 30-day analytics engine, React dashboard, landing UI, rate limiting, security audit documentation, and automated unit/integration/interactive/acceptance tests). In the current fresh workspace audit (`FINAL_AUDIT_REPORT.md` & `FINAL_TEST_RESULTS.md`), `npm install`, `npm run lint`, `npm run lint:rules`, `npm run clean`, `npm run build`, `npm test` (`46/46`), `scripts/seed.ts --dry-run`, live production server HTTP checks, and headless browser UI checks on the landing/sign-in view were directly executed and passed; `npm run test:rules:emulator` was blocked by missing `firebase` CLI on this machine, and live Google OAuth sign-in against production Cloud Firestore remains a manual verification step.
