import { API_ORIGIN, request } from '../../services/api/client.js'

export interface CodingTask {
  id: string
  title: string
  prompt: string
  workspacePath: string
  summary: string
  steps: string[]
  targetFiles: string[]
  status: 'planned' | 'awaiting_harness'
  createdAt: string
}

const BASE = `${API_ORIGIN}/api/coding`

export const fetchCodingTasks = async (): Promise<CodingTask[]> => {
  const res = await request(`${BASE}/tasks`, { method: 'GET' })
  const data = (await res.json()) as { tasks: CodingTask[] }
  return data.tasks
}

export const createCodingTask = async (payload: {
  prompt: string
  workspacePath?: string
}): Promise<CodingTask> => {
  const res = await request(`${BASE}/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = (await res.json()) as { task: CodingTask }
  return data.task
}

export const deleteCodingTask = async (id: string): Promise<void> => {
  await request(`${BASE}/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
