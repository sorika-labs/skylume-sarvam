import { create } from 'zustand'
import type { TtsVoice } from './api/speech.js'

export type Locale = 'en-US'
export type ThemePreference = 'light' | 'dark' | 'system'

type Settings = {
  locale: Locale
  themePreference: ThemePreference
  ttsVoice: TtsVoice
  thinking: boolean
  search: boolean
  siderCollapsed: boolean
  customInstructions: string
}

const KEYS = {
  themePreference: 'uea:theme-preference',
  ttsVoice: 'uea:tts-voice',
  thinking: 'uea:thinking',
  search: 'uea:search',
  siderCollapsed: 'uea:sider-collapsed',
  customInstructions: 'uea:custom-instructions',
} as const

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
  } catch {
    // ignore storage errors
  }
}

const initialThemePreference = (): ThemePreference => {
  const saved = read(KEYS.themePreference)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

const VALID_VOICES: TtsVoice[] = ['Isha', 'Darsh', 'Ishaan', 'Rohan', 'Naina', 'Shruti']
const initialTtsVoice = (): TtsVoice => {
  const saved = read(KEYS.ttsVoice) as TtsVoice
  return VALID_VOICES.includes(saved) ? saved : 'Isha'
}

export const useSettings = create<Settings>(() => ({
  locale: 'en-US',
  themePreference: initialThemePreference(),
  ttsVoice: initialTtsVoice(),
  thinking: read(KEYS.thinking) === 'true',
  search: read(KEYS.search) === 'true',
  siderCollapsed: read(KEYS.siderCollapsed) === 'true',
  customInstructions: read(KEYS.customInstructions) || '',
}))

export const setThemePreference = (themePreference: ThemePreference) => {
  write(KEYS.themePreference, themePreference)
  useSettings.setState({ themePreference })
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
  write(KEYS.ttsVoice, ttsVoice)
  useSettings.setState({ ttsVoice })
}

export const setThinking = (thinking: boolean) => {
  write(KEYS.thinking, String(thinking))
  useSettings.setState({ thinking })
}

export const setSearch = (search: boolean) => {
  write(KEYS.search, String(search))
  useSettings.setState({ search })
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
  write(KEYS.siderCollapsed, String(siderCollapsed))
  useSettings.setState({ siderCollapsed })
}

export const setCustomInstructions = (customInstructions: string) => {
  write(KEYS.customInstructions, customInstructions)
  useSettings.setState({ customInstructions })
}
