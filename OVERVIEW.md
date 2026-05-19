# Test Insight Dashboard — Big Picture Overview

> A multi-user web application that ingests Robot Framework test reports,
> groups failures by root cause, scores priority, visualizes trends, and
> uses AI to accelerate triage and fix-strategy decisions.

---

## 1. Problem Statement

| Metric | Reality |
|---|---|
| Total automated test cases | ~1,200 |
| Typical failures per run | 200–300 |
| Current triage method | Manual — read XML, copy-paste errors, guess grouping |
| Pain point | Hours wasted per run identifying duplicate root causes and deciding what to fix first |

**Goal:** Cut triage time from hours to minutes by automatically grouping failures, scoring priority, and surfacing AI-generated fix suggestions.

---

## 2. System Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                        Docker Compose                            │
│                                                                  │
│  ┌─────────────────┐   ┌──────────────────┐   ┌─────────────┐   │
│  │   React UI       │   │   FastAPI (api)  │   │  PostgreSQL │   │
│  │   Vite + TS      │──▶│   + Alembic      │──▶│   (db)      │   │
│  │   Tailwind CSS   │   │   migrations     │   │             │   │
│  │   Recharts       │   └────────┬─────────┘   └─────────────┘   │
│  └─────────────────┘            │                                │
│          ▲                      │ enqueue                        │
│          │ Nginx                ▼                                │
│  ┌───────┴──────┐    ┌──────────────────┐   ┌─────────────┐     │
│  │    Nginx     │    │  Celery (worker) │   │    Redis    │     │
│  │  /api proxy  │    │  - XML parsing   │◀──│  (broker)   │     │
│  │  /  → React  │    │  - fingerprint   │   │             │     │
│  └──────────────┘    │  - AI analysis   │   └─────────────┘     │
│                      └────────┬─────────┘                       │
└───────────────────────────────┼─────────────────────────────────┘
                                │ HTTPS
                         ┌──────▼───────┐
                         │  OpenAI API  │
                         │  GPT-4o      │
                         │  Embeddings  │
                         └──────────────┘
```

**Why Celery + Redis?**  
Parsing 1,200 test cases + running AI analysis takes 10–30 seconds.
Celery processes this asynchronously; the UI polls for job status.

---

## 3. Tech Stack

| Layer | Choice | Reason |
|---|---|---|
| Backend API | Python 3.12 + FastAPI | `robot.api` parses RF XML natively; best AI/ML ecosystem |
| Background tasks | Celery 5 + Redis | Async processing of large XML files |
| Database | PostgreSQL 16 | Multi-user, production-ready, JSONB for flexible fields |
| ORM / Migrations | SQLAlchemy 2 + Alembic | Type-safe models, version-controlled schema |
| Frontend | React 18 + Vite + TypeScript | Fast dev, type safety |
| Styling | Tailwind CSS + shadcn/ui | Consistent, modern UI with zero custom CSS |
| Charts | Recharts | Composable, React-native charts |
| AI | OpenAI API (GPT-4o + `text-embedding-3-small`) | Root cause summaries, classification, semantic clustering |
| Container | Docker + Docker Compose | Single-command deploy anywhere |
| Reverse proxy | Nginx | Serve React build + proxy `/api` |
| Auth | JWT (python-jose) + bcrypt | Stateless, multi-user |

---

## 4. Database Schema

```sql
-- Users & Auth
users (
  id            UUID PRIMARY KEY,
  username      VARCHAR(100) UNIQUE NOT NULL,
  email         VARCHAR(255) UNIQUE NOT NULL,
  hashed_password TEXT NOT NULL,
  role          VARCHAR(20) DEFAULT 'viewer',   -- admin | editor | viewer
  created_at    TIMESTAMPTZ DEFAULT NOW()
)

-- A single CI/CD run that produced one output.xml
test_runs (
  id            UUID PRIMARY KEY,
  name          VARCHAR(255),                   -- e.g. "Regression #412"
  branch        VARCHAR(255),
  environment   VARCHAR(100),                   -- staging | production | etc.
  triggered_by  VARCHAR(255),                   -- CI job name or username
  status        VARCHAR(20),                    -- pending | processing | done | failed
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  total         INT,
  passed        INT,
  failed        INT,
  skipped       INT,
  duration_sec  FLOAT,
  file_path     TEXT                            -- stored XML path
)

-- Top-level suites within a run
test_suites (
  id            UUID PRIMARY KEY,
  run_id        UUID REFERENCES test_runs(id),
  name          VARCHAR(500),
  full_path     TEXT,                           -- nested suite path
  duration_sec  FLOAT,
  total         INT,
  passed        INT,
  failed        INT,
  skipped       INT
)

