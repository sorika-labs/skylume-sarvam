import clsx from 'clsx'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { API_ORIGIN } from '../../services/api/client.js'
import { Button } from '../../components/base/Button.js'
import {
  uploadStudioMedia,
  type CaptionTemplate,
  type CaptionTemplateId,
  type ContentProject,
} from './contentStudioApi.js'
import { useContentStudioStore } from './contentStudioStore.js'
import styles from './ContentStudioView.module.css'

const LANGUAGES = ['English', 'Hindi', 'Hinglish', 'Tamil', 'Telugu', 'Bengali', 'Marathi', 'Kannada']

function parseTimeSec(raw: string): number | null {
  const clean = raw.trim()
  if (!clean) {return null}
  if (!clean.includes(':')) {
    const n = Number(clean)
    return Number.isFinite(n) && n >= 0 ? n : null
  }
  const parts = clean.split(':').map((p) => Number(p.trim()))
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) {return null}
  if (parts.length === 2) {return parts[0] * 60 + parts[1]}
  if (parts.length === 3) {return parts[0] * 3600 + parts[1] * 60 + parts[2]}
  return null
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function renderStyledCaption(line: string, emphasis: string, template: CaptionTemplate) {
  if (!emphasis.trim()) {return line}
  const lowerLine = line.toLowerCase()
  const lowerEm = emphasis.toLowerCase()
  const idx = lowerLine.indexOf(lowerEm)
  if (idx === -1) {return line}
  const before = line.slice(0, idx)
  const match = line.slice(idx, idx + emphasis.length)
  const after = line.slice(idx + emphasis.length)
  const highlightStyle =
    template.animation === 'glow'
      ? {
          color: template.accentColor,
          fontWeight: 600,
          textShadow: '0 0 12px rgba(255, 224, 102, 0.62), 0 0 4px rgba(255, 224, 102, 0.45)',
        }
      : {
          color: template.accentColor,
          fontWeight: 600,
        }

  return (
    <>
      {before}
      <span className={styles.emphasisInline} style={highlightStyle}>
        {match}
      </span>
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
    return renderStyledCaption(cue.text, cue.emphasis, template)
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

const WaitingPipelineScreen = ({ project }: { project: ContentProject }) => {
  const [elapsedSec, setElapsedSec] = useState(0)

  useEffect(() => {
    const startMs = new Date(project.startedAt).getTime()
    const tick = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)))
    tick()
    if (project.jobStatus !== 'running') {return}
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [project.startedAt, project.jobStatus])

  const isFailed = project.jobStatus === 'failed'

  return (
    <div className={styles.waitingWrap}>
      <div className={styles.waitingHero}>
        <div className={styles.waitingTop}>
          <div className={styles.waitingTitleGroup}>
            <span className={styles.waitingEyebrow}>
              <span className={styles.pulseOrb} />
              {isFailed ? 'Pipeline stopped' : 'Processing pipeline'}
            </span>
            <h1 className={styles.waitingTitle}>{project.title}</h1>
            <span className={styles.waitingStepText}>{project.currentStepLabel}</span>
          </div>
          <span className={styles.pctBadge}>{project.progressPct}%</span>
        </div>

        <div className={styles.progressTrack} role="progressbar" aria-valuenow={project.progressPct} aria-valuemin={0} aria-valuemax={100}>
          <div className={styles.progressFill} style={{ width: `${project.progressPct}%` }} />
        </div>

        <div className={styles.waitingMetaRow}>
          <span>
            Window: {project.startLabel}–{project.endLabel} ({formatClock(project.durationSec)}) ·{' '}
            {project.template.name} · {project.targetLanguage}
          </span>
          <span>Elapsed {formatClock(elapsedSec)}</span>
        </div>

        {project.errorMessage ? <div className={styles.errorBox}>{project.errorMessage}</div> : null}
      </div>

      <div className={styles.panel}>
        <span className={styles.sectionTitle}>Live Stages</span>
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
                <span className={styles.templateName}>{stage.label}</span>
                <span className={styles.cueNote}>{stage.detail}</span>
              </div>
              <span
                className={clsx(
                  styles.statusTag,
                  stage.status === 'completed' && styles.statusDone,
                  stage.status === 'failed' && styles.statusFailed
                )}
              >
                {stage.status === 'running'
                  ? 'Running'
                  : stage.status === 'completed'
                    ? 'Done'
                    : stage.status === 'failed'
                      ? 'Failed'
                      : stage.status === 'queued'
                        ? 'Queued'
                        : stage.status === 'ready'
                          ? 'Ready'
                          : 'Pending'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {project.logs.length > 0 ? (
        <div className={styles.panel}>
          <span className={styles.sectionTitle}>Activity Log</span>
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

      <div className={styles.sectionHint} style={{ textAlign: 'center' }}>
        This job is saved in your sidebar History — feel free to switch to Coding or Work while it finishes.
      </div>
    </div>
  )
}

const ProjectStudioPreview = ({
  project,
  onNew,
}: {
  project: ContentProject
  onNew: () => void
}) => {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [currentSec, setCurrentSec] = useState(0)
  const [playing, setPlaying] = useState(false)
  const fullMediaUrl = project.mediaUrl ? `${API_ORIGIN}${project.mediaUrl}` : null
  const fullSrtUrl = project.srtUrl ? `${API_ORIGIN}${project.srtUrl}` : null

  useEffect(() => {
    setCurrentSec(0)
    setPlaying(false)
  }, [project.id])

  useEffect(() => {
    if (fullMediaUrl || !playing) {return}
    const timer = window.setInterval(() => {
      setCurrentSec((prev) => {
        if (prev + 0.25 >= project.durationSec) {
          setPlaying(false)
          return project.durationSec
        }
        return prev + 0.25
      })
    }, 250)
    return () => window.clearInterval(timer)
  }, [fullMediaUrl, playing, project.durationSec])

  const seekTo = (sec: number) => {
    setCurrentSec(sec)
    if (videoRef.current) {
      videoRef.current.currentTime = sec
    } else {
      setPlaying(false)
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
    <div className={styles.formGrid}>
      <div className={styles.outputBanner}>
        <div className={styles.cueBody}>
          <span className={styles.sectionTitle}>Output Ready — {project.title}</span>
          <span className={styles.cueNote}>
            Window {project.startLabel}–{project.endLabel} ({formatClock(project.durationSec)}) ·{' '}
            {project.template.name} · {project.targetLanguage} · {project.aspectRatio}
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
          <Button variant="outlined" size="s" onClick={onNew}>
            + New task
          </Button>
        </div>
      </div>

      <div className={styles.resultGrid}>
      <div className={styles.previewCard}>
        <div className={styles.panelHeader}>
          <span className={styles.sectionTitle}>
            {fullMediaUrl ? 'Rendered Clip Preview' : 'Template Preview'}
          </span>
          <span className={styles.sectionHint}>{project.template.name}</span>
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
          ) : (
            <>
              <span className={styles.stageBadge}>
                {project.aspectRatio} · {project.targetLanguage}
              </span>
              <span className={styles.stageClock}>
                {formatClock(currentSec)} / {formatClock(project.durationSec)}
              </span>

              {activeCue ? (
                <div
                  className={clsx(
                    styles.stageOverlay,
                    project.template.position === 'middle' ? styles.stageMiddle : styles.stageBottom
                  )}
                >
                  <div
                    key={activeCue.id}
                    className={clsx(styles.captionPill, styles.captionEnter)}
                    style={{
                      color: project.template.textColor,
                      backgroundColor: project.template.bgColor,
                      borderRadius: project.template.pillRadius,
                      fontFamily: project.template.fontFamily,
                      fontSize: project.aspectRatio === '16:9' ? 14 : 16,
                    }}
                  >
                    {renderWordSyncedCaption(activeCue, currentSec, project.template)}
                  </div>
                </div>
              ) : (
                <span className={styles.sectionHint}>No cues generated</span>
              )}
            </>
          )}
        </div>

        {!fullMediaUrl ? (
          <div className={styles.scrubberRow}>
            <button
              type="button"
              className={styles.playBtn}
              onClick={() => {
                if (currentSec >= project.durationSec) {setCurrentSec(0)}
                setPlaying((p) => !p)
              }}
            >
              {playing ? 'Pause' : 'Play'}
            </button>
            <input
              type="range"
              className={styles.scrubber}
              min={0}
              max={Math.max(1, project.durationSec)}
              step={0.25}
              value={currentSec}
              onChange={(e) => seekTo(Number(e.target.value))}
            />
          </div>
        ) : null}

        {fullMediaUrl || fullSrtUrl ? (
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
          </div>
        ) : null}
      </div>

      <div className={styles.rightStack}>
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <span className={styles.sectionTitle}>Interactive Timeline Cues</span>
            <span className={styles.sectionHint}>
              {project.captionSource === 'youtube_captions'
                ? 'Source: YouTube captions'
                : 'Source: Sarvam ASR (saaras:v4)'}
            </span>
          </div>
          <div className={styles.cueList}>
            {project.cues.map((cue) => {
              const isActive = activeCue?.id === cue.id
              return (
                <button
                  key={cue.id}
                  type="button"
                  className={clsx(styles.cueRow, isActive && styles.cueRowActive)}
                  onClick={() => seekTo(cue.startSec)}
                >
                  <span className={styles.cueTime}>
                    {cue.startLabel}–{cue.endLabel}
                  </span>
                  <div className={styles.cueBody}>
                    <span className={styles.cueText}>{cue.text}</span>
                    {cue.note ? <span className={styles.cueNote}>{cue.note}</span> : null}
                  </div>
                  <span className={styles.cueTag}>{cue.overlayType}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <span className={styles.sectionTitle}>Pipeline Stages</span>
            <span className={styles.windowBadge}>
              Window: {project.startLabel} – {project.endLabel} ({formatClock(project.durationSec)})
            </span>
          </div>
          <div className={styles.stageList}>
            {project.stages.map((stage, idx) => (
              <div key={stage.id} className={styles.pipelineRow}>
                <span className={styles.stepDot}>{idx + 1}</span>
                <div className={styles.cueBody}>
                  <span className={styles.templateName}>{stage.label}</span>
                  <span className={styles.cueNote}>{stage.detail}</span>
                </div>
                <span
                  className={clsx(
                    styles.statusTag,
                    stage.status === 'completed' && styles.statusDone,
                    stage.status === 'failed' && styles.statusFailed
                  )}
                >
                  {stage.status === 'completed'
                    ? 'Done'
                    : stage.status === 'failed'
                      ? 'Failed'
                      : stage.status === 'ready'
                        ? 'Ready'
                        : 'Pending'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {project.rangeSpec ? (
          <div className={styles.panel}>
            <div className={styles.panelHeader}>
              <span className={styles.sectionTitle}>Partial Window Download Spec</span>
              <span className={styles.sectionHint}>Only selected segment — never full video</span>
            </div>
            <pre className={styles.codeBox}>{project.rangeSpec.commandPreview}</pre>
          </div>
        ) : null}

        {project.hookIdeas.length > 0 ? (
          <div className={styles.panel}>
            <span className={styles.sectionTitle}>Clip &amp; Hook Angles</span>
            <div className={styles.cueList}>
              {project.hookIdeas.map((idea, idx) => (
                <div key={idx} className={styles.windowBadge}>
                  {idea}
                </div>
              ))}
            </div>
          </div>
        ) : null}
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

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [sourceType, setSourceType] = useState<'youtube' | 'upload'>('youtube')
  const [sourceUrl, setSourceUrl] = useState('')
  const [uploadedMeta, setUploadedMeta] = useState<{
    uploadedFilename: string
    originalName: string
    sizeBytes: number
  } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [startTime, setStartTime] = useState('01:00')
  const [endTime, setEndTime] = useState('02:00')
  const [clipCount, setClipCount] = useState(3)
  const [targetLanguage, setTargetLanguage] = useState('English')
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | '1:1'>('9:16')
  const [templateId, setTemplateId] = useState<CaptionTemplateId>('minimal_glass')
  const [captionsEnabled, setCaptionsEnabled] = useState(true)
  const [dubbingEnabled, setDubbingEnabled] = useState(false)
  const [transcriptText, setTranscriptText] = useState('')
  const [instructions, setInstructions] = useState('')

  useEffect(() => {
    if (!loaded) {
      void loadStudio()
    }
  }, [loaded, loadStudio])

  const windowSec = useMemo(() => {
    const s = parseTimeSec(startTime)
    const e = parseTimeSec(endTime)
    if (s === null || e === null || e <= s) {return null}
    return e - s
  }, [startTime, endTime])

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null

  // Poll backend smoothly only while a job is running
  const runningProjectId = activeProject?.jobStatus === 'running' ? activeProject.id : null
  useEffect(() => {
    if (!runningProjectId) {return}
    const timer = window.setInterval(() => {
      void pollProject(runningProjectId)
    }, 1200)
    return () => window.clearInterval(timer)
  }, [runningProjectId, pollProject])

  const handleFileChange = async (file: File | undefined) => {
    if (!file) {return}
    setUploading(true)
    setUploadError(null)
    try {
      const meta = await uploadStudioMedia(file)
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
    if (creating || windowSec === null) {return}
    await submitProject({
      title: title.trim() || undefined,
      sourceType,
      sourceUrl: sourceType === 'youtube' ? sourceUrl.trim() : uploadedMeta?.originalName ?? '',
      uploadedFilename: uploadedMeta?.uploadedFilename,
      uploadedSizeBytes: uploadedMeta?.sizeBytes,
      startTime,
      endTime,
      clipCount,
      targetLanguage,
      aspectRatio,
      templateId,
      captionsEnabled,
      dubbingEnabled,
      transcriptText: transcriptText.trim() || undefined,
      instructions: instructions.trim() || undefined,
    })
  }

  const canSubmit =
    !creating &&
    !uploading &&
    windowSec !== null &&
    (sourceType === 'youtube' ? Boolean(sourceUrl.trim()) : Boolean(uploadedMeta))

  return (
    <div className={styles.view}>
      <div className={styles.header}>
        <div className={clsx(styles.headerLeft, siderCollapsed && styles.withCollapsedSider)}>
          <span className={styles.eyebrow}>Content Studio</span>
          <span className={styles.dot} />
          <span className={styles.headerTitle}>
            {activeProject ? activeProject.title : 'New Pipeline'}
          </span>
        </div>

        <div className={styles.toolStrip}>
          <span className={styles.toolChip} title="Used for partial YouTube segment downloads">
            <span className={clsx(styles.toolDot, tools?.ytdlp && styles.toolDotOk)} />
            yt-dlp
          </span>
          <span className={styles.toolChip} title="Used for trimming and MP4 rendering">
            <span className={clsx(styles.toolDot, tools?.ffmpeg && styles.toolDotOk)} />
            ffmpeg
          </span>
          <span className={styles.toolChip} title="Sarvam 105B interactive template planner">
            <span className={clsx(styles.toolDot, styles.toolDotOk)} />
            Sarvam 105B
          </span>
        </div>
      </div>

      <div className={styles.scrollArea}>
        <div className={styles.container}>
          {activeProject ? (
            activeProject.jobStatus === 'running' ||
            (activeProject.jobStatus === 'failed' && activeProject.cues.length === 0) ? (
              <WaitingPipelineScreen project={activeProject} />
            ) : (
              <ProjectStudioPreview project={activeProject} onNew={newProject} />
            )
          ) : (
            <>
              <div className={styles.hero}>
                <h1 className={styles.heroTitle}>Clean Video Pipeline</h1>
                <p className={styles.heroSubtitle}>
                  Select only the exact time range you want — never the full video. YouTube links
                  use captions directly; local uploads route to ASR.
                </p>
              </div>

              <form className={styles.formGrid} onSubmit={(e) => void handleSubmit(e)}>
                <div className={styles.panel}>
                  <div className={styles.panelHeader}>
                    <span className={styles.sectionTitle}>1. Source &amp; Time Window</span>
                    <div className={styles.segmented} role="tablist">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sourceType === 'youtube'}
                        className={clsx(
                          styles.segmentBtn,
                          sourceType === 'youtube' && styles.segmentBtnActive
                        )}
                        onClick={() => setSourceType('youtube')}
                      >
                        YouTube URL
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sourceType === 'upload'}
                        className={clsx(
                          styles.segmentBtn,
                          sourceType === 'upload' && styles.segmentBtnActive
                        )}
                        onClick={() => setSourceType('upload')}
                      >
                        Local Video
                      </button>
                    </div>
                  </div>

                  {sourceType === 'youtube' ? (
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="cs-url">
                        YouTube Link
                      </label>
                      <input
                        id="cs-url"
                        className={styles.input}
                        placeholder="https://www.youtube.com/watch?v=..."
                        value={sourceUrl}
                        onChange={(e) => setSourceUrl(e.target.value)}
                      />
                      <span className={styles.sectionHint}>
                        Transcript path: YouTube captions trimmed to your selected window
                      </span>
                    </div>
                  ) : (
                    <>
                      <div
                        className={styles.dropzone}
                        role="button"
                        tabIndex={0}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <div>
                          <div className={styles.dropTitle}>
                            {uploading
                              ? 'Uploading video...'
                              : uploadedMeta
                                ? uploadedMeta.originalName
                                : 'Choose a local video or audio file'}
                          </div>
                          <div className={styles.dropMeta}>
                            {uploadedMeta
                              ? `${(uploadedMeta.sizeBytes / (1024 * 1024)).toFixed(1)} MB · Stored locally · Routes to ASR (STT)`
                              : 'MP4, MOV, MKV, WebM · Routes to local ASR for word timestamps'}
                          </div>
                        </div>
                        <span className={styles.windowBadge}>Browse</span>
                      </div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="video/*,audio/*"
                        hidden
                        onChange={(e) => {
                          void handleFileChange(e.target.files?.[0])
                          e.target.value = ''
                        }}
                      />
                      {uploadError ? <div className={styles.errorBox}>{uploadError}</div> : null}
                    </>
                  )}

                  <div className={styles.row3}>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="cs-start">
                        Start (MM:SS)
                      </label>
                      <input
                        id="cs-start"
                        className={styles.input}
                        placeholder="01:00"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                      />
                    </div>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="cs-end">
                        End (MM:SS)
                      </label>
                      <input
                        id="cs-end"
                        className={styles.input}
                        placeholder="02:00"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                      />
                    </div>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="cs-title">
                        Project Title (optional)
                      </label>
                      <input
                        id="cs-title"
                        className={styles.input}
                        placeholder="e.g. Founder Podcast Clip"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className={styles.footerBar}>
                    <span className={styles.windowBadge}>
                      {windowSec !== null
                        ? `Selected window: ${formatClock(windowSec)} (partial download only)`
                        : 'End time must be after start time'}
                    </span>
                  </div>
                </div>

                <div className={styles.panel}>
                  <div className={styles.panelHeader}>
                    <span className={styles.sectionTitle}>2. Soft Caption Template</span>
                    <span className={styles.sectionHint}>Clean typography · zero clutter</span>
                  </div>

                  <div className={styles.templateGrid}>
                    {templates.map((tpl) => {
                      const active = tpl.id === templateId
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          className={clsx(
                            styles.templateCard,
                            active && styles.templateCardActive
                          )}
                          onClick={() => setTemplateId(tpl.id)}
                        >
                          <div className={styles.templatePreviewStage}>
                            <span
                              className={clsx(
                                styles.captionPill,
                                tpl.glow && styles.captionGlowWhite
                              )}
                              style={{
                                color: tpl.textColor,
                                fontFamily: tpl.fontFamily,
                              }}
                            >
                              {renderStyledCaption(tpl.sampleLine, tpl.sampleEmphasis, tpl)}
                            </span>
                          </div>
                          <div className={styles.templateMeta}>
                            <span className={styles.templateName}>{tpl.name}</span>
                            <span className={styles.templateTagline}>{tpl.tagline}</span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className={styles.panel}>
                  <span className={styles.sectionTitle}>3. Clips &amp; Language</span>
                  <div className={styles.row3}>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="cs-clips">
                        Clip Count
                      </label>
                      <input
                        id="cs-clips"
                        type="number"
                        min={1}
                        max={10}
                        className={styles.input}
                        value={clipCount}
                        onChange={(e) => setClipCount(Number(e.target.value) || 1)}
                      />
                    </div>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="cs-lang">
                        Language
                      </label>
                      <select
                        id="cs-lang"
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
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="cs-ratio">
                        Aspect Ratio
                      </label>
                      <select
                        id="cs-ratio"
                        className={styles.select}
                        value={aspectRatio}
                        onChange={(e) =>
                          setAspectRatio(e.target.value as '9:16' | '16:9' | '1:1')
                        }
                      >
                        <option value="9:16">9:16 Vertical</option>
                        <option value="16:9">16:9 Landscape</option>
                        <option value="1:1">1:1 Square</option>
                      </select>
                    </div>
                  </div>

                  <div className={styles.toggleRow}>
                    <label className={styles.toggleLabel}>
                      <input
                        type="checkbox"
                        checked={captionsEnabled}
                        onChange={(e) => setCaptionsEnabled(e.target.checked)}
                      />
                      Interactive timed captions
                    </label>
                    <label className={styles.toggleLabel}>
                      <input
                        type="checkbox"
                        checked={dubbingEnabled}
                        onChange={(e) => setDubbingEnabled(e.target.checked)}
                      />
                      Translate &amp; dub ({targetLanguage})
                    </label>
                  </div>

                  <div className={styles.row2}>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="cs-transcript">
                        Transcript / Captions Snippet (optional)
                      </label>
                      <textarea
                        id="cs-transcript"
                        className={styles.textarea}
                        placeholder="Paste sample captions to preview real timed cues right now..."
                        value={transcriptText}
                        onChange={(e) => setTranscriptText(e.target.value)}
                      />
                    </div>
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor="cs-notes">
                        Pacing / Focus Note (optional)
                      </label>
                      <textarea
                        id="cs-notes"
                        className={styles.textarea}
                        placeholder="e.g. Calm editorial pacing, highlight key stats & takeaways..."
                        value={instructions}
                        onChange={(e) => setInstructions(e.target.value)}
                      />
                    </div>
                  </div>

                  {error ? <div className={styles.errorBox}>{error}</div> : null}

                  <div className={styles.footerBar}>
                    <span className={styles.sectionHint}>
                      Template &amp; timeline cues generated live by Sarvam 105B
                    </span>
                    <Button type="submit" variant="primary" size="m" disabled={!canSubmit}>
                      {creating ? 'Building timeline...' : 'Generate pipeline'}
                    </Button>
                  </div>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
