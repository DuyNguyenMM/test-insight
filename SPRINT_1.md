# Sprint 1 — Scaffold, Infrastructure & Ingestion Pipeline

**Duration:** Week 1–2  
**Goal:** A working end-to-end pipeline: upload `output.xml` → background parse → normalized data stored in PostgreSQL.  
**Definition of Done:** `POST /api/runs/upload` accepts a real Robot Framework XML, stores parsed results in DB, and `GET /api/runs/{id}` returns accurate stats.

---

## Task Index

| # | Task | Owner Layer | Est. |
|---|---|---|---|
| 1.1 | Monorepo scaffold & tooling setup | Infra | 2h |
| 1.2 | Docker Compose environment | Infra | 3h |
| 1.3 | PostgreSQL schema + Alembic migrations | Backend | 3h |
| 1.4 | FastAPI app skeleton + config + health check | Backend | 2h |
| 1.5 | Robot Framework XML parser service | Backend | 4h |
| 1.6 | Upload API endpoint + file storage | Backend | 3h |
| 1.7 | Celery ingest task (parse → persist) | Backend | 4h |
| 1.8 | Run status polling endpoint | Backend | 1h |
| 1.9 | Basic run list + run detail API | Backend | 2h |
| 1.10 | Integration test with real output.xml | QA | 2h |

---

## Task 1.1 — Monorepo Scaffold & Tooling Setup

### Description
Create the full directory structure, dependency files, and developer tooling (linting, formatting) for both backend and frontend. No application logic yet.

### Input
- Nothing (empty workspace)
- Decisions: Python 3.12, Node 20, package manager = `uv` (backend), `pnpm` (frontend)

### Output

**Files created:**
```
test-insight/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py              # bare FastAPI() instance
│   │   ├── config.py            # Pydantic BaseSettings stub
│   │   └── database.py          # SQLAlchemy engine stub
│   ├── tests/
│   │   └── __init__.py
│   ├── requirements.txt         # pinned dependencies (see below)
│   ├── .python-version          # 3.12
│   └── pyproject.toml           # ruff config, pytest config
├── frontend/
│   ├── src/
│   │   ├── main.tsx
│   │   └── App.tsx
│   ├── index.html
│   ├── package.json             # React 18, Vite, TypeScript, Tailwind, Recharts, shadcn
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── tailwind.config.ts
├── .env.example
├── .gitignore
└── README.md
```

**`requirements.txt` key packages (pinned):**
```
fastapi==0.115.0
uvicorn[standard]==0.30.6
sqlalchemy==2.0.35
alembic==1.13.3
psycopg2-binary==2.9.9
pydantic-settings==2.5.2
python-multipart==0.0.12    # for file upload
celery==5.4.0
redis==5.1.0
python-jose[cryptography]==3.3.0
passlib[bcrypt]==1.7.4
robotframework==7.1          # for robot.api parser
rapidfuzz==3.10.0
openai==1.51.0
httpx==0.27.2                 # async HTTP client
pytest==8.3.3
pytest-asyncio==0.24.0
```

**Acceptance Criteria:**
- `cd backend && pip install -r requirements.txt` succeeds
- `cd frontend && pnpm install` succeeds
- `cd backend && python -c "from app.main import app"` runs without error

---

## Task 1.2 — Docker Compose Environment

### Description
Define all services (api, worker, db, redis, nginx) with correct networking, volumes, and environment variable wiring. Both `docker-compose.yml` (dev, with hot-reload) and `docker-compose.prod.yml` (production, pre-built images).

### Input
- `.env.example` from Task 1.1
- Architecture diagram from OVERVIEW.md
- Port allocation:
  - `5432` → PostgreSQL
  - `6379` → Redis
  - `8000` → FastAPI (internal)
  - `3000` → Vite dev server (internal)
  - `80`   → Nginx (public)

### Output

