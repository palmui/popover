import { test } from './coverage-fixture.mjs'

async function runCompositionCase({ mode, activation }) {
  const { mountTooltip } = await import('/dist/index.js')
  const { describedTooltip } = await import('/tests/browser/tooltip-dom.mjs')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.palm-ui-tooltip{position:fixed;inset:auto;margin:0;padding:4px;box-sizing:border-box;visibility:hidden}.palm-ui-tooltip[hidden]{display:none!important}.palm-ui-tooltip__content{display:block}'
  const input = document.createElement('input'), other = document.createElement('input'), hint = document.createElement('span')
  input.setAttribute('aria-label', 'Name'); other.setAttribute('aria-label', 'Other')
  hint.id = 'original-hint'; hint.textContent = 'Original hint'
  input.setAttribute('aria-describedby', hint.id)
  tree.append(input, other, hint); (mode === 'document' ? document.head : tree).append(style)
  const binding = mountTooltip(input, { text: 'Enter name', openDelay: 0, closeDelay: 0 })
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const popup = describedTooltip(input)
  const active = () => input.getRootNode().activeElement
  const visible = () => !popup.hidden && popup.matches(':popover-open') && getComputedStyle(popup).visibility === 'visible'
  const target = activation === 'focus' ? input : other
  const pointer = type => input.dispatchEvent(new PointerEvent(type, { pointerType: 'mouse' }))
  const received = []
  target.addEventListener('keydown', event => received.push(event.isComposing))
  function escape(isComposing) {
    const event = new KeyboardEvent('keydown', { key: 'Escape', isComposing, bubbles: true, composed: true, cancelable: true })
    target.dispatchEvent(event)
    return event.defaultPrevented
  }
  try {
    target.focus()
    if (activation === 'hover') pointer('pointerenter')
    same(visible(), true, 'initial tooltip is visible')
    same(active(), target, 'focus belongs to composing input')
    same(escape(true), false, 'composing Escape is not canceled')
    same(received.length, 1, 'composing Escape reaches focused input')
    same(received[0], true, 'input receives composing Escape')
    same(visible(), true, 'composing Escape leaves tooltip visible')
    same(active(), target, 'composing Escape leaves focus unchanged')
    same(escape(false), true, 'ordinary Escape dismisses tooltip')
    same(visible(), false, 'ordinary Escape hides tooltip')
    same(popup.matches(':popover-open'), false, 'ordinary Escape removes native top layer')
    same(active(), target, 'ordinary Escape does not move focus')
    same(received.length, 1, 'ordinary Escape is consumed by tooltip')
    if (activation === 'focus') { other.focus(); input.focus() }
    else { pointer('pointerleave'); pointer('pointerenter') }
    same(visible(), true, 'next engagement reopens tooltip')
    binding.dispose()
    same(popup.isConnected, false, 'dispose removes tooltip')
    same(input.getAttribute('aria-describedby'), 'original-hint', 'dispose preserves caller description')
    same(escape(true), false, 'disposed tooltip does not consume Escape')
    same(received.length, 2, 'composing Escape still reaches input after disposal')
  } finally { binding.dispose(); outer.remove(); style.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const activation of ['focus', 'hover']) {
  test('tooltip preserves composing Escape: ' + mode + '/' + activation, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runCompositionCase, { mode, activation })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
