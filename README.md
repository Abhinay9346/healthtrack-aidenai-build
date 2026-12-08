# HealthTrack — AidenAI Build Round Submission

**AI/ML Intern | AidenAI Build Round | December 2026**

HealthTrack is a full-stack web application developed as part of the **AidenAI AI/ML Intern Build Round**. The application addresses the problem statement provided by AidenAI: building a patient symptom-tracking system that allows patients to record symptoms, monitor severity over time, and share structured information with healthcare providers.

The implementation covers symptom logging, input validation, patient-specific data access, chronological history, and 30-day severity analytics.
 
**Candidate:** Nagireddi Abhinay  
**Role:** AI/ML Intern  
**Organization:** AidenAI  
**Submission:** HealthTrack — Patient Symptom Tracker

**Repository:** [GitHub Repository](https://github.com/Abhinay9346/healthtrack-aidenai-build)

**Live Link:** [Website](https://aidenhealthtrack.ai.studio/)

---

## 1. Problem Statement

The AidenAI Build Round required a web application that enables patients to log and track symptoms over time, with visualizations and insights that can support communication with healthcare providers.

The core requirements included:

- A symptom-log data model containing patient ID, symptom description, severity, and timestamp.
- An API endpoint to submit symptom entries with input validation.
- An API endpoint to retrieve a patient's symptom history in ascending timestamp order.
- A frontend for entering symptoms and viewing records in a chronological table.
- Frontend error handling for failed submissions.
- An optional line chart showing average symptom severity over the previous 30 days.

## 2. Implemented Features

### Symptom Management
- Record symptom descriptions and severity scores from 1 to 10.
- Select the date and time associated with a symptom.
- Validate entries before submission.
- Store symptom records in Cloud Firestore.
- Prevent duplicate submissions through idempotency handling.

### Patient Dashboard
- Display total symptom entries.
- Calculate average recorded severity.
- Show the latest symptom entry.
- Display symptom history in ascending chronological order, with the newest record at the bottom.
- Search and filter symptom records.

### 30-Day Severity Analytics
- Display daily average severity through a line chart.
- Calculate averages using actual symptom records.
- Preserve missing days as gaps rather than treating them as zero-severity days.

### Authentication and Security
- Google Sign-In using Firebase Authentication.
- Server-side Firebase ID token verification.
- Patient UID ownership validation.
- Firestore security rules for patient-specific data access.
- API request validation and rate limiting.
- Duplicate-submission protection.

## 3. Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| Styling | Tailwind CSS v4 |
| UI and icons | Motion, Lucide React |
| Visualization | Recharts |
| Backend | Node.js 22+, Express |
| Validation | Zod |
| Authentication | Firebase Authentication |
| Database | Cloud Firestore |
| Testing | Node.js Test Runner, React Testing Library, jsdom |
| Build tools | Vite, esbuild, TypeScript |

## 4. Application Architecture

The application uses a modular full-stack architecture with a React frontend and an Express API.

```text
HealthTrack/
│
├── server.ts
├── server/
│   ├── app.ts
│   ├── auth.ts
│   ├── config.ts
│   ├── firestoreRepository.ts
│   ├── idempotency.ts
│   ├── rateLimit.ts
│   └── routes/
│       └── symptoms.ts
│
├── src/
│   ├── components/
│   ├── context/
│   ├── lib/
│   └── shared/
│       ├── types.ts
│       ├── validation.ts
│       └── analytics.ts
│
├── scripts/
│   └── seed.ts
│
├── tests/
│   ├── acceptance.aidenai.test.tsx
│   ├── api.test.ts
│   ├── analytics.test.ts
│   ├── auth.test.ts
│   ├── firestoreRepository.test.ts
│   ├── firestore.rules.test.ts
│   ├── firestore.rules.emulator.test.ts
│   ├── frontend.test.tsx
│   └── frontend.interactive.test.tsx
│
├── public/
├── firestore.rules
├── firebase.json
├── security_spec.md
├── SECURITY_AUDIT.md
├── package.json
└── README.md
```

## 5. Key Technical Decisions

### 5.1 Authentication and Patient Isolation

Firebase Authentication handles user sign-in. The Express API verifies Firebase ID tokens before processing protected requests.

The authenticated user's UID must match the patient ID in the request. The same authenticated user token is forwarded to the Firestore REST API, allowing Firestore security rules to enforce ownership at the database layer.

### 5.2 Input Validation

Zod schemas are shared across the frontend and backend to maintain consistent validation.

The API validates:
- Non-empty symptom descriptions.
- Severity values between 1 and 10.
- Valid timestamps.
- Valid patient identifiers.
- Request payload size.

### 5.3 Timestamp Consistency

The application converts local date-time input into UTC ISO 8601 timestamps before storing records.

This supports consistent chronological sorting and date-based analytics.

### 5.4 Chronological Retrieval and Pagination

Symptom records are retrieved in ascending chronological order. The Firestore repository uses cursor-based pagination to retrieve records across multiple pages instead of relying on a single limited query.

### 5.5 Analytics Accuracy

The 30-day analytics engine calculates daily averages using recorded symptom entries. Days without records remain unpopulated rather than being assigned artificial zero values.

### 5.6 Production Build

Vite builds the frontend, while esbuild bundles the Express server into an ESM production artifact.

This separates frontend and backend build outputs and supports production startup using Node.js 22+.

## 6. Data Model

**Firestore collection:** `symptomLogs`

| Field | Type | Description |
|---|---|---|
| `id` | String | Unique symptom-log identifier |
| `patientId` | String | Firebase UID of the patient |
| `description` | String | Patient-reported symptom description |
| `severity` | Integer | Severity score from 1 to 10 |
| `timestamp` | Timestamp | Time associated with the symptom |
| `createdAt` | Timestamp | Server-generated creation timestamp |

Symptom records are append-only under the configured Firestore security rules.

## 7. API Endpoints

All symptom endpoints require a valid Firebase ID token.

### Create a symptom entry

`POST /api/patients/:patientId/symptoms`

Example request:

```json
{
  "description": "Mild morning headache",
  "severity": 3,
  "timestamp": "2026-12-05T08:15:00.000Z"
}
```

The API validates the request, verifies patient ownership, and persists the entry.

### Retrieve patient symptom history

`GET /api/patients/:patientId/symptoms`

Returns the patient's symptom records sorted in ascending timestamp order.

### Health check

`GET /api/health`

Returns the API service status.

## 8. Setup and Execution

### Prerequisites

- Node.js 22 or later
- npm
- Firebase project with Authentication and Cloud Firestore configured

### Installation

```bash
git clone https://github.com/Abhinay9346/healthtrack-aidenai-build.git

cd healthtrack-aidenai-build

npm install
```

### Start development server

```bash
npm run dev
```

The application runs at:

`http://localhost:3000`

### Production build

```bash
npm run build
```

Start the production server:

**Windows PowerShell**

```powershell
$env:NODE_ENV="production"
npm start
```

**macOS / Linux**

```bash
NODE_ENV=production npm start
```

### Firebase Configuration

Configure the Firebase project for Authentication and Cloud Firestore. Ensure Google Sign-In is enabled and the local or deployed application domain is included in Firebase Authentication's authorized domains.

The project uses Firebase client configuration and server-side authentication verification. Keep private credentials and environment-specific secrets out of source control.

## 9. Testing and Verification

The implementation includes automated tests covering API behavior, validation, authentication, Firestore repository behavior, frontend interactions, analytics, and acceptance requirements.

Run the test suite:

```bash
npm test
```

**Latest recorded automated test result:** 46/46 tests passed.

Run TypeScript checks:

```bash
npm run lint
```

Run Firestore rules linting:

```bash
npm run lint:rules
```

Run Firestore emulator tests:

```bash
npm run test:rules:emulator
```

The emulator test suite requires the Firebase CLI and a compatible Java installation.

Build the application:

```bash
npm run build
```

## 10. AI Tools and Usage Disclosure

AI tools were used as development assistants during this Build Round. They supported implementation, code analysis, debugging, testing, and documentation. Technical decisions, integration, review, and verification were carried out as part of the submission process.

| AI Tool | How It Was Used |
|---|---|
| Google AI Studio | Initial application generation, implementation assistance, and exploring the application structure. |
| Antigravity | Codebase inspection, debugging, code refinement, regression testing, and reviewing implementation quality. |
| ChatGPT | Requirement analysis, architecture discussions, validation and security review, test planning, Git troubleshooting, and README documentation. |

### My Contribution and Verification

I used these tools as development assistants rather than treating their generated output as automatically correct.

My work during the Build Round included:

- Translating the AidenAI problem statement into application requirements.
- Reviewing and refining the generated application structure.
- Working through frontend, backend, authentication, and database integration.
- Reviewing patient isolation, validation, timestamp handling, and API behavior.
- Addressing defects identified during testing.
- Running the automated test suite, TypeScript checks, Firestore rules linting, and production build.
- Reviewing the Git repository, commit history, and final documentation.

The final submission reflects the implementation and engineering decisions made during the Build Round, with AI assistance disclosed above.

## 11. Submission

This repository contains the source code, application configuration, automated tests, security rules, and setup documentation for the AidenAI Build Round task.

**Candidate:** Nagireddi Abhinay  
**Position:** AI/ML Intern  
**Build Round Project:** HealthTrack — Patient Symptom Tracker

[View the GitHub Repository](https://github.com/Abhinay9346/healthtrack-aidenai-build)

---

*Developed as a technical assessment submission for the AidenAI AI/ML Intern Build Round.*