**`docker-compose.yml` (dev):**
```yaml
services:
  db:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_DB: testinsight
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    ports: ["5432:5432"]

  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]

  api:
    build: ./backend
    command: uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
    volumes:
      - ./backend:/app
      - uploads:/app/uploads
    env_file: .env
    depends_on: [db, redis]
    ports: ["8000:8000"]

  worker:
    build: ./backend
    command: celery -A app.tasks worker --loglevel=info
    volumes:
      - ./backend:/app
      - uploads:/app/uploads
    env_file: .env
    depends_on: [db, redis]

  frontend:
    build: ./frontend
    command: pnpm dev --host
    volumes:
      - ./frontend:/app
      - /app/node_modules
    ports: ["3000:3000"]

volumes:
  postgres_data:
  uploads:
```

**`.env.example`:**
```
POSTGRES_USER=testinsight
POSTGRES_PASSWORD=changeme
POSTGRES_DB=testinsight
DATABASE_URL=postgresql://testinsight:changeme@db:5432/testinsight
REDIS_URL=redis://redis:6379/0
SECRET_KEY=change-this-to-a-random-64-char-string
OPENAI_API_KEY=sk-...
UPLOAD_DIR=/app/uploads
ENVIRONMENT=development
```

**`backend/Dockerfile`:**
```dockerfile
FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
```

**`frontend/Dockerfile`:**
```dockerfile
FROM node:20-alpine
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
```

**Acceptance Criteria:**
- `docker compose up` starts all 5 services without error
- `curl http://localhost:8000/health` returns `{"status": "ok"}`
- `psql` connects to PostgreSQL from host
- Celery worker log shows `[celery.worker] Ready`

---

## Task 1.3 — PostgreSQL Schema + Alembic Migrations

### Description
Define all SQLAlchemy ORM models and create the initial Alembic migration. Install `pgvector` extension for the embedding column.

### Input
- Database schema from OVERVIEW.md (Section 4)
- `DATABASE_URL` from `.env`
- Decision: use `UUID` primary keys generated server-side

### Output

**Files created/modified:**
```
backend/app/
├── models/
│   ├── __init__.py
│   ├── base.py            # declarative Base, common UUID pk mixin
│   ├── user.py            # User model
│   ├── test_run.py        # TestRun model
│   ├── test_suite.py      # TestSuite model
│   ├── test_case.py       # TestCase model
│   ├── failure_group.py   # FailureGroup model (with Vector column)
│   ├── run_failure_stat.py
│   └── suite_priority.py
├── database.py            # engine, SessionLocal, get_db dependency
└── migrations/
    ├── env.py
    ├── alembic.ini
    └── versions/
        └── 0001_initial_schema.py
```

**Key model detail — `FailureGroup`:**
```python
class FailureGroup(Base):
    __tablename__ = "failure_groups"

    id               = Column(UUID, primary_key=True, default=uuid4)
    signature_hash   = Column(String(64), unique=True, nullable=False)
    sample_message   = Column(Text)
    classification   = Column(String(50))          # app_bug | test_bug | env_issue | flaky | data_issue
    priority         = Column(String(10))           # P0 | P1 | P2 | P3 | Flaky
    priority_score   = Column(Float)
    ai_summary       = Column(Text)
    fix_suggestion   = Column(Text)
    embedding        = Column(Vector(1536))         # pgvector
    tags             = Column(ARRAY(String))
    notes            = Column(Text)
    jira_ticket      = Column(String(50))
    first_seen       = Column(DateTime(timezone=True))
    last_seen        = Column(DateTime(timezone=True))
    occurrence_count = Column(Integer, default=0)
    is_known         = Column(Boolean, default=False)

    cases = relationship("TestCase", back_populates="failure_group")
```

**Migration `0001_initial_schema.py` does:**
1. `CREATE EXTENSION IF NOT EXISTS vector`
2. Create tables in dependency order: `users` → `test_runs` → `test_suites` → `failure_groups` → `test_cases` → `run_failure_stats` → `suite_priorities`
3. Create indexes:
   - `idx_test_cases_suite_id`
   - `idx_test_cases_failure_group_id`
   - `idx_test_cases_status`
   - `idx_failure_groups_signature_hash`
   - `idx_run_failure_stats_run_id`

