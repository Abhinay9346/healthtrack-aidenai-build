# HealthTrack — Release & GitHub Publication Checklist

Complete the following items before initializing Git, publishing to GitHub, or submitting.

---

## 1. Automated & Local Audit Items (Completed in This Audit)

- [x] Fixed `npm install` `ERESOLVE` conflict (`esbuild: ^0.28.0` in `package.json`) and generated `package-lock.json`.
- [x] Fixed Windows `npm run clean` compatibility (`fs.rmSync` in `package.json`).
- [x] Scoped monotonic timestamp generator per router instance (`server/routes/symptoms.ts`).
- [x] Sanitized unhandled API error logging (`server/app.ts`).
- [x] Cleared stale `SymptomForm` success banner on severity/timestamp edits (`src/components/SymptomForm.tsx`).
- [x] Added regression tests in `tests/api.test.ts` and `tests/frontend.interactive.test.tsx`.
- [x] Executed `npm run lint` (`0` errors) and `npm run lint:rules` (`0` errors).
- [x] Executed `npm test` (`46/46` passed).
- [x] Executed `npm run build` (`dist/` + `build/server.mjs` succeeded) and live production server HTTP checks (`200`/`400`/`401`/`404`/`413` + security headers).
- [x] Verified landing/sign-in UI in headless browser at `1440x900` and `390x844` (`0` console errors, `0` horizontal overflow).

---

## 2. Manual Pre-Publication Workspace Cleanup

- [ ] Remove the leftover `.aistudio/` directory (~3.03 MB of temporary `.tempmedia` artifacts from the downloaded ZIP) if you want a completely clean local folder (`.gitignore` already excludes `.aistudio/`, `node_modules/`, `dist/`, `build/`, and `.env*`).
- [ ] Verify no `.env`, service-account JSON, or private key files exist in the project root before running `git add`.

---

## 3. Manual Verification Blocked by External Dependencies / Auth

- [ ] **Run Firestore Rules Emulator Suite:**
  Install Firebase CLI (`npm install -g firebase-tools`), confirm Java 21+ is on `PATH`, and run:
  ```bash
  npm run test:rules:emulator
  ```
- [ ] **Verify Firebase Console Authorized Domains:**
  In Firebase Console for project `augmented-sign-n8chg` → **Authentication → Settings → Authorized domains**, confirm `localhost` and any deployment domain are authorized.
- [ ] **Verify Live Google Sign-In & Cloud Firestore Persistence (Synthetic Data Only):**
  1. Run `npm run build` and start production server (`$env:NODE_ENV="production"; npm start` in PowerShell or `NODE_ENV=production npm start` in bash).
  2. Open `http://localhost:3000`, sign in with Google, and submit/seed 5+ synthetic entries.
  3. Hard-reload the page and verify logs persist from Cloud Firestore in ascending UTC order (newest at the bottom) and update the 30-day average chart.
  4. Verify cross-patient `GET /api/patients/<other-uid>/symptoms` with your Bearer token returns `403 PATIENT_ISOLATION_VIOLATION`.

---

## 4. Git Initialization & GitHub Publication (User-Controlled)

Do not commit `node_modules/`, `dist/`, `build/`, `.env*`, or `.aistudio/`. Verify `git status` before every commit:

```bash
git init -b main
git status
git add .gitignore .env.example package.json package-lock.json tsconfig.json vite.config.ts eslint.config.mjs index.html public/
git add firebase.json firebase-applet-config.json firebase-blueprint.json firestore.rules
git add server.ts server/ src/ scripts/ tests/
git add README.md SECURITY_AUDIT.md security_spec.md FINAL_AUDIT_REPORT.md FINAL_TEST_RESULTS.md RELEASE_CHECKLIST.md
git status
# Review staged files, then commit and push to your public GitHub repository
```
