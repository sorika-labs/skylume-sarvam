import clsx from 'clsx'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { isDesktopRuntime } from '@/lib/interfaceMode.js'
import { NumberTicker } from '../components/affectui/NumberTicker.js'
import { ShimmerText, Skeleton } from '../components/affectui/ShimmerLoader.js'
import { ThinkingLoader } from '../components/affectui/ThinkingLoader.js'
import { Button } from '../components/ui/button.js'
import {
  CONTENT_STUDIO_API_ORIGIN,
  fetchStudioDemos,
  inspectYouTubeMeta,
  uploadStudioMedia,
  type CaptionTemplate,
  type CaptionTemplateId,
  type ContentProject,
  type DemoClipInfo,
  type FramingMode,
  type InspectedVideoMeta,
} from './contentStudioApi.js'

const FALLBACK_DEMOS: DemoClipInfo[] = [
  {
    id: 'demo_captioned_output',
    label: 'Captioned 9:16',
    description: 'Pre-rendered vertical clip with animated Serif Glow captions.',
    url: 'https://res.cloudinary.com/pagdupbf/video/upload/v1798542300/apricity/demos/demo_captioned_output.mp4',
    defaultLanguage: 'Hindi',
    defaultTemplateId: 'raj_serif_glow',
    durationSec: 30,
  },
  {
    id: 'demo_dubbed_sample',
    label: 'Raw to Hindi Edited',
    description: 'Sample raw clip edited with Hindi animated captions.',
    url: 'https://res.cloudinary.com/pagdupbf/video/upload/v1798542304/apricity/demos/demo_dubbed_sample.mp4',
    defaultLanguage: 'Hindi',
    defaultTemplateId: 'raj_serif_glow',
    durationSec: 30,
  },
]

const DEMO_SEEN_KEY = 'apricity-cs-demo-seen'
import { useContentStudioStore } from './contentStudioStore.js'
import { formatClock, SmartRangePicker } from './SmartRangePicker.js'
import './dsw-aliases.css'
import styles from './ContentStudioView.module.css'

const LANGUAGES = [
  'English',
  'Hindi',
  'Hinglish',
  'Tamil',
  'Telugu',
  'Bengali',
  'Marathi',
  'Kannada',
  'Gujarati',
  'Malayalam',
  'Punjabi',
  'Odia',
  'Assamese',
]

function renderStyledSample(line: string, emphasis: string, template: CaptionTemplate) {
  const idx = emphasis ? line.toLowerCase().indexOf(emphasis.toLowerCase()) : -1
  if (idx === -1) {return line}
  const before = line.slice(0, idx)
  const match = line.slice(idx, idx + emphasis.length)
  const after = line.slice(idx + emphasis.length)
  const highlightStyle =
    template.animation === 'glow'
      ? {
          color: template.accentColor,
          fontWeight: 600,
          textShadow: '0 0 10px rgba(255, 224, 102, 0.65), 0 0 3px rgba(255, 224, 102, 0.45)',
        }
      : { color: template.accentColor, fontWeight: 600 }
  return (
    <>
      {before}
      <span style={highlightStyle}>{match}</span>
      {after}
    </>
  )
}

function renderWordSyncedCaption(
  cue: ContentProject['cues'][number],
  currentSec: number,
  template: CaptionTemplate
) {
  const words = cue.words
  if (!words || words.length === 0) {
    return renderStyledSample(cue.text, cue.emphasis, template)
  }
  return words.map((w, idx) => {
    const isActive = currentSec >= w.startSec && currentSec <= w.endSec
    const isSpoken = currentSec > w.endSec
    const cls = clsx(
      styles.wordSpan,
      isActive ? styles.wordActive : isSpoken ? styles.wordSpoken : styles.wordUpcoming
    )
    const activeStyle = isActive
      ? template.animation === 'glow'
        ? {
            color: template.accentColor,
            textShadow: '0 0 12px rgba(255, 224, 102, 0.65), 0 0 4px rgba(255, 224, 102, 0.45)',
          }
        : { color: template.accentColor }
      : undefined
    return (
      <span key={`${cue.id}_${idx}`} className={cls} style={activeStyle}>
        {w.text}
      </span>
    )
  })
}

