import { test } from './coverage-fixture.mjs'

async function runResourceCase({ mode, scenario }) {
  const { mountLink } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.palm-ui-link-preview__popup{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;border:1px solid}.palm-ui-link-preview__content{display:block;width:120px}.palm-ui-link-preview__row{display:flex}.palm-ui-link-preview__trigger{display:inline-block}'
  const host = document.createElement('div'), caller = document.createElement('span')
  caller.textContent = 'Keep'; host.append(caller); tree.append(style, host)
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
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
    return { count: () => live.length, restore() { target.addEventListener = add; target.removeEventListener = remove } }
  }
  const watchers = [watch(document, ['pointerdown', 'focusin', 'keydown']), watch(window, ['resize', 'scroll'])]
  if (mode !== 'document') { watchers.push(watch(tree, ['pointerdown', 'focusin', 'scroll'])); watchers.push(watch(outer, ['pointerdown', 'focusin'])) }
  if (window.visualViewport) watchers.push(watch(window.visualViewport, ['resize', 'scroll']))
  const counts = () => watchers.map(w => w.count()), baseline = counts()
  const resizeFailure = new Error('resize observation release failed')
  const hideFailure = new Error('native hide failed')
  const Native = window.ResizeObserver, observers = []
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard'), writes = []
  let link, panel, nativeHide, armed = false, releaseCalls = 0, hideCalls = 0
  let callerCalls = 0
  const callerClick = () => { callerCalls++ }
  caller.addEventListener('click', callerClick)
  function containsFailure(error, expected) {
    return error === expected || (Array.isArray(error?.errors) && error.errors.some(cause => containsFailure(cause, expected)))
  }
  function mount() { return mountLink(host, { href: 'https://example.test/docs', text: 'Docs', preview: true }) }
  try {
    // Observe and disconnect real native resources; inject a failure only at
    // the external cleanup boundary, after the observer has disconnected.
    window.ResizeObserver = class extends Native {
      constructor(callback) { super(callback); this.record = { observed: false, disconnected: false }; observers.push(this.record) }
      observe(target, options) { const result = super.observe(target, options); this.record.observed = true; return result }
      disconnect() {
        super.disconnect(); this.record.disconnected = true
        if (armed && scenario !== 'native') { releaseCalls++; throw resizeFailure }
      }
    }
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { async writeText(value) { writes.push(value) } } })
    link = mount()
    const trigger = host.querySelector('button')
    trigger.click(); same(link.open, true, 'initial opening succeeds')
    panel = host.querySelector('[role="group"]'); nativeHide = panel.hidePopover
    same(panel.matches(':popover-open'), true, 'initial native top layer open')
    same(counts().some((n, i) => n > baseline[i]), true, 'positive control acquires subscriptions')
    same(observers.some(r => r.observed && !r.disconnected), true, 'positive control acquires native observations')
    panel.querySelector('button').click(); await Promise.resolve(); await Promise.resolve()
    equal(writes, ['https://example.test/docs'], 'clipboard requested actual preview address')
    same(panel.querySelector('[role="status"]').textContent, 'Ссылка скопирована', 'positive control displays copy feedback')
    if (scenario !== 'observer') panel.hidePopover = function () { hideCalls++; throw hideFailure }
    armed = true
    let error
    try { link.close() } catch (cause) { error = cause }
    finally { armed = false; panel.hidePopover = nativeHide }
    if (scenario !== 'native') {
      same(releaseCalls > 0, true, 'observer failure boundary actually ran')
      same(containsFailure(error, resizeFailure), true, 'observer failure remains visible')
    }
    if (scenario !== 'observer') {
      same(hideCalls, 1, 'native hide attempted even when observation cleanup fails')
      same(containsFailure(error, hideFailure), true, 'native hide failure remains visible')
    }
    same(link.open, false, 'public preview closed after failure')
    same(panel.isConnected, false, 'preview removed despite cleanup failure')
    same(panel.matches(':popover-open'), false, 'preview no longer in top layer')
    same(trigger.getAttribute('aria-expanded'), 'false', 'trigger collapsed after failure')
    same(trigger.getAttribute('aria-controls'), null, 'obsolete controls reference removed')
    same(panel.querySelector('[role="status"]').textContent, '', 'feedback reset')
    same(host.children.length, 3, 'caller, trigger and anchor retained')
    equal(counts(), baseline, 'all open-only subscriptions released')
    same(observers.every(r => !r.observed || r.disconnected), true, 'native observations released')
    // The failed close cannot leave the binding unusable or the next opening
    // attached to the old resources.
    link.close(); trigger.click()
    same(link.open, true, 'retry opens successfully')
    const reopened = host.querySelector('[role="group"]')
    same(reopened.matches(':popover-open'), true, 'retry enters native top layer')
    same(trigger.getAttribute('aria-controls'), reopened.id, 'retry references actual preview')
    same(reopened.querySelector('a').href, 'https://example.test/docs', 'retry address retained')
    link.close(); equal(counts(), baseline, 'ordinary close releases retry subscriptions')
    link.destroy(); link.destroy()
    same(host.children.length, 1, 'destroy retains only caller markup')
    same(host.firstElementChild, caller, 'caller identity preserved')
    caller.click(); same(callerCalls, 1, 'caller listener survives cleanup')
    equal(counts(), baseline, 'destroy leaves no subscriptions')
    same(observers.every(r => !r.observed || r.disconnected), true, 'all acquired observers released')
  } finally {
    armed = false; if (panel && nativeHide) panel.hidePopover = nativeHide
    link?.destroy(); window.ResizeObserver = Native
    if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor); else delete navigator.clipboard
    caller.removeEventListener('click', callerClick); watchers.forEach(w => w.restore()); outer.remove()
  }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['observer', 'native', 'combined']) {
  test('link preview close resource failure: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runResourceCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
