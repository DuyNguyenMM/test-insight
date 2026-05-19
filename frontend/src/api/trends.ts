import apiClient from "./client";

const realTrendsApi = {
  passRate: (projectId: string, lastNRuns = 20) =>
    apiClient.get(`/trends/pass-rate`, { params: { project_id: projectId, last_n_runs: lastNRuns } }).then((r) => r.data),

  suiteHealth: (projectId: string) =>
    apiClient.get(`/trends/suite-health`, { params: { project_id: projectId } }).then((r) => r.data),

  flaky: (projectId: string, params?: { min_runs?: number; search?: string }) =>
    apiClient
      .get(`/trends/flaky`, { params: { project_id: projectId, ...params } })
      .then((r) => r.data),

  flakyHistory: (identityId: string, params: { project_id: string; limit?: number }) =>
    apiClient
      .get(`/trends/flaky/${identityId}/history`, { params })
      .then((r) => r.data),
};

const isMock = import.meta.env.VITE_USE_MOCK === "true";

let _mock: typeof realTrendsApi | null = null;
async function getMockApi() {
  if (!_mock) _mock = (await import("@/mocks/api")).mockTrendsApi as unknown as typeof realTrendsApi;
  return _mock;
}

export const trendsApi: typeof realTrendsApi = isMock
  ? new Proxy({} as typeof realTrendsApi, {
      get: (_t, prop) =>
        (...args: unknown[]) =>
          getMockApi().then((m) => (m as any)[prop](...args)),
    })
  : realTrendsApi;
