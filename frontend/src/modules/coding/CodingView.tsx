import clsx from 'clsx'
import { useEffect, useState, type FormEvent } from 'react'
import { LayerStack } from '../../components/affectui/LayerStack.js'
import { Skeleton } from '../../components/affectui/ShimmerLoader.js'
import { ThinkingLoader } from '../../components/affectui/ThinkingLoader.js'
import { ToolCallCard, ToolCallGroup } from '../../components/affectui/ToolCallCard.js'
import { Button } from '../../components/base/Button.js'
import { registerFrontendTool } from '../agent/toolRegistry.js'
import { useModeStore, type AppMode } from '../modeStore.js'
import { useCodingStore } from './codingStore.js'
import { formatBytesCompact, getDisplayCode } from './previewLimits.js'
import { formatFriendlyAgentError, formatToolDisplayName } from './toolActivity.js'
import styles from './CodingView.module.css'

const STARTERS = [
  {
    label: 'SaaS Analytics Dashboard',
    prompt:
      'Build a calm editorial SaaS analytics dashboard with revenue KPIs, interactive timeframe filter (7D/30D/90D), an SVG area chart with hover tooltips, and a searchable/sortable customer table.',
  },
  {
    label: 'Coffee Roaster Landing Page',
    prompt:
      'Build a warm editorial specialty coffee roaster landing page with serif display typography, origin story, interactive roast filter grid, subscription frequency toggle, and newsletter signup form.',
  },
  {
    label: 'Personal Budget Planner',
    prompt:
      'Build a clean interactive personal budget planner where users can add/delete expenses, filter by category, view live SVG spending breakdown bars, and toggle monthly vs yearly targets.',
  },
]

