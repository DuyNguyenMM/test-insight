# Test Insight Dashboard

A multi-user dashboard for analyzing Robot Framework (and Allure) test reports.
Groups failures by root cause, scores priority, visualizes trends, and uses AI to
accelerate triage decisions.

## Quick Start

```bash
cp .env.example .env
# Edit .env — set POSTGRES_PASSWORD and OPENAI_API_KEY at minimum

docker compose up --build
```

Then open:
- **Dev UI (Vite)** → http://localhost:3000
- **API** (incl. OpenAPI) → http://localhost:8000 — docs at **/api/docs**

## Upload a Report via API (for CI integration)

**Robot Framework** — one `output.xml`:

```bash
curl -X POST http://localhost:8000/api/runs/upload \
  -H "Authorization: Bearer <token>" \
  -F "report_format=robot" \
  -F "files=@output.xml" \
  -F "project_id=<uuid>" \
  -F "name=Regression #412" \
  -F "branch=main" \
  -F "environment=staging"
```

**Allure** — upload every `*-result.json` from `allure-results/` (repeat `-F files=@…` per file):

```bash
curl -X POST http://localhost:8000/api/runs/upload \
  -H "Authorization: Bearer <token>" \
  -F "report_format=allure" \
  -F "files=@allure-results/test-suite-a-result.json" \
  -F "files=@allure-results/test-suite-b-result.json" \
  -F "project_id=<uuid>" \
  -F "name=Nightly Allure"
```

## Architecture

```
React (Vite)  ──▶  FastAPI  ──▶  PostgreSQL 16 + pgvector
                      │
                   Celery  ──▶  Redis (task queue)
                      │
                  OpenAI API (AI analysis)
```

## Production deployment (Docker)

The production image bundles the **built React app** under FastAPI’s `static` folder, so you only run **one app image** (api, worker, beat) plus **Postgres** and **Redis**—no separate Nginx. The API serves the SPA and `/api` on the same port (mapped to **80** on the host by default).

### Run from a registry (another host)

1. Copy `.env.example` to `.env` and set at least `POSTGRES_*`, `DATABASE_URL` (host `db`), `SECRET_KEY`, and `OPENAI_API_KEY` if you use AI. Set `ENVIRONMENT=production` where appropriate.

2. Pull and start (same image tag for api, worker, beat):

```bash
export TEST_INSIGHT_API_IMAGE=ghcr.io/your-org/test-insight-api:1.0.0
docker compose -f docker-compose.registry.yml pull
docker compose -f docker-compose.registry.yml up -d
```

3. Open **http://\<host\>** (dashboard + API same origin). Use **`HTTP_PORT`** if port 80 is busy.

### Build locally (maintainer)

From the **repository root** (build context must include `frontend/`):

```bash
docker build -t ghcr.io/your-org/test-insight-api:1.0.0 -f backend/Dockerfile --target production .
docker push ghcr.io/your-org/test-insight-api:1.0.0
```

Or:

```bash
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d
```

Put TLS in front (load balancer, Caddy, Traefik, …) if you need HTTPS.

## Development

```bash
# Backend only
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload

# Frontend only
cd frontend
pnpm install
pnpm dev
```

## Running migrations

```bash
# Apply all migrations
docker compose exec api alembic upgrade head

# Create a new migration
docker compose exec api alembic revision --autogenerate -m "description"
```

## Docs

- [DEPLOY.md](./DEPLOY.md) — **Deploy** on a private machine or other environments (Docker, flows, registry/offline)
- [OVERVIEW.md](./OVERVIEW.md) — Full architecture and design
- [SCHEMA.md](./SCHEMA.md)    — Database schema with rationale
- [SPRINT_1.md](./SPRINT_1.md) — Sprint 1 task breakdown
