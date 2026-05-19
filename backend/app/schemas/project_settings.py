"""Typed workspace settings stored on Project.settings (JSONB). Secrets are never returned verbatim."""

from __future__ import annotations

from pydantic import BaseModel, Field


class GitHubPublic(BaseModel):
    enabled: bool
    pat_configured: bool
    default_org: str
    webhook_secret_configured: bool


class GitLabPublic(BaseModel):
    enabled: bool
    token_configured: bool
    base_url: str


class RepositoryPublic(BaseModel):
    provider: str = Field(description="none | github | gitlab | bitbucket | other")
    clone_url: str
    default_branch: str


class CiPublic(BaseModel):
    provider: str = Field(description="none | github_actions | gitlab_ci | jenkins | generic_webhook")
    artifact_glob: str
    webhook_secret_configured: bool
    jenkins_base_url: str
    generic_webhook_path: str


class TimeoutsPublic(BaseModel):
    upload_seconds: int = Field(ge=30, le=86_400)
    ingest_seconds: int = Field(ge=60, le=172_800)
    sse_idle_seconds: int = Field(ge=30, le=3600)


class RetentionPublic(BaseModel):
    """Automatic hard-delete of old test runs (scheduled via Celery Beat)."""

    enabled: bool = False
    delete_runs_after_days: int = Field(default=90, ge=1, le=3650)


class ProjectSettingsPublic(BaseModel):
    insight_api_key_configured: bool
    github: GitHubPublic
    gitlab: GitLabPublic
    repository: RepositoryPublic
    ci: CiPublic
    timeouts: TimeoutsPublic
    retention: RetentionPublic
    can_edit: bool = Field(description="True if the current user may PATCH these settings")
    can_purge_data: bool = Field(
        default=False,
        description="True if the user may purge all test data for this workspace (owners and platform admins)",
    )


# ── PATCH (partial updates; omit field = no change) ───────────────────────────


class GitHubPatch(BaseModel):
    enabled: bool | None = None
    pat: str | None = Field(None, description="New token; omit to leave unchanged")
    clear_pat: bool = False
    default_org: str | None = None
    webhook_secret: str | None = None
    clear_webhook_secret: bool = False


class GitLabPatch(BaseModel):
    enabled: bool | None = None
    token: str | None = None
    clear_token: bool = False
    base_url: str | None = None


class RepositoryPatch(BaseModel):
    provider: str | None = None
    clone_url: str | None = None
    default_branch: str | None = None


class CiPatch(BaseModel):
    provider: str | None = None
    artifact_glob: str | None = None
    webhook_secret: str | None = None
    clear_webhook_secret: bool = False
    jenkins_base_url: str | None = None
    generic_webhook_path: str | None = None


class TimeoutsPatch(BaseModel):
    upload_seconds: int | None = Field(None, ge=30, le=86_400)
    ingest_seconds: int | None = Field(None, ge=60, le=172_800)
    sse_idle_seconds: int | None = Field(None, ge=30, le=3600)


class RetentionPatch(BaseModel):
    enabled: bool | None = None
    delete_runs_after_days: int | None = Field(None, ge=1, le=3650)


class ProjectSettingsPatch(BaseModel):
    insight_api_key: str | None = Field(None, description="Set Insight/OpenAI-style API key for this workspace")
    clear_insight_api_key: bool = False

    github: GitHubPatch | None = None
    gitlab: GitLabPatch | None = None
    repository: RepositoryPatch | None = None
    ci: CiPatch | None = None
    timeouts: TimeoutsPatch | None = None
    retention: RetentionPatch | None = None
