export type PopupInitialFocus = string | ((panel: HTMLElement) => HTMLElement | null)
// Inertness follows the flat tree rather than only the element's DOM ancestors.
// A modal dialog escapes inherited inertness, but not its own inert attribute.
function inertInComposedTree(element: Element): boolean {
  let current: Element | null = element
  while (current) {
    if (current.hasAttribute('inert')) return true
    if (current.localName === 'dialog' && current.ownerDocument.defaultView?.CSS.supports('selector(:modal)') && current.matches(':modal')) return false
    const slot: HTMLSlotElement | null = current.assignedSlot
    if (slot) { current = slot; continue }
    const parent: Element | null = current.parentElement
    if (parent) { current = parent; continue }
    const root = current.getRootNode()
    current = 'host' in root ? (root as ShadowRoot).host : null
  }
  return false
}
export function availablePopupFocus(element: HTMLElement): boolean {
  const view = element.ownerDocument.defaultView
  return element.isConnected && !element.matches(':disabled, [hidden]') && !element.closest('[hidden]') && !inertInComposedTree(element) && !!element.getClientRects().length && view?.getComputedStyle(element).visibility === 'visible'
}
export function initialPopupFocus(panel: HTMLElement, initial?: PopupInitialFocus): HTMLElement {
  let target: HTMLElement | null | undefined
  try {
    if (typeof initial === 'function') target = initial(panel)
    else if (initial) target = panel.querySelector<HTMLElement>(initial)
    else target = [...panel.querySelectorAll<HTMLElement>('[autofocus], input:not([type="hidden"]), select, textarea, [contenteditable="true"]')].find(availablePopupFocus)
  } catch { /* Invalid selectors use the panel. */ }
  return target && typeof target.focus === 'function' && panel.contains(target) && availablePopupFocus(target) ? target : panel
}
export function restorePopupFocus(element: HTMLElement | null | undefined): void {
  if (element && availablePopupFocus(element)) element.focus({ preventScroll: true })
}
