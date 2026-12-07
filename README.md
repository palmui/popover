# Palm UI Popover

Independent geometry, popup observation, native popover and tooltip bindings. No Vue or React dependency. Import `@palmui/tokens/palm.css`, `@palmui/styles/index.css` (when using its button classes), and `@palmui/popover/styles.css`. Individual styles are available separately.

`anchoredPosition` and `tooltipPosition` compute viewport geometry. `observeAnchoredPosition` observes an already shown caller-owned panel and reports position, without rendering its markup. `mountPopover({root,trigger,panel,content})` enhances native markup, handling trigger activation, Escape, outside dismissal, initial/return focus and cleanup; provide accessible labels and your own content. `mountTooltip(element, options)` owns its plain-text tooltip, preserves existing aria-describedby IDs and releases resources on dispose. `mountDropdownMenu(host, options)` creates a native menu panel with multiple trigger bindings, optional context activation, accessible item/group roles, keyboard navigation and focus restoration. Bind each trigger with `bindTrigger(trigger, { context, contextOnly })`; its cleanup restores attributes. Labels and shortcuts are plain text. The Vue renderer shares `nextMenuIndex`, `menuItems` and `focusMenuItem` without duplicating markup.

Build using a pinned @palmui/core and @palmui/tokens tarball before npm publication. Run npm test and npm run test:browser after installing Chromium.

### Link with address preview

`mountLink(host, options)` renders a native anchor with optional local HTTP(S) address preview. The returned binding supports silent `update`, `close` and idempotent `destroy`. Preview never fetches a remote page. `resolveLinkRel` isolates new tabs and `resolveLinkPreviewAddress` resolves only HTTP(S) addresses. Load `@palmui/styles/link.css` and `@palmui/popover/link-preview.css` with tokens.
