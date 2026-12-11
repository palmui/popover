import { test } from './coverage-fixture.mjs'

async function runNativeTransitionCase({ mode, scenario }) {
  const { mountDropdownMenu } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '@keyframes palm-ui-dropdown-menu-leave{from{opacity:1}to{opacity:0}} [data-palm-popup-closing]:popover-open{animation:palm-ui-dropdown-menu-leave 60s linear both paused} .palm-ui-dropdown-menu{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}[hidden]{display:none!important}.palm-ui-dropdown-menu__content{width:120px}.palm-ui-dropdown-menu__item{display:block;width:100%;height:30px}'
  const a = document.createElement('button'), b = document.createElement('button'), host = document.createElement('div'), caller = document.createElement('span')
  a.textContent = 'A'; b.textContent = 'B'; caller.textContent = 'Keep'; host.append(caller); tree.append(style, a, b, host)
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const attrs = el => [...el.attributes].map(x => [x.name, x.value]).sort((a, b) => a[0].localeCompare(b[0]))
  const original = [attrs(a), attrs(b)], events = [], selections = []
  const groups = [{ id: 'group', items: [{ id: 'first', label: 'First' }, { id: 'last', label: 'Last' }] }]
  let factoryCalls = 0
  const menu = mountDropdownMenu(host, { groups, groupsFor: () => { factoryCalls++; return groups }, onSelect: (item, trigger) => selections.push([item.id, trigger.textContent]) })
  const unbindA = menu.bindTrigger(a), unbindB = menu.bindTrigger(b, { context: true })
  const panel = host.querySelector('[role="menu"]'), active = () => a.getRootNode().activeElement
  const stop = menu.subscribe(() => { const s = menu.getSnapshot(); events.push([s.open, s.trigger?.textContent ?? null]) })
  const id = menu.menuId, openedA = [true, 'A'], openedB = [true, 'B'], closed = [false, null]
  const flush = async () => { await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))) }
  let replacement
  function opened(owner, trigger, focus, surface = panel) {
    same(host.querySelectorAll('[role="menu"]').length, 1, 'one owned surface')
    same(host.querySelector('[role="menu"]'), surface, 'active surface retained')
    same(owner.getSnapshot().open, true, 'logical open')
    same(owner.getSnapshot().trigger, trigger, 'correct trigger')
    same(owner.isOpenFor(trigger), true, 'correct active owner')
    same(surface.matches(':popover-open'), true, 'native top layer open')
    same(surface.hidden, false, 'native surface not hidden')
    same(surface.inert, false, 'native surface not inert')
    same(surface.hasAttribute('data-palm-popup-closing'), false, 'no stale exit marker')
    same(surface.style.visibility, 'visible', 'surface positioned and visible')
    same(active()?.textContent, focus, 'requested actual focus')
    same(trigger.getAttribute('aria-controls'), surface.id, 'trigger references actual menu')
    same(trigger.getAttribute('aria-expanded'), 'true', 'trigger expanded')
    same(surface.id, owner.menuId, 'public menu identity preserved')
    same(host.firstElementChild, caller, 'caller markup retained')
  }
  function logicalClosed() {
    equal(menu.getSnapshot(), { open: false, trigger: null }, 'logical menu closed')
    same(menu.isOpenFor(a), false, 'first trigger released'); same(menu.isOpenFor(b), false, 'second trigger released')
  }
  function finished() {
    logicalClosed(); same(host.querySelector('[role="menu"]'), panel, 'closed surface retained')
    same(panel.matches(':popover-open'), false, 'native surface closed')
    same(panel.hidden, true, 'closed surface hidden'); same(panel.inert, false, 'temporary inert released')
    same(panel.hasAttribute('data-palm-popup-closing'), false, 'temporary exit marker released')
    same(a.getAttribute('aria-expanded'), 'false', 'first trigger collapsed')
    same(b.getAttribute('aria-expanded'), scenario === 'unbind' ? null : 'false', 'second trigger released or collapsed')
    same(a.getAttribute('aria-controls'), null, 'first controls absent'); same(b.getAttribute('aria-controls'), null, 'second controls absent')
  }
  function exit() {
    const animation = panel.getAnimations().find(x => x.animationName === 'palm-ui-dropdown-menu-leave')
    same(Boolean(animation), true, 'native exit animation acquired'); return animation
  }
  async function completeExit() {
    const animation = exit(), done = animation.finished.catch(() => {})
    animation.finish(); await done; await flush()
  }
  let entered = 0, accepted, callbackError, factoryDelta, beforeAfter
  const openingCase = scenario === 'during-opening'
  const preparingCase = scenario === 'prepare-handoff'
  function handle(event) {
    if (event.newState !== (openingCase ? 'open' : 'closed')) return
    entered++
    const before = menu.getSnapshot(), count = factoryCalls
    try {
      if (scenario === 'context') {
        const context = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: 180, clientY: 160 })
        b.dispatchEvent(context); accepted = context.defaultPrevented
      } else if (scenario === 'keyboard') {
        const key = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true, composed: true })
        b.dispatchEvent(key); accepted = key.defaultPrevented
      } else if (scenario === 'point') accepted = menu.openAt(b, { x: 180, y: 160 })
      else accepted = menu.open(scenario === 'same' || preparingCase ? a : b, 'last')
      factoryDelta = factoryCalls - count
      beforeAfter = before === menu.getSnapshot()
      if (scenario === 'close') menu.close(false)
      if (scenario === 'disable') menu.update({ disabled: true })
      if (scenario === 'update') menu.update({ label: 'New label' })
      if (scenario === 'unbind') unbindB()
      if (scenario === 'destroy') menu.destroy()
    } catch (error) { callbackError = String(error) }
  }
  try {
    // The HTML popover show algorithm disallows synchronous nested show while
    // a native show or hide is in progress. Assert an honest refusal rather
    // than requiring older engines' permissive reentrant behavior.
    if (openingCase) panel.addEventListener('beforetoggle', handle, { once: true })
    same(menu.open(a), true, 'initial opening succeeds'); opened(menu, a, 'First')
    if (!openingCase) {
      menu.close(false); logicalClosed(); same(panel.matches(':popover-open'), true, 'leaving surface native-open')
      equal(events, [openedA, closed], 'initial close published once')
      const animation = exit(), done = animation.finished.catch(() => {})
      panel.addEventListener('beforetoggle', handle, { once: true })
      if (preparingCase) same(menu.open(b, 'last'), true, 'refused inner request does not supersede outer opening')
      else animation.finish()
      await done; await flush()
    }
    same(entered, 1, 'native transition callback actually ran')
    same(callbackError, undefined, 'nested request did not throw: ' + callbackError)
    same(accepted, false, 'no success or default suppression for impossible synchronous opening')
    same(factoryDelta, 0, 'refused nested opening does not invoke factories')
    same(beforeAfter, true, 'refusal does not publish or mutate committed snapshot')
    same(selections.length, 0, 'refused request cannot select')
    if (scenario === 'destroy') {
      logicalClosed(); equal(events, [openedA, closed], 'destroy publishes no phantom opening')
      equal([attrs(a), attrs(b)], original, 'destroy restores both triggers')
      same(host.children.length, 1, 'retired binding leaves only caller content')
      same(panel.isConnected, false, 'retired surface detached')
      replacement = mountDropdownMenu(host, { groups }); replacement.bindTrigger(a)
      same(replacement.open(a), true, 'new binding can open after native transition')
      const fresh = host.querySelector('[role="menu"]'); opened(replacement, a, 'First', fresh)
      unbindA(); unbindB(); menu.destroy(); await flush(); opened(replacement, a, 'First', fresh)
      return
    }
    if (openingCase) {
      opened(menu, a, 'First'); equal(events, [openedA], 'outer native opening alone publishes')
      menu.close(false); await completeExit(); finished()
    } else if (preparingCase) {
      opened(menu, b, 'Last'); equal(events, [openedA, closed, openedB], 'outer opening alone publishes')
      menu.close(false); await completeExit(); finished()
    } else {
      finished(); equal(events, [openedA, closed], 'refused request publishes no transient state')
    }
    await flush(); finished() // No hidden asynchronous reopening after refusal.
    if (scenario === 'disable') { same(menu.open(a), false, 'disabled binding remains disabled'); menu.update({ disabled: false }) }
    if (scenario === 'unbind') menu.bindTrigger(b, { context: true })
    // After the native transition, actual cancelable opening still obeys
    // beforetoggle; a rejected context opening preserves default action.
    let denied = 0
    const cancelOpening = event => { if (event.newState === 'open') { denied++; event.preventDefault() } }
    panel.addEventListener('beforetoggle', cancelOpening, { once: true })
    const context = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: 180, clientY: 160 })
    b.dispatchEvent(context); same(denied, 1, 'retry reaches actual native opening cancellation')
    same(context.defaultPrevented, false, 'canceled retry preserves default context action')
    logicalClosed(); same(panel.matches(':popover-open'), false, 'canceled retry remains native closed')
    const priorEvents = events.length
    same(menu.openAt(b, { x: 180, y: 160 }), true, 'valid retry opens synchronously'); opened(menu, b, 'First')
    same(panel.id, id, 'stable public ID retained')
    if (scenario === 'update') same(panel.getAttribute('aria-label'), 'New label', 'later configuration preserved')
    active().click(); equal(selections, [['first', 'B']], 'accepted retry selects exactly once')
    await completeExit(); equal(events.slice(priorEvents), [openedB, closed], 'retry transitions exactly once')
    menu.destroy(); equal([attrs(a), attrs(b)], original, 'all trigger attributes restored')
    same(host.children.length, 1, 'destroy removes current surface'); same(host.firstElementChild, caller, 'caller identity preserved')
  } finally { stop(); menu.destroy(); replacement?.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['reopen', 'same', 'context', 'keyboard', 'point', 'close', 'disable', 'update', 'unbind', 'destroy', 'prepare-handoff', 'during-opening']) {
  test('menu refuses synchronous opening during native transition: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/tests/browser/positioner-zoom.html')
    try { await page.evaluate(runNativeTransitionCase, { mode, scenario }) }
    catch (error) { if (errors.length) throw new AggregateError([error, ...errors.map(message => new Error(message))], 'Native transition failed'); throw error }
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
