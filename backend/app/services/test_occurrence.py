"""Classify extra outcomes for the same test identity within one run (retry vs duplicate)."""

from app.services.parsers.base import ParsedCase


def classify_followup_occurrence(case: ParsedCase) -> str:
    """
    After the first stored row for a (run, identity), label follow-up rows.
    RETRY: likely Robot Framework re-execution (tags / conventions).
    DUPLICATED: same identity appears again without retry signals.
    """
    tags_lower = [str(t).strip().lower() for t in case.tags]
    for t in tags_lower:
        if t in ("robot:retry", "rf:retry", "retry", "retried"):
            return "RETRY"
        if t.startswith("robot:") and "retry" in t:
            return "RETRY"
    msg = (case.error_message or "").lower()
    if "has been retried" in msg or "retrying" in msg:
        return "RETRY"
    return "DUPLICATED"
