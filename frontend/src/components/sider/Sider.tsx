import clsx from 'clsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BotAvatar } from 'bot-avatars'
import { useTranslate } from '../../i18n/index.js'
import {
  IconPanelLeftOutline16,
  IconSearchOutline16,
  IconSettingsOutline16,
} from '../base/icons.js'
import { setSiderCollapsed } from '../../services/settings.js'
import { groupSessions } from '../../services/chat/sessionGroups.js'
import { newChat, removeSession, useChatStore } from '../../services/chat/store.js'
import type { SessionSummary } from '../../services/chat/types.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import { openSettings } from '../settings/settingsDialogState.js'
import { useModeStore, type AppMode } from '../../modules/modeStore.js'
import { useCodingStore } from '../../modules/coding/codingStore.js'
import { useContentStudioStore } from '../../modules/content-studio/contentStudioStore.js'
import { closeMobileSider, useMobileSider } from './mobileSiderState.js'
import { SessionItem } from './SessionItem.js'
import styles from './Sider.module.css'

const IconSquarePen16 = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M 11.509 15.144 L 8.636 15.984" />
    <path d="M 12.362 14.639 A2 2 0 0 1 11.509 15.144" />
    <path d="M 12.5 3 L 9 3" />
    <path d="M 15 21 A 6 6 0 0 0 21 15" />
    <path d="M 21 15 L 21 11" />
    <path d="M 3 15 A 6 6 0 0 0 9 21" />
    <path d="M 3 9 L 3 15" />
    <path d="M 8.016 15.364 L 8.856 12.491" />
    <path d="M 8.636 15.984 A0.5 0.5 0 0 1 8.016 15.364" />
    <path d="M 8.856 12.491 A2 2 0 0 1 9.362 11.639" />
    <path d="M 9 21 L 15 21" />
    <path d="M 9 3 A 6 6 0 0 0 3 9" />
    <path d="M 9.362 11.639 L 18.375 2.625" />
    <path d="M18 3 A2.12 2.12 0 0 1 21 6" />
    <path d="M20.5 6.5 L 12.487 14.514" />
  </svg>
)

const IconCode16 = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 2 12 8 18" />
  </svg>
)

const IconWork16 = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
  </svg>
)

const IconStudio16 = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="4" width="15" height="16" rx="2" />
    <polygon points="22 7 17 12 22 17 22 7" />
  </svg>
)

const IconBack16 = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="19" y1="12" x2="5" y2="12" />
    <polyline points="12 19 5 12 12 5" />
  </svg>
)

const IconCloseOutline14 = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
)

const MODE_BUTTONS: { id: Exclude<AppMode, 'home'>; label: string; icon: JSX.Element }[] = [
  { id: 'coding', label: 'Coding', icon: <IconCode16 /> },
  { id: 'work', label: 'Work', icon: <IconWork16 /> },
  { id: 'content-studio', label: 'Content Studio', icon: <IconStudio16 /> },
]

