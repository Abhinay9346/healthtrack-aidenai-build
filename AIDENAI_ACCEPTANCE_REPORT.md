# HealthTrack — Independent AidenAI Acceptance Test Report

**Evaluation Target:** HealthTrack Full-Stack Patient Symptom Tracking & Analytics Application  
**Assignment Standard:** AidenAI AI/ML Intern Build Round  
**Evaluation Date:** 2026-12-06  
**Runtime Audited:** Node.js `v22.23.5`, npm `10.9.9`, OpenJDK `21.0.13.1`, Firebase CLI `v15.37.0`, Headless Chromium (`playwright-cli`)  
**Data Policy:** Synthetic patient records only (zero real PHI)

---

## Executive Summary

An independent source-code inspection and live execution audit was performed against all 12 AidenAI Build Round requirement areas.

### Verification Method Breakdown (No Double-Counting)
| Verification Layer | Command / Tool | Result | Notes |
| :--- | :--- | :--- | :--- |
| **Automated Unit, Integration, API & RTL (`jsdom`) Suite** | `npm test` | **42 / 42 PASS** | Covers analytics, Express API, auth verifier, Firestore REST pagination (>500 records), static rules, interactive React components, and Req 1–6 acceptance flows (`tests/acceptance.aidenai.test.tsx`). |
| **Real Firebase Firestore Emulator Suite** | `npm run test:rules:emulator` | **7 / 7 PASS** | Executed against live Firestore Emulator (`127.0.0.1:8080`, OpenJDK 21) with `@firebase/rules-unit-testing`: unauth, unverified email, cross-patient, spoofed IDs, schema bounds, append-only immutability, default-deny, and 5-record persistence across fresh client context. |
| **Static Type & Rules Linting** | `npm run lint` & `npm run lint:rules` | **0 Errors** | Full `tsc --noEmit` + `@firebase/eslint-plugin-security-rules` on `firestore.rules`. |
| **Production Build & Node 22 Server Startup** | `npm run build` + `NODE_ENV=production node build/server.mjs` | **PASS** | Serves compiled Vite `dist/` (`200`), `/favicon.svg` (`200`), `/api/health` (`200`), enforces `401` unauth, `400` malformed JSON, and `413` oversized body. |
| **Headless Chromium Browser Verification** | `playwright-cli` (`1440×900` & `390×844`) | **PASS** | Rendered splash + landing view, `0` console errors, `0` warnings, `0` horizontal overflow on mobile (`390px`) and desktop (`1440px`). |
| **Live Cloud Firestore Unauthenticated Probe** | `curl` to `firestore.googleapis.com` (`augmented-sign-n8chg`) | **PASS (403 Denied)** | Confirmed live deployed rules reject unauthenticated reads with `403 PERMISSION_DENIED`. |
| **Live Interactive Google OAuth + Cloud Firestore E2E** | Human browser Google Sign-In | **BLOCKED (Manual Required)** | Headless container has no authorized Google account session; cannot bypass OAuth or fabricate tokens. |
| **Git Repository & Commit History Audit** | `git status -s` | **FAIL / BLOCKED** | Workspace container has no `.git` directory (`fatal: not a git repository`). Must be initialized with clean incremental commits before submission. |

### Genuine Defects Discovered & Fixed During This Audit
1. **Oversized JSON Payload Returned `500 INTERNAL_ERROR` Instead of `413 PAYLOAD_TOO_LARGE` (`server/app.ts`) — FIXED & VERIFIED:**  
   During live and automated Req 2 boundary testing, sending a >16KB JSON payload caused `express.json({ limit: '16kb' })` to emit `PayloadTooLargeError` (`type: 'entity.too.large'`), which bypassed the `400 SyntaxError` middleware and fell through to `500 INTERNAL_ERROR` with a server stack trace. Fixed in `server/app.ts` to return clean `HTTP 413` (`code: 'PAYLOAD_TOO_LARGE'`); verified in both `npm test` (`REQ-2`) and live production `curl`.
2. **Potential Microtask Double-Submit Window (`src/components/SymptomForm.tsx`) — HARDENED & VERIFIED:**  
   `handleSubmit` previously relied solely on React `submitting` state. Added a synchronous `useRef(false)` (`submittingRef`) lock alongside state so rapid double-submits within the same tick cannot invoke `onSubmit` twice.
