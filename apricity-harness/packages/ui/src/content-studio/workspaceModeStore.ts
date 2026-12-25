import { create } from "zustand";

export type ApricityWorkspaceMode = "coding" | "content-studio";

interface WorkspaceModeState {
  mode: ApricityWorkspaceMode;
  setMode: (mode: ApricityWorkspaceMode) => void;
  openContentStudio: () => void;
  openCoding: () => void;
}

export const useWorkspaceModeStore = create<WorkspaceModeState>((set) => ({
  mode: "coding",
  setMode: (mode) => set({ mode }),
  openContentStudio: () => set({ mode: "content-studio" }),
  openCoding: () => set({ mode: "coding" }),
}));
