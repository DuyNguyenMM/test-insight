import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.project_access import require_project_role
from app.database import get_db
from app.models.user import User

router = APIRouter()

# Live SQL mirrors SCHEMA.md MV definitions so charts work even when
# REFRESH MATERIALIZED VIEW fails or views are empty/stale.


@router.get("/pass-rate")
def pass_rate_trend(
    project_id: uuid.UUID,
    last_n_runs: int = 20,
    environment: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "viewer")

    env_clause = "AND tr.environment = :env" if environment else ""
    params: dict = {"project_id": project_id, "limit": last_n_runs}
    if environment:
        params["env"] = environment

    sql = f"""
        SELECT
            tr.id AS run_id,
            tr.created_at,
            COALESCE(ROUND(tr.passed::numeric / NULLIF(tr.total, 0) * 100, 1), 0) AS pass_rate,
            COALESCE(SUM(CASE WHEN rfs.is_new THEN 1 ELSE 0 END), 0)::integer
                AS new_failure_group_count,
            COALESCE(SUM(CASE WHEN NOT rfs.is_new THEN 1 ELSE 0 END), 0)::integer
                AS recurring_failure_group_count
        FROM test_runs tr
        LEFT JOIN run_failure_stats rfs ON rfs.run_id = tr.id
        WHERE tr.project_id = :project_id
          AND tr.status = 'done'
          AND tr.deleted_at IS NULL
          {env_clause}
        GROUP BY tr.id, tr.created_at, tr.passed, tr.total
        ORDER BY tr.created_at DESC
        LIMIT :limit
    """

    try:
        rows = db.execute(text(sql), params).fetchall()
    except Exception:
        db.rollback()
        rows = []

    # Chronological order for charts (oldest → newest)
    out = []
    for r in reversed(rows):
        m = dict(r._mapping)
        pr = m.get("pass_rate")
        if pr is not None:
            m["pass_rate"] = float(pr)
        out.append(m)
    return out


@router.get("/suite-health")
def suite_health(
    project_id: uuid.UUID,
    last_n_runs: int = 10,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "viewer")

    _ = last_n_runs  # API compat; suite list is naturally bounded by ingested data

    sql = """
        SELECT
            ts.full_path,
            tr.created_at AS run_created_at,
            COALESCE(ROUND(ts.passed::numeric / NULLIF(ts.total, 0) * 100, 1), 0) AS pass_rate,
            COALESCE(sp.priority, 'P2') AS suite_priority
        FROM test_suites ts
        INNER JOIN test_runs tr ON ts.run_id = tr.id
        LEFT JOIN suite_priorities sp
            ON sp.project_id = tr.project_id
           AND sp.suite_full_path = ts.full_path
        WHERE tr.project_id = :project_id
          AND tr.status = 'done'
          AND tr.deleted_at IS NULL
        ORDER BY ts.full_path, tr.created_at DESC
    """

    try:
        rows = db.execute(text(sql), {"project_id": project_id}).fetchall()
    except Exception:
        db.rollback()
        rows = []

    out = []
    for r in rows:
        m = dict(r._mapping)
        pr = m.get("pass_rate")
        if pr is not None:
            m["pass_rate"] = float(pr)
        out.append(m)
    return out


@router.get("/flaky")
def flaky_tests(
    project_id: uuid.UUID,
    min_runs: int = Query(3, ge=3, le=500),
    search: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "viewer")

    search_clause = ""
    params: dict = {"project_id": project_id, "min_runs": min_runs}
    if search and search.strip():
        search_clause = " AND (tci.test_name ILIKE :search OR tci.suite_full_path ILIKE :search)"
        params["search"] = f"%{search.strip()}%"

    sql = f"""
        SELECT
            tci.id,
            tci.suite_full_path,
            tci.test_name,
            tci.total_runs,
            tci.total_failures,
            tci.total_passes,
            tci.last_seen_at,
            tci.flakiness_score,
            ROUND(tci.total_failures::numeric / NULLIF(tci.total_runs, 0), 3) AS fail_rate
        FROM test_case_identities tci
        WHERE tci.project_id = :project_id
          AND tci.total_runs >= :min_runs
          AND tci.total_runs >= 3
          AND (tci.total_failures::numeric / NULLIF(tci.total_runs, 0)) >= 0.2
          AND (tci.total_failures::numeric / NULLIF(tci.total_runs, 0)) <= 0.8
          {search_clause}
        ORDER BY (tci.total_failures::numeric / NULLIF(tci.total_runs, 0)) DESC NULLS LAST
        LIMIT 100
    """

    try:
        rows = db.execute(text(sql), params).fetchall()
    except Exception:
        db.rollback()
        rows = []

    out = []
    for r in rows:
        m = dict(r._mapping)
        fr = m.get("fail_rate")
        if fr is not None:
            m["fail_rate"] = float(fr)
        fs = m.get("flakiness_score")
        if fs is not None:
            m["flakiness_score"] = float(fs)
        out.append(m)
    return out


@router.get("/flaky/{identity_id}/history")
def flaky_test_run_history(
    identity_id: uuid.UUID,
    project_id: uuid.UUID,
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Recent outcomes for one test identity across completed runs (newest first).
    Used for PASS/FAIL timeline on the Flaky Tests page.
    """
    require_project_role(db, current_user, project_id, "viewer")

    sql = """
        SELECT tr.id AS run_id, tr.created_at AS run_created_at, tc.status, tc.duration_sec
        FROM test_cases tc
        INNER JOIN test_runs tr ON tc.run_id = tr.id
        INNER JOIN test_case_identities tci ON tc.test_case_identity_id = tci.id
        WHERE tci.id = :identity_id
          AND tci.project_id = :project_id
          AND tr.status = 'done'
          AND tr.deleted_at IS NULL
        ORDER BY tr.created_at DESC
        LIMIT :limit
    """

    try:
        rows = db.execute(
            text(sql),
            {"identity_id": identity_id, "project_id": project_id, "limit": limit},
        ).fetchall()
    except Exception:
        db.rollback()
        rows = []

    out = []
    for r in rows:
        m = dict(r._mapping)
        ds = m.get("duration_sec")
        if ds is not None:
            m["duration_sec"] = float(ds)
        st = m.get("status")
        if isinstance(st, str):
            norm = st.strip().upper().replace(" ", "_")
            m["status"] = norm if norm else "FAIL"
        out.append(m)
    return out
