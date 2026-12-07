# Palm UI Popover

Independent geometry, popup observation, native popover and tooltip bindings. No Vue or React dependency. Import `@palmui/tokens/palm.css`, `@palmui/styles/index.css` (when using its button classes), and `@palmui/popover/styles.css`. Individual styles are available separately.

`anchoredPosition` and `tooltipPosition` compute viewport geometry. `observeAnchoredPosition` observes an already shown caller-owned panel and reports position, without rendering its markup. `mountPopover({root,trigger,panel,content})` enhances native markup, handling trigger activation, Escape, outside dismissal, initial/return focus and cleanup; provide accessible labels and your own content. `mountTooltip(element, options)` owns its plain-text tooltip, preserves existing aria-describedby IDs and releases resources on dispose. The dropdown-menu stylesheet is shared; a full independent menu controller is a follow-up extraction.

Build using a pinned @palmui/core and @palmui/tokens tarball before npm publication. Run npm test and npm run test:browser after installing Chromium.
