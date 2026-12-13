import { test, expect } from './coverage-fixture.mjs'

async function installDetachProbe({ mode, scenario }) {
  const { mountTooltip } = await import('/dist/index.js')
  const { describedTooltip } = await import('/tests/browser/tooltip-dom.mjs')
  const outer = document.createElement('section')
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.palm-ui-tooltip{position:fixed;inset:auto;margin:0;padding:4px;box-sizing:border-box;visibility:hidden}.palm-ui-tooltip[hidden]{display:none!important}.palm-ui-tooltip__content{display:block}'
  const anchor = document.createElement('button'), hint = document.createElement('span')
  anchor.style.cssText = 'position:fixed;left:40px;top:80px;width:100px;height:40px'
  anchor.textContent = 'Save'; hint.id = 'detach-hint'; hint.textContent = 'Caller hint'
  anchor.setAttribute('aria-describedby', hint.id)
  tree.append(anchor, hint); (mode === 'document' ? document.head : tree).append(style)
  const options = { text: 'Save changes', openDelay: scenario === 'pending' ? 200 : 0, closeDelay: 0 }
  const binding = mountTooltip(anchor, options)
  const popup = describedTooltip(anchor)
  const id = popup.id
  let enters = 0
  anchor.addEventListener('pointerenter', () => { enters++ })
  window.tooltipDetachProbe = {
    read() { return { open: popup.matches(':popover-open'), hidden: popup.hidden,
      visible: popup.isConnected && !popup.hidden && getComputedStyle(popup).visibility === 'visible',
      hover: anchor.matches(':hover'), connected: anchor.isConnected, enters,
      description: anchor.getAttribute('aria-describedby'), expectedDescription: hint.id + ' ' + id,
      popupConnected: popup.isConnected } },
    remove() { anchor.remove() },
    restore() { anchor.style.left = '400px'; tree.append(anchor); binding.update(options) },
    dispose() { binding.dispose() },
    cleanup() { try { binding.dispose() } finally { outer.remove(); style.remove(); delete window.tooltipDetachProbe } },
  }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['open', 'pending']) {
  test('tooltip does not restore obsolete hover after anchor detachment: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    if (scenario === 'pending') {
      await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
      await page.clock.pauseAt(new Date('2025-01-02T00:00:00Z'))
    }
    await page.evaluate(installDetachProbe, { mode, scenario })
    const read = () => page.evaluate(() => window.tooltipDetachProbe.read())
    try {
      await page.mouse.move(70, 100)
      await expect.poll(read).toMatchObject({ hover: true, connected: true, enters: 1, open: scenario === 'open' })
      await page.evaluate(() => window.tooltipDetachProbe.remove())
      if (scenario === 'pending') await page.clock.runFor(200)
      await expect.poll(read).toMatchObject({ open: false, hidden: true, visible: false, connected: false })
      await page.evaluate(() => window.tooltipDetachProbe.restore())
      if (scenario === 'pending') await page.clock.runFor(200)
      expect(await read()).toMatchObject({ open: false, hidden: true, visible: false, hover: false, connected: true, enters: 1 })
      // A real new pointer engagement must still open the same binding.
      await page.mouse.move(430, 100)
      await expect.poll(read).toMatchObject({ hover: true, enters: 2 })
      if (scenario === 'pending') await page.clock.runFor(200)
      await expect.poll(read).toMatchObject({ open: true, hidden: false, visible: true })
      const state = await read(); expect(state.description).toBe(state.expectedDescription)
      await page.mouse.move(10, 10)
      await expect.poll(read).toMatchObject({ open: false, hidden: true, visible: false })
      await page.evaluate(() => window.tooltipDetachProbe.dispose())
      expect(await read()).toMatchObject({ popupConnected: false, description: 'detach-hint', connected: true })
      expect(errors).toEqual([])
    } finally { await page.evaluate(() => window.tooltipDetachProbe.cleanup()) }
  })
}
