import { test } from './coverage-fixture.mjs'

async function runDestroyCase({ mode, scenario }) {
  const { mountPopover } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const root = document.createElement('div'), trigger = document.createElement('button'), panel = document.createElement('div')
  const content = document.createElement('div'), control = document.createElement('button')
  trigger.textContent = 'Open'; control.textContent = 'Close'; control.setAttribute('data-popover-close', '')
  trigger.setAttribute('aria-haspopup', 'listbox'); trigger.setAttribute('aria-expanded', 'true'); trigger.setAttribute('aria-controls', 'caller-surface')
  panel.hidden = true; panel.setAttribute('role', 'group'); panel.setAttribute('tabindex', '0')
  panel.style.cssText = 'position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;--palm-anchored-content-max-width:123px!important'
  content.style.cssText = 'width:120px;height:40px'; content.append(control); panel.append(content); root.append(trigger, panel); tree.append(root)
  const elements = { root, trigger, panel, content }
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const attributes = element => [...element.attributes].map(a => [a.name, a.value]).sort((a, b) => a[0].localeCompare(b[0]))
  const original = [attributes(trigger), attributes(panel)]
  const failure = new Error('teardown boundary failed: ' + scenario)
  const nativeHide = panel.hidePopover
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
  const watchers = [watch(trigger, ['click']), watch(root, ['keydown']), watch(panel, ['click']), watch(document, ['pointerdown', 'focusin']), watch(window, ['resize', 'scroll'])]
  if (mode !== 'document') { watchers.push(watch(tree, ['pointerdown', 'focusin', 'scroll'])); watchers.push(watch(outer, ['pointerdown', 'focusin'])) }
  if (window.visualViewport) watchers.push(watch(window.visualViewport, ['resize', 'scroll']))
  let callerCalls = 0
  const caller = () => { callerCalls++ }
  trigger.addEventListener('click', caller)
  const counts = () => watchers.map(w => w.count()), baseline = counts()
  const events = [], callbacks = []
  let binding, next, stop, hideCalls = 0, armed = false, callbackCalls = 0
  function restored() {
    equal([attributes(trigger), attributes(panel)], original, 'caller attributes restored after destruction')
    same(panel.matches(':popover-open'), false, 'native panel no longer open')
    same(panel.firstElementChild, content, 'caller content retained')
    same(panel.children.length, 1, 'measurement nodes removed')
    same(content.firstElementChild, control, 'caller control retained')
    equal(counts(), baseline, 'destroy releases all owned registrations')
  }
  try {
    binding = mountPopover({ ...elements, onOpenChange(open) {
      callbacks.push(open)
      if (!open && armed && scenario === 'callback') { callbackCalls++; throw failure }
    } })
    stop = binding.subscribe(() => {
      events.push(binding.getSnapshot().open)
      if (!binding.getSnapshot().open && armed && scenario === 'subscriber') { callbackCalls++; throw failure }
    })
    binding.show()
    same(binding.getSnapshot().open, true, 'initial opening succeeds')
    same(panel.matches(':popover-open'), true, 'initial native top layer open')
    same(counts().some((n, i) => n > baseline[i]), true, 'positive control acquires listeners')
    armed = true
    if (scenario.startsWith('native-')) panel.hidePopover = function () {
      hideCalls++
      if (scenario === 'native-repeat' || hideCalls === 1) throw failure
      return nativeHide.call(this)
    }
    let error
    try { binding.destroy() } catch (cause) { error = cause }
    finally { panel.hidePopover = nativeHide }
    if (scenario.startsWith('native-')) same(hideCalls > 0, true, 'native failure boundary reached')
    else same(callbackCalls, 1, 'consumer failure callback actually ran')
    same(error === failure || error?.errors?.includes(failure), true, 'original failure remains visible')
    restored()
    armed = false
    const eventCount = events.length, callbackCount = callbacks.length
    binding.destroy(); binding.show(); binding.update({ disabled: false }); restored()
    equal(events.length, eventCount, 'destroyed binding publishes no new snapshots')
    equal(callbacks.length, callbackCount, 'destroyed binding publishes no new callbacks')
    const recovered = []
    let retryError
    try { next = mountPopover({ ...elements, onOpenChange: open => recovered.push(open) }) } catch (cause) { retryError = cause }
    same(retryError, undefined, 'destroy releases ownership for retry')
    trigger.click(); same(next.getSnapshot().open, true, 'retry opens through caller trigger')
    same(panel.matches(':popover-open'), true, 'retry opens native panel')
    same(trigger.getAttribute('aria-controls'), panel.id, 'retry references actual panel')
    binding.close(); binding.toggle()
    same(next.getSnapshot().open, true, 'retired binding cannot close replacement')
    same(panel.matches(':popover-open'), true, 'replacement stays in native top layer')
    same(trigger.getAttribute('aria-expanded'), 'true', 'retired binding cannot collapse replacement trigger')
    control.click(); same(next.getSnapshot().open, false, 'retry closes through caller control')
    equal(recovered, [true, false], 'retry transitions once each')
    same(callerCalls, 1, 'caller listener survives failure')
    equal(events.length, eventCount, 'retired subscription never observes retry')
    equal(callbacks.length, callbackCount, 'retired callback never observes retry')
    next.destroy(); restored()
  } finally {
    panel.hidePopover = nativeHide; armed = false; stop?.(); binding?.destroy(); next?.destroy()
    trigger.removeEventListener('click', caller); watchers.forEach(w => w.restore()); outer.remove()
  }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['callback', 'subscriber', 'native-once', 'native-repeat']) {
  test('popover destruction after failure: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runDestroyCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
