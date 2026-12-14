import { test, expect } from './coverage-fixture.mjs'

test('local link preview does not request page content while opening, updating or copying', async ({ page, context, baseURL }, info) => {
  const origin = new URL(baseURL).origin
  const relative = '/link-network-relative-target?preview=1'
  const localDestination = new URL(relative, origin).href
  const attempts = [], checkpoints = []
  let expectedCheckpoint = null
  await context.route('**/*', async route => {
    const request = route.request(), url = request.url()
    if (url === expectedCheckpoint) {
      expectedCheckpoint = null
      checkpoints.push(url)
      await route.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: 'observed' })
    } else if (new URL(url).origin !== origin || url === localDestination) {
      attempts.push({ url, method: request.method(), type: request.resourceType() })
      await route.abort('blockedbyclient')
    } else await route.continue()
  })
  // A real, locally handled fetch proves that the browser boundary is observed.
  // These checkpoints bound the exercised operations; they impose no timer policy.
  const checkpoint = async name => {
    expectedCheckpoint = 'https://link-network-observer.test/' + name
    const response = await page.evaluate(async url => (await fetch(url, { cache: 'no-store' })).text(), expectedCheckpoint)
    expect(response).toBe('observed')
    expect(expectedCheckpoint).toBeNull()
  }
  const destinations = ['https://preview-target.test/guide', 'http://preview-target.test/updated', relative]
  try {
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(async () => {
      const { mountLink } = await import('/dist/index.js')
      const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
      const writes = []
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { writes.push(text) } } })
      window.linkNetworkProbe = { mountLink, originalClipboard, writes }
    })
    for (const [index, href] of destinations.entries()) {
      await checkpoint('before-open-or-update-' + index)
      const expectedURL = new URL(href, origin).href
      const opened = await page.evaluate(href => {
        const probe = window.linkNetworkProbe
        if (!probe.link) {
          const host = document.createElement('div')
          host.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
          document.body.append(host)
          probe.host = host
          probe.link = probe.mountLink(host, { href, text: 'Guide', preview: true, previewLabels: { preview: 'Preview', copy: 'Copy', copied: 'Copied' } })
        } else probe.link.update({ href })
        // Updating may retain or close the preview. Exercise the accepted address
        // without prescribing that intermediate choice.
        if (!probe.link.open) probe.host.querySelector('button').click()
        const panel = probe.host.querySelector('[role="group"]')
        return { open: probe.link.open, native: panel?.matches(':popover-open'), href: panel?.querySelector('a').href }
      }, href)
      expect(opened).toEqual({ open: true, native: true, href: expectedURL })
      await checkpoint('after-open-or-update-' + index)
      await checkpoint('before-copy-' + index)
      const panel = page.getByRole('group', { name: 'Preview' })
      const writesBeforeCopy = await page.evaluate(() => window.linkNetworkProbe.writes.length)
      await panel.getByRole('button', { name: 'Copy' }).click()
      await expect(panel.getByRole('status')).toHaveText('Copied')
      const writes = await page.evaluate(() => window.linkNetworkProbe.writes)
      expect(writes.length).toBeGreaterThan(writesBeforeCopy)
      expect(writes.at(-1)).toBe(expectedURL)
      await checkpoint('after-copy-' + index)
    }
    await checkpoint('before-close')
    expect(await page.evaluate(() => { const { link } = window.linkNetworkProbe; link.close(); return link.open })).toBe(false)
    await checkpoint('after-close')
    await checkpoint('before-destroy')
    expect(await page.evaluate(() => { const { link, host } = window.linkNetworkProbe; link.destroy(); return host.childElementCount })).toBe(0)
    await checkpoint('after-destroy')
    expect(checkpoints).toHaveLength(16)
    expect(attempts).toEqual([])
  } finally {
    try {
      await page.evaluate(() => {
        const probe = window.linkNetworkProbe
        if (!probe) return
        try { probe.link?.destroy() } finally {
          probe.host?.remove()
          if (probe.originalClipboard) Object.defineProperty(navigator, 'clipboard', probe.originalClipboard)
          else delete navigator.clipboard
          delete window.linkNetworkProbe
        }
      })
    } finally {
      await info.attach('preview-network-observation', { body: JSON.stringify({ attempts, checkpoints }), contentType: 'application/json' })
    }
  }
})
