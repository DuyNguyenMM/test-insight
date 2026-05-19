"""Robot variable file: BASE_URL / API_BASE_URL from env; headless follows HEADED (same as Playwright)."""

from __future__ import annotations

import os


def _truthy(name: str, default: str = "false") -> bool:
    return os.getenv(name, default).strip().lower() in ("1", "true", "yes", "on")


BASE_URL = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
API_BASE_URL = os.getenv("API_BASE_URL", "http://localhost:8000").rstrip("/")
# Playwright automation uses HEADED=true for visible browser; Robot Browser uses headless=...
HEADLESS = not _truthy("HEADED", "false")
