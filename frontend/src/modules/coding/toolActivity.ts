/**
 * Lightweight tool-activity formatting helpers (pattern inspired by qaml-ai/camelAI).
 * Produces crisp, human-readable summaries instead of raw JSON noise.
 */

export function formatToolDisplayName(rawName: string): string {
  switch (rawName) {
    case 'design_brief':
      return 'Design brief'
    case 'write_sandbox_html':
      return 'Build HTML/CSS/JS'
    case 'refine_canvas':
      return 'Refine canvas'
    case 'audit_craft':
      return 'Craft audit'
    default:
      return rawName.replace(/_/g, ' ')
  }
}

export function formatDurationShort(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) {return ''}
  if (ms < 1000) {return `${Math.round(ms)}ms`}
  return `${(ms / 1000).toFixed(1)}s`
}

export function formatFriendlyAgentError(raw: string): string {
  if (/429|rate limit|Too Many Requests/i.test(raw)) {
    return 'Rate limited — wait a moment and try again.'
  }
  if (/finish_reason=length/i.test(raw)) {
    return 'Output exceeded length limit. Ask for a more focused layout.'
  }
  if (/SARVAM_API_KEY/i.test(raw)) {
    return 'Sarvam API key is not configured on the backend.'
  }
  if (/network|fetch failed|ECONNREFUSED/i.test(raw)) {
    return 'Could not reach the backend server.'
  }
  return raw.slice(0, 180)
}
