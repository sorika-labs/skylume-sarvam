import { CONTENT_STUDIO_API_ORIGIN } from './contentStudioApi.js'

export type LaunchTemplateId =
  | 'mono-cinema'
  | 'aurora-saas'
  | 'void-kinetic'
  | 'swiss-editorial'

export type LaunchBgmId =
  | 'mono-ambient'
  | 'aurora-synth'
  | 'void-idm'
  | 'swiss-groove'
  | 'none'

export interface LaunchTemplateMeta {
  id: LaunchTemplateId
  name: string
  durationSec: number
  fps: number
  defaultBgmId: LaunchBgmId
  defaultVoiceEnabled: boolean
  accentColor: string
  secondaryColor: string
  surface: string
  mood: string
}

export interface LaunchBgmOption {
  id: LaunchBgmId
  label: string
}

export interface LaunchVoiceOption {
  id: string
  label: string
  lang: 'en-IN' | 'hi-IN'
}

export interface LaunchVideoScene {
  id: string
  headline: string
  accentWord?: string
  subline?: string
  mediaUrl?: string
  mediaKind?: 'image' | 'video'
  voLine?: string
}

export interface LaunchVideoSpec {
  templateId: LaunchTemplateId
  aspect: '16:9' | '9:16'
  brandName: string
  domain: string
  logoMarkUrl?: string
  accentColor: string
  secondaryColor: string
  tagline: string
  scenes: LaunchVideoScene[]
  bgmId: LaunchBgmId
  voice: {
    enabled: boolean
    model: 'bulbul:v4-flash'
    speaker: string
    lang: 'en-IN' | 'hi-IN'
  }
}

export interface LaunchVideoJob {
  id: string
  ownerId: string
  title: string
  templateId: LaunchTemplateId
  aspect: '16:9' | '9:16'
  status: 'queued' | 'running' | 'completed' | 'failed'
  progressPct: number
  step: string
  videoUrl: string | null
  errorMessage: string | null
  spec: LaunchVideoSpec
  createdAt: string
}

export const FALLBACK_LAUNCH_TEMPLATES: LaunchTemplateMeta[] = [
  {
    id: 'mono-cinema',
    name: 'Mono Cinema',
    durationSec: 40,
    fps: 24,
    defaultBgmId: 'mono-ambient',
    defaultVoiceEnabled: false,
    accentColor: '#E8E8EA',
    secondaryColor: '#737373',
    surface: 'dark-to-light',
    mood: 'Quiet monochrome pacing with eclipse reveal and gallery light resolve.',
  },
  {
    id: 'aurora-saas',
    name: 'Aurora SaaS',
    durationSec: 34,
    fps: 30,
    defaultBgmId: 'aurora-synth',
    defaultVoiceEnabled: true,
    accentColor: '#2563EB',
    secondaryColor: '#60A5FA',
    surface: 'deep-navy',
    mood: 'Clean product walkthrough with soft blue light sweeps and voice narration.',
  },
  {
    id: 'void-kinetic',
    name: 'Void Kinetic',
    durationSec: 22,
    fps: 25,
    defaultBgmId: 'void-idm',
    defaultVoiceEnabled: false,
    accentColor: '#3B82F6',
    secondaryColor: '#8B5CF6',
    surface: 'pure-black',
    mood: 'Fast 22s launch cut with sharp transitions and node-line motion.',
  },
  {
    id: 'swiss-editorial',
    name: 'Swiss Editorial',
    durationSec: 32,
    fps: 30,
    defaultBgmId: 'swiss-groove',
    defaultVoiceEnabled: true,
    accentColor: '#2563EB',
    secondaryColor: '#F8CF77',
    surface: 'paper-cobalt',
    mood: 'Bold editorial typography paired with warm narration and crisp cuts.',
  },
]

export const FALLBACK_BGM_OPTIONS: LaunchBgmOption[] = [
  { id: 'mono-ambient', label: 'Vastness (ambient cinema)' },
  { id: 'aurora-synth', label: 'Better Times (warm synth)' },
  { id: 'void-idm', label: 'Machine Drum (kinetic pulse)' },
  { id: 'swiss-groove', label: 'Tech House (editorial groove)' },
  { id: 'none', label: 'No music' },
]

