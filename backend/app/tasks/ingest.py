from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime, timezone
from pathlib import Path
from time import perf_counter

import redis as _redis
from psycopg2.extras import execute_values
from sqlalchemy import func, insert, text

from app.celery_app import celery_app
from app.config import settings
from app.database import SessionLocal
from app.models.failure_group import FailureGroup
from app.models.run_failure_stat import RunFailureStat
from app.models.test_case import TestCase
from app.models.test_case_identity import TestCaseIdentity
from app.models.test_run import TestRun
from app.models.test_suite import TestSuite
from app.services.ai_analysis import analyze_failure_group, get_embedding
from app.services.fingerprint import compute_fingerprint, compute_identity_hash
from app.services.test_occurrence import classify_followup_occurrence
from app.services.parsers.base import BaseParser, ParseError, ParsedCase
from app.services.project_data import delete_run_upload_dir

logger = logging.getLogger(__name__)


class IngestCancelled(Exception):
    """User requested cancel — roll back the worker's open transaction and finalize the run row."""


_INGEST_CANCEL_TTL_SEC = 86_400
_CANCEL_CHECK_EVERY_N_CASES = 500


def _ingest_cancel_key(run_id: str) -> str:
    return f"run:{run_id}:ingest_cancel"


def request_run_ingest_cancel(run_id: str) -> None:
    """Set Redis flag so the ingest worker exits cooperatively and rolls back."""
    try:
        _redis_publish().set(_ingest_cancel_key(run_id), "1", ex=_INGEST_CANCEL_TTL_SEC)
    except Exception:
        logger.warning("Could not set ingest cancel flag for run %s", run_id)


def _clear_ingest_cancel_flag(run_id: str) -> None:
    try:
        _redis_publish().delete(_ingest_cancel_key(run_id))
    except Exception:
        pass


def _clear_ingest_cancel_metadata(run_id: str) -> None:
    """Remove DB-backed cancel intent (see routers cancel endpoint)."""
    rid = uuid.UUID(run_id)
    db = SessionLocal()
    try:
        run = db.query(TestRun).filter(TestRun.id == rid).first()
        if not run:
            return
        meta = dict(run.metadata_ or {})
        if "ingest_cancel_requested" not in meta:
            return
        meta.pop("ingest_cancel_requested", None)
        run.metadata_ = meta
        db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()


def _clear_all_cancel_signals(run_id: str) -> None:
    _clear_ingest_cancel_flag(run_id)
    _clear_ingest_cancel_metadata(run_id)


def _ingest_cancel_requested(run_id: str) -> bool:
    try:
        if bool(_redis_publish().get(_ingest_cancel_key(run_id))):
            return True
    except Exception:
        logger.warning("Redis ingest cancel check failed for run %s", run_id)

    rid = uuid.UUID(run_id)
    db = SessionLocal()
    try:
        row = db.query(TestRun.metadata_).filter(TestRun.id == rid).first()
        meta = row[0] if row else None
        return isinstance(meta, dict) and bool(meta.get("ingest_cancel_requested"))
    except Exception:
        logger.warning("DB ingest cancel check failed for run %s", run_id)
        return False
    finally:
        db.close()


def _ingest_check_cancel(run_id: str) -> None:
    if _ingest_cancel_requested(run_id):
        raise IngestCancelled()


def finalize_cancelled_run(run_id: str) -> None:
    """
    Mark run cancelled (if still in progress), publish SSE, remove upload artifacts.
    Safe to call from API (pending runs) or worker after rollback; idempotent.
    """
    rid = uuid.UUID(run_id)
    db = SessionLocal()
    try:
        run = db.query(TestRun).filter(TestRun.id == rid).first()
        if not run:
            _clear_all_cancel_signals(run_id)
            return
        if run.status in ("done", "failed", "cancelled"):
            _clear_all_cancel_signals(run_id)
            return

        fp = run.file_path
        now = datetime.now(timezone.utc)
        run.status = "cancelled"
        run.progress_pct = 0
        run.error_detail = None
        run.completed_at = now
        db.commit()
        db.refresh(run)

        delete_run_upload_dir(fp)

        _publish_run_status(
            run.id,
            "cancelled",
            0,
            None,
            phase="Cancelled by user",
            processing_started_at=_iso(run.processing_started_at),
            completed_at=_iso(run.completed_at),
            total=run.total,
            passed=run.passed,
            failed=run.failed,
            skipped=run.skipped,
        )
        _clear_all_cancel_signals(run_id)
    except Exception as e:
        logger.warning("finalize_cancelled_run failed for %s: %s", run_id, e)
        db.rollback()
    finally:
        db.close()


