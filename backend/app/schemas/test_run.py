import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, computed_field, field_validator

CompareCategoryLiteral = Literal["still_failing", "fixed", "new_failures", "missing_in_current"]

CompareCoverageLiteral = Literal[
    "all",
    "in_both",
    "baseline_only",
    "target_only",
    "nf_regression",
    "nf_target_only",
]

CompareSuiteDiffFilterLiteral = Literal["all", "baseline_only", "target_only", "new_failed", "fixed"]


class RunUploaderOut(BaseModel):
    """User who uploaded the report (multipart/API), when known."""

    id: uuid.UUID
    display_name: str | None = None
    email: str | None = None
    username: str | None = None


class TestSuiteOut(BaseModel):
    id: uuid.UUID
    name: str
    full_path: str
    total: int
    passed: int
    failed: int
    skipped: int
    duration_sec: float | None

    @computed_field
    @property
    def pass_rate(self) -> float | None:
        if self.total and self.total > 0:
            return round(self.passed / self.total * 100, 1)
        return None

    model_config = {"from_attributes": True}


class TopFailureGroupOut(BaseModel):
    id: uuid.UUID
    sample_message: str
    classification: str | None
    priority: str
    count: int

    model_config = {"from_attributes": True}


class TestRunListItem(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    name: str | None
    branch: str | None
    environment: str | None
    triggered_by: str | None
    report_format: str
    status: str
    created_at: datetime
    processing_started_at: datetime | None = None
    completed_at: datetime | None = None
    total: int | None
    passed: int | None
    failed: int | None
    skipped: int | None
    duration_sec: float | None

    uploader: RunUploaderOut | None = None

    @computed_field
    @property
    def pass_rate(self) -> float | None:
        if self.total and self.total > 0:
            return round((self.passed or 0) / self.total * 100, 1)
        return None

    model_config = {"from_attributes": True}


class TestRunDetail(TestRunListItem):
    git_commit: str | None
    error_detail: str | None
    progress_pct: int
    suites: list[TestSuiteOut] = []
    top_failure_groups: list[TopFailureGroupOut] = []
    # Ingest source (filled in router — not plain ORM columns)
    source_upload_method: Literal["file", "api"] = "file"
    source_original_filename: str | None = None
    source_file_size_bytes: int | None = None
    source_file_checksum: str | None = None

    model_config = {"from_attributes": True}


class RunFailureGroupOut(BaseModel):
    id: uuid.UUID
    sample_message: str
    classification: str | None
    priority: str
    count: int
    is_new: bool
    affected_suites: list[str] = []

    model_config = {"from_attributes": True}


class RunTestCaseItem(BaseModel):
    """One test result row for a run (all statuses: pass, fail, skip, not run)."""

    id: uuid.UUID
    name: str
    status: str
    duration_sec: float | None
    suite_name: str
    suite_full_path: str
    message: str | None = None

    model_config = {"from_attributes": True}


class RunTestCaseOccurrenceOut(BaseModel):
    """Single stored outcome; primary has occurrence_kind None, follow-ups RETRY or DUPLICATED."""

    id: uuid.UUID
    name: str
    status: str
    duration_sec: float | None
    suite_name: str
    suite_full_path: str
    message: str | None = None
    occurrence_index: int = 0
    occurrence_kind: str | None = None  # RETRY | DUPLICATED

    model_config = {"from_attributes": True}


class RunTestCaseGroupItem(BaseModel):
    """One logical test (identity) with one or more outcomes in this run."""

    test_case_identity_id: uuid.UUID
    suite_name: str
    suite_full_path: str
    name: str
    outcomes: list[RunTestCaseOccurrenceOut]


class PaginatedTestCaseGroups(BaseModel):
    items: list[RunTestCaseGroupItem]
    total: int
    total_outcomes: int
    page: int
    limit: int


class RunStatusOut(BaseModel):
    run_id: uuid.UUID
    status: str
    progress_pct: int
    message: str | None = None
    phase: str | None = None
    processing_started_at: datetime | None = None
    completed_at: datetime | None = None
    tests_processed: int | None = None
    tests_total: int | None = None
    total: int | None = None
    passed: int | None = None
    failed: int | None = None
    skipped: int | None = None

    model_config = {"from_attributes": True}


class UploadRunResponse(BaseModel):
    run_id: uuid.UUID
    job_id: str
    status: str
    message: str


class CancelRunResponse(BaseModel):
    run_id: uuid.UUID
    status: str = "cancelled"


class RunPatchBody(BaseModel):
    """Partial update for a test run (display name)."""

    name: str = Field(..., min_length=1, max_length=255)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("name cannot be empty or whitespace-only")
        return s


class RunCompareRunRef(BaseModel):
    id: uuid.UUID
    name: str | None
    created_at: datetime
    failed: int | None
    uploader: RunUploaderOut | None = None


class RunCompareCaseRow(BaseModel):
    """One test identity compared across baseline vs current run."""

    identity_id: uuid.UUID
    suite_full_path: str
    test_name: str
    baseline_status: str | None
    current_status: str | None
    baseline_message: str | None = None
    current_message: str | None = None
    message_changed: bool = False


class RunCompareSummary(BaseModel):
    still_failing: int
    fixed: int
    new_failures: int
    missing_in_current: int
    # Split of new_failures: regressions on tests present in both vs failures only in target report.
    new_failures_regression: int = 0
    new_failures_only_in_target: int = 0
    cases_in_both: int = 0
    cases_only_in_baseline: int = 0
    cases_only_in_target: int = 0
    total_baseline_cases: int = 0
    total_target_cases: int = 0


class RunCompareOut(BaseModel):
    """Diff of test outcomes between baseline (run being viewed) and target run."""

    baseline_run: RunCompareRunRef
    current_run: RunCompareRunRef
    summary: RunCompareSummary
    category: CompareCategoryLiteral
    page: int
    limit: int
    items: list[RunCompareCaseRow]
    items_total: int = Field(
        ...,
        description="Row count after coverage filter; equals category size when coverage is 'all'.",
    )


class RunCompareSuiteSideCounts(BaseModel):
    """Pass / fail / skip breakdown for one side of the comparison within a suite."""

    total: int
    passed: int
    failed: int
    skipped: int


class RunCompareSuiteSummary(BaseModel):
    """Per-suite slice of baseline vs target plus diff counts for filters."""

    suite_full_path: str
    baseline: RunCompareSuiteSideCounts
    target: RunCompareSuiteSideCounts
    baseline_only: int
    target_only: int
    new_failed: int
    fixed: int
    still_failing: int = 0
    missing_in_target: int = Field(
        0,
        description="Baseline failures with no row in the target report (same bucket as global missing_in_current).",
    )


class RunCompareSuitesOut(BaseModel):
    """Suite-by-suite comparison overview (expand a suite for paginated case rows)."""

    baseline_run: RunCompareRunRef
    current_run: RunCompareRunRef
    summary: RunCompareSummary
    suites: list[RunCompareSuiteSummary]


class RunCompareSuiteCasesOut(BaseModel):
    """Paginated case rows for one suite and diff filter."""

    suite_full_path: str
    diff_filter: CompareSuiteDiffFilterLiteral
    page: int
    limit: int
    items: list[RunCompareCaseRow]
    items_total: int
