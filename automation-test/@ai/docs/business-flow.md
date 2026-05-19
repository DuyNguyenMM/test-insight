# Test Insight — Business Flow

End-to-end flows the product is designed around. Use when implementing routes, APIs, mocks, or onboarding copy.

## Flow 1 — First Visit (Orientation)

1. User authenticates (JWT; mock mode may auto-login).
2. User selects or is assigned a **project** (tenant).
3. **Dashboard** answers: *What happened last?* — highlights **latest completed run** (totals, pass rate, delta vs previous if available).
4. Primary actions: **Go to Test Runs**, **Upload report**, or open **latest run** for failure analysis.

**Success criteria**: User never lands on charts alone without a path to **their** latest run.

---

## Flow 2 — Ingest a Report (Manual or CI)

### Manual upload

1. User opens **Test Runs** (`/runs`).
2. Clicks **Upload report**, selects file (e.g. Robot `output.xml`), optionally sets **name**, **branch**, **environment**.
3. Client calls **upload API**; server returns `run_id` and async job info.
4. Run appears as **pending** / **processing** with progress; UI may poll until **done** or **failed**.

### CI upload

1. Pipeline step calls **HTTP API** (e.g. multipart upload) with artifact + metadata (`branch`, `commit`, `environment`).
2. Same async processing as manual.

**Success criteria**: After success, user is routed or can navigate to **`/runs/:id`** for triage.

---

## Flow 3 — Triage a Single Run (Core Daily Flow)

1. User opens **Test Runs** list — sees runs with **status**, **pass rate**, **failed count**, **environment/branch**.
2. User opens a **completed** run → **Run detail** (`/runs/:id`).
3. **Left column**: suites with failures (sorted by failed count); optional filter to one suite.
4. **Main column**: **failure groups** for this run — each row shows priority, **case count**, sample message, classification, new/recurring hints.
5. User expands a group:
   - **Failed cases** tab (default): **paginated** list (e.g. 25 per page), **search** by name/suite, skeleton while loading; supports **hundreds** of cases without breaking layout.
   - **AI analysis** tab: root cause, fix strategy, stack sample, links to **global failure group** history where applicable.
6. User prioritizes: sort mentally by **P0**, **new** cases, or **suite** filter; may export CSV (when implemented) for spreadsheets.

**Success criteria**: One screen answers: *How many failures? Grouped how? Which exact tests? What should we fix first?*

---

## Flow 4 — Cross-Run Analysis (Strategic)

1. User opens **Failure Groups** (global / project view) — filter by priority, classification, status, tags, tickets.
2. User opens **Trends** — pass rate over time, new vs recurring groups, volume of failures.
3. User opens **Flaky tests** — tests that oscillate without a single stable group.

**Success criteria**: Explains *is quality getting worse?* and *which chronic issues to burn down?*

---

## Flow 5 — Collaboration (Future / Partial)

1. Assign **tickets** (Jira keys) to a failure group.
2. Add **tags** and **comments**; **audit log** for accountability (schema may support this before UI is complete).

---

## System Flow (Backend, Conceptual)

1. **Upload** stores raw artifact and creates **test run** row (`pending`).
2. **Worker** parses XML → suites, cases, messages, stacks.
3. **Fingerprinting** assigns each failed case to a **failure group** (create or increment).
4. **Optional AI job** enriches group: summary, classification suggestion, embedding for clustering.
5. **API** serves run detail, group lists, paginated **cases per group**, trends aggregates.

---

## Error and Edge Flows

- **Parse failure**: run `failed` with `error_detail`; user can re-upload.
- **Partial processing**: UI shows progress; must not lose navigation context.
- **Empty run**: no failure groups — show explicit empty state, not a broken chart.

---

## Third Party Integration

1. User run test case on CI such as github, gitlab, jenkins,...
2. After all suites are executed, call our API to upload test result
3. Our system receive the request via API then analyze test result
4. Data will be stored to database after completing analyze process
5. Load new test run on UI like the flow manual doing

---

## Mock Development Flow

When `VITE_USE_MOCK=true`:

- Same routes and components; data from `frontend/src/mocks/`.
- Upload may return a fixed `run_id` for a rich demo run.
- **Group cases** API returns **paginated** `{ items, total, page, limit }` and may **synthesize** rows to match the group’s `count` for pagination demos.

---

## How to Use This File in Cursor

Import when: adding routes, changing `RunDetail` / `RunList` behavior, designing REST contracts for cases-in-group, or writing user-facing onboarding text.
