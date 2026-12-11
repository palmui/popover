import { test } from './coverage-fixture.mjs'

async function runFactoryCase({ mode, scenario }) {
  const { mountLink } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:400px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  style.textContent = '.palm-ui-link-preview__popup{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;border:1px solid}.palm-ui-link-preview__content{display:block;width:120px}.palm-ui-link-preview__row{display:flex}.palm-ui-link-preview__trigger{display:inline-block}'
  const host = document.createElement('div'), caller = document.createElement('span')
  caller.textContent = 'Keep'; host.append(caller); tree.append(style, host)
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const icon = text => { const node = document.createElement('i'); node.textContent = text; return node }
  const leading = icon('Original leading'), trailing = icon('Original trailing')
  const failure = new Error('consumer icon factory failed')
  const oldURL = 'https://example.test/old', newURL = 'https://example.test/new'
  const events = []
  const original = { href: oldURL, text: 'Original', preview: true, target: '_blank', rel: 'nofollow',
    renderLeading: () => leading, renderTrailing: () => trailing,
    previewLabels: { preview: 'Original preview', copy: 'Original copy' }, onClick: event => { event.preventDefault(); events.push('original') } }
  let link, calls = 0
  const anchorClick = () => link.element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  function state({ href, text, first, last, label, open }) {
    const anchor = link.element, trigger = host.querySelector('button')
    same(host.firstElementChild, caller, 'caller markup retained')
    same(host.children.length, open ? 4 : 3, 'only current link, trigger and optional preview remain')
    same(anchor.href, href, 'committed href')
    same(anchor.querySelector('.palm-ui-link__label').textContent, text, 'committed text')
    same(anchor.querySelector('.palm-ui-link__icon--leading')?.firstElementChild, first, 'committed leading node')
    same(anchor.querySelector('.palm-ui-link__icon--trailing')?.firstElementChild, last, 'committed trailing node')
    same(anchor.target, '_blank', 'committed target')
    same(anchor.rel, 'nofollow noopener', 'committed relation')
    same(anchor.dataset.variant, 'accent', 'committed variant')
    same(trigger.getAttribute('aria-label'), label, 'committed trigger label')
    same(trigger.getAttribute('aria-expanded'), String(open), 'expanded state')
    same(link.open, open, 'public preview state')
    const panel = host.querySelector('[role="group"]')
    if (open) {
      same(panel.matches(':popover-open'), true, 'native preview is open')
      same(panel.querySelector('a').href, href, 'preview address matches committed href')
      same(trigger.getAttribute('aria-controls'), panel.id, 'trigger references actual preview')
    } else same(panel, null, 'closed preview absent')
  }
  const oldState = { href: oldURL, text: 'Original', first: leading, last: trailing, label: 'Original preview', open: true }
  try {
    if (scenario === 'mount') {
      let error
      try { mountLink(host, { ...original, renderTrailing: () => { calls++; throw failure } }) } catch (cause) { error = cause }
      same(error, failure, 'initial factory failure propagates')
      same(calls, 1, 'failing factory actually ran')
      same(host.children.length, 1, 'failed mount leaves only caller content')
    }
    link = mountLink(host, original)
    host.querySelector('button').click(); state(oldState)
    if (scenario === 'mount') return
    const originalPanel = host.querySelector('[role="group"]')
    const freshLeading = icon('Fresh leading'), freshTrailing = icon('Fresh trailing')
    const replacement = { ...original, variant: 'accent', href: newURL, text: 'Replacement', renderLeading: () => freshLeading, renderTrailing: () => freshTrailing,
      previewLabels: { preview: 'Replacement preview', copy: 'Replacement copy' }, onClick: event => { event.preventDefault(); events.push('replacement') } }
    const fail = () => { calls++; throw failure }
    const rejected = { href: newURL, text: 'Rejected', target: '_self', rel: 'opener', variant: 'neutral',
      previewLabels: { preview: 'Rejected preview', copy: 'Rejected copy' }, onClick: event => { event.preventDefault(); events.push('rejected') } }
    if (scenario === 'leading') rejected.renderLeading = fail
    else if (scenario === 'trailing') { rejected.renderLeading = () => leading; rejected.renderTrailing = fail }
    else if (scenario === 'same-url') { rejected.href = oldURL; rejected.renderTrailing = fail }
    else if (scenario === 'nested') rejected.renderLeading = () => { link.update(replacement); return fail() }
    else throw new Error('Unknown factory scenario: ' + scenario)
    let error
    try { link.update(rejected) } catch (cause) { error = cause }
    same(error, failure, 'factory failure propagates to update caller')
    same(calls, 1, 'failing factory actually ran')
    if (scenario === 'nested') {
      const current = { href: newURL, text: 'Replacement', first: freshLeading, last: freshTrailing, label: 'Replacement preview', open: false }
      state(current)
      anchorClick(); equal(events, ['replacement'], 'newer accepted callback retained')
      link.update({ text: 'Later edit' }); state({ ...current, text: 'Later edit' })
      return
    }
    state(oldState)
    same(host.querySelector('[role="group"]'), originalPanel, 'failed update does not close committed preview')
    anchorClick(); equal(events, ['original'], 'previously accepted callback retained')
    link.update({ text: 'Later edit' }); state({ ...oldState, text: 'Later edit', open: false })
    link.update(replacement); state({ href: newURL, text: 'Replacement', first: freshLeading, last: freshTrailing, label: 'Replacement preview', open: false })
    host.querySelector('button').click(); same(link.open, true, 'later accepted preview opens')
    same(host.querySelector('[role="group"] a').href, newURL, 'later accepted preview address')
  } finally { link?.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['mount', 'leading', 'trailing', 'same-url', 'nested']) {
  test('link icon factory failure: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runFactoryCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
