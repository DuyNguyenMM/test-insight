import uuid
from datetime import datetime

from pydantic import BaseModel


class FailureGroupListItem(BaseModel):
    id: uuid.UUID
    signature_hash: str
    sample_message: str
    classification: str | None
    priority: str
    priority_score: float
    status: str
    ai_summary: str | None
    total_occurrences: int
    affected_runs_count: int
    affected_suites_count: int
    first_seen_at: datetime
    last_seen_at: datetime
    notes: str | None

    model_config = {"from_attributes": True}


class FailureGroupDetail(FailureGroupListItem):
    fix_suggestion: str | None
    sample_stack: str | None
    resolved_at: datetime | None
    resolution_note: str | None
    tickets: list[dict] = []
    tags: list[dict] = []

    model_config = {"from_attributes": True}


class FailureGroupPatch(BaseModel):
    notes: str | None = None
    priority: str | None = None
    status: str | None = None
    resolution_note: str | None = None


class FailedCaseOut(BaseModel):
    id: uuid.UUID
    name: str
    suite: str
    suite_full_path: str
    duration_sec: float | None
    is_new: bool | None
    prev_status: str | None

    model_config = {"from_attributes": True}
