import clsx from 'clsx'
import { Download, LoaderCircle, Plus, Trash2, Upload, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  deleteLaunchVideoJob,
  draftLaunchScript,
  FALLBACK_BGM_OPTIONS,
  FALLBACK_LAUNCH_TEMPLATES,
  FALLBACK_VOICE_OPTIONS,
  fetchLaunchVideoJob,
  fetchLaunchVideoJobs,
  fetchLaunchVideoMeta,
  generateLaunchVideo,
  uploadLaunchAsset,
  type LaunchBgmId,
  type LaunchBgmOption,
  type LaunchTemplateId,
  type LaunchTemplateMeta,
  type LaunchVideoJob,
  type LaunchVideoScene,
  type LaunchVoiceOption,
} from './launchVideoApi.js'
import styles from './LaunchVideoView.module.css'

const ACCENT_SWATCHES = ['#2563EB', '#18181B', '#0F766E', '#B45309', '#6D28D9', '#DC2626']

function initialScenesFor(templateId: LaunchTemplateId): LaunchVideoScene[] {
  if (templateId === 'mono-cinema') {
    return [
      { id: 'intro', headline: 'Introducing', subline: 'Built for calm focus.' },
      { id: 'walk', headline: 'From raw idea', subline: 'To a finished release.' },
      { id: 'studio', headline: 'Everything in one place', subline: 'No scattered tabs.' },
      { id: 'end', headline: 'Focus on what ships', subline: '' },
    ]
  }
  if (templateId === 'void-kinetic') {
    return [
      { id: 'hook', headline: 'Great work ships clean.', subline: '' },
      { id: 'walk', headline: 'One prompt. Real output.', subline: '' },
      { id: 'studio', headline: 'Sharpen every clip.', subline: '' },
      { id: 'end', headline: 'Ready when you are.', subline: '' },
    ]
  }
  if (templateId === 'swiss-editorial') {
    return [
      {
        id: 'hook',
        headline: 'Building across languages',
        subline: 'should not feel scattered.',
        voLine: 'Building across Indian languages should not feel scattered.',
      },
      {
        id: 'walk',
        headline: 'Ask once. Ship.',
        subline: 'One calm workspace.',
        voLine: 'One calm workspace for thinking, editing, and publishing.',
      },
      {
        id: 'studio',
        headline: 'Raw footage, ready to post.',
        subline: 'Word-synced captions included.',
        voLine: 'Turn raw clips into clean vertical cuts with word-synced captions.',
      },
      {
        id: 'end',
        headline: 'One voice. Every language.',
        subline: 'Export in minutes.',
        voLine: 'Translate, dub, and export your launch video in minutes.',
      },
    ]
  }
  return [
    {
      id: 'hook',
      headline: 'The calm product workspace',
      subline: 'Built for speed and clarity',
      voLine: 'Meet a calmer way to build and share what you ship.',
    },
    {
      id: 'walk',
      headline: 'Plan, edit, and publish',
      subline: 'All under one roof',
      voLine: 'Move from idea to edited clip without switching tools.',
    },
    {
      id: 'studio',
      headline: 'Captioned and ready to post',
      subline: 'Horizontal or vertical',
      voLine: 'Turn rough footage into clean cuts ready for your audience.',
    },
    {
      id: 'end',
      headline: 'Ship with clarity.',
      subline: '',
      voLine: 'Try it today.',
    },
  ]
}

function openAuthDialogIfAvailable(): void {
  const w = window as unknown as { __apricityOpenAuth?: () => void }
  if (typeof w.__apricityOpenAuth === 'function') {
    w.__apricityOpenAuth()
  }
}

export interface LaunchVideoViewProps {
  selectedJobId?: string | null
  onJobsChange?: (jobs: LaunchVideoJob[]) => void
  onSelectJob?: (id: string | null) => void
}

