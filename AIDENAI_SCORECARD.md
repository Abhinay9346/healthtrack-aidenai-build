# HealthTrack — Independent AidenAI Rubric Scorecard

**Grading Policy:** Conservative, evidence-based engineering evaluation against the official AidenAI AI/ML Intern Build Round rubric. Full marks are **not** awarded merely for feature presence; every deduction and source of grading uncertainty is explicitly justified below.

---

## Summary Score Table

| Rubric Category | Weight | Estimated Score | Score Range (Uncertainty) | Status & Primary Rationale |
| :--- | :---: | :---: | :---: | :--- |
| **1. Requirement Coverage** | 26% | **24.0 / 26** | 23.0 – 25.5 | All MUST, SHOULD, and COULD functional requirements are implemented and verified offline + in Firestore Emulator; `-2.0` deduction because live interactive Google OAuth E2E against production Cloud Firestore has not yet been human-verified. |
| **2. Technical Explanation** | 18% | **14.5 / 18** | 12.0 – 17.5 | Written architecture docs (`README.md`, `SECURITY_AUDIT.md`, `security_spec.md`) explain trade-offs clearly, **but** this rubric weight is primarily evaluated during the candidate's demo video / technical interview. Conservative mid-high estimate with high uncertainty. |
| **3. Code Quality & Architecture** | 16% | **14.8 / 16** | 14.0 – 15.5 | Clean modular separation (`server/`, `src/shared/`, `src/lib/`, `src/components/`), shared Zod schemas, dependency injection (`createApiApp`), strict TypeScript (`0` errors), clean `esbuild` Node 22 bundle. Minor deductions (`-1.2`): main JS bundle is ~1.79MB (524KB gzipped, no route/chart code-splitting) and `vite.config.ts` triggers a Vite 8 `__dirname` deprecation warning. |
| **4. Code Walkthrough** | 10% | **8.0 / 10** | 6.5 – 9.5 | Codebase is well-organized and easy to walk through live, **but** live verbal walkthrough quality cannot be measured from static files alone. Conservative estimate pending candidate walkthrough recording. |
| **5. Testing** | 9% | **8.3 / 9** | 8.0 – 8.7 | Strong automated breadth (`42/42` unit/API/REST pagination/RTL `jsdom`/acceptance + `7/7` real Firebase Firestore Emulator tests on OpenJDK 21). `-0.7` deduction because authenticated live Cloud Firestore + live Google Sign-In Playwright E2E could not be executed in the headless container. |
| **6. Security & Correctness** | 7% | **6.4 / 7** | 6.2 – 6.7 | Defense-in-depth (`firebase-admin/auth` + UID check + user-token Firestore forwarding + ESLint-verified & Emulator-tested `firestore.rules` + IP/UID rate limiting + idempotency + `413` body cap + live `403` unauth Firestore probe). `-0.6` deduction for documented Starter Tier limitation (`verifyIdToken` without `checkRevoked: true`) and in-memory rate-limit/idempotency stores (single-instance scope). |
| **7. Documentation & README** | 5% | **4.7 / 5** | 4.5 – 5.0 | Comprehensive, honest, synced `README.md` with architecture diagram, Key Technical Decisions, schema, sample API requests/responses, setup, seeding, verified test commands, limitations, and transparent AI disclosure. `-0.3` until live demo video link and GitHub clone URL are added. |
| **8. Git Hygiene** | 5% | **0.0 / 5** | 0.0 – 4.5 | **Current state: `0.0 / 5`** because `.git` is not initialized in this workspace container (`fatal: not a git repository`). Once the candidate initializes Git with clean, atomic commits (no build artifacts or secrets) and pushes to a public GitHub repository, this category can recover to **3.5 – 4.5 / 5** (capped slightly below 5.0 if history is squashed into a single commit rather than meaningful milestones). |
| **9. UX & Polish** | 4% | **3.7 / 4** | 3.5 – 3.9 | Crisp clinical navy/cobalt visual system, zero horizontal overflow on `390px` mobile & `1440px` desktop, zero console errors, custom vector brand logo + favicon, animated splash screen, accessible ARIA semantics, and `connectNulls={false}` clinical chart honesty. `-0.3` because authenticated dashboard visual rendering was verified in `jsdom` rather than a live signed-in Chromium session. |
| **TOTAL (Current Container State)** | **100%** | **84.4 / 100** | **77.7 – 96.3** | **Strong submission-ready engineering quality; blocked from 90+ primarily by missing Git repository/history and unrecorded live Google OAuth demo/walkthrough.** |

---

## Projected Score After Completing `AIDENAI_FINAL_CHECKLIST.md`

If the candidate completes the remaining human-only pre-submission items:
1. Initializes a clean public GitHub repository with logical milestone commits (`+3.5` to `+4.5` on Git Hygiene),
2. Completes the 5-minute live Google Sign-In + Cloud Firestore E2E verification & confirms reload persistence (`+1.5` on Requirement Coverage, `+0.5` on Testing, `+0.2` on UX),
3. Records a clear, confident demo + code walkthrough explaining key architectural decisions (defense-in-depth token forwarding, `__name__ ASC` cursor pagination, UTC day bucketing, `connectNulls={false}`, `firestore.rules` immutability),

**Projected Submission Score:** **~91 – 95 / 100** (depending on live verbal technical explanation & walkthrough delivery).

---

## Top Risks Evaluators Could Probe During Review

1. **Git History Authenticity (5%):** Pushing the entire repository in one giant `"initial commit"` looks weaker than 4–6 clean, logical commits (e.g., core schema/rules, backend API + pagination, React dashboard + analytics, landing UI + polish, automated + emulator tests, documentation).
2. **Auth Token Revocation (`checkRevoked`):** Be ready to explain clearly why `server/auth.ts` omits `checkRevoked: true` (Starter Tier IAM constraint for `roles/firebaseauth.viewer`), why 1-hour JWT expiration + Google x509 signature verification remain enforced, and how enabling it in production requires only a dedicated service account IAM binding.
3. **Single-Instance Rate Limit & Idempotency Memory Stores:** Be ready to explain that `SlidingWindowRateLimiter` and `IdempotencyStore` are clean in-memory implementations suitable for single-instance deployment, and how scaling horizontally to multiple Cloud Run replicas would swap the backing store to Redis / Cloud Memorystore behind the same interfaces.
4. **Client Bundle Size (~1.79MB raw / 524KB gzip):** Driven primarily by Recharts + Motion + Firebase SDK. Worth mentioning during walkthrough that route/dashboard `React.lazy()` code-splitting is the straightforward next optimization.
5. **Live Authorized Domains:** If an evaluator deploys or opens the preview URL, Firebase Auth requires that exact hostname in **Firebase Console → Authentication → Settings → Authorized domains** for `signInWithPopup` to succeed.