def _safe_int(value: int | None, default: int = 0) -> int:
    """ORM rows sometimes expose NULL counters as None before refresh — avoid None += n crashes."""
    return default if value is None else value


# Reuse Redis connections across status publishes (avoid TCP handshake per progress tick)
_redis_pool: _redis.ConnectionPool | None = None

# Throttle high-frequency Redis progress during large case inserts
_last_live_publish_mono: dict[str, float] = {}
_last_db_progress_sync: dict[str, tuple[float, int]] = {}


def _redis_publish() -> _redis.Redis:
    global _redis_pool
    if _redis_pool is None:
        _redis_pool = _redis.ConnectionPool.from_url(
            settings.redis_url, max_connections=20, socket_connect_timeout=2
        )
    return _redis.Redis(connection_pool=_redis_pool)


_IN_CLAUSE_BATCH = 1000
# Bulk INSERT size for test_cases (ORM row-by-row replaced with multi-row INSERT)
_CASE_INSERT_CHUNK = 8000
# Rows per UPDATE … FROM (VALUES …) batch when refreshing test_case_identities
_IDENTITY_PATCH_PAGE = 1500


class _IdentityRollup:
    """Mutable snapshot for cumulative identity counters — avoids ORM UPDATE per row."""

    __slots__ = (
        "id",
        "total_runs",
        "total_failures",
        "total_passes",
        "total_skips",
        "last_status",
        "last_run_id",
        "last_failure_group_id",
        "last_seen_at",
        "flakiness_score",
    )

    def __init__(self, identity: TestCaseIdentity):
        self.id = identity.id
        # DB / freshly flushed rows may still expose NULL counters as None — coalesce before +=.
        self.total_runs = _safe_int(identity.total_runs)
        self.total_failures = _safe_int(identity.total_failures)
        self.total_passes = _safe_int(identity.total_passes)
        self.total_skips = _safe_int(identity.total_skips)
        self.last_status = identity.last_status
        self.last_run_id = identity.last_run_id
        self.last_failure_group_id = identity.last_failure_group_id
        # ORM can leave NULL timestamps as None until refresh — bulk UPDATE needs a real datetime.
        self.last_seen_at = identity.last_seen_at or datetime.now(timezone.utc)
        self.flakiness_score = identity.flakiness_score


def _bulk_patch_test_case_identities(db, rollups: dict[str, _IdentityRollup]) -> None:
    """Single batched UPDATE per page via psycopg2 execute_values (same tx as session)."""
    if not rollups:
        return
    tuples = [
        (
            r.id,
            r.total_runs,
            r.total_failures,
            r.total_passes,
            r.total_skips,
            r.last_status,
            r.last_run_id,
            r.last_failure_group_id,
            r.last_seen_at,
            r.flakiness_score,
        )
        for r in rollups.values()
    ]
    sa_conn = db.connection()
    py_conn = sa_conn.connection.dbapi_connection
    cur = py_conn.cursor()
    sql = """UPDATE test_case_identities AS t SET
      total_runs = v.tr::integer,
      total_failures = v.tf::integer,
      total_passes = v.tp::integer,
      total_skips = v.ts::integer,
      last_status = v.lst,
      last_run_id = v.lrid,
      last_failure_group_id = v.lfg,
      last_seen_at = v.lsa,
      flakiness_score = v.fs
    FROM (VALUES %s) AS v(id, tr, tf, tp, ts, lst, lrid, lfg, lsa, fs)
    WHERE t.id = v.id::uuid"""
    template = (
        "(%s::uuid, %s::integer, %s::integer, %s::integer, %s::integer, "
        "%s::text, %s::uuid, %s::uuid, %s::timestamptz, %s::double precision)"
    )
    try:
        execute_values(cur, sql, tuples, template=template, page_size=_IDENTITY_PATCH_PAGE)
    finally:
        cur.close()


