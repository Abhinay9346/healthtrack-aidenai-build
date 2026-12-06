# HealthTrack — Final Independent Audit Report

**Audit Date:** 2026-12-06  
**Workspace Audited:** `Health_Track` (fresh ZIP extraction; `.git` not initialized)  
**Host Runtime Observed:** Windows, Node.js `v24.13.0`, npm `11.6.2`, Java `26.0.1`, Firebase CLI: not installed, Bun: not installed  
**Target Compatibility:** Node.js 22+ (`build/server.mjs` ESM bundle + `dist/` static frontend)

---

## 1. Project Inventory & Architecture Summary

- **Frontend (`src/`):** React 19, TypeScript, Tailwind CSS v4, Motion (`motion/react`), Recharts (`SeverityChart.tsx`), Lucide icons.
  - Entry & Auth: `src/main.tsx`, `src/App.tsx`, `src/context/AuthContext.tsx` (`GoogleAuthProvider` + `signInWithPopup`), `src/lib/firebase.ts`, `src/lib/api.ts`.
  - Components: `SignInView.tsx`, `LandingHero.tsx`, `LandingPreview.tsx`, `BrandSplashScreen.tsx`, `BrandLogo.tsx`, `HealthTrackWorkspace.tsx`, `Sidebar.tsx`, `SummaryCards.tsx`, `SymptomForm.tsx`, `SymptomHistoryTable.tsx`, `SeverityChart.tsx`, `ErrorBoundary.tsx`, `MotionPrimitives.tsx`.
  - Shared Logic: `src/shared/types.ts`, `src/shared/validation.ts` (Zod v4), `src/shared/analytics.ts`.
- **Backend (`server.ts`, `server/`):** Express 4 TypeScript server bundled into `build/server.mjs` via `esbuild`.
  - `server/app.ts` (security headers, 16KB JSON limit + `400`/`413` error handling, IP rate limit, `/api/health`, API 404/500 handlers).
  - `server/auth.ts` (`firebase-admin/auth` `verifyIdToken` + Bearer extraction).
  - `server/routes/symptoms.ts` (`GET` & `POST /api/patients/:patientId/symptoms`).
  - `server/firestoreRepository.ts` (Firestore REST v1 `:commit` with `REQUEST_TIME` and `:runQuery` with `__name__ ASC` cursor pagination).
  - `server/idempotency.ts` (`X-Idempotency-Key` 5m replay + 10s SHA-256 payload fingerprint burst guard).
  - `server/rateLimit.ts` (sliding-window IP 120/min, UID read 60/min, UID write 30/min).
  - `server/config.ts` (reads `FIREBASE_PROJECT_ID` / `FIRESTORE_DATABASE_ID` or `firebase-applet-config.json`).
- **Database & Rules:** `firestore.rules`, `firebase.json`, `firebase-blueprint.json`, `firebase-applet-config.json`.
- **Scripts & Tests:** `scripts/seed.ts`, 8 test files in `npm test` + `tests/firestore.rules.emulator.test.ts`.
- **Missing Expected Files From ZIP:** `node_modules/` (expected), `package-lock.json` (only `bun.lock` was present in the ZIP, while `README.md` and `AIDENAI_FINAL_CHECKLIST.md` expected `npm` / `package-lock.json`). Running `npm install` after fixing `esbuild` generated `package-lock.json`.

---

## 2. Requirement-by-Requirement Pass/Fail Status

### Core Requirements

