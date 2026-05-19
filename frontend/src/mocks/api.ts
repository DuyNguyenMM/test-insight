/**
 * Mock API — mirrors the real API surface exactly.
 * Activated when VITE_USE_MOCK=true in the environment.
 * All functions add a small artificial delay to simulate network latency.
 */

import {
  mockRuns, mockRunDetail, mockFailureGroups,
  mockTrendData, mockFlakyTests, mockSuiteHealth,
  mockRunFailureGroups, mockGroupCases,
  generateGroupCases, MOCK_PROJECT_ID,
  mockRunTestCasesAll,
  buildMockRunCompare,
  buildMockCompareSuitesResponse,
  buildMockCompareSuiteCases,
} from "./data";
import type {
  FailedCase, FailureGroup, PaginatedResponse, RunCompareCategory, RunCompareCoverage, RunCompareResponse, RunCompareSuiteDiffFilter, RunFailureGroup, RunStatusResponse,
  PaginatedRunTestCaseGroups, RunTestCaseGroupItem, RunTestCaseItem, RunTestCaseOccurrenceOut, TestRun, TestRunDetail,
} from "@/types";

const delay = (ms = 300) => new Promise((r) => setTimeout(r, ms));

/** Match GET /runs/:id/cases grouping (one row per identity, multiple outcomes). */
function paginateGroupedRunCases(
  flat: RunTestCaseItem[],
  page: number,
  limit: number,
): PaginatedRunTestCaseGroups {
  const byKey = new Map<string, RunTestCaseItem[]>();
  for (const r of flat) {
    const k = `${r.suite_full_path}\0${r.name}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k)!.push(r);
  }
  const groups: RunTestCaseGroupItem[] = [...byKey.values()].map((outcomes) => {
    const first = outcomes[0]!;
    const occ: RunTestCaseOccurrenceOut[] = outcomes.map((o, i) => ({
      ...o,
      occurrence_index: i,
      occurrence_kind:
        i === 0 ? null : i === 1 ? "RETRY" : "DUPLICATED",
    }));
    return {
      test_case_identity_id: `mock-${first.suite_full_path}-${first.name}`.replace(/\s+/g, "-"),
      suite_name: first.suite_name,
      suite_full_path: first.suite_full_path,
      name: first.name,
      outcomes: occ,
    };
  });
  groups.sort(
    (a, b) =>
      a.suite_full_path.localeCompare(b.suite_full_path) || a.name.localeCompare(b.name),
  );
  const total = groups.length;
  const total_outcomes = flat.length;
  const items = groups.slice((page - 1) * limit, page * limit);
  return { items, total, total_outcomes, page, limit };
}

// ── Runs ──────────────────────────────────────────────────────────────────────

export const mockRunsApi = {
  list: async (params: {
    project_id?: string; page?: number; limit?: number;
    environment?: string; branch?: string;
  }): Promise<PaginatedResponse<TestRun>> => {
    await delay();
    let items = [...mockRuns];
    if (params.environment) items = items.filter((r) => r.environment === params.environment);
    if (params.branch) items = items.filter((r) => r.branch === params.branch);
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const paginated = items.slice((page - 1) * limit, page * limit);
    return { items: paginated, total: items.length, page, limit };
  },

  get: async (runId: string): Promise<TestRunDetail> => {
    await delay(400);
    const run = mockRuns.find((r) => r.id === runId);
    if (!run) return mockRunDetail;
    const groups = mockRunFailureGroups[runId] ?? mockRunFailureGroups["r01"] ?? [];
    return {
      ...mockRunDetail,
      ...run,
      progress_pct: run.status === "done" ? 100 : 45,
      error_detail: run.status === "failed" ? (run as any).error_detail ?? null : null,
      top_failure_groups: groups.map((g) => ({
        id: g.group_id,
        sample_message: g.sample_message,
        classification: g.classification,
        priority: g.priority,
        count: g.count,
      })),
    };
  },

  getRunGroups: async (runId: string) => {
    await delay(300);
    return mockRunFailureGroups[runId] ?? mockRunFailureGroups["r01"] ?? [];
  },

  listFailureGroups: async (runId: string, params?: { suite?: string }): Promise<RunFailureGroup[]> => {
    await delay(300);
    const raw = mockRunFailureGroups[runId] ?? mockRunFailureGroups["r01"] ?? [];
    const rows: RunFailureGroup[] = raw.map((g) => ({
      id: g.group_id,
      sample_message: g.sample_message,
      classification: g.classification,
      priority: g.priority,
      count: g.count,
      is_new: g.is_new,
      affected_suites: g.affected_suites,
    }));
    if (!params?.suite) return rows;
    return rows
      .filter((g) => g.affected_suites.includes(params.suite!))
      .map((g) => {
        const suiteShare = Math.max(1, g.affected_suites.length);
        return {
          ...g,
          affected_suites: [params.suite!],
          count: Math.max(1, Math.ceil(g.count / suiteShare)),
        };
      });
  },

  listTestCases: async (
    runId: string,
    params?: { page?: number; limit?: number; suite?: string; status?: string; search?: string },
  ): Promise<PaginatedRunTestCaseGroups> => {
    await delay(220);
    let rows = [...mockRunTestCasesAll];
    if (params?.suite) rows = rows.filter((r) => r.suite_name === params.suite);
    if (params?.status) rows = rows.filter((r) => r.status === params.status);
    if (params?.search?.trim()) {
      const q = params.search.toLowerCase();
      rows = rows.filter((r) => r.name.toLowerCase().includes(q));
    }
    const page = params?.page ?? 1;
    const limit = params?.limit ?? 50;
    void runId;
    return paginateGroupedRunCases(rows, page, limit);
  },

  compare: async (
    baselineRunId: string,
    targetRunId: string,
    params: { category: RunCompareCategory; page: number; limit: number; coverage?: RunCompareCoverage },
  ): Promise<RunCompareResponse> => {
    await delay(400);
    return buildMockRunCompare(targetRunId, baselineRunId, params);
  },

  compareSuites: async (baselineRunId: string, targetRunId: string) => {
    await delay(380);
    return buildMockCompareSuitesResponse(targetRunId, baselineRunId);
  },

  compareSuiteCases: async (
    _baselineRunId: string,
    _targetRunId: string,
    params: {
      suite_full_path: string;
      diff_filter?: RunCompareSuiteDiffFilter;
      page: number;
      limit: number;
    },
  ) => {
    await delay(280);
    return buildMockCompareSuiteCases(
      params.suite_full_path,
      params.diff_filter ?? "all",
      params.page,
      params.limit,
    );
  },

  getGroupCases: async (
    groupId: string,
    params: { page?: number; limit?: number; search?: string } = {}
  ) => {
    await delay(250);
    const page  = params.page  ?? 1;
    const limit = params.limit ?? 25;

    // Find group meta to know the real total count + suite info
    const allRunGroups = Object.values(mockRunFailureGroups).flat();
    const groupMeta    = allRunGroups.find((g) => g.group_id === groupId);
    const seedCases    = mockGroupCases[groupId] ?? [];
    const total        = groupMeta?.count ?? seedCases.length;
    const suite        = groupMeta?.affected_suites[0] ?? "Unknown Suite";
    const suitePath    = `Regression.${suite.replace(/ /g, "")}`;
    const sampleMsg    = groupMeta?.sample_message ?? "";

    let all = generateGroupCases(groupId, total, suite, suitePath, sampleMsg, seedCases);

    if (params.search) {
      const q = params.search.toLowerCase();
      all = all.filter((c) => c.name.toLowerCase().includes(q) || c.suite.toLowerCase().includes(q));
    }

    const paginated = all.slice((page - 1) * limit, page * limit);
    return { items: paginated, total: all.length, page, limit };
  },

  status: async (runId: string): Promise<RunStatusResponse> => {
    await delay(150);
    const run = mockRuns.find((r) => r.id === runId) ?? mockRuns[0];
    return {
      run_id: run.id,
      status: run.status,
      progress_pct: run.status === "done" ? 100 : run.status === "processing" ? 45 : 0,
      message: null,
      total: run.total, passed: run.passed, failed: run.failed, skipped: run.skipped,
    };
  },

  upload: async (_formData: FormData, signal?: AbortSignal) => {
    await delay(800);
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    // In mock mode always land on the richest pre-loaded run so the UI has content to display
    return { run_id: "r01", job_id: "mock-job", status: "pending", message: "Mock upload accepted." };
  },

  cancel: async (runId: string) => {
    await delay(150);
    return { run_id: runId, status: "cancelled" };
  },

  delete: async (_runId: string) => {
    await delay(200);
  },

  patch: async (runId: string, body: { name: string }): Promise<TestRunDetail> => {
    await delay(200);
    const run = mockRuns.find((r) => r.id === runId);
    if (run) {
      run.name = body.name;
    }
    return mockRunsApi.get(runId);
  },
};

// ── Failure Groups ─────────────────────────────────────────────────────────────

export const mockFailureGroupsApi = {
  list: async (params: {
    project_id?: string; priority?: string; classification?: string;
    status?: string; sort_by?: string; page?: number; limit?: number;
  }): Promise<PaginatedResponse<FailureGroup>> => {
    await delay();
    let items = [...mockFailureGroups];
    if (params.priority) items = items.filter((g) => g.priority === params.priority);
    if (params.classification) items = items.filter((g) => g.classification === params.classification);
    if (params.status) items = items.filter((g) => g.status === params.status);
    const page = params.page ?? 1;
    const limit = params.limit ?? 50;
    const paginated = items.slice((page - 1) * limit, page * limit);
    return { items: paginated, total: items.length, page, limit };
  },

  get: async (groupId: string): Promise<FailureGroup> => {
    await delay(300);
    return mockFailureGroups.find((g) => g.id === groupId) ?? mockFailureGroups[0];
  },

  patch: async (groupId: string, data: Partial<FailureGroup>): Promise<FailureGroup> => {
    await delay(200);
    const group = mockFailureGroups.find((g) => g.id === groupId) ?? mockFailureGroups[0];
    return { ...group, ...data };
  },

  listCases: async (
    groupId: string,
    params: { run_id?: string; suite?: string; page?: number; limit?: number; search?: string },
  ): Promise<PaginatedResponse<FailedCase>> => {
    await delay(250);
    const page = params.page ?? 1;
    const limit = params.limit ?? 25;
    const allRunGroups = Object.values(mockRunFailureGroups).flat();
    const groupMeta = allRunGroups.find((g) => g.group_id === groupId);
    const seedCases = mockGroupCases[groupId] ?? [];
    const total = groupMeta?.count ?? seedCases.length;
    const suite = groupMeta?.affected_suites[0] ?? "Unknown Suite";
    const suitePath = `Regression.${suite.replace(/ /g, "")}`;
    const sampleMsg = groupMeta?.sample_message ?? "";

    let all = generateGroupCases(groupId, total, suite, suitePath, sampleMsg, seedCases);
    if (params.suite) {
      all = all.filter((c) => c.suite === params.suite);
    }
    if (params.search) {
      const q = params.search.toLowerCase();
      all = all.filter((c) => c.name.toLowerCase().includes(q) || c.suite.toLowerCase().includes(q));
    }
    const paginated = all.slice((page - 1) * limit, page * limit);
    return { items: paginated, total: all.length, page, limit };
  },
};

// ── Trends ────────────────────────────────────────────────────────────────────

export const mockTrendsApi = {
  passRate: async () => {
    await delay(400);
    return mockTrendData;
  },
  suiteHealth: async () => {
    await delay(400);
    return mockSuiteHealth;
  },
  flaky: async (_projectId?: string, params?: { min_runs?: number; search?: string }) => {
    await delay(300);
    let rows = [...mockFlakyTests];
    if (params?.search) {
      const q = params.search.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.test_name.toLowerCase().includes(q) || r.suite_full_path.toLowerCase().includes(q),
      );
    }
    if (params?.min_runs != null) {
      rows = rows.filter((r) => r.total_runs >= params.min_runs!);
    }
    return rows;
  },
  flakyHistory: async (identityId: string, params: { project_id: string; limit?: number }) => {
    await delay(220);
    const limit = Math.min(params?.limit ?? 24, 48);
    const out: Array<{
      run_id: string;
      run_created_at: string;
      status: string;
      duration_sec: number;
    }> = [];
    for (let i = 0; i < limit; i++) {
      const r = Math.random();
      const status = r > 0.52 ? "PASS" : r > 0.12 ? "FAIL" : "SKIP";
      const d = new Date(Date.now() - i * 36 * 3600 * 1000);
      out.push({
        run_id: `mock-run-${identityId.replace(/[^a-z0-9]/gi, "").slice(0, 6)}-${i}`,
        run_created_at: d.toISOString(),
        status,
        duration_sec: Math.round((5 + Math.random() * 35) * 10) / 10,
      });
    }
    return out;
  },
};

// ── Auth ──────────────────────────────────────────────────────────────────────

export const mockAuthApi = {
  login: async (_username: string, _password: string) => {
    await delay(500);
    return {
      access_token: "mock-jwt-token",
      token_type: "bearer",
    };
  },
  me: async () => {
    await delay(200);
    return {
      id: "mock-user-001",
      username: "qa_lead",
      email: "qa@company.com",
      display_name: "QA Lead",
      role: "admin",
      auth_provider: "local",
    };
  },
};

export { MOCK_PROJECT_ID };
