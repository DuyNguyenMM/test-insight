# Test Insight — Features & Roadmap

This document lists **what the product is for**, **what is already implemented**, **what is partial**, and **recommended features** to consider next. It reflects the codebase as of the current iteration (including recent dashboard, trends, ingest, and run-analysis work).

---

## Product goals (why this exists)

- Ingest automated test reports (primarily **Robot Framework** `output.xml`) at scale.
- **Group failures** by root cause (fingerprint / signature) so triage is not one row per test.
- Surface **priority**, **history** (new vs recurring), and optional **AI** commentary when enabled.
- Give teams **dashboards and trends** (pass rate, suites, flaky signals) without manual spreadsheet work.
- Support **multi-project, multi-user** access with authentication.

---

## Implemented (done)

### Platform & delivery

- **Docker Compose** stack: API (FastAPI), worker (Celery), Redis, Postgres (pgvector image in compose), frontend (Vite dev), Nginx (proxy).
- **Production-oriented compose** variant with image-based services.
- **Alembic migrations**; compose can run **`alembic upgrade head`** before API/worker start (so schema stays aligned with models).
- **Nginx** routing for SPA + `/api` proxy (see `nginx/`).

### Authentication & users

- **JWT login** (`/api/auth/login`), **`/api/auth/me`** for current user profile.
- **Bootstrap** first admin (`POST /api/auth/bootstrap`) when user table is empty.
- Password hashing (bcrypt) and protected routes on the API.
- **Admin API**: list users, create user (`/api/admin/users`) — backend only; no full Settings UI yet.

### Projects & tenancy

- **Projects** CRUD / listing (`/api/projects`), membership concepts in backend.
- **Frontend project selector** (Zustand-persisted `project_id`) so lists and uploads are scoped to a project.

### Test runs

- **Upload** large XML via streaming write to disk (`POST /api/runs/upload`).
- **Async ingest** via Celery: parse → suites → failure groups → test cases → run failure stats → mark run **done** before heavy MV refresh / AI.
- **Run list** with pagination, filters (environment, branch), **delete run**, progress display for in-flight runs.
- **Run detail**: KPIs, suite sidebar, **failure groups for this run** with expand/collapse, **suite-scoped filtering** (counts, cases, and API respect selected suite), **paginated case list** with search, optional **AI analysis** tab when data exists.
- **Live status**: **SSE** (`/api/runs/{id}/sse`) + Redis pub/sub for progress; avoids aggressive polling when combined with tuned React Query.
- **Processing UX**: `progress_pct`, **phase labels**, **tests saved / total** during bulk insert, **`processing_started_at` / `completed_at`** on runs, elapsed time on UI.
- **Export**: **CSV** export for a run’s failure groups (`/api/export/csv/{run_id}`).

### Failure intelligence

- **Fingerprinting** of failures (message-oriented grouping in current pipeline).
- **Failure groups** at project level: browse, filter, patch (notes, priority, status, etc.).
- **Per-run failure group stats** (`RunFailureStat`): counts and **is_new** triage signal.
- **Failure group detail** from API (classification, AI fields when present), **cases** listing with `run_id` filter and pagination.

### Analytics

- **Dashboard**: overview KPIs, quick actions, **failure pulse** (new vs recurring from trend data), **top flaky** preview, **suites below target**, **recent activity**, processing banner, enhanced latest-run hero.
- **Trends page**: pass-rate line chart, **new vs recurring** stacked bars, **suite health table** (latest snapshot per suite), **flaky leaderboard**; **live SQL** fallbacks so charts work even when materialized views are empty or refresh fails; empty/error/refresh UX.
- **Flaky Tests page (`/flaky`)**: search and **min runs** filter, sort (fail rate, runs, last seen, name), expandable rows with **PASS/FAIL/SKIP timeline** and run links; **`GET /trends/flaky`** and **`GET /trends/flaky/{identity_id}/history`**.
- **Trends API**: `/api/trends/pass-rate`, `/suite-health`, `/flaky` backed by queries aligned with MV definitions.

### AI (optional / gated)

- **AI analysis** path in ingest for groups (classification, summary, suggestions, embeddings) when **`ai_analysis_enabled`** and API key are configured; otherwise skipped to avoid cost and noise.

### Developer experience