**Acceptance Criteria:**
- `alembic upgrade head` runs without error
- `\dt` in psql shows all 8 tables
- `pgvector` extension is active (`SELECT * FROM pg_extension WHERE extname='vector'`)
- Rollback `alembic downgrade -1` drops all tables cleanly

---

## Task 1.4 — FastAPI App Skeleton + Config + Health Check

### Description
Wire up the FastAPI application factory, Pydantic settings from environment variables, database session dependency, CORS middleware, and a health check endpoint.

### Input
- `DATABASE_URL`, `SECRET_KEY`, `ENVIRONMENT` from `.env`
- SQLAlchemy `SessionLocal` from Task 1.3

### Output

**`app/config.py`:**
```python
class Settings(BaseSettings):
    database_url: str
    redis_url: str
    secret_key: str
    openai_api_key: str
    upload_dir: Path = Path("/app/uploads")
    environment: str = "development"
    access_token_expire_minutes: int = 480

    model_config = SettingsConfigDict(env_file=".env")

settings = Settings()
```

**`app/main.py`:**
```python
app = FastAPI(title="Test Insight", version="0.1.0")

app.add_middleware(CORSMiddleware,
    allow_origins=["*"],       # tightened in prod
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router,   prefix="/api/auth")
app.include_router(runs_router,   prefix="/api/runs")
# ... other routers

@app.get("/health")
def health():
    return {"status": "ok", "environment": settings.environment}
```

**`app/database.py`:**
```python
engine = create_engine(settings.database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
```

**Acceptance Criteria:**
- `GET /health` → `200 {"status": "ok"}`
- `GET /docs` → Swagger UI loads
- Invalid `DATABASE_URL` → app fails at startup with a clear error, not at first request
- `get_db()` opens and closes connection correctly (no connection leaks)

---

## Task 1.5 — Robot Framework XML Parser Service

### Description
Core parsing logic. Read an `output.xml` file using `robot.api` and return a normalized Python dataclass tree ready to be persisted. No DB interaction here — pure transformation.

### Input

**File:** `output.xml` (Robot Framework standard output)  
**Structure example:**
```xml
<robot generated="20241015 14:32:00.000" generator="Robot 7.0">
  <suite name="Regression" source="/tests">
    <suite name="Login">
      <test name="Valid login should succeed" id="s1-s1-t1">
        <kw name="Open Browser" type="kw">...</kw>
        <kw name="Input Text" type="kw">
          <msg timestamp="..." level="FAIL">Element not found: #username</msg>
        </kw>
        <status status="FAIL" starttime="..." endtime="..."
                message="Element not found: #username"/>
      </test>
    </suite>
  </suite>
  <statistics>
    <total><stat pass="850" fail="350" skip="0">All Tests</stat></total>
  </statistics>
</robot>
```

**`services/parser.py` API:**
```python
def parse_output_xml(file_path: Path) -> ParsedRun:
    ...
```

### Output

**Dataclasses returned:**
```python
@dataclass
class ParsedCase:
    name: str
    status: str                    # PASS | FAIL | SKIP
    duration_sec: float
    error_message: str | None      # from <status message="">
    stack_trace: str | None        # last 5 failed keyword names + messages
    tags: list[str]

@dataclass
class ParsedSuite:
    name: str
    full_path: str                 # "Regression.Login"
    duration_sec: float
    cases: list[ParsedCase]
    # stats computed from cases:
    total: int
    passed: int
    failed: int
    skipped: int

@dataclass
class ParsedRun:
    generated_at: datetime
    total: int
    passed: int
    failed: int
    skipped: int
    duration_sec: float
    suites: list[ParsedSuite]      # flat list of leaf suites only
```

**Parsing logic details:**
```python
from robot.api import ExecutionResult, ResultVisitor

class _SuiteCollector(ResultVisitor):
    """
    Walks the suite tree depth-first.
    Collects leaf suites (suites that directly contain test cases).
    For each failed test, extracts:
      - status.message → error_message
      - last 5 failing keywords (name + log message) → stack_trace
    """
```