| Requirement | Status | Evidence & Notes |
| :--- | :--- | :--- |
| Symptom data model includes `patientId`, `description`, `severity` (1–10), `timestamp` | **Passed** | Verified in `src/shared/types.ts`, `src/shared/validation.ts`, `server/firestoreRepository.ts`, `firebase-blueprint.json`, and `firestore.rules`. |
| Store and retrieve at least 5 symptom logs for one patient | **Passed (Offline / File-backed); Blocked (Live Firestore)** | `REQ-1` in `tests/acceptance.aidenai.test.tsx` persisted 5 logs across Express server restart; `scripts/seed.ts --dry-run` produced 6 payloads. Live Cloud Firestore E2E requires manual Google Sign-In. |
| Each log has a unique timestamp | **Passed** | Default server-omitted timestamps use monotonic `createUniqueUtcIsoGenerator` (`server/routes/symptoms.ts`); verified across rapid `POST`s (`api.test.ts`), `REQ-1`, and `buildSyntheticPayloads` (`analytics.test.ts`). |
| `POST` API validates nonempty descriptions and severity between 1 and 10 | **Passed** | Verified `400 VALIDATION_ERROR` on `""`, `"   \t\n "`, >1000 chars, missing fields, severities `0`, `-3`, `11`, `5.5`, `'5'`, `null`, bad/future/pre-2000 timestamps, shadow fields, malformed JSON (`400 INVALID_JSON`), and >16KB payloads (`413 PAYLOAD_TOO_LARGE`). |
| `GET` API returns only the requested patient's logs | **Passed (Mocked/In-Process); Blocked (Live Firestore)** | Verified in `tests/api.test.ts` and `tests/acceptance.aidenai.test.tsx` (`403 PATIENT_ISOLATION_VIOLATION` on cross-patient read/write, `401` on missing/invalid/expired token, `403` on unverified email). |
| `GET` results are sorted in ascending timestamp order | **Passed** | `sortSymptomsAscending()` (`src/shared/analytics.ts`) called in both `FirestoreRestRepository.listSymptomLogsByPatient()` and frontend `HealthTrackWorkspace`/`SymptomHistoryTable`; verified with out-of-order inserts, identical-timestamp tie-breaking (`REQ-3`), and >500-doc pagination (`firestoreRepository.test.ts`). |

### Frontend Requirements

| Requirement | Status | Evidence & Notes |
| :--- | :--- | :--- |
| Patient can submit a symptom using a form | **Passed (RTL/jsdom)** | `SymptomForm` renders textarea, 1–10 severity radio group, current/custom local-to-UTC timestamp picker, and submits via `api.ts` (`frontend.interactive.test.tsx`, `REQ-4`). |
| Symptom history appears in a chronological table | **Passed (RTL/jsdom)** | `SymptomHistoryTable` renders desktop `<table>` and mobile `<ul>` sorted ascending with search and severity filters. |
| Newest entries appear at the bottom | **Passed (RTL/jsdom)** | Verified in `tests/frontend.test.tsx`, `tests/frontend.interactive.test.tsx`, and `tests/acceptance.aidenai.test.tsx` (`REQ-4`). |
| Validation, network, and server errors are communicated clearly | **Passed (RTL/jsdom)** | Verified empty/whitespace field alerts, `400`, `401` (with token refresh retry + `Sign in again`), `403`, `500`, `503`, `TypeError` network failure, and synchronous/async double-submit prevention (`REQ-5`, `frontend.interactive.test.tsx`). |
| 30-day daily average severity chart works correctly | **Passed (Unit + RTL/jsdom)** | `computeDailyAverageSeries()` (`analytics.test.ts`, `REQ-6`) averages same-UTC-day entries, excludes >30-day records, handles timezone offsets (`±HH:MM`), leaves unrecorded days `null` (`connectNulls={false}` in `SeverityChart.tsx`), and renders empty/populated states (`frontend.interactive.test.tsx`). |

---

## 3. Bugs Discovered & Fixes Applied

