export interface Project {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  is_archived: boolean;
  created_at: string;
}

/** GET /projects/:id/settings — secrets are never returned, only *_configured flags */
export interface ProjectSettings {
  insight_api_key_configured: boolean;
  github: {
    enabled: boolean;
    pat_configured: boolean;
    default_org: string;
    webhook_secret_configured: boolean;
  };
  gitlab: {
    enabled: boolean;
    token_configured: boolean;
    base_url: string;
  };
  repository: {
    provider: string;
    clone_url: string;
    default_branch: string;
  };
  ci: {
    provider: string;
    artifact_glob: string;
    webhook_secret_configured: boolean;
    jenkins_base_url: string;
    generic_webhook_path: string;
  };
  timeouts: {
    upload_seconds: number;
    ingest_seconds: number;
    sse_idle_seconds: number;
  };
  retention: {
    enabled: boolean;
    delete_runs_after_days: number;
  };
  can_edit: boolean;
  can_purge_data: boolean;
}

/** PATCH body — send only fields to update */
export interface ProjectSettingsPatch {
  insight_api_key?: string | null;
  clear_insight_api_key?: boolean;
  github?: {
    enabled?: boolean;
    pat?: string | null;
    clear_pat?: boolean;
    default_org?: string | null;
    webhook_secret?: string | null;
    clear_webhook_secret?: boolean;
  };
  gitlab?: {
    enabled?: boolean;
    token?: string | null;
    clear_token?: boolean;
    base_url?: string | null;
  };
  repository?: {
    provider?: string | null;
    clone_url?: string | null;
    default_branch?: string | null;
  };
  ci?: {
    provider?: string | null;
    artifact_glob?: string | null;
    webhook_secret?: string | null;
    clear_webhook_secret?: boolean;
    jenkins_base_url?: string | null;
    generic_webhook_path?: string | null;
  };
  timeouts?: {
    upload_seconds?: number | null;
    ingest_seconds?: number | null;
    sse_idle_seconds?: number | null;
  };
  retention?: {
    enabled?: boolean | null;
    delete_runs_after_days?: number | null;
  };
}

export interface User {
  id: string;
  username: string | null;
  email: string;
  display_name: string | null;
  role: string;
  auth_provider: string;
}

/** Who uploaded the test report (from `uploaded_by`). */
export interface RunUploader {
  id: string;
  display_name: string | null;
  email: string | null;
  username: string | null;
}

export interface TestRun {
  id: string;
  /** Owning project; used to guard run detail when switching workspace */
  project_id?: string;
  name: string | null;
  branch: string | null;
  environment: string | null;
  triggered_by: string | null;
  report_format: string;
  status: "pending" | "processing" | "done" | "failed" | "cancelled";
  created_at: string;
  processing_started_at?: string | null;
  completed_at?: string | null;
  /** Live ingest step label (SSE); not persisted on GET after reload in some cases */
  phase?: string | null;
  tests_processed?: number | null;
  tests_total?: number | null;
  total: number | null;
  passed: number | null;
  failed: number | null;
  skipped: number | null;
  duration_sec: number | null;
  pass_rate: number | null;
  progress_pct?: number;
  error_detail?: string | null;
  uploader?: RunUploader | null;
}

export interface TestRunDetail extends TestRun {
  git_commit: string | null;
  error_detail: string | null;
  progress_pct: number;
  suites: TestSuite[];
  top_failure_groups: TopFailureGroup[];
  /** "file" = multipart/XML upload; "api" = report submitted via API body */
  source_upload_method: "file" | "api";
  source_original_filename: string | null;
  source_file_size_bytes: number | null;
  source_file_checksum: string | null;
}

export interface TestSuite {
  id: string;
  name: string;
  full_path: string;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  duration_sec: number | null;
  pass_rate: number | null;
}

export interface TopFailureGroup {
  id: string;
  sample_message: string;
  classification: string | null;
  priority: string;
  count: number;
}

export interface FailureGroup {
  id: string;
  signature_hash: string;
  sample_message: string;
  classification: string | null;
  priority: string;
  priority_score: number;
  status: string;
  ai_summary: string | null;
  fix_suggestion: string | null;
  sample_stack: string | null;
  total_occurrences: number;
  affected_runs_count: number;
  affected_suites_count: number;
  first_seen_at: string;
  last_seen_at: string;
  notes: string | null;
  tickets: FailureGroupTicket[];
  tags: FailureGroupTag[];
}

export interface FailureGroupTicket {
  id: string;
  ticket_key: string;
  ticket_url: string | null;
  ticket_type: string;
}

export interface FailureGroupTag {
  tag_id: string;
  tag: { name: string; color: string };
}

export interface RunFailureGroup {
  id: string;
  sample_message: string;
  classification: string | null;
  priority: string;
  count: number;
  is_new: boolean;
  affected_suites: string[];
}

export interface FailedCase {
  id: string;
  name: string;
  suite: string;
  suite_full_path: string;
  duration_sec: number | null;
  is_new: boolean | null;
  prev_status: string | null;
}

/** Row from GET /runs/{id}/cases — every test outcome in a run */
export interface RunTestCaseItem {
  id: string;
  name: string;
  status: string;
  duration_sec: number | null;
  suite_name: string;
  suite_full_path: string;
  message: string | null;
}