export const Sider = ({ mobile = false }: { mobile?: boolean }) => {
  const t = useTranslate()
  const mode = useModeStore((state) => state.mode)
  const setMode = useModeStore((state) => state.setMode)
  const goHome = useModeStore((state) => state.goHome)

  const sessions = useChatStore((state) => state.sessions)
  const activeId = useChatStore((state) => state.activeId)

  const codingTasks = useCodingStore((state) => state.tasks)
  const activeCodingId = useCodingStore((state) => state.activeTaskId)
  const selectCodingTask = useCodingStore((state) => state.selectTask)
  const newCodingTask = useCodingStore((state) => state.newTask)
  const removeCodingTask = useCodingStore((state) => state.removeTask)

  const studioProjects = useContentStudioStore((state) => state.projects)
  const studioLoaded = useContentStudioStore((state) => state.loaded)
  const loadStudio = useContentStudioStore((state) => state.loadStudio)
  const activeStudioId = useContentStudioStore((state) => state.activeProjectId)
  const selectStudioProject = useContentStudioStore((state) => state.selectProject)
  const newStudioProject = useContentStudioStore((state) => state.newProject)
  const removeStudioProject = useContentStudioStore((state) => state.removeProject)

  useEffect(() => {
    if (mode === 'content-studio' && !studioLoaded) {
      void loadStudio()
    }
  }, [mode, studioLoaded, loadStudio])

  const [now, setNow] = useState(Date.now)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)

  const filteredSessions = useMemo(() => {
    if (!searchQuery.trim()) {return sessions}
    const q = searchQuery.toLowerCase().trim()
    return sessions.filter((s) => (s.title || t('untitledChat')).toLowerCase().includes(q))
  }, [sessions, searchQuery, t])

  const filteredCodingTasks = useMemo(() => {
    if (!searchQuery.trim()) {return codingTasks}
    const q = searchQuery.toLowerCase().trim()
    return codingTasks.filter((item) => item.title.toLowerCase().includes(q))
  }, [codingTasks, searchQuery])

  const filteredStudioProjects = useMemo(() => {
    if (!searchQuery.trim()) {return studioProjects}
    const q = searchQuery.toLowerCase().trim()
    return studioProjects.filter((item) => item.title.toLowerCase().includes(q))
  }, [studioProjects, searchQuery])

  const groups = useMemo(() => groupSessions(filteredSessions, now, t), [filteredSessions, now, t])
  const [deleting, setDeleting] = useState<SessionSummary | null>(null)
  const [deletePending, setDeletePending] = useState(false)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const refresh = () => {
      setNow(Date.now())
      const nextMidnight = new Date()
      nextMidnight.setHours(24, 0, 0, 0)
      clearTimeout(timer)
      timer = setTimeout(refresh, nextMidnight.getTime() - Date.now())
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refresh()
      }
    }
    refresh()
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  const toggleSearch = () => {
    setSearchOpen((prev) => {
      const next = !prev
      if (!next) {
        setSearchQuery('')
      } else {
        setTimeout(() => searchInputRef.current?.focus(), 50)
      }
      return next
    })
  }

  const isChatMode = mode === 'home' || mode === 'work'

  const handlePrimaryAction = () => {
    if (mode === 'coding') {
      newCodingTask()
    } else if (mode === 'content-studio') {
      newStudioProject()
    } else {
      newChat()
    }
    closeMobileSider()
  }

  const primaryLabel =
    mode === 'coding' || mode === 'content-studio' ? 'New task' : t('newChat')

  const searchPlaceholder =
    mode === 'coding'
      ? 'Search coding tasks...'
      : mode === 'content-studio'
        ? 'Search pipelines...'
        : 'Search chats...'

  return (
    <div className={clsx(styles.sider, mobile && styles.mobile)}>
      {/* Top Header Bar */}
      <div className={styles.top}>
        <div
          className={styles.brand}
          onClick={() => {
            goHome()
            newChat()
          }}
          title="Home"
          role="button"
          tabIndex={0}
        >
          <div className={styles.brandAvatar}>
            <BotAvatar type="clover" state="default" size={28} />
          </div>
          <img
            src="/word-logo-white.webp"
            alt="Apricity"
            className={clsx(styles.brandLogoImg, styles.darkOnly)}
          />
          <img
            src="/word-logo-black.png"
            alt="Apricity"
            className={clsx(styles.brandLogoImg, styles.lightOnly)}
          />
        </div>
        <div className={styles.topActions}>
          <IconButton
            size="m"
            icon={<IconSearchOutline16 />}
            tooltip="Search"
            tooltipPlacement="bottom"
            onClick={toggleSearch}
          />
          <IconButton
            size="m"
            icon={<IconPanelLeftOutline16 />}
            tooltip={t('collapseSiderbarButton')}
            tooltipPlacement="bottom"
            onClick={() => (mobile ? closeMobileSider() : setSiderCollapsed(true))}
          />
        </div>
      </div>

      {/* Mode Switcher on Home, or Back to Home inside a workspace */}
      {mode === 'home' ? (
        <nav className={styles.modeNav} aria-label="Workspaces">
          {MODE_BUTTONS.map((btn) => (
            <button
              key={btn.id}
              type="button"
              className={styles.modeBtn}
              onClick={() => {
                setMode(btn.id)
                setSearchQuery('')
                if (mobile) {closeMobileSider()}
              }}
            >
              <span className={styles.modeIcon}>{btn.icon}</span>
              <span>{btn.label}</span>
            </button>
          ))}
        </nav>
      ) : (
        <button
          type="button"
          className={styles.backHomeBtn}
          onClick={() => {
            goHome()
            setSearchQuery('')
          }}
        >
          <IconBack16 />
          <span>Back to Home</span>
        </button>
      )}

      {/* Expandable Search Input */}
      {searchOpen && (
        <div className={styles.searchBar}>
          <span className={styles.searchIcon}>
            <IconSearchOutline16 />
          </span>
          <input
            ref={searchInputRef}
            className={styles.searchInput}
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {toggleSearch()}
            }}
          />
          {searchQuery && (
            <button
              type="button"
              className={styles.searchClearBtn}
              onClick={() => setSearchQuery('')}
              title="Clear search"
            >
              <IconCloseOutline14 />
            </button>
          )}
        </div>
      )}

      {/* New Chat / New Task Button */}
      <button type="button" className={styles.newChat} onClick={handlePrimaryAction}>
        <span className={styles.newChatIcon}>
          <IconSquarePen16 />
        </span>
        <span>{primaryLabel}</span>
      </button>

      {/* History List scoped by active mode */}
      <div className={styles.listWrap}>
        <div className={styles.list}>
          {isChatMode ? (
            groups.length === 0 && searchQuery ? (
              <div className={styles.emptySearch}>No matching chats found</div>
            ) : (
              groups.map((group) => (
                <div key={group.key} className={styles.section}>
                  <div className={styles.sectionHeader}>{group.label}</div>
                  {group.sessions.map((session) => (
                    <SessionItem
                      key={session.id}
                      session={session}
                      active={session.id === activeId}
                      onDelete={() => setDeleting(session)}
                    />
                  ))}
                </div>
              ))
            )
          ) : mode === 'coding' ? (
            filteredCodingTasks.length === 0 ? (
              <div className={styles.emptyHistoryHint}>
                {searchQuery
                  ? 'No matching coding tasks'
                  : 'No coding tasks yet. Click New task to plan one.'}
              </div>
            ) : (
              <div className={styles.section}>
                <div className={styles.sectionHeader}>Tasks</div>
                {filteredCodingTasks.map((task) => (
                  <div
                    key={task.id}
                    role="button"
                    tabIndex={0}
                    className={clsx(
                      styles.historyRow,
                      task.id === activeCodingId && styles.historyRowActive
                    )}
                    onClick={() => {
                      selectCodingTask(task.id)
                      if (mobile) {closeMobileSider()}
                    }}
                  >
                    <span className={styles.historyTitle}>{task.title}</span>
                    <button
                      type="button"
                      className={styles.historyDeleteBtn}
                      title="Delete task"
                      onClick={(e) => {
                        e.stopPropagation()
                        void removeCodingTask(task.id)
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : filteredStudioProjects.length === 0 ? (
            <div className={styles.emptyHistoryHint}>
              {searchQuery
                ? 'No matching pipelines'
                : 'No video pipelines yet. Click New task to create one.'}
            </div>
          ) : (
            <div className={styles.section}>
              <div className={styles.sectionHeader}>History</div>
              {filteredStudioProjects.map((project) => (
                <div
                  key={project.id}
                  role="button"
                  tabIndex={0}
                  className={clsx(
                    styles.historyRow,
                    project.id === activeStudioId && styles.historyRowActive
                  )}
                  onClick={() => {
                    selectStudioProject(project.id)
                    if (mobile) {closeMobileSider()}
                  }}
                >
                  <span
                    className={clsx(
                      styles.jobStatusDot,
                      project.jobStatus === 'running' && styles.jobDotRunning,
                      project.jobStatus === 'completed' && styles.jobDotDone,
                      project.jobStatus === 'failed' && styles.jobDotFail
                    )}
                    title={project.jobStatus}
                  />
                  <span className={styles.historyTitle}>{project.title}</span>
                  <button
                    type="button"
                    className={styles.historyDeleteBtn}
                    title="Delete project"
                    onClick={(e) => {
                      e.stopPropagation()
                      void removeStudioProject(project.id)
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Settings Button */}
      <div className={styles.bottom}>
        <button
          type="button"
          className={styles.loginBtn}
          onClick={() => {
            openSettings('general')
            if (mobile) {closeMobileSider()}
          }}
        >
          <span className={styles.loginIcon}>
            <IconSettingsOutline16 />
          </span>
          <span className={styles.loginLabel}>{t('settings')}</span>
        </button>
      </div>

      {deleting ? (
        <Modal
          title={t('deleteSessionModalContentTitle')}
          onClose={() => {
            if (!deletePending) {
              setDeleting(null)
            }
          }}
          footer={
            <>
              <Button
                variant="outlined"
                autoFocus
                disabled={deletePending}
                onClick={() => setDeleting(null)}
              >
                {t('cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={deletePending}
                onClick={() => {
                  const id = deleting.id
                  setDeletePending(true)
                  void removeSession(id)
                    .then(() => {
                      setDeleting(null)
                    })
                    .catch(() => {
                      showToast({ key: 'sessionDeleteFailed', type: 'error' })
                    })
                    .finally(() => {
                      setDeletePending(false)
                    })
                }}
              >
                {t('delete')}
              </Button>
            </>
          }
        >
          {t('deleteSessionWithFilesDescription')}
        </Modal>
      ) : null}
    </div>
  )
}

export const MobileSider = () => {
  const open = useMobileSider((state) => state.open)
  useEffect(() => {
    if (!open) {return}
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {closeMobileSider()}
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])
  if (!open) {return null}
  return (
    <div className={styles.mobileBackdrop} onClick={closeMobileSider}>
      <div className={styles.mobileDrawer} onClick={(e) => e.stopPropagation()}>
        <Sider mobile />
      </div>
    </div>
  )
}