- **Mock API** mode (`VITE_USE_MOCK`) for frontend-only work.
- Docs in repo: `OVERVIEW.md`, `SCHEMA.md`, `BACKEND.md`, etc.

---

## Partially implemented / gaps vs original vision

These exist in **schema, docs, or stubs** but are **not fully wired** in the product UI or API as originally sketched in `OVERVIEW.md`:

- **Settings** — **`/settings` is “Coming soon”**; no UI for suite priorities, API tokens, or admin user management (admin exists only as API).
- **Failure group merge** — Model may reference merge concepts; **no merge endpoint** wired like the old `POST .../merge` sketch in `OVERVIEW.md`.
- **Export markdown** — **Not implemented** (only CSV in `export` router).
- **Auth refresh token** — **Not implemented** as a first-class `/refresh` flow in the same way `OVERVIEW.md` describes (verify `auth` router for current behavior).
- **Materialized views** — Still **refreshed after ingest** for performance, but **trends no longer depend solely on MVs** for correctness.
- **Suite health “heatmap”** (suite × run grid) — **Not built** as a full heatmap; **table / lists** and suite snapshots are used instead.
- **Multi-report formats** — Schema allows formats; **Robot XML** is the primary path validated in upload UI (verify Allure/JUnit if extended).

---

## Recommended features (prioritized)

Use this as a backlog discussion list — order can change with your users.

### P0 — High impact, closes obvious gaps

1. **Flaky Tests page enhancements** — CSV export of flaky list, optional threshold sliders (fail-rate band), link from a square to run detail anchored to suite/case (deep links).
2. **Settings v1** — Suite priority editor (uses `suite_priorities`), read-only “who am I”, optional **admin** subsection calling existing admin APIs.
3. **CI / API upload** — Token or service-account upload path (`POST /runs/upload` with API key) + short docs for Jenkins/GitLab/GitHub Actions.
4. **Operational hardening** — Structured logging, health checks for worker queue depth, migration job in CI/CD (already partly addressed in compose).

### P1 — Triage & collaboration

5. **JIRA / issue linking UX** — Full workflow on failure group detail (create/link ticket, status sync stub).
6. **Merge / split failure groups** — Backend endpoint + UI to merge duplicates; audit log entries.
7. **Comments @mention / activity feed** — Lightweight collaboration on a failure group or run.
8. **Notifications** — Email or Slack when a run finishes or when new P0 groups appear.

### P1 — Quality & scale

9. **Incremental ingest / idempotent re-upload** — Same checksum or run id handling, clearer conflict behavior.
10. **Parser coverage** — First-class **Allure / JUnit** paths if teams are not only on Robot.
11. **Retention policy** — Auto-archive old runs, soft-delete already exists; add configurable TTL.
12. **Performance dashboard** — P95 ingest duration, rows/sec, MV refresh success rate (admin).

### P2 — Analytics depth

13. **Suite × run heatmap** — As in original OVERVIEW mock.
14. **Executive PDF / Markdown export** — Run-level summary for leads (AI-assisted if enabled).
15. **Compare two runs** — Diff of failure groups and fixed vs new failures.
16. **Custom tags & saved views** — For failure group board and run filters.

### P2 — AI & search

17. **Semantic “similar failures”** — Use embeddings when present to suggest related groups across runs.
18. **RAG on internal wiki** — Link suggestions to Confluence/Notion (advanced).

### P3 — Enterprise

19. **SSO (SAML/OIDC)** — Replace or complement local auth.
20. **Fine-grained RBAC** — Project roles, read-only org viewers.
21. **Multi-region / backup** — DR runbook, read replicas.

---

## How to use this document

- **Engineering planning** — Pull items from “Recommended features” into sprints; mark dependencies (e.g. Settings before suite priority heatmap).
- **Stakeholders** — “Implemented” is what you can demo today; “Partial” explains mismatches vs early docs.
- **Keep it fresh** — When you ship a major slice (e.g. real Flaky page), move bullets from Recommended → Implemented and date the change in git history.

---

## Related files

- Architecture & API sketch: `OVERVIEW.md`
- Schema detail: `SCHEMA.md`
- Backend notes: `backend/BACKEND.md`
- Frontend entry & routes: `frontend/src/App.tsx`
- Ingest pipeline: `backend/app/tasks/ingest.py`
- Trends (live queries): `backend/app/routers/trends.py`
