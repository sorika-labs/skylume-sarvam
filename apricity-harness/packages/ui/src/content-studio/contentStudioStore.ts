import { create } from 'zustand'
import {
  createContentProject,
  deleteContentProject,
  fetchCaptionTemplates,
  fetchContentProject,
  fetchContentProjects,
  fetchStudioHealth,
  type CaptionTemplate,
  type ContentProject,
  type CreateProjectPayload,
  type MediaToolsStatus,
} from './contentStudioApi.js'

interface ContentStudioState {
  projects: ContentProject[]
  templates: CaptionTemplate[]
  tools: MediaToolsStatus | null
  activeProjectId: string | null
  loaded: boolean
  loading: boolean
  creating: boolean
  error: string | null
  loadStudio: () => Promise<void>
  selectProject: (id: string | null) => void
  newProject: () => void
  submitProject: (payload: CreateProjectPayload) => Promise<void>
  pollProject: (id: string) => Promise<void>
  removeProject: (id: string) => Promise<void>
}

export const useContentStudioStore = create<ContentStudioState>((set, get) => ({
  projects: [],
  templates: [],
  tools: null,
  activeProjectId: null,
  loaded: false,
  loading: false,
  creating: false,
  error: null,

  loadStudio: async () => {
    if (get().loading) {return}
    set({ loading: true, error: null })
    try {
      const [projects, templates, health] = await Promise.all([
        fetchContentProjects(),
        fetchCaptionTemplates(),
        fetchStudioHealth(),
      ])
      set({
        projects,
        templates,
        tools: health.tools,
        loaded: true,
        loading: false,
      })
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to load Content Studio',
      })
    }
  },

  selectProject: (id) => set({ activeProjectId: id, error: null }),
  newProject: () => set({ activeProjectId: null, error: null }),

  submitProject: async (payload) => {
    set({ creating: true, error: null })
    try {
      const project = await createContentProject(payload)
      set((state) => ({
        projects: [project, ...state.projects.filter((p) => p.id !== project.id)],
        activeProjectId: project.id,
        tools: project.tools,
        creating: false,
      }))
    } catch (err) {
      set({
        creating: false,
        error: err instanceof Error ? err.message : 'Failed to start pipeline',
      })
    }
  },

  pollProject: async (id) => {
    try {
      const updated = await fetchContentProject(id)
      set((state) => ({
        projects: state.projects.map((p) => (p.id === id ? updated : p)),
      }))
    } catch {
      // ignore transient poll hiccups
    }
  },

  removeProject: async (id) => {
    try {
      await deleteContentProject(id)
      set((state) => ({
        projects: state.projects.filter((p) => p.id !== id),
        activeProjectId: state.activeProjectId === id ? null : state.activeProjectId,
      }))
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to delete project',
      })
    }
  },
}))
