import { BotAvatar } from 'bot-avatars'
import { IconPanelLeftOutline16, IconSearchOutline16 } from '../base/icons.js'
import { useTranslate } from '../../i18n/index.js'
import { setSiderCollapsed } from '../../services/settings.js'
import { newChat } from '../../services/chat/store.js'
import { IconButton } from '../base/IconButton.js'
import styles from './Sider.module.css'

/** Custom Square Pen New Chat Icon */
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
    <path d="M20.5 6.5 L12.487 14.514" />
  </svg>
)

/** 收起后左上角的按钮组 (DeepSeek Style Floating Bar) */
export const CollapsedSider = () => {
  const t = useTranslate()

  return (
    <div className={styles.collapsed}>
      <div
        className={styles.collapsedBrand}
        onClick={() => setSiderCollapsed(false)}
        title="Open sidebar"
        role="button"
        tabIndex={0}
      >
        <BotAvatar type="clover" state="default" size={34} />
      </div>
      <div className={styles.collapsedGroup}>
        <IconButton
          size="m"
          icon={<IconPanelLeftOutline16 />}
          tooltip={t('expandSiderbarButton')}
          onClick={() => setSiderCollapsed(false)}
        />
        <IconButton
          size="m"
          icon={<IconSearchOutline16 />}
          tooltip="Search chats"
          onClick={() => setSiderCollapsed(false)}
        />
        <IconButton
          size="m"
          icon={<IconSquarePen16 />}
          tooltip={t('newChat')}
          onClick={newChat}
        />
      </div>
    </div>
  )
}
