# PulseOps: Architecture & System Design

| | |
|---|---|
| **Project** | PulseOps, a MERN Incident & On-Call Runbook Tracker |
| **SDLC phase** | 5: Documentation & Release Readiness |
| **Status** | Backend and frontend implemented, tested and documented. |
| **Project root** | `C:\Project\File\pulseops-incident-tracker` |

## 0. Current Environment

Confirmed by inspecting the repository on 2026-12-16. Node.js `v26.15.0` is installed locally.

### `frontend/package.json` (present, `node_modules` installed)

| Package | Declared version | Type |
|---|---|---|
| `react` | `^19.3.1` | dependency |
| `react-dom` | `^19.3.1` | dependency |
| `vite` | `^8.4.3` | devDependency |
| `@vitejs/plugin-react` | `^6.3.1` | devDependency |
| `@vitejs/devtools` | `^0.9.2` | devDependency |
| `@vitejs/devtools-rolldown` | `^0.9.2` | devDependency |
| `@vitejs/devtools-vite` | `^0.9.2` | devDependency |
| `@types/react` | `^19.3.3` | devDependency |
| `@types/react-dom` | `^19.3.0` | devDependency |
| `oxlint` | `^1.97.0` | devDependency |

It is a stock Vite + React scaffold in JavaScript (`.jsx`), ESM (`"type": "module"`). No router, HTTP client, UI kit, test runner or dev proxy is configured.

### `backend/package.json`

ESM (`"type": "module"`).

| Package | Purpose | Type |
|---|---|---|
| `express` 5 | HTTP server; forwards rejected async handlers to error middleware | dependency |
| `mongoose` 9 | MongoDB ODM | dependency |
| `zod` 4 | Request validation at the API boundary | dependency |
| `cors` | Cross-origin access where the dev proxy is not used | dependency |
| `dotenv` | Loads `backend/.env` | dependency |
| `nodemon` | Restart on change for `npm run dev` | devDependency |

Tests use the built-in `node:test` runner, with `supertest` (devDependency) for HTTP assertions. Integration tests need MongoDB on `127.0.0.1:27017` and use a throwaway database.

---

## 1. Problem Statement & Core User Workflows

### 1.1 Problem statement

During a production outage, incident state tends to be scattered across chat, wikis and people's memory. Responders lose time finding the right runbook, nobody is sure which mitigation steps have already run, and the post-mortem is reconstructed by hand days later from incomplete evidence.

PulseOps provides a single record per incident that:

1. captures who is in charge, what is broken and how badly;
2. pins the relevant runbook to the incident as an executable checklist;
3. permits only valid lifecycle transitions and records each one; and
4. turns the recorded data into MTTR metrics and a post-mortem report.

### 1.2 Severity levels

| Severity | Meaning | Example |
|---|---|---|
| `SEV-1` | Critical: full outage or data loss | Checkout is down for all users |
| `SEV-2` | High: major feature impaired | Payments failing for one region |
| `SEV-3` | Medium: degraded, workaround exists | Search latency tripled |
| `SEV-4` | Low: minor or cosmetic | Internal dashboard chart not loading |

### 1.3 Workflow A: Log an incident

1. Responder submits `title`, `service`, `severity`, `commander` and optionally `runbookId`.
2. If `severity` is omitted and a runbook is selected, the runbook's `severityDefault` is used. If neither supplies a severity, the request is rejected.
3. The server assigns the next `incidentCode`, sets `status = Open`, and appends an `INCIDENT_CREATED` timeline entry.
4. The incident appears in the active incident list.

### 1.4 Workflow B: Attach and execute a runbook

1. A runbook is attached at creation, or later via `PATCH /api/incidents/:id`.
2. On attach, the server **copies** the runbook's steps into `checklistProgress`. Later edits to, or deletion of, the runbook do not change the incident's checklist.
3. Responders check steps off. Checking sets `completed = true` and a server-side `completedAt`; unchecking sets `completedAt = null`. Both are logged to the timeline.
4. Steps may be completed in any order, since real outages rarely follow the script.
5. The runbook may be replaced only while no step has been completed, so execution evidence cannot be silently discarded.

