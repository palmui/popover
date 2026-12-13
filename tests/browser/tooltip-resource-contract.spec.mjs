import { test } from './coverage-fixture.mjs'

async function runResourceCase({ mode, operation, scenario }) {
  const { mountTooltip } = await import('/dist/index.js')
  const { describedTooltip } = await import('/tests/browser/tooltip-dom.mjs')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.palm-ui-tooltip{position:fixed;inset:auto;margin:0;padding:4px;box-sizing:border-box;visibility:hidden}.palm-ui-tooltip[hidden]{display:none!important}.palm-ui-tooltip__content{display:block}'
  const anchor = document.createElement('button'), hint = document.createElement('span')
  anchor.textContent = 'Save'; hint.id = 'caller-hint'; hint.textContent = 'Caller hint'
  anchor.setAttribute('aria-describedby', hint.id)
  tree.append(anchor, hint); (mode === 'document' ? document.head : tree).append(style)
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  function containsFailure(error, expected) {
    return error === expected || (Array.isArray(error?.errors) && error.errors.some(cause => containsFailure(cause, expected)))
  }
  // Register real listeners and disconnect real observers; fail only at the
  // browser boundary after native resource release, not inside Palm UI.
  function watch(target, types) {
    const add = target.addEventListener, remove = target.removeEventListener, live = []
    const capture = options => typeof options === 'boolean' ? options : Boolean(options?.capture)
    target.addEventListener = function (type, listener, options) {
      const result = add.call(this, type, listener, options)
      if (types.includes(type) && !live.some(r => r.type === type && r.listener === listener && r.capture === capture(options))) live.push({ type, listener, capture: capture(options) })
      return result
    }
    target.removeEventListener = function (type, listener, options) {
      const result = remove.call(this, type, listener, options)
      const index = live.findIndex(r => r.type === type && r.listener === listener && r.capture === capture(options))
      if (index >= 0) live.splice(index, 1)
      return result
    }
    return { count: () => live.length, restore() { for (const r of live) remove.call(target, r.type, r.listener, r.capture); target.addEventListener = add; target.removeEventListener = remove } }
  }
  const watchers = [watch(document, ['keydown']), watch(window, ['resize', 'scroll'])]
  if (mode !== 'document') watchers.push(watch(tree, ['scroll']))
  if (window.visualViewport) watchers.push(watch(window.visualViewport, ['resize', 'scroll']))
  const census = () => watchers.map(w => w.count()), baseline = JSON.stringify(census())
  const Native = window.ResizeObserver, failure = new Error('native observation release failed')
  const hideFailure = new Error('native hide failed')
  const observations = []; let armed = false, faults = 0, hideCalls = 0, binding, replacement, popup, nativeHide
  const options = { text: 'Save changes', openDelay: 0, closeDelay: 0 }
  const findPopup = () => describedTooltip(anchor)
  const visible = node => node.isConnected && !node.hidden && node.matches(':popover-open') && getComputedStyle(node).visibility === 'visible'
  function noResources() {
    same(JSON.stringify(census()), baseline, 'open-only listener registrations released')
    same(observations.every(record => !record.observed || record.disconnected), true, 'all native observations released')
  }
  try {
    window.ResizeObserver = class extends Native {
      constructor(callback) { super(callback); this.record = { observed: false, disconnected: false }; observations.push(this.record) }
      observe(target, options) { const result = super.observe(target, options); this.record.observed = true; this.record.disconnected = false; return result }
      disconnect() {
        super.disconnect(); this.record.disconnected = true
        if (armed && scenario !== 'normal' && (scenario === 'repeat' || scenario === 'combined' || faults === 0)) { faults++; throw failure }
      }
    }
    binding = mountTooltip(anchor, options)
    popup = findPopup(); anchor.focus()
    same(visible(popup), true, 'initial tooltip really opens')
    same(census().some((count, i) => count > JSON.parse(baseline)[i]), true, 'positive control acquires listeners')
    same(observations.some(record => record.observed && !record.disconnected), true, 'positive control observes native elements')
    nativeHide = popup.hidePopover
    if (scenario === 'combined') popup.hidePopover = function () {
      hideCalls++; if (hideCalls === 1) throw hideFailure
      return nativeHide.call(this)
    }
    armed = true; let error
    try { if (operation === 'dispose') binding.dispose(); else binding.update({ ...options, disabled: true }) }
    catch (cause) { error = cause }
    finally { armed = false; popup.hidePopover = nativeHide }
    if (scenario === 'normal') same(error, undefined, 'normal cleanup succeeds')
    else {
      same(faults > 0, true, 'native cleanup failure was reached')
      same(containsFailure(error, failure), true, 'original cleanup failure remains visible')
    }
    if (scenario === 'combined') {
      same(hideCalls > 0, true, 'native close attempted after observation failure')
      same(containsFailure(error, hideFailure), true, 'native hide failure also remains visible')
    }
    same(popup.matches(':popover-open'), false, 'native top layer closes after cleanup')
    same(popup.hidden, true, 'retired surface is hidden')
    same(popup.isConnected, operation !== 'dispose', 'closed surface remains mounted only when reusable')
    same(anchor.getAttribute('aria-describedby'), 'caller-hint', 'caller description is restored')
    noResources()
    if (operation === 'dispose') {
      binding.dispose(); binding.update(options)
      same(popup.isConnected, false, 'retired binding cannot reopen')
      replacement = mountTooltip(anchor, options)
    } else { binding.update(options); replacement = binding }
    const current = findPopup()
    same(visible(current), true, 'tooltip recovers or remounts while focused')
    same(current.textContent, 'Save changes', 'recovered description is correct')
    replacement.dispose(); replacement.dispose(); noResources()
    same(current.isConnected, false, 'successful teardown removes recovered surface')
    same(anchor.getAttribute('aria-describedby'), 'caller-hint', 'successful teardown preserves caller description')
    same(hint.isConnected, true, 'caller node retained')
  } finally {
    armed = false; if (popup && nativeHide) popup.hidePopover = nativeHide
    binding?.dispose(); replacement?.dispose(); popup?.remove()
    window.ResizeObserver = Native; watchers.forEach(w => w.restore()); outer.remove(); style.remove()
  }
}

for (const mode of ['document', 'open', 'closed']) for (const operation of ['disable', 'dispose']) for (const scenario of ['normal', 'once', 'repeat', 'combined']) {
  test('tooltip cleanup after native observer failure: ' + mode + '/' + operation + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runResourceCase, { mode, operation, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
