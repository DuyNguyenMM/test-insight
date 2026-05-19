import apiClient from "./client";
import type {
  PaginatedResponse,
  PaginatedRunTestCaseGroups,
  RunCompareCategory,
  RunCompareCoverage,
  RunCompareResponse,
  RunCompareSuiteCasesResponse,
  RunCompareSuiteDiffFilter,
  RunCompareSuitesResponse,
  RunFailureGroup,
  RunStatusResponse,
  TestRun,
  TestRunDetail,
} from "@/types";

const realRunsApi = {
  list: (params: { project_id: string; page?: number; limit?: number; environment?: string; branch?: string }) =>
    apiClient.get<PaginatedResponse<TestRun>>("/runs", { params }).then((r) => r.data),

  get: (runId: string) =>
    apiClient.get<TestRunDetail>(`/runs/${runId}`).then((r) => r.data),

  status: (runId: string) =>
    apiClient.get<RunStatusResponse>(`/runs/${runId}/status`).then((r) => r.data),

  listFailureGroups: (runId: string, params?: { suite?: string }) =>
    apiClient
      .get<RunFailureGroup[]>(`/runs/${runId}/failure-groups`, { params: params?.suite ? { suite: params.suite } : undefined })
      .then((r) => r.data),

  listTestCases: (
    runId: string,
    params?: { page?: number; limit?: number; suite?: string; status?: string; search?: string },
  ) =>
    apiClient
      .get<PaginatedRunTestCaseGroups>(`/runs/${runId}/cases`, { params })
      .then((r) => r.data),

  compare: (
    baselineRunId: string,
    targetRunId: string,
    params: {
      category: RunCompareCategory;
      page: number;
      limit: number;
      coverage?: RunCompareCoverage;
    },
  ) =>
    apiClient
      .get<RunCompareResponse>(`/runs/${baselineRunId}/compare`, {
        params: {
          target_run_id: targetRunId,
          category: params.category,
          page: params.page,
          limit: params.limit,
          coverage: params.coverage ?? "all",
        },
      })
      .then((r) => r.data),

  compareSuites: (baselineRunId: string, targetRunId: string) =>
    apiClient
      .get<RunCompareSuitesResponse>(`/runs/${baselineRunId}/compare/suites`, {
        params: { target_run_id: targetRunId },
      })
      .then((r) => r.data),

  compareSuiteCases: (
    baselineRunId: string,
    targetRunId: string,
    params: {
      suite_full_path: string;
      diff_filter?: RunCompareSuiteDiffFilter;
      page: number;
      limit: number;
    },
  ) =>
    apiClient
      .get<RunCompareSuiteCasesResponse>(`/runs/${baselineRunId}/compare/suite-cases`, {
        params: {
          target_run_id: targetRunId,
          suite_full_path: params.suite_full_path,
          diff_filter: params.diff_filter ?? "all",
          page: params.page,
          limit: params.limit,
        },
      })
      .then((r) => r.data),

  upload: (formData: FormData, signal?: AbortSignal) =>
    apiClient.post("/runs/upload", formData, {
      signal,
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    }).then((r) => r.data),

  cancel: (runId: string) =>
    apiClient
      .post<{ run_id: string; status: string }>(`/runs/${runId}/cancel`, {})
      .then((r) => r.data),

  delete: (runId: string) =>
    apiClient.delete(`/runs/${runId}`),

  patch: (runId: string, body: { name: string }) =>
    apiClient.patch<TestRunDetail>(`/runs/${runId}`, body).then((r) => r.data),

  /**
   * Opens a fetch-based SSE stream for live run status.
   * Returns an AbortController so the caller can cancel.
   * Uses fetch (not EventSource) to support the Authorization header.
   */
  streamStatus: (
    runId: string,
    onEvent: (data: RunStatusResponse) => void,
    onDone: () => void,
  ): AbortController => {
    const controller = new AbortController();
    const token = localStorage.getItem("access_token");

    (async () => {
      try {
        const res = await fetch(`/api/runs/${runId}/sse`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) return;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          // SSE events are separated by double newlines
          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";

          for (const part of parts) {
            const line = part.trim();
            if (!line.startsWith("data:")) continue;
            try {
              const payload = JSON.parse(line.slice(5).trim()) as RunStatusResponse;
              onEvent(payload);
              if (
                payload.status === "done" ||
                payload.status === "failed" ||
                payload.status === "cancelled"
              ) {
                reader.cancel();
                onDone();
                return;
              }
            } catch { /* ignore malformed frames */ }
          }
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") onDone(); // unexpected disconnect → caller decides
      }
    })();

    return controller;
  },
};

// Vite replaces import.meta.env at build time — no runtime penalty
const isMock = import.meta.env.VITE_USE_MOCK === "true";

let _mock: typeof realRunsApi | null = null;
async function getMockApi() {
  if (!_mock) _mock = (await import("@/mocks/api")).mockRunsApi as unknown as typeof realRunsApi;
  return _mock;
}

export const runsApi: typeof realRunsApi = isMock
  ? new Proxy({} as typeof realRunsApi, {
      get: (_t, prop) =>
        (...args: unknown[]) =>
          getMockApi().then((m) => (m as any)[prop](...args)),
    })
  : realRunsApi;