def _canonical_case_status(status: str) -> str:
    """Normalize parser output to PASS | FAIL | SKIP | NOT_RUN (DB / API contract)."""
    s = (status or "").strip().upper().replace(" ", "_")
    if s in ("PASS", "PASSED"):
        return "PASS"
    if s in ("FAIL", "FAILED"):
        return "FAIL"
    if s in ("SKIP", "SKIPPED"):
        return "SKIP"
    if s in ("NOT_RUN", "NOTRUN"):
        return "NOT_RUN"
    if s == "NOT_SET":
        return "NOT_RUN"
    return (s or "FAIL")[:20]


def _failure_signature_source(case: ParsedCase) -> str:
    """
    Stable text for fingerprinting failures when error_message is empty (common for Allure).
    Prefer message, then stack trace, then a placeholder so grouping still works.
    """
    msg = (case.error_message or "").strip()
    if msg:
        return msg
    stack = (case.stack_trace or "").strip()
    if stack:
        return stack[:8000]
    return "[failure without message or stack trace]"


def _chunked(items: list[str], size: int):
    for i in range(0, len(items), size):
        yield items[i:i + size]


@celery_app.task(bind=True, max_retries=3, default_retry_delay=10)
def ingest_run(self, run_id: str) -> dict:
    """
    Full ingest pipeline for one uploaded report file.
    Steps:
      1. Load TestRun from DB, set status=processing
      2. Parse the XML/JSON file via the appropriate parser
      3. Persist suites and test cases
      4. Fingerprint failures → upsert FailureGroups
      5. Compute historical context (is_new_failure, same_reason_as_before)
      6. Compute priority scores
      7. Trigger async AI analysis (non-blocking)
      8. Refresh materialized views
      9. Update TestRun status=done
    """
    db = SessionLocal()
    try:
        run = db.query(TestRun).filter(TestRun.id == uuid.UUID(run_id)).first()
        if not run:
            logger.error("Run %s not found", run_id)
            return {"error": "run not found"}

        if run.status == "cancelled":
            logger.info("ingest_run skipped; run %s already cancelled", run_id)
            db.close()
            return {"cancelled": True, "run_id": run_id}

        _ingest_check_cancel(run_id)

        proc_started_iso, _ = _set_status(
            run.id, "processing", 5, phase="Reading report file…"
        )
        db.refresh(run)
        if run.status == "cancelled":
            raise IngestCancelled()

        t0 = perf_counter()

        # Step 1: Parse
        try:
            parser = BaseParser.get_parser_for_format(run.report_format)
            _ingest_check_cancel(run_id)
            parsed = parser.parse(Path(run.file_path))
        except ParseError as e:
            _set_status(run.id, "failed", 0, str(e), phase="Report parse failed")
            return {"error": str(e)}

        _ingest_check_cancel(run_id)
        _set_status(run.id, "processing", 18, phase="Parsed — extracting suites and tests…")
        logger.info("ingest_run %s stage=parse took %.2fs", run_id, perf_counter() - t0)

        t1 = perf_counter()
        # Step 2: Persist suites
        suite_map = _persist_suites(db, run, parsed)
        _ingest_check_cancel(run_id)
        _set_status(run.id, "processing", 32, phase=f"Saved {len(suite_map)} suites…")
        logger.info("ingest_run %s stage=suites took %.2fs", run_id, perf_counter() - t1)

        t2 = perf_counter()
        # Step 3: Fingerprint + upsert failure groups
        group_map, sig_to_gid, gid_to_group, fp_by_identity_hash = _upsert_failure_groups(db, run, parsed)
        _ingest_check_cancel(run_id)
        _set_status(run.id, "processing", 48, phase="Grouped failures — preparing rows…")
        logger.info("ingest_run %s stage=groups took %.2fs", run_id, perf_counter() - t2)

        t3 = perf_counter()
        # Step 4: Persist test cases with historical context (live progress over 52–78%)
        _persist_test_cases(db, run, parsed, suite_map, sig_to_gid, fp_by_identity_hash, proc_started_iso)
        _ingest_check_cancel(run_id)
        _set_status(run.id, "processing", 82, phase="Computing failure statistics…")
        logger.info("ingest_run %s stage=cases took %.2fs", run_id, perf_counter() - t3)

        t4 = perf_counter()
        # Step 5: Upsert run_failure_stats
        _upsert_run_stats(db, run, group_map, gid_to_group)
        _ingest_check_cancel(run_id)

        # Step 6: Update run aggregate stats (commit so SSE / list endpoints see totals)
        run.total = parsed.total
        run.passed = parsed.passed
        run.failed = parsed.failed
        run.skipped = parsed.skipped
        run.duration_sec = parsed.duration_sec

        db.commit()
        logger.info("ingest_run %s stage=run-stats+aggregate took %.2fs", run_id, perf_counter() - t4)

        _set_status(run.id, "processing", 94, phase="Finalizing…")

        # Mark run complete BEFORE heavy non-user-facing work so GET /runs/{id}
        # returns "done" immediately. MV refresh can take minutes on large DBs.
        _set_status(run.id, "done", 100, phase="Analysis complete")

        group_ids = list(group_map.keys())
        if settings.ai_analysis_enabled and settings.openai_api_key:
            ai_targets = _group_ids_eligible_for_ai(db, group_ids)
            analyze_new_groups.delay(run_id, ai_targets)
        else:
            logger.info("ingest_run %s AI analysis disabled; using fingerprint grouping only", run_id)

        refresh_materialized_views_task.delay()

        _clear_all_cancel_signals(run_id)

        return {
            "run_id": run_id,
            "status": "done",
            "total": parsed.total,
            "failed": parsed.failed,
            "failure_groups": len(group_map),
        }

    except IngestCancelled:
        logger.info("ingest_run cancelled for run %s", run_id)
        try:
            db.rollback()
        except Exception:
            pass
        db.close()
        finalize_cancelled_run(run_id)
        return {"cancelled": True, "run_id": run_id}
    except Exception as exc:
        logger.exception("Ingest task failed for run %s", run_id)
        try:
            db.rollback()
        except Exception:
            pass
        db.close()
        # Use a completely fresh session for error reporting — the current one
        # is in an undefined state and must not be reused.
        _mark_run_failed(run_id, str(exc))
        raise self.retry(exc=exc)
    else:
        db.close()


