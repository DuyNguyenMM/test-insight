import asyncio
import json
import shutil
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

import aiofiles
import redis.asyncio as aioredis
from celery.result import AsyncResult
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import and_, func
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.core.deps import get_current_user
from app.core.project_access import require_project_role
from app.database import get_db
from app.models.failure_group import FailureGroup
from app.models.run_failure_stat import RunFailureStat
from app.models.test_run import TestRun
from app.models.user import User
from app.models.test_case import TestCase
from app.models.test_suite import TestSuite
from app.schemas.common import PaginatedResponse
from app.schemas.test_run import (
    CancelRunResponse,
    CompareCategoryLiteral,
    CompareCoverageLiteral,
    CompareSuiteDiffFilterLiteral,
    RunCompareCaseRow,
    RunCompareOut,
    RunCompareRunRef,
    RunCompareSuiteCasesOut,
    RunCompareSuitesOut,
    RunCompareSuiteSummary,
    RunCompareSummary,
    RunFailureGroupOut,
    RunPatchBody,
    RunStatusOut,
    PaginatedTestCaseGroups,
    RunTestCaseGroupItem,
    RunTestCaseOccurrenceOut,
    RunUploaderOut,
    TestRunDetail,
    TestRunListItem,
    UploadRunResponse,
)
from app.services.run_compare import (
    build_compare_payload,
    build_suite_detail_rows,
    build_suite_summaries,
    filter_compare_rows_for_coverage,
    load_cases_by_identity,
)
from app.tasks.ingest import finalize_cancelled_run, ingest_run, request_run_ingest_cancel
from app.celery_app import celery_app

_CHUNK_SIZE = 8 * 1024 * 1024  # 8 MB per chunk


def _safe_upload_basename(filename: str | None, default: str) -> str:
    """Prevent path traversal; only keep the last path segment."""
    if not filename:
        return default
    name = Path(filename).name
    if not name or name in (".", "..") or ".." in name:
        return default
    return name


def _api_case_status(raw: str | None) -> str:
    """Normalize stored status for API (legacy rows may use 'NOT RUN')."""
    s = (raw or "").strip().upper().replace(" ", "_")
    return s if s else "FAIL"


router = APIRouter()


def _uploader_out(run: TestRun) -> RunUploaderOut | None:
    if run.uploaded_by is None:
        return None
    u = run.uploaded_by_user
    if u is None:
        return RunUploaderOut(id=run.uploaded_by, display_name=None, email=None, username=None)
    return RunUploaderOut(
        id=u.id,
        display_name=u.display_name,
        email=u.email,
        username=u.username,
    )


def _run_compare_ref(run: TestRun) -> RunCompareRunRef:
    return RunCompareRunRef(
        id=run.id,
        name=run.name,
        created_at=run.created_at,
        failed=run.failed,
        uploader=_uploader_out(run),
    )


def _enrich_run_source_upload(run: TestRun, detail: TestRunDetail) -> TestRunDetail:
    """How the report was ingested (multipart file vs API) plus optional file stats."""
    meta = run.metadata_ or {}
    upload_meta = meta.get("upload") if isinstance(meta.get("upload"), dict) else {}
    method = upload_meta.get("method")
    if method == "api":
        src_method = "api"
    elif method == "multipart" or run.file_path:
        src_method = "file"
    else:
        src_method = "api"

    orig_name = upload_meta.get("original_filename")
    if not orig_name and run.file_path:
        orig_name = Path(run.file_path).name

    return detail.model_copy(
        update={
            "source_upload_method": src_method,
            "source_original_filename": orig_name,
            "source_file_size_bytes": run.file_size_bytes,
            "source_file_checksum": run.file_checksum,
        }
    )


def _get_run_or_404(db: Session, run_id: uuid.UUID, *, include_deleted: bool = False) -> TestRun:
    q = (
        db.query(TestRun)
        .options(joinedload(TestRun.uploaded_by_user))
        .filter(TestRun.id == run_id)
    )
    if not include_deleted:
        q = q.filter(TestRun.deleted_at.is_(None))
    run = q.first()
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    return run


