import { createCleanupScope, listenToViewport, observeAnchorVisibility, viewportBounds, type Cleanup, listenOutsideInteraction } from '@palmui/core';
import { anchoredPosition, anchorVisible, type Alignment, type Placement, type Point, type Position } from './geometry.js';
import { effectiveCssZoom } from './position-css.js';

export interface PositionerOptions {
  readonly anchor: HTMLElement;
  readonly panel: HTMLElement;
  readonly content: HTMLElement;
  align?: Alignment | undefined;
  placement?: Placement | undefined;
  tokenPrefix?: string | undefined;
  fitAvailableHeight?: boolean | undefined;
  logicalAlignment?: boolean | undefined;
  point?: Point | null | undefined;
  scrollBehavior?: 'dismiss' | 'reposition' | undefined;
  onPosition(position: Position): void;
  onDismiss(): void;
}
export interface Positioner { update(): void; destroy(): void }
const px = (value: string) => Number.parseFloat(value) || 0;
export function showNativePopover(panel: HTMLElement) {
  if (typeof panel.showPopover === 'function' && panel.hasAttribute('popover') && !panel.matches(':popover-open')) panel.showPopover();
}
export function hideNativePopover(panel: HTMLElement) {
  if (typeof panel.hidePopover === 'function' && panel.hasAttribute('popover') && panel.matches(':popover-open')) panel.hidePopover();
}
/** Owns measurement, observers and scheduled work, not the renderer's markup or open state.
 * Call after the surface is displayed. The renderer applies the returned geometry. */
export function observeAnchoredPosition(options: PositionerOptions): Positioner {
  const { anchor, panel, content, tokenPrefix = 'popover' } = options;
  const document = anchor.ownerDocument, view = document.defaultView;
  if (!view || panel.ownerDocument !== document || content.ownerDocument !== document || !panel.contains(content)) {
    throw new Error('Anchored surfaces must belong to one active document');
  }
  if (!/^[a-z][a-z0-9-]*$/.test(tokenPrefix)) throw new TypeError('Invalid token prefix');
  const scope = createCleanupScope();
  const ruler = document.createElement('span');
  ruler.setAttribute('aria-hidden', 'true');
  ruler.style.cssText = 'position:absolute;inset:0 auto auto 0;display:block;visibility:hidden;pointer-events:none;contain:strict;box-sizing:border-box;padding:0;border:0;margin:0';
  ruler.style.width = `var(--palm-${tokenPrefix}-viewport-margin, 12px)`;
  ruler.style.height = `var(--palm-${tokenPrefix}-popup-gap, 8px)`;
  const widthProperty = '--palm-anchored-content-max-width';
  const previousWidth = panel.style.getPropertyValue(widthProperty);
  const previousPriority = panel.style.getPropertyPriority(widthProperty);
  let ownsWidth = false;
  let frame: number | undefined, dismissed = false, measureAll = false;
  let measuredScrollHeight: number | undefined;
  function dismiss() {
    if (scope.disposed || dismissed) return;
    dismissed = true;
    options.onDismiss();
  }
  function update() {
    if (frame !== undefined) view!.cancelAnimationFrame(frame);
    frame = undefined;
    measureAll = false;
    if (scope.disposed || dismissed) return;
    if (!anchor.isConnected || !panel.isConnected) { dismiss(); return; }
    const rect = anchor.getBoundingClientRect();
    const viewport = viewportBounds(view!);
    if (!anchorVisible(rect, viewport)) { dismiss(); return; }
    const css = view!.getComputedStyle(panel);
    const panelZoom = effectiveCssZoom(panel), contentZoom = effectiveCssZoom(content);
    const borderInline = (px(css.borderLeftWidth) + px(css.borderRightWidth)) * panelZoom;
    const borderBlock = (px(css.borderTopWidth) + px(css.borderBottomWidth)) * panelZoom;
    const lengths = ruler.getBoundingClientRect();
    // Constrain the measured content by the current visual viewport, not by
    // the width assigned to the panel on a previous measurement. In particular,
    // a popup must be able to grow again after a resize or pinch zoom.
    const margin = Math.min(lengths.width, viewport.width / 2, viewport.height / 2);
    const cap = Math.max(0, viewport.width - 2 * margin - borderInline) / contentZoom + 'px';
    if (panel.style.getPropertyValue(widthProperty) !== cap || panel.style.getPropertyPriority(widthProperty)) {
      panel.style.setProperty(widthProperty, cap);
      ownsWidth = true;
    }
    const body = content.getBoundingClientRect();
    measuredScrollHeight = content.scrollHeight;
    options.onPosition(anchoredPosition({
      anchor: rect, viewport, width: body.width + borderInline, height: Math.max(body.height, measuredScrollHeight * contentZoom) + borderBlock,
      margin: lengths.width, gap: lengths.height, borderBlock, placement: options.placement, align: options.align,
      point: options.point, fitAvailableHeight: options.fitAvailableHeight,
      rtl: options.logicalAlignment === true && view!.getComputedStyle(anchor).direction === 'rtl',
    }));
  }
  function scheduleMeasurement(full: boolean) {
    if (scope.disposed || dismissed) return;
    measureAll ||= full;
    if (frame !== undefined) return;
    frame = view!.requestAnimationFrame(() => {
      frame = undefined;
      const full = measureAll;
      measureAll = false;
      if (scope.disposed || dismissed) return;
      if (full || !anchor.isConnected || !panel.isConnected || content.scrollHeight !== measuredScrollHeight) update();
    });
  }
  function schedule() { scheduleMeasurement(true); }
  // An overflowing content box can retain its dimensions while its natural
  // height changes. Coalesce content mutations with ordinary measurements;
  // unchanged scroll height alone must not trigger another onPosition call.
  function scheduleContent() { scheduleMeasurement(false); }
  function scroll(event: Event) {
    if (event.target && event.composedPath().includes(panel)) return;
    if (options.scrollBehavior === 'dismiss') dismiss();
    else schedule();
  }
  try {
    panel.append(ruler);
    scope.add(() => ruler.remove());
    scope.add(() => {
      if (!ownsWidth) return;
      if (previousWidth) panel.style.setProperty(widthProperty, previousWidth, previousPriority);
      else panel.style.removeProperty(widthProperty);
    });
    scope.add(() => { if (frame !== undefined) view.cancelAnimationFrame(frame); frame = undefined; });
    if (view.ResizeObserver) {
      const observer = new view.ResizeObserver(schedule);
      scope.add(() => observer.disconnect());
      observer.observe(content, { box: 'border-box' });
      observer.observe(anchor, { box: 'border-box' });
      observer.observe(ruler, { box: 'border-box' });
      // Panel border changes affect its interior even when the assigned
      // border-box size has not changed.
      observer.observe(panel);
    }
    if (view.MutationObserver) {
      const observer = new view.MutationObserver(scheduleContent);
      scope.add(() => observer.disconnect());
      observer.observe(content, { subtree: true, childList: true, characterData: true, attributes: true });
    }
    content.addEventListener('load', scheduleContent, true);
    scope.add(() => content.removeEventListener('load', scheduleContent, true));
    scope.add(listenToViewport(view, schedule, scroll, options.scrollBehavior === 'dismiss' ? dismiss : schedule, [anchor]));
    if (options.scrollBehavior !== 'dismiss') scope.add(observeAnchorVisibility(anchor, dismiss));
    update();
  } catch (error) { scope.dispose(); throw error; }
  return { update, destroy: scope.dispose };
}
export function listenOutside(root: HTMLElement, callback: (event: Event) => void, focus = true): Cleanup {
  return listenOutsideInteraction([root], callback, focus);
}
