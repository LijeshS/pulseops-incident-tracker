# PulseOps

**Live demo:** https://pulseops-incident-tracker.vercel.app

An incident and on-call runbook tracker built on the MERN stack (MongoDB, Express, React, Node.js).

## Features and Functionality

- **Incident dashboard** with open and resolved counts, active SEV-1/SEV-2 incidents and average MTTR
- **Search and filters** by text, status, severity and service
- **Incident lifecycle** (Open → Investigating → Mitigated → Resolved), enforced by the server
- **Guardrails**: a root cause is required to resolve, and a regression note is required to reopen
- **Runbook library** to create step-by-step response procedures with command hints
- **Runbook checklists** attached to incidents, with completion times for each step
- **Audit timeline** of status changes, completed steps and investigation notes
- **Post-mortem export** as Markdown for resolved incidents
- **REST API** with request validation and a consistent error format

## Screenshots

Try it live: https://pulseops-incident-tracker.vercel.app

### Incident dashboard
![Incident dashboard with summary metrics and a list of six incidents](docs/screenshots/dashboard.png)

### Incident details, runbook checklist and timeline
![A mitigated SEV-2 incident with its lifecycle stepper, runbook checklist and timeline](docs/screenshots/incident-detail.png)

### Runbook library
![Runbook library grouped by service, with a form to create a runbook](docs/screenshots/runbooks.png)

## 1. Project Overview & Practical Problem Solved

During a production outage, the facts about the incident are usually scattered across chat threads, wiki pages and people's memory. Responders lose time finding the right runbook, nobody is sure which mitigation steps have already been tried, and the post-mortem gets reconstructed by hand days later.

PulseOps keeps one record per incident:

| Problem during an outage | What PulseOps does |
|---|---|
| "Who is running this, and how bad is it?" | Each incident has a commander, a service and a severity from `SEV-1` to `SEV-4` |
| "Which steps have we already tried?" | A runbook is snapshotted into the incident as a checklist with completion timestamps. Later edits to the runbook do not change it |
| "Is this actually fixed?" | A server-enforced lifecycle. Resolving requires a root cause, and reopening requires a regression note |
| "What happened, and when?" | Status changes, checklist updates and investigation notes are recorded in an append-only timeline |
| "We still need to write the post-mortem." | A resolved incident exports as a Markdown post-mortem |
| "Are we getting faster?" | The dashboard shows open and resolved counts, active SEV-1/SEV-2 incidents and average MTTR |

## 2. Tech Stack & SDLC Architecture Summary

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 8, React Router 6, Tailwind CSS 4, Lucide React |
| Backend | Node.js (ES modules), Express 5, Zod 4 |
| Database | MongoDB with Mongoose 9 |
| Testing | `node:test`, `node:assert/strict`, Supertest |
| Linting | oxlint (frontend) |

### Architecture

```text
React SPA (:5173)
      │  REST / JSON
      ▼
Express API (:5000)
  routes ─▶ Zod validation ─▶ controllers ─▶ services ─▶ Mongoose models
                                                │
                                                └─▶ state machine
      │
      ▼
MongoDB (:27017)
```

### Incident lifecycle

```mermaid
stateDiagram-v2
    [*] --> Open
    Open --> Investigating
    Investigating --> Mitigated
    Investigating --> Resolved: rootCause required
    Mitigated --> Resolved: rootCause required
    Mitigated --> Investigating: mitigation did not hold
    Resolved --> Investigating: regression note required
```

### SDLC phases

| Phase | Deliverable |
|---|---|
| 1. Requirements & System Design | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| 2. Backend Implementation | REST API, state machine, post-mortem generator, seed script in [`backend/`](backend/) |
| 3. Frontend Implementation | Dashboard, incident detail and runbook library in [`frontend/`](frontend/) |
| 4. Testing & QA | Unit and API integration tests in [`backend/tests/`](backend/tests/) |
| 5. Documentation & Release Readiness | This README |

Schemas, indexes, state transition rules and error codes are specified in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## 3. Local Setup & Execution Guide

### Prerequisites

- Node.js 22.12 or later (developed on Node.js 26)
- npm
- MongoDB reachable at `127.0.0.1:27017`, either installed locally or run with Docker:

  ```bash
  docker run -d --name pulseops-mongo -p 127.0.0.1:27017:27017 -v pulseops-mongo:/data/db mongo:8
  ```

### 1. Install dependencies

From the repository root:

```bash
cd backend
npm install

cd ../frontend
npm install
```

### 2. Set up `.env`

Create `backend/.env` from the example:

```powershell
# PowerShell
Copy-Item backend\.env.example backend\.env
```

```bash
# macOS / Linux / Git Bash
cp backend/.env.example backend/.env
```

| Variable | File | Default | Purpose |
|---|---|---|---|
| `PORT` | `backend/.env` | `5000` | API port |
| `MONGO_URI` | `backend/.env` | `mongodb://127.0.0.1:27017/pulseops` | MongoDB connection string |
| `NODE_ENV` | `backend/.env` | `development` | The seed script refuses to run when set to `production` |
| `CORS_ORIGIN` | `backend/.env` | `http://localhost:5173` | Optional. The browser origin allowed to call the API |
| `VITE_API_URL` | `frontend/.env` | `http://localhost:5000/api` | Optional. API base URL used by the frontend |

