// These fixtures associate exactly one tooltip and may also retain caller hints.
// Description ordering is checked separately where the test requires it.
export function describedTooltip(anchor) {
  const root = anchor.getRootNode()
  const ids = (anchor.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
  const tooltips = [...new Set(ids.map(id => root.getElementById(id)))]
    .filter(node => node?.getAttribute('role') === 'tooltip')
  if (tooltips.length !== 1) throw new Error('Expected one associated tooltip, found ' + tooltips.length)
  return tooltips[0]
}