1. **Broken `npm install` (`ERESOLVE`) for First-Time Cloners — FIXED (`package.json`, `package-lock.json`)**
   - **Finding:** The ZIP contained `bun.lock` (no `package-lock.json`) and `package.json` pinned `"esbuild": "^0.25.0"` alongside `"vite": "^8.3.0"` (`vite@8.4.1`). On a standard npm environment (`npm 11.6.2`), `npm install` failed immediately with `ERESOLVE` because `vite@8.4.1` declares `peerOptional esbuild@"^0.27.0 || ^0.28.0"`.
   - **Fix:** Updated `package.json` `devDependencies.esbuild` to `"^0.28.0"` (matching `tsx`'s own `~0.28.0` dependency) and ran `npm install` cleanly, generating `package-lock.json`.

2. **Windows Failure in `npm run clean` — FIXED (`package.json`)**
   - **Finding:** `"clean": "rm -rf dist build server.js"` fails under Windows `cmd.exe` (`'rm' is not recognized`).
   - **Fix:** Replaced with cross-platform Node `fs.rmSync`: `node -e "const fs=require('node:fs');for(const p of ['dist','build','server.js'])fs.rmSync(p,{recursive:true,force:true})"`. Verified via `npm run clean && npm run build`.

3. **Module-Global Monotonic Clock State Across Router Instances — FIXED (`server/routes/symptoms.ts`)**
   - **Finding:** `lastGeneratedEpochMs` was module-scoped outside `createSymptomsRouter`, allowing an earlier `Date.now()` / future mock clock from one router instance to override a smaller injected `now` clock in another instance.
   - **Fix:** Encapsulated `lastGeneratedEpochMs` inside `createUniqueUtcIsoGenerator(nowFn)` per `createSymptomsRouter` instance.
   - **Regression Test:** Added `'Monotonic timestamp generator is isolated per router instance when clocks differ'` in `tests/api.test.ts`.

4. **Raw Error Object Logged on Unhandled Express Errors — FIXED (`server/app.ts`)**
   - **Finding:** The fallback Express error handler logged the full `err` object (`console.error('Unhandled API error:', err)`), which could expose request metadata or stack details in logs.
   - **Fix:** Sanitized log output to `err instanceof Error ? err.message : 'Unexpected server error'`.

5. **Stale Success Banner After Changing Severity or Timestamp Mode — FIXED (`src/components/SymptomForm.tsx`)**
   - **Finding:** After a successful save, clicking a different severity rating or toggling `Custom time` left the previous `"Symptom entry recorded and synced..."` banner visible until the textarea changed.
   - **Fix:** Cleared `successMessage` in `handleSeverityChange` and `handleToggleCustomTime`.

6. **Additional Regression Tests Added (`tests/api.test.ts`, `tests/frontend.interactive.test.tsx`)**
   - Added tests for concurrent `409 DUPLICATE_IN_FLIGHT`, description >1000 chars (`400`), future & pre-2000 timestamps (`400`), non-JSON `Content-Type: text/plain` (`400 VALIDATION_ERROR`), invalid `:patientId` (`400 INVALID_PATIENT_ID`), per-router monotonic clock isolation, and `SeverityChart` empty/populated DOM rendering.

---

## 4. Security Findings

### Verified Controls
- **Authentication & Identity (`server/auth.ts`, `server/routes/symptoms.ts`):** Server verifies Firebase Bearer ID tokens via `firebase-admin/auth` `verifyIdToken()` and derives patient authorization strictly from `decoded.uid` (`identity.uid === req.params.patientId`) plus `identity.emailVerified === true`. No client-supplied `patientId` is trusted without token UID match.
- **No Auth Backdoors or XSS Sinks:** Static scan across `src/`, `server/`, `scripts/`, and `server.ts` found zero `__E2E_AUTH_USER__`, `dangerouslySetInnerHTML`, `eval(`, `new Function`, or hardcoded private keys/service accounts.
- **Firestore Security Rules (`firestore.rules`):** Global catch-all default-deny (`allow read, write: if false`), verified email requirement, owner-only `get`/`list`/`create`, strict 6-field schema allowlist, integer severity `1..10`, non-whitespace description `1..1000`, `createdAt == request.time`, and append-only immutability (`update`/`delete` denied). Passes `npm run lint:rules` (`0` errors) and static invariant checks (`3/3`).
- **API Abuse & Headers (`server/app.ts`, `server/rateLimit.ts`, `server/idempotency.ts`):** `X-Powered-By` disabled; `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `/api/*` `Cache-Control: no-store` verified against live `build/server.mjs`; 16KB body cap returns `413 PAYLOAD_TOO_LARGE`; IP (`120/min`, `/api/health` exempt) and UID read/write rate limits (`60/min`, `30/min`); two-layer duplicate guard (`X-Idempotency-Key` + 10s SHA-256 fingerprint).
- **Secrets Hygiene:** `.env*` is absent and gitignored; `.gitignore` ignores `*.pem`, `*.key`, `*service*account*.json`, `*credentials*.json`, `.env*`, `node_modules/`, `dist/`, `build/`, `.aistudio/`. `firebase-applet-config.json` contains only public Firebase Web SDK configuration metadata (client API key/project identifiers intended for browser bundles).

### Residual Security Observations & Findings
1. **Transitive `npm audit` High-Severity Advisories (`@grpc/grpc-js`):** `npm audit` reports 5 high-severity entries (all stemming from `@grpc/grpc-js <= 1.13.5` pulled transitively by `firebase` / `@firebase/rules-unit-testing`). Note HealthTrack's server uses HTTPS REST v1 (`fetch`) rather than gRPC Firestore and `firebase-admin` only for local JWT verification, reducing runtime exposure; however, updating `firebase` when upstream patches `@grpc/grpc-js` is recommended (`npm audit fix --force` warns of a breaking downgrade to `firebase@9.14.0`, so do **not** run `--force`).
2. **Revocation Check Disabled (`checkRevoked: false` in `server/auth.ts`):** Documented Starter Tier IAM trade-off; revoked tokens remain accepted until 1-hour JWT expiration unless a service account with `roles/firebaseauth.viewer` is provisioned.
3. **Startup Unauthenticated Firestore Read (`src/lib/firebase.ts`):** `testConnection()` runs `getDocFromServer(doc(db, 'test', 'connection'))` on client module load; denied by `firestore.rules` (caught in JS), and browser HUD observed 2 aborted Firestore `Listen/channel` long-polling XHR requests (`net::ERR_ABORTED`) during landing page inspection.
4. **In-Memory Rate Limiter & Idempotency Stores (`server/rateLimit.ts`, `server/idempotency.ts`):** Effective for single-process Node.js deployments; not shared across multi-instance horizontal replicas. Also `trust proxy` is off by default (prevents `X-Forwarded-For` spoofing, though behind a reverse proxy all clients share the proxy IP unless configured).

---

## 5. Remaining Limitations & External Configuration Requirements

1. **Firebase Emulator Tests Blocked Locally:** `npm run test:rules:emulator` failed because `firebase` CLI (`firebase-tools`) is not installed in this environment (Java `26.0.1` is present). Emulator tests could not be re-executed here.
2. **Live Google OAuth & Live Cloud Firestore E2E Not Tested:** No interactive Google account session or Firebase Admin/Auth credentials exist in this automated environment. Live Sign-In, live Cloud Firestore persistence across browser reload, and authenticated dashboard rendering in a live browser were not executed.
3. **Node.js Engine & Bundle Warnings:**
   - `npm install` emitted `EBADENGINE` warnings for `jsdom@31.0.1` and `w3c-xmlserializer@6.0.0` (expecting `^22.22.2 || ^24.15.0 || >=26.0.0` vs local `v24.13.0`); tests still executed cleanly.
   - `vite build` emits a Vite 8 notice about `__dirname` in `vite.config.ts` and a chunk size warning (`1,513.75 kB` / `449.09 kB` gzipped).
4. **Workspace Artifacts Present From ZIP:** `.aistudio/` (~3.03 MB across 32 `.tempmedia` files) is present inside the workspace directory (though excluded by `.gitignore`), and `node_modules/`, `dist/`, `build/` were generated during verification (also excluded by `.gitignore`).

---

## 6. Exact Commands to Run Locally

```powershell
# 1. Install dependencies (clean npm install now succeeds with package-lock.json)
npm install

# 2. Type-check and lint Firestore security rules
npm run lint
npm run lint:rules

# 3. Run automated unit, API, repository, static rules, interactive RTL, and acceptance tests
npm test

# 4. (Optional, requires Java 21+ and `npm install -g firebase-tools`) Run Firestore Emulator tests
npm run test:rules:emulator

# 5. Development server (Express API + Vite middleware on http://localhost:3000)
npm run dev

# 6. Production build & startup (Node 22+)
npm run build
# PowerShell:
$env:NODE_ENV="production"; npm start
# bash / zsh:
# NODE_ENV=production npm start
```

---

## 7. GitHub Publication Readiness Verdict

**Verdict: READY FOR GITHUB PUBLICATION AFTER PRE-COMMIT HYGIENE & MANUAL CHECKS (CONDITIONAL GO)**

- **Codebase, Build, and Offline/Integration Quality:** Ready. `npm install` conflict is fixed (`package-lock.json` generated), `npm run lint` (`0` errors), `npm run lint:rules` (`0` errors), `npm test` (`46/46` passed), `npm run build` (`dist/` + `build/server.mjs`), live Node production server HTTP/security-header checks, and desktop/mobile landing UI checks (`0` console errors, `0` horizontal overflow) all passed.
- **Before Publishing to GitHub / Submitting:**
  1. Optionally delete the leftover `.aistudio/` folder from the ZIP (already in `.gitignore`) and ensure `node_modules/`, `dist/`, `build/`, and `.env*` are never staged.
  2. Initialize Git (`git init -b main`), inspect `git status`, commit clean source/lockfile/docs (including `package-lock.json`), and push to a public repo.
  3. Complete the manual live Google Sign-In + Cloud Firestore reload check (`RELEASE_CHECKLIST.md`) and run `npm run test:rules:emulator` once `firebase-tools` is installed.
