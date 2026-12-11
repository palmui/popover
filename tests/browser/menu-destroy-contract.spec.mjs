import { test } from './coverage-fixture.mjs'

async function runDestroyCase({ mode, scenario }) {
  const { mountDropdownMenu } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const host = document.createElement('div'), first = document.createElement('button'), second = document.createElement('button')
  const callerContent = document.createElement('span'); callerContent.textContent = 'Caller content'; host.append(callerContent)
  first.textContent = 'First'; second.textContent = 'Second'
  first.setAttribute('aria-haspopup', 'listbox'); first.setAttribute('aria-expanded', 'true'); first.setAttribute('aria-controls', 'caller-surface')
  second.id = 'caller-trigger'; second.tabIndex = 2
  const style = document.createElement('style')
  style.textContent = '.palm-ui-dropdown-menu{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;border:1px solid}.palm-ui-dropdown-menu__content{width:120px}.palm-ui-dropdown-menu__item{display:block;width:100%;height:30px}[hidden]{display:none!important}'
  tree.append(style, first, second, host)
  const attributes = element => [...element.attributes].map(a => [a.name, a.value]).sort((a, b) => a[0].localeCompare(b[0]))
  const original = [attributes(first), attributes(second)]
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
      const i = live.findIndex(r => r.type === type && r.listener === listener && r.capture === capture(options))
      if (i >= 0) live.splice(i, 1)
      return result
    }
    return { count: () => live.length, restore() { target.addEventListener = add; target.removeEventListener = remove } }
  }
  const watchers = [watch(first, ['click', 'contextmenu', 'keydown']), watch(second, ['click', 'contextmenu', 'keydown']),
    watch(document, ['pointerdown', 'focusin']), watch(window, ['resize', 'scroll'])]
  if (mode !== 'document') { watchers.push(watch(tree, ['pointerdown', 'focusin', 'scroll'])); watchers.push(watch(outer, ['pointerdown', 'focusin'])) }
  if (window.visualViewport) watchers.push(watch(window.visualViewport, ['resize', 'scroll']))
  let callerCalls = 0
  const caller = () => { callerCalls++ }
  first.addEventListener('click', caller); second.addEventListener('click', caller)
  const counts = () => watchers.map(w => w.count()), baseline = counts()
  const groups = [{ id: 'group', items: [{ id: 'edit', label: 'Edit' }] }]
  const events = [], selections = [], unbinds = []
  let menu, next, panel, nativeHide, stop, armed = false, calls = 0
  const failure = new Error('teardown failed: ' + scenario)
  const subscriberFailure = new Error('subscriber also failed during teardown')
  function containsFailure(error, expected = failure) {
    return error === expected || (Array.isArray(error?.errors) && error.errors.some(cause => containsFailure(cause, expected)))
  }
  function retiredState() {
    equal(menu.getSnapshot(), { open: false, trigger: null }, 'retired snapshot closed')
    same(menu.isOpenFor(first), false, 'retired first anchor cleared')
    same(menu.isOpenFor(second), false, 'retired second anchor cleared')
    equal([attributes(first), attributes(second)], original, 'caller trigger attributes restored')
    equal(counts(), baseline, 'all owned registrations released')
    same(host.children.length, 1, 'only caller markup remains')
    same(host.firstElementChild, callerContent, 'caller content identity preserved')
    same(panel.isConnected, false, 'owned panel removed')
    same(panel.matches(':popover-open'), false, 'retired panel removed from top layer')
  }
  try {
    menu = mountDropdownMenu(host, { groups, onSelect: item => selections.push(item.id) })
    unbinds.push(menu.bindTrigger(first, { context: true }), menu.bindTrigger(second))
    panel = host.querySelector('[role="menu"]'); nativeHide = panel.hidePopover
    stop = menu.subscribe(() => {
      events.push(menu.getSnapshot().open)
      if (armed && !menu.getSnapshot().open) {
        if (scenario === 'subscriber') { calls++; throw failure }
        if (scenario === 'combined') { calls++; throw subscriberFailure }
      }
    })
    same(menu.open(first), true, 'initial open succeeds')
    same(panel.matches(':popover-open'), true, 'initial native top layer open')
    same(counts().some((n, i) => n > baseline[i]), true, 'positive control acquires listeners')
    armed = true
    if (scenario.startsWith('native-') || scenario === 'combined') panel.hidePopover = function () {
      calls++
      if (scenario === 'native-repeat' || calls === 1) throw failure
      return nativeHide.call(this)
    }
    if (scenario === 'reentrant') panel.addEventListener('beforetoggle', event => {
      if (event.newState === 'closed') { calls++; menu.destroy() }
    }, { once: true })
    let error
    try { if (scenario === 'reentrant') menu.close(); else menu.destroy() } catch (cause) { error = cause }
    finally { panel.hidePopover = nativeHide }
    same(calls > 0, true, 'failure or reentrant boundary actually ran')
    if (scenario === 'reentrant') same(error, undefined, 'nested destruction settles without error')
    else same(containsFailure(error), true, 'original failure remains visible')
    if (scenario === 'combined') same(containsFailure(error, subscriberFailure), true, 'concurrent subscriber failure remains visible')
    retiredState(); equal(events, [true, false], 'close notification occurs exactly once')
    armed = false
    const recovered = []
    next = mountDropdownMenu(host, { groups, onSelect: item => recovered.push(item.id) })
    next.bindTrigger(first, { context: true }); next.bindTrigger(second)
    const freshPanel = host.querySelector('[role="menu"]')
    second.click()
    same(callerCalls, 1, 'caller click listener survives destruction')
    same(next.isOpenFor(second), true, 'replacement opens from second trigger')
    same(freshPanel.matches(':popover-open'), true, 'replacement native panel opens')
    same(second.getAttribute('aria-controls'), freshPanel.id, 'replacement owns trigger linkage')
    const activeCounts = counts()
    menu.destroy(); menu.close(); menu.update({ disabled: true }); same(menu.open(first), false, 'retired owner cannot open')
    for (const unbind of unbinds) unbind()
    equal(counts(), activeCounts, 'retired cleanup leaves replacement resources intact')
    same(freshPanel.matches(':popover-open'), true, 'retired cleanup leaves replacement open')
    freshPanel.querySelector('[role="menuitem"]').click()
    equal(recovered, ['edit'], 'replacement selects exactly once')
    equal(selections, [], 'retired menu never selects')
    equal(events, [true, false], 'retired subscriber remains silent')
    next.destroy(); retiredState()
  } finally {
    if (panel && nativeHide) panel.hidePopover = nativeHide
    armed = false; stop?.(); menu?.destroy(); next?.destroy()
    first.removeEventListener('click', caller); second.removeEventListener('click', caller)
    watchers.forEach(w => w.restore()); outer.remove()
  }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['subscriber', 'native-once', 'native-repeat', 'reentrant', 'combined']) {
  test('menu destruction after close failure: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runDestroyCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
