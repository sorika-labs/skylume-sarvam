import { useEffect } from 'react'
import { useTranslate } from '../i18n/index.js'
import { useSettings } from '../services/settings.js'
import { useIsMobile, useMobileViewport, usePreventPageScroll } from './viewport.js'
import {
  bindChatPersistence,
  initChat,
  newChat,
  retrySaveSessions,
  selectSession,
  useChatStore,
} from '../services/chat/store.js'
import { useRouter } from '../services/router.js'
import { SearchPanel } from '../components/search/SearchPanel.js'
import { closeSearchPanel } from '../components/search/searchPanelState.js'
import { MobileHeader } from '../components/session/MobileHeader.js'
import { SettingsDialog } from '../components/settings/SettingsDialog.js'
import { useModeStore } from '../modules/modeStore.js'
import { CodingView } from '../modules/coding/CodingView.js'
import { ContentStudioView } from '../modules/content-studio/ContentStudioView.js'
import { WorkView } from '../modules/work/WorkView.js'
import { Toast } from '../components/base/Toast.js'
import { showToast } from '../components/base/toastState.js'
import { onUploadNotice } from '../services/attachments.js'
import { Button } from '../components/base/Button.js'
import { stopReadAloud } from '../services/speech/readAloud.js'
import { CollapsedSider } from '../components/sider/CollapsedSider.js'
import { closeMobileSider } from '../components/sider/mobileSiderState.js'
import { MobileSider, Sider } from '../components/sider/Sider.js'
import styles from './App.module.css'

export const App = () => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const locale = useSettings((state) => state.locale)
  const siderCollapsed = useSettings((state) => state.siderCollapsed) && !isMobile
  const ready = useChatStore((state) => state.ready)
  const initError = useChatStore((state) => state.initError)
  const saveError = useChatStore((state) => Object.values(state.sessionSaveErrors).some(Boolean))
  const importingHistory = useChatStore((state) => state.importingHistory)
  const session = useChatStore((state) =>
    state.activeId !== null && Object.hasOwn(state.sessionCache, state.activeId)
      ? state.sessionCache[state.activeId]
      : undefined
  )
  const sessionLoadError = useChatStore((state) =>
    state.activeId === null ? false : state.sessionLoadErrors[state.activeId] === true
  )
  const frameRef = useMobileViewport(isMobile)
  const streaming = useChatStore((state) =>
    state.activeId === null ? false : Object.hasOwn(state.streaming, state.activeId)
  )
  const activeId = useChatStore((state) => state.activeId)
  const mode = useModeStore((state) => state.mode)
  const { chatId } = useRouter()

  usePreventPageScroll(isMobile)

  useEffect(() => {
    if (!ready) {return}
    const currentActiveId = useChatStore.getState().activeId
    if (chatId && currentActiveId !== chatId) {
      selectSession(chatId)
    } else if (!chatId && currentActiveId !== null) {
      newChat()
    }
  }, [ready, chatId])

  useEffect(() => {
    if (activeId && window.location.pathname !== `/c/${activeId}`) {
      window.history.pushState(null, '', `/c/${activeId}`)
    } else if (!activeId && window.location.pathname !== '/') {
      window.history.pushState(null, '', '/')
    }
  }, [activeId])

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  useEffect(() => onUploadNotice(showToast), [])
  useEffect(bindChatPersistence, [])
  useEffect(closeSearchPanel, [activeId])
  useEffect(stopReadAloud, [activeId])
  useEffect(closeMobileSider, [activeId, isMobile])

  useEffect(() => {
    void initChat()
  }, [])

  return (
    <>
      <div ref={frameRef} className={styles.frame}>
        {mode === 'coding' ? null : isMobile ? <MobileSider /> : siderCollapsed ? null : <Sider />}
        <main className={styles.main}>
          {saveError ? (
            <div className={styles.saveError} role="alert">
              <span>{t('sessionSaveFailed')}</span>
              <Button
                variant="outlined"
                size="s"
                disabled={importingHistory}
                onClick={retrySaveSessions}
              >
                {t('retry')}
              </Button>
            </div>
          ) : null}
          <div className={styles.content}>
            {mode !== 'coding' && siderCollapsed ? <CollapsedSider /> : null}
            {mode === 'coding' ? (
              <CodingView siderCollapsed={false} />
            ) : mode === 'content-studio' ? (
              <ContentStudioView siderCollapsed={siderCollapsed} />
            ) : !ready || (activeId !== null && !session) ? (
              <div className={styles.loadingView}>
                {isMobile ? <MobileHeader /> : null}
                <div className={styles.loadingState} role="status" aria-live="polite">
                  <span>
                    {(!ready ? initError : sessionLoadError)
                      ? t(!ready ? 'sessionListLoadFailed' : 'sessionLoadFailed')
                      : t('sessionLoading')}
                  </span>
                  {(!ready ? initError : sessionLoadError) ? (
                    <Button
                      variant="outlined"
                      size="m"
                      onClick={() => {
                        if (!ready) {
                          void initChat()
                        } else if (activeId !== null) {
                          selectSession(activeId)
                        }
                      }}
                    >
                      {t('retry')}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <WorkView
                session={session}
                streaming={streaming}
                siderCollapsed={siderCollapsed}
              />
            )}
          </div>
        </main>
        <SearchPanel />
      </div>
      <SettingsDialog />
      <Toast />
    </>
  )
}