export function LaunchVideoView({
  selectedJobId = null,
  onJobsChange,
  onSelectJob,
}: LaunchVideoViewProps) {
  const [templates, setTemplates] = useState<LaunchTemplateMeta[]>(FALLBACK_LAUNCH_TEMPLATES)
  const [bgmOptions, setBgmOptions] = useState<LaunchBgmOption[]>(FALLBACK_BGM_OPTIONS)
  const [voiceOptions, setVoiceOptions] = useState<LaunchVoiceOption[]>(FALLBACK_VOICE_OPTIONS)
  const [workerConfigured, setWorkerConfigured] = useState<boolean | null>(null)
  const [jobs, setJobs] = useState<LaunchVideoJob[]>([])

  const [templateId, setTemplateId] = useState<LaunchTemplateId>('mono-cinema')
  const [aspect, setAspect] = useState<'16:9' | '9:16'>('16:9')
  const [brandName, setBrandName] = useState('Apricity')
  const [domain, setDomain] = useState('skylume-sarvam.vercel.app')
  const [tagline, setTagline] = useState('One calm workspace for chat, clips, and dubbing.')
  const [accentColor, setAccentColor] = useState('#2563EB')
  const [secondaryColor, setSecondaryColor] = useState('#60A5FA')
  const [bgmId, setBgmId] = useState<LaunchBgmId>('mono-ambient')
  const [voiceEnabled, setVoiceEnabled] = useState(false)
  const [speaker, setSpeaker] = useState('ishita_en_stories')
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>('en-IN')
  const [brief, setBrief] = useState('')
  const [scenes, setScenes] = useState<LaunchVideoScene[]>(() => initialScenesFor('mono-cinema'))
  const [logoAsset, setLogoAsset] = useState<{ url: string; name: string } | null>(null)

  const [drafting, setDrafting] = useState(false)
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const logoInputRef = useRef<HTMLInputElement | null>(null)
  const sceneFileRefs = useRef<Record<string, HTMLInputElement | null>>({})

  const syncJobs = useCallback(
    (next: LaunchVideoJob[]) => {
      setJobs(next)
      onJobsChange?.(next)
    },
    [onJobsChange]
  )

  const loadAll = useCallback(async () => {
    try {
      const meta = await fetchLaunchVideoMeta()
      if (meta.templates.length > 0) setTemplates(meta.templates)
      if (meta.bgmOptions.length > 0) setBgmOptions(meta.bgmOptions)
      if (meta.voiceOptions.length > 0) setVoiceOptions(meta.voiceOptions)
      setWorkerConfigured(meta.workerConfigured)
    } catch {
      setWorkerConfigured(false)
    }
    try {
      const list = await fetchLaunchVideoJobs()
      syncJobs(list)
    } catch {
      // keep empty list when unauthenticated or offline
    }
  }, [syncJobs])

  useEffect(() => {
    void loadAll()
    const onAuthChange = () => void loadAll()
    window.addEventListener('apricity-auth-change', onAuthChange)
    return () => window.removeEventListener('apricity-auth-change', onAuthChange)
  }, [loadAll])

  const activeJob = selectedJobId ? jobs.find((j) => j.id === selectedJobId) ?? null : null

  // Poll active render job until completed or failed
  useEffect(() => {
    const runningIds = jobs
      .filter((j) => j.status === 'queued' || j.status === 'running')
      .map((j) => j.id)
    if (runningIds.length === 0) return

    const timer = window.setInterval(() => {
      void (async () => {
        const updates = await Promise.all(
          runningIds.map((id) => fetchLaunchVideoJob(id).catch(() => null))
        )
        const map = new Map<string, LaunchVideoJob>()
        for (const u of updates) {
          if (u) map.set(u.id, u)
        }
        if (map.size > 0) {
          setJobs((prev) => {
            const next = prev.map((j) => map.get(j.id) ?? j)
            onJobsChange?.(next)
            return next
          })
        }
      })()
    }, 3000)

    return () => window.clearInterval(timer)
  }, [jobs, onJobsChange])

  const handleSelectTemplate = (tpl: LaunchTemplateMeta) => {
    setTemplateId(tpl.id)
    setBgmId(tpl.defaultBgmId)
    setVoiceEnabled(tpl.defaultVoiceEnabled)
    setAccentColor(tpl.id === 'mono-cinema' ? '#2563EB' : tpl.accentColor)
    setSecondaryColor(tpl.secondaryColor)
    setScenes(initialScenesFor(tpl.id))
    setError(null)
  }

  const handleDraftScript = async () => {
    setError(null)
    if (!brandName.trim()) {
      setError('Enter your product name before drafting a script.')
      return
    }
    const promptBrief =
      brief.trim() || `${brandName} (${domain}): ${tagline || 'Product launch explainer.'}`
    setDrafting(true)
    try {
      const drafted = await draftLaunchScript({
        brandName: brandName.trim(),
        brief: promptBrief,
        templateId,
        lang: voiceLang,
      })
      if (drafted.tagline) setTagline(drafted.tagline)
      if (drafted.scenes.length > 0) {
        setScenes((prev) =>
          drafted.scenes.map((ds, idx) => ({
            ...ds,
            mediaUrl: prev[idx]?.mediaUrl,
            mediaKind: prev[idx]?.mediaKind,
          }))
        )
      }
    } catch (err) {
      const status = (err as { status?: number })?.status
      if (status === 401) {
        setError('Sign in to draft scripts with Sarvam 105B.')
        openAuthDialogIfAvailable()
      } else {
        setError(err instanceof Error ? err.message : 'Could not draft script.')
      }
    } finally {
      setDrafting(false)
    }
  }

  const handleUploadLogo = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setUploadingSlot('logo')
    try {
      const res = await uploadLaunchAsset(file)
      if (res.kind !== 'image') {
        throw new Error('Logo must be a PNG, JPG, or WebP image.')
      }
      setLogoAsset({ url: res.url, name: res.name })
    } catch (err) {
      const status = (err as { status?: number })?.status
      if (status === 401) {
        setError('Sign in to upload brand assets.')
        openAuthDialogIfAvailable()
      } else {
        setError(err instanceof Error ? err.message : 'Logo upload failed.')
      }
    } finally {
      setUploadingSlot(null)
    }
  }

  const handleUploadSceneMedia = async (sceneId: string, file: File | undefined) => {
    if (!file) return
    setError(null)
    setUploadingSlot(sceneId)
    try {
      const res = await uploadLaunchAsset(file)
      setScenes((prev) =>
        prev.map((s) =>
          s.id === sceneId ? { ...s, mediaUrl: res.url, mediaKind: res.kind } : s
        )
      )
    } catch (err) {
      const status = (err as { status?: number })?.status
      if (status === 401) {
        setError('Sign in to upload screenshots or video clips.')
        openAuthDialogIfAvailable()
      } else {
        setError(err instanceof Error ? err.message : 'Media upload failed.')
      }
    } finally {
      setUploadingSlot(null)
    }
  }

  const handleUpdateScene = (id: string, patch: Partial<LaunchVideoScene>) => {
    setScenes((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  }

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!brandName.trim() || !domain.trim()) {
      setError('Enter both a brand name and a domain or link.')
      return
    }
    const validScenes = scenes.filter((s) => s.headline.trim().length > 0)
    if (validScenes.length === 0) {
      setError('Add at least one scene headline.')
      return
    }

    setSubmitting(true)
    try {
      const job = await generateLaunchVideo({
        templateId,
        aspect,
        brandName: brandName.trim(),
        domain: domain.trim(),
        ...(logoAsset ? { logoMarkUrl: logoAsset.url } : {}),
        accentColor,
        secondaryColor,
        tagline: tagline.trim(),
        scenes: validScenes,
        bgmId,
        voice: {
          enabled: voiceEnabled,
          model: 'bulbul:v4-flash',
          speaker,
          lang: voiceLang,
        },
      })
      const next = [job, ...jobs.filter((j) => j.id !== job.id)]
      syncJobs(next)
      onSelectJob?.(job.id)
    } catch (err) {
      const status = (err as { status?: number })?.status
      if (status === 401) {
        setError('Sign in to render a launch video.')
        openAuthDialogIfAvailable()
      } else {
        setError(err instanceof Error ? err.message : 'Could not start render.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteJob = async (id: string) => {
    try {
      await deleteLaunchVideoJob(id)
      const next = jobs.filter((j) => j.id !== id)
      syncJobs(next)
      if (selectedJobId === id) {
        onSelectJob?.(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete video.')
    }
  }

  const selectedTpl = templates.find((t) => t.id === templateId) ?? templates[0]!

  const renderPreviewArtwork = (tpl: LaunchTemplateMeta) => {
    if (tpl.id === 'mono-cinema') {
      return (
        <div className={clsx(styles.previewFrame, styles.previewMono)}>
          <span className={styles.previewGlyph}>Introducing</span>
          <span className={styles.previewMetaBar}>
            {tpl.durationSec}s · {tpl.fps}fps
          </span>
        </div>
      )
    }
    if (tpl.id === 'aurora-saas') {
      return (
        <div className={clsx(styles.previewFrame, styles.previewAurora)}>
          <span className={styles.previewGlyph}>Launch with clarity</span>
          <span className={styles.previewMetaBar}>
            {tpl.durationSec}s · Voice
          </span>
        </div>
      )
    }
    if (tpl.id === 'void-kinetic') {
      return (
        <div className={clsx(styles.previewFrame, styles.previewVoid)}>
          <svg className={styles.previewVoidLine} viewBox="0 0 320 180" aria-hidden="true">
            <line x1="28" y1="142" x2="112" y2="96" stroke="#3B82F6" strokeWidth="1.5" opacity="0.65" />
            <line x1="112" y1="96" x2="210" y2="120" stroke="#8B5CF6" strokeWidth="1.5" opacity="0.65" />
            <line x1="210" y1="120" x2="292" y2="54" stroke="#3B82F6" strokeWidth="1.5" opacity="0.65" />
            <circle cx="112" cy="96" r="3.5" fill="#FFFFFF" />
            <circle cx="210" cy="120" r="3.5" fill="#60A5FA" />
          </svg>
          <span className={styles.previewGlyph}>Sharpen</span>
          <span className={styles.previewMetaBar}>
            {tpl.durationSec}s · Fast
          </span>
        </div>
      )
    }
    return (
      <div className={clsx(styles.previewFrame, styles.previewSwiss)}>
        <span className={styles.previewSwissBar} aria-hidden="true" />
        <span className={styles.previewGlyph}>
          Ship
          <span className={styles.previewSwissAccent}>clean</span>
        </span>
        <span className={styles.previewMetaBar}>
          {tpl.durationSec}s · Voice
        </span>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerMeta}>
          <span className={styles.crumb}>Content Studio</span>
          <span className={styles.crumbSep} aria-hidden="true">
            /
          </span>
          <span className={styles.headerTitle}>
            {activeJob ? activeJob.title : 'Launch Video'}
          </span>
        </div>
        <div className={styles.workerState}>
          {workerConfigured === null
            ? 'Checking worker'
            : workerConfigured
              ? 'Render worker ready'
              : 'Worker offline'}
        </div>
      </header>

      <div className={styles.scroll}>
        <div className={styles.container}>
          {activeJob ? (
            <section className={styles.section}>
              <div className={styles.sectionHead}>
                <div>
                  <h1 className={styles.title}>{activeJob.title}</h1>
                  <p className={styles.subtitle}>
                    {activeJob.aspect} · {activeJob.step}
                  </p>
                </div>
                <div className={styles.uploadRow}>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() => onSelectJob?.(null)}
                  >
                    <Plus size={15} aria-hidden="true" />
                    <span>New launch video</span>
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    aria-label={`Delete ${activeJob.title}`}
                    onClick={() => void handleDeleteJob(activeJob.id)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              <div className={styles.panel}>
                {activeJob.status === 'queued' || activeJob.status === 'running' ? (
                  <>
                    <div className={styles.sectionHead}>
                      <span className={styles.sectionLabel}>{activeJob.step}</span>
                      <span className={styles.sectionHint}>{Math.round(activeJob.progressPct)}%</span>
                    </div>
                    <div
                      className={styles.progressTrack}
                      role="progressbar"
                      aria-valuenow={Math.round(activeJob.progressPct)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className={styles.progressFill}
                        style={{ width: `${Math.max(4, Math.min(100, activeJob.progressPct))}%` }}
                      />
                    </div>
                    <p className={styles.actionNote}>
                      Rendering runs on a dedicated worker (1 job at a time). You can stay here or
                      come back later; finished videos save to your account.
                    </p>
                  </>
                ) : activeJob.status === 'completed' && activeJob.videoUrl ? (
                  <>
                    <div
                      className={clsx(
                        styles.videoWrap,
                        activeJob.aspect === '9:16' && styles.videoWrapVertical
                      )}
                    >
                      <video
                        className={styles.videoEl}
                        src={activeJob.videoUrl}
                        controls
                        playsInline
                      />
                    </div>
                    <div className={styles.actionBar}>
                      <span className={styles.actionNote}>
                        {activeJob.spec.brandName} · {activeJob.aspect} · H.264 MP4
                      </span>
                      <a
                        className={styles.primaryBtn}
                        href={activeJob.videoUrl}
                        download={`${activeJob.spec.brandName.replace(/[^a-zA-Z0-9_-]/g, '_')}-launch.mp4`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Download size={16} aria-hidden="true" />
                        <span>Download MP4</span>
                      </a>
                    </div>
                  </>
                ) : (
                  <div className={styles.errorBox}>
                    {activeJob.errorMessage || 'Render failed before finishing. Try again with shorter clips.'}
                  </div>
                )}
              </div>
            </section>
          ) : (
            <form onSubmit={handleGenerate} className={styles.container}>
              <div className={styles.intro}>
                <h1 className={styles.title}>Turn your product into a launch video</h1>
                <p className={styles.subtitle}>
                  Pick a motion template, edit the scene lines, add optional screenshots or clips,
                  and render a finished MP4 with music and optional bulbul:v4-flash narration.
                </p>
              </div>

              {error ? (
                <div className={styles.errorBox} role="alert">
                  {error}
                </div>
              ) : null}

              {/* 1. Template selector */}
              <section className={styles.section} aria-labelledby="lv-template-heading">
                <div className={styles.sectionHead}>
                  <h2 id="lv-template-heading" className={styles.sectionLabel}>
                    Template
                  </h2>
                  <div className={styles.segmented} role="group" aria-label="Aspect ratio">
                    <button
                      type="button"
                      className={clsx(styles.segBtn, aspect === '16:9' && styles.segBtnActive)}
                      onClick={() => setAspect('16:9')}
                    >
                      16:9 Landscape
                    </button>
                    <button
                      type="button"
                      className={clsx(styles.segBtn, aspect === '9:16' && styles.segBtnActive)}
                      onClick={() => setAspect('9:16')}
                    >
                      9:16 Vertical
                    </button>
                  </div>
                </div>

                <div className={styles.templateGrid}>
                  {templates.map((tpl) => {
                    const selected = tpl.id === templateId
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleSelectTemplate(tpl)}
                        className={clsx(
                          styles.templateCard,
                          selected && styles.templateCardSelected
                        )}
                      >
                        {renderPreviewArtwork(tpl)}
                        <div className={styles.templateBody}>
                          <div className={styles.templateTitleRow}>
                            <span className={styles.templateName}>{tpl.name}</span>
                            <span className={styles.templateCheck}>
                              {selected ? 'Selected' : `${tpl.durationSec}s`}
                            </span>
                          </div>
                          <span className={styles.templateMood}>{tpl.mood}</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </section>

              {/* 2. Brand identity */}
              <section className={styles.panel} aria-labelledby="lv-brand-heading">
                <h2 id="lv-brand-heading" className={styles.sectionLabel}>
                  Brand details
                </h2>
                <div className={styles.row2}>
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="lv-brand">
                      Product name
                    </label>
                    <input
                      id="lv-brand"
                      className={styles.input}
                      value={brandName}
                      onChange={(e) => setBrandName(e.target.value)}
                      placeholder="Your product name"
                      maxLength={60}
                      required
                    />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="lv-domain">
                      Website or handle
                    </label>
                    <input
                      id="lv-domain"
                      className={styles.input}
                      value={domain}
                      onChange={(e) => setDomain(e.target.value)}
                      placeholder="example.com"
                      maxLength={120}
                      required
                    />
                  </div>
                </div>

                <div className={styles.field}>
                  <label className={styles.label} htmlFor="lv-tagline">
                    Short tagline
                  </label>
                  <input
                    id="lv-tagline"
                    className={styles.input}
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="One sentence describing what it does"
                    maxLength={160}
                  />
                </div>

                <div className={styles.row2}>
                  <div className={styles.field}>
                    <span className={styles.label}>Accent color</span>
                    <div className={styles.colorRow}>
                      {ACCENT_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Use accent ${hex}`}
                          className={clsx(
                            styles.swatch,
                            accentColor.toUpperCase() === hex && styles.swatchActive
                          )}
                          style={{ backgroundColor: hex }}
                          onClick={() => setAccentColor(hex)}
                        />
                      ))}
                      <input
                        aria-label="Custom accent color"
                        type="color"
                        value={accentColor}
                        onChange={(e) => setAccentColor(e.target.value)}
                        className={styles.swatch}
                      />
                    </div>
                  </div>
                  <div className={styles.field}>
                    <span className={styles.label}>Logo mark (optional)</span>
                    <div className={styles.uploadRow}>
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        hidden
                        onChange={(e) => void handleUploadLogo(e.target.files?.[0])}
                      />
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        disabled={uploadingSlot === 'logo'}
                        onClick={() => logoInputRef.current?.click()}
                      >
                        {uploadingSlot === 'logo' ? (
                          <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <Upload size={15} aria-hidden="true" />
                        )}
                        <span>{logoAsset ? 'Replace logo' : 'Upload logo'}</span>
                      </button>
                      {logoAsset ? (
                        <span className={styles.fileNameChip}>
                          <span className={styles.fileNameText}>{logoAsset.name}</span>
                          <button
                            type="button"
                            aria-label="Remove logo"
                            onClick={() => setLogoAsset(null)}
                          >
                            <X size={13} aria-hidden="true" />
                          </button>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              </section>

              {/* 3. Script & scenes */}
              <section className={styles.panel} aria-labelledby="lv-scenes-heading">
                <div className={styles.sectionHead}>
                  <div>
                    <h2 id="lv-scenes-heading" className={styles.sectionLabel}>
                      Script and scenes
                    </h2>
                    <span className={styles.sectionHint}>
                      Describe your product to draft lines with Sarvam 105B, or edit directly.
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    disabled={drafting}
                    onClick={() => void handleDraftScript()}
                  >
                    {drafting ? (
                      <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />
                    ) : null}
                    <span>{drafting ? 'Drafting...' : 'Draft script'}</span>
                  </button>
                </div>

                <div className={styles.field}>
                  <label className={styles.label} htmlFor="lv-brief">
                    Short brief for script draft (optional)
                  </label>
                  <textarea
                    id="lv-brief"
                    className={styles.textarea}
                    value={brief}
                    onChange={(e) => setBrief(e.target.value)}
                    placeholder="Example: A desktop and web workspace that captions raw clips and dubs Hindi videos into Tamil."
                    maxLength={500}
                  />
                </div>

                {scenes.map((scene, idx) => (
                  <div key={scene.id} className={styles.sceneCard}>
                    <div className={styles.sceneTop}>
                      <span className={styles.sceneIndex}>Scene {idx + 1}</span>
                      <div className={styles.uploadRow}>
                        <input
                          ref={(el) => {
                            sceneFileRefs.current[scene.id] = el
                          }}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
                          hidden
                          onChange={(e) =>
                            void handleUploadSceneMedia(scene.id, e.target.files?.[0])
                          }
                        />
                        {scene.mediaUrl ? (
                          <span className={styles.fileNameChip}>
                            <span className={styles.fileNameText}>
                              {scene.mediaKind === 'video' ? 'Clip attached' : 'Image attached'}
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove media from scene ${idx + 1}`}
                              onClick={() =>
                                handleUpdateScene(scene.id, {
                                  mediaUrl: undefined,
                                  mediaKind: undefined,
                                })
                              }
                            >
                              <X size={13} aria-hidden="true" />
                            </button>
                          </span>
                        ) : null}
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          disabled={uploadingSlot === scene.id}
                          onClick={() => sceneFileRefs.current[scene.id]?.click()}
                        >
                          {uploadingSlot === scene.id ? (
                            <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
                          ) : (
                            <Upload size={14} aria-hidden="true" />
                          )}
                          <span>{scene.mediaUrl ? 'Replace media' : 'Add image or clip'}</span>
                        </button>
                      </div>
                    </div>

                    <div className={styles.row2}>
                      <div className={styles.field}>
                        <label className={styles.label} htmlFor={`lv-hl-${scene.id}`}>
                          Headline
                        </label>
                        <input
                          id={`lv-hl-${scene.id}`}
                          className={styles.input}
                          value={scene.headline}
                          onChange={(e) => handleUpdateScene(scene.id, { headline: e.target.value })}
                          maxLength={120}
                        />
                      </div>
                      <div className={styles.field}>
                        <label className={styles.label} htmlFor={`lv-sub-${scene.id}`}>
                          Supporting line (optional)
                        </label>
                        <input
                          id={`lv-sub-${scene.id}`}
                          className={styles.input}
                          value={scene.subline ?? ''}
                          onChange={(e) => handleUpdateScene(scene.id, { subline: e.target.value })}
                          maxLength={160}
                        />
                      </div>
                    </div>

                    {voiceEnabled ? (
                      <div className={styles.field}>
                        <label className={styles.label} htmlFor={`lv-vo-${scene.id}`}>
                          Narration line (bulbul:v4-flash)
                        </label>
                        <input
                          id={`lv-vo-${scene.id}`}
                          className={styles.input}
                          value={scene.voLine ?? ''}
                          onChange={(e) => handleUpdateScene(scene.id, { voLine: e.target.value })}
                          placeholder="Spoken line for this scene"
                          maxLength={260}
                        />
                      </div>
                    ) : null}
                  </div>
                ))}
              </section>

              {/* 4. Audio & voiceover */}
              <section className={styles.panel} aria-labelledby="lv-audio-heading">
                <h2 id="lv-audio-heading" className={styles.sectionLabel}>
                  Sound and voiceover
                </h2>
                <div className={styles.row3}>
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="lv-bgm">
                      Background music
                    </label>
                    <select
                      id="lv-bgm"
                      className={styles.select}
                      value={bgmId}
                      onChange={(e) => setBgmId(e.target.value as LaunchBgmId)}
                    >
                      {bgmOptions.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={styles.field}>
                    <span className={styles.label}>Voice narration</span>
                    <label className={styles.switchRow}>
                      <input
                        type="checkbox"
                        className={styles.checkbox}
                        checked={voiceEnabled}
                        onChange={(e) => setVoiceEnabled(e.target.checked)}
                      />
                      <span className="text-[13.5px]">Enable bulbul:v4-flash</span>
                    </label>
                  </div>

                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="lv-voice">
                      Voice preset
                    </label>
                    <select
                      id="lv-voice"
                      className={styles.select}
                      value={speaker}
                      disabled={!voiceEnabled}
                      onChange={(e) => {
                        const nextSpeaker = e.target.value
                        setSpeaker(nextSpeaker)
                        const meta = voiceOptions.find((v) => v.id === nextSpeaker)
                        if (meta) setVoiceLang(meta.lang)
                      }}
                    >
                      {voiceOptions.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className={styles.actionBar}>
                  <span className={styles.actionNote}>
                    Output: {selectedTpl.name} · {aspect} · {selectedTpl.durationSec}s · H.264 MP4
                  </span>
                  <button
                    type="submit"
                    className={styles.primaryBtn}
                    disabled={submitting || uploadingSlot !== null}
                  >
                    {submitting ? (
                      <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                    ) : null}
                    <span>{submitting ? 'Starting render...' : 'Render launch video'}</span>
                  </button>
                </div>
              </section>

              {/* Recent renders empty / list state */}
              {jobs.length === 0 ? (
                <div className={styles.emptyState}>
                  <strong>No launch videos yet.</strong>
                  <span>
                    Choose a template above and click Render launch video to save your first MP4
                    here.
                  </span>
                </div>
              ) : (
                <section className={styles.section}>
                  <h2 className={styles.sectionLabel}>Your rendered videos</h2>
                  <div className="flex flex-col gap-2">
                    {jobs.map((job) => (
                      <div key={job.id} className={styles.jobRow}>
                        <button
                          type="button"
                          className="min-w-0 flex-1 cursor-pointer text-left"
                          onClick={() => onSelectJob?.(job.id)}
                        >
                          <div className="truncate text-[13.5px] font-medium">{job.title}</div>
                          <div className="text-[12px] text-foreground-subtlest">
                            {job.aspect} ·{' '}
                            {job.status === 'completed'
                              ? 'Ready'
                              : job.status === 'failed'
                                ? 'Failed'
                                : `${Math.round(job.progressPct)}%`}
                          </div>
                        </button>
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          aria-label={`Delete ${job.title}`}
                          onClick={() => void handleDeleteJob(job.id)}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
