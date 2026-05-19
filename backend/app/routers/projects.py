import re
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_admin
from app.core.project_access import effective_project_role_rank, require_project_role
from app.database import get_db
from app.models.project import Project, ProjectMember
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.project import (
    AddMemberRequest,
    DeletedRunsResult,
    PatchMemberRequest,
    ProjectCreate,
    ProjectMemberOut,
    ProjectOut,
    ProjectPatch,
    PurgeProjectTestDataRequest,
)
from app.schemas.project_settings import ProjectSettingsPatch, ProjectSettingsPublic
from app.services.project_settings import apply_patch, merged_settings, to_public
from app.services.project_data import apply_retention_for_project, purge_project_test_data as purge_all_project_test_data

router = APIRouter()

_EDITOR_RANK = 1
_OWNER_RANK = 2


def _settings_public_for_user(
    db: Session,
    current_user: User,
    project_id: uuid.UUID,
    raw: dict,
) -> ProjectSettingsPublic:
    rank = effective_project_role_rank(db, current_user, project_id)
    can_edit = rank is not None and rank >= _EDITOR_RANK
    can_purge_data = rank is not None and rank >= _OWNER_RANK
    return to_public(merged_settings(raw), can_edit=can_edit, can_purge_data=can_purge_data)


def _slugify(text: str) -> str:
    """Convert a project name into a URL-safe slug."""
    slug = text.lower().strip()
    slug = re.sub(r"[^\w\s-]", "", slug)
    slug = re.sub(r"[\s_-]+", "-", slug)
    slug = slug.strip("-")
    return slug[:100]


def _get_project_or_404(project_id: uuid.UUID, db: Session) -> Project:
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


def _require_member(project: Project, user: User, min_role: str = "viewer") -> ProjectMember:
    """Return the membership row or raise 403. Admins bypass membership checks."""
    if user.role in ("admin", "superadmin"):
        return None  # allowed without a membership row
    role_rank = {"viewer": 0, "editor": 1, "owner": 2}
    membership = next(
        (m for m in project.members if m.user_id == user.id), None
    )
    if not membership or role_rank.get(membership.role, -1) < role_rank.get(min_role, 0):
        raise HTTPException(status_code=403, detail="Insufficient project access")
    return membership


# ── project CRUD ──────────────────────────────────────────────────────────────