def _iso(dt: datetime | None) -> str | None:
    return dt.isoformat() if dt else None


def _mark_run_failed(run_id: str, error_msg: str) -> None:
    """
    Opens a brand-new session to mark a run as failed.
    Called only from the exception path so that a poisoned session
    is never reused for error reporting.
    """
    db = SessionLocal()
    try:
        run = db.query(TestRun).filter(TestRun.id == uuid.UUID(run_id)).first()
        if run:
            now = datetime.now(timezone.utc)
            run.status = "failed"
            run.progress_pct = 0
            run.error_detail = error_msg[:2000]
            run.completed_at = now
            if run.processing_started_at is None:
                run.processing_started_at = now
            db.commit()
            db.refresh(run)
            _publish_run_status(
                run.id,
                "failed",
                0,
                error_msg,
                phase="Analysis failed",
                processing_started_at=_iso(run.processing_started_at),
                completed_at=_iso(run.completed_at),
            )
    except Exception as e:
        logger.error("Could not mark run %s as failed: %s", run_id, e)
        db.rollback()
    finally:
        db.close()


def _set_status(
    run_id: uuid.UUID,
    status: str,
    pct: int,
    error: str | None = None,
    *,
    phase: str | None = None,
) -> tuple[str | None, str | None]:
    """Update run status in a short-lived session, independent from ingest transaction.
    Returns (processing_started_at ISO, completed_at ISO) for passing to throttled progress.
    """
    db = SessionLocal()
    try:
        run = db.query(TestRun).filter(TestRun.id == run_id).first()
        if not run:
            _publish_run_status(
                run_id,
                status,
                pct,
                error,
                phase=phase,
                processing_started_at=None,
                completed_at=None,
                total=None,
                passed=None,
                failed=None,
                skipped=None,
            )
            return None, None

        # Do not clobber terminal state set by another session (e.g. cancel API finalized the run).
        if status == "processing" and run.status not in ("pending", "processing"):
            return _iso(run.processing_started_at), _iso(run.completed_at)

        now = datetime.now(timezone.utc)
        if status == "processing" and run.processing_started_at is None:
            run.processing_started_at = now
        if status in ("done", "failed", "cancelled"):
            run.completed_at = now
        run.status = status
        run.progress_pct = pct
        if error:
            run.error_detail = error[:2000]
        db.commit()
        db.refresh(run)

        ps = _iso(run.processing_started_at)
        ca = _iso(run.completed_at)
        _publish_run_status(
            run_id,
            status,
            pct,
            error,
            phase=phase,
            processing_started_at=ps,
            completed_at=ca,
            total=run.total,
            passed=run.passed,
            failed=run.failed,
            skipped=run.skipped,
        )
        return ps, ca
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def _publish_run_status(
    run_id: uuid.UUID,
    status: str,
    pct: int,
    error: str | None,
    *,
    phase: str | None = None,
    processing_started_at: str | None = None,
    completed_at: str | None = None,
    total: int | None = None,
    passed: int | None = None,
    failed: int | None = None,
    skipped: int | None = None,
    tests_processed: int | None = None,
    tests_total: int | None = None,
):
    """Fire-and-forget Redis publish so SSE clients receive instant updates."""
    try:
        r = _redis_publish()
        payload = json.dumps({
            "run_id": str(run_id),
            "status": status,
            "progress_pct": pct,
            "message": error,
            "phase": phase,
            "processing_started_at": processing_started_at,
            "completed_at": completed_at,
            "total": total,
            "passed": passed,
            "failed": failed,
            "skipped": skipped,
            "tests_processed": tests_processed,
            "tests_total": tests_total,
        })
        r.publish(f"run:{run_id}:status", payload)
    except Exception:
        pass  # pub/sub failure must never break the ingest pipeline