export const CodingView = ({ siderCollapsed }: { siderCollapsed: boolean }) => {
  const tasks = useCodingStore((state) => state.tasks)
  const activeTaskId = useCodingStore((state) => state.activeTaskId)
  const loaded = useCodingStore((state) => state.loaded)
  const creating = useCodingStore((state) => state.creating)
  const error = useCodingStore((state) => state.error)
  const loadTasks = useCodingStore((state) => state.loadTasks)
  const pollTask = useCodingStore((state) => state.pollTask)
  const submitTask = useCodingStore((state) => state.submitTask)
  const iterateTask = useCodingStore((state) => state.iterateTask)
  const newTask = useCodingStore((state) => state.newTask)

  const [prompt, setPrompt] = useState('')
  const [followUp, setFollowUp] = useState('')
  const [canvasTab, setCanvasTab] = useState<'preview' | 'code'>('preview')
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop')
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!loaded) {
      void loadTasks()
    }
  }, [loaded, loadTasks])

  const activeTask = tasks.find((t) => t.id === activeTaskId) ?? null
  const runningId = activeTask?.status === 'running' ? activeTask.id : null

  useEffect(() => {
    if (!runningId) {return}
    const timer = window.setInterval(() => void pollTask(runningId), 1200)
    return () => window.clearInterval(timer)
  }, [runningId, pollTask])

  // Reset selected version to latest whenever active task changes or a new version finishes
  const latestVersionNum = activeTask?.versions.length
    ? activeTask.versions[activeTask.versions.length - 1].version
    : null
  useEffect(() => {
    setSelectedVersion(latestVersionNum)
  }, [activeTask?.id, latestVersionNum])

  // Register CopilotKit-style frontend tools so AI actions can control the live workspace cleanly
  useEffect(() => {
    const cleanups = [
      registerFrontendTool<{ mode: AppMode }>({
        name: 'switch_workspace',
        description: 'Switch between Home, Work, Coding, and Content Studio workspaces.',
        parameters: { mode: 'home | work | coding | content-studio' },
        handler: ({ mode }) => {
          useModeStore.getState().setMode(mode)
          return { ok: true, message: `Switched to ${mode}` }
        },
      }),
      registerFrontendTool<{ viewport: 'desktop' | 'mobile' }>({
        name: 'set_canvas_viewport',
        description: 'Resize the live Coding Canvas preview between desktop and mobile width.',
        parameters: { viewport: 'desktop | mobile' },
        handler: ({ viewport }) => {
          setViewport(viewport)
          return { ok: true, message: `Viewport set to ${viewport}` }
        },
      }),
      registerFrontendTool<{ tab: 'preview' | 'code' }>({
        name: 'switch_canvas_tab',
        description: 'Toggle the Coding Canvas between live Preview and Code view.',
        parameters: { tab: 'preview | code' },
        handler: ({ tab }) => {
          setCanvasTab(tab)
          return { ok: true, message: `Canvas showing ${tab}` }
        },
      }),
      registerFrontendTool<{ prompt: string }>({
        name: 'start_sandbox_build',
        description: 'Launch a new live HTML/CSS/JS sandbox build from a prompt.',
        parameters: { prompt: 'string' },
        handler: async ({ prompt: p }) => {
          await submitTask(p)
          return { ok: true, message: 'Started sandbox build' }
        },
      }),
    ]
    return () => cleanups.forEach((fn) => fn())
  }, [submitTask])

  const activeVersion =
    activeTask?.versions.find((v) => v.version === selectedVersion) ??
    activeTask?.versions[activeTask.versions.length - 1] ??
    null

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    const clean = prompt.trim()
    if (!clean || creating) {return}
    await submitTask(clean)
    setPrompt('')
  }

  const handleIterate = async (e: FormEvent) => {
    e.preventDefault()
    const clean = followUp.trim()
    if (!clean || !activeTask || creating || activeTask.status === 'running') {return}
    await iterateTask(activeTask.id, clean)
    setFollowUp('')
  }

  const handleCopy = async () => {
    if (!activeVersion) {return}
    await navigator.clipboard.writeText(activeVersion.html)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  const handleDownload = () => {
    if (!activeVersion || !activeTask) {return}
    const blob = new Blob([activeVersion.html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    const slug = activeTask.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'site'
    a.download = `${slug}-v${activeVersion.version}.html`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleOpenTab = () => {
    if (!activeVersion) {return}
    const blob = new Blob([activeVersion.html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank', 'noopener,noreferrer')
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  return (
    <div className={styles.view}>
      <div className={styles.header}>
        <div className={clsx(styles.headerLeft, siderCollapsed && styles.withCollapsedSider)}>
          <span className={styles.headerTitle}>
            {activeTask ? activeTask.title : 'Coding'}
          </span>
        </div>
        {activeTask ? (
          <Button variant="outlined" size="m" onClick={newTask}>
            New site
          </Button>
        ) : null}
      </div>

      {!activeTask ? (
        <div className={styles.scrollArea}>
          <div className={styles.emptyContainer}>
            <div className={styles.hero}>
              <h1 className={styles.heroTitle}>Build a website or dashboard</h1>
            </div>

            <form className={styles.emptyCard} onSubmit={(e) => void handleCreate(e)}>
              <textarea
                id="coding-prompt"
                className={styles.textarea}
                placeholder="Describe the site, dashboard, or interactive tool..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    void handleCreate(e)
                  }
                }}
              />

              {error ? <div className={styles.errorBox}>{error}</div> : null}

              <div className={styles.emptyActions}>
                <div className={styles.starterRow}>
                  {STARTERS.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      className={styles.starterChip}
                      onClick={() => setPrompt(s.prompt)}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="l"
                  disabled={!prompt.trim() || creating}
                >
                  {creating ? 'Starting...' : 'Build'}
                </Button>
              </div>
            </form>

            <LayerStack
              items={[
                { title: 'Design brief', hint: 'Palette & type', icon: 'spark' },
                { title: 'Build markup', hint: 'HTML & CSS', icon: 'bolt' },
                { title: 'Add interactivity', hint: 'Vanilla JS', icon: 'plug' },
                { title: 'Craft audit', hint: 'Anti-slop', icon: 'pulse' },
                { title: 'Live canvas', hint: 'Sandbox', icon: 'database' },
              ]}
            />
          </div>
        </div>
      ) : (
        <div className={styles.splitLayout}>
          {/* Left Pane: Agent work trace & follow-up composer */}
          <aside className={styles.agentPane}>
            <div className={styles.agentScroll}>
              <div className={styles.promptCard}>{activeTask.prompt}</div>

              {activeTask.status === 'running' ? (
                <ThinkingLoader
                  variant="plain"
                  size="sm"
                  phases={['Designing layout', 'Writing HTML & CSS', 'Auditing craft']}
                  interval={2800}
                  loop
                />
              ) : activeTask.status === 'failed' ? (
                <div className={styles.errorBox}>
                  {formatFriendlyAgentError(activeTask.errorMessage || 'Build failed.')}
                </div>
              ) : null}

              {activeTask.toolCalls.length > 0 ? (
                <ToolCallGroup
                  defaultOpen={activeTask.status === 'running' || activeTask.versions.length === 0}
                  runningLabel="Building sandbox..."
                >
                  {activeTask.toolCalls.map((tc) => (
                    <ToolCallCard
                      key={tc.id}
                      name={formatToolDisplayName(tc.name)}
                      summary={tc.summary}
                      status={tc.status}
                      startedAt={tc.startedAt}
                      duration={tc.durationMs}
                      args={tc.args}
                      result={tc.result}
                      error={tc.error ? formatFriendlyAgentError(tc.error) : undefined}
                    />
                  ))}
                </ToolCallGroup>
              ) : null}

              {activeTask.designBrief ? (
                <div className={styles.briefCard}>
                  <span className={styles.briefTitle}>{activeTask.designBrief.aesthetic}</span>
                  <div className={styles.swatchRow}>
                    {Object.entries(activeTask.designBrief.palette).map(([key, hex]) => (
                      <span
                        key={key}
                        className={styles.swatch}
                        style={{ backgroundColor: hex }}
                        title={`${key}: ${hex}`}
                      />
                    ))}
                  </div>
                  <span className={styles.briefMeta}>
                    {activeTask.designBrief.fontHeading} + {activeTask.designBrief.fontBody}
                  </span>
                </div>
              ) : null}

              {activeTask.versions.length > 1 ? (
                <div className={styles.versionRow}>
                  {activeTask.versions.map((v) => (
                    <button
                      key={v.version}
                      type="button"
                      className={clsx(
                        styles.versionPill,
                        activeVersion?.version === v.version && styles.versionPillActive
                      )}
                      onClick={() => setSelectedVersion(v.version)}
                    >
                      v{v.version}
                    </button>
                  ))}
                </div>
              ) : null}

              {activeTask.versions
                .filter((v) => v.version > 1)
                .map((v) => (
                  <div key={`msg_${v.version}`} className={styles.iterRow}>
                    <span className={styles.iterTag}>v{v.version}</span>
                    <span>{v.prompt}</span>
                  </div>
                ))}
            </div>

            {activeVersion ? (
              <div className={styles.turnSummaryBar}>
                <span>v{activeVersion.version}</span>
                <span>
                  {activeVersion.auditChecks.filter((c) => c.ok).length}/
                  {activeVersion.auditChecks.length} checks passed
                </span>
                <span>{formatBytesCompact(activeVersion.html.length)}</span>
              </div>
            ) : null}

            <form className={styles.followUpForm} onSubmit={(e) => void handleIterate(e)}>
              <input
                className={styles.followUpInput}
                placeholder="Refine this site..."
                value={followUp}
                disabled={activeTask.status === 'running' || creating}
                onChange={(e) => setFollowUp(e.target.value)}
              />
              <Button
                type="submit"
                variant="primary"
                size="l"
                disabled={!followUp.trim() || activeTask.status === 'running' || creating}
              >
                {activeTask.status === 'running' ? 'Building...' : 'Update'}
              </Button>
            </form>
          </aside>

          {/* Right Pane: Kimi-style Live Sandbox Canvas */}
          <section className={styles.canvasPane}>
            <div className={styles.canvasBar}>
              <div className={styles.segmented}>
                <button
                  type="button"
                  className={clsx(styles.segBtn, canvasTab === 'preview' && styles.segBtnActive)}
                  onClick={() => setCanvasTab('preview')}
                >
                  Preview
                </button>
                <button
                  type="button"
                  className={clsx(styles.segBtn, canvasTab === 'code' && styles.segBtnActive)}
                  onClick={() => setCanvasTab('code')}
                >
                  Code
                </button>
              </div>

              <div className={styles.canvasActions}>
                {canvasTab === 'preview' ? (
                  <div className={styles.segmented}>
                    <button
                      type="button"
                      className={clsx(styles.segBtn, viewport === 'desktop' && styles.segBtnActive)}
                      onClick={() => setViewport('desktop')}
                    >
                      Desktop
                    </button>
                    <button
                      type="button"
                      className={clsx(styles.segBtn, viewport === 'mobile' && styles.segBtnActive)}
                      onClick={() => setViewport('mobile')}
                    >
                      Mobile
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  className={styles.canvasBtn}
                  disabled={!activeVersion}
                  onClick={() => void handleCopy()}
                >
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  className={styles.canvasBtn}
                  disabled={!activeVersion}
                  onClick={handleDownload}
                >
                  Download
                </button>
                <button
                  type="button"
                  className={styles.canvasBtn}
                  disabled={!activeVersion}
                  onClick={handleOpenTab}
                >
                  Open
                </button>
              </div>
            </div>

            <div className={styles.canvasStage}>
              {!activeVersion ? (
                <div className={styles.canvasSkeleton}>
                  <Skeleton width="35%" height={20} radius={6} />
                  <Skeleton width="62%" height={42} radius={8} />
                  <Skeleton width="100%" height={220} radius={12} />
                  <div className={styles.skelRow}>
                    <Skeleton width="100%" height={120} radius={10} />
                    <Skeleton width="100%" height={120} radius={10} />
                  </div>
                </div>
              ) : canvasTab === 'preview' ? (
                <div
                  className={clsx(
                    styles.iframeWrap,
                    viewport === 'mobile' && styles.iframeMobile
                  )}
                >
                  <iframe
                    key={`${activeTask.id}_v${activeVersion.version}`}
                    title={activeTask.title}
                    sandbox="allow-scripts"
                    srcDoc={activeVersion.html}
                    className={styles.iframe}
                  />
                </div>
              ) : (
                <pre className={styles.codeView}>
                  <code>{getDisplayCode(activeVersion.html).text}</code>
                </pre>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
