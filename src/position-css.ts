import type { Position } from './geometry.js';

/** Effective CSS zoom, distinct from pinch zoom and transform scaling. */
export function effectiveCssZoom(element: Element): number {
  const native = element.currentCSSZoom;
  if (Number.isFinite(native) && native > 0) return native;
  const view = element.ownerDocument.defaultView;
  if (!view) return 1;
  // Older engines exposing CSS zoom but not currentCSSZoom. Follow the
  // composed tree, including slots and closed shadow hosts.
  let factor = 1;
  let current: Element | null = element;
  while (current) {
    const value = Number.parseFloat(view.getComputedStyle(current).zoom);
    if (Number.isFinite(value) && value > 0) factor *= value;
    const slot: HTMLSlotElement | null = current.assignedSlot;
    if (slot) { current = slot; continue; }
    const parent: Element | null = current.parentElement;
    if (parent) { current = parent; continue; }
    const root = current.getRootNode();
    current = 'host' in root ? (root as ShadowRoot).host : null;
  }
  return Number.isFinite(factor) && factor > 0 ? factor : 1;
}

/** Convert viewport CSS pixels from the positioner into local CSS lengths. */
export function localPopupPosition(position: Position, panel: HTMLElement, content: HTMLElement): Position {
  const panelZoom = effectiveCssZoom(panel), contentZoom = effectiveCssZoom(content);
  if (panelZoom === 1 && contentZoom === 1) return position;
  return Object.freeze({ placement: position.placement,
    left: position.left / panelZoom, top: position.top / panelZoom,
    width: position.width / panelZoom, height: position.height / panelZoom,
    maxHeight: position.maxHeight / panelZoom, contentMaxHeight: position.contentMaxHeight / contentZoom });
}
