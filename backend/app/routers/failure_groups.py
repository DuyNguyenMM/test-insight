import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user
from app.core.project_access import require_project_role
from app.database import get_db
from app.models.failure_group import FailureGroup
from app.models.test_case import TestCase
from app.models.test_suite import TestSuite
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.failure_group import FailedCaseOut, FailureGroupDetail, FailureGroupListItem, FailureGroupPatch

_SORTABLE_FIELDS = frozenset({"priority_score", "total_occurrences", "affected_runs_count", "first_seen_at", "last_seen_at"})

router = APIRouter()


@router.get("", response_model=PaginatedResponse[FailureGroupListItem])
def list_failure_groups(
    project_id: uuid.UUID,
    priority: str | None = None,
    classification: str | None = None,
    status: str | None = None,
    sort_by: str = "priority_score",
    page: int = 1,
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "viewer")

    q = db.query(FailureGroup).filter(FailureGroup.project_id == project_id)

    if priority:
        q = q.filter(FailureGroup.priority == priority)
    if classification:
        q = q.filter(FailureGroup.classification == classification)
    if status:
        q = q.filter(FailureGroup.status == status)

    if sort_by not in _SORTABLE_FIELDS:
        raise HTTPException(status_code=400, detail=f"Invalid sort_by value. Allowed: {sorted(_SORTABLE_FIELDS)}")
    sort_col = getattr(FailureGroup, sort_by)
    q = q.order_by(sort_col.desc())

    total = q.count()
    groups = q.offset((page - 1) * limit).limit(limit).all()
    return PaginatedResponse(items=groups, total=total, page=page, limit=limit)


@router.get("/{group_id}", response_model=FailureGroupDetail)
def get_failure_group(
    group_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = (
        db.query(FailureGroup)
        .options(joinedload(FailureGroup.tickets), joinedload(FailureGroup.tags))
        .filter(FailureGroup.id == group_id)
        .first()
    )
    if not group:
        raise HTTPException(status_code=404, detail="Failure group not found")

    require_project_role(db, current_user, group.project_id, "viewer")

    return group


@router.get("/{group_id}/cases", response_model=PaginatedResponse[FailedCaseOut])
def list_failure_group_cases(
    group_id: uuid.UUID,
    run_id: uuid.UUID | None = None,
    suite: str | None = None,
    page: int = 1,
    limit: int = 25,
    search: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = db.query(FailureGroup).filter(FailureGroup.id == group_id).first()
    if not group:
        raise HTTPException(status_code=404, detail="Failure group not found")

    require_project_role(db, current_user, group.project_id, "viewer")

    try:
        q = (
            db.query(TestCase)
            .join(TestSuite, TestSuite.id == TestCase.suite_id)
            .filter(TestCase.failure_group_id == group_id, TestCase.status == "FAIL")
        )
        if run_id:
            q = q.filter(TestCase.run_id == run_id)
        if suite:
            q = q.filter(TestSuite.name == suite)
        if search:
            q = q.filter(TestCase.name.ilike(f"%{search}%"))

        total = q.count()
        cases = (
            q.order_by(TestCase.created_at.desc())
            .offset((page - 1) * limit)
            .limit(limit)
            .all()
        )

        items = [
            FailedCaseOut(
                id=tc.id,
                name=tc.name,
                suite=tc.suite.name,
                suite_full_path=tc.suite.full_path,
                duration_sec=tc.duration_sec,
                is_new=tc.is_new_failure,
                prev_status=tc.prev_status,
            )
            for tc in cases
        ]
    except Exception:
        db.rollback()
        items = []
        total = 0

    return PaginatedResponse(items=items, total=total, page=page, limit=limit)


@router.patch("/{group_id}", response_model=FailureGroupDetail)
def update_failure_group(
    group_id: uuid.UUID,
    payload: FailureGroupPatch,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = db.query(FailureGroup).filter(FailureGroup.id == group_id).first()
    if not group:
        raise HTTPException(status_code=404, detail="Failure group not found")

    require_project_role(db, current_user, group.project_id, "editor")

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(group, field, value)

    if "priority" in update_data:
        group.priority_override = True

    db.commit()
    db.refresh(group)
    return group
