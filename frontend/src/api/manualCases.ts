import apiClient from "./client";
import type {
  ManualCaseFolder,
  ManualImportPreview,
  ManualImportResult,
  ManualTestCase,
  PaginatedResponse,
} from "@/types";

const base = (projectId: string) => `/projects/${projectId}/manual`;

export const manualCasesApi = {
  listFolders(projectId: string) {
    return apiClient.get<ManualCaseFolder[]>(`${base(projectId)}/folders`).then((r) => r.data);
  },

  createFolder(projectId: string, path: string) {
    return apiClient
      .post<ManualCaseFolder>(`${base(projectId)}/folders`, { path })
      .then((r) => r.data);
  },

  deleteFolder(projectId: string, folderId: string) {
    return apiClient.delete(`${base(projectId)}/folders/${folderId}`);
  },

  listCases(projectId: string, folderId?: string, page = 1, limit = 100) {
    return apiClient
      .get<PaginatedResponse<ManualTestCase>>(`${base(projectId)}/cases`, {
        params: { folder_id: folderId, page, limit },
      })
      .then((r) => r.data);
  },

  createCase(projectId: string, body: ManualTestCaseCreateBody) {
    return apiClient.post<ManualTestCase>(`${base(projectId)}/cases`, body).then((r) => r.data);
  },

  patchCase(projectId: string, caseId: string, body: Partial<ManualTestCaseCreateBody>) {
    return apiClient.patch<ManualTestCase>(`${base(projectId)}/cases/${caseId}`, body).then((r) => r.data);
  },

  deleteCase(projectId: string, caseId: string) {
    return apiClient.delete(`${base(projectId)}/cases/${caseId}`);
  },

  importPreview(projectId: string, file: File) {
    const fd = new FormData();
    fd.append("file", file);
    return apiClient
      .post<ManualImportPreview>(`${base(projectId)}/import/preview`, fd)
      .then((r) => r.data);
  },

  importCases(projectId: string, folderId: string, columnMap: Record<string, string | null>, file: File) {
    const fd = new FormData();
    fd.append("folder_id", folderId);
    fd.append("column_map_json", JSON.stringify(columnMap));
    fd.append("file", file);
    return apiClient.post<ManualImportResult>(`${base(projectId)}/import`, fd).then((r) => r.data);
  },
};

export interface ManualTestCaseCreateBody {
  folder_id: string;
  name: string;
  pre_condition?: string | null;
  test_data?: string | null;
  steps?: string | null;
  expected_result?: string | null;
  priority: "high" | "medium" | "low";
  status: "draft" | "official";
}
