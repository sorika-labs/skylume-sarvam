import clsx from 'clsx'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import type { Message, Session, TextPart } from '../../services/chat/types.js'
import { showToast } from '../base/toastState.js'
import { ChatInput } from '../chatInput/ChatInput.js'
import { MessageList } from '../messages/MessageList.js'
import { MobileHeader } from './MobileHeader.js'
import styles from './SessionView.module.css'

const getMessageText = (message: Message): string =>
  message.role === 'user'
    ? message.content
    : message.blocks
        .filter((block): block is TextPart => block.type === 'text')
        .map((block) => block.text)
        .join('\n')

export const SessionView = ({
  session,
  streaming,
  siderCollapsed,
}: {
  session: Session
  streaming: boolean
  siderCollapsed: boolean
}) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const title = session.title || t('untitledChat')

  const handleCopyChatText = async () => {
    const text = session.messages
      .map(
        (message) =>
          `**${message.role === 'user' ? 'User' : 'Assistant'}**:\n${getMessageText(message)}`
      )
      .join('\n\n---\n\n')
    try {
      await navigator.clipboard.writeText(text)
      showToast({ text: 'Conversation copied as Markdown!', type: 'success' })
    } catch {
      showToast({ text: 'Failed to copy conversation', type: 'error' })
    }
  }

  return (
    <div className={styles.view}>
      {isMobile ? (
        <MobileHeader title={title} />
      ) : (
        <div className={styles.header}>
          <div className={clsx(styles.headerLeft, siderCollapsed && styles.withCollapsedSider)}>
            <span className={styles.title} title={title}>
              {title}
            </span>
          </div>
          <div className={styles.headerRight}>
            <button
              type="button"
              className={styles.shareBtn}
              onClick={() => void handleCopyChatText()}
              title="Copy conversation as Markdown"
            >
              <span className={styles.shareLabel}>Copy</span>
            </button>
          </div>
        </div>
      )}

      <MessageList
        session={session}
        streaming={streaming}
        footer={
          <div className={styles.inputContainer}>
            <ChatInput sessionId={session.id} />
            <div className={styles.caveat}>{t('contentCaveat')}</div>
          </div>
        }
      />
    </div>
  )
}
