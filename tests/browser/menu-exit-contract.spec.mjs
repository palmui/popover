import { test } from './coverage-fixture.mjs'

async function runMenuExitCase({ mode, scenario }) {
  const { mountDropdownMenu } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '@keyframes palm-ui-dropdown-menu-leave{from{opacity:1}to{opacity:0}} @keyframes caller-motion{from{outline-width:0}to{outline-width:1px}} [data-palm-popup-closing]:popover-open{animation:palm-ui-dropdown-menu-leave 60s linear both paused,caller-motion 60s linear both paused} .palm-ui-dropdown-menu{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}[hidden]{display:none!important}.palm-ui-dropdown-menu__content{width:120px}.palm-ui-dropdown-menu__item{display:block;width:100%;height:30px}'
  const a = document.createElement('button'), b = document.createElement('button'), host = document.createElement('div'), caller = document.createElement('span')
  a.textContent = 'A'; b.textContent = 'B'; caller.textContent = 'Keep'; host.append(caller); tree.append(style, a, b, host)
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const attributes = element => [...element.attributes].map(attr => [attr.name, attr.value]).sort((a, b) => a[0].localeCompare(b[0]))
  const original = [attributes(a), attributes(b)]
  const groups = [{ id: 'group', items: [{ id: 'first', label: 'First' }, { id: 'last', label: 'Last' }] }]
  const selections = [], events = []
  const menu = mountDropdownMenu(host, { groups, onSelect: (item, trigger) => selections.push([item.id, trigger.textContent]) })
  const unbindA = menu.bindTrigger(a), unbindB = menu.bindTrigger(b)
  const panel = host.querySelector('[role="menu"]'), active = () => a.getRootNode().activeElement
  const stop = menu.subscribe(() => { const state = menu.getSnapshot(); events.push([state.open, state.trigger?.textContent ?? null]) })
  let replacement
  const flush = async () => { await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))) }
  const openA = [true, 'A'], openB = [true, 'B'], closed = [false, null]
  function opening(owner, trigger, surface, focus) {
    same(owner.getSnapshot().open, true, 'logical menu open')
    same(owner.getSnapshot().trigger, trigger, 'correct trigger owns menu')
    same(owner.isOpenFor(trigger), true, 'open owner confirmed')
    same(surface.matches(':popover-open'), true, 'native menu open')
    same(surface.hidden, false, 'open surface not hidden')
    same(surface.inert, false, 'open surface not inert')
    same(surface.hasAttribute('data-palm-popup-closing'), false, 'open surface has no stale exit marker')
    same(trigger.getAttribute('aria-expanded'), 'true', 'trigger expanded')
    same(trigger.getAttribute('aria-controls'), surface.id, 'trigger references actual menu')
    same(active()?.textContent, focus, 'requested menu item focused')
  }
  function closedState(leaving) {
    equal(menu.getSnapshot(), { open: false, trigger: null }, 'logical menu closed')
    same(menu.isOpenFor(a), false, 'first anchor released')
    same(menu.isOpenFor(b), false, 'second anchor released')
    same(panel.matches(':popover-open'), leaving, 'native surface follows exit lifecycle')
    same(panel.hidden, !leaving, 'hidden state follows exit lifecycle')
    same(panel.inert, leaving, 'only leaving surface is inert')
    same(panel.hasAttribute('data-palm-popup-closing'), leaving, 'exit marker follows animation lifecycle')
    for (const trigger of [a, b]) {
      same(trigger.getAttribute('aria-expanded'), 'false', 'closed trigger collapsed')
      same(trigger.getAttribute('aria-controls'), null, 'closed trigger has no controls reference')
    }
  }
  function animation() {
    const animations = panel.getAnimations(), exit = animations.find(a => a.animationName === 'palm-ui-dropdown-menu-leave')
    same(Boolean(exit && animations.find(a => a.animationName === 'caller-motion')), true, 'actual exit and unrelated CSS animations exist')
    return exit
  }
  try {
    same(menu.open(a), true, 'initial opening succeeds'); opening(menu, a, panel, 'First')
    menu.close(); closedState(true); same(active(), a, 'logical close restores trigger focus')
    equal(events, [openA, closed], 'initial close publishes exactly once')
    panel.querySelector('[role="menuitem"]').click()
    equal(selections, [], 'logically closed menu cannot select even before native exit')
    const exit = animation(), done = exit.finished.catch(() => {})
    let secondExit, secondDone
    if (scenario === 'reopen' || scenario === 'reclose') {
      same(menu.open(b, 'last'), true, 'reopen succeeds while old animation pending')
      opening(menu, b, panel, 'Last')
      same(a.getAttribute('aria-expanded'), 'false', 'previous trigger remains collapsed')
      if (scenario === 'reclose') {
        menu.close(); closedState(true); same(active(), b, 'second close restores its own trigger focus')
        secondExit = animation(); secondDone = secondExit.finished.catch(() => {})
      }
    } else if (scenario === 'destroy') menu.destroy()
    else if (scenario === 'cancel') exit.cancel()
    else exit.finish()
    await done; await flush()
    if (scenario === 'destroy') {
      equal(menu.getSnapshot(), { open: false, trigger: null }, 'retired snapshot remains closed')
      equal([attributes(a), attributes(b)], original, 'destroy restores both triggers exactly')
      same(host.children.length, 1, 'destroy leaves only caller content')
      same(host.firstElementChild, caller, 'caller identity preserved')
      same(panel.isConnected, false, 'retired surface detached')
      same(panel.matches(':popover-open'), false, 'retired surface no longer native-open')
      replacement = mountDropdownMenu(host, { groups }); replacement.bindTrigger(a); replacement.bindTrigger(b)
      same(replacement.open(b, 'last'), true, 'replacement opens')
      const fresh = host.querySelector('[role="menu"]'); opening(replacement, b, fresh, 'Last')
      await flush(); opening(replacement, b, fresh, 'Last')
      unbindA(); unbindB(); menu.destroy(); opening(replacement, b, fresh, 'Last')
      equal(events, [openA, closed], 'retired subscriptions remain silent')
    } else if (scenario === 'reclose') {
      closedState(true)
      same(panel.getAnimations().includes(secondExit), true, 'obsolete exit cannot retire second animation')
      secondExit.finish(); await secondDone; await flush(); closedState(false)
      equal(events, [openA, closed, openB, closed], 'each close publishes once')
    } else if (scenario === 'reopen') {
      opening(menu, b, panel, 'Last')
      equal(events, [openA, closed, openB], 'replacement opening published once')
      active().click(); equal(selections, [['last', 'B']], 'replacement selection belongs to second trigger')
      closedState(true)
      const final = animation(), finished = final.finished.catch(() => {})
      final.finish(); await finished; await flush(); closedState(false)
      equal(events, [openA, closed, openB, closed], 'subsequent close publishes once')
    } else {
      closedState(false); equal(events, [openA, closed], 'completion does not republish close')
      same(menu.open(b, 'last'), true, 'completed exit permits reopening'); opening(menu, b, panel, 'Last')
    }
  } finally { stop(); menu.destroy(); replacement?.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['finish', 'cancel', 'reopen', 'reclose', 'destroy']) {
  test('menu exit animation ownership: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runMenuExitCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