### 1.5 Workflow C: Lifecycle state machine

```mermaid
stateDiagram-v2
    [*] --> Open: incident created
    Open --> Investigating: responder engaged
    Investigating --> Mitigated: impact stopped
    Investigating --> Resolved: rootCause required
    Mitigated --> Resolved: rootCause required
    Mitigated --> Investigating: mitigation did not hold
    Resolved --> Investigating: regression note required
```

| From | To | Guardrail | Server side effects (plus a timeline entry) |
|---|---|---|---|
| `Open` | `Investigating` | none | none |
| `Investigating` | `Mitigated` | none | set `mitigatedAt` |
| `Investigating` | `Resolved` | non-blank `rootCause`, in the request or already stored | set `resolvedAt`; `mitigatedAt` stays `null` |
| `Mitigated` | `Resolved` | non-blank `rootCause`, in the request or already stored | set `resolvedAt` |
| `Mitigated` | `Investigating` | none | clear `mitigatedAt` |
| `Resolved` | `Investigating` | non-blank regression `note` | clear `mitigatedAt`, `resolvedAt` and `rootCause`; the previous root cause is copied to the timeline |

Invariants:

- Every other transition, including self-transitions, returns **409 `INVALID_STATE_TRANSITION`**.
- A legal move to `Resolved` without a `rootCause` returns **400 `ROOT_CAUSE_REQUIRED`**.
- Reopening without a note returns **400 `REGRESSION_NOTE_REQUIRED`**.
- Transition legality is checked before guardrails, so `Open -> Resolved` without a root cause is a 409.
- `status`, `mitigatedAt`, `resolvedAt`, `incidentCode` and `timeline` cannot be set through the generic `PATCH`.
- A status change and its timeline entries are written in **one atomic update**, conditioned on the status and `updatedAt` that were validated. If two responders race, one succeeds and the other receives a 409.
- A `Resolved` incident is frozen until reopened: field edits and checklist changes return **409 `INCIDENT_RESOLVED`**. Notes remain allowed for post-incident follow-up.

### 1.6 Workflow D: Audit timeline

The timeline is append-only. There is no endpoint to edit or delete an entry, and timestamps are assigned by the server.

| `action` | Trigger |
|---|---|
| `INCIDENT_CREATED` | Incident logged |
| `STATUS_CHANGED` | Lifecycle transition |
| `FIELDS_UPDATED` | Title, service, severity, commander or root cause edited |
| `RUNBOOK_ATTACHED` | Runbook attached or replaced |
| `STEP_COMPLETED` / `STEP_REOPENED` | Checklist step checked / unchecked |
| `NOTE_ADDED` | Free-text responder note |

### 1.7 Workflow E: MTTR and post-mortems

**Metric definitions** (computed in a single `$facet` aggregation)

- `totalOpen`: incidents in any status other than `Resolved`.
- `activeSev1Sev2`: the subset of those with severity `SEV-1` or `SEV-2`.
- `resolvedCount`: incidents with `status = Resolved`.
- `avgMttrMinutes`: mean of `(resolvedAt - createdAt) / 60000` over resolved incidents, rounded to 2 decimals. It is `null`, never `0`, when nothing is resolved.

**Post-mortem export** is generated on demand from the incident document and is available only for `Resolved` incidents. It contains:

1. Header: code, title, service, severity, commander
2. Key times: opened, mitigated, resolved, time to mitigate, time to resolve
3. Root cause
4. Runbook execution: each step with its completion state and time
5. Chronological timeline
6. Follow-up action items: an empty section for the team to complete

---

## 2. MongoDB Schema Specifications (Mongoose)

All timestamps are stored as UTC `Date` and serialised as ISO 8601.

### 2.1 `Runbook` (collection `runbooks`)

