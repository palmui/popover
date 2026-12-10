import { test } from './coverage-fixture.mjs'

async function runMountCase({ mode, scenario }) {
  const { mountPopover } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const root = document.createElement('div'), trigger = document.createElement('button'), panel = document.createElement('div')
  const content = document.createElement('div'), close = document.createElement('button')
  trigger.textContent = 'Open'; close.textContent = 'Close'; close.setAttribute('data-popover-close', '')
  trigger.setAttribute('aria-haspopup', 'listbox'); trigger.setAttribute('aria-expanded', 'true'); trigger.setAttribute('aria-controls', 'caller-surface')
  panel.hidden = true; panel.setAttribute('role', 'group'); panel.setAttribute('data-placement', 'caller'); panel.setAttribute('tabindex', '0')
  panel.style.cssText = 'position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;--palm-anchored-content-max-width:123px!important'
  content.style.cssText = 'width:120px;height:40px'; content.append(close); panel.append(content); root.append(trigger, panel); tree.append(root)
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const attributes = element => [...element.attributes].map(a => [a.name, a.value]).sort((a, b) => a[0].localeCompare(b[0]))
  const original = [attributes(trigger), attributes(panel)]
  const failure = new Error('native mount boundary failed: ' + scenario)
  function watch(target, type) {
    const add = target.addEventListener, remove = target.removeEventListener, live = []
    const capture = options => typeof options === 'boolean' ? options : Boolean(options?.capture)
    let failing = false
    target.addEventListener = function (name, listener, options) {
      if (name === type && failing) throw failure
      const result = add.call(this, name, listener, options)
      if (name === type && !live.some(r => r.listener === listener && r.capture === capture(options))) live.push({ listener, capture: capture(options) })
      return result
    }
    target.removeEventListener = function (name, listener, options) {
      const result = remove.call(this, name, listener, options)
      const index = name === type ? live.findIndex(r => r.listener === listener && r.capture === capture(options)) : -1
      if (index >= 0) live.splice(index, 1)
      return result
    }
    return { fail(value) { failing = value }, count: () => live.length, restore() { target.addEventListener = add; target.removeEventListener = remove } }
  }
  const watchers = [watch(trigger, 'click'), watch(root, 'keydown'), watch(panel, 'click')]
  const counts = () => watchers.map(w => w.count())
  let callerCalls = 0
  const caller = () => { callerCalls++ }
  trigger.addEventListener('click', caller)
  const baseline = counts(), callbacks = [], failedCallbacks = []
  const elements = { root, trigger, panel, content }
  let retry
  function restored() {
    equal([attributes(trigger), attributes(panel)], original, 'caller attributes restored exactly')
    same(panel.matches(':popover-open'), false, 'native panel is not open')
    same(panel.children.length, 1, 'only caller content remains')
    same(panel.firstElementChild, content, 'caller content identity preserved')
    same(content.firstElementChild, close, 'caller close control retained')
    equal(counts(), baseline, 'partial mount releases all owned registrations')
  }
  try {
    const index = ['trigger', 'root', 'panel'].indexOf(scenario)
    if (index >= 0) watchers[index].fail(true)
    let caught
    try {
      mountPopover({ ...elements, defaultOpen: scenario === 'callback', onOpenChange(open) {
        failedCallbacks.push(open)
        if (open && scenario === 'callback') throw failure
      } })
    } catch (error) { caught = error }
    same(caught, failure, 'original failure propagates')
    restored()
    equal(failedCallbacks, scenario === 'callback' ? [true, false] : [], 'no spurious transition callbacks')
    for (const watcher of watchers) watcher.fail(false)
    retry = mountPopover({ ...elements, onOpenChange: open => callbacks.push(open) })
    same(retry.getSnapshot().open, false, 'retry initially closed')
    same(counts().every((n, i) => n > baseline[i]), true, 'retry acquired event resources')
    trigger.click()
    same(callerCalls, 1, 'caller listener survives failure')
    same(retry.getSnapshot().open, true, 'retry opens through actual trigger')
    same(panel.matches(':popover-open'), true, 'native top layer opens')
    same(trigger.getAttribute('aria-controls'), panel.id, 'trigger references actual panel')
    close.click()
    same(retry.getSnapshot().open, false, 'close control closes retry')
    equal(callbacks, [true, false], 'retry transitions exactly once')
    retry.destroy(); retry.destroy(); restored()
    trigger.click(); same(callerCalls, 2, 'caller listener survives destruction')
    equal(callbacks, [true, false], 'retired binding does not handle click')
  } finally {
    for (const watcher of watchers) watcher.fail(false)
    retry?.destroy(); trigger.removeEventListener('click', caller)
    watchers.forEach(w => w.restore()); outer.remove()
  }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['trigger', 'root', 'panel', 'callback']) {
  test('popover mount rollback: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runMountCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