-- Individual test cases
test_cases (
  id              UUID PRIMARY KEY,
  suite_id        UUID REFERENCES test_suites(id),
  name            VARCHAR(500),
  status          VARCHAR(20),                  -- PASS | FAIL | SKIP
  duration_sec    FLOAT,
  error_message   TEXT,
  stack_trace     TEXT,                         -- last N failed keywords
  failure_group_id UUID REFERENCES failure_groups(id),
  tags            TEXT[],                       -- RF test tags
  created_at      TIMESTAMPTZ DEFAULT NOW()
)

-- Clustered groups of failures sharing the same root cause
failure_groups (
  id               UUID PRIMARY KEY,
  signature_hash   VARCHAR(64) UNIQUE NOT NULL, -- SHA-256 of normalized error
  sample_message   TEXT,                        -- representative error message
  classification   VARCHAR(50),                 -- app_bug | test_bug | env_issue | flaky | data_issue
  priority         VARCHAR(10),                 -- P0 | P1 | P2 | P3
  priority_score   FLOAT,                       -- computed numeric score
  ai_summary       TEXT,                        -- GPT-generated plain-English summary
  fix_suggestion   TEXT,                        -- GPT-generated fix direction
  embedding        VECTOR(1536),                -- for semantic similarity (pgvector)
  tags             TEXT[],
  notes            TEXT,                        -- manual analyst notes
  jira_ticket      VARCHAR(50),
  first_seen       TIMESTAMPTZ,
  last_seen        TIMESTAMPTZ,
  occurrence_count INT DEFAULT 0,
  is_known         BOOLEAN DEFAULT FALSE
)

-- Many-to-many: which groups appeared in which runs (for trends)
run_failure_stats (
  id               UUID PRIMARY KEY,
  run_id           UUID REFERENCES test_runs(id),
  failure_group_id UUID REFERENCES failure_groups(id),
  count            INT,
  UNIQUE(run_id, failure_group_id)
)

-- Suite priority configuration
suite_priorities (
  id         UUID PRIMARY KEY,
  suite_name VARCHAR(500) UNIQUE NOT NULL,
  priority   VARCHAR(10) DEFAULT 'P2',         -- P0 | P1 | P2
  owner      VARCHAR(255),
  updated_by UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ DEFAULT NOW()
)
```

---

## 5. API Endpoints

### Authentication
```
POST  /api/auth/login          Body: {username, password}  → {access_token, token_type}
POST  /api/auth/refresh        Body: {refresh_token}       → {access_token}
GET   /api/auth/me             Header: Bearer token        → UserProfile
```

### Test Runs
```
POST  /api/runs/upload         Form: file=output.xml + metadata  → {run_id, job_id}
GET   /api/runs                Query: page, limit, env, branch   → RunList
GET   /api/runs/{id}           → RunDetail (stats + suite tree)
GET   /api/runs/{id}/suites    → SuiteList with failure counts
GET   /api/runs/{id}/cases     Query: status, suite_id, group_id → CaseList
GET   /api/runs/{id}/status    → {status, progress_pct}          (polling)
DELETE /api/runs/{id}          → 204
```

### Failure Groups
```
GET   /api/failure-groups              Query: priority, classification, sort_by → GroupList
GET   /api/failure-groups/{id}         → GroupDetail + AI analysis + run history
PATCH /api/failure-groups/{id}         Body: {tags, notes, jira_ticket, priority} → GroupDetail
POST  /api/failure-groups/{id}/merge   Body: {target_group_id}  → merged GroupDetail
GET   /api/failure-groups/{id}/cases   Query: run_id, page      → CaseList
```

### Analytics
```
GET   /api/trends/pass-rate    Query: last_n_runs, env          → [{run_id, date, pass_rate}]
GET   /api/trends/new-vs-recurring  Query: last_n_runs          → [{run_id, new, recurring}]
GET   /api/trends/suite-health Query: suite_name, last_n_runs   → suite failure trend
GET   /api/flaky               Query: min_runs, threshold       → FlakyCaseList
GET   /api/summary/{run_id}    → AI-generated executive summary
```

### Export
```
GET   /api/export/csv/{run_id}         → triage_<run_id>.csv
GET   /api/export/markdown/{run_id}    → triage_<run_id>.md
```

### Admin
```
GET   /api/admin/users                 → UserList
POST  /api/admin/users                 → create user
PATCH /api/admin/users/{id}            → update role
GET   /api/settings/suite-priorities   → SuitePriorityList
PUT   /api/settings/suite-priorities   Body: [{suite_name, priority, owner}]
```

---

## 6. Frontend Screens

### 6.1 Dashboard Home
- KPI cards: Total runs, Last run pass rate, Total failure groups, Open P0s
- Pass rate donut chart (last run)
- Top 10 broken suites (horizontal bar chart)
- Recent runs table with status badge

### 6.2 Run List
- Paginated table: run name, branch, env, date, pass%, failed count
- Filter by env, branch, date range
- Upload button (drag-and-drop modal)

### 6.3 Run Detail
- Header: run metadata, KPI row
- Suite tree (left panel) — click to filter
- Failure groups panel (right): grouped failures for this run, sorted by priority
- Tab: All Cases | Failed | Passed | Skipped

### 6.4 Failure Groups (Global Triage Board)
- Sortable table columns: Priority, Count, Classification, AI Summary, First Seen, Last Seen, JIRA
- Filters: priority, classification, tag, keyword
- Priority badge: P0=red, P1=orange, P2=yellow, Flaky=purple
- Inline notes editing

### 6.5 Failure Group Detail
- Error message (syntax-highlighted)
- Stack trace (expandable)
- AI panel: root cause summary, fix suggestion, classification
- Affected cases table (across all runs)
- Trend sparkline: occurrences per run
- Edit panel: tags, notes, JIRA ticket link

### 6.6 Trend Dashboard
- Line chart: pass rate over last N runs
- Stacked bar: new failures vs. recurring per run
- Suite health heatmap (suite × run grid, colored by fail rate)
- Flaky tests leaderboard

### 6.7 Flaky Tests
- Cases sorted by flakiness score (fail rate across runs)
- History grid: PASS/FAIL per run as colored squares

### 6.8 Settings
- Suite Priority Manager: map suite names to P0/P1/P2 + owner
- User Management (admin only)
- API Token (for CI integration)

---

## 7. AI Features

| Feature | Model | Input | Output |
|---|---|---|---|
| Root cause summary | GPT-4o | Top 5 error messages from group | 2-sentence plain-English explanation |
| Classification | GPT-4o | Error message + stack trace | `app_bug` / `test_bug` / `env_issue` / `flaky` / `data_issue` |
| Fix suggestion | GPT-4o | Classification + error + suite name | Concrete fix direction (3–5 bullets) |
| Run executive summary | GPT-4o | Run stats + top 5 failure groups | 5-bullet summary for stakeholders |
| Semantic clustering | text-embedding-3-small | Error message text | Vector → find near-duplicate groups missed by fingerprinting |

---

## 8. Priority Scoring Formula

```
priority_score = (
  (occurrence_count × 0.35)
+ (suite_weight × 0.25)          # P0 suite = 3, P1 = 2, P2 = 1
+ (recency_score × 0.25)         # 1.0 if seen in last run, decays over time
+ (consistency_score × 0.15)     # 1.0 if fails every run, 0 if flaky
)