| Field | Type | Required | Constraints / default |
|---|---|---|---|
| `title` | String | yes | trimmed, 3-160 chars |
| `service` | String | yes | trimmed, lowercase, **indexed** |
| `severityDefault` | String | yes | enum `SEV-1`, `SEV-2`, `SEV-3`, `SEV-4` |
| `steps` | [Step] | yes | at least 1 |
| `steps[].stepOrder` | Number | yes | integer >= 1, unique within the runbook |
| `steps[].instruction` | String | yes | trimmed, 1-1000 chars |
| `steps[].commandHint` | String | no | default `""`, max 2000 chars; displayed only, **never executed** |
| `createdAt`, `updatedAt` | Date | auto | `{ timestamps: true }` |

Steps are embedded with `_id: false` and stored sorted by `stepOrder`.

### 2.2 `Incident` (collection `incidents`)

| Field | Type | Required | Constraints / default |
|---|---|---|---|
| `incidentCode` | String | yes | **unique**, immutable, server-generated, `INC-1001` onwards |
| `title` | String | yes | trimmed, 3-200 chars |
| `service` | String | yes | trimmed, lowercase, **indexed** |
| `severity` | String | yes | enum `SEV-1` to `SEV-4` |
| `status` | String | yes | enum `Open`, `Investigating`, `Mitigated`, `Resolved`; default `Open` |
| `commander` | String | yes | trimmed, 1-120 chars |
| `runbookId` | ObjectId | no | `ref: 'Runbook'`, default `null` |
| `checklistProgress` | [ChecklistStep] | no | default `[]`; snapshot taken at attach time |
| `checklistProgress[].stepOrder` | Number | yes | copied from runbook |
| `checklistProgress[].instruction` | String | yes | copied from runbook |
| `checklistProgress[].commandHint` | String | no | copied from runbook |
| `checklistProgress[].completed` | Boolean | yes | default `false` |
| `checklistProgress[].completedAt` | Date | no | default `null`; server-set |
| `timeline` | [TimelineEntry] | yes | append-only |
| `timeline[].action` | String | yes | enum from section 1.6 |
| `timeline[].note` | String | no | default `""`, max 5000 chars |
| `timeline[].author` | String | yes | trimmed, 1-120 chars |
| `timeline[].timestamp` | Date | yes | server-set |
| `rootCause` | String | conditional | default `null`; non-blank when `status = Resolved`, max 10000 chars |
| `mitigatedAt` | Date | no | default `null`; set on entering `Mitigated` |
| `resolvedAt` | Date | no | default `null`; set on entering `Resolved` |
| `createdAt`, `updatedAt` | Date | auto | `{ timestamps: true }` |

### 2.3 Indexes

| Collection | Index | Serves |
|---|---|---|
| `incidents` | `{ incidentCode: 1 }` unique | Lookup by code, duplicate protection |
| `incidents` | `{ service: 1 }` | Filtering by service |
| `incidents` | `{ status: 1, severity: 1, createdAt: -1 }` | Triage list: filter by status and severity, newest first |
| `runbooks` | `{ service: 1 }` | Finding runbooks for the affected service |

### 2.4 `incidentCode` generation

A small `counters` collection holds the sequence. Codes are allocated with an atomic `findOneAndUpdate` + `$inc` (upsert). Deriving the code from `countDocuments()` is ruled out because concurrent creates would collide. A failed insert may leave a gap in the sequence, which is acceptable.

### 2.5 Document growth

Checklist and timeline are embedded because they are always read with their incident and are bounded in practice, far below MongoDB's 16 MB document limit. List endpoints project out `timeline` and `checklistProgress`.

---

## 3. REST API Contract & Error Standards

### 3.1 Conventions

- Base path `/api`; JSON request and response bodies, except the Markdown export.
- `:id` is the MongoDB ObjectId. A malformed id is a 400; a well-formed unknown id is a 404.
- Success envelope: `{ "success": true, "data": ..., "meta": ... }` (`meta` only on paginated lists).
- Unknown body fields are rejected with 400 rather than silently dropped.
- There is no authentication in v1, so mutating incident requests carry a self-reported `author` string for the audit log.

### 3.2 Incident endpoints

