import { test, expect } from './coverage-fixture.mjs'

async function observePreparation({ mode, rejects }) {
  const { mountLink } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:400px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.palm-ui-link-preview__popup{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;border:1px solid}.palm-ui-link-preview__content{display:block;width:120px}.palm-ui-link-preview__row{display:flex}.palm-ui-link-preview__trigger{display:inline-block}'
  const host = document.createElement('div'), caller = document.createElement('span'), depot = document.createElement('div')
  caller.textContent = 'Keep'; host.append(caller)
  const leading = document.createElement('i'), trailing = document.createElement('i')
  leading.textContent = 'Leading'; trailing.textContent = 'Trailing'; depot.append(leading, trailing)
  tree.append(style, host, depot)
  const oldURL = 'https://preparation.test/old', newURL = 'https://preparation.test/new'
  const link = mountLink(host, { href: oldURL, text: 'Original', preview: true,
    previewLabels: { preview: 'Original preview', copy: 'Original copy' } })
  const trigger = host.querySelector('button')
  const movements = [], changedAttributes = [], observations = []
  const nodes = new MutationObserver(() => {}), attributes = new MutationObserver(() => {})
  let failureReached = false, didThrow = false, thrownDescription = null, recording = true
  try {
    trigger.click()
    const panel = host.querySelector('[role="group"]')
    const initial = { open: link.open, nativeOpen: panel?.matches(':popover-open'), address: panel?.querySelector('a').href }
    const originalAttributes = new Map([
      [link.element, new Map(['href', 'target', 'rel'].map(name => [name, link.element.getAttribute(name)]))],
      [trigger, new Map([['aria-label', trigger.getAttribute('aria-label')]])],
    ])
    nodes.observe(depot, { childList: true })
    attributes.observe(link.element, { attributes: true, attributeOldValue: true, attributeFilter: ['href', 'target', 'rel'] })
    attributes.observe(trigger, { attributes: true, attributeOldValue: true, attributeFilter: ['aria-label'] })
    function collectBeforeCompletion(phase) {
      for (const record of nodes.takeRecords()) {
        for (const node of [...record.removedNodes, ...record.addedNodes]) {
          if (node === leading || node === trailing) movements.push({ phase, node: node === leading ? 'leading' : 'trailing' })
        }
      }
      // Old values reveal a changed-then-restored public attribute. Rewriting
      // an unchanged value is allowed; this is not a blanket mutation ban.
      for (const record of attributes.takeRecords()) {
        const original = originalAttributes.get(record.target).get(record.attributeName)
        if (record.oldValue !== original) changedAttributes.push({ phase, attribute: record.attributeName, previousValue: record.oldValue })
      }
    }
    function inspect(factory) {
      if (!recording) return
      collectBeforeCompletion(factory)
      observations.push({ factory, href: link.element.href,
        text: link.element.querySelector('.palm-ui-link__label').textContent,
        previewLabel: trigger.getAttribute('aria-label'), open: link.open,
        nativeOpen: panel.matches(':popover-open'), address: panel.querySelector('a').href,
        leadingInDepot: leading.parentNode === depot, trailingInDepot: trailing.parentNode === depot })
    }
    const next = { href: newURL, text: 'Replacement', previewLabels: { preview: 'Replacement preview', copy: 'Replacement copy' },
      renderLeading: () => { inspect('leading'); return leading },
      renderTrailing: () => { inspect('trailing'); if (rejects) { failureReached = true; throw new Error('Rejected trailing preparation') } return trailing } }
    try { link.update(next) } catch (error) { didThrow = true; thrownDescription = String(error) }
    if (rejects) collectBeforeCompletion('rejected update returned')
    recording = false
    const final = { href: link.element.href, text: link.element.querySelector('.palm-ui-link__label').textContent,
      leadingInDepot: leading.parentNode === depot, trailingInDepot: trailing.parentNode === depot,
      leadingInLink: link.element.contains(leading), trailingInLink: link.element.contains(trailing),
      open: link.open, callerPreserved: host.contains(caller) }
    nodes.disconnect(); attributes.disconnect()
    // Both branches must remain usable after the preparation attempt.
    if (rejects) link.update({ ...next, renderTrailing: () => trailing })
    if (!link.open) trigger.click()
    const recovered = { open: link.open, nativeOpen: host.querySelector('[role="group"]')?.matches(':popover-open'),
      address: host.querySelector('[role="group"] a')?.href,
      leadingInLink: link.element.contains(leading), trailingInLink: link.element.contains(trailing) }
    link.destroy()
    return { initial, observations, movements, changedAttributes, failureReached, didThrow, thrownDescription,
      final, recovered, callerOnlyAfterDestroy: host.children.length === 1 && host.firstElementChild === caller }
  } finally { nodes.disconnect(); attributes.disconnect(); link.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const rejects of [false, true]) {
  test('link prepares current factories before observable adoption: ' + mode + '/' + (rejects ? 'reject' : 'accept'), async ({ page }, info) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    const result = await page.evaluate(observePreparation, { mode, rejects })
    await info.attach('preparation-observations', { body: JSON.stringify(result, null, 2), contentType: 'application/json' })
    expect(result.initial).toEqual({ open: true, nativeOpen: true, address: 'https://preparation.test/old' })
    expect(result.movements, 'returned caller nodes must not move before required preparation completes').toEqual([])
    expect(result.changedAttributes, 'the pending configuration must not be applied then rolled back during preparation').toEqual([])
    const observedFactories = new Set(result.observations.map(value => value.factory))
    expect([...observedFactories].every(value => value === 'leading' || value === 'trailing')).toBe(true)
    if (rejects) expect(observedFactories.has('trailing')).toBe(true)
    else expect(observedFactories).toEqual(new Set(['leading', 'trailing']))
    for (const { factory, ...observation } of result.observations) {
      expect(observation, 'committed state visible to ' + factory + ' factory').toEqual({
        href: 'https://preparation.test/old', text: 'Original', previewLabel: 'Original preview', open: true,
        nativeOpen: true, address: 'https://preparation.test/old', leadingInDepot: true, trailingInDepot: true,
      })
    }
    expect(result.didThrow, result.thrownDescription ?? 'update returned').toBe(rejects)
    expect(result.failureReached).toBe(rejects)
    const { open, ...final } = result.final
    expect(final).toEqual(rejects ? {
      href: 'https://preparation.test/old', text: 'Original', leadingInDepot: true, trailingInDepot: true,
      leadingInLink: false, trailingInLink: false, callerPreserved: true,
    } : {
      href: 'https://preparation.test/new', text: 'Replacement', leadingInDepot: false, trailingInDepot: false,
      leadingInLink: true, trailingInLink: true, callerPreserved: true,
    })
    if (rejects) expect(open).toBe(true)
    expect(result.recovered).toEqual({ open: true, nativeOpen: true, address: 'https://preparation.test/new', leadingInLink: true, trailingInLink: true })
    expect(result.callerOnlyAfterDestroy).toBe(true)
    expect(errors).toEqual([])
  })
}