The frontend runs without a `.env` file.

### 3. Seed sample data

```bash
cd backend
npm run seed
```

This adds 3 runbooks and 6 incidents. It is idempotent and does not delete or overwrite existing records.

### 4. Start the backend on `:5000`

```bash
cd backend
npm run dev     # restarts on file changes
# or
npm start
```

### 5. Start the frontend on `:5173`

In a second terminal:

```bash
cd frontend
npm run dev
```

Open <http://localhost:5173> and enter your name in the **Acting as** field. It is recorded as the author on timeline entries.

> If Vite starts on a different port because 5173 is taken, set `CORS_ORIGIN` in `backend/.env` to that origin and restart the backend.

### 6. Run the tests

With MongoDB running:

```bash
cd backend
npm test
```

The suite has 72 tests. It uses `pulseops_test` and a temporary `pulseops_test_*` database, and does not touch the `pulseops` development database.

### Other commands

| Command | Directory | Purpose |
|---|---|---|
| `npm run build` | `frontend/` | Production build into `frontend/dist/` |
| `npm run lint` | `frontend/` | Run oxlint |
| `npm run preview` | `frontend/` | Serve the production build (port 4173; set `CORS_ORIGIN` to match) |

### Deploying to Vercel + MongoDB Atlas

The repository deploys as one Vercel project: the frontend as static files and the Express API as a serverless function under `/api` (see `vercel.json` and `api/index.js`).

> **There is no authentication.** Anyone who can open the deployed URL can read, change and delete data. Use it for a demo with sample data only.

