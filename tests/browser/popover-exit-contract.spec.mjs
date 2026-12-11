import { test } from './coverage-fixture.mjs'

async function runExitCase({ mode, scenario }) {
  const { mountPopover } = await import('/dist/index.js')
  const outer = document.createElement('section')
  outer.style.cssText = 'position:fixed;left:40px;top:80px;width:300px'
  document.body.append(outer)
  const tree = mode === 'document' ? outer : outer.attachShadow({ mode })
  const style = document.createElement('style')
  // Control actual CSS animations through the native Animation interface.
  // An unrelated paused animation must not delay retirement of the surface.
  style.textContent = '@keyframes palm-ui-popover-native-leave{from{opacity:1}to{opacity:0}} @keyframes caller-motion{from{outline-width:0}to{outline-width:1px}} [data-palm-popup-closing]:popover-open{animation:palm-ui-popover-native-leave 60s linear both paused,caller-motion 60s linear both paused} .panel{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}[hidden]{display:none!important}'
  const root = document.createElement('div'), trigger = document.createElement('button'), panel = document.createElement('div'), content = document.createElement('div')
  trigger.textContent = 'Open'; panel.className = 'panel'; panel.setAttribute('role', 'group')
  content.style.cssText = 'width:120px;height:40px'; content.textContent = 'Content'
  panel.append(content); root.append(trigger, panel); tree.append(style, root)
  const same = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const equal = (actual, expected, message) => same(JSON.stringify(actual), JSON.stringify(expected), message)
  const attributes = element => [...element.attributes].map(a => [a.name, a.value]).sort((a, b) => a[0].localeCompare(b[0]))
  const original = [attributes(trigger), attributes(panel)]
  const events = [], snapshots = [], elements = { root, trigger, panel, content }
  const binding = mountPopover({ ...elements, onOpenChange: open => events.push(open) })
  const stop = binding.subscribe(() => snapshots.push(binding.getSnapshot().open))
  let replacement
  const flush = async () => { await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))) }
  function opened(owner = binding) {
    same(owner.getSnapshot().open, true, 'logical state open')
    same(panel.matches(':popover-open'), true, 'native surface open')
    same(panel.hidden, false, 'open panel not hidden')
    same(panel.inert, false, 'open panel not inert')
    same(panel.hasAttribute('data-palm-popup-closing'), false, 'open panel has no obsolete exit marker')
    same(trigger.getAttribute('aria-expanded'), 'true', 'trigger expanded')
    same(trigger.getAttribute('aria-controls'), panel.id, 'trigger references actual panel')
  }
  function closed() {
    same(binding.getSnapshot().open, false, 'logical state closed')
    same(panel.matches(':popover-open'), false, 'native surface closed')
    same(panel.hidden, true, 'closed panel hidden')
    same(panel.inert, false, 'temporary inert attribute restored')
    same(panel.hasAttribute('data-palm-popup-closing'), false, 'exit marker restored')
    same(trigger.getAttribute('aria-expanded'), 'false', 'trigger collapsed')
    same(trigger.getAttribute('aria-controls'), null, 'closed trigger has no controls reference')
  }
  function animation() {
    const animations = panel.getAnimations(), exit = animations.find(a => a.animationName === 'palm-ui-popover-native-leave')
    const unrelated = animations.find(a => a.animationName === 'caller-motion')
    same(Boolean(exit && unrelated), true, 'both actual CSS animations acquired')
    return exit
  }
  try {
    binding.show(); opened()
    binding.close(false)
    same(binding.getSnapshot().open, false, 'logical close is synchronous')
    same(panel.matches(':popover-open'), true, 'leaving panel stays in native top layer')
    same(panel.hidden, false, 'leaving panel remains rendered')
    same(panel.inert, true, 'leaving panel inert')
    same(panel.hasAttribute('data-palm-popup-closing'), true, 'exit marker present')
    equal(events, [true, false], 'initial close publishes exactly once')
    const exit = animation(), done = exit.finished.catch(() => {})
    let entered = 0
    if (scenario.startsWith('handoff')) panel.addEventListener('beforetoggle', event => {
      if (event.newState !== 'closed') return
      entered++; binding.show()
      if (scenario === 'handoff-close') binding.close(false)
      if (scenario === 'handoff-disable') binding.update({ disabled: true })
      if (scenario === 'handoff-destroy') binding.destroy()
    }, { once: true })
    let secondExit, secondDone
    if (scenario === 'reclose') {
      binding.show(); opened(); binding.close(false)
      secondExit = animation(); secondDone = secondExit.finished.catch(() => {})
    } else if (scenario === 'reopen') { binding.show(); opened() }
    else if (scenario === 'destroy') binding.destroy()
    else if (scenario === 'cancel') exit.cancel()
    else exit.finish()
    await done; await flush()
    if (scenario.startsWith('handoff')) same(entered, 1, 'native closing callback actually ran')
    if (scenario === 'reclose') {
      same(binding.getSnapshot().open, false, 'second logical close remains committed')
      same(panel.matches(':popover-open'), true, 'obsolete exit cannot retire the new leaving surface')
      same(panel.inert, true, 'new exit keeps its inert ownership')
      same(panel.getAnimations().includes(secondExit), true, 'new exit animation remains active')
      secondExit.finish(); await secondDone; await flush(); closed()
      equal(events, [true, false, true, false], 'each close publishes once')
      equal(snapshots, events, 'snapshot and callback transitions agree')
    } else if (scenario === 'reopen' || scenario === 'handoff-reopen') {
      opened(); equal(events, [true, false, true], 'replacement opening published once')
      equal(snapshots, events, 'snapshot and callback transitions agree')
      binding.close(false); const finalExit = animation(), finalDone = finalExit.finished.catch(() => {})
      finalExit.finish(); await finalDone; await flush(); closed()
      equal(events, [true, false, true, false], 'next close remains usable')
    } else if (scenario === 'destroy' || scenario === 'handoff-destroy') {
      same(binding.getSnapshot().open, false, 'retired snapshot remains closed')
      equal([attributes(trigger), attributes(panel)], original, 'destroy restores caller markup exactly')
      equal(events, [true, false], 'destroy cancels pending reopening')
      replacement = mountPopover(elements); replacement.show(); opened(replacement)
      await flush(); opened(replacement)
    } else {
      closed(); equal(events, [true, false], 'no obsolete open publication')
      equal(snapshots, events, 'snapshot and callback transitions agree')
      binding.update({ disabled: false }); binding.show(); opened()
    }
  } finally { stop(); binding.destroy(); replacement?.destroy(); outer.remove() }
}

for (const mode of ['document', 'open', 'closed']) for (const scenario of ['finish', 'cancel', 'reopen', 'reclose', 'destroy', 'handoff-reopen', 'handoff-close', 'handoff-disable', 'handoff-destroy']) {
  test('popover exit animation ownership: ' + mode + '/' + scenario, async ({ page }) => {
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/tests/browser/positioner-zoom.html')
    await page.evaluate(runExitCase, { mode, scenario })
    if (errors.length) throw new Error(errors.join('\n'))
  })
}
