import { API_ORIGIN, request } from '../../services/api/client.js'

export interface ToolCallTrace {
  id: string
  name: string
  summary: string
  status: 'running' | 'success' | 'error'
  startedAt: number
  durationMs?: number
  args?: Record<string, unknown>
  result?: Record<string, unknown>
  error?: string
}

export interface SandboxVersion {
  version: number
  prompt: string
  html: string
  createdAt: string
  auditChecks: Array<{ label: string; ok: boolean; note: string }>
}

export interface DesignBrief {
  title: string
  aesthetic: string
  fontHeading: string
  fontBody: string
  palette: {
    bg: string
    surface: string
    text: string
    muted: string
    accent: string
    border: string
  }
  sections: string[]
}

export interface CodingTask {
  id: string
  title: string
  prompt: string
  workspacePath: string
  summary: string
  steps: string[]
  targetFiles: string[]
  status: 'running' | 'ready' | 'failed'
  designBrief: DesignBrief | null
  versions: SandboxVersion[]
  toolCalls: ToolCallTrace[]
  errorMessage?: string
  createdAt: string
  updatedAt: string
}

const BASE = `${API_ORIGIN}/api/coding`

export const fetchCodingTasks = async (): Promise<CodingTask[]> => {
  const res = await request(`${BASE}/tasks`, { method: 'GET' })
  const data = (await res.json()) as { tasks: CodingTask[] }
  return data.tasks
}

export const fetchCodingTask = async (id: string): Promise<CodingTask> => {
  const res = await request(`${BASE}/tasks/${encodeURIComponent(id)}`, { method: 'GET' })
  const data = (await res.json()) as { task: CodingTask }
  return data.task
}

export const createCodingTask = async (payload: { prompt: string }): Promise<CodingTask> => {
  const res = await request(`${BASE}/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = (await res.json()) as { task: CodingTask }
  return data.task
}

export const iterateCodingTask = async (id: string, prompt: string): Promise<CodingTask> => {
  const res = await request(`${BASE}/tasks/${encodeURIComponent(id)}/iterate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
  })
  const data = (await res.json()) as { task: CodingTask }
  return data.task
}

export const deleteCodingTask = async (id: string): Promise<void> => {
  await request(`${BASE}/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
