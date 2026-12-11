import { test } from './coverage-fixture.mjs'

async function runNativeFocusCase({ mode, scenario }) {
  const { focusMenuItem } = await import('/dist/index.js')
  const outer = document.createElement('section')
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const outside = document.createElement('button'), container = document.createElement('div')
  outside.textContent = 'Outside'; tree.append(outside, container)
  const active = () => container.getRootNode().activeElement
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  function item(text, slot = '') {
    const button = document.createElement('button')
    button.className = 'palm-ui-dropdown-menu__item'; button.textContent = text; button.tabIndex = -1
    button.slot = slot; container.append(button); return button
  }
  const external = document.createElement('button'), alternate = document.createElement('button')
  external.textContent = 'External'; alternate.textContent = 'Alternate'; document.body.append(external, alternate)
  // Observe actual listener ownership without replacing browser focus behavior.
  function watch(target) {
    const add = target.addEventListener, remove = target.removeEventListener, live = new Set()
    target.addEventListener = function (type, listener, options) {
      const result = add.call(this, type, listener, options)
      if (type === 'focus' && (options === true || options?.capture)) live.add(listener)
      return result
    }
    target.removeEventListener = function (type, listener, options) {
      const result = remove.call(this, type, listener, options)
      if (type === 'focus' && (options === true || options?.capture)) live.delete(listener)
      return result
    }
    return { count: () => live.size, restore() { target.addEventListener = add; target.removeEventListener = remove } }
  }
  const watchers = [watch(document)]
  if (mode !== 'document') watchers.push(watch(tree))
  function navigate(key) {
    const before = watchers.map(watcher => watcher.count()).join(',')
    const result = focusMenuItem(container, key)
    same(watchers.map(watcher => watcher.count()).join(','), before, 'navigation releases temporary focus listeners')
    return result
  }
  let dialog
  try {
    if (scenario === 'modal') {
      const a = item('First'), b = item('Last')
      dialog = document.createElement('dialog'); const guard = document.createElement('button')
      guard.textContent = 'Modal control'; dialog.append(guard); document.body.append(dialog)
      dialog.showModal(); guard.focus()
      same(document.activeElement, guard, 'native modal owns focus')
      a.focus(); same(document.activeElement, guard, 'native modality blocks outside focus')
      for (const key of ['Home', 'End', 'ArrowDown', 'ArrowUp']) {
        same(navigate(key), false, 'native modality rejects ' + key)
        same(document.activeElement, guard, 'modal focus remains unchanged')
      }
      dialog.close(); outside.focus()
      same(navigate('Home'), true, 'menu available after modal closes')
      same(active(), a, 'first item receives actual focus')
      same(navigate('ArrowDown'), true, 'keyboard navigation recovers')
      same(active(), b, 'last item receives actual focus')
    } else if (scenario === 'closed-slot') {
      const shadow = container.attachShadow({ mode: 'closed' })
      const blocked = document.createElement('div'), live = document.createElement('slot'), hidden = document.createElement('slot')
      hidden.name = 'blocked'; live.name = 'live'; blocked.inert = true; blocked.append(hidden); shadow.append(blocked, live)
      const a = item('Blocked first', 'blocked'), b = item('Usable', 'live'), c = item('Blocked last', 'blocked')
      outside.focus(); same(a.assignedSlot, null, 'closed root hides assigned slot')
      same(a.getClientRects().length > 0, true, 'blocked item has actual layout')
      a.focus(); same(active(), outside, 'native focus rejects hidden inert ancestor')
      for (const key of ['Home', 'End', 'ArrowDown', 'ArrowUp']) {
        same(navigate(key), true, 'navigation reaches available candidate for ' + key)
        same(active(), b, 'blocked candidates skipped for ' + key)
      }
      live.inert = true; outside.focus()
      same(navigate('Home'), false, 'all native candidates blocked')
      same(active(), outside, 'blocked navigation preserves focus')
      live.inert = false; blocked.inert = false
      same(navigate('Home'), true, 'newly available first item')
      same(active(), a, 'first item receives actual focus')
      same(navigate('End'), true, 'newly available last item')
      same(active(), c, 'last item receives actual focus')
    } else if (scenario === 'handoff') {
      const a = item('First'), b = item('Last')
      outside.focus(); let handed = 0, lastFocus = 0
      b.addEventListener('focus', () => { lastFocus++ })
      a.addEventListener('focus', () => { handed++; outside.focus() }, { once: true })
      same(navigate('Home'), true, 'accepted focus handoff is handled')
      same(handed, 1, 'consumer handoff actually ran')
      same(active(), outside, 'consumer focus choice preserved')
      same(lastFocus, 0, 'does not try another candidate after consumer handoff')
      same(navigate('Home'), true, 'ordinary focus still works')
      same(active(), a, 'first item receives focus')
      same(navigate('ArrowDown'), true, 'subsequent navigation works')
      same(active(), b, 'last item receives focus')
      same(lastFocus, 1, 'last focus occurs only when requested')
    } else if (scenario === 'handoff-capture' || scenario === 'handoff-suppressed') {
      const a = item('First'), b = item('Last')
      external.focus(); let handed = 0, lastFocus = 0
      b.addEventListener('focus', () => { lastFocus++ })
      const suppressed = scenario === 'handoff-suppressed'
      const destination = suppressed ? alternate : external
      function redirect(event) {
        if (suppressed) event.stopImmediatePropagation()
        if (event.target !== (mode === 'document' ? a : outer)) return
        event.stopPropagation(); handed++; destination.focus()
      }
      document.addEventListener('focus', redirect, true)
      try {
        same(navigate('Home'), true, 'capture handoff is handled')
        same(handed, 1, 'capture handoff actually ran')
        same(document.activeElement, destination, 'capture-selected focus preserved')
        same(lastFocus, 0, 'does not try another candidate after capture handoff')
      } finally { document.removeEventListener('focus', redirect, true) }
      same(navigate('End'), true, 'ordinary navigation recovers')
      same(active(), b, 'last item receives actual focus')
      same(lastFocus, 1, 'last focus occurs only when requested')
    } else throw new Error('Unknown focus scenario: ' + scenario)
  } finally {
    dialog?.close(); dialog?.remove(); outer.remove(); external.remove(); alternate.remove()
    watchers.forEach(watcher => watcher.restore())
  }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['modal', 'closed-slot', 'handoff', 'handoff-capture', 'handoff-suppressed']) {
  test('menu native focus acceptance: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runNativeFocusCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