def _publish_case_progress_throttled(
    run_id: uuid.UUID,
    *,
    progress_pct: int,
    phase: str,
    processing_started_at_iso: str | None,
    tests_processed: int,
    tests_total: int,
):
    """Redis-only progress while inserting many test rows (keeps UI responsive)."""
    key = str(run_id)
    now_m = perf_counter()
    last_m = _last_live_publish_mono.get(key, 0.0)
    terminal = tests_processed >= tests_total and tests_total > 0
    if not terminal and (now_m - last_m) < 0.72:
        return
    _last_live_publish_mono[key] = now_m

    _publish_run_status(
        run_id,
        "processing",
        progress_pct,
        None,
        phase=phase,
        processing_started_at=processing_started_at_iso,
        completed_at=None,
        tests_processed=tests_processed,
        tests_total=tests_total,
    )

    # Periodically mirror progress into DB so run lists refresh without SSE
    last_sync = _last_db_progress_sync.get(key, (0.0, -1))
    if terminal or (now_m - last_sync[0]) >= 3.5 or progress_pct - last_sync[1] >= 6:
        _last_db_progress_sync[key] = (now_m, progress_pct)
        db = SessionLocal()
        try:
            row = db.query(TestRun).filter(TestRun.id == run_id).first()
            if row and progress_pct > row.progress_pct:
                row.progress_pct = progress_pct
                db.commit()
        except Exception:
            db.rollback()
        finally:
            db.close()


def _persist_suites(db, run, parsed) -> dict:
    suite_map: dict[str, uuid.UUID] = {}
    for ps in parsed.suites:
        suite = TestSuite(
            id=uuid.uuid4(),
            run_id=run.id,
            name=ps.name,
            full_path=ps.full_path,
            depth=ps.depth,
            duration_sec=ps.duration_sec,
            total=ps.total,
            passed=ps.passed,
            failed=ps.failed,
            skipped=ps.skipped,
        )
        db.add(suite)
        suite_map[ps.full_path] = suite.id
    db.flush()
    return suite_map


