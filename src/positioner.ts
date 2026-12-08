import { createCleanupScope, listenToViewport, observeAnchorVisibility, viewportBounds, type Cleanup } from '@palmui/core';
import { anchoredPosition, anchorVisible, type Alignment, type Placement, type Point, type Position } from './geometry.js';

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
  let frame: number | undefined, dismissed = false;
  function dismiss() {
    if (scope.disposed || dismissed) return;
    dismissed = true;
    options.onDismiss();
  }
  function update() {
    if (frame !== undefined) view!.cancelAnimationFrame(frame);
    frame = undefined;
    if (scope.disposed || dismissed) return;
    if (!anchor.isConnected || !panel.isConnected) { dismiss(); return; }
    const rect = anchor.getBoundingClientRect(), body = content.getBoundingClientRect();
    const viewport = viewportBounds(view!);
    if (!anchorVisible(rect, viewport)) { dismiss(); return; }
    const css = view!.getComputedStyle(panel);
    const borderInline = px(css.borderLeftWidth) + px(css.borderRightWidth);
    const borderBlock = px(css.borderTopWidth) + px(css.borderBottomWidth);
    const lengths = ruler.getBoundingClientRect();
    options.onPosition(anchoredPosition({
      anchor: rect, viewport, width: body.width + borderInline, height: Math.max(body.height, content.scrollHeight) + borderBlock,
      margin: lengths.width, gap: lengths.height, borderBlock, placement: options.placement, align: options.align,
      point: options.point, fitAvailableHeight: options.fitAvailableHeight,
      rtl: options.logicalAlignment === true && view!.getComputedStyle(anchor).direction === 'rtl',
    }));
  }
  function schedule() {
    if (!scope.disposed && !dismissed && frame === undefined) frame = view!.requestAnimationFrame(update);
  }
  function scroll(event: Event) {
    if (event.target && event.composedPath().includes(panel)) return;
    if (options.scrollBehavior === 'dismiss') dismiss();
    else schedule();
  }
  try {
    panel.append(ruler);
    scope.add(() => ruler.remove());
    scope.add(() => { if (frame !== undefined) view.cancelAnimationFrame(frame); frame = undefined; });
    if (view.ResizeObserver) {
      const observer = new view.ResizeObserver(schedule);
      scope.add(() => observer.disconnect());
      observer.observe(content); observer.observe(anchor); observer.observe(ruler);
    }
    scope.add(listenToViewport(view, schedule, scroll, options.scrollBehavior === 'dismiss' ? undefined : schedule));
    if (options.scrollBehavior !== 'dismiss') scope.add(observeAnchorVisibility(anchor, dismiss));
    update();
  } catch (error) { scope.dispose(); throw error; }
  return { update, destroy: scope.dispose };
}
export function listenOutside(root: HTMLElement, callback: (event: Event) => void, focus = true): Cleanup {
  const scope = createCleanupScope();
  // Outside a closed shadow root, composedPath intentionally omits its
  // internal elements. Each enclosing tree checks its own visible boundary;
  // the innermost listener still distinguishes the actual popup from siblings.
  let boundary: Element = root;
  try {
    for (;;) {
      const current = boundary;
      const tree = current.getRootNode() as Document | ShadowRoot;
      const listener = (event: Event) => {
        if (!scope.disposed && root.isConnected && !event.composedPath().includes(current)) callback(event);
      };
      tree.addEventListener('pointerdown', listener, true);
      scope.add(() => tree.removeEventListener('pointerdown', listener, true));
      if (focus) {
        tree.addEventListener('focusin', listener, true);
        scope.add(() => tree.removeEventListener('focusin', listener, true));
      }
      if (!('host' in tree)) break;
      boundary = tree.host;
    }
  } catch (error) { scope.dispose(); throw error; }
  return scope.dispose;
}
