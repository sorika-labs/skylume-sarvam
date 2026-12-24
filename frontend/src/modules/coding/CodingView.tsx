import clsx from 'clsx'
import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../../components/base/Button.js'
import { useCodingStore } from './codingStore.js'
import styles from './CodingView.module.css'

export const CodingView = ({ siderCollapsed }: { siderCollapsed: boolean }) => {
  const tasks = useCodingStore((state) => state.tasks)
  const activeTaskId = useCodingStore((state) => state.activeTaskId)
  const loaded = useCodingStore((state) => state.loaded)
  const creating = useCodingStore((state) => state.creating)
  const error = useCodingStore((state) => state.error)
  const loadTasks = useCodingStore((state) => state.loadTasks)
  const submitTask = useCodingStore((state) => state.submitTask)

  const [workspacePath, setWorkspacePath] = useState('')
  const [prompt, setPrompt] = useState('')

  useEffect(() => {
    if (!loaded) {
      void loadTasks()
    }
  }, [loaded, loadTasks])

  const activeTask = tasks.find((t) => t.id === activeTaskId) ?? null

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const cleanPrompt = prompt.trim()
    if (!cleanPrompt || creating) {return}
    await submitTask(cleanPrompt, workspacePath.trim())
    setPrompt('')
  }

  return (
    <div className={styles.view}>
      <div className={styles.header}>
        <div className={clsx(styles.headerLeft, siderCollapsed && styles.withCollapsedSider)}>
          <span className={styles.badge}>Coding</span>
          <span className={styles.headerTitle}>
            {activeTask ? activeTask.title : 'New coding task'}
          </span>
        </div>
        <span className={styles.statusPill}>
          {activeTask ? 'Awaiting harness' : 'Planner ready'}
        </span>
      </div>

      <div className={styles.scrollArea}>
        <div className={styles.container}>
          {!activeTask ? (
            <>
              <div className={styles.hero}>
                <h1 className={styles.heroTitle}>Coding Harness</h1>
                <p className={styles.heroSubtitle}>
                  Dedicated workspace for repo planning, targeted edits, diffs, and verification —
                  completely isolated from Work and Content Studio.
                </p>
              </div>

              <form className={styles.card} onSubmit={(e) => void handleSubmit(e)}>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="coding-workspace">
                    Workspace / Repository Path (optional)
                  </label>
                  <input
                    id="coding-workspace"
                    className={styles.input}
                    placeholder="e.g. F:\sarvam-hackathon"
                    value={workspacePath}
                    onChange={(e) => setWorkspacePath(e.target.value)}
                  />
                </div>

                <div className={styles.field}>
                  <label className={styles.label} htmlFor="coding-prompt">
                    Describe the task
                  </label>
                  <textarea
                    id="coding-prompt"
                    className={styles.textarea}
                    placeholder="e.g. Refactor the sidebar mode switcher and add keyboard shortcuts..."
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                  />
                </div>

                {error ? <div className={styles.errorBox}>{error}</div> : null}

                <div className={styles.actions}>
                  <span className={styles.hint}>
                    Powered by Sarvam 105B via <code>/api/coding/tasks</code>
                  </span>
                  <Button
                    type="submit"
                    variant="primary"
                    size="m"
                    disabled={!prompt.trim() || creating}
                  >
                    {creating ? 'Planning...' : 'Create task plan'}
                  </Button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div className={styles.card}>
                <div className={styles.sectionHeading}>Task Prompt</div>
                <div className={styles.promptBox}>{activeTask.prompt}</div>
                <div className={styles.metaRow}>
                  {activeTask.workspacePath ? (
                    <span className={styles.mono}>{activeTask.workspacePath}</span>
                  ) : null}
                  <span>Created {new Date(activeTask.createdAt).toLocaleTimeString()}</span>
                </div>
              </div>

              <div className={styles.card}>
                <div className={styles.sectionHeading}>Execution Plan</div>
                <div className={styles.promptBox}>{activeTask.summary}</div>
                <ol className={styles.stepList}>
                  {activeTask.steps.map((step, i) => (
                    <li key={i} className={styles.stepItem}>
                      <span className={styles.stepIndex}>{i + 1}</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
                {activeTask.targetFiles.length > 0 ? (
                  <>
                    <div className={styles.sectionHeading}>Likely Target Files</div>
                    <div className={styles.fileList}>
                      {activeTask.targetFiles.map((file) => (
                        <span key={file} className={styles.mono}>
                          {file}
                        </span>
                      ))}
                    </div>
                  </>
                ) : null}
              </div>

              <div className={styles.notice}>
                Plan generated by Sarvam 105B. Sandboxed file edits, diff preview, and terminal
                verification hooks connect in the Coding Harness execution layer next.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
