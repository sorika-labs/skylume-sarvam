import clsx from 'clsx'
import { strToU8, zipSync } from 'fflate'
import Prism from 'prismjs'
import 'prismjs/components/prism-css.js'
import 'prismjs/components/prism-javascript.js'
import 'prismjs/components/prism-markdown.js'
import 'prismjs/components/prism-markup.js'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Skeleton } from '../../components/affectui/ShimmerLoader.js'
import { ThinkingLoader } from '../../components/affectui/ThinkingLoader.js'
import { ToolCallCard, ToolCallGroup } from '../../components/affectui/ToolCallCard.js'
import { Button } from '../../components/base/Button.js'
import { registerFrontendTool } from '../agent/toolRegistry.js'
import { useModeStore, type AppMode } from '../modeStore.js'
import type { FileDiff } from './codingApi.js'
import { useCodingStore } from './codingStore.js'
import { formatBytesCompact } from './previewLimits.js'
import { formatFriendlyAgentError, formatToolDisplayName } from './toolActivity.js'
import styles from './CodingView.module.css'

const STARTERS = [
  {
    label: 'SaaS analytics dashboard',
    prompt:
      'Build a calm editorial SaaS analytics dashboard with revenue KPIs, 7D/30D/90D timeframe filter, SVG area chart with hover tooltips, and searchable/sortable customer table.',
  },
  {
    label: 'Coffee roaster website',
    prompt:
      'Build a warm editorial specialty coffee roaster website with serif display typography, origin story, interactive roast filter grid, subscription frequency toggle, and newsletter form.',
  },
  {
    label: 'Expense tracker in INR',
    prompt:
      'Build an executive expense tracking dashboard in INR with KPI cards, interactive SVG category & trend charts, searchable/sortable table, add/edit/delete expense modal, and CSV export.',
  },
]

const SLASH_COMMANDS = [
  { cmd: '/diff', desc: 'Open line-by-line diff viewer' },
  { cmd: '/review', desc: 'Review & fix bugs, contrast, polish' },
  { cmd: '/undo', desc: 'Restore previous checkpoint' },
  { cmd: '/checks', desc: 'Open static audit checks' },
  { cmd: '/preview', desc: 'Switch to full live preview' },
  { cmd: '/export', desc: 'Download multi-file .zip' },
  { cmd: '/new', desc: 'Start a new workspace' },
]

function langForFile(filePath: string): { lang: string; dotColor: string } {
  if (filePath.endsWith('.html')) {return { lang: 'markup', dotColor: '#E34C26' }}
  if (filePath.endsWith('.css')) {return { lang: 'css', dotColor: '#264DE4' }}
  if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) {return { lang: 'javascript', dotColor: '#EAB308' }}
  if (filePath.endsWith('.md')) {return { lang: 'markdown', dotColor: '#6B7280' }}
  return { lang: 'markup', dotColor: '#94A3B8' }
}

function highlightCode(code: string, filePath: string): string {
  const { lang } = langForFile(filePath)
  const grammar = Prism.languages[lang] ?? Prism.languages.markup
  return Prism.highlight(code, grammar, lang)
}

