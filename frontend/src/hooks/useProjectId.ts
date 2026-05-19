import { MOCK_PROJECT_ID } from "@/mocks/data";
import { useProjectStore } from "@/store/projectStore";

const isMock = import.meta.env.VITE_USE_MOCK === "true";

/**
 * Returns the active project ID.
 * In mock mode, always returns the mock project ID.
 * In real mode, reads from the persisted project store (set via the Sidebar selector).
 */
export function useProjectId(): string {
  const projectId = useProjectStore((s) => s.projectId);
  if (isMock) return MOCK_PROJECT_ID;
  return projectId ?? "";
}
