import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import styles from './SmartRangePicker.module.css'

export interface VideoChapter {
  title: string
  startSec: number
  endSec: number
}

interface SmartRangePickerProps {
  totalDurationSec: number | null
  startSec: number
  endSec: number
  chapters?: VideoChapter[]
  maxWindowSec?: number
  onChange: (startSec: number, endSec: number) => void
}

export function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(totalSec) ? totalSec : 0))
  const h = Math.floor(safe / 3600)
  const m = Math.floor((safe % 3600) / 60)
  const s = safe % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

export function parseClockInput(raw: string): number | null {
  const s = raw.trim().toLowerCase()
  if (!s) {return null}
  if (/^\d+(?:\.\d+)?s?$/.test(s)) {
    const n = Number(s.replace(/s$/, ''))
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : null
  }
  const hms = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/)
  if (hms && (hms[1] || hms[2] || hms[3])) {
    return Number(hms[1] || 0) * 3600 + Number(hms[2] || 0) * 60 + Number(hms[3] || 0)
  }
  const parts = s.split(':').map((p) => Number(p.trim()))
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) {return null}
  if (parts.length === 2) {return parts[0] * 60 + parts[1]}
  if (parts.length === 3) {return parts[0] * 3600 + parts[1] * 60 + parts[2]}
  return null
}

const PRESETS = [
  { label: '30s', sec: 30 },
  { label: '1m', sec: 60 },
  { label: '2m', sec: 120 },
  { label: '3m', sec: 180 },
  { label: '5m', sec: 300 },
]

