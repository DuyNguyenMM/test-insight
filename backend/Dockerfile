# Build context must be the repository root (see docker-compose): docker build -f backend/Dockerfile .

FROM node:22.14.0-alpine AS frontend-builder
WORKDIR /frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npx vite build

FROM python:3.13-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq-dev gcc libc6-dev \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# ── Development (hot-reload; compose mounts ./backend over /app) ─────────────
FROM base AS development
COPY backend/ .

# ── Production (bundled SPA under /app/static) ───────────────────────────────
FROM base AS production
COPY --from=frontend-builder /frontend/dist /app/static
COPY backend/ .
RUN useradd -m appuser && chown -R appuser /app
USER appuser