3. **Documentation Drift & `.gitignore` Hygiene (`README.md`, `.gitignore`) — FIXED:**  
   Updated `README.md` component tree (added `BrandLogo`, `BrandSplashScreen`, `LandingHero`, `LandingPreview`, `MotionPrimitives`, `favicon.svg`, `acceptance.aidenai.test.tsx`), added explicit **Key Technical Decisions**, documented `413`, resolved contradictory Java/Emulator notes in AI Disclosure, and added `.playwright-cli/` & `.aistudio/` to `.gitignore`.

---

## Detailed Acceptance Test Matrix (All 12 AidenAI Requirements)

### Requirement 1 — Data Model (MUST)
*Fields required: `patientId`, `description`, `severity` (integer 1–10), `timestamp`.*

| Case ID | Acceptance Criterion | Test Type | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **DM-01** | Store >= 5 symptom logs for one synthetic patient | Automated Integration (`REQ-1`) + Firestore Emulator (`#7`) | All 5 logs created with HTTP `201` / Firestore write success | 5 synthetic logs created (`severities: 1, 4, 5, 8, 10`) in both Express file-backed store and Firestore Emulator | **PASS** |
| **DM-02** | Ensure every log has a unique timestamp | Automated Integration (`api.test.ts`, `REQ-1`) + Seed Dry Run + Emulator (`#7`) | All timestamps distinct (`Set.size === count`) | Rapid POSTs yield 5 unique UTC timestamps (`generateUniqueUtcIso`); seed script generates 6 unique UTC timestamps; Emulator stored 5 unique timestamps | **PASS** |
| **DM-03** | Retrieve all 5+ records with exact `patientId` & field values | Automated Integration (`REQ-1`) + Emulator (`#7`) | All 5 records returned matching exact fields & types | Exact `id`, `patientId`, `description`, integer `severity`, UTC `timestamp`, `createdAt` verified | **PASS** |
| **DM-04** | Records persist after application restart / reload | Automated Integration (`REQ-1`) + Firestore Emulator (`#7`) | Closing Express Server #1 and booting Server #2 (and re-initializing Emulator client context) retains all 5 logs | Server #2 returned exact 5 IDs/fields; fresh Emulator context returned all 5 docs | **PASS** |
| **DM-05** | Live Cloud Firestore persistence across real browser reload | Live Integration (Google OAuth) | Reloading signed-in browser retains 6 synthetic records in `augmented-sign-n8chg` | Not executed — no interactive Google OAuth session available in container | **BLOCKED** |

---

### Requirement 2 — POST API (MUST)
*Endpoint: `POST /api/patients/:patientId/symptoms`*

| Case ID | Acceptance Criterion | Test Type | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **POST-01** | Valid description + severity `1`, `5`, `10` | Automated Integration (`REQ-2`) | HTTP `201`, persisted and returned on subsequent `GET` | All 3 returned `201` and verified via `GET` (`[1, 5, 10]`) | **PASS** |
| **POST-02** | Empty (`""`) & whitespace-only (`"   \t\n "`) description | Automated Integration (`api.test.ts`, `REQ-2`) | HTTP `400 VALIDATION_ERROR`; 0 records persisted | Returned `400 VALIDATION_ERROR`; `GET` count remained `0` | **PASS** |
| **POST-03** | Missing description or missing severity | Automated Integration (`REQ-2`) | HTTP `400 VALIDATION_ERROR`; 0 records persisted | Both returned `400 VALIDATION_ERROR`; `GET` count `0` | **PASS** |
| **POST-04** | Invalid severities (`0`, `11`, `-2`, `5.5`, `"5"`, `null`) | Automated Integration (`api.test.ts`, `REQ-2`) | HTTP `400 VALIDATION_ERROR`; 0 records persisted | All rejected with `400 VALIDATION_ERROR`; `GET` count `0` | **PASS** |
| **POST-05** | Malformed JSON syntax (`{"description": "broken`) & non-object JSON (`[]`, `null`, `"str"`) | Automated Integration (`REQ-2`) + Live Prod Server `curl` | HTTP `400` (`INVALID_JSON` / `INVALID_BODY`); 0 records persisted | All rejected with `400`; `GET` count `0` | **PASS** |
| **POST-06** | Oversized JSON body (>16KB) | Automated Integration (`REQ-2`) + Live Prod Server `curl` | HTTP `413 PAYLOAD_TOO_LARGE` | Initially **FAILED (`500`)**; fixed in `server/app.ts`, now returns `413 PAYLOAD_TOO_LARGE` | **PASS (Fixed)** |
| **POST-07** | Unauthorized (missing/invalid/expired token) & cross-patient write | Automated Integration (`api.test.ts`, `REQ-2`) + Live Prod Server `curl` | HTTP `401` for missing/invalid/expired token; `403` for UID mismatch or unverified email | Verified `401` (`AUTH_MISSING`, `AUTH_EXPIRED`, `AUTH_INVALID`) and `403` (`PATIENT_ISOLATION_VIOLATION`, `EMAIL_UNVERIFIED`) | **PASS** |