/** One stored outcome inside a grouped test (All tests panel). */
export interface RunTestCaseOccurrenceOut {
  id: string;
  name: string;
  status: string;
  duration_sec: number | null;
  suite_name: string;
  suite_full_path: string;
  message: string | null;
  occurrence_index: number;
  occurrence_kind: "RETRY" | "DUPLICATED" | null;
}

/** Logical test (identity) with one or more outcomes (retries / duplicates). */
export interface RunTestCaseGroupItem {
  test_case_identity_id: string;
  suite_name: string;
  suite_full_path: string;
  name: string;
  outcomes: RunTestCaseOccurrenceOut[];
}

/** GET /runs/{id}/cases — paginated by group; total_outcomes is raw row count. */
export interface PaginatedRunTestCaseGroups {
  items: RunTestCaseGroupItem[];
  total: number;
  total_outcomes: number;
  page: number;
  limit: number;
}

export interface RunStatusResponse {
  run_id: string;
  status: string;
  progress_pct: number;
  message: string | null;
  phase?: string | null;
  processing_started_at?: string | null;
  completed_at?: string | null;
  tests_processed?: number | null;
  tests_total?: number | null;
  total: number | null;
  passed: number | null;
  failed: number | null;
  skipped: number | null;
}

export interface RunCompareRunRef {
  id: string;
  name: string | null;
  created_at: string;
  failed: number | null;
  uploader?: RunUploader | null;
}

export interface RunCompareCaseRow {
  identity_id: string;
  suite_full_path: string;
  test_name: string;
  baseline_status: string | null;
  current_status: string | null;
  baseline_message: string | null;
  current_message: string | null;
  message_changed: boolean;
}

export type RunCompareCategory = "still_failing" | "fixed" | "new_failures" | "missing_in_current";

/** Sub-slice within the selected compare category (matches overlap summary cards). */
export type RunCompareCoverage =
  | "all"
  | "in_both"
  | "baseline_only"
  | "target_only"
  | "nf_regression"
  | "nf_target_only";

export interface RunCompareSummary {
  still_failing: number;
  fixed: number;
  new_failures: number;
  missing_in_current: number;
  /** Split of new_failures — present on API v2 compare summary */
  new_failures_regression?: number;
  new_failures_only_in_target?: number;
  cases_in_both?: number;
  cases_only_in_baseline?: number;
  cases_only_in_target?: number;
  total_baseline_cases?: number;
  total_target_cases?: number;
}

export interface RunCompareResponse {
  baseline_run: RunCompareRunRef;
  current_run: RunCompareRunRef;
  summary: RunCompareSummary;
  category: RunCompareCategory;
  page: number;
  limit: number;
  items: RunCompareCaseRow[];
  /** Total rows after coverage filter (for pagination). */
  items_total: number;
}

/** Pass/fail/skip counts for one run within a suite. */
export interface RunCompareSuiteSideCounts {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
}

export type RunCompareSuiteDiffFilter =
  | "all"
  | "baseline_only"
  | "target_only"
  | "new_failed"
  | "fixed";

export interface RunCompareSuiteSummary {
  suite_full_path: string;
  baseline: RunCompareSuiteSideCounts;
  target: RunCompareSuiteSideCounts;
  baseline_only: number;
  target_only: number;
  new_failed: number;
  fixed: number;
  /** Failing in both runs (same identity). */
  still_failing: number;
  /** Failed in baseline, absent from target report. */
  missing_in_target: number;
}

export interface RunCompareSuitesResponse {
  baseline_run: RunCompareRunRef;
  current_run: RunCompareRunRef;
  summary: RunCompareSummary;
  suites: RunCompareSuiteSummary[];
}

export interface RunCompareSuiteCasesResponse {
  suite_full_path: string;
  diff_filter: RunCompareSuiteDiffFilter;
  page: number;
  limit: number;
  items: RunCompareCaseRow[];
  items_total: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

/** Manual test case folders (GET /projects/:id/manual/folders) */
export interface ManualCaseFolder {
  id: string;
  project_id: string;
  path: string;
  case_count: number;
}

/** Manual test case (GET /projects/:id/manual/cases) */
export interface ManualTestCase {
  id: string;
  project_id: string;
  folder_id: string;
  name: string;
  pre_condition: string | null;
  test_data: string | null;
  steps: string | null;
  expected_result: string | null;
  priority: string;
  status: string;
  created_by: string | null;
}

export interface ManualImportPreview {
  headers: string[];
  sample_rows: Record<string, string | null>[];
}

export interface ManualImportResult {
  created_count: number;
  skipped_count: number;
  errors: string[];
}

/** Row from GET /trends/flaky */
export interface FlakyTestIdentity {
  id: string;
  suite_full_path: string;
  test_name: string;
  total_runs: number;
  total_failures: number;
  total_passes: number;
  fail_rate: number;
  last_seen_at?: string | null;
  flakiness_score?: number | null;
}

/** Row from GET /trends/flaky/{id}/history */
export interface FlakyRunHistoryPoint {
  run_id: string;
  run_created_at: string;
  status: string;
  duration_sec: number | null;
}
