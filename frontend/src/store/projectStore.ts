import { create } from "zustand";
import { persist } from "zustand/middleware";

interface ProjectState {
  projectId: string | null;
  projectName: string | null;
  setProject: (id: string, name: string) => void;
  clearProject: () => void;
}

export const useProjectStore = create<ProjectState>()(
  persist(
    (set) => ({
      projectId: null,
      projectName: null,
      setProject: (id, name) => set({ projectId: id, projectName: name }),
      clearProject: () => set({ projectId: null, projectName: null }),
    }),
    { name: "project-storage" }
  )
);