def _upsert_failure_groups(
    db,
    run,
    parsed,
) -> tuple[dict[uuid.UUID, int], dict[str, uuid.UUID], dict[uuid.UUID, FailureGroup], dict[str, str]]:
    """
    Upsert failure groups from parsed failures.
    Loads only signatures present in this run (not the entire project history).

    Returns fp_by_identity_hash: stable fingerprint per failing test identity for this run
    (avoids recomputing SHA/normalization when persisting test rows).
    """
    failures: list[tuple[str, str, str | None]] = []
    unique_sigs: set[str] = set()
    fp_by_identity_hash: dict[str, str] = {}
    for ps in parsed.suites:
        for case in ps.cases:
            if case.status != "FAIL":
                continue
            sample = _failure_signature_source(case)
            sig = compute_fingerprint(sample, case.stack_trace)
            ihash = compute_identity_hash(ps.full_path, case.name, case.parameters or None)
            fp_by_identity_hash[ihash] = sig
            failures.append((sig, sample[:2000], case.stack_trace))
            unique_sigs.add(sig)

    by_sig: dict[str, FailureGroup] = {}
    if unique_sigs:
        sig_list = list(unique_sigs)
        for chunk in _chunked(sig_list, _IN_CLAUSE_BATCH):
            rows = (
                db.query(FailureGroup)
                .filter(
                    FailureGroup.project_id == run.project_id,
                    FailureGroup.signature_hash.in_(chunk),
                )
                .all()
            )
            for g in rows:
                by_sig[g.signature_hash] = g

    group_map: dict[uuid.UUID, int] = {}

    for sig, sample_message, sample_stack in failures:
        group = by_sig.get(sig)
        if group:
            group.last_seen_at = datetime.now(timezone.utc)
            group.last_seen_run_id = run.id
            group.total_occurrences = (group.total_occurrences or 0) + 1
        else:
            group = FailureGroup(
                id=uuid.uuid4(),
                project_id=run.project_id,
                signature_hash=sig,
                sample_message=sample_message,
                sample_stack=sample_stack,
                first_seen_at=datetime.now(timezone.utc),
                last_seen_at=datetime.now(timezone.utc),
                first_seen_run_id=run.id,
                last_seen_run_id=run.id,
                total_occurrences=1,
            )
            db.add(group)
            by_sig[sig] = group

        # If the key exists with value None, .get(id, 0) returns None → avoid None + 1.
        group_map[group.id] = _safe_int(group_map.get(group.id), 0) + 1

    db.flush()

    sig_to_gid = {s: g.id for s, g in by_sig.items()}
    gid_to_group = {g.id: g for g in by_sig.values()}
    return group_map, sig_to_gid, gid_to_group, fp_by_identity_hash


