import { test } from './coverage-fixture.mjs'

async function runTriggerCase({ mode, scenario }) {
  const { mountDropdownMenu } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const root = mode === 'document' ? outer : outer.attachShadow({ mode })
  const trigger = document.createElement('div'), host = document.createElement('div')
  trigger.textContent = 'Actions'
  trigger.setAttribute('aria-haspopup', 'listbox')
  trigger.setAttribute('aria-expanded', 'true')
  trigger.setAttribute('aria-controls', 'caller-surface')
  const style = document.createElement('style')
  style.textContent = '.palm-ui-dropdown-menu{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;border:1px solid}.palm-ui-dropdown-menu__content{width:120px}.palm-ui-dropdown-menu__item{display:block;width:100%;height:30px}[hidden]{display:none!important}'
  root.append(style, trigger, host)
  const attributes = () => ['id', 'tabindex', 'aria-haspopup', 'aria-expanded', 'aria-controls'].map(name => trigger.getAttribute(name))
  const original = attributes()
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const events = [], selections = [], unbinds = [], subscriptions = []
  const menu = mountDropdownMenu(host, { groups: [{ id: 'group', items: [{ id: 'edit', label: 'Edit' }] }], onSelect: item => selections.push(item.id) })
  subscriptions.push(menu.subscribe(() => events.push(menu.getSnapshot().open)))
  const panel = host.querySelector('[role="menu"]')
  const add = trigger.addEventListener, remove = trigger.removeEventListener, live = []
  const capture = options => typeof options === 'boolean' ? options : Boolean(options?.capture)
  const failure = new Error('registration or notification failed')
  let failType
  const types = ['click', 'contextmenu', 'keydown']
  trigger.addEventListener = function (type, listener, options) {
    if (type === failType) throw failure
    const result = add.call(this, type, listener, options)
    if (types.includes(type) && !live.some(r => r.type === type && r.listener === listener && r.capture === capture(options))) live.push({ type, listener, capture: capture(options) })
    return result
  }
  trigger.removeEventListener = function (type, listener, options) {
    const result = remove.call(this, type, listener, options)
    const i = live.findIndex(r => r.type === type && r.listener === listener && r.capture === capture(options))
    if (i >= 0) live.splice(i, 1)
    return result
  }
  let callerCalls = 0
  const caller = () => { callerCalls++ }
  trigger.addEventListener('click', caller)
  const baseline = live.length
  function bind() { const unbind = menu.bindTrigger(trigger, { context: true }); unbinds.push(unbind); return unbind }
  function closed() {
    same(menu.getSnapshot().open, false, 'logical menu closed')
    same(menu.getSnapshot().trigger, null, 'no active trigger')
    same(panel.matches(':popover-open'), false, 'native menu closed')
  }
  function restored() {
    closed(); equal(attributes(), original, 'original trigger attributes restored')
    same(live.length, baseline, 'only caller listener remains')
  }
  function bound() {
    same(trigger.id.length > 0, true, 'bound trigger has an id')
    same(trigger.tabIndex, 0, 'context trigger is keyboard accessible')
    same(trigger.getAttribute('aria-haspopup'), 'menu', 'new owner popup role')
    same(trigger.getAttribute('aria-expanded'), 'false', 'new owner collapsed state')
    same(trigger.getAttribute('aria-controls'), null, 'no obsolete controls reference')
    same(live.length > baseline, true, 'trigger acquired event resources')
  }
  function selectThroughTrigger() {
    const previous = events.length, priorSelections = selections.length, priorCaller = callerCalls
    trigger.click()
    same(callerCalls, priorCaller + 1, 'caller click listener survives')
    same(menu.getSnapshot().open, true, 'bound trigger opens menu')
    same(menu.getSnapshot().trigger, trigger, 'correct trigger owns menu')
    same(trigger.getAttribute('aria-controls'), panel.id, 'trigger references actual menu')
    same(panel.matches(':popover-open'), true, 'native menu opens')
    panel.querySelector('[role="menuitem"]').click()
    closed(); equal(events.slice(previous), [true, false], 'single open and close notification')
    equal(selections.slice(priorSelections), ['edit'], 'selection forwarded exactly once')
  }
  try {
    if (scenario.startsWith('registration-')) {
      failType = scenario.slice('registration-'.length)
      let error
      try { bind() } catch (cause) { error = cause }
      same(error, failure, 'original registration failure propagates')
      restored(); equal(events, [], 'failed registration does not publish state')
      failType = undefined
      const next = bind(); bound(); selectThroughTrigger(); next(); restored()
    } else {
      const retired = bind(); bound()
      same(menu.open(trigger), true, 'initial open succeeds')
      let calls = 0, replacement
      const stop = menu.subscribe(() => {
        if (menu.getSnapshot().open) return
        calls++
        if (scenario === 'subscriber-error') throw failure
        if (scenario === 'subscriber-rebind') replacement = bind()
      })
      subscriptions.push(stop)
      let error, didThrow = false
      try { retired() } catch (cause) { didThrow = true; error = cause }
      stop(); same(calls, 1, 'close subscriber actually ran')
      closed(); equal(events, [true, false], 'initial close publishes exactly once')
      if (scenario === 'subscriber-error') {
        same(error === failure || error?.errors?.includes(failure), true, 'subscriber failure remains visible')
        restored(); replacement = bind()
      } else if (scenario === 'subscriber-rebind') {
        same(didThrow, false, 'replacement registration succeeds')
        same(typeof replacement, 'function', 'replacement installed by subscriber')
      } else throw new Error('Unknown trigger scenario: ' + scenario)
      bound(); const count = live.length
      retired(); same(live.length, count, 'retired cleanup cannot remove replacement listeners'); bound()
      selectThroughTrigger(); replacement(); restored()
    }
  } finally {
    failType = undefined
    for (const stop of subscriptions) stop()
    for (const unbind of unbinds.reverse()) unbind()
    menu.destroy(); trigger.removeEventListener('click', caller)
    trigger.addEventListener = add; trigger.removeEventListener = remove; outer.remove()
  }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['registration-contextmenu', 'registration-keydown', 'subscriber-error', 'subscriber-rebind']) {
  test('menu trigger lifecycle: ' + mode + '/' + scenario, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runTriggerCase, { mode, scenario })
  })
}
