import { test } from './coverage-fixture.mjs'

async function runMountCase(scenario) {
  const { mountTooltip } = await import('/dist/index.js')
  const host = document.createElement('section'), anchor = document.createElement('button'), hint = document.createElement('span')
  anchor.textContent = 'Trigger'; hint.id = 'tooltip-mount-hint'; hint.textContent = 'Caller description'
  anchor.setAttribute('aria-describedby', hint.id); host.append(anchor, hint); document.body.append(host)
  const baseline = new Set(document.querySelectorAll('[role="tooltip"]'))
  const owned = () => [...document.querySelectorAll('[role="tooltip"]')].filter(node => !baseline.has(node))
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  function observe(target, types) {
    const add = target.addEventListener, remove = target.removeEventListener, records = []
    const capture = options => typeof options === 'boolean' ? options : Boolean(options?.capture)
    let failType, failure
    target.addEventListener = function (type, listener, options) {
      if (type === failType) throw failure
      const result = add.call(this, type, listener, options)
      if (types.includes(type) && !options?.signal?.aborted && !records.some(r => !r.removed && !r.signal?.aborted && r.type === type && r.listener === listener && r.capture === capture(options))) {
        records.push({ type, listener, capture: capture(options), signal: options?.signal, removed: false })
      }
      return result
    }
    target.removeEventListener = function (type, listener, options) {
      const result = remove.call(this, type, listener, options)
      for (const r of records) if (r.type === type && r.listener === listener && r.capture === capture(options)) r.removed = true
      return result
    }
    return {
      fail(type, error) { failType = type; failure = error },
      count() { return records.filter(r => !r.removed && !r.signal?.aborted).length },
      restore() { target.addEventListener = add; target.removeEventListener = remove },
    }
  }
  const watchers = [observe(anchor, ['pointerenter', 'pointerleave', 'focusin', 'focusout']), observe(document, ['keydown']), observe(window, ['resize', 'scroll'])]
  if (window.visualViewport) watchers.push(observe(window.visualViewport, ['resize', 'scroll']))
  const Native = window.ResizeObserver, failure = new Error('native mount boundary failed: ' + scenario)
  const observers = []
  let retry, callerCalls = 0
  const caller = () => { callerCalls++ }
  anchor.addEventListener('focusin', caller)
  const counts = watchers.map(w => w.count())
  const clean = () => {
    same(owned().length, 0, 'no orphan tooltip markup')
    same(anchor.getAttribute('aria-describedby'), hint.id, 'caller description retained')
    same(JSON.stringify(watchers.map(w => w.count())), JSON.stringify(counts), 'no orphan event registrations')
    same(observers.every(record => !record.observed || record.disconnected), true, 'acquired native observations released')
  }
  try {
    anchor.focus(); same(document.activeElement, anchor, 'anchor initially focused')
    window.ResizeObserver = class extends Native {
      constructor(callback) {
        if (scenario === 'constructor') throw failure
        super(callback); this.record = { observed: false, disconnected: false }; observers.push(this.record)
      }
      observe(target, options) {
        if (scenario === 'observe' && target.getAttribute('role') === 'tooltip') throw failure
        const result = super.observe(target, options); this.record.observed = true; return result
      }
      disconnect() { super.disconnect(); this.record.disconnected = true }
    }
    if (scenario === 'listener') watchers[0].fail('focusin', failure)
    if (scenario === 'viewport') watchers[2].fail('scroll', failure)
    let error
    try { mountTooltip(anchor, { text: 'Tooltip', openDelay: 0, closeDelay: 0 }) } catch (cause) { error = cause }
    same(error, failure, 'original native boundary failure propagates')
    clean()
    for (const watcher of watchers) watcher.fail(undefined, undefined)
    window.ResizeObserver = Native
    anchor.blur(); anchor.focus(); same(callerCalls, 2, 'caller focus listener still works')
    retry = mountTooltip(anchor, { text: 'Retry', openDelay: 0, closeDelay: 0 })
    same(owned().length, 1, 'retry creates exactly one tooltip')
    const popup = owned()[0]
    same(popup.matches(':popover-open'), true, 'retry opens for focused anchor')
    same(popup.textContent, 'Retry', 'retry owns its content')
    same(anchor.getAttribute('aria-describedby'), hint.id + ' ' + popup.id, 'retry description references actual popup')
    retry.dispose(); retry.dispose(); clean()
  } finally {
    retry?.dispose(); window.ResizeObserver = Native
    anchor.removeEventListener('focusin', caller)
    watchers.forEach(w => w.restore())
    for (const popup of owned()) popup.remove()
    host.remove()
  }
}

for (const scenario of ['constructor', 'listener', 'observe', 'viewport']) {
  test('tooltip mount rollback: ' + scenario, async ({ page }) => {
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runMountCase, scenario)
  })
}
