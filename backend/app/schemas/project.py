import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, field_validator


class ProjectCreate(BaseModel):
    name: str
    slug: str | None = None
    description: str | None = None

    @field_validator("name")
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("name must not be blank")
        return v


class ProjectPatch(BaseModel):
    name: str | None = None
    description: str | None = None
    is_archived: bool | None = None


class ProjectOut(BaseModel):
    id: uuid.UUID
    name: str
    slug: str
    description: str | None
    is_archived: bool
    created_by: uuid.UUID | None
    created_at: datetime
    # updated_at: datetime

    model_config = {"from_attributes": True}


class ProjectMemberOut(BaseModel):
    project_id: uuid.UUID
    user_id: uuid.UUID
    role: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AddMemberRequest(BaseModel):
    user_id: uuid.UUID
    role: str = "viewer"

    @field_validator("role")
    @classmethod
    def valid_role(cls, v: str) -> str:
        allowed = {"owner", "editor", "viewer"}
        if v not in allowed:
            raise ValueError(f"role must be one of {sorted(allowed)}")
        return v


class PatchMemberRequest(BaseModel):
    role: str

    @field_validator("role")
    @classmethod
    def valid_role(cls, v: str) -> str:
        allowed = {"owner", "editor", "viewer"}
        if v not in allowed:
            raise ValueError(f"role must be one of {sorted(allowed)}")
        return v


class PurgeProjectTestDataRequest(BaseModel):
    confirmation: Literal["DELETE_ALL_TEST_DATA"]


class DeletedRunsResult(BaseModel):
    deleted_runs: int
