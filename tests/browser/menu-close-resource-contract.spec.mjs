import { test } from './coverage-fixture.mjs'

async function runCloseCase({ mode, scenario }) {
  const { mountDropdownMenu } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.palm-ui-dropdown-menu{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}.palm-ui-dropdown-menu__content{width:120px}.palm-ui-dropdown-menu__item{display:block;width:100%;height:30px}[hidden]{display:none!important}'
  const trigger = document.createElement('button'), host = document.createElement('div'), sibling = document.createElement('button')
  trigger.textContent = 'Actions'; sibling.textContent = 'Other'; tree.append(style, trigger, host, sibling)
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const contains = (error, expected) => error === expected || (Array.isArray(error?.errors) && error.errors.some(cause => contains(cause, expected)))
  const Native = window.ResizeObserver, nativeRemove = document.removeEventListener
  const observerFailure = new Error('observer release failed'), outsideFailure = new Error('outside listener release failed'), subscriberFailure = new Error('subscriber failed')
  const observers = [], snapshots = [], selections = []
  let armed = false, observerCalls = 0, outsideCalls = 0, subscriberCalls = 0, menu, stop
  const active = () => trigger.getRootNode().activeElement
  const panel = () => host.querySelector('[role="menu"]')
  const observerFault = scenario === 'observer' || scenario === 'combined'
  const outsideFault = scenario === 'outside' || scenario === 'combined'
  const subscriberFault = ['subscriber', 'combined', 'focus', 'reopen'].includes(scenario)
  function assertClosed(expectedFocus) {
    same(menu.getSnapshot().open, false, 'public state closed')
    same(menu.getSnapshot().trigger, null, 'no active trigger')
    same(menu.isOpenFor(trigger), false, 'trigger has no menu')
    same(panel().matches(':popover-open'), false, 'native surface closed')
    same(panel().hidden, true, 'panel hidden')
    same(trigger.getAttribute('aria-expanded'), 'false', 'trigger collapsed')
    same(trigger.getAttribute('aria-controls'), null, 'obsolete controls removed')
    same(active(), expectedFocus, 'focus follows current intent')
    same(observers.every(record => record.disconnected), true, 'positioning observers released')
  }
  function assertOpen() {
    same(menu.getSnapshot().open, true, 'public state open')
    same(menu.getSnapshot().trigger, trigger, 'correct trigger')
    same(menu.isOpenFor(trigger), true, 'trigger owns menu')
    same(panel().matches(':popover-open'), true, 'native surface open')
    same(trigger.getAttribute('aria-expanded'), 'true', 'trigger expanded')
    same(trigger.getAttribute('aria-controls'), panel().id, 'trigger references panel')
    same(active(), panel().querySelector('[role="menuitem"]'), 'menu item focused')
    same(observers.some(record => !record.disconnected), true, 'positive control acquires native observations')
  }
  try {
    // Faults occur at native resource boundaries, after actual release.
    window.ResizeObserver = class extends Native {
      constructor(callback) { super(callback); this.record = { disconnected: false }; observers.push(this.record) }
      disconnect() {
        super.disconnect(); this.record.disconnected = true
        if (armed && observerFault) { observerCalls++; throw observerFailure }
      }
    }
    document.removeEventListener = function (type, listener, options) {
      const result = nativeRemove.call(this, type, listener, options)
      if (armed && outsideFault && type === 'pointerdown') { outsideCalls++; throw outsideFailure }
      return result
    }
    menu = mountDropdownMenu(host, { groups: [{ id: 'group', items: [{ id: 'edit', label: 'Edit' }] }], onSelect: item => selections.push(item.id) })
    menu.bindTrigger(trigger)
    stop = menu.subscribe(() => {
      if (!armed || menu.getSnapshot().open || !subscriberFault) return
      subscriberCalls++
      if (scenario === 'focus') sibling.focus()
      if (scenario === 'reopen') menu.open(trigger)
      throw subscriberFailure
    })
    menu.subscribe(() => snapshots.push(menu.getSnapshot().open))
    same(menu.open(trigger), true, 'initial opening succeeds'); assertOpen()
    armed = true; let error
    try { menu.close() } catch (cause) { error = cause }
    finally { armed = false }
    if (scenario === 'normal') same(error, undefined, 'normal close succeeds')
    if (observerFault) { same(observerCalls, 1, 'observer failure reached'); same(contains(error, observerFailure), true, 'observer failure preserved') }
    if (outsideFault) { same(outsideCalls, 1, 'outside failure reached'); same(contains(error, outsideFailure), true, 'outside failure preserved') }
    if (subscriberFault) { same(subscriberCalls, 1, 'subscriber failure reached'); same(contains(error, subscriberFailure), true, 'subscriber failure preserved') }
    if (scenario === 'reopen') {
      assertOpen(); same(snapshots.at(-1), true, 'newer opening owns final snapshot')
    } else {
      assertClosed(scenario === 'focus' ? sibling : trigger)
      equal(snapshots, [true, false], 'closed snapshot delivered once')
      same(menu.open(trigger), true, 'retry opens'); assertOpen()
    }
    panel().querySelector('[role="menuitem"]').click()
    assertClosed(trigger); equal(selections, ['edit'], 'recovered menu delivers selection once')
    menu.destroy(); same(panel(), null, 'destroy removes owned panel')
    same(observers.every(record => record.disconnected), true, 'all native observations released')
  } finally {
    armed = false; stop?.(); document.removeEventListener = nativeRemove
    try { menu?.destroy() } finally { window.ResizeObserver = Native; outer.remove() }
  }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['normal', 'observer', 'outside', 'subscriber', 'combined', 'focus', 'reopen']) {
  test('menu close survives resource and subscriber errors: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runCloseCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
