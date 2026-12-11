import { test } from './coverage-fixture.mjs'

async function runNestedCloseCase({ mode, operation, scenario }) {
  const { mountPopover } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '[popover]{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}[hidden]{display:none!important}'
  tree.append(style)
  function markup(container, label) {
    const root = document.createElement('div'), trigger = document.createElement('button')
    const panel = document.createElement('div'), content = document.createElement('div')
    const control = document.createElement('button')
    trigger.textContent = label; control.textContent = label + ' action'
    panel.hidden = true; content.style.cssText = 'width:220px;min-height:80px'
    content.append(control); panel.append(content); root.append(trigger, panel); container.append(root)
    return { root, trigger, panel, content, control }
  }
  const parent = markup(tree, 'Parent'), child = markup(parent.content, 'Child')
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const hasFailure = (error, expected) => error === expected || (Array.isArray(error?.errors) && error.errors.some(cause => hasFailure(cause, expected)))
  const attrs = el => [...el.attributes].map(a => [a.name, a.value]).sort((a, b) => a[0].localeCompare(b[0]))
  const original = [attrs(child.trigger), attrs(child.panel)]
  const Native = window.ResizeObserver, failure = new Error('native positioning release failed')
  const callbackFailure = new Error('close callback failed')
  const records = []; let armed = false, faultCalls = 0, owner, binding, replacement
  const callbacks = [], snapshots = []
  const active = () => child.root.getRootNode().activeElement
  function assertParentOpen() {
    same(owner.getSnapshot().open, true, 'parent remains logically open')
    same(parent.panel.matches(':popover-open'), true, 'parent remains in native top layer')
    same(parent.trigger.getAttribute('aria-expanded'), 'true', 'parent stays expanded')
  }
  try {
    window.ResizeObserver = class extends Native {
      constructor(callback) { super(callback); this.record = { targets: new Set(), disconnected: false }; records.push(this.record) }
      observe(target, options) { const result = super.observe(target, options); this.record.targets.add(target); this.record.disconnected = false; return result }
      disconnect() {
        super.disconnect(); this.record.disconnected = true
        if (armed && this.record.targets.has(child.trigger)) { faultCalls++; throw failure }
      }
    }
    owner = mountPopover({ ...parent, initialFocus: () => parent.control })
    binding = mountPopover({ ...child, initialFocus: () => child.control, onOpenChange(open) {
      callbacks.push(open)
      if (!open && armed && scenario.startsWith('combined')) {
        if (scenario === 'combined-focus') parent.control.focus()
        throw callbackFailure
      }
    } })
    binding.subscribe(() => snapshots.push(binding.getSnapshot().open))
    owner.show(); assertParentOpen()
    child.trigger.focus(); binding.show()
    same(binding.getSnapshot().open, true, 'initial child opens')
    same(child.panel.matches(':popover-open'), true, 'initial child enters top layer')
    same(active(), child.control, 'initial child focus')
    same(records.some(r => r.targets.has(child.trigger) && !r.disconnected), true, 'child owns a live native observer')
    armed = scenario !== 'normal'; let error
    try { if (operation === 'destroy') binding.destroy(); else binding.close() } catch (cause) { error = cause }
    finally { armed = false }
    if (scenario !== 'normal') {
      same(faultCalls, 1, 'child native cleanup boundary reached')
      same(hasFailure(error, failure), true, 'cleanup failure remains visible')
    } else same(error, undefined, 'normal cleanup succeeds')
    if (scenario.startsWith('combined')) same(hasFailure(error, callbackFailure), true, 'close callback failure also remains visible')
    same(binding.getSnapshot().open, false, 'retired child snapshot is closed')
    same(child.panel.matches(':popover-open'), false, 'child native surface closes')
    same(child.panel.hidden, true, 'child surface hidden')
    equal(snapshots, [true, false], 'child publishes one close snapshot')
    equal(callbacks, [true, false], 'child publishes one close callback')
    same(records.every(r => !r.targets.has(child.trigger) || r.disconnected), true, 'child observations released')
    same(records.some(r => r.targets.has(parent.trigger) && !r.disconnected), true, 'parent observations survive')
    assertParentOpen()
    if (operation === 'destroy') {
      equal([attrs(child.trigger), attrs(child.panel)], original, 'caller attributes restored')
      binding.destroy(); binding.show()
      replacement = mountPopover({ ...child, initialFocus: () => child.control })
    } else {
      same(child.trigger.getAttribute('aria-expanded'), 'false', 'child trigger collapsed')
      same(child.trigger.getAttribute('aria-controls'), null, 'obsolete controls reference removed')
      same(active(), scenario === 'combined-focus' ? parent.control : child.trigger, 'child close respects current focus intent')
      replacement = binding
    }
    child.trigger.focus(); replacement.show()
    same(replacement.getSnapshot().open, true, 'child can open again')
    same(child.panel.matches(':popover-open'), true, 'recovered child enters top layer')
    same(active(), child.control, 'recovered child focus')
    // Escape closes only the current child, then the still-usable parent.
    child.control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }))
    same(replacement.getSnapshot().open, false, 'Escape closes child')
    same(active(), child.trigger, 'Escape restores child trigger')
    assertParentOpen()
    child.trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }))
    same(owner.getSnapshot().open, false, 'second Escape closes parent')
    same(parent.panel.matches(':popover-open'), false, 'parent leaves native top layer')
    same(active(), parent.trigger, 'parent restores focus to its trigger')
    replacement.destroy(); owner.destroy()
    same(records.every(r => r.disconnected), true, 'all native observers released')
  } finally {
    armed = false
    replacement?.destroy(); binding?.destroy(); owner?.destroy()
    window.ResizeObserver = Native; outer.remove()
  }
}

for (const mode of ['document', 'open', 'closed']) for (const operation of ['close', 'destroy']) for (const scenario of ['normal', 'observer', 'combined', 'combined-focus']) {
  test('nested popover closes after positioning cleanup failure: ' + mode + '/' + operation + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runNestedCloseCase, { mode, operation, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
