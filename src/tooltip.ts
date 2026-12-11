import { createCleanupScope, listenToViewport } from '@palmui/core'
import { tooltipPosition } from './geometry.js'
import { effectiveCssZoom } from './position-css.js'
import type { TooltipBinding, TooltipOptions } from './tooltip.types.js'

let nextId = 0
const tooltipTokens = ['background', 'foreground', 'border', 'radius', 'gap'].map(name => `--palm-tooltip-${name}`)

function tooltipLayer(element: HTMLElement): ParentNode {
  const document = element.ownerDocument
  const root = element.getRootNode()
  return element.closest('dialog[open], [popover]') ?? (root instanceof document.defaultView!.ShadowRoot ? root : document.body)
}

function delayOr(value: number | undefined, fallback: number) {
  return value === undefined || !Number.isFinite(value) ? fallback : Math.min(2_147_483_647, Math.max(0, value))
}

function normalize(value: TooltipBinding): Required<TooltipOptions> {
  const options = typeof value === 'string' ? { text: value } : value
  return {
    text: options?.text.trim() ?? '',
    placement: options?.placement ?? 'top',
    openDelay: delayOr(options?.openDelay, 350),
    closeDelay: delayOr(options?.closeDelay, 120),
    disabled: options?.disabled ?? false,
  }
}