**Stack trace extraction rule:**
- Walk keyword tree of the test case
- Collect keywords where `kw.status == "FAIL"`
- Take the deepest 5 (most specific)
- Format: `"KW: {kw.name}\n  MSG: {last_fail_message}"`

**Acceptance Criteria:**

| Input | Expected Output |
|---|---|
| Valid `output.xml`, 1200 cases | `ParsedRun` with `total=1200`, correct pass/fail counts |
| All-pass run | `ParsedRun.failed == 0`, all cases `status="PASS"` |
| Nested suites (3 levels deep) | Suites flattened with `full_path = "A.B.C"` |
| Failed test with no message | `error_message = None`, `stack_trace = None` — no crash |
| Corrupted/invalid XML | Raises `ParseError` with filename in message |
| 1200-case file | Parses in < 5 seconds |

---

## Task 1.6 — Upload API Endpoint + File Storage

### Description
`POST /api/runs/upload` endpoint that accepts the XML file + run metadata, saves the file to disk, creates a `TestRun` row in DB with `status="pending"`, and enqueues the Celery ingest task.

### Input

**HTTP Request:**
```
POST /api/runs/upload
Content-Type: multipart/form-data
Authorization: Bearer <token>

Fields:
  file         : File   (required) output.xml
  name         : str    (optional) "Regression Run #412"
  branch       : str    (optional) "main"
  environment  : str    (optional) "staging"
  triggered_by : str    (optional) "github-actions"
```

**Validation rules:**
- File must be `.xml`
- File size limit: 100 MB
- If `name` not provided, default to `f"Run {datetime.now().strftime('%Y-%m-%d %H:%M')}"`

### Output

**Successful Response `202 Accepted`:**
```json
{
  "run_id": "550e8400-e29b-41d4-a716-446655440000",
  "job_id": "celery-task-uuid",
  "status": "pending",
  "message": "File received. Processing started."
}
```

**Error Responses:**
```json
// 400 — wrong file type
{"detail": "Only .xml files are accepted."}

// 413 — file too large
{"detail": "File exceeds 100 MB limit."}

// 401 — missing/invalid token
{"detail": "Not authenticated"}
```

**Side effects:**
1. File saved to `{UPLOAD_DIR}/{run_id}/output.xml`
2. `TestRun` row inserted with `status="pending"`, `file_path` set
3. Celery task `ingest_run` enqueued with `run_id`

**File storage layout:**
```
/app/uploads/
└── 550e8400-e29b-41d4-a716-446655440000/
    └── output.xml
```

**Acceptance Criteria:**
- Upload a 5 MB XML → `202` response in < 500ms
- File exists on disk at expected path after upload
- DB row `test_runs` has `status="pending"`
- Celery task appears in Redis queue (verifiable with `celery inspect active`)
- Upload same file twice → creates two separate `TestRun` rows (no dedup at this stage)
- File > 100 MB → `413`
- Non-XML file → `400`
- No auth token → `401`

---

## Task 1.7 — Celery Ingest Task (Parse → Fingerprint → Persist)

### Description
Background Celery task that runs after upload. It: reads the XML, calls the parser, fingerprints each failure, upserts `FailureGroup` records, inserts suites and test cases, updates `TestRun` status to `done`.

### Input

**Celery task signature:**
```python
@celery_app.task(bind=True, max_retries=3)
def ingest_run(self, run_id: str) -> dict:
    ...
```

**From DB:** `TestRun` row with `status="pending"`, `file_path` pointing to saved XML  
**From disk:** `output.xml` at `file_path`

### Output

**DB state after task completes:**

`test_runs` row updated:
```json
{
  "status": "done",
  "total": 1200,
  "passed": 870,
  "failed": 323,
  "skipped": 7,
  "duration_sec": 4823.5
}
```