def _persist_test_cases(
    db,
    run,
    parsed,
    suite_map: dict,
    sig_to_gid: dict[str, uuid.UUID],
    fp_by_identity_hash: dict[str, str],
    processing_started_at_iso: str | None,
):
    """
    Persist test cases with bulk INSERT batches.

    Identity counters are accumulated in memory (_IdentityRollup), then applied in a few
    PostgreSQL UPDATE … FROM (VALUES …) batches (psycopg2 execute_values). Per-chunk
    flush + row-by-row identity UPDATEs were the dominant DB cost at large scale.
    Fingerprints for failures come from fp_by_identity_hash (computed once in
    _upsert_failure_groups).
    """
    meta_by_hash: dict[str, tuple[str, str]] = {}
    required_hashes: set[str] = set()
    for ps in parsed.suites:
        for case in ps.cases:
            ihash = compute_identity_hash(ps.full_path, case.name, case.parameters or None)
            required_hashes.add(ihash)
            meta_by_hash[ihash] = (ps.full_path, case.name)

    identities: dict[str, TestCaseIdentity] = {}
    if required_hashes:
        hash_list = list(required_hashes)
        for chunk in _chunked(hash_list, _IN_CLAUSE_BATCH):
            rows = (
                db.query(TestCaseIdentity)
                .filter(
                    TestCaseIdentity.project_id == run.project_id,
                    TestCaseIdentity.identity_hash.in_(chunk),
                )
                .all()
            )
            for row in rows:
                identities[row.identity_hash] = row

    missing_hashes = [h for h in required_hashes if h not in identities]
    now = datetime.now(timezone.utc)
    for h in missing_hashes:
        suite_full_path, test_name = meta_by_hash[h]
        identity = TestCaseIdentity(
            id=uuid.uuid4(),
            project_id=run.project_id,
            identity_hash=h,
            suite_full_path=suite_full_path,
            test_name=test_name,
            total_runs=0,
            total_failures=0,
            total_passes=0,
            total_skips=0,
            first_seen_at=now,
            last_seen_at=now,
        )
        db.add(identity)
        identities[h] = identity
    if missing_hashes:
        db.flush()

    rollups: dict[str, _IdentityRollup] = {h: _IdentityRollup(identities[h]) for h in identities}

    rid = str(run.id)
    _ingest_check_cancel(rid)

    total_cases = sum(len(ps.cases) for ps in parsed.suites)
    case_batch: list[dict] = []
    staged = 0
    run_occurrence_by_hash: dict[str, int] = {}

    for ps in parsed.suites:
        suite_id = suite_map.get(ps.full_path)
        if not suite_id:
            continue

        for case in ps.cases:
            canon_status = _canonical_case_status(case.status)
            identity_hash = compute_identity_hash(ps.full_path, case.name, case.parameters or None)
            roll = rollups[identity_hash]

            prev_status = roll.last_status
            prev_group_id = roll.last_failure_group_id
            is_new_failure = (canon_status == "FAIL") and (_safe_int(roll.total_failures) == 0)

            failure_group_id = None
            if canon_status == "FAIL":
                sig = fp_by_identity_hash.get(identity_hash)
                if sig is not None:
                    failure_group_id = sig_to_gid.get(sig)

            same_reason = (
                failure_group_id is not None
                and prev_group_id is not None
                and failure_group_id == prev_group_id
            )

            prev_occ = run_occurrence_by_hash.get(identity_hash, 0)
            occurrence_index = prev_occ
            occurrence_kind = classify_followup_occurrence(case) if prev_occ > 0 else None
            run_occurrence_by_hash[identity_hash] = prev_occ + 1

            row_tags = list(case.tags)
            if occurrence_kind:
                row_tags = row_tags + [occurrence_kind]

            case_batch.append(
                {
                    "id": uuid.uuid4(),
                    "run_id": run.id,
                    "suite_id": suite_id,
                    "test_case_identity_id": roll.id,
                    "name": case.name,
                    "status": canon_status,
                    "duration_sec": case.duration_sec,
                    "error_message": case.error_message,
                    "stack_trace": case.stack_trace,
                    "failure_group_id": failure_group_id,
                    "is_new_failure": is_new_failure if canon_status == "FAIL" else None,
                    "prev_status": prev_status,
                    "prev_failure_group_id": prev_group_id,
                    "same_reason_as_before": same_reason if canon_status == "FAIL" else None,
                    "test_tags": row_tags,
                    "severity": case.severity,
                    "parameters": case.parameters or {},
                    "occurrence_index": occurrence_index,
                    "occurrence_kind": occurrence_kind,
                    "created_at": now,
                }
            )

            roll.total_runs = _safe_int(roll.total_runs) + 1
            if canon_status == "PASS":
                roll.total_passes = _safe_int(roll.total_passes) + 1
            elif canon_status == "FAIL":
                roll.total_failures = _safe_int(roll.total_failures) + 1
                roll.last_failure_group_id = failure_group_id
            else:
                roll.total_skips = _safe_int(roll.total_skips) + 1

            roll.last_status = canon_status
            roll.last_run_id = run.id
            roll.last_seen_at = now
            if roll.total_runs >= 3:
                roll.flakiness_score = round(roll.total_failures / roll.total_runs, 3)

            # Only += left in this path — coerce so a corrupted local can never do None += 1.
            staged = _safe_int(staged, 0) + 1
            if staged % _CANCEL_CHECK_EVERY_N_CASES == 0:
                _ingest_check_cancel(rid)
            if len(case_batch) >= _CASE_INSERT_CHUNK:
                db.execute(insert(TestCase), case_batch)
                case_batch.clear()
                _ingest_check_cancel(rid)
                if total_cases > 0:
                    sub_pct = 52 + min(26, int(26 * staged / total_cases))
                else:
                    sub_pct = 78
                _publish_case_progress_throttled(
                    run.id,
                    progress_pct=sub_pct,
                    phase=f"Saving test results ({staged:,} / {total_cases:,})…",
                    processing_started_at_iso=processing_started_at_iso,
                    tests_processed=staged,
                    tests_total=total_cases,
                )

    if case_batch:
        db.execute(insert(TestCase), case_batch)
        case_batch.clear()

    _ingest_check_cancel(rid)

    for r in rollups.values():
        if r.last_seen_at is None:
            r.last_seen_at = now

    _bulk_patch_test_case_identities(db, rollups)
    db.expire_all()

    if total_cases > 0:
        _publish_case_progress_throttled(
            run.id,
            progress_pct=78,
            phase=f"Saving test results ({total_cases:,} / {total_cases:,})…",
            processing_started_at_iso=processing_started_at_iso,
            tests_processed=total_cases,
            tests_total=total_cases,
        )