export const CodingView = (_props: { siderCollapsed: boolean }) => {
  const goHome = useModeStore((state) => state.goHome)
  const tasks = useCodingStore((state) => state.tasks)
  const activeTaskId = useCodingStore((state) => state.activeTaskId)
  const loaded = useCodingStore((state) => state.loaded)
  const creating = useCodingStore((state) => state.creating)
  const savingFile = useCodingStore((state) => state.savingFile)
  const error = useCodingStore((state) => state.error)
  const loadTasks = useCodingStore((state) => state.loadTasks)
  const pollTask = useCodingStore((state) => state.pollTask)
  const selectTask = useCodingStore((state) => state.selectTask)
  const submitTask = useCodingStore((state) => state.submitTask)
  const iterateTask = useCodingStore((state) => state.iterateTask)
  const updateFile = useCodingStore((state) => state.updateFile)
  const undoTask = useCodingStore((state) => state.undoTask)
  const removeTask = useCodingStore((state) => state.removeTask)
  const newTask = useCodingStore((state) => state.newTask)

  const chatEndRef = useRef<HTMLDivElement>(null)
  const termEndRef = useRef<HTMLDivElement>(null)

  const [prompt, setPrompt] = useState('')
  const [agentInput, setAgentInput] = useState('')
  const [centerMode, setCenterMode] = useState<'code' | 'diff' | 'preview' | 'split'>('split')
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop')
  const [selectedFile, setSelectedFile] = useState<string>('index.html')
  const [isEditing, setIsEditing] = useState(false)
  const [draftContent, setDraftContent] = useState('')
  const [bottomTab, setBottomTab] = useState<'terminal' | 'checks'>('terminal')
  const [bottomOpen, setBottomOpen] = useState(true)
  const [explorerOpen, setExplorerOpen] = useState(true)
  const [permMode, setPermMode] = useState<'Accept Edits' | 'Ask'>('Accept Edits')
  const [copied, setCopied] = useState(false)
  const [selectedDiffVersion, setSelectedDiffVersion] = useState<number | null>(null)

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

  const fileList = useMemo(
    () => (activeTask ? Object.keys(activeTask.files).sort() : []),
    [activeTask]
  )

  useEffect(() => {
    if (fileList.length > 0 && !fileList.includes(selectedFile)) {
      setSelectedFile(fileList.includes('index.html') ? 'index.html' : fileList[0])
    }
  }, [fileList, selectedFile])

  const latestVersion = activeTask?.versions.length
    ? activeTask.versions[activeTask.versions.length - 1]
    : null

  useEffect(() => {
    setSelectedDiffVersion(latestVersion?.version ?? null)
  }, [activeTask?.id, latestVersion?.version])

  useEffect(() => {
    setIsEditing(false)
    setDraftContent(activeTask?.files[selectedFile] ?? '')
  }, [activeTask?.id, selectedFile])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [activeTask?.versions.length, activeTask?.status])

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [activeTask?.terminalLogs.length])

  // CopilotKit-style frontend tool hooks
  useEffect(() => {
    const cleanups = [
      registerFrontendTool<{ mode: AppMode }>({
        name: 'switch_workspace',
        description: 'Switch between Home, Work, Coding, and Content Studio.',
        parameters: { mode: 'home | work | coding | content-studio' },
        handler: ({ mode }) => {
          useModeStore.getState().setMode(mode)
          return { ok: true, message: `Switched to ${mode}` }
        },
      }),
      registerFrontendTool<{ mode: 'code' | 'diff' | 'preview' | 'split' }>({
        name: 'set_ide_view',
        description: 'Switch the center IDE pane between code, diff, preview, or split.',
        parameters: { mode: 'code | diff | preview | split' },
        handler: ({ mode }) => {
          setCenterMode(mode)
          return { ok: true, message: `IDE view set to ${mode}` }
        },
      }),
      registerFrontendTool<{ prompt: string }>({
        name: 'start_workspace',
        description: 'Create a new multi-file workspace from a prompt.',
        parameters: { prompt: 'string' },
        handler: async ({ prompt: p }) => {
          await submitTask(p)
          return { ok: true, message: 'Created workspace' }
        },
      }),
    ]
    return () => cleanups.forEach((fn) => fn())
  }, [submitTask])

  const activeFileContent = activeTask?.files[selectedFile] ?? ''
  const highlightedHtml = useMemo(
    () => (activeFileContent ? highlightCode(activeFileContent, selectedFile) : ''),
    [activeFileContent, selectedFile]
  )
  const lineCount = activeFileContent ? activeFileContent.split(/\r?\n/).length : 0

  const diffVersionObj =
    activeTask?.versions.find((v) => v.version === selectedDiffVersion) ?? latestVersion
  const activeDiffs: FileDiff[] = diffVersionObj?.diffs ?? []
  const selectedDiff = activeDiffs.find((d) => d.path === selectedFile) ?? activeDiffs[0] ?? null

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    const clean = prompt.trim()
    if (!clean || creating) {return}
    await submitTask(clean)
    setPrompt('')
    setCenterMode('split')
  }

  const executeSlash = async (cmd: string) => {
    setAgentInput('')
    if (!activeTask) {return}
    switch (cmd) {
      case '/diff':
        setCenterMode('diff')
        break
      case '/checks':
        setBottomTab('checks')
        setBottomOpen(true)
        break
      case '/preview':
        setCenterMode('preview')
        break
      case '/export':
        handleExportZip()
        break
      case '/new':
        newTask()
        break
      case '/undo':
        if (activeTask.versions.length > 1) {
          await undoTask(activeTask.id)
        }
        break
      case '/review':
        if (activeTask.status !== 'running' && !creating) {
          await iterateTask(
            activeTask.id,
            'Review the workspace carefully and fix any layout, contrast, responsiveness, or JavaScript bugs while keeping the design calm and minimal.'
          )
        }
        break
      default:
        break
    }
  }

  const handleAgentSend = async (e: FormEvent) => {
    e.preventDefault()
    const clean = agentInput.trim()
    if (!clean || !activeTask) {return}
    if (SLASH_COMMANDS.some((s) => s.cmd === clean.toLowerCase())) {
      await executeSlash(clean.toLowerCase())
      return
    }
    if (creating || activeTask.status === 'running') {return}
    await iterateTask(activeTask.id, clean)
    setAgentInput('')
  }

  const showSlashMenu = agentInput.startsWith('/')
  const filteredSlash = showSlashMenu
    ? SLASH_COMMANDS.filter((s) => s.cmd.startsWith(agentInput.trim().toLowerCase()))
    : []

  const handleSaveManual = async () => {
    if (!activeTask) {return}
    await updateFile(activeTask.id, selectedFile, draftContent)
    setIsEditing(false)
  }

  const handleCopyFile = async () => {
    if (!activeFileContent) {return}
    await navigator.clipboard.writeText(activeFileContent)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  const handleExportZip = () => {
    if (!activeTask || fileList.length === 0) {return}
    const entries: Record<string, Uint8Array> = {}
    for (const [k, v] of Object.entries(activeTask.files)) {
      entries[k] = strToU8(v)
    }
    const zipped = zipSync(entries)
    const blob = new Blob([new Uint8Array(zipped)], { type: 'application/zip' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const slug = activeTask.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'workspace'
    a.href = url
    a.download = `${slug}.zip`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleOpenPreviewTab = () => {
    if (!latestVersion) {return}
    const blob = new Blob([latestVersion.html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank', 'noopener,noreferrer')
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const toolsForVersion = (ver: number) =>
    (activeTask?.toolCalls ?? []).filter((tc) => tc.id.endsWith(`_v${ver}`))
  const pendingTools =
    activeTask?.status === 'running'
      ? activeTask.toolCalls.filter((tc) => tc.id.endsWith(`_v${activeTask.versions.length + 1}`))
      : []

  const diffCountMap = useMemo(() => {
    const map = new Map<string, { added: number; removed: number }>()
    for (const d of latestVersion?.diffs ?? []) {
      map.set(d.path, { added: d.added, removed: d.removed })
    }
    return map
  }, [latestVersion?.diffs])

  return (
    <div className={styles.ideRoot}>
      {/* Dedicated IDE Titlebar */}
      <header className={styles.titlebar}>
        <div className={styles.titleLeft}>
          <button type="button" className={styles.homeBtn} onClick={goHome}>
            ← Home
          </button>
          <span className={styles.titleSep}>/</span>
          <span className={styles.brandTag}>Apricity Code</span>
          {activeTask ? (
            <>
              <span className={styles.titleSep}>/</span>
              <span className={styles.wsName}>{activeTask.title}</span>
              {latestVersion ? (
                <span className={styles.verChip}>v{latestVersion.version}</span>
              ) : null}
            </>
          ) : null}
        </div>

        {activeTask ? (
          <div className={styles.modeSwitch} role="tablist" aria-label="Editor view">
            {(
              [
                { id: 'code', label: 'Code' },
                { id: 'diff', label: 'Diff' },
                { id: 'split', label: 'Split' },
                { id: 'preview', label: 'Preview' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={centerMode === m.id}
                className={clsx(styles.modeTab, centerMode === m.id && styles.modeTabActive)}
                onClick={() => setCenterMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className={styles.titleRight}>
          {activeTask ? (
            <>
              <button
                type="button"
                className={styles.topBtn}
                onClick={() => setExplorerOpen((v) => !v)}
              >
                {explorerOpen ? 'Hide files' : 'Files'}
              </button>
              <button
                type="button"
                className={styles.topBtn}
                disabled={fileList.length === 0}
                onClick={handleExportZip}
              >
                Export .zip
              </button>
              <button
                type="button"
                className={styles.topBtn}
                disabled={!latestVersion}
                onClick={handleOpenPreviewTab}
              >
                Open
              </button>
              <button type="button" className={styles.topBtn} onClick={newTask}>
                New
              </button>
            </>
          ) : null}
        </div>
      </header>

      {/* Main Body: Empty Launch Screen OR Full 4-Zone IDE Workbench */}
      {!activeTask ? (
        <div className={styles.launchWrap}>
          <aside className={styles.launchSidebar}>
            <div className={styles.explorerHeader}>WORKSPACES</div>
            <div className={styles.explorerList}>
              {tasks.length === 0 ? (
                <span className={styles.emptyMeta}>No workspaces yet.</span>
              ) : (
                tasks.map((t) => (
                  <div key={t.id} className={styles.wsRow}>
                    <button
                      type="button"
                      className={styles.wsSelectBtn}
                      onClick={() => selectTask(t.id)}
                    >
                      <span
                        className={clsx(
                          styles.statusDot,
                          t.status === 'running' && styles.dotRun,
                          t.status === 'ready' && styles.dotOk,
                          t.status === 'failed' && styles.dotErr
                        )}
                      />
                      <span className={styles.wsRowTitle}>{t.title}</span>
                    </button>
                    <button
                      type="button"
                      className={styles.wsDelBtn}
                      title="Delete workspace"
                      onClick={() => void removeTask(t.id)}
                    >
                      ×
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>

          <div className={styles.launchCenter}>
            <div className={styles.launchBox}>
              <h1 className={styles.launchTitle}>New coding workspace</h1>
              <form className={styles.launchForm} onSubmit={(e) => void handleCreate(e)}>
                <textarea
                  className={styles.launchTextarea}
                  placeholder="Describe the multi-file app, dashboard, or website to build..."
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      void handleCreate(e)
                    }
                  }}
                />
                {error ? <div className={styles.errorBox}>{error}</div> : null}
                <div className={styles.launchActions}>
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
                    {creating ? 'Starting...' : 'Create workspace'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      ) : (
        <div className={clsx(styles.workbench, !explorerOpen && styles.workbenchNoExplorer)}>
          {/* ZONE 1: Left File Explorer (collapsible) */}
          {explorerOpen ? (
          <aside className={styles.explorerPane}>
            <div className={styles.explorerHeader}>EXPLORER</div>
            <div className={styles.explorerList}>
              {fileList.length === 0 && activeTask.status === 'running' ? (
                <div className={styles.explorerSkel}>
                  <Skeleton width="76%" height={12} radius={4} />
                  <Skeleton width="64%" height={12} radius={4} />
                  <Skeleton width="58%" height={12} radius={4} />
                  <Skeleton width="72%" height={12} radius={4} />
                </div>
              ) : (
                fileList.map((f) => {
                  const { dotColor } = langForFile(f)
                  const dc = diffCountMap.get(f)
                  return (
                    <button
                      key={f}
                      type="button"
                      className={clsx(styles.fileRow, selectedFile === f && styles.fileRowActive)}
                      onClick={() => {
                        setSelectedFile(f)
                        if (centerMode === 'preview') {setCenterMode('code')}
                      }}
                    >
                      <span className={styles.fileDot} style={{ backgroundColor: dotColor }} />
                      <span className={styles.fileName}>{f}</span>
                      {dc ? (
                        <span className={styles.fileDelta}>
                          {dc.added > 0 ? <span className={styles.addTxt}>+{dc.added}</span> : null}
                          {dc.removed > 0 ? <span className={styles.delTxt}>−{dc.removed}</span> : null}
                        </span>
                      ) : null}
                    </button>
                  )
                })
              )}
            </div>

            <div className={styles.explorerHeader}>WORKSPACES</div>
            <div className={styles.wsMiniList}>
              {tasks.slice(0, 8).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={clsx(styles.fileRow, t.id === activeTask.id && styles.fileRowActive)}
                  onClick={() => selectTask(t.id)}
                >
                  <span
                    className={clsx(
                      styles.statusDot,
                      t.status === 'running' && styles.dotRun,
                      t.status === 'ready' && styles.dotOk,
                      t.status === 'failed' && styles.dotErr
                    )}
                  />
                  <span className={styles.fileName}>{t.title}</span>
                </button>
              ))}
            </div>
          </aside>
          ) : null}

          {/* ZONE 2 + 3: Center Editor/Diff/Preview + Bottom Terminal */}
          <section className={styles.centerColumn}>
            <div className={styles.editorArea}>
              {centerMode === 'diff' ? (
                <div className={styles.diffPane}>
                  <div className={styles.editorTabs}>
                    <div className={styles.tabGroup}>
                      {activeDiffs.map((d) => (
                        <button
                          key={d.path}
                          type="button"
                          className={clsx(
                            styles.fileTab,
                            selectedDiff?.path === d.path && styles.fileTabActive
                          )}
                          onClick={() => setSelectedFile(d.path)}
                        >
                          <span>{d.path}</span>
                          <span className={styles.addTxt}>+{d.added}</span>
                          {d.removed > 0 ? <span className={styles.delTxt}>−{d.removed}</span> : null}
                        </button>
                      ))}
                    </div>
                    {activeTask.versions.length > 1 ? (
                      <select
                        className={styles.verSelect}
                        value={selectedDiffVersion ?? latestVersion?.version ?? 1}
                        onChange={(e) => setSelectedDiffVersion(Number(e.target.value))}
                      >
                        {activeTask.versions.map((v) => (
                          <option key={v.version} value={v.version}>
                            v{v.version} diff
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                  <div className={styles.diffScroll}>
                    {selectedDiff ? (
                      selectedDiff.lines.map((ln, idx) => (
                        <div
                          key={idx}
                          className={clsx(
                            styles.diffLine,
                            ln.type === 'add' && styles.diffAdd,
                            ln.type === 'del' && styles.diffDel
                          )}
                        >
                          <span className={styles.diffNo}>{ln.oldLine ?? ''}</span>
                          <span className={styles.diffNo}>{ln.newLine ?? ''}</span>
                          <span className={styles.diffSign}>
                            {ln.type === 'add' ? '+' : ln.type === 'del' ? '−' : ' '}
                          </span>
                          <span className={styles.diffText}>{ln.text}</span>
                        </div>
                      ))
                    ) : (
                      <div className={styles.emptyCenter}>No diffs yet.</div>
                    )}
                  </div>
                </div>
              ) : centerMode === 'preview' ? (
                <div className={styles.previewFull}>
                  <div className={styles.previewBar}>
                    <span className={styles.previewUrl}>sandbox://{activeTask.id}/index.html</span>
                    <div className={styles.segMini}>
                      <button
                        type="button"
                        className={clsx(styles.segMiniBtn, viewport === 'desktop' && styles.segMiniActive)}
                        onClick={() => setViewport('desktop')}
                      >
                        Desktop
                      </button>
                      <button
                        type="button"
                        className={clsx(styles.segMiniBtn, viewport === 'mobile' && styles.segMiniActive)}
                        onClick={() => setViewport('mobile')}
                      >
                        Mobile
                      </button>
                    </div>
                  </div>
                  <div className={styles.previewStage}>
                    {latestVersion ? (
                      <div className={clsx(styles.iframeWrap, viewport === 'mobile' && styles.iframeMobile)}>
                        <iframe
                          key={`${activeTask.id}_v${latestVersion.version}_${activeTask.updatedAt}`}
                          title={activeTask.title}
                          sandbox="allow-scripts"
                          srcDoc={latestVersion.html}
                          className={styles.iframe}
                        />
                      </div>
                    ) : (
                      <div className={styles.skelStage}>
                        <Skeleton width="42%" height={26} radius={6} />
                        <Skeleton width="100%" height={220} radius={10} />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className={clsx(centerMode === 'split' ? styles.splitEditorPreview : styles.codeOnly)}>
                  {/* Code Editor */}
                  <div className={styles.codePane}>
                    <div className={styles.editorTabs}>
                      <div className={styles.tabGroup}>
                        {fileList.map((f) => {
                          const { dotColor } = langForFile(f)
                          return (
                            <button
                              key={f}
                              type="button"
                              className={clsx(styles.fileTab, selectedFile === f && styles.fileTabActive)}
                              onClick={() => setSelectedFile(f)}
                            >
                              <span className={styles.fileDot} style={{ backgroundColor: dotColor }} />
                              <span>{f}</span>
                            </button>
                          )
                        })}
                      </div>
                      <div className={styles.tabActions}>
                        <button
                          type="button"
                          className={styles.miniAction}
                          disabled={!activeFileContent}
                          onClick={() => void handleCopyFile()}
                        >
                          {copied ? 'Copied' : 'Copy'}
                        </button>
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              className={styles.miniAction}
                              onClick={() => setIsEditing(false)}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className={clsx(styles.miniAction, styles.miniSave)}
                              disabled={savingFile}
                              onClick={() => void handleSaveManual()}
                            >
                              {savingFile ? 'Saving...' : 'Save'}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className={styles.miniAction}
                            disabled={!activeFileContent}
                            onClick={() => {
                              setDraftContent(activeFileContent)
                              setIsEditing(true)
                            }}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing ? (
                      <textarea
                        className={styles.codeEditorInput}
                        value={draftContent}
                        spellCheck={false}
                        onChange={(e) => setDraftContent(e.target.value)}
                      />
                    ) : activeFileContent ? (
                      <div className={styles.codeScroll}>
                        <div className={styles.gutter} aria-hidden="true">
                          {Array.from({ length: lineCount }, (_, i) => (
                            <span key={i}>{i + 1}</span>
                          ))}
                        </div>
                        <pre className={styles.codePre}>
                          <code
                            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
                          />
                        </pre>
                      </div>
                    ) : (
                      <div className={styles.skelStage}>
                        <Skeleton width="55%" height={14} radius={4} />
                        <Skeleton width="82%" height={14} radius={4} />
                        <Skeleton width="70%" height={14} radius={4} />
                        <Skeleton width="64%" height={14} radius={4} />
                      </div>
                    )}
                  </div>

                  {/* Live Preview side-by-side in Split mode */}
                  {centerMode === 'split' ? (
                    <div className={styles.previewSplit}>
                      <div className={styles.previewBar}>
                        <span className={styles.previewUrl}>Preview</span>
                        <div className={styles.segMini}>
                          <button
                            type="button"
                            className={clsx(styles.segMiniBtn, viewport === 'desktop' && styles.segMiniActive)}
                            onClick={() => setViewport('desktop')}
                          >
                            Desktop
                          </button>
                          <button
                            type="button"
                            className={clsx(styles.segMiniBtn, viewport === 'mobile' && styles.segMiniActive)}
                            onClick={() => setViewport('mobile')}
                          >
                            Mobile
                          </button>
                        </div>
                      </div>
                      <div className={styles.previewStage}>
                        {latestVersion ? (
                          <div className={clsx(styles.iframeWrap, viewport === 'mobile' && styles.iframeMobile)}>
                            <iframe
                              key={`${activeTask.id}_v${latestVersion.version}_${activeTask.updatedAt}`}
                              title={activeTask.title}
                              sandbox="allow-scripts"
                              srcDoc={latestVersion.html}
                              className={styles.iframe}
                            />
                          </div>
                        ) : (
                          <div className={styles.skelStage}>
                            <Skeleton width="42%" height={24} radius={6} />
                            <Skeleton width="100%" height={220} radius={10} />
                          </div>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* ZONE 3: Bottom Collapsible Terminal & Checks Drawer */}
            <div className={clsx(styles.bottomPane, !bottomOpen && styles.bottomClosed)}>
              <div className={styles.bottomHeader}>
                <div className={styles.bottomTabs}>
                  <button
                    type="button"
                    className={clsx(styles.bTab, bottomTab === 'terminal' && styles.bTabActive)}
                    onClick={() => {
                      setBottomTab('terminal')
                      setBottomOpen(true)
                    }}
                  >
                    TERMINAL
                  </button>
                  <button
                    type="button"
                    className={clsx(styles.bTab, bottomTab === 'checks' && styles.bTabActive)}
                    onClick={() => {
                      setBottomTab('checks')
                      setBottomOpen(true)
                    }}
                  >
                    CHECKS {latestVersion ? `(${latestVersion.auditChecks.filter((c) => c.ok).length}/${latestVersion.auditChecks.length})` : ''}
                  </button>
                </div>
                <button
                  type="button"
                  className={styles.miniAction}
                  onClick={() => setBottomOpen((o) => !o)}
                >
                  {bottomOpen ? 'Hide' : 'Show'}
                </button>
              </div>
              {bottomOpen ? (
                <div className={styles.bottomBody}>
                  {bottomTab === 'terminal' ? (
                    <div className={styles.termScroll}>
                      {activeTask.terminalLogs.map((log, i) => (
                        <div key={i} className={styles.termLine}>
                          <span className={styles.termTs}>{log.ts}</span>
                          <span
                            className={clsx(
                              log.stream === 'cmd' && styles.termCmd,
                              log.stream === 'ok' && styles.termOk,
                              log.stream === 'warn' && styles.termWarn,
                              log.stream === 'err' && styles.termErr
                            )}
                          >
                            {log.text}
                          </span>
                        </div>
                      ))}
                      <div ref={termEndRef} />
                    </div>
                  ) : (
                    <div className={styles.checksGrid}>
                      {(latestVersion?.auditChecks ?? []).map((chk) => (
                        <div key={chk.label} className={styles.checkItem}>
                          <span className={chk.ok ? styles.termOk : styles.termWarn}>
                            {chk.ok ? '✓' : '!'}
                          </span>
                          <span className={styles.checkLabel}>{chk.label}</span>
                          <span className={styles.checkNote}>{chk.note}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </section>

          {/* ZONE 4: Right Agent Harness Panel */}
          <aside className={styles.agentPane}>
            <div className={styles.explorerHeader}>AGENT</div>
            <div className={styles.agentScroll}>
              {activeTask.versions.map((ver) => {
                const turnTools = toolsForVersion(ver.version)
                return (
                  <div key={`turn_${ver.version}`} className={styles.turn}>
                    <div className={styles.userBubble}>{ver.prompt}</div>
                    {turnTools.length > 0 ? (
                      <ToolCallGroup
                        defaultOpen={false}
                        label={`Ran ${turnTools.length} steps`}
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
                    {ver.diffs.length > 0 ? (
                      <div className={styles.changedBox}>
                        {ver.diffs.map((d) => (
                          <button
                            key={d.path}
                            type="button"
                            className={styles.changedRow}
                            onClick={() => {
                              setSelectedFile(d.path)
                              setSelectedDiffVersion(ver.version)
                              setCenterMode('diff')
                            }}
                          >
                            <span className={styles.changedPath}>{d.path}</span>
                            <span className={styles.fileDelta}>
                              <span className={styles.addTxt}>+{d.added}</span>
                              {d.removed > 0 ? <span className={styles.delTxt}>−{d.removed}</span> : null}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <div className={styles.cpRow}>
                      <span className={styles.cpTag}>cp-{ver.version}</span>
                      {activeTask.versions.length > 1 && ver.version < (latestVersion?.version ?? 0) ? (
                        <button
                          type="button"
                          className={styles.cpRestoreBtn}
                          onClick={() => void undoTask(activeTask.id, ver.version)}
                        >
                          Restore
                        </button>
                      ) : (
                        <span className={styles.cpCurrent}>head</span>
                      )}
                    </div>
                  </div>
                )
              })}

              {activeTask.status === 'running' ? (
                <div className={styles.turn}>
                  {activeTask.versions.length === 0 ? (
                    <div className={styles.userBubble}>{activeTask.prompt}</div>
                  ) : null}
                  <ThinkingLoader
                    variant="plain"
                    size="sm"
                    phases={['Planning workspace', 'Editing files', 'Computing diffs']}
                    interval={2800}
                    loop
                  />
                  {pendingTools.length > 0 ? (
                    <ToolCallGroup defaultOpen runningLabel="Working...">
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
              ) : null}

              {activeTask.status === 'failed' && activeTask.versions.length === 0 ? (
                <div className={styles.turn}>
                  <div className={styles.userBubble}>{activeTask.prompt}</div>
                  <div className={styles.errorBox}>
                    {formatFriendlyAgentError(activeTask.errorMessage || 'Build failed.')}
                  </div>
                </div>
              ) : null}

              <div ref={chatEndRef} />
            </div>

            <div className={styles.agentFooter}>
              {showSlashMenu && filteredSlash.length > 0 ? (
                <div className={styles.slashMenu} role="listbox" aria-label="Slash commands">
                  {filteredSlash.map((item) => (
                    <button
                      key={item.cmd}
                      type="button"
                      className={styles.slashItem}
                      onClick={() => void executeSlash(item.cmd)}
                    >
                      <span className={styles.slashCmd}>{item.cmd}</span>
                      <span className={styles.slashDesc}>{item.desc}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              <form className={styles.composer} onSubmit={(e) => void handleAgentSend(e)}>
                <input
                  className={styles.composerInput}
                  placeholder="Type / for commands or ask to edit..."
                  value={agentInput}
                  disabled={activeTask.status === 'running' || creating}
                  onChange={(e) => setAgentInput(e.target.value)}
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="l"
                  disabled={!agentInput.trim() || activeTask.status === 'running' || creating}
                >
                  {activeTask.status === 'running' ? '...' : 'Run'}
                </Button>
              </form>
            </div>
          </aside>
        </div>
      )}

      {/* VS Code / Cursor / DSH style bottom status bar */}
      <footer className={styles.statusBar}>
        <div className={styles.statusLeft}>
          <span className={styles.statusItem}>sarvam-105b</span>
          <button
            type="button"
            className={styles.statusBtn}
            onClick={() => setPermMode((m) => (m === 'Accept Edits' ? 'Ask' : 'Accept Edits'))}
            title="Cycle harness permission mode"
          >
            mode: {permMode}
          </button>
          {activeTask ? (
            <span className={styles.statusItem}>{activeTask.id}</span>
          ) : null}
        </div>
        <div className={styles.statusRight}>
          {activeTask ? (
            <>
              <span className={styles.statusItem}>{fileList.length} files</span>
              {latestVersion ? (
                <>
                  <span className={styles.statusItem}>
                    {latestVersion.auditChecks.filter((c) => c.ok).length}/{latestVersion.auditChecks.length} checks
                  </span>
                  <span className={styles.statusItem}>{formatBytesCompact(latestVersion.html.length)}</span>
                </>
              ) : null}
            </>
          ) : (
            <span className={styles.statusItem}>ready</span>
          )}
        </div>
      </footer>
    </div>
  )
}
