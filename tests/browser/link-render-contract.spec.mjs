import { test } from './coverage-fixture.mjs'

async function runRenderCase({ mode, scenario }) {
  const { mountLink } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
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
  const oldURL = 'https://example.test/old', newURL = 'https://example.test/new'
  const oldOptions = { href: oldURL, text: 'Original', preview: true, previewLabels: { preview: 'Original preview', copy: 'Original copy' } }
  let freshLeading = icon('New leading'), freshTrailing = icon('New trailing')
  let factoryCalls = 0, acceptedCalls = 0
  const freshOptions = { href: newURL, text: 'Newest', preview: true, external: true, target: '_blank', rel: 'opener nofollow', variant: 'neutral', underline: 'hover', underlineStyle: 'dashed',
    previewLabels: { preview: 'New preview', copy: 'New copy' }, renderLeading: () => { factoryCalls++; return freshLeading }, renderTrailing: () => { factoryCalls++; return freshTrailing } }
  const owner = mountLink(host, oldOptions)
  let replacement, calls = 0
  const retiredAnchor = owner.element, retiredTrigger = host.querySelector('button')
  const nested = scenario.endsWith('-update')
  const stage = scenario.split('-')[0]
  function handoff() {
    calls++
    if (nested) {
      owner.update(freshOptions)
      if (stage !== 'close') acceptedCalls = factoryCalls
    } else { owner.destroy(); replacement = mountLink(host, freshOptions) }
  }
  function makeStale() {
    handoff(); return nested ? (stage === 'leading' ? freshLeading : freshTrailing) : icon('Stale icon')
  }
  function currentState(binding) {
    const anchor = binding.element, trigger = host.querySelector('button')
    same(host.firstElementChild, caller, 'caller markup retained')
    same(host.children.length, 3, 'one anchor and one preview trigger')
    same(anchor.isConnected, true, 'current anchor remains connected')
    same(anchor.href, newURL, 'latest URL')
    same(anchor.target, '_blank', 'latest target')
    same(anchor.rel, 'nofollow noopener', 'latest isolated link relation')
    equal([anchor.dataset.variant, anchor.dataset.underline, anchor.dataset.underlineStyle], ['neutral', 'hover', 'dashed'], 'latest presentation options')
    same(anchor.querySelector('.palm-ui-link__label').textContent, 'Newest', 'latest text')
    same(anchor.querySelector('.palm-ui-link__icon--leading')?.firstElementChild, freshLeading, 'latest leading icon identity')
    same(anchor.querySelector('.palm-ui-link__icon--trailing')?.firstElementChild, freshTrailing, 'latest trailing icon identity')
    same(trigger.getAttribute('aria-label'), 'New preview', 'latest accessible trigger label')
    same(trigger.getAttribute('aria-expanded'), 'false', 'preview is closed after URL replacement')
    same(binding.open, false, 'public preview state closed')
    same(host.querySelector('[role="group"]'), null, 'obsolete preview removed')
    return trigger
  }
  try {
    retiredTrigger.click(); same(owner.open, true, 'initial preview opens')
    const oldPanel = host.querySelector('[role="group"]')
    same(oldPanel.querySelector('a').href, oldURL, 'initial preview address')
    const stale = { text: 'Stale', previewLabels: { preview: 'Stale preview', copy: 'Stale copy' } }
    if (stage === 'leading') stale.renderLeading = makeStale
    else if (stage === 'trailing') { stale.renderLeading = () => icon('Stale leading'); stale.renderTrailing = makeStale }
    else if (stage === 'connect') {
      const tag = 'palm-link-render-contract-probe'
      customElements.define(tag, class extends HTMLElement { connectedCallback() { handoff() } })
      stale.renderLeading = () => document.createElement(tag)
    } else if (stage === 'moveleading' || stage === 'movetrailing') {
      const tag = 'palm-link-render-contract-move'
      customElements.define(tag, class extends HTMLElement { disconnectedCallback() { handoff() } })
      const node = document.createElement(tag), depot = document.createElement('div')
      tree.append(depot); depot.append(node)
      stale[stage === 'moveleading' ? 'renderLeading' : 'renderTrailing'] = () => node
    } else if (stage === 'close') {
      if (nested) {
        const tag = 'palm-link-render-contract-close-icon'
        const supplied = new WeakMap(), connected = new Set()
        // Native callback requests may settle after the callback returns.
        // Preparation must finish before its returned nodes are connected.
        // Keep the first committed identities/count so a later stale replay
        // cannot redefine the expected result.
        customElements.define(tag, class extends HTMLElement {
          connectedCallback() {
            const side = supplied.get(this)
            if (!side) return
            if (acceptedCalls === 0) acceptedCalls = factoryCalls
            if (connected.has(side)) return
            connected.add(side)
            if (side === 'leading') freshLeading = this
            else freshTrailing = this
          }
        })
        const provide = side => {
          factoryCalls++
          const node = document.createElement(tag)
          node.textContent = side === 'leading' ? 'New leading' : 'New trailing'
          supplied.set(node, side)
          return node
        }
        freshOptions.renderLeading = () => provide('leading')
        freshOptions.renderTrailing = () => provide('trailing')
      }
      oldPanel.addEventListener('beforetoggle', event => { if (event.newState === 'closed') handoff() }, { once: true })
      stale.href = 'https://example.test/stale'
    } else throw new Error('Unknown render scenario: ' + scenario)
    owner.update(stale)
    same(calls, 1, 'application handoff actually ran')
    if (nested) {
      same(acceptedCalls > 0, true, 'newer render invoked consumer factories')
      same(factoryCalls, acceptedCalls, 'superseded render must not invoke newer factories again')
    }
    const current = nested ? owner : replacement
    if (!nested) {
      same(retiredAnchor.isConnected, false, 'retired anchor stays detached')
      same(retiredTrigger.isConnected, false, 'retired trigger stays detached')
      same(owner.open, false, 'retired preview closed')
      owner.update({ text: 'Obsolete' }); owner.destroy()
    }
    const trigger = currentState(current)
    trigger.click(); same(current.open, true, 'latest preview opens')
    const panel = host.querySelector('[role="group"]')
    same(panel.matches(':popover-open'), true, 'latest native preview opens')
    same(panel.querySelector('a').href, newURL, 'latest preview address')
    same(panel.getAttribute('aria-label'), 'New preview', 'latest accessible popup label')
    same(panel.querySelector('button').getAttribute('aria-label'), 'New copy', 'latest copy label')
    same(trigger.getAttribute('aria-controls'), panel.id, 'trigger references actual preview')
    current.close(); current.destroy(); same(host.children.length, 1, 'only caller markup remains')
    same(host.firstElementChild, caller, 'caller content identity preserved')
  } finally { owner.destroy(); replacement?.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['leading-update', 'trailing-update', 'connect-update', 'leading-destroy', 'trailing-destroy', 'connect-destroy', 'close-destroy', 'moveleading-update', 'movetrailing-update', 'close-update']) {
  test('link render ownership: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runRenderCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
