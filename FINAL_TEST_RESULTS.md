# HealthTrack — Final Test Results

**Execution Date:** 2026-12-06  
**Environment:** Windows, Node.js `v24.13.0`, npm `11.6.2`, Java `26.0.1` (Firebase CLI not installed, Bun not installed)

---

## Summary Matrix

| Check / Suite | Command | Outcome | Counts / Details |
| :--- | :--- | :--- | :--- |
| Dependency install (initial ZIP state) | `npm install` | **Failed (Fixed)** | Failed with `ERESOLVE` (`esbuild@^0.25.0` vs `vite@8.4.1`). Fixed in `package.json` (`esbuild: ^0.28.0`). |
| Dependency install (after fix) | `npm install` | **Passed** | Added 545 packages, generated `package-lock.json`; `EBADENGINE` warnings on `jsdom@31.0.1` / `w3c-xmlserializer@6.0.0`. |
| TypeScript type-check | `npm run lint` | **Passed** | `tsc --noEmit` exited 0 (`0` errors). |
| Firestore security rules ESLint | `npm run lint:rules` | **Passed** | `eslint firestore.rules` exited 0 (`0` errors). |
| Cross-platform clean script | `npm run clean` | **Passed** | Verified after replacing `rm -rf` with Node `fs.rmSync`. |
| Production build | `npm run build` | **Passed** | `vite build` (`dist/` built in 5.77s, chunk size warning 1,513.75 kB) + `esbuild` (`build/server.mjs`, 31.2kb). |
| Full automated test suite | `npm test` | **Passed** | **46 / 46 tests passed**, `0` failed, `0` skipped (`tsx --test`, 39.67s). |
| Seed script dry run | `npx tsx scripts/seed.ts --dry-run` | **Passed** | Emitted 6 synthetic records with unique UTC timestamps. |
| Live production server HTTP & security checks | `NODE_ENV=production PORT=3099 node build/server.mjs` | **Passed** | Verified `/api/health` (`200`), `/` (`200`), `/favicon.svg` (`200`), `/server.mjs` SPA fallback (`200` HTML), `401` unauth, `400` bad patientId, `404` unknown API, `400` malformed JSON, `413` >16KB payload, and security headers (`nosniff`, `Referrer-Policy`, `Cache-Control: no-store`, no `X-Powered-By`). |
| Live browser UI check (landing / sign-in view) | Browser subagent on `http://127.0.0.1:3099` | **Passed** | Desktop (`1440x900`) & mobile (`390x844`): `0` console errors, `0` page errors, `0px` horizontal overflow; interactive preview tabs, FAQ accordion, and mobile nav drawer worked. (Observed 2 aborted Firestore `Listen/channel` XHR requests from `testConnection()`.) |
| Dependency vulnerability scan | `npm audit --json` | **Passed with Warnings** | `0` critical, `5` high (all transitive via `@grpc/grpc-js` under `firebase` / `@firebase/rules-unit-testing`). |
| Firestore Emulator security & persistence tests | `npm run test:rules:emulator` | **Blocked by Missing External Tool** | Exited 1: `'firebase' is not recognized` (`firebase-tools` CLI not installed locally). |
| Live Google OAuth Sign-In & Cloud Firestore persistence | Interactive browser session | **Not Tested (Blocked by External Auth)** | Requires human-authorized Google session and configured Firebase Auth authorized domain. |
| Live authenticated dashboard chart & table in real browser | Interactive browser session | **Not Tested (Blocked by External Auth)** | Covered in RTL/`jsdom` (`REQ-4`, `REQ-5`, `frontend.interactive.test.tsx`); live Chromium dashboard awaits Google Sign-In. |

---

## Detailed `npm test` Breakdown (46 / 46 Passed)

| Test File | Passed | Failed | Scope Verified |
| :--- | :---: | :---: | :--- |
| `tests/acceptance.aidenai.test.tsx` | 6 | 0 | `REQ-1` through `REQ-6` (5+ logs restart persistence, POST boundaries + `413`/`400`/`401`, GET isolation + tie-breaking, full workspace RTL flow, 400/401/403/500/503/network/double-submit, 30-day UTC chart math & TZ boundaries). |
| `tests/analytics.test.ts` | 4 | 0 | `computeDailyAverageSeries`, `computeSummaryMetrics`, `sortSymptomsAscending`, `buildSyntheticPayloads`. |
| `tests/api.test.ts` | 14 | 0 | `POST`/`GET` Express API, auth/isolation, `X-Idempotency-Key`, 10s fingerprint burst guard, `409 DUPLICATE_IN_FLIGHT`, IP/UID rate limits + `/api/health` exemption, >1000 desc, future/pre-2000 timestamp, `text/plain` `400`, invalid `:patientId`, per-router monotonic clock isolation. |
| `tests/auth.test.ts` | 4 | 0 | `extractBearerToken` and `createFirebaseAuthVerifier` error/claim mapping. |
| `tests/firestore.rules.test.ts` | 3 | 0 | Static invariant checks on `firestore.rules` vs `firebase-blueprint.json`. |
| `tests/firestoreRepository.test.ts` | 4 | 0 | Firestore REST `:commit`, >500-doc `:runQuery` cursor pagination (500, 650, 1001 docs), error mapping, `PAGINATION_LIMIT_EXCEEDED`. |
| `tests/frontend.interactive.test.tsx` | 6 | 0 | RTL/`jsdom` `SymptomForm` validation, double-click lock, local-to-UTC conversion, error/re-auth UI, `SymptomHistoryTable` search/filters/ordering, `SeverityChart` empty & populated rendering. |
| `tests/frontend.test.tsx` | 5 | 0 | Shared validation, local-to-UTC helper, `api.ts` retry/error typing, SSR table ordering & summary cards. |
| **Total** | **46** | **0** | **Executed after all final code & test edits** |