`test_suites` rows inserted (one per leaf suite):
```json
[
  {"name": "Login", "full_path": "Regression.Login", "total": 45, "failed": 12, ...},
  {"name": "Checkout", "full_path": "Regression.Checkout", "total": 80, "failed": 31, ...}
]
```

`failure_groups` rows upserted (ON CONFLICT signature_hash → update count):
```json
[
  {
    "signature_hash": "a3f2c1...",
    "sample_message": "Element not found: #username",
    "occurrence_count": 12,
    "first_seen": "2024-10-01T...",
    "last_seen": "2024-10-15T..."
  }
]
```

`test_cases` rows inserted, failed ones linked to `failure_group_id`:
```json
[
  {
    "name": "Valid login should succeed",
    "status": "FAIL",
    "error_message": "Element not found: #username",
    "stack_trace": "KW: Input Text\n  MSG: Element not found: #username",
    "failure_group_id": "uuid-of-failure-group"
  }
]
```

`run_failure_stats` rows inserted (one per unique failure group in this run):
```json
[
  {"run_id": "...", "failure_group_id": "...", "count": 12}
]
```

**Task return value:**
```json
{
  "run_id": "...",
  "status": "done",
  "total": 1200,
  "failed": 323,
  "failure_groups_found": 47,
  "new_groups": 8,
  "existing_groups_updated": 39
}
```

**Error handling:**
- If XML parse fails → `TestRun.status = "failed"`, log error, do NOT retry
- If DB insert fails → retry up to 3 times with exponential backoff
- If task crashes mid-way → `TestRun.status = "failed"` on task `on_failure` hook

**Fingerprinting logic (inside this task):**
```python
def fingerprint(error_message: str, stack_trace: str | None) -> str:
    """
    1. Lowercase error_message
    2. Strip line numbers:  "line 42" → ""
    3. Strip UUIDs, timestamps, dynamic IDs
    4. Strip file paths down to filename only
    5. Concatenate with top 2 stack frames
    6. SHA-256 hash → 64-char hex string
    """
```

**Acceptance Criteria:**
- 1200-case XML fully ingested in < 30 seconds (Celery worker)
- Two identical error messages across different tests → same `failure_group_id`
- Two slightly different messages (different line numbers) → same group after normalization
- `TestRun.status` is `"done"` when task completes
- `TestRun.status` is `"failed"` if XML is corrupted
- Re-running ingest for same XML does not duplicate `failure_groups` (upsert)
- All counts consistent: `sum(suite.failed) == test_run.failed`

---

## Task 1.8 — Run Status Polling Endpoint

### Description
Lightweight endpoint the frontend will poll after upload to show a progress indicator.

### Input

**HTTP Request:**
```
GET /api/runs/{run_id}/status
Authorization: Bearer <token>
```

### Output

**While processing `202`:**
```json
{
  "run_id": "550e8400-...",
  "status": "processing",
  "progress_pct": 65,
  "message": "Parsing test cases..."
}
```

**On completion `200`:**
```json
{
  "run_id": "550e8400-...",
  "status": "done",
  "progress_pct": 100,
  "total": 1200,
  "passed": 870,
  "failed": 323,
  "skipped": 7
}
```

**On failure `200`:**
```json
{
  "run_id": "550e8400-...",
  "status": "failed",
  "progress_pct": 0,
  "message": "XML parse error: malformed document at line 430"
}
```

**Progress tracking strategy:**  
The Celery task updates `TestRun.status` at checkpoints:
- `"pending"` → just uploaded
- `"processing"` → task started
- `"done"` → complete
- `"failed"` → error

**Acceptance Criteria:**
- Poll 5x at 2s intervals after upload → eventually returns `status: "done"`
- Unknown `run_id` → `404`
- Status reflects actual DB state, not stale cache

---

## Task 1.9 — Run List + Run Detail API

### Description
Two read endpoints to verify data was stored correctly and to unblock frontend development in Sprint 3.

### Input

**List endpoint:**
```
GET /api/runs?page=1&limit=20&environment=staging&branch=main
Authorization: Bearer <token>
```