@router.get("", response_model=PaginatedResponse[ProjectOut])
def list_projects(
    page: int = 1,
    limit: int = 50,
    include_archived: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Admins see all projects. Regular users see only projects they are a member of.
    Uses a JOIN on membership instead of IN(subquery) for a simpler plan at scale.
    """
    q = db.query(Project)

    if current_user.role not in ("admin", "superadmin"):
        q = q.join(ProjectMember, ProjectMember.project_id == Project.id).filter(
            ProjectMember.user_id == current_user.id
        )

    if not include_archived:
        q = q.filter(Project.is_archived.is_(False))

    total = q.count()
    projects = q.order_by(Project.name).offset((page - 1) * limit).limit(limit).all()
    return PaginatedResponse(items=projects, total=total, page=page, limit=limit)


@router.post("", response_model=ProjectOut, status_code=201)
def create_project(
    payload: ProjectCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    slug = payload.slug or _slugify(payload.name)

    existing = db.query(Project).filter(
        (Project.name == payload.name) | (Project.slug == slug)
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="A project with that name or slug already exists")

    project = Project(
        name=payload.name,
        slug=slug,
        description=payload.description,
        created_by=current_user.id,
        settings={},
    )
    db.add(project)
    db.flush()

    # Creator automatically becomes the owner
    db.add(ProjectMember(project_id=project.id, user_id=current_user.id, role="owner"))
    db.commit()
    db.refresh(project)
    return project


@router.get("/{project_id}/settings", response_model=ProjectSettingsPublic)
def get_project_settings(
    project_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = _get_project_or_404(project_id, db)
    require_project_role(db, current_user, project_id, "viewer")
    raw = project.settings if isinstance(project.settings, dict) else {}
    return _settings_public_for_user(db, current_user, project_id, raw)


@router.post("/{project_id}/purge-test-data", response_model=DeletedRunsResult)
def purge_project_test_data_endpoint(
    project_id: uuid.UUID,
    payload: PurgeProjectTestDataRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Hard-delete all test runs, artifacts, identities, failure groups, tags. Owners only."""
    _get_project_or_404(project_id, db)
    require_project_role(db, current_user, project_id, "owner")
    _ = payload  # confirmation validated by schema
    deleted = purge_all_project_test_data(db, project_id)
    return DeletedRunsResult(deleted_runs=deleted)


@router.post("/{project_id}/maintenance/apply-retention", response_model=DeletedRunsResult)
def apply_retention_endpoint(
    project_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run retention policy once using current workspace settings (same rules as the daily job)."""
    project = _get_project_or_404(project_id, db)
    require_project_role(db, current_user, project_id, "editor")
    raw = project.settings if isinstance(project.settings, dict) else {}
    merged = merged_settings(raw)
    ret = merged.get("retention") or {}
    days = int(ret.get("delete_runs_after_days") or 90)
    if days < 1:
        raise HTTPException(status_code=400, detail="delete_runs_after_days must be at least 1")
    deleted = apply_retention_for_project(db, project_id, days)
    return DeletedRunsResult(deleted_runs=deleted)


@router.patch("/{project_id}/settings", response_model=ProjectSettingsPublic)
def patch_project_settings(
    project_id: uuid.UUID,
    payload: ProjectSettingsPatch,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = _get_project_or_404(project_id, db)
    require_project_role(db, current_user, project_id, "editor")
    raw = project.settings if isinstance(project.settings, dict) else {}
    base = merged_settings(raw)
    updated = apply_patch(base, payload)
    project.settings = updated
    db.commit()
    db.refresh(project)
    raw = project.settings if isinstance(project.settings, dict) else {}
    return _settings_public_for_user(db, current_user, project_id, raw)


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(
    project_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = _get_project_or_404(project_id, db)
    _require_member(project, current_user, "viewer")
    return project


@router.patch("/{project_id}", response_model=ProjectOut)
def update_project(
    project_id: uuid.UUID,
    payload: ProjectPatch,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = _get_project_or_404(project_id, db)
    _require_member(project, current_user, "owner")

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(project, field, value)

    db.commit()
    db.refresh(project)
    return project


@router.delete("/{project_id}", status_code=204)
def delete_project(
    project_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _: User = Depends(require_admin),
):
    """Permanently delete a project. Admin only."""
    project = _get_project_or_404(project_id, db)
    db.delete(project)
    db.commit()


# ── project members ───────────────────────────────────────────────────────────

@router.get("/{project_id}/members", response_model=list[ProjectMemberOut])
def list_members(
    project_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = _get_project_or_404(project_id, db)
    _require_member(project, current_user, "viewer")
    return project.members


@router.post("/{project_id}/members", response_model=ProjectMemberOut, status_code=201)
def add_member(
    project_id: uuid.UUID,
    payload: AddMemberRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = _get_project_or_404(project_id, db)
    _require_member(project, current_user, "owner")

    target_user = db.query(User).filter(User.id == payload.user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found")

    existing = db.query(ProjectMember).filter(
        ProjectMember.project_id == project_id,
        ProjectMember.user_id == payload.user_id,
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="User is already a member of this project")

    member = ProjectMember(
        project_id=project_id,
        user_id=payload.user_id,
        role=payload.role,
    )
    db.add(member)
    db.commit()
    db.refresh(member)
    return member


@router.patch("/{project_id}/members/{user_id}", response_model=ProjectMemberOut)
def update_member_role(
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: PatchMemberRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = _get_project_or_404(project_id, db)
    _require_member(project, current_user, "owner")

    member = db.query(ProjectMember).filter(
        ProjectMember.project_id == project_id,
        ProjectMember.user_id == user_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    member.role = payload.role
    db.commit()
    db.refresh(member)
    return member


@router.delete("/{project_id}/members/{user_id}", status_code=204)
def remove_member(
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = _get_project_or_404(project_id, db)
    _require_member(project, current_user, "owner")

    member = db.query(ProjectMember).filter(
        ProjectMember.project_id == project_id,
        ProjectMember.user_id == user_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    # Prevent removing the last owner
    if member.role == "owner":
        owner_count = db.query(ProjectMember).filter(
            ProjectMember.project_id == project_id,
            ProjectMember.role == "owner",
        ).count()
        if owner_count <= 1:
            raise HTTPException(
                status_code=400,
                detail="Cannot remove the last owner. Assign another owner first.",
            )

    db.delete(member)
    db.commit()
