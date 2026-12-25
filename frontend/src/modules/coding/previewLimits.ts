/**
 * Safe sandbox preview caps and size helpers (pattern inspired by qaml-ai/camelAI).
 */

export const MAX_PREVIEW_BYTES = 512 * 1024 // 512 KB cap for smooth in-browser rendering
export const MAX_CODE_VIEW_CHARS = 120_000

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) {return `${bytes} B`}
  return `${(bytes / 1024).toFixed(1)} KB`
}

export function isWithinPreviewLimit(html: string): boolean {
  return new Blob([html]).size <= MAX_PREVIEW_BYTES
}

export function getDisplayCode(html: string): { text: string; truncated: boolean } {
  if (html.length <= MAX_CODE_VIEW_CHARS) {
    return { text: html, truncated: false }
  }
  return {
    text: `${html.slice(0, MAX_CODE_VIEW_CHARS)}\n\n<!-- Truncated for smooth viewing. Download for full file. -->`,
    truncated: true,
  }
}
