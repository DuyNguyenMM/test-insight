"""Hard-delete test artifacts for a project (purge or retention). Trend charts read from DB — no separate tables."""

from __future__ import annotations

import shutil
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import and_, delete, or_
from sqlalchemy.orm import Session

from app.models.failure_group import FailureGroup
from app.models.suite_priority import SuitePriority
from app.models.tag import Tag
from app.models.test_case_identity import TestCaseIdentity
from app.models.test_run import TestRun


def delete_run_upload_dir(file_path: str | None) -> None:
    """Remove the upload directory for one run (parent of output.xml)."""
    if not file_path:
        return
    try:
        p = Path(file_path).resolve()
        if not p.exists():
            return
        parent = p.parent
        if parent.is_dir():
            shutil.rmtree(parent, ignore_errors=True)
    except OSError:
        pass


def purge_project_test_data(db: Session, project_id: uuid.UUID) -> int:
    """
    Delete all test runs (hard delete), uploaded files, identities, failure groups,
    suite priorities, and tags for this project. Members and project settings are kept.
    """
    runs = db.query(TestRun.file_path).filter(TestRun.project_id == project_id).all()
    count = len(runs)
    for (fp,) in runs:
        delete_run_upload_dir(fp)

    db.execute(delete(TestRun).where(TestRun.project_id == project_id))
    db.execute(delete(TestCaseIdentity).where(TestCaseIdentity.project_id == project_id))
    db.execute(delete(FailureGroup).where(FailureGroup.project_id == project_id))
    db.execute(delete(SuitePriority).where(SuitePriority.project_id == project_id))
    db.execute(delete(Tag).where(Tag.project_id == project_id))
    db.commit()
    return count


def apply_retention_for_project(db: Session, project_id: uuid.UUID, older_than_days: int) -> int:
    """
    Hard-delete runs whose completion time (or creation if never completed) is older than N days.
    Identities and failure groups are kept.
    """
    if older_than_days < 1:
        return 0

    cutoff = datetime.now(timezone.utc) - timedelta(days=older_than_days)

    runs = (
        db.query(TestRun)
        .filter(
            TestRun.project_id == project_id,
            or_(
                and_(TestRun.completed_at.isnot(None), TestRun.completed_at < cutoff),
                and_(TestRun.completed_at.is_(None), TestRun.created_at < cutoff),
            ),
        )
        .all()
    )

    for r in runs:
        delete_run_upload_dir(r.file_path)

    ids = [r.id for r in runs]
    if not ids:
        db.commit()
        return 0

    db.execute(delete(TestRun).where(TestRun.id.in_(ids)))
    db.commit()
    return len(ids)
