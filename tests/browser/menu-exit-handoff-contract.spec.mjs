import { test } from './coverage-fixture.mjs'

async function runHandoffCase({ mode, scenario }) {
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
  let handoff, disconnected = 0, nestedResult
  const tag = 'palm-menu-exit-handoff-icon'
  customElements.define(tag, class extends HTMLElement {
    disconnectedCallback() { const callback = handoff; handoff = undefined; if (callback) { disconnected++; callback() } }
  })
  const menu = mountDropdownMenu(host, { groups, renderIcon: () => document.createElement(tag), onSelect: (item, trigger) => selections.push([item.id, trigger.textContent]) })
  const unbindA = menu.bindTrigger(a), unbindB = menu.bindTrigger(b, { context: true })
  const panel = () => host.querySelector('[role="menu"]'), active = () => a.getRootNode().activeElement
  const stop = menu.subscribe(() => { const s = menu.getSnapshot(); events.push([s.open, s.trigger?.textContent ?? null]) })
  const id = menu.menuId, openedA = [true, 'A'], openedB = [true, 'B'], closed = [false, null]
  const flush = async () => { await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))) }
  let replacement
  function opened(owner, trigger, focus) {
    const surface = panel()
    same(Boolean(surface), true, 'current owned surface exists')
    same(host.querySelectorAll('[role="menu"]').length, 1, 'one owned surface')
    same(owner.getSnapshot().open, true, 'logical open')
    same(owner.getSnapshot().trigger, trigger, 'correct trigger')
    same(owner.isOpenFor(trigger), true, 'correct active owner')
    same(surface.matches(':popover-open'), true, 'native top layer open')
    same(surface.hidden, false, 'native surface not hidden')
    same(surface.inert, false, 'native surface not inert')
    same(surface.style.visibility, 'visible', 'native surface positioned and visible')
    same(active()?.textContent, focus, 'requested actual focus')
    same(trigger.getAttribute('aria-controls'), surface.id, 'trigger references actual menu')
    same(trigger.getAttribute('aria-expanded'), 'true', 'trigger expanded')
    same(surface.id, owner.menuId, 'public menu identity preserved')
    same(host.firstElementChild, caller, 'caller markup retained')
    return surface
  }
  function logicalClosed() {
    equal(menu.getSnapshot(), { open: false, trigger: null }, 'logical menu closed')
    same(menu.isOpenFor(a), false, 'first trigger released'); same(menu.isOpenFor(b), false, 'second trigger released')
  }
  function finished(surface) {
    logicalClosed(); same(Boolean(surface), true, 'closed owned surface remains available')
    same(surface.matches(':popover-open'), false, 'native surface closed')
    same(surface.hidden, true, 'closed surface hidden'); same(surface.inert, false, 'inert marker released')
    same(a.getAttribute('aria-expanded'), 'false', 'first trigger collapsed')
    same(b.getAttribute('aria-expanded'), scenario === 'unbind' ? null : 'false', 'second trigger released or collapsed')
    same(a.getAttribute('aria-controls'), null, 'first controls absent'); same(b.getAttribute('aria-controls'), null, 'second controls absent')
  }
  function exit(surface) {
    const animation = surface.getAnimations().find(x => x.animationName === 'palm-ui-dropdown-menu-leave')
    same(Boolean(animation), true, 'native exit animation acquired'); return animation
  }
  async function completeExit(surface) {
    const animation = exit(surface), done = animation.finished.catch(() => {})
    animation.finish(); await done; await flush()
  }
  try {
    same(menu.open(a), true, 'initial opening succeeds'); const old = opened(menu, a, 'First'), staleItem = old.querySelector('[role="menuitem"]')
    menu.close(false); logicalClosed(); same(old.matches(':popover-open'), true, 'leaving surface native-open')
    equal(events, [openedA, closed], 'initial close published once')
    const animation = exit(old), done = animation.finished.catch(() => {})
    let entered = 0, accepted, during, denied = 0, retiredErrors = 0
    if (scenario === 'retired-error') {
      const hide = old.hidePopover
      old.hidePopover = function () {
        retiredErrors++
        hide.call(this)
        throw new DOMException('Native close became obsolete', 'InvalidStateError')
      }
    }
    const useContext = scenario === 'context' || scenario === 'canceled-context'
    const canceled = scenario === 'canceled' || scenario === 'canceled-context'
    const target = scenario === 'same' ? a : b
    function cancelOpening(event) {
      if (event.newState === 'open') { denied++; event.preventDefault() }
    }
    if (canceled) host.addEventListener('beforetoggle', cancelOpening, true)
    old.addEventListener('beforetoggle', event => {
      if (event.newState !== 'closed') return
      entered++
      if (scenario.startsWith('disconnect-')) handoff = () => {
        if (scenario === 'disconnect-reopen') nestedResult = menu.open(a, 'first')
        if (scenario === 'disconnect-update') menu.update({ label: 'New label' })
        if (scenario === 'disconnect-destroy') menu.destroy()
      }
      if (useContext) {
        const context = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: 180, clientY: 160 })
        b.dispatchEvent(context); accepted = context.defaultPrevented
      } else accepted = menu.open(target, 'last')
      if (!canceled && !scenario.startsWith('disconnect-')) {
        during = opened(menu, target, useContext ? 'First' : 'Last')
        same(during.id, id, 'stable public ID during synchronous opening')
      }
      if (scenario === 'close') menu.close(false)
      if (scenario === 'disable') menu.update({ disabled: true })
      if (scenario === 'unbind') unbindB()
      if (scenario === 'destroy-pending') {
        menu.close(false)
        same(during.inert, true, 'new exit owns its inert marker before destruction')
        menu.destroy()
        same(during.isConnected, false, 'destroy removes current surface immediately')
        same(during.inert, false, 'destroy releases current exit marker immediately')
        same(during.hasAttribute('data-palm-popup-closing'), false, 'destroy settles current animation synchronously')
      }
      if (scenario === 'destroy') menu.destroy()
    }, { once: true })
    if (scenario === 'prepare-handoff') same(menu.open(a), false, 'outer request superseded during preparation')
    else animation.finish()
    await done; await flush()
    host.removeEventListener('beforetoggle', cancelOpening, true)
    same(entered, 1, 'native handoff callback actually ran')
    if (scenario === 'retired-error') same(retiredErrors, 1, 'obsolete native failure boundary reached')
    same(accepted, !canceled && !scenario.startsWith('disconnect-'), 'synchronous result agrees with native opening acceptance')
    if (scenario.startsWith('disconnect-')) same(disconnected, 1, 'consumer disconnection actually ran once')
    if (old !== panel()) {
      same(old.matches(':popover-open'), false, 'retired native transition completed')
      same(old.isConnected, false, 'retired native surface detached')
    }
    if (scenario === 'disconnect-reopen') {
      same(nestedResult, true, 'newest consumer opening succeeds')
      opened(menu, a, 'First'); equal(events, [openedA, closed, openedA], 'superseded request does not publish')
      active().click(); equal(selections, [['first', 'A']], 'newest owner receives selection')
      await completeExit(panel()); finished(panel())
    } else if (scenario === 'disconnect-update') {
      finished(panel()); equal(events, [openedA, closed], 'newer update supersedes opening without transient state')
      same(host.querySelectorAll('[role="menu"]').length, 1, 'closed surface stays available')
      same(menu.open(a), true, 'updated configuration permits opening'); opened(menu, a, 'First')
      same(panel().getAttribute('aria-label'), 'New label', 'newer configuration preserved')
      menu.close(false); await completeExit(panel()); finished(panel())
    } else if (canceled) {
      same(denied, 1, 'new native opening was actually canceled')
      finished(panel()); equal(events, [openedA, closed], 'canceled open publishes no transient state')
    } else if (scenario === 'destroy' || scenario === 'destroy-pending' || scenario === 'disconnect-destroy') {
      logicalClosed(); equal(events, scenario === 'disconnect-destroy' ? [openedA, closed] : [openedA, closed, openedB, closed], 'destroy publishes exactly one additional close')
      equal([attrs(a), attrs(b)], original, 'destroy restores both triggers exactly')
      same(host.children.length, 1, 'retired binding leaves only caller content')
      replacement = mountDropdownMenu(host, { groups }); replacement.bindTrigger(a)
      same(replacement.open(a), true, 'host can be mounted again'); opened(replacement, a, 'First')
      unbindA(); unbindB(); menu.destroy(); await flush(); opened(replacement, a, 'First')
      return
    } else if (['close', 'disable', 'unbind'].includes(scenario)) {
      logicalClosed(); equal(events, [openedA, closed, openedB, closed], 'later operation closes accepted handoff exactly once')
      if (panel().matches(':popover-open')) await completeExit(panel())
      finished(panel())
      if (scenario === 'disable') { same(menu.open(a), false, 'disabled binding remains disabled'); menu.update({ disabled: false }) }
      if (scenario === 'unbind') menu.bindTrigger(b)
    } else {
      same(panel(), during, 'synchronously accepted surface remains current')
      opened(menu, target, useContext ? 'First' : 'Last')
      equal(events, [openedA, closed, target === a ? openedA : openedB], 'new opening publishes once')
      // Neither a retained old item nor its old keyboard listener owns the new menu.
      staleItem.click()
      if (old !== panel()) {
        const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
        old.dispatchEvent(escape); same(escape.defaultPrevented, false, 'retired keyboard handler removed')
      }
      equal(selections, [], 'retired item cannot select'); opened(menu, target, useContext ? 'First' : 'Last')
      active().click(); equal(selections, [[useContext ? 'first' : 'last', target.textContent]], 'accepted owner selects exactly once')
      logicalClosed(); await completeExit(panel()); finished(panel())
    }
    same(menu.open(a), true, 'next ordinary opening succeeds'); opened(menu, a, 'First')
    menu.destroy(); equal([attrs(a), attrs(b)], original, 'all trigger attributes restored')
    same(host.children.length, 1, 'destroy removes current surface')
    same(host.firstElementChild, caller, 'caller identity preserved')
  } finally { handoff = undefined; stop(); menu.destroy(); replacement?.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['reopen', 'same', 'context', 'canceled', 'canceled-context', 'close', 'disable', 'unbind', 'destroy', 'prepare-handoff', 'disconnect-reopen', 'disconnect-update', 'disconnect-destroy', 'retired-error', 'destroy-pending']) {
  test('menu opening during native exit: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runHandoffCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
