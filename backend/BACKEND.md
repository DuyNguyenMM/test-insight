# Backend — Developer Guide

## Tech stack

| Layer | Technology |
|---|---|
| API framework | FastAPI 0.115 + Uvicorn |
| Database | PostgreSQL 16 + pgvector |
| ORM / migrations | SQLAlchemy 2 + Alembic |
| Task queue | Celery 5 + Redis 7 |
| Auth | JWT (python-jose) + bcrypt (passlib) |
| Report parsing | Robot Framework XML, Allure XML (lxml) |
| AI analysis | OpenAI (gpt-4o + text-embedding-3-small) |
| Python version | 3.12 |

---

## Prerequisites

- Docker Desktop (recommended path) **or** Python 3.12 + PostgreSQL 16 + Redis 7 installed locally
- `openssl` — to generate a secret key

---

## 1. Environment file

Copy the example file to the project root (not inside `backend/`):

```bash
cp .env.example .env
```

Edit `.env` and fill in the required values:

```dotenv
# ── PostgreSQL ──────────────────────────────────────────────
POSTGRES_USER=testinsight
POSTGRES_PASSWORD=changeme          # change in production
POSTGRES_DB=testinsight
DATABASE_URL=postgresql://testinsight:changeme@db:5432/testinsight

# ── Redis ───────────────────────────────────────────────────
REDIS_URL=redis://redis:6379/0

# ── Security ────────────────────────────────────────────────
# Generate a strong key:  openssl rand -hex 32
SECRET_KEY=change-this-to-a-random-64-char-hex-string
ACCESS_TOKEN_EXPIRE_MINUTES=480

# ── OpenAI (optional — AI analysis is skipped when empty) ───
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o
OPENAI_EMBEDDING_MODEL=text-embedding-3-small

# ── Storage ─────────────────────────────────────────────────
UPLOAD_DIR=/app/uploads
MAX_UPLOAD_SIZE_MB=500

# ── App ─────────────────────────────────────────────────────
ENVIRONMENT=development
LOG_LEVEL=INFO
CORS_ORIGINS=["http://localhost:3000","http://localhost:80"]
```

> **Note:** `DATABASE_URL` inside the container must use the Docker service hostname `db`, not `localhost`.

---

## 2. Start with Docker (recommended)

```bash
# From the project root
docker compose up --build
```

This starts four services in the correct order:

| Service | Port | Description |
|---|---|---|
| `db` | 5432 | PostgreSQL + pgvector |
| `redis` | 6379 | Redis broker & result backend |
| `api` | 8000 | FastAPI with `--reload` (hot-reload) |
| `worker` | — | Celery worker (concurrency 2) |

### Run migrations

Migrations must run once after the first `docker compose up`:

```bash
docker compose exec api alembic upgrade head
```

### Create the first admin user

```bash
docker compose exec api python - <<'EOF'
from app.database import SessionLocal
from app.models.user import User
from app.core.security import hash_password

db = SessionLocal()
admin = User(
    username="admin",
    email="admin@example.com",
    hashed_password=hash_password("changeme"),
    role="admin",
)
db.add(admin)
db.commit()
print("Admin user created.")
EOF
```

### Useful Docker commands

```bash
# Follow logs for the API only
docker compose logs -f api

# Follow logs for the Celery worker only
docker compose logs -f worker

# Restart a single service without rebuilding
docker compose restart api

# Rebuild a single service after dependency changes
docker compose up --build api

# Open a shell inside the API container
docker compose exec api bash

# Stop everything and remove containers (data volumes are preserved)
docker compose down
```

---

## 3. Start locally (without Docker)

Use this when you want to run Python directly on your machine for faster iteration.

### 3.1 Infrastructure (PostgreSQL + Redis)

Start only the databases via Docker Compose:

```bash
docker compose up db redis -d
```

### 3.2 Python environment

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 3.3 Local `.env`

When running locally, `DATABASE_URL` must point to `localhost` instead of the Docker hostname `db`:

```dotenv
DATABASE_URL=postgresql://testinsight:changeme@localhost:5432/testinsight
REDIS_URL=redis://localhost:6379/0
UPLOAD_DIR=./uploads
```

### 3.4 Run migrations

```bash
cd backend
alembic upgrade head
```

### 3.5 Start the API

