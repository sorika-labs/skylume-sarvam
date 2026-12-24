import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import { IconToastError16 } from './icons.js'
import { useToast } from './toastState.js'
import styles from './Toast.module.css'

export const Toast = () => {
  const t = useTranslate()
  const { id, message } = useToast()
  if (!message) {
    return null
  }
  if (typeof message === 'string') {
    return (
      <div key={id} className={styles.toast} role="status">
        {message}
      </div>
    )
  }
  const error = message.type === 'error'
  const textContent = 'text' in message ? message.text : t(message.key, message.params)
  const link = 'link' in message ? message.link : undefined
  return (
    <div key={id} className={clsx(styles.toast, error && styles.error)} role="status">
      {error ? (
        <span className={styles.icon}>
          <IconToastError16 />
        </span>
      ) : null}
      <span className={styles.content}>
        {textContent}
        {link ? (
          <a className={styles.link} href={link.href} target="_blank" rel="noreferrer">
            {t(link.key)}
          </a>
        ) : null}
      </span>
    </div>
  )
}