export function mountTooltip(element: HTMLElement, value: TooltipBinding) {
  const document = element.ownerDocument
  const view = document.defaultView!
  if (!view || !element.isConnected) throw new Error('Tooltip requires a connected element')
  const popup = document.createElement('span')
  const content = document.createElement('span')
  let id: string
  do { id = `palm-ui-tooltip-${++nextId}` } while ((element.getRootNode() as Document | ShadowRoot).getElementById(id))
  popup.id = id
  popup.className = 'palm-ui-tooltip'
  popup.setAttribute('role', 'tooltip')
  popup.setAttribute('popover', 'manual')
  popup.hidden = true
  content.className = 'palm-ui-tooltip__content'
  popup.append(content)

  let options = normalize(value)
  let open = false, requestedOpen = false, transitioning = false
  let triggerHovered = false
  let popupHovered = false
  let focused = element.matches(':focus-within')
  let dismissed = false
  let timer: number | undefined
  let frame: number | undefined
  const resize = view.ResizeObserver ? new view.ResizeObserver(schedulePosition) : undefined
  let disposed = false
  let openScope: ReturnType<typeof createCleanupScope> | undefined

  function enabled() {
    return element.isConnected && !!options.text && !options.disabled && !element.matches(':disabled, [aria-disabled="true"]')
  }

  function describe(add: boolean) {
    const ids = (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
    if (ids.includes(id) === add) return
    const next = add ? [...ids, id] : ids.filter(token => token !== id)
    if (next.length) element.setAttribute('aria-describedby', next.join(' '))
    else element.removeAttribute('aria-describedby')
  }

  function position() {
    frame = undefined
    if (!open || disposed) return
    if (!element.isConnected) { setOpen(false); return }
    const theme = view.getComputedStyle(element)
    for (const token of tooltipTokens) {
      const value = theme.getPropertyValue(token)
      if (popup.style.getPropertyValue(token) !== value) popup.style.setProperty(token, value)
    }
    const anchor = element.getBoundingClientRect()
    const visual = view.visualViewport
    const viewport = new view.DOMRect(
      visual?.offsetLeft ?? 0,
      visual?.offsetTop ?? 0,
      visual?.width ?? document.documentElement.clientWidth,
      visual?.height ?? document.documentElement.clientHeight,
    )
    const { left, top, placement } = tooltipPosition(anchor, popup.getBoundingClientRect(), viewport, options.placement)
    const zoom = effectiveCssZoom(popup)
    popup.style.left = `${left / zoom}px`
    popup.style.top = `${top / zoom}px`
    popup.dataset.placement = placement
    popup.style.visibility = anchor.bottom > viewport.top && anchor.top < viewport.bottom
      && anchor.right > viewport.left && anchor.left < viewport.right ? 'visible' : 'hidden'
  }

  function schedulePosition() {
    if (open && frame === undefined) frame = view.requestAnimationFrame(position)
  }

  function onEscape(event: KeyboardEvent) {
    if (!open || disposed || event.key !== 'Escape' || event.defaultPrevented || event.isComposing || popup.style.visibility !== 'visible') return
    event.preventDefault()
    event.stopPropagation()
    dismissed = triggerHovered || focused
    cancelTimer()
    setOpen(false)
  }

  function releaseOpenResources() {
    const scope = openScope
    openScope = undefined
    scope?.dispose()
  }

  function hide() {
    open = false
    popupHovered = false
    const errors: unknown[] = []
    try { releaseOpenResources() } catch (error) { errors.push(error) }
    try {
      if (popup.matches(':popover-open')) popup.hidePopover?.()
    } catch (error) {
      if (!disposed || !(error instanceof view.DOMException)) errors.push(error)
    } finally {
      popup.hidden = true
      popup.style.visibility = 'hidden'
    }
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1) throw new AggregateError(errors, 'Tooltip close failed')
  }

  function setOpen(next: boolean) {
    // Removing a hovered element need not dispatch pointerleave. An observed
    // detachment invalidates engagement, including a pending opening.
    if (!element.isConnected) {
      triggerHovered = popupHovered = focused = dismissed = false
      cancelTimer()
      next = false
    }
    requestedOpen = next && !disposed
    if (transitioning) return
    transitioning = true
    try {
      // Synchronous beforetoggle handlers may cancel, disable, reopen or
      // dispose the binding. Settle their requests after the native operation.
      while (open !== requestedOpen) {
        if (!requestedOpen) { hide(); continue }
        popup.hidden = false
        if (!popup.matches(':popover-open')) popup.showPopover?.()
        if (disposed) return
        // A canceled native opening must not install open-only resources.
        if (typeof popup.showPopover === 'function' && popup.hasAttribute('popover') && !popup.matches(':popover-open')) {
          setOpen(false)
          popup.hidden = true
          popup.style.visibility = 'hidden'
          continue
        }
        open = true
        if (!requestedOpen || !enabled()) { setOpen(false); continue }
        // Each opening owns its resources, including partial registration.
        const scope = createCleanupScope()
        openScope = scope
        scope.add(() => {
          const pending = frame
          frame = undefined
          if (pending !== undefined) view.cancelAnimationFrame(pending)
        })
        scope.add(() => resize?.disconnect())
        position()
        resize?.observe(element)
        resize?.observe(popup)
        scope.add(() => document.removeEventListener('keydown', onEscape, true))
        document.addEventListener('keydown', onEscape, true)
        scope.add(listenToViewport(view, schedulePosition, schedulePosition, schedulePosition, [element]))
      }
    } catch (error) {
      // Disposal from beforetoggle can make the browser throw after
      // the owned surface was removed. Other native errors propagate.
      const canceled = disposed && error instanceof view.DOMException
      try { hide() }
      catch (cleanupError) {
        if (canceled) throw cleanupError
        throw new AggregateError([error, cleanupError], 'Tooltip transition failed')
      } finally { requestedOpen = false }
      if (!canceled) throw error
    } finally { transitioning = false }
  }

  function cancelTimer() {
    if (timer !== undefined) view.clearTimeout(timer)
    timer = undefined
  }

  function synchronize() {
    if (disposed) return
    cancelTimer()
    const engaged = triggerHovered || popupHovered || focused
    if (!engaged) dismissed = false
    if (!enabled()) { setOpen(false); return }
    const next = engaged && !dismissed
    if (next === requestedOpen) return
    const delay = next ? options.openDelay : options.closeDelay
    if (!delay) setOpen(next)
    else timer = view.setTimeout(() => { timer = undefined; setOpen(next && enabled()) }, delay)
  }

  function setTriggerHover(hovered: boolean, event: PointerEvent) {
    if (event.pointerType === 'touch') return
    triggerHovered = hovered
    // Moving directly into the popover's padding keeps the hover area continuous.
    if (!hovered && event.relatedTarget instanceof view.Node && popup.contains(event.relatedTarget)) popupHovered = true
    synchronize()
  }

  const events = new view.AbortController()
  const listener = { signal: events.signal }

  function update(next: TooltipBinding) {
    if (disposed) return
    const previous = options
    options = normalize(next)
    if (content.textContent !== options.text) content.textContent = options.text
    describe(enabled())
    if (!enabled() || timer === undefined || previous.openDelay !== options.openDelay || previous.closeDelay !== options.closeDelay) synchronize()
    schedulePosition()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    const scope = createCleanupScope()
    scope.add(() => popup.remove())
    scope.add(() => describe(false))
    scope.add(releaseOpenResources)
    scope.add(() => setOpen(false))
    scope.add(() => events.abort())
    scope.add(cancelTimer)
    scope.dispose()
  }

  // Do not publish an owned surface until its prerequisites have been
  // created. Roll back partial listener registration and initial opening.
  try {
    tooltipLayer(element).append(popup)
    element.addEventListener('pointerenter', event => setTriggerHover(true, event), listener)
    element.addEventListener('pointerleave', event => setTriggerHover(false, event), listener)
    element.addEventListener('focusin', () => { focused = true; synchronize() }, listener)
    element.addEventListener('focusout', event => {
      focused = event.relatedTarget instanceof view.Node && element.contains(event.relatedTarget)
      synchronize()
    }, listener)
    popup.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return
      popupHovered = true
      synchronize()
    }, listener)
    popup.addEventListener('pointerleave', event => {
      popupHovered = false
      if (event.relatedTarget instanceof view.Node && element.contains(event.relatedTarget)) triggerHovered = true
      synchronize()
    }, listener)
    update(value)
  } catch (error) {
    dispose()
    throw error
  }
  return { update, dispose }
}

