export const CONTENT_STUDIO_API_ORIGIN = (
  import.meta.env?.VITE_APRICITY_API_ORIGIN?.trim() || ''
).replace(/\/+$/, '')

async function request(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, init)
  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const data = (await res.json()) as { error?: { message?: string } | string; message?: string }
      if (typeof data.error === 'string') {
        message = data.error
      } else if (data.error?.message) {
        message = data.error.message
      } else if (data.message) {
        message = data.message
      }
    } catch {
      // keep fallback HTTP error message
    }
    throw new Error(message)
  }
  return res
}

export type CaptionTemplateId =
  | 'minimal_glass'
  | 'warm_podcast'
  | 'editorial_highlight'
  | 'soft_focus'
  | 'soft_glow'
  | 'cinema_stack'
  | 'raj_serif_glow'
  | 'editorial_kinetic'

export interface CaptionTemplate {
  id: CaptionTemplateId
  name: string
  tagline: string
  fontFamily: string
  fontSizePx: number
  textColor: string
  accentColor: string
  bgColor: string
  pillRadius: number
  maxWordsPerLine: number
  position: 'bottom' | 'middle'
  animation:
    | 'fade'
    | 'karaoke'
    | 'highlight'
    | 'lift'
    | 'glow'
    | 'cinema_stack'
    | 'raj_serif_glow'
    | 'editorial_kinetic'
  glow?: boolean
  recommended?: boolean
  sampleLine: string
  sampleEmphasis: string
}

export interface MediaToolsStatus {
  ffmpeg: boolean
  ffprobe: boolean
  ytdlp: boolean
}

export interface TimedWord {
  text: string
  startSec: number
  endSec: number
}

export interface TimedCue {
  id: string
  startSec: number
  endSec: number
  startLabel: string
  endLabel: string
  text: string
  emphasis: string
  overlayType: 'caption' | 'hook' | 'stat' | 'callout'
  note: string
  words?: TimedWord[]
}

export interface PipelineStage {
  id: string
  label: string
  detail: string
  status: 'queued' | 'running' | 'completed' | 'ready' | 'engine_pending' | 'failed'
}

export interface PipelineLogEntry {
  ts: string
  message: string
}

export interface RangeDownloadSpec {
  startSec: number
  endSec: number
  durationSec: number
  startLabel: string
  endLabel: string
  commandPreview: string
}

export type FramingMode = 'auto' | 'track' | 'split' | 'center'

export interface InspectedVideoMeta {
  title: string
  durationSec: number | null
  thumbnailUrl: string | null
  uploader: string | null
  chapters: Array<{ title: string; startSec: number; endSec: number }>
}

export interface ContentProject {
  id: string
  title: string
  jobStatus: 'running' | 'completed' | 'failed'
  progressPct: number
  currentStepLabel: string
  errorMessage: string | null
  startedAt: string
  completedAt: string | null
  logs: PipelineLogEntry[]
  sourceUrl: string
  sourceType: 'youtube' | 'upload'
  uploadedFilename?: string
  uploadedSizeBytes?: number
  startSec: number
  endSec: number
  durationSec: number
  startLabel: string
  endLabel: string
  clipCount: number
  targetLanguage: string
  aspectRatio: '9:16' | '16:9' | '1:1'
  framingMode: FramingMode
  resolvedFraming?: 'track' | 'split' | 'center'
  captionSource: 'youtube_captions' | 'local_asr'
  templateId: CaptionTemplateId
  template: CaptionTemplate
  captionsEnabled: boolean
  dubbingEnabled: boolean
  instructions: string
  rangeSpec: RangeDownloadSpec | null
  tools: MediaToolsStatus
  stages: PipelineStage[]
  cues: TimedCue[]
  hookIdeas: string[]
  rawTranscriptCount: number
  mediaUrl: string | null
  srtUrl: string | null
  createdAt: string
}

export interface DemoClipInfo {
  id: string
  label: string
  description: string
  url: string
  defaultLanguage: string
  defaultTemplateId: CaptionTemplateId
  durationSec: number
}

export interface CreateProjectPayload {
  title?: string
  sourceUrl?: string
  sourceType: 'youtube' | 'upload'
  demoClipId?: string
  uploadedFilename?: string
  uploadedSizeBytes?: number
  startTime: string
  endTime: string
  clipCount: number
  targetLanguage: string
  aspectRatio: '9:16' | '16:9' | '1:1'
  framingMode: FramingMode
  templateId: CaptionTemplateId
  captionsEnabled: boolean
  dubbingEnabled: boolean
  speakerGender?: 'auto' | 'male' | 'female'
  transcriptText?: string
  instructions?: string
}

const BASE = `${CONTENT_STUDIO_API_ORIGIN}/api/content-studio`

export const fetchStudioHealth = async (): Promise<{ tools: MediaToolsStatus }> => {
  const res = await request(`${BASE}/health`, { method: 'GET' })
  return (await res.json()) as { tools: MediaToolsStatus }
}

export const fetchCaptionTemplates = async (): Promise<CaptionTemplate[]> => {
  const res = await request(`${BASE}/templates`, { method: 'GET' })
  const data = (await res.json()) as { templates: CaptionTemplate[] }
  return data.templates
}

export const fetchStudioDemos = async (): Promise<DemoClipInfo[]> => {
  const res = await request(`${BASE}/demos`, { method: 'GET' })
  const data = (await res.json()) as { demos: DemoClipInfo[] }
  return Array.isArray(data.demos) ? data.demos : []
}

export const inspectYouTubeMeta = async (url: string): Promise<InspectedVideoMeta> => {
  const res = await request(`${BASE}/inspect-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  })
  return (await res.json()) as InspectedVideoMeta
}

export const uploadStudioMedia = async (
  file: File
): Promise<{ uploadedFilename: string; originalName: string; sizeBytes: number }> => {
  const form = new FormData()
  form.append('file', file)
  const res = await request(`${BASE}/upload`, {
    method: 'POST',
    body: form,
  })
  return (await res.json()) as {
    uploadedFilename: string
    originalName: string
    sizeBytes: number
  }
}

export const fetchContentProjects = async (): Promise<ContentProject[]> => {
  const res = await request(`${BASE}/projects`, { method: 'GET' })
  const data = (await res.json()) as { projects: ContentProject[] }
  return data.projects
}

export const fetchContentProject = async (id: string): Promise<ContentProject> => {
  const res = await request(`${BASE}/projects/${encodeURIComponent(id)}`, { method: 'GET' })
  const data = (await res.json()) as { project: ContentProject }
  return data.project
}

export const createContentProject = async (
  payload: CreateProjectPayload
): Promise<ContentProject> => {
  const res = await request(`${BASE}/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = (await res.json()) as { project: ContentProject }
  return data.project
}

export const deleteContentProject = async (id: string): Promise<void> => {
  await request(`${BASE}/projects/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
