import React, { useState } from 'react'
import { IconButton } from '../base/IconButton.js'
import { showToast } from '../base/toastState.js'

/** Lucide Thumbs Up Icon */
export const IconThumbUp16 = ({ active = false }: { active?: boolean }) => (
  <svg
    width={15}
    height={15}
    viewBox="0 0 24 24"
    fill={active ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth={active ? 1.5 : 2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M15 5.88 14 10h4.5a3 3 0 0 1 2.88 3.84l-1.59 6A3 3 0 0 1 16.91 22H5a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3h1.14a3 3 0 0 0 2.68-1.66L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    <path d="M7 10v12" />
  </svg>
)

/** Lucide Thumbs Down Icon */
export const IconThumbDown16 = ({ active = false }: { active?: boolean }) => (
  <svg
    width={15}
    height={15}
    viewBox="0 0 24 24"
    fill={active ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth={active ? 1.5 : 2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M17 14V2" />
    <path d="M9 18.12 10 14H5.5a3.5 3.5 0 0 1-3.36-4.48l1.6-5.5A3.5 3.5 0 0 1 7.1 2H18.5A3.5 3.5 0 0 1 22 5.5v5a3.5 3.5 0 0 1-3.5 3.5h-1.26a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
  </svg>
)

export const FeedbackButtons: React.FC<{ messageId: string }> = ({ messageId }) => {
  const [feedback, setFeedback] = useState<'like' | 'dislike' | null>(() => {
    try {
      return (localStorage.getItem(`apricity:feedback:${messageId}`) as 'like' | 'dislike') || null
    } catch {
      return null
    }
  })

  const handleLike = () => {
    if (feedback === 'like') {
      setFeedback(null)
      try {
        localStorage.removeItem(`apricity:feedback:${messageId}`)
      } catch {
        // localStorage is unavailable in private/restricted contexts.
      }
    } else {
      setFeedback('like')
      try {
        localStorage.setItem(`apricity:feedback:${messageId}`, 'like')
      } catch {
        // localStorage is unavailable in private/restricted contexts.
      }
      showToast({ text: 'Thanks for your feedback!', type: 'info' })
    }
  }

  const handleDislike = () => {
    if (feedback === 'dislike') {
      setFeedback(null)
      try {
        localStorage.removeItem(`apricity:feedback:${messageId}`)
      } catch {
        // localStorage is unavailable in private/restricted contexts.
      }
    } else {
      setFeedback('dislike')
      try {
        localStorage.setItem(`apricity:feedback:${messageId}`, 'dislike')
      } catch {
        // localStorage is unavailable in private/restricted contexts.
      }
      showToast({ text: "Feedback submitted. We'll improve!", type: 'info' })
    }
  }

  return (
    <>
      <IconButton
        icon={<IconThumbUp16 active={feedback === 'like'} />}
        tooltip={feedback === 'like' ? 'Liked' : 'Good response'}
        tooltipPlacement="bottom"
        style={feedback === 'like' ? { color: '#3b82f6' } : undefined}
        onClick={handleLike}
      />
      <IconButton
        icon={<IconThumbDown16 active={feedback === 'dislike'} />}
        tooltip={feedback === 'dislike' ? 'Disliked' : 'Bad response'}
        tooltipPlacement="bottom"
        style={feedback === 'dislike' ? { color: '#ef4444' } : undefined}
        onClick={handleDislike}
      />
    </>
  )
}
