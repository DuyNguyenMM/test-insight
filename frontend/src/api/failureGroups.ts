import apiClient from "./client";
import type { FailedCase, FailureGroup, PaginatedResponse } from "@/types";

const realFailureGroupsApi = {
  list: (params: {
    project_id: string; priority?: string; classification?: string;
    status?: string; sort_by?: string; page?: number; limit?: number;
  }) =>
    apiClient.get<PaginatedResponse<FailureGroup>>("/failure-groups", { params }).then((r) => r.data),

  get: (groupId: string) =>
    apiClient.get<FailureGroup>(`/failure-groups/${groupId}`).then((r) => r.data),

  patch: (groupId: string, data: Partial<Pick<FailureGroup, "notes" | "priority" | "status">>) =>
    apiClient.patch<FailureGroup>(`/failure-groups/${groupId}`, data).then((r) => r.data),

  listCases: (groupId: string, params: { run_id?: string; suite?: string; page?: number; limit?: number; search?: string }) =>
    apiClient.get<PaginatedResponse<FailedCase>>(`/failure-groups/${groupId}/cases`, { params }).then((r) => r.data),
};

const isMock = import.meta.env.VITE_USE_MOCK === "true";

let _mock: typeof realFailureGroupsApi | null = null;
async function getMockApi() {
  if (!_mock) _mock = (await import("@/mocks/api")).mockFailureGroupsApi as unknown as typeof realFailureGroupsApi;
  return _mock;
}

export const failureGroupsApi: typeof realFailureGroupsApi = isMock
  ? new Proxy({} as typeof realFailureGroupsApi, {
      get: (_t, prop) =>
        (...args: unknown[]) =>
          getMockApi().then((m) => (m as any)[prop](...args)),
    })
  : realFailureGroupsApi;
