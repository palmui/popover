import { test } from './coverage-fixture.mjs'

async function runVisibilityCase({ mode, scenario }) {
  const { mountTooltip } = await import('/dist/index.js')
  const { describedTooltip } = await import('/tests/browser/tooltip-dom.mjs')
  const outer = document.createElement('section')
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.palm-ui-tooltip{position:fixed;inset:auto;margin:0;padding:4px;box-sizing:border-box;visibility:hidden}.palm-ui-tooltip[hidden]{display:none!important}.palm-ui-tooltip__content{display:block}'
  const anchor = document.createElement('button'), hint = document.createElement('span')
  anchor.style.cssText = 'position:fixed;left:100px;top:100px;width:80px;height:40px;padding:0;border:0;min-width:0;min-height:0;box-sizing:border-box'
  anchor.textContent = 'Save'; hint.id = 'visibility-hint'; hint.textContent = 'Caller description'
  anchor.setAttribute('aria-describedby', hint.id)
  tree.append(anchor, hint); (mode === 'document' ? document.head : tree).append(style)
  const options = { text: 'Save changes', openDelay: 0, closeDelay: 0 }
  const binding = mountTooltip(anchor, options)
  const description = anchor.getAttribute('aria-describedby')
  const popup = describedTooltip(anchor)
  const active = () => anchor.getRootNode().activeElement
  const visible = () => !popup.hidden && popup.matches(':popover-open') && getComputedStyle(popup).visibility === 'visible'
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  async function frames() { for (let i = 0; i < 4; i++) await new Promise(resolve => requestAnimationFrame(resolve)) }
  function escape() {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
    anchor.dispatchEvent(event); return event.defaultPrevented
  }
  try {
    anchor.focus(); await frames()
    same(visible(), true, 'initial focused tooltip is visible')
    same(active(), anchor, 'anchor owns focus')
    if (scenario === 'width' || scenario === 'height') anchor.style[scenario] = '0px'
    else if (scenario === 'scale-x') anchor.style.transform = 'scaleX(0)'
    else if (scenario === 'scale-y') anchor.style.transform = 'scaleY(0)'
    else if (scenario === 'outside') anchor.style.left = '-200px'
    else throw new Error('Unknown scenario: ' + scenario)
    // Layout changes trigger ResizeObserver. Transform and location changes
    // use the public update path; a native resize notification is not assumed.
    if (scenario.startsWith('scale') || scenario === 'outside') binding.update(options)
    await frames()
    const rect = anchor.getBoundingClientRect()
    if (scenario !== 'outside') same(rect.width * rect.height, 0, 'real anchor has zero area')
    else same(rect.right < 0, true, 'real anchor is outside viewport')
    same(active(), anchor, 'focus survives geometry change')
    same(visible(), false, 'tooltip is not visible without visible anchor area')
    same(escape(), false, 'hidden tooltip does not consume Escape')
    same(anchor.getAttribute('aria-describedby'), description, 'description remains associated')
    anchor.style.width = '80px'; anchor.style.height = '40px'; anchor.style.transform = 'none'; anchor.style.left = '100px'
    if (scenario.startsWith('scale') || scenario === 'outside') binding.update(options)
    await frames()
    same(visible(), true, 'restored anchor geometry restores visible tooltip')
    same(escape(), true, 'visible tooltip consumes ordinary Escape')
    same(visible(), false, 'Escape dismisses restored tooltip')
    same(active(), anchor, 'dismissal leaves focus on anchor')
    binding.dispose()
    same(popup.isConnected, false, 'disposed tooltip removed')
    same(anchor.getAttribute('aria-describedby'), hint.id, 'caller description retained')
  } finally { binding.dispose(); outer.remove(); style.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['width', 'height', 'scale-x', 'scale-y', 'outside']) {
  test('tooltip visibility requires positive anchor area: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runVisibilityCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
