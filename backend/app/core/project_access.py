"""Project membership checks — indexed lookups, no N+1 via lazy-loaded relationships."""

from __future__ import annotations

import uuid

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.project import ProjectMember
from app.models.user import User

_ROLE_RANK = {"viewer": 0, "editor": 1, "owner": 2}


def effective_project_role_rank(db: Session, user: User, project_id: uuid.UUID) -> int | None:
    """
    Return role rank for this user on the project, or None if not a member.
    Platform admins act as full access without a membership row.
    """
    if user.role in ("admin", "superadmin"):
        return 99
    row = (
        db.query(ProjectMember.role)
        .filter(
            ProjectMember.project_id == project_id,
            ProjectMember.user_id == user.id,
        )
        .first()
    )
    if not row:
        return None
    return _ROLE_RANK.get(row[0], -1)


def require_project_role(db: Session, user: User, project_id: uuid.UUID, min_role: str) -> None:
    """Raise 403 unless user meets minimum project role (viewer < editor < owner)."""
    need = _ROLE_RANK.get(min_role, 0)
    got = effective_project_role_rank(db, user, project_id)
    if got is None:
        raise HTTPException(status_code=403, detail="You do not have access to this project")
    if got < need:
        raise HTTPException(
            status_code=403,
            detail="Insufficient permissions for this action on this project",
        )
