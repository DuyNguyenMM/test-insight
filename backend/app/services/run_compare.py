"""Compare two completed runs by stable test identity (suite + test name)."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from sqlalchemy.orm import Session

from app.models.test_case import TestCase
from app.models.test_case_identity import TestCaseIdentity


def normalize_case_status(raw: str | None) -> str:
    s = (raw or "").strip().upper().replace(" ", "_")
    return s if s else "FAIL"


def is_failed_status(status: str) -> bool:
    return normalize_case_status(status) == "FAIL"


@dataclass(frozen=True)
class _CaseSnap:
    suite_full_path: str
    test_name: str
    status: str
    message: str | None


def load_cases_by_identity(db: Session, run_id: uuid.UUID) -> dict[uuid.UUID, _CaseSnap]:
    """One snapshot per identity: use the last outcome (highest occurrence_index) for this run."""
    rows = (
        db.query(TestCaseIdentity, TestCase.status, TestCase.error_message, TestCase.occurrence_index)
        .join(TestCase, TestCase.test_case_identity_id == TestCaseIdentity.id)
        .filter(TestCase.run_id == run_id)
        .order_by(TestCaseIdentity.id, TestCase.occurrence_index.asc())
        .all()
    )
    out: dict[uuid.UUID, _CaseSnap] = {}
    for identity, status, error_message, _occ_idx in rows:
        out[identity.id] = _CaseSnap(
            suite_full_path=identity.suite_full_path,
            test_name=identity.test_name,
            status=normalize_case_status(status),
            message=error_message,
        )
    return out


def _norm_msg(msg: str | None) -> str:
    return (msg or "").strip()


def _sort_key(row: dict) -> tuple[str, str]:
    return (row["suite_full_path"].lower(), row["test_name"].lower())


def _snap_row(
    identity_id: uuid.UUID,
    b: _CaseSnap | None,
    c: _CaseSnap | None,
    *,
    message_changed: bool = False,
) -> dict:
    return {
        "identity_id": identity_id,
        "suite_full_path": (c or b).suite_full_path,
        "test_name": (c or b).test_name,
        "baseline_status": b.status if b else None,
        "current_status": c.status if c else None,
        "baseline_message": b.message if b else None,
        "current_message": c.message if c else None,
        "message_changed": message_changed,
    }


def filter_compare_rows_for_coverage(rows: list[dict], category: str, coverage: str) -> list[dict]:
    """Narrow compare rows (one category bucket) by overlap / new-failure slice."""
    if coverage == "all" or not coverage:
        return rows

    def _in_both(r: dict) -> bool:
        return r.get("baseline_status") is not None and r.get("current_status") is not None

    def _baseline_only(r: dict) -> bool:
        return r.get("baseline_status") is not None and r.get("current_status") is None

    def _target_only(r: dict) -> bool:
        return r.get("baseline_status") is None and r.get("current_status") is not None

    if coverage == "in_both":
        return [r for r in rows if _in_both(r)]
    if coverage == "baseline_only":
        return [r for r in rows if _baseline_only(r)]
    if coverage == "target_only":
        return [r for r in rows if _target_only(r)]
    if coverage == "nf_regression":
        if category != "new_failures":
            return []
        return [r for r in rows if _in_both(r)]
    if coverage == "nf_target_only":
        if category != "new_failures":
            return []
        return [r for r in rows if _target_only(r)]
    return rows


def build_compare_payload(
    baseline: dict[uuid.UUID, _CaseSnap],
    current: dict[uuid.UUID, _CaseSnap],
) -> dict:
    ids = set(baseline.keys()) | set(current.keys())
    baseline_ids = set(baseline.keys())
    current_ids = set(current.keys())
    in_both_ids = baseline_ids & current_ids

    still_failing: list[dict] = []
    fixed: list[dict] = []
    new_failures: list[dict] = []
    missing_in_current: list[dict] = []
    new_failures_regression = 0
    new_failures_only_in_target = 0

    for iid in ids:
        b = baseline.get(iid)
        c = current.get(iid)

        if b is not None and c is not None:
            bf = is_failed_status(b.status)
            cf = is_failed_status(c.status)
            if bf and cf:
                changed = _norm_msg(b.message) != _norm_msg(c.message)
                still_failing.append(_snap_row(iid, b, c, message_changed=changed))
            elif bf and not cf:
                fixed.append(_snap_row(iid, b, c))
            elif not bf and cf:
                new_failures.append(_snap_row(iid, b, c))
                new_failures_regression += 1
        elif b is not None and c is None:
            if is_failed_status(b.status):
                missing_in_current.append(_snap_row(iid, b, None))
        elif c is not None and b is None:
            if is_failed_status(c.status):
                new_failures.append(_snap_row(iid, None, c))
                new_failures_only_in_target += 1

    still_failing.sort(key=_sort_key)
    fixed.sort(key=_sort_key)
    new_failures.sort(key=_sort_key)
    missing_in_current.sort(key=_sort_key)

    return {
        "summary": {
            "still_failing": len(still_failing),
            "fixed": len(fixed),
            "new_failures": len(new_failures),
            "missing_in_current": len(missing_in_current),
            "new_failures_regression": new_failures_regression,
            "new_failures_only_in_target": new_failures_only_in_target,
            "cases_in_both": len(in_both_ids),
            "cases_only_in_baseline": len(baseline_ids - current_ids),
            "cases_only_in_target": len(current_ids - baseline_ids),
            "total_baseline_cases": len(baseline_ids),
            "total_target_cases": len(current_ids),
        },
        "still_failing": still_failing,
        "fixed": fixed,
        "new_failures": new_failures,
        "missing_in_current": missing_in_current,
    }


def _slot_outcome(status: str) -> tuple[bool, bool, bool]:
    """Returns whether to increment (passed, failed, skipped) for one case."""
    s = normalize_case_status(status)
    if s == "PASS":
        return (True, False, False)
    if s in ("SKIP", "NOT_RUN"):
        return (False, False, True)
    return (False, True, False)


def aggregate_counts_by_suite(case_map: dict[uuid.UUID, _CaseSnap]) -> dict[str, dict[str, int]]:
    """Per suite_full_path: total, passed, failed, skipped."""
    out: dict[str, dict[str, int]] = {}
    for snap in case_map.values():
        sp = snap.suite_full_path
        bucket = out.setdefault(sp, {"total": 0, "passed": 0, "failed": 0, "skipped": 0})
        p, f, sk = _slot_outcome(snap.status)
        bucket["total"] += 1
        if p:
            bucket["passed"] += 1
        elif sk:
            bucket["skipped"] += 1
        else:
            bucket["failed"] += 1
    return out


def _rows_for_suite(rows: list[dict], suite_path: str) -> list[dict]:
    return [r for r in rows if r["suite_full_path"] == suite_path]


def build_suite_summaries(
    baseline: dict[uuid.UUID, _CaseSnap],
    current: dict[uuid.UUID, _CaseSnap],
    raw: dict,
) -> list[dict]:
    """One summary row per suite that appears in either run or any diff bucket."""
    baseline_by_suite = aggregate_counts_by_suite(baseline)
    target_by_suite = aggregate_counts_by_suite(current)
    suite_paths = (
        set(baseline_by_suite.keys())
        | set(target_by_suite.keys())
        | {r["suite_full_path"] for r in raw["still_failing"]}
        | {r["suite_full_path"] for r in raw["fixed"]}
        | {r["suite_full_path"] for r in raw["new_failures"]}
        | {r["suite_full_path"] for r in raw["missing_in_current"]}
    )

    baseline_ids = set(baseline.keys())
    current_ids = set(current.keys())

    def baseline_only_count(sp: str) -> int:
        return sum(
            1
            for iid, b in baseline.items()
            if b.suite_full_path == sp and iid not in current_ids
        )

    def target_only_count(sp: str) -> int:
        return sum(
            1
            for iid, c in current.items()
            if c.suite_full_path == sp and iid not in baseline_ids
        )

    out: list[dict] = []
    for sp in sorted(suite_paths, key=lambda s: s.lower()):
        bcnt = baseline_by_suite.get(sp, {"total": 0, "passed": 0, "failed": 0, "skipped": 0})
        tcnt = target_by_suite.get(sp, {"total": 0, "passed": 0, "failed": 0, "skipped": 0})
        out.append(
            {
                "suite_full_path": sp,
                "baseline": dict(bcnt),
                "target": dict(tcnt),
                "baseline_only": baseline_only_count(sp),
                "target_only": target_only_count(sp),
                "new_failed": len(_rows_for_suite(raw["new_failures"], sp)),
                "fixed": len(_rows_for_suite(raw["fixed"], sp)),
                "still_failing": len(_rows_for_suite(raw["still_failing"], sp)),
                "missing_in_target": len(_rows_for_suite(raw["missing_in_current"], sp)),
            }
        )
    return out


def build_suite_detail_rows(
    baseline: dict[uuid.UUID, _CaseSnap],
    current: dict[uuid.UUID, _CaseSnap],
    raw: dict,
    suite_path: str,
    diff_filter: str,
) -> list[dict]:
    """Rows for one suite and diff slice; sorted like other compare tables."""
    if diff_filter == "fixed":
        rows = _rows_for_suite(raw["fixed"], suite_path)
    elif diff_filter == "new_failed":
        rows = _rows_for_suite(raw["new_failures"], suite_path)
    elif diff_filter == "baseline_only":
        rows = [
            _snap_row(iid, b, None)
            for iid, b in baseline.items()
            if b.suite_full_path == suite_path and iid not in current
        ]
    elif diff_filter == "target_only":
        rows = [
            _snap_row(iid, None, c)
            for iid, c in current.items()
            if c.suite_full_path == suite_path and iid not in baseline
        ]
    elif diff_filter == "all":
        rows = []
        for key in ("still_failing", "fixed", "new_failures", "missing_in_current"):
            rows.extend(_rows_for_suite(raw[key], suite_path))
    else:
        rows = []

    rows.sort(key=_sort_key)
    return rows
