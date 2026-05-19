"""Merge defaults, apply patches, and mask secrets for API responses."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

from app.schemas.project_settings import ProjectSettingsPatch, ProjectSettingsPublic

DEFAULT_PROJECT_SETTINGS: dict[str, Any] = {
    "insight_api_key": None,
    "github": {
        "enabled": False,
        "pat": None,
        "default_org": "",
        "webhook_secret": None,
    },
    "gitlab": {
        "enabled": False,
        "token": None,
        "base_url": "",
    },
    "repository": {
        "provider": "none",
        "clone_url": "",
        "default_branch": "main",
    },
    "ci": {
        "provider": "none",
        "artifact_glob": "**/output.xml",
        "webhook_secret": None,
        "jenkins_base_url": "",
        "generic_webhook_path": "",
    },
    "timeouts": {
        "upload_seconds": 600,
        "ingest_seconds": 7200,
        "sse_idle_seconds": 300,
    },
    "retention": {
        "enabled": False,
        "delete_runs_after_days": 90,
    },
}


def _secret_configured(val: Any) -> bool:
    return isinstance(val, str) and len(val.strip()) > 0


def merged_settings(raw: dict | None) -> dict[str, Any]:
    base = deepcopy(DEFAULT_PROJECT_SETTINGS)
    if not raw:
        return base
    for key, val in raw.items():
        if key in base and isinstance(base[key], dict) and isinstance(val, dict):
            merged = {**base[key], **val}
            base[key] = merged
        elif val is not None:
            base[key] = val
    return base


def to_public(
    merged: dict[str, Any],
    *,
    can_edit: bool,
    can_purge_data: bool = False,
) -> ProjectSettingsPublic:
    gh = merged.get("github") or {}
    gl = merged.get("gitlab") or {}
    repo = merged.get("repository") or {}
    ci = merged.get("ci") or {}
    to = merged.get("timeouts") or {}
    ret = merged.get("retention") or {}

    return ProjectSettingsPublic.model_validate(
        {
            "insight_api_key_configured": _secret_configured(merged.get("insight_api_key")),
            "github": {
                "enabled": bool(gh.get("enabled")),
                "pat_configured": _secret_configured(gh.get("pat")),
                "default_org": str(gh.get("default_org") or ""),
                "webhook_secret_configured": _secret_configured(gh.get("webhook_secret")),
            },
            "gitlab": {
                "enabled": bool(gl.get("enabled")),
                "token_configured": _secret_configured(gl.get("token")),
                "base_url": str(gl.get("base_url") or ""),
            },
            "repository": {
                "provider": str(repo.get("provider") or "none"),
                "clone_url": str(repo.get("clone_url") or ""),
                "default_branch": str(repo.get("default_branch") or "main"),
            },
            "ci": {
                "provider": str(ci.get("provider") or "none"),
                "artifact_glob": str(ci.get("artifact_glob") or "**/output.xml"),
                "webhook_secret_configured": _secret_configured(ci.get("webhook_secret")),
                "jenkins_base_url": str(ci.get("jenkins_base_url") or ""),
                "generic_webhook_path": str(ci.get("generic_webhook_path") or ""),
            },
            "timeouts": {
                "upload_seconds": int(to.get("upload_seconds") or 600),
                "ingest_seconds": int(to.get("ingest_seconds") or 7200),
                "sse_idle_seconds": int(to.get("sse_idle_seconds") or 300),
            },
            "retention": {
                "enabled": bool(ret.get("enabled")),
                "delete_runs_after_days": int(ret.get("delete_runs_after_days") or 90),
            },
            "can_edit": can_edit,
            "can_purge_data": can_purge_data,
        }
    )


def _apply_secret_bucket(bucket: dict[str, Any], patch_dict: dict[str, Any], secret_keys: tuple[str, ...]) -> None:
    for sk in secret_keys:
        clear_key = f"clear_{sk}"
        if patch_dict.get(clear_key):
            bucket[sk] = None
        elif sk in patch_dict and patch_dict[sk] is not None:
            val = patch_dict[sk]
            if isinstance(val, str) and val.strip():
                bucket[sk] = val.strip()


def apply_patch(merged: dict[str, Any], patch: ProjectSettingsPatch) -> dict[str, Any]:
    out = deepcopy(merged)
    patch_root = patch.model_dump(exclude_unset=True)

    if patch.clear_insight_api_key:
        out["insight_api_key"] = None
    elif "insight_api_key" in patch_root and patch_root["insight_api_key"] is not None:
        v = patch_root["insight_api_key"]
        if isinstance(v, str) and v.strip():
            out["insight_api_key"] = v.strip()

    if patch.github is not None:
        gh = out.setdefault("github", deepcopy(DEFAULT_PROJECT_SETTINGS["github"]))
        gh_patch = patch.github.model_dump(exclude_unset=True)
        _apply_secret_bucket(gh, gh_patch, ("pat", "webhook_secret"))
        if "enabled" in gh_patch:
            gh["enabled"] = bool(gh_patch["enabled"])
        if "default_org" in gh_patch and gh_patch["default_org"] is not None:
            gh["default_org"] = str(gh_patch["default_org"])

    if patch.gitlab is not None:
        gl = out.setdefault("gitlab", deepcopy(DEFAULT_PROJECT_SETTINGS["gitlab"]))
        gl_patch = patch.gitlab.model_dump(exclude_unset=True)
        _apply_secret_bucket(gl, gl_patch, ("token",))
        if "enabled" in gl_patch:
            gl["enabled"] = bool(gl_patch["enabled"])
        if "base_url" in gl_patch and gl_patch["base_url"] is not None:
            gl["base_url"] = str(gl_patch["base_url"]).rstrip("/")

    if patch.repository is not None:
        rp = out.setdefault("repository", deepcopy(DEFAULT_PROJECT_SETTINGS["repository"]))
        rpatch = patch.repository.model_dump(exclude_unset=True)
        for k in ("provider", "clone_url", "default_branch"):
            if k in rpatch and rpatch[k] is not None:
                rp[k] = str(rpatch[k]).strip() if k != "default_branch" else str(rpatch[k]).strip()

    if patch.ci is not None:
        ci = out.setdefault("ci", deepcopy(DEFAULT_PROJECT_SETTINGS["ci"]))
        ci_patch = patch.ci.model_dump(exclude_unset=True)
        _apply_secret_bucket(ci, ci_patch, ("webhook_secret",))
        if "provider" in ci_patch and ci_patch["provider"] is not None:
            ci["provider"] = str(ci_patch["provider"])
        if "artifact_glob" in ci_patch and ci_patch["artifact_glob"] is not None:
            ci["artifact_glob"] = str(ci_patch["artifact_glob"])
        if "jenkins_base_url" in ci_patch and ci_patch["jenkins_base_url"] is not None:
            ci["jenkins_base_url"] = str(ci_patch["jenkins_base_url"]).rstrip("/")
        if "generic_webhook_path" in ci_patch and ci_patch["generic_webhook_path"] is not None:
            ci["generic_webhook_path"] = str(ci_patch["generic_webhook_path"]).strip()

    if patch.timeouts is not None:
        to = out.setdefault("timeouts", deepcopy(DEFAULT_PROJECT_SETTINGS["timeouts"]))
        tp = patch.timeouts.model_dump(exclude_unset=True)
        for k in ("upload_seconds", "ingest_seconds", "sse_idle_seconds"):
            if k in tp and tp[k] is not None:
                to[k] = int(tp[k])

    if patch.retention is not None:
        r = out.setdefault("retention", deepcopy(DEFAULT_PROJECT_SETTINGS["retention"]))
        rp = patch.retention.model_dump(exclude_unset=True)
        if "enabled" in rp and rp["enabled"] is not None:
            r["enabled"] = bool(rp["enabled"])
        if "delete_runs_after_days" in rp and rp["delete_runs_after_days"] is not None:
            r["delete_runs_after_days"] = int(rp["delete_runs_after_days"])

    return out
