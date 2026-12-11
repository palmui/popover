import { test } from './coverage-fixture.mjs'

async function runStyleCase({ mode, originalStyle }) {
  const { mountPopover } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.panel{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}[hidden]{display:none!important}'
  const root = document.createElement('div'), trigger = document.createElement('button'), panel = document.createElement('div'), content = document.createElement('div')
  trigger.textContent = 'Open'; panel.className = 'panel'; panel.hidden = true
  if (originalStyle !== null) panel.setAttribute('style', originalStyle)
  content.style.cssText = 'width:120px;height:40px'; content.textContent = 'Content'
  panel.append(content); root.append(trigger, panel); tree.append(style, root)
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const elements = { root, trigger, panel, content }
  let owner
  try {
    same(panel.getAttribute('style'), originalStyle, 'caller initial style attribute')
    const attributes = element => [...element.attributes].map(a => [a.name, a.value]).sort((a, b) => a[0].localeCompare(b[0]))
    const before = JSON.stringify(attributes(panel))
    // Exercise both destruction directly from an open state and from a
    // previously closed state, without reading the serialized style in between.
    for (const closeFirst of [false, true]) {
      owner = mountPopover(elements); owner.show()
      same(owner.getSnapshot().open, true, 'popover opens')
      same(panel.matches(':popover-open'), true, 'native surface is open')
      same(panel.style.visibility, 'visible', 'positioner changed inline style')
      same(panel.style.getPropertyValue('--palm-anchored-content-max-height') !== '', true, 'positioner owns inline geometry')
      if (closeFirst) owner.close(false)
      owner.destroy()
      same(panel.getAttribute('style'), originalStyle, 'original style serialization restored exactly')
      same(panel.hasAttribute('style'), originalStyle !== null, 'absent and explicitly empty style remain distinct')
      same(JSON.stringify(attributes(panel)), before, 'caller attributes restored without extra attributes')
      same(panel.children.length, 1, 'measurement nodes removed')
      same(panel.firstElementChild, content, 'caller content identity preserved')
      same(panel.matches(':popover-open'), false, 'retired native surface closed')
      owner = undefined
    }
  } finally { owner?.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const [name, originalStyle] of [['absent', null], ['empty', ''], ['authored', 'color: red; --palm-anchored-content-max-width: 123px !important;']]) {
  test('popover preserves caller style attribute: ' + mode + '/' + name, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runStyleCase, { mode, originalStyle })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