```bash
cd backend
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 3.6 Start the Celery worker

Open a second terminal (with the same venv activated):

```bash
cd backend
celery -A app.celery_app worker --loglevel=info --concurrency=2
```

---

## 4. API overview

Once running, interactive documentation is available at:

| URL | Description |
|---|---|
| `http://localhost:8000/docs` | Swagger UI |
| `http://localhost:8000/redoc` | ReDoc |
| `http://localhost:8000/health` | Health check (no auth required) |

### Endpoint groups

| Prefix | Tag | Purpose |
|---|---|---|
| `/api/auth` | auth | Login, current user profile |
| `/api/runs` | runs | Upload XML report, list/get/delete runs |
| `/api/failure-groups` | failure-groups | Browse, triage, and patch failure groups |
| `/api/trends` | trends | Pass-rate trend, suite health, flaky tests |
| `/api/export` | export | Download run failure data as CSV |
| `/api/admin` | admin | User management (admin role required) |

### Authentication

All endpoints (except `POST /api/auth/login` and `GET /health`) require a Bearer token.

```bash
# 1. Get a token
curl -s -X POST http://localhost:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "changeme"}' | jq .access_token

# 2. Use it
curl http://localhost:8000/api/runs?project_id=<uuid> \
  -H "Authorization: Bearer <token>"
```

### Upload a report

**Robot Framework** (`report_format=robot`): exactly one `.xml` file as `files`.

```bash
curl -X POST http://localhost:8000/api/runs/upload \
  -H "Authorization: Bearer <token>" \
  -F "report_format=robot" \
  -F "files=@output.xml" \
  -F "project_id=<uuid>" \
  -F "branch=main" \
  -F "environment=staging"
```

**Allure** (`report_format=allure`): one or more `*-result.json` files (repeat `-F files=@…`).

```bash
curl -X POST http://localhost:8000/api/runs/upload \
  -H "Authorization: Bearer <token>" \
  -F "report_format=allure" \
  -F "files=@allure-results/a-result.json" \
  -F "files=@allure-results/b-result.json" \
  -F "project_id=<uuid>"
```

The endpoint applies **total** payload size up to **500 MB** (configurable via `MAX_UPLOAD_SIZE_MB`). Payload is streamed to disk in 8 MB chunks. Processing is handed off to the Celery worker asynchronously; poll `GET /api/runs/{run_id}/status` to track progress.

---

## 5. Configuration reference

All settings are loaded from environment variables (or `.env`). Defaults shown below.

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | `postgresql://testinsight:changeme@localhost:5432/testinsight` | SQLAlchemy connection string |
| `REDIS_URL` | `redis://localhost:6379/0` | Celery broker & result backend |
| `SECRET_KEY` | *(insecure dev default)* | JWT signing key — **must change in production** |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `480` | JWT lifetime (8 hours) |
| `OPENAI_API_KEY` | `""` | Leave empty to disable AI analysis |
| `OPENAI_MODEL` | `gpt-4o` | Chat model for failure summaries |
| `OPENAI_EMBEDDING_MODEL` | `text-embedding-3-small` | Embedding model |
| `UPLOAD_DIR` | `/app/uploads` | Directory where uploaded XML files are stored |
| `MAX_UPLOAD_SIZE_MB` | `500` | Hard limit on uploaded file size |
| `ENVIRONMENT` | `development` | `development` or `production` |
| `LOG_LEVEL` | `INFO` | Uvicorn / Python logging level |
| `CORS_ORIGINS` | `["http://localhost:3000","http://localhost:80"]` | Allowed CORS origins (JSON array) |

---

## 6. Database migrations

```bash
# Apply all pending migrations
alembic upgrade head

# Check current revision
alembic current

# View migration history
alembic history --verbose

# Create a new migration (auto-detect model changes)
alembic revision --autogenerate -m "describe your change"

# Roll back one step
alembic downgrade -1
```

---

## 7. Running tests

```bash
cd backend
pytest -v
```

Async tests use `pytest-asyncio` (configured in `pyproject.toml`).

---

## 8. Production deployment

```bash
# Build the production image
docker compose -f docker-compose.prod.yml build

# Start in production mode
docker compose -f docker-compose.prod.yml up -d

# Run migrations
docker compose -f docker-compose.prod.yml exec api alembic upgrade head
```

Production differences from development:

| | Development | Production |
|---|---|---|
| Uvicorn workers | 1 (with `--reload`) | 4 (no reload) |
| Celery concurrency | 2 | 4 |
| Redis persistence | no | yes (`appendonly`) |
| App user | root | `appuser` (non-root) |
| Source mount | bind-mounted (live edit) | baked into image |
