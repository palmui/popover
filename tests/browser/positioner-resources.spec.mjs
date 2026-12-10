import { test } from './coverage-fixture.mjs'

async function runResourceCase(scenario) {
  const { observeAnchoredPosition } = await import('/dist/index.js')
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:40px;top:80px;--palm-popover-viewport-margin:12px;--palm-popover-popup-gap:8px'
  document.body.append(host)
  const anchor = document.createElement('button'), panel = document.createElement('div'), content = document.createElement('div')
  anchor.textContent = 'Anchor'; anchor.style.cssText = 'display:block;width:60px;height:20px;box-sizing:border-box'
  panel.setAttribute('popover', 'manual')
  panel.style.cssText = 'position:fixed;inset:auto;margin:0;padding:0;border:1px solid;box-sizing:border-box;overflow:hidden'
  content.style.cssText = 'width:120px;height:40px;overflow:auto'
  const child = document.createElement('div'); child.style.height = '100px'; content.append(child)
  panel.append(content); host.append(anchor, panel); panel.showPopover()
  const property = '--palm-anchored-content-max-width'
  const original = [content], bindings = []
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const frames = async (count = 4) => { for (let i = 0; i < count; i++) await new Promise(resolve => requestAnimationFrame(resolve)) }
  const style = () => [panel.style.getPropertyValue(property), panel.style.getPropertyPriority(property)]
  let positions = 0, dismissals = 0
  const options = { anchor, panel, content, onPosition() { positions++ }, onDismiss() { dismissals++ } }
  function mount(overrides = {}) {
    const binding = observeAnchoredPosition({ ...options, ...overrides }); bindings.push(binding); return binding
  }
  function retainedMarkup() {
    same(panel.children.length, original.length, 'measurement nodes removed')
    same(panel.firstElementChild, content, 'caller content retained')
    same(panel.matches(':popover-open'), true, 'positioner does not own native open state')
  }
  function observe(target, types) {
    const add = target.addEventListener, remove = target.removeEventListener, live = []
    const capture = options => typeof options === 'boolean' ? options : Boolean(options?.capture)
    target.addEventListener = function (type, listener, options) {
      const result = add.call(this, type, listener, options)
      if (types.includes(type) && !live.some(r => r.type === type && r.listener === listener && r.capture === capture(options))) live.push({ type, listener, capture: capture(options) })
      return result
    }
    target.removeEventListener = function (type, listener, options) {
      const result = remove.call(this, type, listener, options)
      const i = live.findIndex(r => r.type === type && r.listener === listener && r.capture === capture(options))
      if (i >= 0) live.splice(i, 1)
      return result
    }
    return { count: () => live.length, restore() { target.addEventListener = add; target.removeEventListener = remove } }
  }
  function observeNativeObservers() {
    const records = [], saved = []
    for (const name of ['ResizeObserver', 'MutationObserver', 'IntersectionObserver']) {
      const Native = window[name]
      if (!Native) continue
      saved.push([name, Native])
      window[name] = class extends Native {
        constructor(callback) { super(callback); this.record = { name, disconnected: false, observed: false }; records.push(this.record) }
        observe(target, options) { const result = super.observe(target, options); this.record.observed = true; return result }
        disconnect() { const result = super.disconnect(); this.record.disconnected = true; return result }
      }
    }
    return { records, restore() { for (const [name, Native] of saved) window[name] = Native } }
  }
  try {
    if (scenario === 'failed initial callback and retry') {
      panel.style.setProperty(property, '123px', 'important')
      const listeners = [observe(window, ['resize', 'scroll']), observe(content, ['load'])]
      if (window.visualViewport) listeners.push(observe(window.visualViewport, ['resize', 'scroll']))
      const counts = () => listeners.map(w => w.count())
      let callerCalls = 0
      const caller = () => { callerCalls++ }
      window.addEventListener('resize', caller)
      const baseline = counts(), observers = observeNativeObservers()
      try {
        const failure = new Error('renderer refused initial geometry')
        let caught, invoked = 0
        try { mount({ onPosition() { invoked++; if (style()[0] === '123px') throw new Error('width cap not applied'); throw failure } }) }
        catch (error) { caught = error }
        same(invoked, 1, 'initial renderer callback actually ran')
        same(caught, failure, 'original renderer error propagates')
        retainedMarkup(); equal(style(), ['123px', 'important'], 'failed mount restores caller width')
        equal(counts(), baseline, 'failed mount releases event subscriptions')
        same(observers.records.length > 0, true, 'native observer resources were acquired')
        same(observers.records.every(r => r.observed && r.disconnected), true, 'failed mount disconnects every acquired observer')
        const next = mount(); const count = positions
        same(count > 0, true, 'retry reports geometry')
        await frames(); next.destroy(); next.destroy(); retainedMarkup()
        equal(style(), ['123px', 'important'], 'retry restores caller width')
        equal(counts(), baseline, 'destroy releases only owned subscriptions')
        same(observers.records.every(r => r.disconnected), true, 'destroy disconnects native observers')
        const stopped = positions, beforeCaller = callerCalls
        next.update(); window.dispatchEvent(new Event('resize')); await frames()
        same(positions, stopped, 'destroyed binding no longer reports geometry')
        same(callerCalls, beforeCaller + 1, 'caller resize listener survives teardown')
      } finally {
        for (const binding of bindings.reverse()) binding.destroy()
        window.removeEventListener('resize', caller); listeners.forEach(w => w.restore()); observers.restore()
      }
    } else if (scenario === 'scheduled measurement retired by destroy') {
      const binding = mount(); await frames()
      const previous = positions
      const request = window.requestAnimationFrame, cancel = window.cancelAnimationFrame, pending = new Set()
      window.requestAnimationFrame = function (callback) {
        const id = request.call(this, time => { pending.delete(id); callback(time) })
        pending.add(id); return id
      }
      window.cancelAnimationFrame = function (id) { pending.delete(id); return cancel.call(this, id) }
      try {
        window.dispatchEvent(new Event('resize')); window.dispatchEvent(new Event('resize'))
        same(positions, previous, 'viewport events are deferred')
        same(pending.size > 0, true, 'positioner actually schedules measurement')
        binding.destroy(); binding.destroy()
        same(pending.size, 0, 'destroy cancels owned scheduled work')
      } finally { window.requestAnimationFrame = request; window.cancelAnimationFrame = cancel }
      retainedMarkup(); equal(style(), ['', ''], 'initially absent width restored')
      await frames(); same(positions, previous, 'queued measurement retired')
      const next = mount(); await frames(); const active = positions
      binding.destroy(); window.dispatchEvent(new Event('resize')); await frames()
      same(positions > active, true, 'retired destroy cannot stop next owner')
      next.destroy(); retainedMarkup()
    } else if (scenario === 'internal scroll and once-only dismissal') {
      const binding = mount({ scrollBehavior: 'dismiss' }); await frames()
      const previous = positions
      content.scrollTop = 30
      await frames(); same(content.scrollTop, 30, 'real content scrolled')
      same(dismissals, 0, 'internal scrolling cannot dismiss'); same(positions, previous, 'internal scroll does not reposition')
      window.dispatchEvent(new Event('scroll')); window.dispatchEvent(new Event('scroll'))
      same(dismissals, 1, 'external scroll dismisses once')
      const stopped = positions; binding.update(); window.dispatchEvent(new Event('resize')); await frames()
      same(positions, stopped, 'dismissed positioner cannot report new geometry'); same(dismissals, 1, 'dismissal remains once-only')
      binding.destroy(); retainedMarkup()
    } else throw new Error('Unknown resource scenario: ' + scenario)
  } finally { for (const binding of bindings.reverse()) binding.destroy(); host.remove() }
}

for (const scenario of ['failed initial callback and retry', 'scheduled measurement retired by destroy', 'internal scroll and once-only dismissal']) {
  test('positioner resource contract: ' + scenario, async ({ page }) => {
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runResourceCase, scenario)
  })
}