const WaitingScreen = ({ project }: { project: ContentProject }) => {
  const [elapsedSec, setElapsedSec] = useState(0)

  useEffect(() => {
    const startMs = new Date(project.startedAt).getTime()
    const tick = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)))
    tick()
    if (project.jobStatus !== 'running') {return}
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [project.startedAt, project.jobStatus])

  return (
    <div className={styles.waitingWrap}>
      <div className={styles.waitingHero}>
        <div className={styles.waitingTop}>
          <div className={styles.waitingTitleGroup}>
            {project.jobStatus === 'failed' ? (
              <span className={styles.waitingEyebrow}>Failed</span>
            ) : (
              <ThinkingLoader
                variant="plain"
                size="sm"
                phases={['Processing']}
                done={project.jobStatus === 'completed'}
                doneLabel="Done"
              />
            )}
            <h1 className={styles.waitingTitle}>{project.title}</h1>
            {project.jobStatus === 'running' ? (
              <ShimmerText className={styles.waitingStepText}>
                {project.currentStepLabel}
              </ShimmerText>
            ) : (
              <span className={styles.waitingStepText}>{project.currentStepLabel}</span>
            )}
          </div>
          <span className={styles.pctBadge}>
            <NumberTicker value={project.progressPct} duration={550} />%
          </span>
        </div>

        <div className={styles.progressTrack} role="progressbar" aria-valuenow={project.progressPct} aria-valuemin={0} aria-valuemax={100}>
          <div className={styles.progressFill} style={{ width: `${project.progressPct}%` }} />
        </div>

        <div className={styles.waitingMetaRow}>
          <span>
            {project.startLabel}–{project.endLabel} · {project.template.name} · {project.targetLanguage}
            {project.dubbingEnabled ? ' · Dubbed' : ''}
          </span>
          <span>{formatClock(elapsedSec)}</span>
        </div>

        {project.errorMessage ? <div className={styles.errorBox}>{project.errorMessage}</div> : null}
      </div>

      <div className={styles.panel}>
        <span className={styles.sectionTitle}>Steps</span>
        <div className={styles.stageList}>
          {project.stages.map((stage, idx) => (
            <div key={stage.id} className={styles.pipelineRow}>
              <span
                className={clsx(
                  styles.stepDot,
                  stage.status === 'running' && styles.stepDotActive,
                  stage.status === 'completed' && styles.stepDotDone,
                  stage.status === 'failed' && styles.stepDotFail
                )}
              >
                {stage.status === 'running' ? (
                  <span className={styles.spinner} />
                ) : stage.status === 'completed' ? (
                  '✓'
                ) : stage.status === 'failed' ? (
                  '!'
                ) : (
                  idx + 1
                )}
              </span>
              <div className={styles.cueBody}>
                <span className={styles.sectionTitle}>{stage.label}</span>
                <span className={styles.cueNote}>{stage.detail}</span>
              </div>
              {stage.status === 'failed' ? (
                <span className={clsx(styles.statusTag, styles.statusFailed)}>Failed</span>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      {project.logs.length > 0 ? (
        <div className={styles.panel}>
          <span className={styles.sectionTitle}>Log</span>
          <div className={styles.logBox}>
            {project.logs.map((entry, idx) => (
              <div key={idx} className={styles.logLine}>
                <span className={styles.logTs}>{entry.ts}</span>
                <span>{entry.message}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

const OutputScreen = ({
  project,
  onNew,
}: {
  project: ContentProject
  onNew: () => void
}) => {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [currentSec, setCurrentSec] = useState(0)
  const resolveAssetUrl = (raw?: string | null) =>
    raw ? (/^https?:\/\//i.test(raw) ? raw : `${CONTENT_STUDIO_API_ORIGIN}${raw}`) : null
  const fullMediaUrl = resolveAssetUrl(project.mediaUrl)
  const fullSrtUrl = resolveAssetUrl(project.srtUrl)

  useEffect(() => {
    setCurrentSec(0)
  }, [project.id])

  const seekTo = (sec: number) => {
    setCurrentSec(sec)
    if (videoRef.current) {
      videoRef.current.currentTime = sec
    }
  }

  const activeCue =
    project.cues.find((c) => currentSec >= c.startSec && currentSec <= c.endSec) ??
    project.cues[0] ??
    null

  const frameClass =
    project.aspectRatio === '16:9'
      ? styles.stage169
      : project.aspectRatio === '1:1'
        ? styles.stage11
        : styles.stage916

  return (
    <div className={styles.outputWrap}>
      <div className={styles.outputBanner}>
        <div className={styles.cueBody}>
          <span className={styles.sectionTitle}>{project.title}</span>
          <span className={styles.cueNote}>
            {project.startLabel}–{project.endLabel} ({formatClock(project.durationSec)}) ·{' '}
            {project.template.name} · {project.targetLanguage} · {project.aspectRatio}
            {project.resolvedFraming ? ` · ${project.resolvedFraming}` : ''}
            {project.dubbingEnabled ? ' · dubbed' : ''}
          </span>
        </div>
        <div className={styles.downloadRow}>
          {fullMediaUrl ? (
            <a className={styles.downloadLink} href={fullMediaUrl} download>
              Download MP4
            </a>
          ) : null}
          {fullSrtUrl ? (
            <a className={styles.downloadLink} href={fullSrtUrl} download>
              Download SRT
            </a>
          ) : null}
          <Button variant="outline" size="lg" className="h-10 px-4" onClick={onNew}>
            New clip
          </Button>
        </div>
      </div>

      <div className={styles.resultGrid}>
        <div className={styles.previewCard}>
          <div className={styles.panelHeader}>
            <span className={styles.sectionTitle}>Preview</span>
          </div>

          <div className={clsx(styles.stageFrame, frameClass)}>
            {fullMediaUrl ? (
              <video
                ref={videoRef}
                src={fullMediaUrl}
                controls
                playsInline
                className={styles.videoEl}
                onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
              />
            ) : activeCue ? (
              <div
                className={clsx(
                  styles.stageOverlay,
                  project.template.position === 'middle' ? styles.stageMiddle : styles.stageBottom
                )}
              >
                <div
                  className={clsx(styles.captionPill, project.template.glow && styles.captionGlowWhite)}
                  style={{ color: project.template.textColor }}
                >
                  {renderWordSyncedCaption(activeCue, currentSec, project.template)}
                </div>
              </div>
            ) : (
              <span className={styles.sectionHint}>No preview available</span>
            )}
          </div>
        </div>

        <div className={clsx(styles.panel, styles.captionsPanel)}>
          <div className={styles.panelHeader}>
            <span className={styles.sectionTitle}>Captions</span>
            <span className={styles.badgePill}>{project.cues.length} cues</span>
          </div>
          <div className={styles.cueList}>
            {project.cues.map((cue) => (
              <button
                key={cue.id}
                type="button"
                className={clsx(styles.cueRow, activeCue?.id === cue.id && styles.cueRowActive)}
                onClick={() => seekTo(cue.startSec)}
              >
                <span className={styles.cueTime}>
                  {cue.startLabel}–{cue.endLabel}
                </span>
                <span className={styles.cueText}>{cue.text}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={styles.rightStack}>
          <div className={styles.panel}>
            <span className={styles.sectionTitle}>Steps</span>
            <div className={styles.stageList}>
              {project.stages.map((stage, idx) => (
                <div key={stage.id} className={styles.pipelineRow}>
                  <span
                    className={clsx(
                      styles.stepDot,
                      stage.status === 'completed' && styles.stepDotDone,
                      stage.status === 'failed' && styles.stepDotFail
                    )}
                  >
                    {stage.status === 'completed' ? '✓' : stage.status === 'failed' ? '!' : idx + 1}
                  </span>
                  <div className={styles.cueBody}>
                    <span className={styles.sectionTitle}>{stage.label}</span>
                    <span className={styles.cueNote}>{stage.detail}</span>
                  </div>
                  {stage.status === 'failed' ? (
                    <span className={clsx(styles.statusTag, styles.statusFailed)}>Failed</span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </div>
    </div>
  )
}

export const ContentStudioView = ({ siderCollapsed }: { siderCollapsed: boolean }) => {
  const projects = useContentStudioStore((state) => state.projects)
  const templates = useContentStudioStore((state) => state.templates)
  const tools = useContentStudioStore((state) => state.tools)
  const activeProjectId = useContentStudioStore((state) => state.activeProjectId)
  const loaded = useContentStudioStore((state) => state.loaded)
  const creating = useContentStudioStore((state) => state.creating)
  const error = useContentStudioStore((state) => state.error)
  const loadStudio = useContentStudioStore((state) => state.loadStudio)
  const submitProject = useContentStudioStore((state) => state.submitProject)
  const pollProject = useContentStudioStore((state) => state.pollProject)
  const newProject = useContentStudioStore((state) => state.newProject)

  const desktopRuntime = isDesktopRuntime()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [sourceType, setSourceType] = useState<'youtube' | 'upload'>(desktopRuntime ? 'youtube' : 'upload')
  const [sourceUrl, setSourceUrl] = useState('')
  const [inspecting, setInspecting] = useState(false)
  const [inspectError, setInspectError] = useState<string | null>(null)
  const [videoMeta, setVideoMeta] = useState<InspectedVideoMeta | null>(null)

  const [uploadedMeta, setUploadedMeta] = useState<{
    uploadedFilename: string
    originalName: string
    sizeBytes: number
  } | null>(null)
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null)
  const [selectedDemo, setSelectedDemo] = useState<DemoClipInfo | null>(null)
  const [demos, setDemos] = useState<DemoClipInfo[]>(FALLBACK_DEMOS)
  const [demoModalMode, setDemoModalMode] = useState<'closed' | 'picker' | 'watch'>(() => {
    try {
      return window.sessionStorage.getItem(DEMO_SEEN_KEY) ? 'closed' : 'picker'
    } catch {
      return 'picker'
    }
  })
  const [watchDemoId, setWatchDemoId] = useState<string>('demo_captioned_output')
  const [localDuration, setLocalDuration] = useState<number | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const [startSec, setStartSec] = useState(0)
  const [endSec, setEndSec] = useState(45)
  const [templateId, setTemplateId] = useState<CaptionTemplateId>('raj_serif_glow')
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | '1:1'>('9:16')
  const [framingMode, setFramingMode] = useState<FramingMode>('auto')
  const [targetLanguage, setTargetLanguage] = useState('Hindi')
  const [dubbingEnabled, setDubbingEnabled] = useState(false)
  const [speakerGender, setSpeakerGender] = useState<'auto' | 'male' | 'female'>('auto')

  const [showMore, setShowMore] = useState(false)
  const [title, setTitle] = useState('')
  const [clipCount, setClipCount] = useState(1)
  const [captionsEnabled, setCaptionsEnabled] = useState(true)
  const [transcriptText, setTranscriptText] = useState('')
  const [instructions, setInstructions] = useState('')

  useEffect(() => {
    if (!loaded) {
      void loadStudio()
    }
  }, [loaded, loadStudio])

  useEffect(() => {
    let active = true
    void fetchStudioDemos()
      .then((list) => {
        if (active && list.length > 0) {
          setDemos(list)
        }
      })
      .catch(() => {
        // keep fallback Cloudinary demo clips
      })
    return () => {
      active = false
    }
  }, [])

  const closeDemoModal = () => {
    setDemoModalMode('closed')
    try {
      window.sessionStorage.setItem(DEMO_SEEN_KEY, '1')
    } catch {
      // ignore storage errors
    }
  }

  useEffect(() => {
    if (demoModalMode === 'closed') {return}
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeDemoModal()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [demoModalMode])

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl)
      }
    }
  }, [localPreviewUrl])

  const handleLoadDemoClip = (demo?: DemoClipInfo) => {
    const chosen =
      demo ?? demos.find((d) => d.id === 'demo_dubbed_sample') ?? demos[0] ?? FALLBACK_DEMOS[1]!
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl)
      setLocalPreviewUrl(null)
    }
    setSourceType('upload')
    setUploadedMeta(null)
    setSelectedDemo(chosen)
    setSourceUrl(`${chosen.label} (Demo)`)
    setTitle('Demo Clip')
    setTemplateId(chosen.defaultTemplateId)
    setTargetLanguage(chosen.defaultLanguage)
    setAspectRatio('9:16')
    setFramingMode('auto')
    setDubbingEnabled(false)
    setCaptionsEnabled(true)
    setStartSec(0)
    setEndSec(chosen.durationSec || 30)
    setLocalDuration(chosen.durationSec || 30)
    closeDemoModal()
  }

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null
  const prevActiveIdRef = useRef<string | null>(activeProjectId)
  useEffect(() => {
    const prev = prevActiveIdRef.current
    prevActiveIdRef.current = activeProjectId
    if (prev !== null && activeProjectId === null) {
      setUploadedMeta(null)
      setSelectedDemo(null)
      setLocalPreviewUrl((oldUrl) => {
        if (oldUrl) {URL.revokeObjectURL(oldUrl)}
        return null
      })
      setLocalDuration(null)
      setSourceUrl('')
      setVideoMeta(null)
      setInspectError(null)
      setUploadError(null)
      setTitle('')
      setStartSec(0)
      setEndSec(45)
      setTranscriptText('')
      setInstructions('')
      setDubbingEnabled(false)
      setSpeakerGender('auto')
      setCaptionsEnabled(true)
    }
  }, [activeProjectId])
  useEffect(() => {
    if (activeProject && demoModalMode === 'picker') {
      setDemoModalMode('closed')
    }
  }, [activeProject, demoModalMode])
  const runningProjectId = activeProject?.jobStatus === 'running' ? activeProject.id : null
  useEffect(() => {
    if (!runningProjectId) {return}
    const timer = window.setInterval(() => void pollProject(runningProjectId), 1200)
    return () => window.clearInterval(timer)
  }, [runningProjectId, pollProject])

  const handleInspect = async () => {
    const clean = sourceUrl.trim()
    if (!clean) {return}
    setInspecting(true)
    setInspectError(null)
    try {
      const meta = await inspectYouTubeMeta(clean)
      setVideoMeta(meta)
      if (!title) {setTitle(meta.title)}
      const dur = meta.durationSec ?? 300
      setStartSec(0)
      setEndSec(Math.min(dur, 45))
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Could not fetch video info')
    } finally {
      setInspecting(false)
    }
  }

  const handleLocalFile = async (file: File | undefined) => {
    if (!file) {return}
    setUploadError(null)
    setUploading(true)
    // Keep object URL for instant inline video preview & read duration locally right in browser
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl)
    }
    const objUrl = URL.createObjectURL(file)
    setSelectedDemo(null)
    setLocalPreviewUrl(objUrl)
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.src = objUrl
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration) && v.duration > 0) {
        const d = Math.round(v.duration)
        setLocalDuration(d)
        setStartSec(0)
        setEndSec(Math.min(d, 45))
      }
    }
    try {
      const meta = await uploadStudioMedia(file)
      setSelectedDemo(null)
      setUploadedMeta(meta)
      setSourceUrl(meta.originalName)
      if (!title) {setTitle(meta.originalName.replace(/\.[^.]+$/, ''))}
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (creating || endSec <= startSec) {return}
    await submitProject({
      title: title.trim() || undefined,
      sourceType: selectedDemo ? 'upload' : sourceType,
      sourceUrl: selectedDemo
        ? `${selectedDemo.label} (Demo)`
        : sourceType === 'youtube'
          ? sourceUrl.trim()
          : uploadedMeta?.originalName ?? '',
      demoClipId: selectedDemo?.id,
      uploadedFilename: selectedDemo ? undefined : uploadedMeta?.uploadedFilename,
      uploadedSizeBytes: selectedDemo ? undefined : uploadedMeta?.sizeBytes,
      startTime: formatClock(startSec),
      endTime: formatClock(endSec),
      clipCount,
      targetLanguage,
      aspectRatio,
      framingMode,
      templateId,
      captionsEnabled,
      dubbingEnabled,
      speakerGender,
      transcriptText: transcriptText.trim() || undefined,
      instructions: instructions.trim() || undefined,
    })
  }

  const totalDuration = sourceType === 'youtube' ? videoMeta?.durationSec ?? null : localDuration
  const canSubmit =
    !creating &&
    !uploading &&
    endSec > startSec &&
    (sourceType === 'youtube'
      ? Boolean(sourceUrl.trim())
      : Boolean(uploadedMeta || selectedDemo))
  const activeWatchDemo = demos.find((d) => d.id === watchDemoId) ?? demos[0] ?? FALLBACK_DEMOS[0]!

  return (
    <div className={styles.view}>
      <div className={styles.header}>
        <div className={clsx(styles.headerLeft, siderCollapsed && styles.withCollapsedSider)}>
          <span className={styles.eyebrow}>Content Studio</span>
          <span className={styles.dot} />
          <span className={styles.headerTitle}>
            {activeProject ? activeProject.title : 'New clip'}
          </span>
        </div>

        <div className={styles.toolStrip}>
          <button
            type="button"
            className={styles.tryDemoHeaderBtn}
            onClick={() => setDemoModalMode('picker')}
          >
            Try demo
          </button>
          {tools && (!tools.ytdlp || !tools.ffmpeg) ? (
            <span className={clsx(styles.statusTag, styles.statusFailed)}>
              {!tools.ytdlp && !tools.ffmpeg
                ? 'yt-dlp & ffmpeg missing'
                : !tools.ytdlp
                  ? 'yt-dlp missing'
                  : 'ffmpeg missing'}
            </span>
          ) : null}
        </div>
      </div>

      <div className={styles.scrollArea}>
        {activeProject ? (
          activeProject.jobStatus === 'running' ||
          (activeProject.jobStatus === 'failed' && activeProject.cues.length === 0) ? (
            <WaitingScreen project={activeProject} />
          ) : (
            <OutputScreen project={activeProject} onNew={newProject} />
          )
        ) : (
          <div className={styles.composerWrap}>
            <div className={styles.hero}>
              <h1 className={styles.heroTitle}>Create a clip</h1>
            </div>

            <form className={styles.studioCard} onSubmit={(e) => void handleSubmit(e)}>
              {/* 1. Clean single-row source bar */}
              <div className={styles.sourceBar}>
                {desktopRuntime ? (
                  <div className={styles.segmented} role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sourceType === 'youtube'}
                      className={clsx(styles.segmentBtn, sourceType === 'youtube' && styles.segmentBtnActive)}
                      onClick={() => setSourceType('youtube')}
                    >
                      YouTube
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sourceType === 'upload'}
                      className={clsx(styles.segmentBtn, sourceType === 'upload' && styles.segmentBtnActive)}
                      onClick={() => setSourceType('upload')}
                    >
                      Local
                    </button>
                  </div>
                ) : null}

                {desktopRuntime && sourceType === 'youtube' ? (
                  <>
                    <input
                      className={styles.urlInput}
                      placeholder="Paste YouTube link..."
                      value={sourceUrl}
                      onChange={(e) => {
                        setSourceUrl(e.target.value)
                        setVideoMeta(null)
                      }}
                    />
                    <button
                      type="button"
                      className={styles.inspectBtn}
                      disabled={inspecting || !sourceUrl.trim()}
                      onClick={() => void handleInspect()}
                    >
                      {inspecting ? 'Loading...' : 'Load info'}
                    </button>
                  </>
                ) : selectedDemo ? (
                  <div className={styles.demoLoadedPill}>
                    <span className={styles.demoLoadedText}>
                      <span className={styles.badgePill}>Demo clip loaded</span>
                      <span>{selectedDemo.label}</span>
                    </span>
                    <button
                      type="button"
                      className={styles.demoClearBtn}
                      onClick={() => {
                        setSelectedDemo(null)
                        setSourceUrl('')
                        setTitle('')
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <>
                    <div
                      className={styles.fileDropPill}
                      role="button"
                      tabIndex={0}
                      onClick={() => fileInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          fileInputRef.current?.click()
                        }
                      }}
                    >
                      <span className={styles.fileDropName}>
                        {uploading
                          ? 'Uploading...'
                          : uploadedMeta
                            ? uploadedMeta.originalName
                            : 'Choose video file'}
                      </span>
                      <span className={styles.sectionHint}>
                        {uploadedMeta ? `${(uploadedMeta.sizeBytes / 1048576).toFixed(1)} MB` : 'MP4, MOV, WebM'}
                      </span>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="video/*,audio/*"
                      hidden
                      onChange={(e) => {
                        void handleLocalFile(e.target.files?.[0])
                        e.target.value = ''
                      }}
                    />
                  </>
                )}
              </div>

              {inspectError ? <div className={styles.errorBox}>{inspectError}</div> : null}
              {uploadError ? <div className={styles.errorBox}>{uploadError}</div> : null}

              {sourceType === 'upload' && (localPreviewUrl || selectedDemo) ? (
                <div className={styles.inlinePreviewCard}>
                  <video
                    key={selectedDemo ? selectedDemo.url : localPreviewUrl!}
                    src={selectedDemo ? selectedDemo.url : localPreviewUrl!}
                    controls
                    playsInline
                    preload="metadata"
                    className={styles.inlinePreviewVideo}
                  />
                  <div className={styles.inlinePreviewMeta}>
                    <span className={styles.inlinePreviewName}>
                      {selectedDemo
                        ? `${selectedDemo.label} (Demo clip)`
                        : uploadedMeta?.originalName ?? 'Selected video preview'}
                    </span>
                    <span className={styles.sectionHint}>
                      {localDuration ? `Duration ${formatClock(localDuration)}` : 'Ready to preview'}
                    </span>
                  </div>
                </div>
              ) : null}

              {sourceType === 'youtube' && inspecting ? (
                <div className={styles.metaPreview} aria-busy="true" aria-label="Loading video info">
                  <Skeleton width={92} height={52} radius={8} />
                  <div className={styles.skelLines}>
                    <Skeleton width="68%" height={14} radius={5} />
                    <Skeleton width="38%" height={11} radius={5} />
                  </div>
                </div>
              ) : sourceType === 'youtube' && videoMeta ? (
                <div className={styles.metaPreview}>
                  {videoMeta.thumbnailUrl ? (
                    <img src={videoMeta.thumbnailUrl} alt={videoMeta.title} className={styles.thumb} />
                  ) : null}
                  <div className={styles.metaText}>
                    <span className={styles.metaTitle}>{videoMeta.title}</span>
                    <span className={styles.metaSub}>
                      {videoMeta.uploader ? `${videoMeta.uploader} · ` : ''}
                      {videoMeta.durationSec ? `Duration ${formatClock(videoMeta.durationSec)}` : 'Ready'}
                      {videoMeta.chapters.length > 0 ? ` · ${videoMeta.chapters.length} chapters` : ''}
                    </span>
                  </div>
                </div>
              ) : null}

              {/* 2. Smooth AutoClip-style dual-handle range picker */}
              <SmartRangePicker
                totalDurationSec={totalDuration}
                startSec={startSec}
                endSec={endSec}
                chapters={sourceType === 'youtube' ? videoMeta?.chapters : []}
                onChange={(s, e) => {
                  setStartSec(s)
                  setEndSec(e)
                }}
              />

              <div className={styles.divider} />

              {/* 3. Pure-floating-text caption templates */}
              <div>
                <div className={styles.labelRow}>
                  <span className={styles.groupLabel}>Caption style</span>
                </div>
                <div className={styles.styleStrip}>
                  {templates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      className={clsx(styles.stylePill, tpl.id === templateId && styles.stylePillActive)}
                      onClick={() => setTemplateId(tpl.id)}
                    >
                      <div className={styles.styleStage}>
                        {tpl.id === 'cinema_stack' ? (
                          <div className={styles.cinemaMiniStack}>
                            <span className={styles.cinemaMiniSmall} style={{ alignSelf: 'flex-start' }}>
                              Apne aap
                            </span>
                            <span className={styles.cinemaMiniHero}>JEEVAN</span>
                            <span className={styles.cinemaMiniSmall} style={{ alignSelf: 'flex-end' }}>
                              mein wo
                            </span>
                          </div>
                        ) : tpl.id === 'raj_serif_glow' ? (
                          <div className={styles.rajSerifMiniStack}>
                            <span className={styles.rajSerifMiniTop}>Talentless</span>
                            <span className={styles.rajSerifMiniBot}>person in the room</span>
                          </div>
                        ) : tpl.id === 'editorial_kinetic' ? (
                          <div className={styles.edKineticMiniStack}>
                            <span className={styles.edKineticMiniScript}>build</span>
                            <span className={styles.edKineticMiniMid}>this on</span>
                            <span className={styles.edKineticMiniPunch}>BLINDERS</span>
                          </div>
                        ) : (
                          <span
                            className={clsx(tpl.glow && styles.captionGlowWhite)}
                            style={{ color: tpl.textColor }}
                          >
                            {renderStyledSample(tpl.sampleLine, tpl.sampleEmphasis, tpl)}
                          </span>
                        )}
                      </div>
                      <div className={styles.styleNameRow}>
                        <span className={styles.styleName}>{tpl.name}</span>
                        {tpl.recommended ? (
                          <span className={styles.recBadge}>Recommended</span>
                        ) : null}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. One clean row of essential controls */}
              <div className={styles.controlsStrip}>
                <div className={styles.controlGroup}>
                  <span className={styles.controlLabel}>Ratio</span>
                  <div className={styles.segmented}>
                    {(['9:16', '16:9', '1:1'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        className={clsx(styles.segmentBtn, aspectRatio === r && styles.segmentBtnActive)}
                        onClick={() => setAspectRatio(r)}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={clsx(styles.controlGroup, aspectRatio !== '9:16' && styles.controlDisabled)}>
                  <span className={styles.controlLabel}>Framing</span>
                  <div className={styles.segmented}>
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'track', label: 'Track' },
                        { id: 'split', label: 'Split' },
                        { id: 'center', label: 'Center' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        disabled={aspectRatio !== '9:16'}
                        className={clsx(styles.segmentBtn, framingMode === f.id && styles.segmentBtnActive)}
                        onClick={() => setFramingMode(f.id)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.controlGroup}>
                  <span className={styles.controlLabel}>Language</span>
                  <select
                    className={styles.select}
                    value={targetLanguage}
                    onChange={(e) => setTargetLanguage(e.target.value)}
                  >
                    {LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.controlGroup}>
                  <span className={styles.controlLabel}>Voiceover</span>
                  <button
                    type="button"
                    className={clsx(styles.dubToggle, dubbingEnabled && styles.dubToggleActive)}
                    onClick={() => setDubbingEnabled((d) => !d)}
                  >
                    <span className={clsx(styles.dubDot, dubbingEnabled && styles.dubDotActive)} />
                    {dubbingEnabled ? `Dub (${targetLanguage})` : 'Original'}
                  </button>
                </div>

                {dubbingEnabled ? (
                  <div className={styles.controlGroup}>
                    <span className={styles.controlLabel}>Speaker</span>
                    <div className={styles.segmented}>
                      {(
                        [
                          { id: 'auto', label: 'Auto' },
                          { id: 'male', label: 'Male' },
                          { id: 'female', label: 'Female' },
                        ] as const
                      ).map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          className={clsx(
                            styles.segmentBtn,
                            speakerGender === g.id && styles.segmentBtnActive
                          )}
                          onClick={() => setSpeakerGender(g.id)}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Progressive disclosure for power options */}
              <button
                type="button"
                className={styles.moreBtn}
                onClick={() => setShowMore((s) => !s)}
              >
                {showMore ? '− Hide more options' : '+ More options'}
              </button>

              {showMore ? (
                <div className={styles.moreGrid}>
                  <div className={styles.controlGroup}>
                    <span className={styles.controlLabel}>Project title (optional)</span>
                    <input
                      className={styles.input}
                      placeholder="Auto-generated if blank"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <div className={styles.controlGroup}>
                    <span className={styles.controlLabel}>Target clips</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      className={styles.input}
                      value={clipCount}
                      onChange={(e) => setClipCount(Number(e.target.value) || 1)}
                    />
                  </div>
                  <div className={styles.controlGroup}>
                    <span className={styles.controlLabel}>Manual transcript override</span>
                    <textarea
                      className={styles.textarea}
                      placeholder="Optional — leave empty for auto Sarvam word sync"
                      value={transcriptText}
                      onChange={(e) => setTranscriptText(e.target.value)}
                    />
                  </div>
                  <div className={styles.controlGroup}>
                    <span className={styles.controlLabel}>Editorial note</span>
                    <textarea
                      className={styles.textarea}
                      placeholder="Optional focus or tone hint..."
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                    />
                  </div>
                  <label className={styles.checkInline}>
                    <input
                      type="checkbox"
                      checked={captionsEnabled}
                      onChange={(e) => setCaptionsEnabled(e.target.checked)}
                    />
                    Burn animated captions into MP4
                  </label>
                </div>
              ) : null}

              {error ? <div className={styles.errorBox}>{error}</div> : null}

              <div className={styles.actionBar}>
                <span className={styles.selectionSummary}>
                  {formatClock(Math.max(0, endSec - startSec))} selected
                </span>
                <Button type="submit" variant="default" size="lg" className="h-11 px-5" disabled={!canSubmit}>
                  {creating ? 'Starting...' : selectedDemo ? 'Generate' : 'Create clip'}
                </Button>
              </div>
            </form>
          </div>
        )}
      </div>

      {demoModalMode !== 'closed' ? (
        <div
          className={styles.demoBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label="Content Studio Demo Options"
          onClick={(e) => {
            if (e.target === e.currentTarget) {closeDemoModal()}
          }}
        >
          <div className={clsx(styles.demoModal, demoModalMode === 'watch' && styles.demoModalWide)}>
            {demoModalMode === 'picker' ? (
              <>
                <div className={styles.demoModalHeader}>
                  <div>
                    <h2 className={styles.demoModalTitle}>Try Content Studio</h2>
                    <p className={styles.demoModalSub}>
                      Pick how you want to explore captions and Indian-language dubbing.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close"
                    className={styles.demoCloseBtn}
                    onClick={closeDemoModal}
                  >
                    ×
                  </button>
                </div>

                <div className={styles.demoOptionList}>
                  <button
                    type="button"
                    className={clsx(styles.demoOptionCard, styles.demoOptionPrimary)}
                    onClick={() => setDemoModalMode('watch')}
                  >
                    <span className={styles.demoOptionTitle}>Watch demo</span>
                    <span className={styles.demoOptionDesc}>
                      Play real pre-rendered captioned and dubbed output clips immediately.
                    </span>
                  </button>

                  <button
                    type="button"
                    className={styles.demoOptionCard}
                    onClick={() => handleLoadDemoClip()}
                  >
                    <span className={styles.demoOptionTitle}>Try with demo clip</span>
                    <span className={styles.demoOptionDesc}>
                      Pre-fills a sample video and caption style so you only click Generate.
                    </span>
                  </button>

                  <button
                    type="button"
                    className={styles.demoOptionCard}
                    onClick={closeDemoModal}
                  >
                    <span className={styles.demoOptionTitle}>Try by yourself</span>
                    <span className={styles.demoOptionDesc}>
                      Upload your own MP4, MOV, or WebM video and configure everything manually.
                    </span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className={styles.demoModalHeader}>
                  <div>
                    <h2 className={styles.demoModalTitle}>Demo output preview</h2>
                    <p className={styles.demoModalSub}>{activeWatchDemo.description}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close"
                    className={styles.demoCloseBtn}
                    onClick={closeDemoModal}
                  >
                    ×
                  </button>
                </div>

                <div className={styles.segmented} role="tablist" aria-label="Sample clips">
                  {demos.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      role="tab"
                      aria-selected={activeWatchDemo.id === d.id}
                      className={clsx(
                        styles.segmentBtn,
                        activeWatchDemo.id === d.id && styles.segmentBtnActive
                      )}
                      onClick={() => setWatchDemoId(d.id)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>

                <div className={styles.demoVideoWrap}>
                  <video
                    key={activeWatchDemo.id}
                    src={activeWatchDemo.url}
                    controls
                    playsInline
                    preload="metadata"
                    className={styles.demoVideo}
                  />
                </div>

                <div className={styles.demoPlayerFooter}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={styles.demoDownloadLink}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setDemoModalMode('picker')}
                    >
                      Back
                    </button>
                    <a
                      href={activeWatchDemo.url}
                      download={`${activeWatchDemo.id}.mp4`}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.demoDownloadLink}
                    >
                      Download MP4
                    </a>
                  </div>
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    className="h-9 px-4"
                    onClick={() => handleLoadDemoClip(activeWatchDemo)}
                  >
                    Try with this clip
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
