import { tooltipPosition } from './geometry.js'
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
  do { id = `palm-ui-tooltip-${++nextId}` } while (document.getElementById(id))
  popup.id = id
  popup.className = 'palm-ui-tooltip'
  popup.setAttribute('role', 'tooltip')
  popup.setAttribute('popover', 'manual')
  popup.hidden = true
  content.className = 'palm-ui-tooltip__content'
  popup.append(content)
  tooltipLayer(element).append(popup)

  let options = normalize(value)
  let open = false
  let triggerHovered = false
  let popupHovered = false
  let focused = element.matches(':focus-within')
  let dismissed = false
  let timer: number | undefined
  let frame: number | undefined
  const resize = view.ResizeObserver ? new view.ResizeObserver(schedulePosition) : undefined
  let disposed = false

  function enabled() {
    return !!options.text && !options.disabled && !element.matches(':disabled, [aria-disabled="true"]')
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
    if (!open || !element.isConnected) return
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
    popup.style.left = `${left}px`
    popup.style.top = `${top}px`
    popup.dataset.placement = placement
    popup.style.visibility = anchor.bottom > viewport.top && anchor.top < viewport.bottom
      && anchor.right > viewport.left && anchor.left < viewport.right ? 'visible' : 'hidden'
  }

  function schedulePosition() {
    if (open && frame === undefined) frame = view.requestAnimationFrame(position)
  }

  function onEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || popup.style.visibility !== 'visible') return
    event.preventDefault()
    event.stopPropagation()
    dismissed = triggerHovered || focused
    cancelTimer()
    setOpen(false)
  }

  function setOpen(next: boolean) {
    if (open === next) return
    open = next
    if (next) {
      popup.hidden = false
      if (!popup.matches(':popover-open')) popup.showPopover?.()
      position()
      resize?.observe(element)
      resize?.observe(popup)
      document.addEventListener('keydown', onEscape, true)
      view.addEventListener('resize', schedulePosition)
      view.addEventListener('scroll', schedulePosition, true)
      view.visualViewport?.addEventListener('resize', schedulePosition)
      view.visualViewport?.addEventListener('scroll', schedulePosition)
    } else {
      popupHovered = false
      if (popup.matches(':popover-open')) popup.hidePopover?.()
      popup.hidden = true
      popup.style.visibility = 'hidden'
      resize?.disconnect()
      document.removeEventListener('keydown', onEscape, true)
      view.removeEventListener('resize', schedulePosition)
      view.removeEventListener('scroll', schedulePosition, true)
      view.visualViewport?.removeEventListener('resize', schedulePosition)
      view.visualViewport?.removeEventListener('scroll', schedulePosition)
      if (frame !== undefined) view.cancelAnimationFrame(frame)
      frame = undefined
    }
  }

  function cancelTimer() {
    if (timer !== undefined) view.clearTimeout(timer)
    timer = undefined
  }

  function synchronize() {
    cancelTimer()
    const engaged = triggerHovered || popupHovered || focused
    if (!engaged) dismissed = false
    if (!enabled()) { setOpen(false); return }
    const next = engaged && !dismissed
    if (next === open) return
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

  function update(next: TooltipBinding) {
    if (disposed) return
    const previous = options
    options = normalize(next)
    if (content.textContent !== options.text) content.textContent = options.text
    describe(enabled())
    if (!enabled() || timer === undefined || previous.openDelay !== options.openDelay || previous.closeDelay !== options.closeDelay) synchronize()
    schedulePosition()
  }

  update(value)
  return {
    update,
    dispose() {
      if (disposed) return
      disposed = true
      cancelTimer()
      setOpen(false)
      events.abort()
      describe(false)
      popup.remove()
    },
  }
}

