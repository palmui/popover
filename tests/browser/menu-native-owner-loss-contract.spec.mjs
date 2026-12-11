import { test } from './coverage-fixture.mjs'

async function runOwnerLossCase({ mode, scenario }) {
  const { mountDropdownMenu } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.palm-ui-dropdown-menu{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}.palm-ui-dropdown-menu__content{width:120px}.palm-ui-dropdown-menu__item{display:block;width:100%;height:30px}[hidden]{display:none!important}'
  const trigger = document.createElement('button'), host = document.createElement('div'), sibling = document.createElement('button'), caller = document.createElement('span')
  trigger.textContent = 'Actions'; sibling.textContent = 'Other'; caller.textContent = 'Caller content'; host.append(caller)
  tree.append(style, trigger, host, sibling)
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const contains = (error, expected) => error === expected || (Array.isArray(error?.errors) && error.errors.some(cause => contains(cause, expected)))
  const groups = [{ id: 'group', items: [{ id: 'edit', label: 'Edit' }] }]
  const snapshots = [], selections = [], failure = new Error('native close refused')
  const menu = mountDropdownMenu(host, { groups, onSelect: item => selections.push(item.id) })
  const unbind = menu.bindTrigger(trigger); menu.bindTrigger(sibling)
  const panel = host.querySelector('[role="menu"]'), nativeHide = panel.hidePopover
  const stop = menu.subscribe(() => snapshots.push(menu.getSnapshot().open))
  let calls = 0
  function assertClosed() {
    same(menu.getSnapshot().open, false, 'public state closed')
    same(menu.getSnapshot().trigger, null, 'closed snapshot releases trigger')
    same(menu.isOpenFor(trigger), false, 'retired trigger no longer owns menu')
    same(panel.matches(':popover-open'), false, 'native surface is closed')
    same(panel.hidden, true, 'closed surface is hidden')
    same(panel.hasAttribute('inert'), false, 'temporary closing state cleared')
    same(trigger.getAttribute('aria-expanded'), ['unbind', 'reentrant-unbind'].includes(scenario) ? null : 'false', 'retired trigger restored or collapsed')
    same(trigger.getAttribute('aria-controls'), null, 'obsolete control linkage removed')
    same(host.firstElementChild, caller, 'caller content retained')
  }
  try {
    same(menu.open(trigger), true, 'initial opening succeeds')
    same(panel.matches(':popover-open'), true, 'initial native top layer open')
    panel.hidePopover = function () {
      calls++
      if (scenario === 'reentrant-disable') menu.update({ disabled: true })
      if (scenario === 'reentrant-unbind') unbind()
      throw failure
    }
    let error
    try {
      if (scenario === 'disable') menu.update({ disabled: true })
      else if (scenario === 'empty') menu.update({ groups: [] })
      else if (scenario === 'unbind') unbind()
      else if (scenario === 'removed') { trigger.remove(); menu.close() }
      else if (scenario === 'disabled-trigger') { trigger.disabled = true; menu.close() }
      else if (scenario.startsWith('reentrant-')) menu.close()
      else throw new Error('Unknown scenario ' + scenario)
    } catch (cause) { error = cause }
    finally { panel.hidePopover = nativeHide }
    same(contains(error, failure), true, 'native error stays visible')
    same(calls, 1, 'refused native close not repeated')
    assertClosed(); equal(snapshots, [true, false], 'closed state published once')
    same(selections.length, 0, 'retired menu does not invoke an action')
    if (scenario === 'disable' || scenario === 'reentrant-disable') { same(menu.open(sibling), false, 'disabled binding remains disabled'); menu.update({ disabled: false }) }
    if (scenario === 'empty') menu.update({ groups })
    same(menu.open(sibling), true, 'another valid trigger can reopen the same binding')
    same(menu.getSnapshot().trigger, sibling, 'replacement trigger owns menu')
    same(panel.matches(':popover-open'), true, 'reused native panel opens')
    same(sibling.getAttribute('aria-controls'), panel.id, 'new trigger references real panel')
    same(host.querySelectorAll('[role="menu"]').length, 1, 'no duplicate menu surface')
    panel.querySelector('[role="menuitem"]').click()
    assertClosed(); equal(selections, ['edit'], 'recovered menu action delivered once')
    equal(snapshots, [true, false, true, false], 'subsequent transitions remain usable')
    menu.destroy(); same(panel.isConnected, false, 'destroy removes owned panel')
    same(host.children.length, 1, 'destroy preserves only caller markup')
  } finally { panel.hidePopover = nativeHide; stop(); menu.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['disable', 'empty', 'unbind', 'removed', 'disabled-trigger', 'reentrant-disable', 'reentrant-unbind']) {
  test('menu retires an unavailable owner after refused native close: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runOwnerLossCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
