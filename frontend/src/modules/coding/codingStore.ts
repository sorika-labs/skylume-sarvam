import { create } from 'zustand'
import {
  createCodingTask,
  deleteCodingTask,
  fetchCodingTask,
  fetchCodingTasks,
  iterateCodingTask,
  saveCodingFile,
  undoCodingTask,
  type CodingTask,
} from './codingApi.js'

interface CodingState {
  tasks: CodingTask[]
  activeTaskId: string | null
  loaded: boolean
  loading: boolean
  creating: boolean
  savingFile: boolean
  error: string | null
  loadTasks: () => Promise<void>
  pollTask: (id: string) => Promise<void>
  selectTask: (id: string | null) => void
  newTask: () => void
  submitTask: (prompt: string) => Promise<void>
  iterateTask: (id: string, prompt: string) => Promise<void>
  updateFile: (id: string, path: string, content: string) => Promise<void>
  undoTask: (id: string, version?: number) => Promise<void>
  removeTask: (id: string) => Promise<void>
}

export const useCodingStore = create<CodingState>((set, get) => ({
  tasks: [],
  activeTaskId: null,
  loaded: false,
  loading: false,
  creating: false,
  savingFile: false,
  error: null,

  loadTasks: async () => {
    if (get().loading) {return}
    set({ loading: true, error: null })
    try {
      const tasks = await fetchCodingTasks()
      set({ tasks, loaded: true, loading: false })
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to load workspaces',
      })
    }
  },

  pollTask: async (id) => {
    try {
      const updated = await fetchCodingTask(id)
      set((state) => ({
        tasks: state.tasks.map((t) => (t.id === id ? updated : t)),
      }))
    } catch {
      // ignore transient poll hiccups
    }
  },

  selectTask: (id) => set({ activeTaskId: id, error: null }),
  newTask: () => set({ activeTaskId: null, error: null }),

  submitTask: async (prompt) => {
    set({ creating: true, error: null })
    try {
      const task = await createCodingTask({ prompt })
      set((state) => ({
        tasks: [task, ...state.tasks.filter((t) => t.id !== task.id)],
        activeTaskId: task.id,
        creating: false,
      }))
    } catch (err) {
      set({
        creating: false,
        error: err instanceof Error ? err.message : 'Failed to create workspace',
      })
    }
  },

  iterateTask: async (id, prompt) => {
    set({ creating: true, error: null })
    try {
      const task = await iterateCodingTask(id, prompt)
      set((state) => ({
        tasks: state.tasks.map((t) => (t.id === id ? task : t)),
        creating: false,
      }))
    } catch (err) {
      set({
        creating: false,
        error: err instanceof Error ? err.message : 'Failed to run agent edit',
      })
    }
  },

  updateFile: async (id, path, content) => {
    set({ savingFile: true, error: null })
    try {
      const task = await saveCodingFile(id, path, content)
      set((state) => ({
        tasks: state.tasks.map((t) => (t.id === id ? task : t)),
        savingFile: false,
      }))
    } catch (err) {
      set({
        savingFile: false,
        error: err instanceof Error ? err.message : 'Failed to save file',
      })
    }
  },

  undoTask: async (id, version) => {
    set({ error: null })
    try {
      const task = await undoCodingTask(id, version)
      set((state) => ({
        tasks: state.tasks.map((t) => (t.id === id ? task : t)),
      }))
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to restore checkpoint',
      })
    }
  },

  removeTask: async (id) => {
    try {
      await deleteCodingTask(id)
      set((state) => ({
        tasks: state.tasks.filter((t) => t.id !== id),
        activeTaskId: state.activeTaskId === id ? null : state.activeTaskId,
      }))
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to delete workspace',
      })
    }
  },
}))