1. **Database.** Create a free cluster at [MongoDB Atlas](https://www.mongodb.com/atlas), add a database user, and allow access from `0.0.0.0/0` under Network Access (Vercel functions have no fixed IP). Copy the connection string and put the database name in it:

   ```text
   mongodb+srv://<user>:<password>@<cluster-host>/pulseops?retryWrites=true&w=majority
   ```

2. **Vercel project.** At <https://vercel.com/new>, import this repository. Leave the Root Directory as the repository root; build settings come from `vercel.json`.
3. **Environment variable.** Add `MONGO_URI` with the connection string from step 1. `VITE_API_URL` is not needed, because production builds call `/api` on the same domain.
4. **Deploy**, then open `https://<your-project>.vercel.app`.
5. **Sample data (optional).** Run the seed from your machine against Atlas (PowerShell):

   ```powershell
   cd backend
   $env:MONGO_URI = "<your Atlas connection string>"
   npm run seed
   Remove-Item Env:MONGO_URI
   ```

## 4. API Endpoints Reference

Base URL: `http://localhost:5000/api`

### Incidents

| Method | Endpoint | Description | Request | Success | Errors |
|---|---|---|---|---|---|
| `GET` | `/incidents` | List incidents, newest first | Query: `status`, `severity`, `service`, `page`, `limit` (max 100) | `200` | `400` |
| `POST` | `/incidents` | Log an incident | `title`, `service`, `commander`, `author`, `severity` (optional with a runbook), `runbookId?` | `201` | `400`, `404` |
| `GET` | `/incidents/metrics` | Counts and average MTTR in minutes | Query: `service`, `from`, `to` (all optional) | `200` | `400` |
| `GET` | `/incidents/:id` | Get one incident with checklist and timeline | None | `200` | `400`, `404` |
| `PATCH` | `/incidents/:id` | Edit fields or attach a runbook | `author` and at least one of `title`, `service`, `severity`, `commander`, `rootCause`, `runbookId` | `200` | `400`, `404`, `409` |
| `PATCH` | `/incidents/:id/status` | Move to another lifecycle state | `status`, `author`, `note?`, `rootCause?` | `200` | `400`, `404`, `409` |
| `PATCH` | `/incidents/:id/checklist/:stepOrder` | Check or uncheck a step | `completed`, `author` | `200` | `400`, `404`, `409` |
| `POST` | `/incidents/:id/notes` | Add an investigation note | `note`, `author` | `201` | `400`, `404` |
| `GET` | `/incidents/:id/postmortem` | Download the Markdown post-mortem (resolved incidents only) | None | `200` `text/markdown` | `400`, `404`, `409` |

### Runbooks

| Method | Endpoint | Description | Request | Success | Errors |
|---|---|---|---|---|---|
| `GET` | `/runbooks` | List runbooks | Query: `service`, `page`, `limit` (max 100) | `200` | `400` |
| `POST` | `/runbooks` | Create a runbook | `title`, `service`, `severityDefault`, `steps[]` of `{ stepOrder, instruction, commandHint? }` | `201` | `400` |
| `GET` | `/runbooks/:id` | Get one runbook | None | `200` | `400`, `404` |
| `PATCH` | `/runbooks/:id` | Edit a runbook | Any subset of the create fields | `200` | `400`, `404` |
| `DELETE` | `/runbooks/:id` | Delete a runbook | None | `204` | `400`, `404` |

### Response format

Successful JSON responses return `{ "success": true, "data": ... }`; list endpoints add a `meta` object with pagination details. Errors share one envelope:

```json
{
  "success": false,
  "error": {
    "code": "INVALID_STATE_TRANSITION",
    "message": "Cannot move incident INC-1001 from Open to Resolved.",
    "details": [{ "from": "Open", "to": "Resolved", "allowed": ["Investigating"] }]
  }
}
```

## 5. Known Limitations & Future Improvements

| Area | Current limitation | Possible improvement |
|---|---|---|
| Identity and access | Single workspace with no login, OAuth or RBAC. `author` is self-reported, so anyone who can reach the API can change data under any name. **Do not expose it to the public internet as is** | OAuth/OIDC sign-in, server-derived authors, role-based permissions, team workspaces |
| Live updates | No WebSocket push. Other responders' changes appear after a refresh, navigation or a conflicting action | WebSocket or Server-Sent Events updates |
| Timestamps | Stored and exported in UTC, while the UI displays the browser's local time. The same event can show different clock times in the app and in the post-mortem | A per-user or per-workspace timezone setting, with the zone labelled in the UI |
| MTTR accuracy | Measured from when the incident was logged (`createdAt`), which may be later than when the outage began | An editable `startedAt` / detection time |
| Search and filtering | The dashboard loads all incidents and filters them in the browser | Server-side search with paginated results |
| Runbook management | The API supports editing and deleting runbooks, but the UI only lists and creates them | Edit and delete screens, runbook versioning |
| Alerting | Incidents are logged manually; no paging or on-call schedules | PagerDuty, Opsgenie or Slack integrations; escalation policies |
| Delivery | No CI pipeline or automated frontend tests in the repository | CI for tests, lint and build; component and end-to-end tests |
| Dependencies | `npm audit` reports advisories for React Router 6 and, in development only, for a nodemon dependency | Evaluate the React Router 7 upgrade and re-audit before deployment |

## 6. Code0 (`frigga.code0`) Development Activity Log

> Replace each `[verify/customize]` marker with details from your own Code0 sessions in VS Code, and delete any entry where Code0 was not used. The verification notes describe checks run on this project; confirm or rerun them before presenting them as your own.

### Entry 1: Requirements & System Design

- **Activity & SDLC Phase:** Phase 1. Defining workflows, Mongoose schemas, the REST contract and the folder structure in `docs/ARCHITECTURE.md`.
- **How Code0 Assisted:** `[verify/customize: prompt used, what Code0 suggested, what you kept or changed]`
- **What Was Independently Verified:** Design checked against the installed packages and existing scaffold. `[verify/customize: your own review]`
- **Final Outcome:** An architecture document that guided Phases 2 to 4 and was updated as the design changed.

### Entry 2: Backend API & State Machine

- **Activity & SDLC Phase:** Phase 2. Express API, Mongoose models, lifecycle state machine, metrics and seed script.
- **How Code0 Assisted:** `[verify/customize: files or functions, suggestions accepted or rejected]`
- **What Was Independently Verified:** Seed run twice against MongoDB with no duplicate records; all state transition combinations covered by unit tests. `[verify/customize: your own manual checks]`
- **Final Outcome:** A working REST API with enforced transitions, sequential incident codes and a standard error envelope.

### Entry 3: Frontend Implementation

- **Activity & SDLC Phase:** Phase 3. Dashboard, incident detail page, runbook library and API client.
- **How Code0 Assisted:** `[verify/customize: components or problems Code0 helped with]`
- **What Was Independently Verified:** `npm run build` and `npm run lint` pass; main workflows exercised in a browser against the real API, including resolve, reopen and post-mortem download. `[verify/customize: your own UI testing]`
- **Final Outcome:** A React UI covering the incident lifecycle from logging through post-mortem export.

### Entry 4: Testing & Bug Fixing

- **Activity & SDLC Phase:** Phase 4. API integration tests and edge-case fixes.
- **How Code0 Assisted:** `[verify/customize: test generation, debugging or review help]`
- **What Was Independently Verified:** Four bugs reproduced with failing tests before being fixed: checklist overwrite through an uppercase runbook ID, broken post-mortem table escaping, and `500` responses for malformed URL encoding and for an unsupported charset. `[verify/customize: your own test run and date]`
- **Final Outcome:** 72 of 72 tests passing with `npm test`.

### Entry 5: Documentation & Release Readiness

- **Activity & SDLC Phase:** Phase 5. README, API reference and repository hygiene.
- **How Code0 Assisted:** `[verify/customize: drafting, editing or checklist help]`
- **What Was Independently Verified:** `.gitignore` rules for `node_modules`, `.env` and `dist` checked in both packages. `[verify/customize: followed the setup guide on your machine]`
- **Final Outcome:** A documented project with setup instructions, an endpoint reference and stated limitations. `[verify/customize: release tag, demo link or submission date]`
