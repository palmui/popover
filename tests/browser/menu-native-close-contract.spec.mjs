import { test } from './coverage-fixture.mjs'

async function runNativeCloseCase({ mode, scenario }) {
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
  const failure = new Error('native close completed then reported failure'), subscriberFailure = new Error('close subscriber failed')
  const snapshots = [], selections = []
  const menu = mountDropdownMenu(host, { groups: [{ id: 'group', items: [{ id: 'edit', label: 'Edit' }] }], onSelect: item => selections.push(item.id) })
  menu.bindTrigger(trigger)
  const panel = host.querySelector('[role="menu"]'), nativeHide = panel.hidePopover
  const active = () => trigger.getRootNode().activeElement
  let armed = false, calls = 0, subscriberCalls = 0
  const stop = menu.subscribe(() => {
    if (!armed || menu.getSnapshot().open || scenario === 'normal' || scenario === 'native') return
    subscriberCalls++
    if (scenario === 'focus') sibling.focus()
    if (scenario === 'reopen') menu.open(trigger)
    throw subscriberFailure
  })
  menu.subscribe(() => snapshots.push(menu.getSnapshot().open))
  function assertClosed(expectedFocus) {
    same(menu.getSnapshot().open, false, 'public state closed')
    same(menu.getSnapshot().trigger, null, 'closed snapshot releases trigger')
    same(menu.isOpenFor(trigger), false, 'trigger no longer owns menu')
    same(panel.matches(':popover-open'), false, 'native surface is closed')
    same(panel.hidden, true, 'closed surface is hidden')
    same(trigger.getAttribute('aria-expanded'), 'false', 'trigger collapsed')
    same(trigger.getAttribute('aria-controls'), null, 'obsolete control linkage removed')
    same(active(), expectedFocus, 'focus follows current intent')
  }
  function assertOpen() {
    same(menu.getSnapshot().open, true, 'public state open')
    same(menu.isOpenFor(trigger), true, 'trigger owns menu')
    same(panel.matches(':popover-open'), true, 'native surface open')
    same(panel.hidden, false, 'open surface displayed')
    same(trigger.getAttribute('aria-expanded'), 'true', 'trigger expanded')
    same(trigger.getAttribute('aria-controls'), panel.id, 'trigger references panel')
    same(active(), panel.querySelector('[role="menuitem"]'), 'menu item focused')
  }
  try {
    same(menu.open(trigger), true, 'initial opening succeeds'); assertOpen()
    if (scenario !== 'normal') panel.hidePopover = function () {
      calls++; nativeHide.call(this)
      same(this.matches(':popover-open'), false, 'native close actually completed')
      throw failure
    }
    armed = true; let error
    try { menu.close() } catch (cause) { error = cause }
    finally { armed = false; panel.hidePopover = nativeHide }
    if (scenario === 'normal') same(error, undefined, 'normal close succeeds')
    else { same(calls, 1, 'already completed native close is not retried'); same(contains(error, failure), true, 'native failure preserved') }
    if (['combined', 'focus', 'reopen'].includes(scenario)) {
      same(subscriberCalls, 1, 'close subscriber reached'); same(contains(error, subscriberFailure), true, 'subscriber failure preserved')
    }
    if (scenario === 'reopen') {
      assertOpen(); same(snapshots.at(-1), true, 'newer opening owns final snapshot')
    } else {
      assertClosed(scenario === 'focus' ? sibling : trigger)
      equal(snapshots, [true, false], 'close notification occurs exactly once')
      same(menu.open(trigger), true, 'retry opens'); assertOpen()
    }
    panel.querySelector('[role="menuitem"]').click()
    assertClosed(trigger); equal(selections, ['edit'], 'recovered menu delivers selection once')
    menu.destroy(); same(panel.isConnected, false, 'destroy removes owned panel')
  } finally { armed = false; panel.hidePopover = nativeHide; stop(); menu.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['normal', 'native', 'combined', 'focus', 'reopen']) {
  test('menu reconciles a completed native close that reports failure: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runNativeCloseCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
