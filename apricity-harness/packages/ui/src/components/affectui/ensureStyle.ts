/**
 * Minimal React 18-safe singleton style injector for affectUI components
 * (replaces React 19's `<style href="..." precedence="default">` hoisting).
 */
export function ensureStyleOnce(id: string, css: string): void {
  if (typeof document === 'undefined') {return}
  const attr = 'data-affectui-style'
  if (document.head.querySelector(`style[${attr}="${id}"]`)) {return}
  const el = document.createElement('style')
  el.setAttribute(attr, id)
  el.textContent = css
  document.head.appendChild(el)
}
