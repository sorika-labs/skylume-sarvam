/**
 * Lightweight tool-activity formatting helpers (pattern inspired by qaml-ai/camelAI).
 */

export function formatToolDisplayName(rawName: string): string {
  switch (rawName) {
    case 'plan_workspace':
    case 'design_brief':
      return 'plan_workspace'
    case 'write_files':
    case 'write_sandbox_html':
      return 'write_files'
    case 'patch_files':
    case 'refine_canvas':
      return 'patch_files'
    case 'compute_diff':
      return 'compute_diff'
    case 'run_checks':
    case 'audit_craft':
      return 'run_checks'
    default:
      return rawName
  }
}

export function formatDurationShort(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) {return ''}
  if (ms < 1000) {return `${Math.round(ms)}ms`}
  return `${(ms / 1000).toFixed(1)}s`
}

export function formatFriendlyAgentError(raw: string): string {
  if (/429|rate limit|Too Many Requests/i.test(raw)) {
    return 'Rate limited — wait a moment and retry.'
  }
  if (/finish_reason=length/i.test(raw)) {
    return 'Output exceeded length limit. Ask for a smaller edit.'
  }
  if (/SARVAM_API_KEY/i.test(raw)) {
    return 'Sarvam API key is not configured on the backend.'
  }
  if (/network|fetch failed|ECONNREFUSED/i.test(raw)) {
    return 'Could not reach the backend server.'
  }
  return raw.slice(0, 180)
}
