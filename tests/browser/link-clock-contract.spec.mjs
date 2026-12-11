import { test, expect } from './coverage-fixture.mjs'

async function installClockProbe(mode) {
  const { mountLink } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.palm-ui-link-preview__popup{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;border:1px solid}.palm-ui-link-preview__content{display:block;width:120px}.palm-ui-link-preview__row{display:flex}.palm-ui-link-preview__trigger{display:inline-block}'
  const host = document.createElement('div'), caller = document.createElement('span')
  caller.textContent = 'Keep'; host.append(caller); tree.append(style, host)
  const link = mountLink(host, { href: 'https://example.test/old', text: 'Original', preview: true })
  const anchor = link.element, trigger = () => host.querySelector('button'), panel = () => host.querySelector('[role="group"]')
  const pointer = (target, type, pointerType = 'mouse') => target.dispatchEvent(new PointerEvent(type, { pointerType }))
  // Count actual timer acquisitions and releases at the platform boundary.
  // The clock controls elapsed time; it does not replace link behavior.
  const request = window.setTimeout, cancel = window.clearTimeout, pending = new Set()
  window.setTimeout = function (callback, delay, ...args) {
    const id = request.call(this, (...values) => { pending.delete(id); callback(...values) }, delay, ...args)
    pending.add(id); return id
  }
  window.clearTimeout = function (id) { pending.delete(id); return cancel.call(this, id) }
  window.linkClockProbe = {
    enter() { pointer(anchor, 'pointerenter') }, leave() { pointer(anchor, 'pointerleave') },
    touch() { pointer(anchor, 'pointerenter', 'touch') },
    enterPanel() { pointer(panel(), 'pointerenter') }, leavePanel() { pointer(panel(), 'pointerleave') },
    pin() { trigger().click() }, close() { link.close() }, destroy() { link.destroy() },
    replace() { link.update({ href: 'https://example.test/new' }) },
    disable() { link.update({ preview: false }) }, enable() { link.update({ preview: true }) },
    text() { link.update({ text: 'Changed' }) },
    read() {
      const p = panel(), t = trigger()
      return { open: link.open, native: Boolean(p?.matches(':popover-open')), panel: Boolean(p),
        href: p?.querySelector('a')?.href ?? null, aria: t?.getAttribute('aria-expanded') ?? null,
        linkage: p ? t?.getAttribute('aria-controls') === p.id : !t?.hasAttribute('aria-controls'),
        pending: pending.size, anchor: anchor.isConnected, caller: host.firstElementChild === caller, children: host.children.length }
    },
    cleanup() { try { link.destroy() } finally { window.setTimeout = request; window.clearTimeout = cancel; outer.remove(); delete window.linkClockProbe } },
  }
}

const closed = { open: false, native: false, panel: false, href: null, aria: 'false', linkage: true, anchor: true, caller: true, children: 3 }
const opened = href => ({ open: true, native: true, panel: true, href, aria: 'true', linkage: true, anchor: true, caller: true, children: 4 })
const old = opened('https://example.test/old'), updated = opened('https://example.test/new')
const cases = {
  delay: [['enter'], ['read', { ...closed, pending: 1 }], ['advance', 179], ['read', closed], ['advance', 1], ['read', { ...old, pending: 0 }],
    ['leave'], ['advance', 239], ['read', old], ['advance', 1], ['read', { ...closed, pending: 0 }]],
  transfer: [['enter'], ['advance', 180], ['read', old], ['leave'], ['advance', 120], ['enterPanel'], ['advance', 240], ['read', { ...old, pending: 0 }],
    ['leavePanel'], ['advance', 240], ['read', closed]],
  replacement: [['enter'], ['advance', 90], ['replace'], ['read', { ...closed, pending: 0 }], ['advance', 300], ['read', closed],
    ['enter'], ['advance', 180], ['read', updated], ['close'], ['read', closed]],
  disable: [['enter'], ['advance', 90], ['disable'], ['read', { ...closed, aria: null, children: 2, pending: 0 }], ['advance', 300], ['read', { open: false, panel: false }],
    ['enable'], ['enter'], ['advance', 180], ['read', old]],
  'cancel-open': [['enter'], ['advance', 90], ['leave'], ['read', { ...closed, pending: 0 }], ['advance', 300], ['read', closed],
    ['enter'], ['advance', 90], ['text'], ['advance', 90], ['read', old]],
  pinned: [['pin'], ['read', old], ['leave'], ['advance', 500], ['read', { ...old, pending: 0 }], ['pin'], ['read', closed]],
  'destroy-open': [['enter'], ['advance', 90], ['destroy'], ['read', { ...closed, aria: null, anchor: false, children: 1, pending: 0 }],
    ['advance', 500], ['read', { ...closed, aria: null, anchor: false, children: 1, pending: 0 }]],
  'destroy-close': [['enter'], ['advance', 180], ['read', old], ['leave'], ['read', { ...old, pending: 1 }], ['destroy'], ['read', { ...closed, aria: null, anchor: false, children: 1, pending: 0 }],
    ['advance', 500], ['read', { ...closed, aria: null, anchor: false, children: 1, pending: 0 }]],
  touch: [['touch'], ['advance', 500], ['read', { ...closed, pending: 0 }], ['enter'], ['advance', 180], ['read', old]],
}

for (const mode of ['document', 'open', 'closed']) for (const [name, steps] of Object.entries(cases)) {
  test('link preview clock: ' + mode + '/' + name, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
    await page.clock.pauseAt(new Date('2025-01-02T00:00:00Z'))
    await page.evaluate(installClockProbe, mode)
    try {
      for (const [operation, expected] of steps) {
        if (operation === 'advance') await page.clock.runFor(expected)
        else if (operation === 'read') expect(await page.evaluate(() => window.linkClockProbe.read())).toMatchObject(expected)
        else await page.evaluate(operation => window.linkClockProbe[operation](), operation)
      }
      expect(errors).toEqual([])
    } finally { await page.evaluate(() => window.linkClockProbe.cleanup()) }
  })
}
