import { test } from './coverage-fixture.mjs'

async function runVisibilityCase({ mode, scenario }) {
  const { menuItems, focusMenuItem, mountDropdownMenu } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.palm-ui-dropdown-menu{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;border:1px solid}.palm-ui-dropdown-menu__content{width:120px}.palm-ui-dropdown-menu__item{display:block;width:100%;height:30px}.palm-ui-dropdown-menu__item[aria-checked="true"]{display:none}'
  const outside = document.createElement('button'), container = document.createElement('div')
  outside.textContent = 'Outside'; tree.append(style, outside, container)
  const active = () => container.getRootNode().activeElement
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  function item(id, parent = container) {
    const node = document.createElement('button')
    node.id = id; node.className = 'palm-ui-dropdown-menu__item'; node.textContent = id
    parent.append(node); return node
  }
  function group(css) { const node = document.createElement('div'); node.style.cssText = css; container.append(node); return node }
  let menu
  try {
    if (scenario === 'navigation' || scenario === 'all-hidden') {
      const a = item('a'), display = item('display-none'); display.style.display = 'none'
      const hidden = item('visibility-hidden'); hidden.style.visibility = 'hidden'
      item('hidden-parent', group('display:none'))
      const invisible = group('visibility:hidden'); item('invisible-parent', invisible)
      const b = item('b', invisible); b.style.visibility = 'visible'
      const disabled = item('disabled'); disabled.disabled = true
      const explicitlyHidden = item('explicit-hidden'); explicitlyHidden.hidden = true
      const inert = group(''); inert.inert = true; item('inert-child', inert)
      const c = item('c')
      outside.focus(); same(active(), outside, 'initial focus outside menu')
      if (scenario === 'all-hidden') {
        a.style.display = 'none'; b.style.visibility = 'hidden'; c.style.visibility = 'collapse'
        equal(menuItems(container).map(node => node.id), [], 'no eligible CSS-visible items')
        for (const key of ['Home', 'End', 'ArrowDown', 'ArrowUp']) {
          same(focusMenuItem(container, key), false, 'no target for ' + key)
          same(active(), outside, 'no eligible item cannot steal focus')
        }
        b.style.visibility = 'visible'; same(focusMenuItem(container, 'Home'), true, 'revealed item eligible')
        same(active(), b, 'revealed item receives actual focus')
      } else {
        equal(menuItems(container).map(node => node.id), ['a', 'b', 'c'], 'only visible enabled items are eligible')
        for (const [key, wanted] of [['ArrowDown', a], ['ArrowDown', b], ['ArrowDown', c], ['ArrowDown', a], ['ArrowUp', c], ['Home', a], ['End', c]]) {
          same(focusMenuItem(container, key), true, 'focus helper accepts ' + key)
          same(active(), wanted, 'actual keyboard focus after ' + key)
        }
        b.style.visibility = 'hidden'; c.focus()
        same(focusMenuItem(container, 'ArrowUp'), true, 'navigation responds to style change')
        same(active(), a, 'newly invisible item skipped')
        b.style.visibility = 'visible'
        same(focusMenuItem(container, 'ArrowDown'), true, 'navigation responds to revealed item')
        same(active(), b, 'revealed item becomes reachable')
      }
    } else if (scenario === 'menu-update') {
      const trigger = outside, first = { id: 'first', label: 'First' }, second = { id: 'second', label: 'Second' }
      const selected = []
      menu = mountDropdownMenu(container, { groups: [{ id: 'group', items: [first, second] }], onSelect: item => selected.push(item.id) })
      menu.bindTrigger(trigger)
      same(menu.open(trigger), true, 'initial open succeeds')
      const panel = container.querySelector('[role="menu"]')
      same(panel.matches(':popover-open'), true, 'native menu is open')
      same(active()?.textContent, 'First', 'first visible item initially focused')
      menu.update({ groups: [{ id: 'group', items: [{ ...first, checked: true }, second] }] })
      same(menu.getSnapshot().open, true, 'menu remains open after update')
      same(panel.querySelector('[aria-checked="true"]').getClientRects().length, 0, 'previous item actually hidden by CSS')
      same(active()?.textContent, 'Second', 'update restores focus to visible item')
      menu.close(false); same(menu.open(trigger, 'first'), true, 'menu reopens with hidden first item')
      same(active()?.textContent, 'Second', 'initial focus skips hidden first item')
      menu.update({ groups: [{ id: 'group', items: [{ id: 'new', label: 'New' }, { ...first, checked: true }, second] }] })
      same(active()?.textContent, 'Second', 'visible focused identity retained after reorder')
      active().click(); equal(selected, ['second'], 'visible replacement item selectable')
      same(menu.getSnapshot().open, false, 'selection closes menu')
      same(menu.open(trigger, 'first'), true, 'menu reopens')
      same(active()?.textContent, 'New', 'initial focus selects first visible item')
      same(focusMenuItem(panel, 'ArrowDown'), true, 'keyboard moves after reopening')
      same(active()?.textContent, 'Second', 'keyboard skips hidden item between visible items')
    } else throw new Error('Unknown visibility scenario: ' + scenario)
  } finally { menu?.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['navigation', 'all-hidden', 'menu-update']) {
  test('menu visible focus contract: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runVisibilityCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
