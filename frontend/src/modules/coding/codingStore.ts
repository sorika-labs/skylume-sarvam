import { create } from 'zustand'
import {
  createCodingTask,
  deleteCodingTask,
  fetchCodingTasks,
  type CodingTask,
} from './codingApi.js'

interface CodingState {
  tasks: CodingTask[]
  activeTaskId: string | null
  loaded: boolean
  loading: boolean
  creating: boolean
  error: string | null
  loadTasks: () => Promise<void>
  selectTask: (id: string | null) => void
  newTask: () => void
  submitTask: (prompt: string, workspacePath: string) => Promise<void>
  removeTask: (id: string) => Promise<void>
}

export const useCodingStore = create<CodingState>((set, get) => ({
  tasks: [],
  activeTaskId: null,
  loaded: false,
  loading: false,
  creating: false,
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
        error: err instanceof Error ? err.message : 'Failed to load coding tasks',
      })
    }
  },

  selectTask: (id) => set({ activeTaskId: id, error: null }),
  newTask: () => set({ activeTaskId: null, error: null }),

  submitTask: async (prompt, workspacePath) => {
    set({ creating: true, error: null })
    try {
      const task = await createCodingTask({ prompt, workspacePath })
      set((state) => ({
        tasks: [task, ...state.tasks],
        activeTaskId: task.id,
        creating: false,
      }))
    } catch (err) {
      set({
        creating: false,
        error: err instanceof Error ? err.message : 'Failed to create task',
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
        error: err instanceof Error ? err.message : 'Failed to delete task',
      })
    }
  },
}))
