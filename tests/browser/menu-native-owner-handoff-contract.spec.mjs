import { test } from './coverage-fixture.mjs'

async function runHandoffCase({ mode, scenario }) {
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
  let handoff, handoffs = 0, replacement
  const tag = 'palm-menu-owner-handoff-probe'
  customElements.define(tag, class extends HTMLElement {
    disconnectedCallback() { const callback = handoff; handoff = undefined; if (callback) { handoffs++; callback() } }
  })
  const menu = mountDropdownMenu(host, { groups, onSelect: item => selections.push(item.id), renderIcon: () => document.createElement(tag) })
  const unbind = menu.bindTrigger(trigger); menu.bindTrigger(sibling)
  const panel = host.querySelector('[role="menu"]'), nativeHide = panel.hidePopover
  const stop = menu.subscribe(() => snapshots.push(menu.getSnapshot().open))
  try {
    same(menu.open(trigger), true, 'initial opening succeeds')
    same(panel.matches(':popover-open'), true, 'initial native top layer open')
    panel.hidePopover = function () { throw failure }
    handoff = () => {
      if (scenario === 'reopen') same(menu.open(sibling), true, 'consumer opens a new owner during old surface retirement')
      else if (scenario === 'destroy') menu.destroy()
    }
    let error
    try { unbind() } catch (cause) { error = cause }
    finally { handoff = undefined; panel.hidePopover = nativeHide }
    same(contains(error, failure), true, 'original native failure retained')
    same(handoffs, 1, 'consumer disconnection actually ran once')
    same(trigger.getAttribute('aria-controls'), null, 'retired trigger no longer references surface')
    same(host.firstElementChild, caller, 'caller markup retained')
    if (scenario === 'reopen') {
      same(menu.getSnapshot().trigger, sibling, 'newer owner remains committed')
      same(menu.isOpenFor(sibling), true, 'newer owner is active')
      same(panel.matches(':popover-open'), true, 'newer native opening remains open')
      same(panel.hidden, false, 'newer native opening remains visible')
      same(sibling.getAttribute('aria-controls'), panel.id, 'new trigger references real panel')
      equal(snapshots, [true, true], 'superseded closure does not publish stale closed state')
      panel.querySelector('[role="menuitem"]').click()
      equal(selections, ['edit'], 'newer menu action is delivered once')
      equal(snapshots, [true, true, false], 'newer menu closes normally')
    } else {
      same(menu.getSnapshot().open, false, 'retired binding closed')
      same(panel.isConnected, false, 'retired panel remains disconnected')
      equal(snapshots, [true, false], 'destruction publishes closed state once')
      same(host.children.length, 1, 'retired binding leaves only caller content')
      replacement = mountDropdownMenu(host, { groups }); replacement.bindTrigger(sibling)
      same(replacement.open(sibling), true, 'new binding can use released host')
      same(replacement.isOpenFor(sibling), true, 'new binding owns trigger')
      replacement.destroy()
    }
  } finally { handoff = undefined; panel.hidePopover = nativeHide; stop(); menu.destroy(); replacement?.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['reopen', 'destroy']) {
  test('menu retirement preserves consumer handoffs: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runHandoffCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