def _build_test_run_detail(db: Session, run: TestRun) -> TestRunDetail:
    """Build `TestRunDetail` for a loaded `TestRun` (suites + uploader relationships resolved)."""
    run_id = run.id
    top_groups = (
        db.query(FailureGroup, RunFailureStat.count)
        .join(RunFailureStat, RunFailureStat.failure_group_id == FailureGroup.id)
        .filter(RunFailureStat.run_id == run_id)
        .order_by(RunFailureStat.count.desc())
        .limit(5)
        .all()
    )

    result = TestRunDetail.model_validate(run)
    result = result.model_copy(update={"uploader": _uploader_out(run)})
    result = _enrich_run_source_upload(run, result)
    result.top_failure_groups = [
        {
            "id": g.id,
            "sample_message": g.sample_message,
            "classification": g.classification,
            "priority": g.priority,
            "count": c,
        }
        for g, c in top_groups
    ]
    return result


@router.post("/upload", response_model=UploadRunResponse, status_code=202)
async def upload_run(
    project_id: uuid.UUID = Form(...),
    report_format: Literal["robot", "allure"] = Form(...),
    files: list[UploadFile] = File(...),
    name: str | None = Form(None),
    branch: str | None = Form(None),
    environment: str | None = Form(None),
    triggered_by: str | None = Form(None),
    ci_run_id: str | None = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "editor")

    if not files:
        raise HTTPException(status_code=400, detail="At least one file is required.")

    max_bytes = settings.max_upload_size_mb * 1024 * 1024

    run_id = uuid.uuid4()
    run_dir = settings.upload_dir / str(run_id)
    run_dir.mkdir(parents=True, exist_ok=True)

    total_bytes = 0
    file_path: Path
    upload_original_label: str
    upload_file_count: int

    try:
        if report_format == "robot":
            if len(files) != 1:
                raise HTTPException(
                    status_code=400,
                    detail="Robot Framework upload requires exactly one .xml file.",
                )
            file = files[0]
            filename = file.filename or ""
            if not filename.lower().endswith(".xml"):
                raise HTTPException(
                    status_code=400,
                    detail="Robot Framework upload must be a single output.xml (.xml) file.",
                )
            if file.size is not None and file.size > max_bytes:
                raise HTTPException(
                    status_code=413,
                    detail=f"File exceeds {settings.max_upload_size_mb} MB limit.",
                )
            file_path = run_dir / "output.xml"
            upload_file_count = 1
            upload_original_label = filename or "output.xml"
            async with aiofiles.open(file_path, "wb") as out:
                while chunk := await file.read(_CHUNK_SIZE):
                    total_bytes += len(chunk)
                    if total_bytes > max_bytes:
                        raise HTTPException(
                            status_code=413,
                            detail=f"File exceeds {settings.max_upload_size_mb} MB limit.",
                        )
                    await out.write(chunk)
        else:
            # Allure: many *-result.json files → directory consumed by AllureParser
            allure_dir = run_dir / "allure"
            allure_dir.mkdir(parents=True, exist_ok=True)
            original_names: list[str] = []
            used_names: set[str] = set()

            for uf in files:
                fn = uf.filename or ""
                if not fn.lower().endswith(".json"):
                    raise HTTPException(
                        status_code=400,
                        detail="Allure upload accepts only .json files (e.g. *-result.json from allure-results/).",
                    )
                base = _safe_upload_basename(fn, "result.json")
                if not base.lower().endswith(".json"):
                    base = f"{base}.json"
                dest_name = base
                stem = Path(base).stem
                suffix = Path(base).suffix or ".json"
                i = 1
                while dest_name in used_names:
                    dest_name = f"{stem}_{i}{suffix}"
                    i += 1
                used_names.add(dest_name)
                original_names.append(fn or dest_name)
                dest_path = allure_dir / dest_name
                async with aiofiles.open(dest_path, "wb") as out:
                    while chunk := await uf.read(_CHUNK_SIZE):
                        total_bytes += len(chunk)
                        if total_bytes > max_bytes:
                            raise HTTPException(
                                status_code=413,
                                detail=f"Total upload exceeds {settings.max_upload_size_mb} MB limit.",
                            )
                        await out.write(chunk)

            result_jsons = sorted(allure_dir.glob("**/*-result.json"))
            if not result_jsons:
                raise HTTPException(
                    status_code=400,
                    detail="No Allure *-result.json files found. Upload JSON files from your allure-results folder "
                    "(names ending with -result.json).",
                )

            file_path = allure_dir
            upload_file_count = len(files)
            if len(original_names) <= 3:
                upload_original_label = ", ".join(original_names)
            else:
                upload_original_label = (
                    ", ".join(original_names[:3]) + f" (+{len(original_names) - 3} more)"
                )

    except HTTPException:
        shutil.rmtree(run_dir, ignore_errors=True)
        raise

    run = TestRun(
        id=run_id,
        project_id=project_id,
        uploaded_by=current_user.id,
        name=name or f"Run {run_id.hex[:8]}",
        branch=branch,
        environment=environment,
        triggered_by=triggered_by,
        ci_run_id=ci_run_id,
        status="pending",
        report_format=report_format,
        metadata_={
            "upload": {
                "method": "multipart",
                "report_format": report_format,
                "original_filename": upload_original_label,
                "file_count": upload_file_count,
            }
        },
        file_path=str(file_path),
        file_size_bytes=total_bytes,
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    task = ingest_run.delay(str(run_id))

    meta = dict(run.metadata_ or {})
    meta["ingest_task_id"] = task.id
    run.metadata_ = meta
    db.add(run)
    db.commit()

    return UploadRunResponse(
        run_id=run_id,
        job_id=task.id,
        status="pending",
        message="File received. Processing started.",
    )


@router.post("/{run_id}/cancel", response_model=CancelRunResponse)
def cancel_run_processing(
    run_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = _get_run_or_404(db, run_id)
    require_project_role(db, current_user, run.project_id, "editor")
    if run.status not in ("pending", "processing"):
        raise HTTPException(
            status_code=400,
            detail="Run is not queued or processing.",
        )

    # Persist cancel intent in Postgres so the worker sees it even if Redis URLs differ
    # between API and Celery (or Redis is temporarily unavailable).
    meta = dict(run.metadata_ or {})
    meta["ingest_cancel_requested"] = True
    run.metadata_ = meta
    db.add(run)
    db.commit()
    db.refresh(run)

    request_run_ingest_cancel(str(run_id))

    meta = run.metadata_ or {}
    tid = meta.get("ingest_task_id")
    if tid:
        AsyncResult(tid, app=celery_app).revoke(terminate=False)

    db.refresh(run)
    if run.status == "pending":
        finalize_cancelled_run(str(run_id))

    return CancelRunResponse(run_id=run_id)


@router.get("", response_model=PaginatedResponse[TestRunListItem])
def list_runs(
    project_id: uuid.UUID,
    page: int = 1,
    limit: int = 20,
    environment: str | None = None,
    branch: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    require_project_role(db, current_user, project_id, "viewer")

    environment = environment.strip() if isinstance(environment, str) else environment
    branch = branch.strip() if isinstance(branch, str) else branch
    if environment == "":
        environment = None
    if branch == "":
        branch = None

    q = db.query(TestRun).filter(
        TestRun.project_id == project_id,
        TestRun.deleted_at.is_(None),
    )
    if environment:
        q = q.filter(TestRun.environment == environment)
    if branch:
        q = q.filter(TestRun.branch == branch)

    total = q.count()
    runs = (
        q.order_by(TestRun.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .options(joinedload(TestRun.uploaded_by_user))
        .all()
    )
    items = [
        TestRunListItem.model_validate(r).model_copy(update={"uploader": _uploader_out(r)})
        for r in runs
    ]
    return PaginatedResponse(items=items, total=total, page=page, limit=limit)


@router.get("/{run_id}/sse")
async def run_status_sse(
    run_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Server-Sent Events endpoint for live run status.
    Sends the current state immediately, then streams Redis pub/sub events
    until the run reaches a terminal state (done / failed / cancelled).
    The browser should use fetch() + ReadableStream (not EventSource) so
    the Authorization header can be forwarded.
    """
    run = _get_run_or_404(db, run_id)
    require_project_role(db, current_user, run.project_id, "viewer")

    _TERMINAL = {"done", "failed", "cancelled"}
    initial = RunStatusOut(
        run_id=run.id,
        status=run.status,
        progress_pct=run.progress_pct,
        message=run.error_detail,
        phase=None,
        processing_started_at=run.processing_started_at,
        completed_at=run.completed_at,
        tests_processed=None,
        tests_total=None,
        total=run.total,
        passed=run.passed,
        failed=run.failed,
        skipped=run.skipped,
    )
    initial_json = initial.model_dump_json()
    already_done = initial.status in _TERMINAL
    channel = f"run:{run_id}:status"
    redis_url = settings.redis_url

    async def generate():
        # Always send current state first — client never misses an event
        yield f"data: {initial_json}\n\n"

        if already_done:
            return

        r = aioredis.from_url(redis_url, decode_responses=True)
        pubsub = r.pubsub()
        try:
            await pubsub.subscribe(channel)
            async for message in pubsub.listen():
                if message["type"] != "message":
                    continue
                yield f"data: {message['data']}\n\n"
                try:
                    if json.loads(message["data"]).get("status") in _TERMINAL:
                        break
                except (json.JSONDecodeError, AttributeError):
                    pass
        except (asyncio.CancelledError, GeneratorExit):
            pass  # client disconnected — clean up below
        finally:
            await pubsub.close()
            await r.aclose()

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",  # prevents nginx from buffering the stream
        },
    )


@router.get("/{run_id}/status", response_model=RunStatusOut)
def run_status(
    run_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = _get_run_or_404(db, run_id)
    require_project_role(db, current_user, run.project_id, "viewer")

    return RunStatusOut(
        run_id=run.id,
        status=run.status,
        progress_pct=run.progress_pct,
        message=run.error_detail,
        phase=None,
        processing_started_at=run.processing_started_at,
        completed_at=run.completed_at,
        tests_processed=None,
        tests_total=None,
        total=run.total,
        passed=run.passed,
        failed=run.failed,
        skipped=run.skipped,
    )


@router.get("/{run_id}", response_model=TestRunDetail)
def get_run(
    run_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = (
        db.query(TestRun)
        .options(joinedload(TestRun.suites), joinedload(TestRun.uploaded_by_user))
        .filter(TestRun.id == run_id, TestRun.deleted_at.is_(None))
        .first()
    )
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")

    require_project_role(db, current_user, run.project_id, "viewer")
    return _build_test_run_detail(db, run)


@router.patch("/{run_id}", response_model=TestRunDetail)
def patch_run(
    run_id: uuid.UUID,
    body: RunPatchBody,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = _get_run_or_404(db, run_id)
    require_project_role(db, current_user, run.project_id, "editor")
    run.name = body.name
    db.commit()

    run_full = (
        db.query(TestRun)
        .options(joinedload(TestRun.suites), joinedload(TestRun.uploaded_by_user))
        .filter(TestRun.id == run_id, TestRun.deleted_at.is_(None))
        .first()
    )
    if not run_full:
        raise HTTPException(status_code=404, detail="Run not found")
    return _build_test_run_detail(db, run_full)


@router.get("/{run_id}/failure-groups", response_model=list[RunFailureGroupOut])
def list_run_failure_groups(
    run_id: uuid.UUID,
    suite: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = _get_run_or_404(db, run_id)
    require_project_role(db, current_user, run.project_id, "viewer")

    if suite:
        try:
            counts_by_group: dict[uuid.UUID, int] = dict(
                db.query(TestCase.failure_group_id, func.count(TestCase.id))
                .join(TestSuite, TestSuite.id == TestCase.suite_id)
                .filter(
                    TestCase.run_id == run_id,
                    TestCase.status == "FAIL",
                    TestSuite.name == suite,
                    TestCase.failure_group_id.isnot(None),
                )
                .group_by(TestCase.failure_group_id)
                .all()
            )
        except Exception:
            db.rollback()
            counts_by_group = {}

        if not counts_by_group:
            return []

        stats = (
            db.query(FailureGroup, RunFailureStat.count, RunFailureStat.is_new)
            .join(RunFailureStat, RunFailureStat.failure_group_id == FailureGroup.id)
            .filter(RunFailureStat.run_id == run_id, FailureGroup.id.in_(counts_by_group.keys()))
            .all()
        )
        stats.sort(key=lambda row: counts_by_group.get(row[0].id, 0), reverse=True)

        return [
            RunFailureGroupOut(
                id=group.id,
                sample_message=group.sample_message,
                classification=group.classification,
                priority=group.priority,
                count=counts_by_group[group.id],
                is_new=is_new,
                affected_suites=[suite],
            )
            for group, _stat_count, is_new in stats
        ]

    stats = (
        db.query(FailureGroup, RunFailureStat.count, RunFailureStat.is_new)
        .join(RunFailureStat, RunFailureStat.failure_group_id == FailureGroup.id)
        .filter(RunFailureStat.run_id == run_id)
        .order_by(RunFailureStat.count.desc())
        .all()
    )

    results = []
    for group, count, is_new in stats:
        try:
            suite_names = [
                row[0]
                for row in db.query(TestSuite.name)
                .join(TestCase, TestCase.suite_id == TestSuite.id)
                .filter(TestCase.run_id == run_id, TestCase.failure_group_id == group.id)
                .distinct()
                .all()
            ]
        except Exception:
            db.rollback()
            suite_names = []
        results.append(
            RunFailureGroupOut(
                id=group.id,
                sample_message=group.sample_message,
                classification=group.classification,
                priority=group.priority,
                count=count,
                is_new=is_new,
                affected_suites=suite_names,
            )
        )
    return results


def _run_case_list_filters(
    run_id: uuid.UUID,
    suite: str | None,
    status: str | None,
    search: str | None,
):
    parts = [TestCase.run_id == run_id]
    if suite:
        parts.append(TestSuite.name == suite)
    if status:
        parts.append(TestCase.status == status.strip().upper())
    if search and search.strip():
        parts.append(TestCase.name.ilike(f"%{search.strip()}%"))
    return and_(*parts)


@router.get("/{run_id}/cases", response_model=PaginatedTestCaseGroups)
def list_run_test_cases(
    run_id: uuid.UUID,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    suite: str | None = None,
    status: str | None = Query(None, description="Exact status: PASS, FAIL, SKIP, NOT_RUN"),
    search: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Paginated list of test case *groups* for a run (one row per logical test identity).
    Retries / duplicate XML rows for the same identity appear as multiple `outcomes`.
    """
    run = _get_run_or_404(db, run_id)
    require_project_role(db, current_user, run.project_id, "viewer")

    filt = _run_case_list_filters(run_id, suite, status, search)

    q_rows = (
        db.query(TestCase, TestSuite)
        .join(TestSuite, TestSuite.id == TestCase.suite_id)
        .filter(filt)
    )
    total_outcomes = q_rows.count()

    n_groups = (
        db.query(func.count(func.distinct(TestCase.test_case_identity_id)))
        .select_from(TestCase)
        .join(TestSuite, TestSuite.id == TestCase.suite_id)
        .filter(filt)
        .scalar()
    ) or 0

    grp_subq = (
        db.query(
            TestCase.test_case_identity_id.label("iid"),
            func.min(TestSuite.full_path).label("fp"),
            func.min(TestCase.name).label("tn"),
        )
        .select_from(TestCase)
        .join(TestSuite, TestSuite.id == TestCase.suite_id)
        .filter(filt)
        .group_by(TestCase.test_case_identity_id)
        .subquery()
    )

    page_id_rows = (
        db.query(grp_subq.c.iid)
        .order_by(grp_subq.c.fp, grp_subq.c.tn)
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    page_ids = [r[0] for r in page_id_rows]

    if not page_ids:
        return PaginatedTestCaseGroups(
            items=[],
            total=n_groups,
            total_outcomes=total_outcomes,
            page=page,
            limit=limit,
        )

    raw = (
        db.query(TestCase, TestSuite)
        .join(TestSuite, TestSuite.id == TestCase.suite_id)
        .filter(TestCase.run_id == run_id, TestCase.test_case_identity_id.in_(page_ids))
        .order_by(TestSuite.full_path.asc(), TestCase.name.asc(), TestCase.occurrence_index.asc())
        .all()
    )
    by_id: dict[uuid.UUID, list[tuple[TestCase, TestSuite]]] = defaultdict(list)
    for tc, s in raw:
        by_id[tc.test_case_identity_id].append((tc, s))

    items: list[RunTestCaseGroupItem] = []
    for iid in page_ids:
        rows = by_id.get(iid)
        if not rows:
            continue
        outcomes = [
            RunTestCaseOccurrenceOut(
                id=tc.id,
                name=tc.name,
                status=_api_case_status(tc.status),
                duration_sec=tc.duration_sec,
                suite_name=s.name,
                suite_full_path=s.full_path,
                message=tc.error_message,
                occurrence_index=tc.occurrence_index,
                occurrence_kind=tc.occurrence_kind,
            )
            for tc, s in rows
        ]
        tc0, s0 = rows[0]
        items.append(
            RunTestCaseGroupItem(
                test_case_identity_id=iid,
                suite_name=s0.name,
                suite_full_path=s0.full_path,
                name=tc0.name,
                outcomes=outcomes,
            )
        )

    return PaginatedTestCaseGroups(
        items=items,
        total=n_groups,
        total_outcomes=total_outcomes,
        page=page,
        limit=limit,
    )


def _compare_pair_maps_or_403(
    db: Session,
    current_user: User,
    baseline_run_id: uuid.UUID,
    target_run_id: uuid.UUID,
):
    if target_run_id == baseline_run_id:
        raise HTTPException(
            status_code=400,
            detail="target_run_id must be different from this run (baseline).",
        )
    baseline_run = _get_run_or_404(db, baseline_run_id)
    target_run = _get_run_or_404(db, target_run_id)
    if baseline_run.project_id != target_run.project_id:
        raise HTTPException(
            status_code=400,
            detail="Both runs must belong to the same project.",
        )
    require_project_role(db, current_user, baseline_run.project_id, "viewer")
    baseline_map = load_cases_by_identity(db, baseline_run_id)
    target_map = load_cases_by_identity(db, target_run_id)
    raw = build_compare_payload(baseline_map, target_map)
    return baseline_run, target_run, baseline_map, target_map, raw


@router.get("/{run_id}/compare", response_model=RunCompareOut)
def compare_baseline_to_target(
    run_id: uuid.UUID,
    target_run_id: uuid.UUID = Query(
        ...,
        description="The other completed run to compare against this run (this run is the baseline).",
    ),
    category: CompareCategoryLiteral = Query(
        "still_failing",
        description="Diff bucket to list (paginated).",
    ),
    coverage: CompareCoverageLiteral = Query(
        "all",
        description="Optional slice within the category (overlap / new-failure breakdown).",
    ),
    page: int = Query(1, ge=1, description="Page number (1-based)."),
    limit: int = Query(50, ge=1, le=200, description="Rows per page for the selected category."),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    `run_id` is always the baseline (the run being viewed). Compare it to `target_run_id`.
    Summary counts cover all categories; `items` is one page for `category` (after `coverage`).
    """
    baseline_run, target_run, baseline_map, target_map, raw = _compare_pair_maps_or_403(
        db, current_user, run_id, target_run_id
    )
    rows_full = raw[category]
    rows_filtered = filter_compare_rows_for_coverage(rows_full, category, coverage)
    items_total = len(rows_filtered)
    start = (page - 1) * limit
    page_rows = rows_filtered[start : start + limit]

    return RunCompareOut(
        baseline_run=_run_compare_ref(baseline_run),
        current_run=_run_compare_ref(target_run),
        summary=RunCompareSummary(**raw["summary"]),
        category=category,
        page=page,
        limit=limit,
        items=[RunCompareCaseRow(**r) for r in page_rows],
        items_total=items_total,
    )


@router.get("/{run_id}/compare/suites", response_model=RunCompareSuitesOut)
def compare_run_suites(
    run_id: uuid.UUID,
    target_run_id: uuid.UUID = Query(
        ...,
        description="The other completed run to compare against this run (this run is the baseline).",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Suite-level breakdown with pass/fail/skip per side and diff counts for drill-down."""
    baseline_run, target_run, baseline_map, target_map, raw = _compare_pair_maps_or_403(
        db, current_user, run_id, target_run_id
    )
    suite_rows = build_suite_summaries(baseline_map, target_map, raw)
    return RunCompareSuitesOut(
        baseline_run=_run_compare_ref(baseline_run),
        current_run=_run_compare_ref(target_run),
        summary=RunCompareSummary(**raw["summary"]),
        suites=[
            RunCompareSuiteSummary(
                suite_full_path=s["suite_full_path"],
                baseline=s["baseline"],
                target=s["target"],
                baseline_only=s["baseline_only"],
                target_only=s["target_only"],
                new_failed=s["new_failed"],
                fixed=s["fixed"],
                still_failing=s["still_failing"],
                missing_in_target=s["missing_in_target"],
            )
            for s in suite_rows
        ],
    )


@router.get("/{run_id}/compare/suite-cases", response_model=RunCompareSuiteCasesOut)
def compare_run_suite_cases(
    run_id: uuid.UUID,
    target_run_id: uuid.UUID = Query(
        ...,
        description="The other completed run to compare against this run (this run is the baseline).",
    ),
    suite_full_path: str = Query(
        ...,
        description="Exact suite full_path (URL-encoded, same as stored on identities).",
        min_length=1,
    ),
    diff_filter: CompareSuiteDiffFilterLiteral = Query(
        "all",
        description="Subset of cases to list for this suite.",
    ),
    page: int = Query(1, ge=1, description="Page number (1-based)."),
    limit: int = Query(50, ge=1, le=200, description="Rows per page."),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Paginated case-level rows for one suite (after choosing a diff filter)."""
    _baseline_run, _target_run, baseline_map, target_map, raw = _compare_pair_maps_or_403(
        db, current_user, run_id, target_run_id
    )
    detail_rows = build_suite_detail_rows(baseline_map, target_map, raw, suite_full_path, diff_filter)
    items_total = len(detail_rows)
    start = (page - 1) * limit
    page_rows = detail_rows[start : start + limit]

    return RunCompareSuiteCasesOut(
        suite_full_path=suite_full_path,
        diff_filter=diff_filter,
        page=page,
        limit=limit,
        items=[RunCompareCaseRow(**r) for r in page_rows],
        items_total=items_total,
    )


@router.delete("/{run_id}", status_code=204)
def delete_run(
    run_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = _get_run_or_404(db, run_id, include_deleted=True)
    require_project_role(db, current_user, run.project_id, "editor")
    if run.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Run not found")
    run.deleted_at = datetime.now(timezone.utc)
    db.commit()