| Method & path | Purpose | Input | Success | Errors |
|---|---|---|---|---|
| `GET /api/incidents` | List, newest first | query: `status`, `severity`, `service`, `page` (default 1), `limit` (default 20, max 100) | 200 + `meta` | 400 |
| `POST /api/incidents` | Log an incident | `title`, `service`, `commander`, `author`, `severity?`, `runbookId?` | 201 incident | 400, 404 (runbook) |
| `GET /api/incidents/metrics` | Incident counts and average MTTR | query: `service?`, `from?`, `to?` (on `createdAt`) | 200 metrics | 400 |
| `GET /api/incidents/:id` | Full incident | none | 200 incident | 400, 404 |
| `PATCH /api/incidents/:id` | Edit fields or attach a runbook | `author` + any of `title`, `service`, `severity`, `commander`, `rootCause`, `runbookId` | 200 incident | 400, 404, 409 |
| `PATCH /api/incidents/:id/status` | Lifecycle transition | `status`, `author`, `note?`, `rootCause?` | 200 incident | 400, 404, 409 |
| `PATCH /api/incidents/:id/checklist/:stepOrder` | Check or uncheck a step | `completed` (boolean), `author` | 200 incident | 400, 404, 409 |
| `POST /api/incidents/:id/notes` | Append a timeline note | `note`, `author` | 201 timeline entry | 400, 404 |
| `GET /api/incidents/:id/postmortem` | Export post-mortem | none | 200 `text/markdown; charset=utf-8`, `Content-Disposition: attachment; filename="INC-1001-postmortem.md"` | 400, 404, 409 |

`/metrics` must be registered **before** `/:id`, otherwise Express treats `metrics` as an id.

Checklist updates send the desired value (`completed: true`) and are not a toggle, so a retried request is idempotent. A request that changes nothing returns 200 and adds no timeline entry.

### 3.3 Runbook endpoints

| Method & path | Purpose | Input | Success | Errors |
|---|---|---|---|---|
| `GET /api/runbooks` | List runbooks | query: `service`, `page`, `limit` | 200 + `meta` | 400 |
| `POST /api/runbooks` | Create | `title`, `service`, `severityDefault`, `steps[]` | 201 runbook | 400 |
| `GET /api/runbooks/:id` | Read one | none | 200 runbook | 400, 404 |
| `PATCH /api/runbooks/:id` | Edit (existing snapshots unaffected) | any subset of the create fields | 200 runbook | 400, 404 |
| `DELETE /api/runbooks/:id` | Delete (existing snapshots unaffected) | none | 204 | 400, 404 |

### 3.4 Example payloads

Resolving an incident:

```http
PATCH /api/incidents/67606f2e9b1e8a3f4c2d1a10/status
Content-Type: application/json

{
  "status": "Resolved",
  "author": "priya",
  "rootCause": "Connection pool exhausted after the 14:02 deploy lowered maxPoolSize to 5.",
  "note": "Config reverted and verified for 30 minutes."
}
```

Metrics response:

```json
{
  "success": true,
  "data": {
    "totalOpen": 4,
    "activeSev1Sev2": 2,
    "resolvedCount": 2,
    "avgMttrMinutes": 112.5
  }
}
```

### 3.5 Error standard

Every non-2xx response uses the same envelope. `details` is always an array and may be empty.

```json
{
  "success": false,
  "error": {
    "code": "INVALID_STATE_TRANSITION",
    "message": "Cannot move incident INC-1001 from Open to Resolved.",
    "details": [
      { "from": "Open", "to": "Resolved", "allowed": ["Investigating"] }
    ]
  }
}
```

