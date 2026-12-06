# HealthTrack — Final Pre-Submission Checklist (AidenAI Build Round)

Everything verifiable inside the automated container (`42/42` test suite, `7/7` real Firestore Emulator suite, `0` TS/ESLint errors, Node 22 production startup, `413` fix, desktop/mobile Chromium audit, live unauth Firestore `403` probe) is **complete**.

Complete the following remaining human-only items before submitting:

---

## 1. Initialize Clean Git Repository & Public GitHub Repo (Fixes 0/5 Git Hygiene)

Verify `.gitignore` excludes `node_modules/`, `dist/`, `build/`, `.env*`, `.playwright-cli/`, and `.aistudio/` (already updated). Never commit `.env` or any credentials.

```bash
# 1. Initialize Git locally
git init -b main

# 2. Verify no build artifacts, logs, or secrets are untracked
git status

# 3. Create logical, readable commits (avoid a single giant commit if practical)
git add package.json package-lock.json tsconfig.json vite.config.ts eslint.config.js .gitignore .env.example index.html public/
git commit -m "chore: configure React 19, Vite, TypeScript, Tailwind CSS, and Node 22 build scripts"

git add firebase.json firebase-applet-config.json firebase-blueprint.json firestore.rules security_spec.md
git commit -m "feat(security): add Cloud Firestore schema blueprint and default-deny security rules"

git add server.ts server/ src/shared/ scripts/
git commit -m "feat(api): implement authenticated Express symptom API, cursor pagination, validation, rate limiting, and UTC analytics"

git add src/
git commit -m "feat(ui): build HealthTrack landing experience, branded splash screen, symptom workspace, and 30-day trend chart"

git add tests/
git commit -m "test: add unit, API, Firestore REST pagination, RTL interactive, AidenAI acceptance, and Firestore Emulator test suites"

git add README.md SECURITY_AUDIT.md FINAL_RELEASE_REPORT.md AIDENAI_ACCEPTANCE_REPORT.md AIDENAI_SCORECARD.md AIDENAI_FINAL_CHECKLIST.md
git commit -m "docs: add architecture documentation, security audit, and AidenAI acceptance evaluation"

# 4. Push to a PUBLIC GitHub repository
git remote add origin https://github.com/<your-username>/healthtrack.git
git push -u origin main
```

---

## 2. Live Interactive Google Sign-In & Cloud Firestore E2E Check (5 Minutes)

Run the production server locally (`npm run build && NODE_ENV=production npm start`) or open your deployed URL:

- [ ] Confirm `localhost` (and your deployed domain, if applicable) is listed under **Firebase Console → Authentication → Settings → Authorized domains** for project `augmented-sign-n8chg`.
- [ ] Click **Continue with Google** and sign in with a test Google account (verified email).
- [ ] Verify the empty state renders cleanly (`0 of 30 days logged`).
- [ ] Click **Seed 6 Synthetic Demo Logs** (or manually enter 5+ synthetic entries with distinct descriptions and severities `1`–`10`).
- [ ] Submit one new manual entry via **Record Symptom Entry** and confirm:
  - [ ] Button disables with `Saving entry...` during submission.
  - [ ] Success banner appears and new entry lands at the **bottom** of the Symptom History table.
  - [ ] 30-day Recharts severity trend line updates with the exact UTC daily average (unrecorded days stay blank).
- [ ] **Hard-reload the browser (`Cmd/Ctrl + Shift + R`)** and confirm all synthetic records persist from live Cloud Firestore in ascending UTC order.
- [ ] Open DevTools Console/Network and confirm `0` console errors and `GET /api/patients/<your-uid>/symptoms` returns `200 OK`.
- [ ] Optional cross-patient isolation check: in DevTools or `curl`, send your valid Bearer token to `GET /api/patients/other_synthetic_uid/symptoms` and confirm `HTTP 403 PATIENT_ISOLATION_VIOLATION`.

---

## 3. Demo & Code Walkthrough Recording (Covers 28% Combined Rubric Weight)

Structure a crisp **5–7 minute** walkthrough hitting every point evaluators grade:

1. **Live Demo (2 min):**
   - Landing page → Google Sign-In → empty state → log synthetic symptom (show validation error on empty input, then valid submission, loading spinner, newest entry at bottom) → show 30-day chart hover tooltip & blank unrecorded days → hard-reload browser to prove real Cloud Firestore persistence.
2. **Architecture & Key Technical Decisions (2 min):**
   - Walk through `server/routes/symptoms.ts` → `server/auth.ts` (`verifyIdToken`) → `server/firestoreRepository.ts` (user-token REST forwarding + `__name__ ASC` cursor pagination solving the 500-doc truncation trap) → `firestore.rules` (default-deny, verified email, strict field allowlist, append-only immutability).
   - Explain `src/shared/validation.ts` (`localDateTimeInputToUtcIso` & `parseUtcTimestamp`) and `src/shared/analytics.ts` (UTC calendar-day bucketing, `connectNulls={false}`).
3. **Testing, Security & Trade-offs (1–2 min):**
   - Show `npm test` (`42/42 PASS`) and `npm run test:rules:emulator` (`7/7 PASS` on real Firestore Emulator).
   - Mention trade-offs candidly: `checkRevoked` Starter Tier IAM constraint, in-memory rate limiter/idempotency vs Redis for multi-instance scaling, and lazy code-splitting for the client bundle.

---

## 4. Final README & Submission Link Polish

- [ ] Add your public GitHub repository URL and demo video link to your AidenAI submission form (and optionally at the top of `README.md`).
- [ ] Confirm in an incognito browser window that your GitHub repo is **Public**, renders `README.md` cleanly, and contains **no** `.env` files, private keys, or real patient data.
- [ ] Run one final sanity check on a clean clone before submitting:
  ```bash
  npm install && npm run lint && npm run lint:rules && npm test && npm run build
  ```
