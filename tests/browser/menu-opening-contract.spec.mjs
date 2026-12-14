import { test } from './coverage-fixture.mjs'

async function runOpeningCase({ mode, action }) {
  const { mountDropdownMenu } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const root = mode === 'document' ? outer : outer.attachShadow({ mode })
  const trigger = document.createElement('button'), host = document.createElement('div')
  trigger.textContent = 'Actions'; root.append(trigger, host)
  const style = document.createElement('style')
  style.textContent = '.palm-ui-dropdown-menu{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;border:1px solid}.palm-ui-dropdown-menu__content{width:120px}.palm-ui-dropdown-menu__item{display:block;width:100%;height:30px}[hidden]{display:none!important}'
  root.append(style)
  const snapshots = [], selections = []
  const binding = mountDropdownMenu(host, { groups: [{ id: 'group', items: [{ id: 'edit', label: 'Edit' }] }], onSelect: item => selections.push(item.id) })
  binding.bindTrigger(trigger, { context: true })
  const panel = host.querySelector('[role="menu"]')
  const stop = binding.subscribe(() => snapshots.push(binding.getSnapshot().open))
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const observed = []
  function watch(target) {
    const add = target.addEventListener, remove = target.removeEventListener, live = []
    const capture = options => typeof options === 'boolean' ? options : Boolean(options?.capture)
    const prune = () => {
      for (let i = live.length - 1; i >= 0; i--) if (live[i].signal?.aborted) live.splice(i, 1)
    }
    target.addEventListener = function (type, listener, options) {
      const result = add.call(this, type, listener, options)
      prune()
      const signal = options?.signal
      if (['pointerdown', 'focusin'].includes(type) && !signal?.aborted && !live.some(r => r.type === type && r.listener === listener && r.capture === capture(options))) live.push({ type, listener, capture: capture(options), signal })
      return result
    }
    target.removeEventListener = function (type, listener, options) {
      const result = remove.call(this, type, listener, options)
      prune()
      const i = live.findIndex(r => r.type === type && r.listener === listener && r.capture === capture(options))
      if (i >= 0) live.splice(i, 1)
      return result
    }
    observed.push({ count() { prune(); return live.length }, restore() { live.length = 0; target.addEventListener = add; target.removeEventListener = remove } })
  }
  watch(document)
  if (mode !== 'document') { watch(root); watch(outer) }
  const counts = () => observed.map(item => item.count())
  const baseline = counts()
  try {
    trigger.focus(); same(trigger.getRootNode().activeElement, trigger, 'initial focus')
    let cancellations = 0
    panel.addEventListener('beforetoggle', event => {
      if (event.newState === 'open') { cancellations++; event.preventDefault() }
    }, { once: true })
    const open = () => {
      if (action === 'direct') return binding.open(trigger)
      if (action === 'point') return binding.openAt(trigger, { x: 100, y: 120 })
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: 100, clientY: 120 })
      trigger.dispatchEvent(event); return event.defaultPrevented
    }
    same(open(), false, 'canceled opening is not accepted')
    same(cancellations, 1, 'native beforetoggle cancellation actually ran')
    same(binding.getSnapshot().open, false, 'logical state remains closed')
    same(binding.getSnapshot().trigger, null, 'no active trigger')
    same(binding.isOpenFor(trigger), false, 'no pending anchor owns closed menu')
    same(trigger.getAttribute('aria-expanded'), 'false', 'trigger remains collapsed')
    same(trigger.getAttribute('aria-controls'), null, 'no controls reference for canceled opening')
    same(panel.matches(':popover-open'), false, 'native top layer remains closed')
    same(panel.hidden, true, 'failed opening restores hidden state')
    same(panel.style.getPropertyValue('--palm-anchored-content-max-width'), '', 'no positioning cap installed')
    same(trigger.getRootNode().activeElement, trigger, 'canceled opening preserves focus')
    equal(snapshots, [], 'canceled opening does not publish a state change')
    equal(counts(), baseline, 'canceled opening releases outside interaction listeners')
    panel.querySelector('[role="menuitem"]')?.click()
    equal(selections, [], 'canceled menu cannot select')
    same(open(), true, 'retry opens successfully')
    same(panel.matches(':popover-open'), true, 'retry opens native top layer')
    same(binding.isOpenFor(trigger), true, 'retry owns anchor')
    same(trigger.getAttribute('aria-expanded'), 'true', 'retry expands trigger')
    same(trigger.getAttribute('aria-controls'), panel.id, 'retry references actual menu')
    same(counts().some((count, i) => count > baseline[i]), true, 'successful opening acquires outside listeners')
    equal(snapshots, [true], 'only successful open is published')
    const item = panel.querySelector('[role="menuitem"]')
    same(item.getRootNode().activeElement, item, 'retry applies initial focus')
    item.click(); equal(selections, ['edit'], 'successful retry selects once')
    equal(snapshots, [true, false], 'successful close published once')
    equal(counts(), baseline, 'successful close releases outside interaction listeners')
  } finally { stop(); binding.destroy(); observed.forEach(item => item.restore()); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const action of ['direct', 'point', 'contextmenu']) {
  test('menu canceled native opening: ' + mode + '/' + action, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runOpeningCase, { mode, action })
  })
}
