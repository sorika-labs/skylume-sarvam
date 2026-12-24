import { memo, useState } from 'react'
import type { Image as ImageNode } from 'mdast'

const sanitizeUrl = (url: string) => {
  if (!url) {return undefined}
  if (url.startsWith('data:image/')) {return url}
  if (url.startsWith('blob:')) {return url}
  if (!url.match(/^[a-zA-Z]+:\/\//) && !url.startsWith('/')) {
    url = `https://${url}`
  }
  try {
    const parsedUrl = new URL(url, window.location.origin)
    if (['http:', 'https:', 'data:', 'blob:'].includes(parsedUrl.protocol)) {
      return parsedUrl.toString()
    }
    return undefined
  } catch {
    return undefined
  }
}

export const MarkdownImage = memo(function MarkdownImage({ node }: { node: ImageNode }) {
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)
  const src = sanitizeUrl(node.url)
  const alt = node.alt || ''
  const title = node.title || alt

  if (!src || error) {
    return (
      <span className="ds-markdown-image-fallback">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <polyline points="21 15 16 10 5 21" />
        </svg>
        <span>{alt || 'Image'}</span>
        {src ? (
          <a
            href={src}
            target="_blank"
            rel="noreferrer"
            className="ds-markdown-image-fallback-link"
          >
            (Open Link)
          </a>
        ) : null}
      </span>
    )
  }

  return (
    <figure className="ds-markdown-image-figure">
      <div className={`ds-markdown-image-wrapper ${loaded ? 'is-loaded' : 'is-loading'}`}>
        <img
          src={src}
          alt={alt}
          title={title}
          loading="lazy"
          className="ds-markdown-image"
          onLoad={() => setLoaded(true)}
          onError={() => setError(true)}
          onClick={() => {
            window.open(src, '_blank', 'noopener,noreferrer')
          }}
        />
      </div>
      {title ? <figcaption className="ds-markdown-image-caption">{title}</figcaption> : null}
    </figure>
  )
})