Thresholds:
  score ≥ 0.75  → P0 (Critical)
  score ≥ 0.50  → P1 (High)
  score ≥ 0.25  → P2 (Medium)
  score <  0.25 → P3 (Low)

Flaky override: if pass_rate ∈ (0.2, 0.8) across last 5 runs → label = Flaky
```

---

## 9. Folder Structure

```
test-insight/
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI app factory
│   │   ├── config.py                # Pydantic settings
│   │   ├── database.py              # SQLAlchemy engine + session
│   │   ├── models/                  # SQLAlchemy ORM models
│   │   │   ├── user.py
│   │   │   ├── test_run.py
│   │   │   ├── test_suite.py
│   │   │   ├── test_case.py
│   │   │   └── failure_group.py
│   │   ├── schemas/                 # Pydantic request/response schemas
│   │   ├── routers/                 # FastAPI route handlers
│   │   │   ├── auth.py
│   │   │   ├── runs.py
│   │   │   ├── failure_groups.py
│   │   │   ├── trends.py
│   │   │   └── export.py
│   │   ├── services/
│   │   │   ├── parser.py            # Robot Framework XML parser
│   │   │   ├── fingerprint.py       # Error signature + clustering
│   │   │   ├── priority.py          # Priority scoring engine
│   │   │   ├── ai_analysis.py       # OpenAI integration
│   │   │   └── export.py            # CSV / Markdown export
│   │   ├── tasks/
│   │   │   └── ingest.py            # Celery tasks
│   │   └── migrations/              # Alembic migration files
│   ├── tests/
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── pages/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── api/                     # Typed API client (axios)
│   │   └── store/                   # Zustand state
│   ├── Dockerfile
│   └── package.json
├── nginx/
│   └── nginx.conf
├── docker-compose.yml
├── docker-compose.prod.yml
├── .env.example
├── OVERVIEW.md
└── SPRINTS.md
```

---

## 10. Sprint Roadmap

| Sprint | Duration | Focus | Deliverable |
|---|---|---|---|
| Sprint 1 | Week 1–2 | Scaffold + Docker + DB + Upload API + RF XML parser | Working upload → parse → store pipeline |
| Sprint 2 | Week 3 | Fingerprinting + Priority scoring + full REST API | All API endpoints returning real data |
| Sprint 3 | Week 4 | Frontend: Home + Run Detail + Failure Groups table | Core UI working end-to-end |
| Sprint 4 | Week 5 | Trend charts + Flaky tests + Group Detail screen | Full read-only UI complete |
| Sprint 5 | Week 6 | AI analysis integration + Export + Auth | AI features + export working |
| Sprint 6 | Week 7 | Docker hardening + CI webhook docs + QA + polish | Production-ready image |
