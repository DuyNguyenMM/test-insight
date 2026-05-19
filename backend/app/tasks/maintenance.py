"""Periodic maintenance tasks (retention, etc.)."""

from celery import shared_task

from app.database import SessionLocal
from app.models.project import Project
from app.services.project_data import apply_retention_for_project
from app.services.project_settings import merged_settings


@shared_task(name="app.tasks.maintenance.retention_sweep")
def retention_sweep() -> dict:
    """Delete old runs per project when retention.enabled is true in workspace settings."""
    db = SessionLocal()
    total_deleted = 0
    projects_checked = 0
    try:
        projects = db.query(Project).filter(Project.is_archived.is_(False)).all()
        for project in projects:
            projects_checked += 1
            raw = project.settings if isinstance(project.settings, dict) else {}
            merged = merged_settings(raw)
            ret = merged.get("retention") or {}
            if not ret.get("enabled"):
                continue
            days = int(ret.get("delete_runs_after_days") or 0)
            if days < 1:
                continue
            total_deleted += apply_retention_for_project(db, project.id, days)
        return {
            "projects_checked": projects_checked,
            "runs_deleted": total_deleted,
        }
    finally:
        db.close()