| HTTP | `error.code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Schema or type failure, malformed JSON, malformed ObjectId, unknown field |
| 400 | `ROOT_CAUSE_REQUIRED` | A move to `Resolved` with no non-blank `rootCause` |
| 400 | `REGRESSION_NOTE_REQUIRED` | `Resolved -> Investigating` with no non-blank `note` |
| 400 | `CHECKLIST_IN_PROGRESS` | Replacing a runbook after a step has been completed |
| 404 | `INCIDENT_NOT_FOUND` | No incident with that id |
| 404 | `RUNBOOK_NOT_FOUND` | No runbook with that id |
| 404 | `CHECKLIST_STEP_NOT_FOUND` | `stepOrder` is not in this incident's checklist |
| 404 | `ROUTE_NOT_FOUND` | Unmatched `/api/*` path |
| 409 | `INVALID_STATE_TRANSITION` | Transition not in the table in 1.5, or a lost concurrent-update race |
| 409 | `INCIDENT_RESOLVED` | Field or checklist mutation on a resolved incident |
| 409 | `INCIDENT_NOT_RESOLVED` | Post-mortem requested before the incident is resolved |
| 500 | `INTERNAL_ERROR` | Unexpected failure. Logged server-side; stack traces are never returned |

---

## 4. Folder Structure Blueprint

A layered backend (routes -> controllers -> services -> models) and a feature-oriented frontend. JavaScript and ESM on both sides, matching the existing scaffold.

### 4.1 `backend/`

```text
backend/
├── package.json
├── .env.example                  # PORT, MONGO_URI, NODE_ENV (CORS_ORIGIN optional)
├── .gitignore
├── scripts/
│   └── seed.js
├── src/
│   ├── server.js                 # connect to DB, start listener
│   ├── app.js                    # Express app, no listen() (importable by tests)
│   ├── config/                   # env.js, db.js
│   ├── models/                   # Incident.js, Runbook.js, Counter.js
│   ├── routes/                   # incidentRoutes.js, runbookRoutes.js
│   ├── controllers/              # incidentController.js, runbookController.js
│   ├── services/                 # incidentService.js (incl. metrics),
│   │                             # runbookService.js, postmortemService.js
│   ├── domain/                   # constants.js, stateMachine.js (pure, no I/O)
│   ├── validators/               # Zod schemas
│   ├── middleware/               # validateRequest.js, errorHandler.js
│   └── errors/
│       └── AppError.js
└── tests/
    ├── incident.api.test.js      # supertest suite, database pulseops_test
    ├── unit/
    │   └── stateMachine.test.js
    └── integration/
        └── api.test.js
```

### 4.2 `frontend/`

Vite 8 + React 19, React Router v6, Tailwind CSS v4 (via `@tailwindcss/vite`) and Lucide icons. The API base URL is `VITE_API_URL`, defaulting to `http://localhost:5000/api`.

```text
frontend/
├── index.html
├── package.json
├── vite.config.js
├── .env.example                  # VITE_API_URL (optional)
├── public/
└── src/
    ├── main.jsx                  # router + app provider
    ├── App.jsx                   # top nav, "Acting as", global loading/error, routes
    ├── index.css                 # Tailwind import + shared utilities
    ├── api/
    │   └── client.js             # fetch wrapper, parses the error envelope
    ├── context/                  # author name and global error state
    ├── pages/
    │   ├── DashboardPage.jsx     # /
    │   ├── IncidentDetailPage.jsx# /incidents/:id
    │   └── RunbooksPage.jsx      # /runbooks
    ├── components/               # SeverityBadge, StatusBadge, StatusStepper, StatusControls,
    │                             # RunbookChecklist, Timeline, Modal, NewIncidentModal,
    │                             # PostmortemModal
    └── lib/                      # constants, date formatting
```

The frontend may hide invalid actions for usability, but the backend is the sole authority on state transitions and guardrails.

---

## 5. Decisions and Open Questions

| # | Question | Current answer |
|---|---|---|
| 1 | Can a `Resolved` incident be reopened if the problem recurs? | Yes, to `Investigating`, with a regression note (decided in Phase 2). |
| 2 | Must every checklist step be completed before resolving? | No. Incomplete steps are shown in the post-mortem. |
| 3 | Should MTTR start at detection time rather than logging time? | Use `createdAt` in v1. An editable `startedAt` can be added if incidents are often logged late. |
| 4 | Is authentication in scope? | Not in v1. `author` is self-reported, so the audit trail is **not tamper-proof against impersonation** and the app should not be exposed publicly. |
| 5 | Where does MongoDB run in development? | Configurable through `MONGO_URI`; local instance or Atlas. |
