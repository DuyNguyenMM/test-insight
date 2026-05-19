import apiClient from "./client";
import type { ProjectSettings, ProjectSettingsPatch } from "@/types";

const isMock = import.meta.env.VITE_USE_MOCK === "true";

function mockDefaults(): ProjectSettings {
  return {
    insight_api_key_configured: false,
    github: {
      enabled: false,
      pat_configured: false,
      default_org: "",
      webhook_secret_configured: false,
    },
    gitlab: {
      enabled: false,
      token_configured: false,
      base_url: "",
    },
    repository: {
      provider: "none",
      clone_url: "",
      default_branch: "main",
    },
    ci: {
      provider: "none",
      artifact_glob: "**/output.xml",
      webhook_secret_configured: false,
      jenkins_base_url: "",
      generic_webhook_path: "",
    },
    timeouts: {
      upload_seconds: 600,
      ingest_seconds: 7200,
      sse_idle_seconds: 300,
    },
    retention: {
      enabled: false,
      delete_runs_after_days: 90,
    },
    can_edit: true,
    can_purge_data: true,
  };
}

let mockStore = mockDefaults();

function applyMockPatch(patch: ProjectSettingsPatch): ProjectSettings {
  if (patch.clear_insight_api_key) mockStore.insight_api_key_configured = false;
  if (patch.insight_api_key?.trim()) mockStore.insight_api_key_configured = true;

  if (patch.github) {
    const g = patch.github;
    if (g.enabled !== undefined) mockStore.github.enabled = g.enabled;
    if (g.clear_pat) mockStore.github.pat_configured = false;
    if (g.pat?.trim()) mockStore.github.pat_configured = true;
    if (g.default_org !== undefined) mockStore.github.default_org = g.default_org ?? "";
    if (g.clear_webhook_secret) mockStore.github.webhook_secret_configured = false;
    if (g.webhook_secret?.trim()) mockStore.github.webhook_secret_configured = true;
  }
  if (patch.gitlab) {
    const gl = patch.gitlab;
    if (gl.enabled !== undefined) mockStore.gitlab.enabled = gl.enabled;
    if (gl.clear_token) mockStore.gitlab.token_configured = false;
    if (gl.token?.trim()) mockStore.gitlab.token_configured = true;
    if (gl.base_url !== undefined) mockStore.gitlab.base_url = gl.base_url ?? "";
  }
  if (patch.repository) {
    const r = patch.repository;
    if (r.provider !== undefined) mockStore.repository.provider = r.provider ?? "none";
    if (r.clone_url !== undefined) mockStore.repository.clone_url = r.clone_url ?? "";
    if (r.default_branch !== undefined) mockStore.repository.default_branch = r.default_branch ?? "main";
  }
  if (patch.ci) {
    const c = patch.ci;
    if (c.provider !== undefined) mockStore.ci.provider = c.provider ?? "none";
    if (c.artifact_glob !== undefined) mockStore.ci.artifact_glob = c.artifact_glob ?? "**/output.xml";
    if (c.clear_webhook_secret) mockStore.ci.webhook_secret_configured = false;
    if (c.webhook_secret?.trim()) mockStore.ci.webhook_secret_configured = true;
    if (c.jenkins_base_url !== undefined) mockStore.ci.jenkins_base_url = c.jenkins_base_url ?? "";
    if (c.generic_webhook_path !== undefined) mockStore.ci.generic_webhook_path = c.generic_webhook_path ?? "";
  }
  if (patch.timeouts) {
    const t = patch.timeouts;
    if (t.upload_seconds != null) mockStore.timeouts.upload_seconds = t.upload_seconds;
    if (t.ingest_seconds != null) mockStore.timeouts.ingest_seconds = t.ingest_seconds;
    if (t.sse_idle_seconds != null) mockStore.timeouts.sse_idle_seconds = t.sse_idle_seconds;
  }
  if (patch.retention) {
    const r = patch.retention;
    if (r.enabled !== undefined && r.enabled !== null) mockStore.retention.enabled = r.enabled;
    if (r.delete_runs_after_days != null) mockStore.retention.delete_runs_after_days = r.delete_runs_after_days;
  }
  return { ...mockStore };
}

const realApi = {
  get: (projectId: string) =>
    apiClient.get<ProjectSettings>(`/projects/${projectId}/settings`).then((r: { data: ProjectSettings }) => r.data),

  patch: (projectId: string, body: ProjectSettingsPatch) =>
    apiClient.patch<ProjectSettings>(`/projects/${projectId}/settings`, body).then((r: { data: ProjectSettings }) => r.data),
};

export const projectSettingsApi = {
  get: (projectId: string) =>
    isMock ? Promise.resolve({ ...mockStore }) : realApi.get(projectId),

  patch: (projectId: string, body: ProjectSettingsPatch) =>
    isMock ? Promise.resolve(applyMockPatch(body)) : realApi.patch(projectId, body),
};