export const FALLBACK_VOICE_OPTIONS: LaunchVoiceOption[] = [
  { id: 'ishita_en_stories', label: 'Ishita (Stories, soft English)', lang: 'en-IN' },
  { id: 'ishita_en_social', label: 'Ishita (Social, upbeat English)', lang: 'en-IN' },
  { id: 'ishita_en_customer', label: 'Ishita (Calm, neutral English)', lang: 'en-IN' },
  { id: 'neha_en_latenight', label: 'Neha (Warm, relaxed English)', lang: 'en-IN' },
  { id: 'ritu_en_reels', label: 'Ritu (Crisp, reel pacing)', lang: 'en-IN' },
]

const LV_BASE = `${CONTENT_STUDIO_API_ORIGIN}/api/content-studio/launch-video`

async function lvRequest(url: string, init: RequestInit): Promise<Response> {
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
      // keep fallback message
    }
    const err = new Error(message) as Error & { status?: number }
    err.status = res.status
    throw err
  }
  return res
}

export async function fetchLaunchVideoMeta(): Promise<{
  templates: LaunchTemplateMeta[]
  bgmOptions: LaunchBgmOption[]
  voiceOptions: LaunchVoiceOption[]
  workerConfigured: boolean
}> {
  const res = await lvRequest(`${LV_BASE}/templates`, { method: 'GET' })
  return (await res.json()) as {
    templates: LaunchTemplateMeta[]
    bgmOptions: LaunchBgmOption[]
    voiceOptions: LaunchVoiceOption[]
    workerConfigured: boolean
  }
}

export async function fetchLaunchVideoJobs(): Promise<LaunchVideoJob[]> {
  const res = await lvRequest(`${LV_BASE}/jobs`, { method: 'GET' })
  const data = (await res.json()) as { jobs: LaunchVideoJob[] }
  return data.jobs
}

export async function fetchLaunchVideoJob(id: string): Promise<LaunchVideoJob> {
  const res = await lvRequest(`${LV_BASE}/jobs/${encodeURIComponent(id)}`, { method: 'GET' })
  const data = (await res.json()) as { job: LaunchVideoJob }
  return data.job
}

export async function deleteLaunchVideoJob(id: string): Promise<void> {
  await lvRequest(`${LV_BASE}/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export interface AutoPrepareResult {
  spec: LaunchVideoSpec
  summary: {
    domain: string
    htmlFetched: boolean
    htmlBlocked: boolean
    screenshotStatus: 'chromium' | 'og_image' | 'none'
    screenshotUrl: string | null
    screenshotNote: string
    hookReason: string
  }
}

export async function autoPrepareLaunchVideo(input: {
  url: string
  templateId: LaunchTemplateId
  lang: 'en-IN' | 'hi-IN'
}): Promise<AutoPrepareResult> {
  const res = await lvRequest(`${LV_BASE}/auto-prepare`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return (await res.json()) as AutoPrepareResult
}

export async function draftLaunchScript(input: {
  brandName: string
  brief: string
  templateId: LaunchTemplateId
  lang: 'en-IN' | 'hi-IN'
}): Promise<{ tagline: string; scenes: LaunchVideoScene[] }> {
  const res = await lvRequest(`${LV_BASE}/draft-script`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return (await res.json()) as { tagline: string; scenes: LaunchVideoScene[] }
}

export async function uploadLaunchAsset(
  file: File
): Promise<{ url: string; kind: 'image' | 'video'; name: string; sizeBytes: number }> {
  const form = new FormData()
  form.append('file', file)
  const res = await lvRequest(`${LV_BASE}/upload-asset`, {
    method: 'POST',
    body: form,
  })
  return (await res.json()) as {
    url: string
    kind: 'image' | 'video'
    name: string
    sizeBytes: number
  }
}

export async function generateLaunchVideo(spec: LaunchVideoSpec): Promise<LaunchVideoJob> {
  const res = await lvRequest(`${LV_BASE}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(spec),
  })
  const data = (await res.json()) as { job: LaunchVideoJob }
  return data.job
}