def _upsert_run_stats(
    db,
    run,
    group_map: dict[uuid.UUID, int],
    gid_to_group: dict[uuid.UUID, FailureGroup],
):
    for group_id, count in group_map.items():
        group = gid_to_group.get(group_id)
        is_new = group is not None and group.affected_runs_count == 0

        stat = RunFailureStat(
            run_id=run.id,
            failure_group_id=group_id,
            count=count,
            is_new=is_new,
        )
        db.merge(stat)

        if group:
            group.affected_runs_count = (group.affected_runs_count or 0) + 1

    db.flush()


def _group_ids_eligible_for_ai(db, group_ids: list[uuid.UUID]) -> list[str]:
    """
    Same logic as the old per-group _is_new_group, but one query instead of N.
    Groups with at most one RunFailureStat row are considered new for AI triage.
    """
    if not group_ids:
        return []
    rows = (
        db.query(RunFailureStat.failure_group_id)
        .filter(RunFailureStat.failure_group_id.in_(group_ids))
        .group_by(RunFailureStat.failure_group_id)
        .having(func.count() <= 1)
        .all()
    )
    return [str(r[0]) for r in rows]


@celery_app.task
def refresh_materialized_views_task():
    """
    Heavy work — runs after ingest marks the run "done".
    REFRESH ... CONCURRENTLY can take minutes on large tables; it must not block
    the user-facing completion status.
    """
    db = SessionLocal()
    try:
        for view in ("mv_run_trend", "mv_suite_health", "mv_flakiness"):
            db.execute(text(f"REFRESH MATERIALIZED VIEW CONCURRENTLY {view}"))
        db.commit()
    except Exception as e:
        logger.warning("Materialized view refresh failed: %s", e)
        db.rollback()
    finally:
        db.close()


@celery_app.task
def analyze_new_groups(run_id: str, group_ids: list[str]):
    """Async AI analysis for newly seen failure groups."""
    if not settings.ai_analysis_enabled:
        logger.info("analyze_new_groups skipped: ai_analysis_enabled=false")
        return
    if not settings.openai_api_key:
        logger.info("analyze_new_groups skipped: OPENAI_API_KEY missing")
        return
    if not group_ids:
        return

    db = SessionLocal()
    try:
        for gid in group_ids:
            group = db.query(FailureGroup).filter(FailureGroup.id == uuid.UUID(gid)).first()
            if not group or group.ai_analyzed_at:
                continue

            result = analyze_failure_group(
                sample_messages=[group.sample_message],
                suite_name="",
                stack_trace=group.sample_stack,
            )
            group.classification = result.get("classification")
            group.ai_summary = result.get("ai_summary")
            group.fix_suggestion = result.get("fix_suggestion")
            group.ai_analyzed_at = datetime.now(timezone.utc)

            embedding = get_embedding(group.sample_message)
            if embedding:
                group.embedding = embedding

            db.commit()
    finally:
        db.close()
