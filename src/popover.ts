import { createCleanupScope, createStore, type ReadableStore, type Cleanup } from '@palmui/core';
import { initialPopupFocus, restorePopupFocus, type PopupInitialFocus } from './focus.js';
import { observeAnchoredPosition, listenOutside, showNativePopover, hideNativePopover, type Positioner } from './positioner.js';
import type { Alignment, Placement, Position } from './geometry.js';
import { createPopupExit } from './popup-exit.js';

export interface PopoverOptions {
  root: HTMLElement;
  trigger: HTMLElement;
  panel: HTMLElement;
  content: HTMLElement;
  defaultOpen?: boolean | undefined;
  disabled?: boolean | undefined;
  closeOnOutside?: boolean | undefined;
  placement?: Placement | undefined;
  align?: Alignment | undefined;
  initialFocus?: PopupInitialFocus | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
}
export interface PopoverState { readonly open: boolean }
export interface PopoverBinding extends ReadableStore<PopoverState> {
  show(): void;
  close(restoreFocus?: boolean): void;
  toggle(): void;
  update(options: Partial<Omit<PopoverOptions, 'root' | 'trigger' | 'panel' | 'content' | 'defaultOpen'>>): void;
  destroy(): void;
}
let sequence = 0;
const mounted = new WeakSet<HTMLElement>();
/** Vanilla enhancement of existing accessible markup. The caller owns content and labels. */
export function mountPopover(initial: PopoverOptions): PopoverBinding {
  const { root, trigger, panel, content } = initial;
  if (!root.contains(trigger) || !root.contains(panel) || !panel.contains(content)) throw new Error('Popover elements must belong to the supplied root');
  if (mounted.has(root)) throw new Error('Popover already mounted');
  const scope = createCleanupScope();
  const store = createStore<PopoverState>(Object.freeze({ open: false }));
  let options = { ...initial };
  let positioner: Positioner | undefined, outside: Cleanup | undefined, disposed = false;
  const saved = new Map<Element, Map<string, string | null>>();
  const motion = createPopupExit(panel, 'palm-ui-popover-native-leave');
  function own(element: Element, name: string, value: string | null) {
    let attributes = saved.get(element);
    if (!attributes) saved.set(element, attributes = new Map());
    if (!attributes.has(name)) attributes.set(name, element.getAttribute(name));
    if (value === null) element.removeAttribute(name); else element.setAttribute(name, value);
  }
  function apply(position: Position) {
    panel.style.left = `${position.left}px`; panel.style.top = `${position.top}px`;
    panel.style.width = `${position.width}px`; panel.style.height = `${position.height}px`;
    panel.style.maxHeight = `${position.maxHeight}px`;
    panel.style.setProperty('--palm-anchored-content-max-height', `${position.contentMaxHeight}px`);
    panel.style.visibility = 'visible'; panel.dataset.placement = position.placement;
  }
  function release() { positioner?.destroy(); positioner = undefined; outside?.(); outside = undefined; }
  function position() {
    release();
    if (!store.getSnapshot().open || disposed) return;
    positioner = observeAnchoredPosition({
      anchor: trigger, panel, content, align: options.align, placement: options.placement,
      fitAvailableHeight: true, logicalAlignment: true, onPosition: apply, onDismiss: () => close(false),
    });
    if (store.getSnapshot().open && options.closeOnOutside !== false) outside = listenOutside(root, () => close(false));
  }
  function publish(open: boolean) {
    store.setSnapshot(Object.freeze({ open }));
    options.onOpenChange?.(open);
  }
  function close(restoreFocus = true) {
    if (!store.getSnapshot().open) return;
    const hadFocus = panel.contains(panel.ownerDocument.activeElement);
    release();
    motion.close(!disposed);
    trigger.setAttribute('aria-expanded', 'false'); trigger.removeAttribute('aria-controls');
    publish(false);
    if (restoreFocus && hadFocus && !store.getSnapshot().open) restorePopupFocus(trigger);
  }
  function show() {
    if (disposed || options.disabled || trigger.matches(':disabled, [aria-disabled="true"]') || store.getSnapshot().open) return;
    motion.prepare();
    panel.hidden = false;
    panel.style.visibility = 'hidden';
    try {
      showNativePopover(panel);
      trigger.setAttribute('aria-expanded', 'true'); trigger.setAttribute('aria-controls', panel.id);
      store.setSnapshot(Object.freeze({ open: true }));
      position();
      if (!store.getSnapshot().open) { release(); return; }
      (options.initialFocus ? initialPopupFocus(panel, options.initialFocus) : panel).focus({ preventScroll: true });
      options.onOpenChange?.(true);
    } catch (error) { close(false); throw error; }
  }
  function toggle() { if (store.getSnapshot().open) close(); else show(); }
  function click(event: MouseEvent) { if (!event.defaultPrevented) toggle(); }
  function key(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || !store.getSnapshot().open) return;
    event.preventDefault(); event.stopPropagation(); close();
  }
  function closeButton(event: MouseEvent) {
    if (!event.defaultPrevented && event.target instanceof panel.ownerDocument.defaultView!.Element &&
      event.target.closest('[data-popover-close]') && panel.contains(event.target)) { event.preventDefault(); close(); }
  }
  try {
    mounted.add(root); scope.add(() => { mounted.delete(root); });
    for (const [element, names] of [[panel, ['style','hidden','data-placement','id','popover','role','tabindex','data-palm-native-motion']], [trigger,['aria-expanded','aria-controls','aria-haspopup']]] as const) {
      for (const name of names) own(element, name, element.getAttribute(name));
    }
    scope.add(() => { for (const [element, attrs] of saved) for (const [name, value] of attrs) { if (value === null) element.removeAttribute(name); else element.setAttribute(name, value); } });
    if (!panel.id) { do { panel.id = 'palm-ui-popover-' + ++sequence; } while (panel.ownerDocument.getElementById(panel.id) !== panel); }
    own(panel, 'data-palm-native-motion', '');
    panel.setAttribute('popover', 'manual'); panel.setAttribute('role', panel.getAttribute('role') ?? 'dialog');
    if (!panel.hasAttribute('tabindex')) panel.tabIndex = -1;
    panel.hidden = true; trigger.setAttribute('aria-haspopup', 'dialog'); trigger.setAttribute('aria-expanded', 'false'); trigger.removeAttribute('aria-controls');
    trigger.addEventListener('click', click); root.addEventListener('keydown', key); panel.addEventListener('click', closeButton);
    scope.add(() => { trigger.removeEventListener('click', click); root.removeEventListener('keydown', key); panel.removeEventListener('click', closeButton); });
    if (initial.defaultOpen) show();
  } catch (error) { try { release(); hideNativePopover(panel); } finally { scope.dispose(); store.destroy(); } throw error; }
  return { getSnapshot: store.getSnapshot, subscribe: store.subscribe, show, close, toggle,
    update(next) {
      if (disposed) return;
      options = { ...options, ...next };
      if (options.disabled) close(false);
      else if (store.getSnapshot().open) position();
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      try { close(false); } finally { try { motion.finish(); release(); scope.dispose(); } finally { store.destroy(); } }
    },
  };
}
