import { test } from './coverage-fixture.mjs'

async function runRetryCase({ mode, scenario }) {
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
  const snapshots = [], selections = [], failure = new Error('native close refused')
  const menu = mountDropdownMenu(host, { groups: [{ id: 'group', items: [{ id: 'edit', label: 'Edit' }] }], onSelect: item => selections.push(item.id) })
  menu.bindTrigger(trigger); menu.bindTrigger(sibling)
  const panel = host.querySelector('[role="menu"]'), nativeHide = panel.hidePopover
  const active = () => trigger.getRootNode().activeElement
  const stop = menu.subscribe(() => snapshots.push(menu.getSnapshot().open))
  let calls = 0
  function assertOpen(owner) {
    same(menu.getSnapshot().open, true, 'public state remains open')
    same(menu.getSnapshot().trigger, owner, 'public trigger retained')
    same(menu.isOpenFor(owner), true, 'active trigger still owns native menu')
    same(panel.matches(':popover-open'), true, 'native surface is open')
    same(panel.hidden, false, 'native surface is displayed')
    same(panel.hasAttribute('inert'), false, 'active surface remains interactive')
    same(owner.getAttribute('aria-expanded'), 'true', 'trigger expanded')
    same(owner.getAttribute('aria-controls'), panel.id, 'trigger references panel')
    same(active(), panel.querySelector('[role="menuitem"]'), 'menu retains item focus')
  }
  function assertClosed() {
    same(menu.getSnapshot().open, false, 'public state closed')
    same(menu.getSnapshot().trigger, null, 'closed snapshot releases trigger')
    same(panel.matches(':popover-open'), false, 'native surface closed')
    same(panel.hidden, true, 'closed surface hidden')
    for (const owner of [trigger, sibling]) {
      same(menu.isOpenFor(owner), false, 'trigger no longer owns menu')
      same(owner.getAttribute('aria-expanded'), 'false', 'trigger collapsed')
      same(owner.getAttribute('aria-controls'), null, 'obsolete control linkage removed')
    }
  }
  try {
    const opened = scenario === 'context' ? menu.openAt(trigger, { x: 180, y: 180 }) : menu.open(trigger)
    same(opened, true, 'initial opening succeeds'); assertOpen(trigger)
    const previousPosition = [panel.style.left, panel.style.top]
    if (scenario !== 'normal') {
      panel.hidePopover = function () { calls++; throw failure }
      const attempts = scenario === 'repeat' ? 2 : 1
      for (let i = 0; i < attempts; i++) {
        let error
        try { menu.close() } catch (cause) { error = cause }
        same(contains(error, failure), true, 'native failure remains visible')
        same(calls, i + 1, 'one native attempt per close request')
        assertOpen(trigger); equal(snapshots, [true], 'failed close does not notify closed state')
        equal([panel.style.left, panel.style.top], previousPosition, 'failed close preserves anchor geometry')
      }
      panel.hidePopover = nativeHide
    }
    if (scenario === 'outside') sibling.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    else if (scenario === 'scroll') window.dispatchEvent(new Event('scroll'))
    else if (scenario === 'switch') {
      same(menu.open(sibling), true, 'switching trigger succeeds after failure'); assertOpen(sibling)
      equal(snapshots, [true, false, true], 'switch closes old owner before opening new one')
      menu.close()
    } else { menu.close(); same(active(), trigger, 'successful retry restores trigger focus') }
    assertClosed()
    equal(snapshots, scenario === 'switch' ? [true, false, true, false] : [true, false], 'successful closure notifies once')
    same(menu.open(trigger), true, 'menu can reopen after recovery'); assertOpen(trigger)
    panel.querySelector('[role="menuitem"]').click()
    assertClosed(); equal(selections, ['edit'], 'recovered menu delivers selection once')
    menu.destroy(); same(panel.isConnected, false, 'destroy removes owned panel')
  } finally { panel.hidePopover = nativeHide; stop(); menu.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['normal', 'repeat', 'outside', 'scroll', 'switch', 'context']) {
  test('menu retains its opening after native close refusal: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runRetryCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
