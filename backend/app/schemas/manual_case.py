"""Pydantic schemas for manual test cases and folders."""

import uuid
from typing import Literal

from pydantic import BaseModel, Field

ManualPriority = Literal["high", "medium", "low"]
ManualStatus = Literal["draft", "official"]


class ManualCaseFolderOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    path: str
    case_count: int = 0

    class Config:
        from_attributes = True


class ManualCaseFolderCreate(BaseModel):
    """Create folder path; parent segments are created if missing."""

    path: str = Field(..., min_length=1, max_length=1024)


class ManualTestCaseOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    folder_id: uuid.UUID
    name: str
    pre_condition: str | None
    test_data: str | None
    steps: str | None
    expected_result: str | None
    priority: str
    status: str
    created_by: uuid.UUID | None

    class Config:
        from_attributes = True


class ManualTestCaseCreate(BaseModel):
    folder_id: uuid.UUID
    name: str = Field(..., min_length=1, max_length=512)
    pre_condition: str | None = None
    test_data: str | None = None
    steps: str | None = None
    expected_result: str | None = None
    priority: ManualPriority = "medium"
    status: ManualStatus = "draft"


class ManualTestCasePatch(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=512)
    pre_condition: str | None = None
    test_data: str | None = None
    steps: str | None = None
    expected_result: str | None = None
    priority: ManualPriority | None = None
    status: ManualStatus | None = None
    folder_id: uuid.UUID | None = None


class ManualImportColumnMap(BaseModel):
    """Maps API field names to column header labels in the uploaded file."""

    name: str
    pre_condition: str | None = None
    test_data: str | None = None
    steps: str | None = None
    expected_result: str | None = None
    priority: str | None = None
    status: str | None = None


class ManualImportPreviewOut(BaseModel):
    headers: list[str]
    sample_rows: list[dict[str, str | None]]


class ManualImportResult(BaseModel):
    created_count: int
    skipped_count: int
    errors: list[str] = []
