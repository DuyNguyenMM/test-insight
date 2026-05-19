# Test Insight — Project Summary

Use this document as high-level context when editing code, planning features, or answering questions about the repository.

## What This Product Is

**Test Insight** is a multi-user web application for **automation test report triage at scale**. It targets teams with large suites (for example 1,000+ cases) where a single run can produce **hundreds of failures**. The product reduces manual work by:

- Ingesting reports (primary: **Robot Framework XML**; architecture supports **Allure** and other formats).
- Grouping failures by a **stable fingerprint** (normalized error + stack) into **failure groups**.
- Surfacing **priority**, **trends**, **suite health**, and **AI-assisted** root-cause and fix suggestions.
- Organizing the UI around **test runs** first, so users always know **which report** they are analyzing.

## Problem Being Solved

| Reality | Goal |
|--------|------|
| 200–300 failures per run | Minutes instead of hours to find duplicate root causes |
| Manual XML reading and copy-paste | Automated grouping and ranked work queues |
| Unclear “where to start” in the UI | Run-centric entry: **Runs → Run detail → Groups → Cases** |

## Tech Stack (Monorepo)

| Layer | Technology |
|-------|------------|
| API | Python 3.12, FastAPI, Pydantic |
| Background jobs | Celery 5, Redis |
| Database | PostgreSQL 16, SQLAlchemy 2, Alembic; **pgvector** for embeddings (planned clustering) |
| Frontend | React 18, Vite, TypeScript, Tailwind CSS, shadcn/ui-style components, Recharts |
| State / data | Zustand (auth, project), TanStack React Query (server state) |
| Deploy | Docker Compose (dev/prod), Nginx reverse proxy |
| AI | OpenAI (e.g. GPT-4o for summaries/classification; embeddings for semantic grouping) |

## Repository Layout (Typical)

- `backend/` — FastAPI app, parsers (`robot_parser`, `allure_parser` abstraction), Celery tasks, models, migrations.
- `frontend/` — Vite SPA: Dashboard, Test Runs, Run detail (per-run triage), Failure Groups, Trends, Flaky, Settings.
- `OVERVIEW.md`, `SPRINT_1.md`, `SCHEMA.md` — planning and database design references.
- `docker-compose.yml` — local stack (db, redis, api, worker, frontend, nginx).

## Key Product Concepts (Names to Use Consistently)

- **Project** — Tenant / team boundary; data isolation.
- **Test run** — One ingestion of a report (CI artifact or manual upload); has totals, pass rate, status (`pending` → `processing` → `done` / `failed`).
- **Test suite** — Hierarchical suite from the report; used for filtering and health views.
- **Test case identity** — Stable identity for a logical test across runs (for history and “same test, new failure?”).
- **Failure group** — Many failed **cases** sharing the same **signature** in a run or across runs; carries priority, classification, AI fields, tickets, tags.

## Frontend Conventions (Implemented)

- **Run-first navigation**: sidebar emphasizes **Upload report** and **Test Runs**; Dashboard highlights the **latest run** and links into run analysis.
- **Mock mode**: `VITE_USE_MOCK=true` uses `frontend/src/mocks/` so UI can be developed without a live API.
- **Large failure groups**: Run detail’s expanded group shows **paginated** failed cases (e.g. 25 per page), **search/filter**, and skeleton loading — never render hundreds of rows at once in the DOM.

## Out of Scope / Future (Unless Documented Elsewhere)

- Full LDAP/SSO (schema and types may anticipate it; implementation may be partial).
- All report formats fully wired (parsers and schema aim for extensibility).

## How to Use This File in Cursor

Import as a **rule** or **@Docs** reference when: scaffolding APIs, changing DB schema, adjusting triage UX, or explaining how runs relate to groups and cases.
