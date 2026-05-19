from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.staticfiles import StaticFiles

from app.config import settings
from app.database import check_db_connection
from app.routers import auth, runs, projects, failure_groups, trends, export, admin, manual_cases


@asynccontextmanager
async def lifespan(app: FastAPI):
    if not check_db_connection():
        raise RuntimeError("Cannot connect to database. Check DATABASE_URL.")
    yield


app = FastAPI(
    title="Test Insight API",
    version="0.1.0",
    description="Test report analysis dashboard API",
    lifespan=lifespan,
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router,           prefix="/api/auth",           tags=["auth"])
app.include_router(projects.router,       prefix="/api/projects",       tags=["projects"])
app.include_router(runs.router,           prefix="/api/runs",           tags=["runs"])
app.include_router(failure_groups.router, prefix="/api/failure-groups", tags=["failure-groups"])
app.include_router(trends.router,         prefix="/api/trends",         tags=["trends"])
app.include_router(export.router,         prefix="/api/export",         tags=["export"])
app.include_router(admin.router,          prefix="/api/admin",          tags=["admin"])
app.include_router(manual_cases.router,   prefix="/api",                tags=["manual-cases"])


@app.get("/health", tags=["health"])
def health_check():
    return {"status": "ok", "environment": settings.environment}


def _mount_frontend_spa() -> None:
    """Serve the Vite production build from ./static when present (Docker / bundled deploy)."""
    static_root = Path(__file__).resolve().parent.parent / "static"
    index = static_root / "index.html"
    if not index.is_file():
        return
    app.mount("/", StaticFiles(directory=str(static_root), html=True), name="frontend")


_mount_frontend_spa()