export const SmartRangePicker = ({
  totalDurationSec,
  startSec,
  endSec,
  chapters = [],
  maxWindowSec = 300,
  onChange,
}: SmartRangePickerProps) => {
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState<'start' | 'end' | null>(null)
  const [startText, setStartText] = useState(() => formatClock(startSec))
  const [endText, setEndText] = useState(() => formatClock(endSec))

  const effectiveTotal = Math.max(
    endSec,
    totalDurationSec && totalDurationSec > 0 ? totalDurationSec : 300
  )

  useEffect(() => {
    setStartText(formatClock(startSec))
    setEndText(formatClock(endSec))
  }, [startSec, endSec])

  const clampAndEmit = (nextStart: number, nextEnd: number, anchor: 'start' | 'end') => {
    const minSpan = Math.min(5, effectiveTotal)
    let s = Math.max(0, Math.min(effectiveTotal, Math.round(nextStart)))
    let e = Math.max(0, Math.min(effectiveTotal, Math.round(nextEnd)))
    if (e - s < minSpan) {
      if (anchor === 'start') {
        e = Math.min(effectiveTotal, s + minSpan)
        s = Math.max(0, e - minSpan)
      } else {
        s = Math.max(0, e - minSpan)
        e = Math.min(effectiveTotal, s + minSpan)
      }
    }
    if (e - s > maxWindowSec) {
      if (anchor === 'start') {
        e = s + maxWindowSec
      } else {
        s = e - maxWindowSec
      }
    }
    onChange(s, e)
  }

  const pointerToSec = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) {return 0}
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    return Math.round(ratio * effectiveTotal)
  }

  useEffect(() => {
    if (!dragging) {return}
    const onMove = (e: PointerEvent) => {
      const sec = pointerToSec(e.clientX)
      if (dragging === 'start') {
        clampAndEmit(sec, endSec, 'start')
      } else {
        clampAndEmit(startSec, sec, 'end')
      }
    }
    const onUp = () => setDragging(null)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  })

  const startPct = (startSec / effectiveTotal) * 100
  const endPct = (endSec / effectiveTotal) * 100
  const spanSec = Math.max(0, endSec - startSec)
  const savedPct =
    totalDurationSec && totalDurationSec > spanSec
      ? Math.round(((totalDurationSec - spanSec) / totalDurationSec) * 100)
      : 0

  const applyPreset = (durationSec: number) => {
    const clampedEnd = Math.min(effectiveTotal, startSec + durationSec)
    const clampedStart =
      clampedEnd - startSec < durationSec
        ? Math.max(0, clampedEnd - durationSec)
        : startSec
    onChange(clampedStart, Math.min(effectiveTotal, clampedStart + Math.min(durationSec, maxWindowSec)))
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.topRow}>
        <div className={styles.summary}>
          <span>{formatClock(spanSec)} selected</span>
          {savedPct > 0 ? (
            <span className={styles.savings}>skips {savedPct}% of video</span>
          ) : null}
        </div>

        <div className={styles.clockInputs}>
          <input
            className={styles.clockInput}
            aria-label="Start time"
            value={startText}
            onChange={(e) => setStartText(e.target.value)}
            onBlur={() => {
              const parsed = parseClockInput(startText)
              if (parsed !== null) {clampAndEmit(parsed, endSec, 'start')}
              else {setStartText(formatClock(startSec))}
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                ;(e.target as HTMLInputElement).blur()
              }
            }}
          />
          <span className={styles.clockDash}>–</span>
          <input
            className={styles.clockInput}
            aria-label="End time"
            value={endText}
            onChange={(e) => setEndText(e.target.value)}
            onBlur={() => {
              const parsed = parseClockInput(endText)
              if (parsed !== null) {clampAndEmit(startSec, parsed, 'end')}
              else {setEndText(formatClock(endSec))}
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                ;(e.target as HTMLInputElement).blur()
              }
            }}
          />
        </div>
      </div>

      <div
        ref={trackRef}
        className={styles.trackOuter}
        onPointerDown={(e) => {
          const sec = pointerToSec(e.clientX)
          const nearest = Math.abs(sec - startSec) <= Math.abs(sec - endSec) ? 'start' : 'end'
          setDragging(nearest)
          if (nearest === 'start') {clampAndEmit(sec, endSec, 'start')}
          else {clampAndEmit(startSec, sec, 'end')}
        }}
      >
        <div className={styles.trackBase}>
          <div
            className={styles.trackFill}
            style={{ left: `${startPct}%`, width: `${Math.max(1, endPct - startPct)}%` }}
          />
          <div
            className={clsx(styles.handle, dragging === 'start' && styles.handleActive)}
            style={{ left: `${startPct}%` }}
            onPointerDown={(e) => {
              e.stopPropagation()
              setDragging('start')
            }}
          >
            <span className={styles.handleGrip} />
            {dragging === 'start' ? (
              <span className={styles.handleTooltip}>{formatClock(startSec)}</span>
            ) : null}
          </div>
          <div
            className={clsx(styles.handle, dragging === 'end' && styles.handleActive)}
            style={{ left: `${endPct}%` }}
            onPointerDown={(e) => {
              e.stopPropagation()
              setDragging('end')
            }}
          >
            <span className={styles.handleGrip} />
            {dragging === 'end' ? (
              <span className={styles.handleTooltip}>{formatClock(endSec)}</span>
            ) : null}
          </div>
        </div>
      </div>

      <div className={styles.scaleRow}>
        <span>00:00</span>
        <span>{formatClock(Math.round(effectiveTotal / 2))}</span>
        <span>{formatClock(effectiveTotal)}</span>
      </div>

      <div className={styles.chipsRow}>
        {PRESETS.filter((p) => p.sec <= effectiveTotal).map((preset) => (
          <button
            key={preset.label}
            type="button"
            className={clsx(styles.chip, spanSec === preset.sec && styles.chipActive)}
            onClick={() => applyPreset(preset.sec)}
          >
            {preset.label}
          </button>
        ))}

        {chapters.slice(0, 6).map((ch, idx) => (
          <button
            key={`${ch.startSec}_${idx}`}
            type="button"
            className={clsx(styles.chip, styles.chapterLabel)}
            title={`${ch.title} (${formatClock(ch.startSec)}–${formatClock(ch.endSec)})`}
            onClick={() =>
              onChange(
                ch.startSec,
                Math.min(effectiveTotal, ch.startSec + Math.min(maxWindowSec, Math.max(15, ch.endSec - ch.startSec)))
              )
            }
          >
            {ch.title}
          </button>
        ))}
      </div>
    </div>
  )
}
