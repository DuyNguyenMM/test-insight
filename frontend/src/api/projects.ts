import apiClient from "./client";
import type { PaginatedResponse, Project } from "@/types";

const isMock = import.meta.env.VITE_USE_MOCK === "true";

export type ProjectCreatePayload = {
  name: string;
  description?: string | null;
  slug?: string | null;
};

export const projectsApi = {
  list: (params?: { page?: number; limit?: number }) =>
    apiClient.get<PaginatedResponse<Project>>("/projects", { params }).then((r) => r.data),

  create: (body: ProjectCreatePayload) =>
    apiClient.post<Project>("/projects", body).then((r) => r.data),

  purgeTestData: (projectId: string, confirmation: "DELETE_ALL_TEST_DATA") =>
    isMock
      ? Promise.resolve({ deleted_runs: 0 })
      : apiClient
          .post<{ deleted_runs: number }>(`/projects/${projectId}/purge-test-data`, { confirmation })
          .then((r) => r.data),

  applyRetention: (projectId: string) =>
    isMock
      ? Promise.resolve({ deleted_runs: 0 })
      : apiClient
          .post<{ deleted_runs: number }>(`/projects/${projectId}/maintenance/apply-retention`)
          .then((r) => r.data),
};