---

### Requirement 3 — GET API (MUST)
*Endpoint: `GET /api/patients/:patientId/symptoms`*

| Case ID | Acceptance Criterion | Test Type | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **GET-01** | Retrieve all records for authenticated patient | Automated Integration (`api.test.ts`, `REQ-1`, `REQ-3`) | HTTP `200` with complete patient record array | Returned exact created records with `meta.count` | **PASS** |
| **GET-02** | Ascending UTC timestamp order, newest last | Automated Integration (`api.test.ts`) + Repository (`firestoreRepository.test.ts`) | Oldest at index `0`, newest at `data.length - 1` | Out-of-order inserts returned strictly ascending; newest last | **PASS** |
| **GET-03** | Patient isolation (another patient's records never returned) | Automated Integration (`api.test.ts`, `REQ-3`) | Patient A never sees Patient B's data; cross-UID request returns `403` | Patient 1 GET returned only `synth_patient_01` logs; cross-read returned `403` | **PASS** |
| **GET-04** | Empty patient history | Automated Integration (`api.test.ts`, `REQ-3`) | HTTP `200`, `data: []`, `meta.count: 0` | Verified exact `{ data: [], meta: { count: 0, ... } }` | **PASS** |
| **GET-05** | Pagination beyond 500 records without silent omission | Unit/Mocked REST (`firestoreRepository.test.ts`) | 500 (exact boundary), 650 (2 pages), 1001 (3 pages) all returned intact | Verified 500 (2 calls), 650 (2 calls), 1001 (3 calls) with zero truncation and ascending UTC sort; safety cap fails loudly with `500 PAGINATION_LIMIT_EXCEEDED` | **PASS** |
| **GET-06** | Multiple entries with identical timestamps ordered deterministically | Automated Integration (`REQ-3`) + Unit (`analytics.test.ts`) | Deterministic tie-breaking (`createdAt`, then `id.localeCompare`) across repeated GETs | Repeated GETs for 3 identical-timestamp logs returned identical ID ordering | **PASS** |

---

### Requirement 4 — Frontend Interactive Experience (SHOULD)

| Case ID | Acceptance Criterion | Test Type | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FE-01** | Symptom form visible, description entered, severity 1–10 selected | RTL + `jsdom` (`REQ-4`, `frontend.interactive.test.tsx`) | Form renders textarea, 10 severity radio buttons, submit button | Verified accessible labels, radio selection (`Severity 3/8 out of 10`), and custom local->UTC picker | **PASS** |
| **FE-02** | Loading state visible during submission & success feedback shown | RTL + `jsdom` (`REQ-4`, `frontend.interactive.test.tsx`) | Submit button disabled + `"Saving entry..."` during flight; `role="status"` banner after `201` | Verified disabled state, spinner copy, and `"Symptom entry recorded and synced"` banner | **PASS** |
| **FE-03** | Newly submitted record appears in history table; newest at bottom | RTL + `jsdom` (`REQ-4`, `frontend.interactive.test.tsx`) | Row count increments and newest entry sits at `rows[rows.length - 1]` | Verified across 2 sequential real-Express submissions and 3-row search/filter tests | **PASS** |
| **FE-04** | Empty history state renders cleanly | RTL + `jsdom` (`REQ-4`) | Displays empty prompt + `"0 of 30 days logged"` + seed CTA | Verified `"No symptom records yet"` and `"0 of 30 days logged"` | **PASS** |
| **FE-05** | Desktop (`1440×900`) & Mobile (`390×844`) responsive usability | Headless Chromium (`playwright-cli`) | Zero console errors, zero horizontal overflow, legible layout | `innerWidth: 390, scrollWidth: 390, overflowX: false`; `Errors: 0, Warnings: 0` on landing view (authenticated dashboard verified in `jsdom` responsive markup; live browser dashboard view requires Google sign-in) | **PASS (Partial Live)** |

---

### Requirement 5 — Frontend Error Handling (SHOULD)

| Case ID | Acceptance Criterion | Test Type | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **ERR-01** | API returns HTTP `400` | RTL + `jsdom` (`REQ-5`) | Meaningful alert shown, input preserved, loading terminates | Verified alert text, button re-enabled, input retained | **PASS** |
| **ERR-02** | API returns HTTP `401` | RTL + `jsdom` (`REQ-5`, `frontend.test.tsx`) | Retries token refresh once, shows auth-expired alert + `"Sign in again"` CTA, loading terminates | Verified 2 token calls, auth banner + re-auth button, loading cleared | **PASS** |
| **ERR-03** | API returns HTTP `403` | RTL + `jsdom` (`REQ-5`) | Meaningful access-denied alert shown, loading terminates | Verified alert message, button re-enabled | **PASS** |
| **ERR-04** | API returns HTTP `500` | RTL + `jsdom` (`REQ-5`) | Meaningful server error alert shown, loading terminates | Verified alert message, button re-enabled | **PASS** |
| **ERR-05** | API returns HTTP `503` (server unavailable) | RTL + `jsdom` (`REQ-5`) | Meaningful unreachable alert shown, loading terminates | Verified alert message, button re-enabled | **PASS** |
| **ERR-06** | Network request fails (`TypeError: Failed to fetch`) | RTL + `jsdom` (`REQ-5`, `frontend.test.tsx`) | Meaningful network error alert shown, loading terminates | Verified `"Network error: unable to reach..."`, button re-enabled | **PASS** |
| **ERR-07** | Rapid double submission (async & synchronous) | RTL + `jsdom` (`REQ-5`, `frontend.interactive.test.tsx`) + Backend (`api.test.ts`) | Single `onSubmit` call; backend also blocks duplicates via `X-Idempotency-Key` (`200 duplicate:true`) and 10s fingerprint (`409`) | Verified `submitCalls === 1` under both async click & synchronous double-submit, plus backend idempotency tests | **PASS** |

---

### Requirement 6 — 30-Day Severity Trend Chart Analytics (COULD)

| Case ID | Acceptance Criterion | Test Type | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AN-01** | Multiple symptoms on one UTC day averaged accurately | Unit (`analytics.test.ts`, `REQ-6`) | Exact arithmetic mean (2 decimals), `minSeverity`, `maxSeverity`, `entryCount` | `(2+5+8)/3 = 5`, `(4+9)/2 = 6.5`, `(8+4)/2 = 6` verified | **PASS** |
| **AN-02** | Records older than 30 days excluded | Unit (`analytics.test.ts`, `REQ-6`) | Day `-29` (`2026-11-06`) included; Day `-30` (`2026-11-05`) excluded for window ending `2026-12-05` | Exact boundary verified: `6` of `7` logs counted | **PASS** |
| **AN-03** | Empty dataset leaves all 30 days strictly `null` (`connectNulls={false}`) | Unit (`REQ-6`) + Code Inspection (`SeverityChart.tsx`) | 30 points with `averageSeverity: null`, `entryCount: 0`; never zero-filled or interpolated | Verified all 30 points strictly `null`; Recharts `connectNulls={false}` confirmed | **PASS** |
| **AN-04** | Timezone boundary handling (`±HH:MM` offsets & UTC midnight) | Unit (`REQ-6`, `frontend.test.tsx`, `frontend.interactive.test.tsx`) | `2026-12-04T23:30:00-05:00` → `2026-12-05`; `2026-12-05T00:15:00+02:00` → `2026-12-04`; `23:59:59.999Z` vs `00:00:00.000Z` split cleanly | Exact UTC normalization and calendar day bucketing verified | **PASS** |
| **AN-05** | Chart reflects actual database records end-to-end | RTL + Live Express (`REQ-4`) + Paginated REST (`firestoreRepository.test.ts`) | Workspace active day count updates from `0 of 30` to `1 of 30` after real POST; 650 paginated logs all summed into 30-day series | Verified both workspace live update and 650-record paginated aggregation | **PASS** |

---

### Requirement 7 — Security & Authorization

| Case ID | Acceptance Criterion | Test Type | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | Real Firestore Rules adversarial enforcement | Real Firestore Emulator (`npm run test:rules:emulator`, OpenJDK 21) | Denies unauth, unverified email, cross-patient `get`/`list`, unscoped `list`, spoofed `patientId`, invalid descriptions/severities/timestamps, shadow fields, spoofed `createdAt`, owner & cross-patient `update`/`delete`, and unmatched collections (default-deny) | **7 / 7 PASS** against real Firestore Emulator | **PASS** |
| **SEC-02** | Live deployed Firestore rules reject anonymous access | Live Cloud Firestore HTTP probe | HTTP `403 PERMISSION_DENIED` on `/symptomLogs` | Confirmed live `403 PERMISSION_DENIED` on `augmented-sign-n8chg` | **PASS** |
| **SEC-03** | Backend authentication, UID isolation & rate limiting | Automated Integration (`api.test.ts`, `auth.test.ts`) + Live Prod Server | `401` on bad/missing/expired JWT, `403` on UID mismatch, `429` + `Retry-After` on IP/UID burst, `x-powered-by` disabled, `nosniff`, `Referrer-Policy`, `Cache-Control: no-store` | All verified in automated suite and live `curl -I` header check | **PASS** |
| **SEC-04** | Secret scan & XSS sink audit | Static `grep` across `src/`, `server/`, `scripts/` | Zero hardcoded private keys, zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function` | `0` matches found (only public client Firebase config in `firebase-applet-config.json`) | **PASS** |

---

### Requirements 8–12 — Build, Testing, Documentation, Git Hygiene & UX

| Area | Status | Verified Evidence & Findings |
| :--- | :--- | :--- |
| **Req 8 — Production Build & Node 22 Startup** | **PASS** | `npm run build` compiles React (`dist/`) in ~1.8s + `esbuild` server (`build/server.mjs`, `31.0kb`) in ~9ms. `NODE_ENV=production node build/server.mjs` verified serving `/` (`200`), `/favicon.svg` (`200`), `/api/health` (`200`), `401` unauth, `400` bad JSON, `413` oversized body. |
| **Req 9 — Test Suite Depth & Quality** | **PASS** | **49 distinct automated tests** (`42` in `npm test` + `7` in `npm run test:rules:emulator`), spanning pure unit logic, mocked Firestore REST pagination, Express HTTP integration, file-backed restart persistence, real React Testing Library (`jsdom`) interactive workspace flows, and live Firestore Emulator adversarial rules. Zero fake/skipped/trivial tests. |
| **Req 10 — Documentation & README** | **PASS (Updated)** | `README.md` covers overview, synced architecture tree, Key Technical Decisions, tech stack, schema, API contract (including `413`), setup, seeding, verified test commands, known limitations, and accurate AI usage disclosure. |
| **Req 11 — Git Hygiene** | **FAIL / BLOCKED** | `git status -s` returned `fatal: not a git repository`. No `.git` directory or commit history exists in this container. `.gitignore` has been hardened (ignores `node_modules/`, `build/`, `dist/`, `.env*`, `.playwright-cli/`, `.aistudio/`). User must initialize Git and push clean commits to a public GitHub repo before submission. |
| **Req 12 — UX, Polish & Accessibility** | **PASS** | Headless Chromium (`playwright-cli`) verified desktop (`1440×900`) and mobile (`390×844`) with zero console errors, zero overflow, accessible ARIA roles (`radiogroup`, `alert`, `status`), reduced-motion respect (`MotionConfig reducedMotion="user"`), custom brand logo + favicon, and branded startup splash screen. |
