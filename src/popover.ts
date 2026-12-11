import { activeElementInTree, canRestoreFocus, createCleanupScope, createStore, type ReadableStore, type Cleanup } from '@palmui/core';
import { initialPopupFocus, restorePopupFocus, type PopupInitialFocus } from './focus.js';
import { observeAnchoredPosition, listenOutside, showNativePopover, hideNativePopover, type Positioner } from './positioner.js';
import type { Alignment, Placement, Position } from './geometry.js';
import { createPopupExit } from './popup-exit.js';
import { localPopupPosition } from './position-css.js';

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
  if (!root.isConnected || !root.ownerDocument.defaultView) throw new Error('Popover requires a connected root');
  const tree = root.getRootNode() as Document | ShadowRoot;
  if (!root.contains(trigger) || !root.contains(panel) || !panel.contains(content)) throw new Error('Popover elements must belong to the supplied root');
  if (mounted.has(root)) throw new Error('Popover already mounted');
  const scope = createCleanupScope();
  const store = createStore<PopoverState>(Object.freeze({ open: false }));
  let options = { ...initial };
  let positioner: Positioner | undefined, outside: Cleanup | undefined, disposed = false;
  let revision = 0, positionRevision = 0, nativeOpening = false;
  let deferredOpen: number | undefined;
  const saved = new Map<Element, Map<string, string | null>>();
  const motion = createPopupExit(panel, 'palm-ui-popover-native-leave');
  function own(element: Element, name: string, value: string | null) {
    let attributes = saved.get(element);
    if (!attributes) saved.set(element, attributes = new Map());
    if (!attributes.has(name)) attributes.set(name, element.getAttribute(name));
    if (value === null) element.removeAttribute(name); else element.setAttribute(name, value);
  }
  function apply(position: Position) {
    position = localPopupPosition(position, panel, content);
    panel.style.left = `${position.left}px`; panel.style.top = `${position.top}px`;
    panel.style.width = `${position.width}px`; panel.style.height = `${position.height}px`;
    panel.style.maxHeight = `${position.maxHeight}px`;
    panel.style.setProperty('--palm-anchored-content-max-height', `${position.contentMaxHeight}px`);
    panel.style.visibility = 'visible'; panel.dataset.placement = position.placement;
  }
  function release() {
    positionRevision++;
    const previous = positioner, removeOutside = outside;
    positioner = undefined; outside = undefined;
    try { previous?.destroy(); } finally { removeOutside?.(); }
  }
  function position() {
    release();
    if (!store.getSnapshot().open || disposed) return;
    const ticket = positionRevision;
    const current = () => !disposed && positionRevision === ticket && store.getSnapshot().open;
    const binding = observeAnchoredPosition({
      anchor: trigger, panel, content, align: options.align, placement: options.placement,
      fitAvailableHeight: true, logicalAlignment: true,
      onPosition: value => { if (current()) apply(value); },
      onDismiss: () => { if (current()) close(false); },
    });
    // Initial measurement may synchronously dismiss an offscreen anchor.
    if (!current()) { binding.destroy(); return; }
    positioner = binding;
    if (options.closeOnOutside !== false) outside = listenOutside(root, () => { if (current()) close(false); });
  }
  // Removing the native popover attribute during beforetoggle (for example
  // during destroy) can make the browser throw after disposal has finished.
  // Never suppress errors belonging to a still-current binding.
  function cancelledNativeOperation(error: unknown, ticket: number) {
    return disposed && ticket !== revision && error instanceof panel.ownerDocument.defaultView!.DOMException;
  }
  function close(restoreFocus = true) {
    if (scope.disposed) return;
    deferredOpen = undefined;
    if (!store.getSnapshot().open) {
      if (nativeOpening) revision++;
      return;
    }
    const ticket = ++revision;
    const previousFocus = activeElementInTree(panel);
    const hadFocus = panel.contains(previousFocus);
    const errors: unknown[] = [];
    // A failed positioning cleanup must not prevent the native close or the
    // publication of its completed state. Preserve any subsequent errors too.
    try { release(); } catch (error) { errors.push(error); }
    try {
      if (ticket !== revision) return;
      try { motion.close(!disposed); }
      catch (error) {
        if (!cancelledNativeOperation(error, ticket)) throw error;
        return;
      }
      // A nested close or destroy during native beforetoggle already owns
      // publication and cleanup. Do not write attributes or notify again.
      if (ticket !== revision) return;
      trigger.setAttribute('aria-expanded', 'false'); trigger.removeAttribute('aria-controls');
      // Store publication commits the snapshot before reporting subscriber errors.
      // Continue independent close notifications and focus recovery for this revision.
      try { store.setSnapshot(Object.freeze({ open: false })); } catch (error) { errors.push(error); }
      if (ticket !== revision) return;
      try { options.onOpenChange?.(false); } catch (error) { errors.push(error); }
      if (restoreFocus && hadFocus && !disposed && ticket === revision && !store.getSnapshot().open && canRestoreFocus(panel, previousFocus ?? undefined)) restorePopupFocus(trigger);
    } catch (error) { errors.push(error); }
    finally {
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1) throw new AggregateError(errors, 'Popover close failed');
    }
  }
  // A programmatic opening can legitimately start with focus in another
  // tree. Detect a change caused by the initial-focus callback rather than
  // rejecting that pre-existing focus. Observe enclosing closed roots too.
  function captureFocus() {
    const root = panel.getRootNode() as Document | ShadowRoot;
    const chain: Array<readonly [Document | ShadowRoot, Element | null]> = [];
    let tree = root;
    for (;;) {
      chain.push([tree, tree.activeElement]);
      if (!('host' in tree)) break;
      tree = tree.host.getRootNode() as Document | ShadowRoot;
    }
    return () => panel.getRootNode() === root && chain.every(([tree, active]) => tree.activeElement === active);
  }
  function show() {
    if (disposed || nativeOpening || options.disabled || trigger.matches(':disabled, [aria-disabled="true"]') || store.getSnapshot().open) return;
    // A native beforetoggle callback during asynchronous exit completion
    // must not publish a new opening before the old native hide settles.
    if (motion.finishing) {
      const ticket = ++revision;
      deferredOpen = ticket;
      queueMicrotask(() => {
        if (deferredOpen !== ticket) return;
        deferredOpen = undefined;
        show();
      });
      return;
    }
    deferredOpen = undefined;
    const ticket = ++revision;
    const current = () => !disposed && ticket === revision && store.getSnapshot().open;
    nativeOpening = true;
    try {
      motion.prepare();
      if (disposed || ticket !== revision) return;
      panel.hidden = false;
      panel.style.visibility = 'hidden';
      showNativePopover(panel);
    } catch (error) {
      if (cancelledNativeOperation(error, ticket)) return;
      if (!disposed && ticket === revision) panel.hidden = true;
      throw error;
    } finally { nativeOpening = false; }
    if (disposed) return;
    // The opening beforetoggle event is cancelable; an ignored native show
    // is not a successful logical opening. Also honor a close/disable that
    // arrived while the native transition was pending.
    if (ticket !== revision || options.disabled || trigger.matches(':disabled, [aria-disabled="true"]') ||
      (typeof panel.showPopover === 'function' && panel.hasAttribute('popover') && !panel.matches(':popover-open'))) {
      motion.close(false);
      return;
    }
    try {
      trigger.setAttribute('aria-expanded', 'true'); trigger.setAttribute('aria-controls', panel.id);
      store.setSnapshot(Object.freeze({ open: true }));
      if (!current()) return;
      position();
      if (!current()) return;
      const initial = options.initialFocus;
      const unchanged = typeof initial === 'function' ? captureFocus() : undefined;
      const target = initial ? initialPopupFocus(panel, initial) : panel;
      if (current() && (!unchanged || unchanged() || canRestoreFocus(panel))) target.focus({ preventScroll: true });
      if (current()) options.onOpenChange?.(true);
    } catch (error) { if (current()) close(false); throw error; }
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
    scope.add(() => {
      for (const [element, attrs] of saved) for (const [name, value] of attrs) {
        if (value === null) {
          // Synchronize lazily serialized CSSOM attributes before removing them.
          // WebKit can otherwise materialize an empty style attribute afterwards.
          if (element.hasAttribute(name)) element.removeAttribute(name);
        } else element.setAttribute(name, value);
      }
    });
    if (!panel.id) {
      let id: string;
      do { id = 'palm-ui-popover-' + ++sequence; } while (tree.getElementById(id));
      panel.id = id;
    }
    own(panel, 'data-palm-native-motion', '');
    panel.setAttribute('popover', 'manual'); panel.setAttribute('role', panel.getAttribute('role') ?? 'dialog');
    if (!panel.hasAttribute('tabindex')) panel.tabIndex = -1;
    panel.hidden = true; trigger.setAttribute('aria-haspopup', 'dialog'); trigger.setAttribute('aria-expanded', 'false'); trigger.removeAttribute('aria-controls');
    // Register rollback before the first listener: a later registration may fail.
    scope.add(() => { trigger.removeEventListener('click', click); root.removeEventListener('keydown', key); panel.removeEventListener('click', closeButton); });
    trigger.addEventListener('click', click); root.addEventListener('keydown', key); panel.addEventListener('click', closeButton);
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
      revision++;
      // Each remaining cleanup must run even when a native close fails.
      try { close(false); }
      finally {
        try { motion.finish(); }
        finally {
          try { release(); }
          finally { try { scope.dispose(); } finally { store.destroy(); } }
        }
      }
    },
  };
}
