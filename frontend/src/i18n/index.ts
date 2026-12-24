import { en } from './en.js'

export type TranslationKey = keyof typeof en
export type TranslationParams = Record<string, string | number>
export type ToastType = 'error' | 'info' | 'success'
export type TranslationMessage = { key: TranslationKey; params?: TranslationParams }
export type LinkedMessage = TranslationMessage & {
  type?: ToastType
  link?: { key: TranslationKey; href: string }
}

export const isTranslationKey = (key: unknown): key is TranslationKey =>
  typeof key === 'string' && Object.hasOwn(en, key)

const translateEn = (key: TranslationKey, params?: TranslationParams): string =>
  en[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = params?.[name]
    return typeof value === 'string' || typeof value === 'number' ? String(value) : placeholder
  })

export const useTranslate = () => translateEn

export const translate = (key: TranslationKey, params?: TranslationParams): string =>
  translateEn(key, params)