**Detail endpoint:**
```
GET /api/runs/{run_id}
Authorization: Bearer <token>
```

### Output

**`GET /api/runs` → `200`:**
```json
{
  "items": [
    {
      "id": "550e8400-...",
      "name": "Regression Run #412",
      "branch": "main",
      "environment": "staging",
      "triggered_by": "github-actions",
      "status": "done",
      "created_at": "2024-10-15T14:32:00Z",
      "total": 1200,
      "passed": 870,
      "failed": 323,
      "skipped": 7,
      "pass_rate": 72.5,
      "duration_sec": 4823.5
    }
  ],
  "total": 1,
  "page": 1,
  "limit": 20
}
```

**`GET /api/runs/{run_id}` → `200`:**
```json
{
  "id": "550e8400-...",
  "name": "Regression Run #412",
  "branch": "main",
  "environment": "staging",
  "status": "done",
  "created_at": "2024-10-15T14:32:00Z",
  "total": 1200,
  "passed": 870,
  "failed": 323,
  "skipped": 7,
  "pass_rate": 72.5,
  "duration_sec": 4823.5,
  "suites": [
    {
      "id": "...",
      "name": "Login",
      "full_path": "Regression.Login",
      "total": 45,
      "passed": 33,
      "failed": 12,
      "pass_rate": 73.3,
      "duration_sec": 210.4
    }
  ],
  "top_failure_groups": [
    {
      "id": "...",
      "sample_message": "Element not found: #username",
      "count": 12,
      "priority": null
    }
  ]
}
```

**Acceptance Criteria:**
- `GET /api/runs` with no filters returns all done runs, newest first
- `pass_rate` is computed as `round(passed / total * 100, 1)`
- `GET /api/runs/{id}` for `status="processing"` run returns suites as `[]` (not an error)
- Unknown `run_id` → `404 {"detail": "Run not found"}`
- `top_failure_groups` shows top 5 by count

---

## Task 1.10 — Integration Test with Real output.xml

### Description
End-to-end test using a real (or realistic synthetic) Robot Framework `output.xml`. Validates the full pipeline from upload to queryable data.

### Input

**Test fixture:** `tests/fixtures/sample_output.xml`  
- 1200 test cases total  
- 323 failures across 8 suites  
- 47 unique error signatures (so 47 failure groups expected)  
- Includes: assertion errors, timeout errors, element-not-found errors, and 3 cases of intermittent flaky message

### Output

**pytest test file: `tests/test_integration_ingest.py`**

Tests run:
```python
def test_upload_returns_202():
    # POST /api/runs/upload with sample_output.xml
    # Assert 202, run_id in response

def test_run_processes_to_done():
    # Poll GET /api/runs/{run_id}/status until status == "done"
    # Timeout: 60s

def test_run_stats_are_correct():
    # GET /api/runs/{run_id}
    # Assert total=1200, passed=870, failed=323, skipped=7

def test_suites_are_created():
    # Assert 8 suites created with correct names

def test_failure_groups_created():
    # Assert 47 failure groups exist after run

def test_identical_errors_grouped():
    # Find two cases with same error → assert same failure_group_id

def test_stack_trace_extracted():
    # Assert at least one case has non-null stack_trace

def test_run_list_contains_new_run():
    # GET /api/runs → assert new run appears
```

**Acceptance Criteria:**
- All 8 tests pass
- Test suite runs in < 90 seconds
- No DB rows left in `pending`/`processing` state after tests

---

## Sprint 1 — Exit Criteria Summary

| Check | Target |
|---|---|
| `docker compose up` → all 5 services healthy | ✅ |
| `POST /api/runs/upload` with real `output.xml` → `202` | ✅ |
| Background Celery task completes in < 30s | ✅ |
| All 1200 cases in DB with correct status | ✅ |
| All 47 failure groups correctly fingerprinted | ✅ |
| `GET /api/runs/{id}` returns accurate stats | ✅ |
| All integration tests pass | ✅ |
| No crashes on malformed XML | ✅ |
