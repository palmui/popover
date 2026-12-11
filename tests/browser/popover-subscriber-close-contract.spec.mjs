import { test } from './coverage-fixture.mjs'

async function runSubscriberCase({ mode, scenario }) {
  const { mountPopover } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const root = document.createElement('div'), trigger = document.createElement('button')
  const panel = document.createElement('div'), content = document.createElement('div')
  const control = document.createElement('button'), sibling = document.createElement('button')
  trigger.textContent = 'Open'; control.textContent = 'Action'; sibling.textContent = 'Other'
  panel.hidden = true
  panel.style.cssText = 'position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box'
  content.style.cssText = 'width:120px;height:40px'
  content.append(control); panel.append(content); root.append(trigger, panel); tree.append(root, sibling)
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const hasFailure = (error, expected) => error === expected || (Array.isArray(error?.errors) && error.errors.some(cause => hasFailure(cause, expected)))
  const subscriptionFailure = new Error('subscriber failed'), callbackFailure = new Error('callback failed')
  const events = [], snapshots = []
  let armed = false, faultCalls = 0
  const binding = mountPopover({ root, trigger, panel, content, closeOnOutside: false,
    initialFocus: () => control, onOpenChange(open) {
      events.push(open)
      if (!open && armed && scenario === 'combined') throw callbackFailure
    } })
  const active = () => root.getRootNode().activeElement
  const stop = binding.subscribe(() => {
    if (!armed || binding.getSnapshot().open || scenario === 'normal') return
    faultCalls++
    if (scenario === 'focus') sibling.focus()
    if (scenario === 'reopen') binding.show()
    throw subscriptionFailure
  })
  const stopSecond = binding.subscribe(() => snapshots.push(binding.getSnapshot().open))
  function assertClosed(expectedFocus) {
    same(binding.getSnapshot().open, false, 'snapshot is closed')
    same(panel.matches(':popover-open'), false, 'native surface is closed')
    same(panel.hidden, true, 'panel hidden')
    same(trigger.getAttribute('aria-expanded'), 'false', 'trigger collapsed')
    same(trigger.getAttribute('aria-controls'), null, 'obsolete controls reference removed')
    same(active(), expectedFocus, 'focus follows current intent')
  }
  function assertOpen() {
    same(binding.getSnapshot().open, true, 'snapshot is open')
    same(panel.matches(':popover-open'), true, 'native surface open')
    same(trigger.getAttribute('aria-expanded'), 'true', 'trigger expanded')
    same(trigger.getAttribute('aria-controls'), panel.id, 'trigger references panel')
    same(active(), control, 'focus inside panel')
  }
  try {
    trigger.focus(); binding.show(); assertOpen()
    armed = true; let error
    try { binding.close() } catch (cause) { error = cause }
    finally { armed = false }
    if (scenario === 'normal') same(error, undefined, 'normal close succeeds')
    else {
      same(faultCalls, 1, 'failing subscriber actually ran')
      same(hasFailure(error, subscriptionFailure), true, 'subscriber failure remains visible')
    }
    if (scenario === 'combined') same(hasFailure(error, callbackFailure), true, 'callback failure also remains visible')
    if (scenario === 'reopen') {
      assertOpen()
      equal(events, [true, true], 'superseded close callback is not emitted')
      same(snapshots.at(-1), true, 'later subscriber sees current opening')
    } else {
      assertClosed(scenario === 'focus' ? sibling : trigger)
      equal(events, [true, false], 'close callback delivered despite subscriber failure')
      equal(snapshots, [true, false], 'later subscriber receives the closed snapshot')
      trigger.focus(); binding.show(); assertOpen()
    }
    binding.close(); assertClosed(trigger)
    equal(events, scenario === 'reopen' ? [true, true, false] : [true, false, true, false], 'subsequent transitions remain usable')
  } finally { armed = false; stop(); stopSecond(); binding.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['normal', 'subscriber', 'combined', 'focus', 'reopen']) {
  test('popover close survives subscriber errors: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runSubscriberCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
