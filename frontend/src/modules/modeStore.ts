import { create } from 'zustand'

export type AppMode = 'home' | 'coding' | 'work' | 'content-studio'

interface ModeState {
  mode: AppMode
  setMode: (mode: AppMode) => void
  goHome: () => void
}

export const useModeStore = create<ModeState>((set) => ({
  mode: 'home',
  setMode: (mode) => set({ mode }),
  goHome: () => set({ mode: 'home' }),
}))
