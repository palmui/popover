import { test } from './coverage-fixture.mjs'

async function runComposedFocusCase({ mode, scenario }) {
  const { menuItems, focusMenuItem, initialPopupFocus } = await import('/dist/index.js')
  const outside = document.createElement('button'), outer = document.createElement('section')
  outside.textContent = 'Outside'; document.body.append(outside, outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const container = document.createElement('div'), target = document.createElement('button')
  target.className = 'palm-ui-dropdown-menu__item'; target.id = 'candidate'; target.textContent = 'Candidate'
  target.tabIndex = -1; target.setAttribute('autofocus', ''); container.append(target)
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const active = () => container.getRootNode().activeElement
  function unavailable(expectedFocus) {
    same(expectedFocus === target, false, 'focus starts outside inert candidate')
    same(target.getClientRects().length > 0, true, 'inert candidate still has a layout box')
    // Independently establish that native focus is blocked, rather than
    // assuming that a markup attribute always implies unfocusability.
    target.focus(); same(active(), expectedFocus, 'native focus cannot enter inert subtree')
    same(menuItems(container).length, 0, 'inert item excluded from public enumeration')
    for (const key of ['Home', 'End', 'ArrowDown', 'ArrowUp']) {
      same(focusMenuItem(container, key), false, 'no eligible target for ' + key)
      same(active(), expectedFocus, 'focus preserved after ' + key)
    }
    same(initialPopupFocus(container), container, 'default resolver skips inert autofocus item')
    same(initialPopupFocus(container, '#candidate'), container, 'selector falls back instead of selecting inert item')
    same(initialPopupFocus(container, () => target), container, 'callback falls back instead of selecting inert item')
  }
  function available() {
    const items = menuItems(container)
    same(items.length, 1, 'eligible item included'); same(items[0], target, 'eligible identity')
    const blocked = document.createElement('input'); blocked.inert = true; container.prepend(blocked)
    try { same(initialPopupFocus(container), target, 'default resolver skips earlier inert input') }
    finally { blocked.remove() }
    same(initialPopupFocus(container, '#candidate'), target, 'selector resolves actual available element')
    same(initialPopupFocus(container, () => target), target, 'callback resolves actual available element')
    same(focusMenuItem(container, 'Home'), true, 'eligible item accepts focus')
    same(active(), target, 'actual browser focus reaches target')
  }
  let dialog
  try {
    if (scenario === 'host') {
      tree.append(container); outside.focus(); outer.inert = true
      unavailable(active()); outer.inert = false; available()
      outside.focus(); outer.inert = true; unavailable(active())
    } else if (scenario === 'slot') {
      // The slot and its wrapper are not DOM ancestors of the light child.
      const host = document.createElement('div'); tree.append(host)
      const shadow = host.attachShadow({ mode: 'open' })
      const inert = document.createElement('div'), blocked = document.createElement('slot'), usable = document.createElement('slot')
      inert.inert = true; inert.append(blocked); usable.name = 'usable'; shadow.append(inert, usable)
      host.append(container); outside.focus()
      same(container.assignedSlot, blocked, 'candidate actually assigned to inert slot')
      unavailable(active())
      container.slot = 'usable'; same(container.assignedSlot, usable, 'candidate reassigned to live slot'); available()
      outside.focus(); container.removeAttribute('slot'); unavailable(active())
      inert.inert = false; available()
    } else if (scenario === 'modal') {
      dialog = document.createElement('dialog'); dialog.append(container); tree.append(dialog)
      outer.inert = true; dialog.showModal()
      same(dialog.matches(':modal'), true, 'real modal dialog opened')
      available()
      // An explicitly inert subtree inside the modal does not escape inertness.
      const guard = document.createElement('button'); guard.textContent = 'Guard'; dialog.prepend(guard)
      guard.focus(); container.inert = true; unavailable(guard)
      container.inert = false; available()
      outer.inert = false; guard.focus(); dialog.inert = true; unavailable(active())
      dialog.inert = false; outer.inert = true; available()
      dialog.close(); dialog.show(); outside.focus(); unavailable(active())
      outer.inert = false; available()
    } else throw new Error('Unknown focus scenario: ' + scenario)
  } finally { dialog?.close(); outer.remove(); outside.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['host', 'slot', 'modal']) {
  test('composed popup focus: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runComposedFocusCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
