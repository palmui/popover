import { test } from './coverage-fixture.mjs'

async function runScanCase({ mode, scenario }) {
  const { menuItems, focusMenuItem } = await import('/dist/index.js')
  const outer = document.createElement('section')
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const outside = document.createElement('button'), container = document.createElement('div')
  outside.textContent = 'Outside'; container.style.cssText = 'height:240px;overflow:auto'
  tree.append(outside, container)
  const active = () => container.getRootNode().activeElement
  const items = Array.from({ length: 240 }, (_, index) => {
    const item = document.createElement('button')
    item.className = 'palm-ui-dropdown-menu__item'; item.textContent = String(index); item.tabIndex = -1
    item.style.display = 'block'; container.append(item); return item
  })
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  let geometryReads = 0, styleReads = 0
  const originals = items.map(item => item.getClientRects)
  const style = window.getComputedStyle, members = new Set(items)
  for (const [index, item] of items.entries()) item.getClientRects = function () {
    geometryReads++; return originals[index].call(this)
  }
  window.getComputedStyle = function (element, pseudo) {
    if (members.has(element)) styleReads++
    return style.call(this, element, pseudo)
  }
  function step(key, wanted, budget) {
    geometryReads = 0; styleReads = 0
    const before = active()
    same(focusMenuItem(container, key), wanted !== null, 'navigation result for ' + key)
    same(active(), wanted === null ? before : items[wanted], 'actual focus for ' + key)
    if (budget !== undefined && geometryReads + styleReads > budget) {
      throw new Error('navigation inspection budget exceeded for ' + key + ': ' + (geometryReads + styleReads) + ' reads, limit ' + budget)
    }
  }
  try {
    outside.focus(); same(active(), outside, 'initial outside focus')
    if (scenario === 'dense') {
      same(menuItems(container).length, 240, 'full enumeration retains every visible item')
      step('ArrowLeft', null); step('Home', 0, 8); step('ArrowDown', 1, 8); step('ArrowUp', 0, 8)
      step('ArrowUp', 239, 8); step('ArrowDown', 0, 8); step('End', 239, 8)
      step('ArrowUp', 238, 8)
      items[237].style.visibility = 'hidden'; items[236].disabled = true
      step('ArrowUp', 235, 16)
      items[237].style.visibility = 'visible'; items[236].disabled = false
      step('ArrowDown', 236, 8); step('ArrowDown', 237, 8)
    } else if (scenario === 'sparse') {
      // Establish independent literal eligible indexes, including long gaps,
      // disabled elements, a hidden active item and wrap in both directions.
      const eligible = [7, 18, 123, 236]
      for (const [index, item] of items.entries()) {
        if (!eligible.includes(index)) item.style.display = 'none'
      }
      items[8].style.display = 'block'; items[8].disabled = true
      items[9].style.display = 'block'; items[9].style.visibility = 'hidden'
      same(menuItems(container).map(item => item.textContent).join(','), '7,18,123,236', 'complete eligible order')
      step('ArrowDown', 7); step('ArrowDown', 18, 32); step('ArrowDown', 123)
      step('ArrowDown', 236); step('ArrowDown', 7); step('ArrowUp', 236)
      step('Home', 7); step('End', 236)
      items[236].style.display = 'none'
      step('ArrowUp', 123) // Missing/ineligible active item starts from the last eligible item.
      items[123].style.visibility = 'hidden'
      step('ArrowDown', 7)
      items[123].style.visibility = 'visible'
      step('ArrowDown', 18); step('ArrowDown', 123)
      items[123].style.visibility = 'hidden'
      step('ArrowUp', 18)
      items[123].style.visibility = 'visible'; items[236].style.display = 'block'
      step('ArrowDown', 123)
      items[123].style.display = 'none'
      step('ArrowDown', 7)
      items[123].style.display = 'block'; step('ArrowDown', 18); step('ArrowDown', 123)
      items[123].style.visibility = 'hidden'
      step('ArrowUp', 236)
    } else if (scenario === 'empty') {
      for (const item of items) item.style.display = 'none'
      same(menuItems(container).length, 0, 'all items hidden')
      for (const key of ['Home', 'End', 'ArrowDown', 'ArrowUp']) step(key, null)
      items[119].style.display = 'block'; step('ArrowDown', 119)
      step('ArrowDown', 119); step('ArrowUp', 119)
      items[119].disabled = true; outside.focus(); step('End', null)
      items[119].disabled = false; step('End', 119)
    } else throw new Error('Unknown scan case: ' + scenario)
  } finally {
    for (const [index, item] of items.entries()) item.getClientRects = originals[index]
    window.getComputedStyle = style; outer.remove()
  }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['dense', 'sparse', 'empty']) {
  test('menu navigation candidate scan: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runScanCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
