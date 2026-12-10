import { test } from './coverage-fixture.mjs'

async function runLocalPositionCase(scenario) {
  const { localPopupPosition } = await import('/dist/index.js')
  const position = Object.freeze({ placement: 'right', left: 180, top: 72, width: 120, height: 60, maxHeight: 240, contentMaxHeight: 216 })
  const snapshot = JSON.stringify(position)
  const eq = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  function near(actual, expected, message) {
    if (!Number.isFinite(actual) || Math.abs(actual - expected) > 0.00001) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  function verify(panel, content, panelFactor, contentFactor, fallback = false, topology = 'ordinary') {
    const nativePanel = panel.currentCSSZoom, nativeContent = content.currentCSSZoom
    // Simulate only the missing native capability; computed styles, slots and
    // shadow ancestry are supplied by the actual browser, not a fake DOM.
    if (fallback) for (const element of [panel, content]) {
      Object.defineProperty(element, 'currentCSSZoom', { configurable: true, value: undefined })
    }
    const context = JSON.stringify({ topology, fallback, nativePanel: nativePanel ?? null, nativeContent: nativeContent ?? null,
      hasNative: 'currentCSSZoom' in Element.prototype, assignedSlot: panel.assignedSlot?.tagName ?? null,
      panelFactor, contentFactor, panelWidth: panel.getBoundingClientRect().width, contentWidth: content.getBoundingClientRect().width })
    const local = localPopupPosition(position, panel, content)
    eq(local.placement, 'right', 'placement is unchanged')
    for (const key of ['left', 'top', 'width', 'height', 'maxHeight']) {
      near(local[key], position[key] / panelFactor, 'panel-local ' + key + ' ' + context)
    }
    near(local.contentMaxHeight, 216 / contentFactor, 'content-local height cap ' + context)
    eq(JSON.stringify(position), snapshot, 'viewport position remains unchanged')
  }
  function node(parent, zoom = 1) {
    const element = document.createElement('div')
    element.style.cssText = 'display:block;width:80px;height:40px;box-sizing:border-box;zoom:' + zoom
    parent.append(element); return element
  }
  const sandbox = document.createElement('section'); document.body.append(sandbox)
  try {
    if (scenario === 'independent scales') {
      for (const fallback of [false, true]) for (const [ancestor, panelScale, contentScale, panelFactor, contentFactor] of [
        [1, 1, 1, 1, 1], [1, 1, 2, 1, 2], [1, 2, 0.5, 2, 1],
        [2, 0.75, 1.5, 1.5, 2.25], [0.5, 0.5, 2, 0.25, 0.5],
      ]) {
        const host = node(sandbox, ancestor), panel = node(host, panelScale), content = node(panel, contentScale)
        near(panel.getBoundingClientRect().width, 80 * panelFactor, 'panel fixture has expected visual width')
        near(content.getBoundingClientRect().width, 80 * contentFactor, 'content fixture has expected visual width')
        verify(panel, content, panelFactor, contentFactor, fallback)
        host.remove()
      }
    } else if (scenario === 'composed ancestry') {
      for (const fallback of [false, true]) for (const mode of ['open', 'closed']) {
        const host = node(sandbox, 2), tree = host.attachShadow({ mode })
        const inner = node(tree, 0.75), innerTree = inner.attachShadow({ mode: 'closed' })
        const panel = node(innerTree, 2), content = node(panel, 0.5)
        near(panel.getBoundingClientRect().width, 240, 'nested panel is scaled by both hosts')
        near(content.getBoundingClientRect().width, 120, 'nested content has independent zoom')
        verify(panel, content, 3, 1.5, fallback, 'nested-' + mode); host.remove()
      }
      for (const [mode, fallback] of [['open', false], ['open', true], ['closed', false]]) {
        const host = node(sandbox, 2), tree = host.attachShadow({ mode })
        const wrapper = node(tree, 1.5), slot = document.createElement('slot'); wrapper.append(slot)
        const panel = node(host, 0.5), content = node(panel, 2)
        near(panel.getBoundingClientRect().width, 120, 'slotted panel includes shadow wrapper zoom')
        near(content.getBoundingClientRect().width, 240, 'slotted content includes composed ancestry')
        verify(panel, content, 1.5, 3, fallback, 'slotted-' + mode); host.remove()
      }
    } else if (scenario === 'non-zoom transforms and detached documents') {
      for (const fallback of [false, true]) {
        const host = node(sandbox), panel = node(host, 2), content = node(panel, 0.5)
        host.style.transform = 'scale(2)'; panel.style.transform = 'scale(1.5)'
        near(panel.getBoundingClientRect().width, 480, 'transform actually affects visual geometry')
        verify(panel, content, 2, 1, fallback); host.remove()
      }
      const detached = document.implementation.createHTMLDocument('detached')
      const panel = detached.createElement('div'), content = detached.createElement('div')
      panel.append(content); detached.body.append(panel)
      eq(detached.defaultView, null, 'detached document has no browsing context')
      verify(panel, content, 1, 1, true)
    } else throw new Error('Unknown local position scenario: ' + scenario)
  } finally { sandbox.remove() }
}

for (const scenario of ['independent scales', 'composed ancestry', 'non-zoom transforms and detached documents']) {
  test('local popup coordinate contract: ' + scenario, async ({ page }) => {
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runLocalPositionCase, scenario)
  })
}
