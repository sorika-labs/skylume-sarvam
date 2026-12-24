import React from 'react'

const AVATAR_PALETTES = [
  { bg: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)', text: '#ffffff', border: 'rgba(255, 255, 255, 0.25)' }, // Indigo / Violet
  { bg: 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)', text: '#ffffff', border: 'rgba(255, 255, 255, 0.25)' }, // Sky / Royal
  { bg: 'linear-gradient(135deg, #059669 0%, #0d9488 100%)', text: '#ffffff', border: 'rgba(255, 255, 255, 0.25)' }, // Emerald / Teal
  { bg: 'linear-gradient(135deg, #d97706 0%, #ea580c 100%)', text: '#ffffff', border: 'rgba(255, 255, 255, 0.25)' }, // Amber / Orange
  { bg: 'linear-gradient(135deg, #e11d48 0%, #9333ea 100%)', text: '#ffffff', border: 'rgba(255, 255, 255, 0.25)' }, // Rose / Purple
  { bg: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)', text: '#ffffff', border: 'rgba(255, 255, 255, 0.2)' },  // Slate / Obsidian
]

export interface UserAvatarProps {
  name?: string
  size?: number
  className?: string
  style?: React.CSSProperties
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name = 'User',
  size = 36,
  className,
  style,
}) => {
  const cleanName = (name || '').trim() || 'User'
  const initial = cleanName.charAt(0).toUpperCase()
  
  // Deterministic palette pick from first character code
  const charCode = cleanName.charCodeAt(0) || 65
  const palette = AVATAR_PALETTES[charCode % AVATAR_PALETTES.length]

  const fontSize = Math.round(size * 0.44)

  return (
    <div
      className={className}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        minWidth: `${size}px`,
        minHeight: `${size}px`,
        borderRadius: size > 48 ? '16px' : '50%',
        background: palette.bg,
        color: palette.text,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: `${fontSize}px`,
        fontWeight: 700,
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        letterSpacing: '-0.5px',
        boxShadow: 'inset 0 1px 1px rgba(255, 255, 255, 0.3), 0 2px 6px rgba(0, 0, 0, 0.12)',
        border: `1px solid ${palette.border}`,
        userSelect: 'none',
        flexShrink: 0,
        ...style,
      }}
      aria-label={cleanName}
    >
      {initial}
    </div>
  )
}
