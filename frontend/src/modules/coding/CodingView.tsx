import clsx from 'clsx'
import { useEffect, useState, type FormEvent } from 'react'
import { LayerStack } from '../../components/affectui/LayerStack.js'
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
          <span className={styles.headerTitle}>
            {activeTask ? activeTask.title : 'Coding'}
          </span>
        </div>
      </div>

      <div className={styles.scrollArea}>
        <div className={styles.container}>
          {!activeTask ? (
            <>
              <div className={styles.hero}>
                <h1 className={styles.heroTitle}>Coding</h1>
                <p className={styles.heroSubtitle}>Plan repo tasks.</p>
              </div>

              <form className={styles.card} onSubmit={(e) => void handleSubmit(e)}>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="coding-workspace">
                    Repo path (optional)
                  </label>
                  <input
                    id="coding-workspace"
                    className={styles.input}
                    placeholder="F:\my-project"
                    value={workspacePath}
                    onChange={(e) => setWorkspacePath(e.target.value)}
                  />
                </div>

                <div className={styles.field}>
                  <label className={styles.label} htmlFor="coding-prompt">
                    Task
                  </label>
                  <textarea
                    id="coding-prompt"
                    className={styles.textarea}
                    placeholder="Describe what to change..."
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                  />
                </div>

                {error ? <div className={styles.errorBox}>{error}</div> : null}

                <div className={styles.actions}>
                  <span />
                  <Button
                    type="submit"
                    variant="primary"
                    size="l"
                    disabled={!prompt.trim() || creating}
                  >
                    {creating ? 'Planning...' : 'Create plan'}
                  </Button>
                </div>
              </form>

              <LayerStack
                items={[
                  { title: 'Describe task', hint: 'Prompt', icon: 'spark' },
                  { title: 'Plan steps', hint: 'Sarvam 105B', icon: 'bolt' },
                  { title: 'Target files', hint: 'Repo scope', icon: 'database' },
                  { title: 'Review edits', hint: 'Diffs', icon: 'plug' },
                  { title: 'Verify build', hint: 'Checks', icon: 'pulse' },
                ]}
              />
            </>
          ) : (
            <>
              <div className={styles.card}>
                <div className={styles.sectionHeading}>Task</div>
                <div className={styles.promptBox}>{activeTask.prompt}</div>
                <div className={styles.metaRow}>
                  {activeTask.workspacePath ? (
                    <span className={styles.mono}>{activeTask.workspacePath}</span>
                  ) : null}
                  <span>{new Date(activeTask.createdAt).toLocaleTimeString()}</span>
                </div>
              </div>

              <div className={styles.card}>
                <div className={styles.sectionHeading}>Plan</div>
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
                    <div className={styles.sectionHeading}>Files</div>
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
            </>
          )}
        </div>
      </div>
    </div>
  )
}
