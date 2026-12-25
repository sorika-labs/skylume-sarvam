import clsx from 'clsx'
import { useEffect, useRef, useState, type FormEvent } from 'react'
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
    label: 'Expense Dashboard',
    prompt:
      'Build a calm expense tracking dashboard in INR with KPI cards, interactive SVG category & trend charts, searchable/sortable table, add/edit/delete expense drawer, and CSV export.',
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

  const chatEndRef = useRef<HTMLDivElement>(null)
  const [prompt, setPrompt] = useState('')
  const [followUp, setFollowUp] = useState('')
  const [canvasTab, setCanvasTab] = useState<'preview' | 'code'>('preview')
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop')
  const [canvasExpanded, setCanvasExpanded] = useState(false)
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

  const latestVersionNum = activeTask?.versions.length
    ? activeTask.versions[activeTask.versions.length - 1].version
    : null

  useEffect(() => {
    setSelectedVersion(latestVersionNum)
    setCanvasExpanded(false)
  }, [activeTask?.id])

  useEffect(() => {
    if (latestVersionNum !== null) {
      setSelectedVersion(latestVersionNum)
    }
  }, [latestVersionNum])

  // Auto-scroll chat gently when a new iteration completes
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [activeTask?.versions.length, activeTask?.status])

  // CopilotKit-style frontend tool registry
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
        handler: ({ viewport: next }) => {
          setViewport(next)
          return { ok: true, message: `Viewport set to ${next}` }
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

  // Group toolCalls cleanly per version turn so chat reads chronologically like Kimi
  const toolsForVersion = (ver: number) =>
    (activeTask?.toolCalls ?? []).filter(
      (tc) => tc.id.endsWith(`_v${ver}`)
    )

  const pendingTools = activeTask?.status === 'running'
    ? activeTask.toolCalls.filter((tc) => tc.id.endsWith(`_v${activeTask.versions.length + 1}`))
    : []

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
                placeholder="Describe the site, dashboard, or interactive app..."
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
        <div className={clsx(styles.splitLayout, canvasExpanded && styles.splitExpanded)}>
          {/* LEFT: Clean chronological Kimi-style conversation */}
          {!canvasExpanded ? (
            <aside className={styles.chatPane}>
              <div className={styles.chatScroll}>
                {/* Render completed turns cleanly in chronological order */}
                {activeTask.versions.map((ver) => {
                  const turnTools = toolsForVersion(ver.version)
                  const passed = ver.auditChecks.filter((c) => c.ok).length
                  const isSelected = activeVersion?.version === ver.version
                  return (
                    <div key={`turn_${ver.version}`} className={styles.turn}>
                      <div className={styles.userBubble}>{ver.prompt}</div>

                      <div className={styles.assistantTurn}>
                        {turnTools.length > 0 ? (
                          <ToolCallGroup
                            defaultOpen={false}
                            label={`Used ${turnTools.length} tool${turnTools.length === 1 ? '' : 's'}`}
                          >
                            {turnTools.map((tc) => (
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

                        {/* Clickable artifact card — opens this exact version in the Canvas */}
                        <button
                          type="button"
                          className={clsx(
                            styles.artifactCard,
                            isSelected && styles.artifactCardActive
                          )}
                          onClick={() => {
                            setSelectedVersion(ver.version)
                            setCanvasTab('preview')
                          }}
                        >
                          <div className={styles.artifactHead}>
                            <span className={styles.artifactTitle}>
                              {activeTask.title} · v{ver.version}
                            </span>
                            <span className={styles.artifactSize}>
                              {formatBytesCompact(ver.html.length)}
                            </span>
                          </div>
                          <div className={styles.artifactMeta}>
                            <span>
                              {passed}/{ver.auditChecks.length} checks passed
                            </span>
                            {ver.version === 1 && activeTask.designBrief ? (
                              <span className={styles.swatchGroup}>
                                {Object.entries(activeTask.designBrief.palette)
                                  .slice(0, 4)
                                  .map(([k, hex]) => (
                                    <span
                                      key={k}
                                      className={styles.swatchDot}
                                      style={{ backgroundColor: hex }}
                                      title={`${k}: ${hex}`}
                                    />
                                  ))}
                              </span>
                            ) : null}
                          </div>
                        </button>
                      </div>
                    </div>
                  )
                })}

                {/* Active running turn (live tool calls + spinner) */}
                {activeTask.status === 'running' ? (
                  <div className={styles.turn}>
                    {activeTask.versions.length === 0 ? (
                      <div className={styles.userBubble}>{activeTask.prompt}</div>
                    ) : null}
                    <div className={styles.assistantTurn}>
                      <ThinkingLoader
                        variant="plain"
                        size="sm"
                        phases={['Planning layout', 'Writing HTML & CSS', 'Running craft audit']}
                        interval={2800}
                        loop
                      />
                      {pendingTools.length > 0 ? (
                        <ToolCallGroup defaultOpen runningLabel="Building...">
                          {pendingTools.map((tc) => (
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
                    </div>
                  </div>
                ) : null}

                {/* Failed initial turn (exception only) */}
                {activeTask.status === 'failed' && activeTask.versions.length === 0 ? (
                  <div className={styles.turn}>
                    <div className={styles.userBubble}>{activeTask.prompt}</div>
                    <div className={styles.errorBox}>
                      {formatFriendlyAgentError(activeTask.errorMessage || 'Build failed.')}
                    </div>
                    {activeTask.toolCalls.length > 0 ? (
                      <ToolCallGroup defaultOpen={false}>
                        {activeTask.toolCalls.map((tc) => (
                          <ToolCallCard
                            key={tc.id}
                            name={formatToolDisplayName(tc.name)}
                            summary={tc.summary}
                            status={tc.status}
                            startedAt={tc.startedAt}
                            duration={tc.durationMs}
                            error={tc.error ? formatFriendlyAgentError(tc.error) : undefined}
                          />
                        ))}
                      </ToolCallGroup>
                    ) : null}
                  </div>
                ) : null}

                <div ref={chatEndRef} />
              </div>

              <form className={styles.composer} onSubmit={(e) => void handleIterate(e)}>
                <input
                  className={styles.composerInput}
                  placeholder="Ask for a change..."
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
                  {activeTask.status === 'running' ? 'Building...' : 'Send'}
                </Button>
              </form>
            </aside>
          ) : null}

          {/* RIGHT: Clean dedicated Canvas pane */}
          <section className={styles.canvasPane}>
            <div className={styles.canvasBar}>
              <div className={styles.canvasBarLeft}>
                <button
                  type="button"
                  className={styles.canvasBtn}
                  onClick={() => setCanvasExpanded((v) => !v)}
                >
                  {canvasExpanded ? 'Show chat' : 'Expand'}
                </button>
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
              </div>

              <div className={styles.canvasBarRight}>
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
                  <Skeleton width="32%" height={20} radius={6} />
                  <Skeleton width="58%" height={40} radius={8} />
                  <Skeleton width="100%" height={240} radius={12} />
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
