import { test } from './coverage-fixture.mjs'

async function runCompositionCase(mode) {
  const { mountLink } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.palm-ui-link-preview__popup{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}.palm-ui-link-preview__content{display:block;width:220px}.palm-ui-link-preview__row{display:flex}.palm-ui-link-preview__trigger{display:inline-block}'
  const host = document.createElement('div'); tree.append(style, host)
  const link = mountLink(host, { href: 'https://example.test/guide', text: 'Guide', preview: true })
  const trigger = host.querySelector('button')
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  try {
    trigger.click()
    same(link.open, true, 'initial preview opens')
    const panel = host.querySelector('[role="group"]'), copy = panel.querySelector('button')
    same(panel.matches(':popover-open'), true, 'native preview opens')
    copy.focus()
    const active = () => (mode === 'document' ? document : tree).activeElement
    same(active(), copy, 'focus is inside preview before keyboard input')
    const reached = []
    copy.addEventListener('keydown', event => reached.push(event.isComposing))
    function escape(isComposing) {
      const event = new KeyboardEvent('keydown', { key: 'Escape', isComposing, bubbles: true, composed: true, cancelable: true })
      copy.dispatchEvent(event)
      return event.defaultPrevented
    }
    same(escape(true), false, 'composition Escape is not consumed')
    same(reached.length, 1, 'composition Escape reaches the focused control')
    same(reached[0], true, 'focused control receives composing event')
    same(link.open, true, 'composition Escape keeps preview open')
    same(panel.matches(':popover-open'), true, 'composition Escape preserves native surface')
    same(trigger.getAttribute('aria-expanded'), 'true', 'composition Escape preserves expanded state')
    same(active(), copy, 'composition Escape preserves focus')
    same(escape(false), true, 'ordinary Escape is consumed by preview')
    same(link.open, false, 'ordinary Escape closes preview')
    same(panel.isConnected, false, 'closed preview leaves DOM')
    same(trigger.getAttribute('aria-expanded'), 'false', 'ordinary Escape collapses trigger')
    same(active(), trigger, 'ordinary Escape restores trigger focus')
    same(reached.length, 1, 'ordinary Escape does not reach obsolete control')
    trigger.click(); same(link.open, true, 'preview can reopen')
  } finally { link.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) {
  test('link preview preserves composing Escape: ' + mode, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runCompositionCase, mode)
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
