# Palm UI Popover

Framework-independent popovers, dropdown menus, tooltips and link previews. Use native DOM bindings or standalone positioning, focus and menu navigation helpers.

## Setup

Source-package documentation for 0.1.0; registry availability is not assumed. Obtain compatible source-built archives of core, tokens, styles, popover; the [gallery bootstrap](https://github.com/palmui/palmui.github.io/blob/main/scripts/bootstrap.mjs) records a pinned dependency set and packaging order. Install the matching archives in the consumer application. For styled DOM controls, import:

```ts
import '@palmui/tokens/palm.css';
import '@palmui/styles/index.css';
import '@palmui/popover/styles.css';
```

## Usage

Given a connected button with id `help`:

```ts
import { mountTooltip } from '@palmui/popover';

const tooltip = mountTooltip(document.querySelector<HTMLElement>('#help')!, {
  text: 'Save changes', placement: 'top',
});
// On teardown: tooltip.dispose();
```

## API overview

`anchoredPosition` and `tooltipPosition` compute viewport geometry. `observeAnchoredPosition` observes an already shown caller-owned panel and reports position, without rendering its markup. It temporarily supplies the available visual-viewport content width through `--palm-anchored-content-max-width`, restoring the previous inline value on destruction. The supplied styles consume this limit so open panels can shrink and grow without clipping their controls. Border-box changes of the anchor and visual-viewport scrolling also trigger the appropriate positioning or dismissal behavior. DOM and resource-load changes inside the scrollable content are coalesced with resize observations, so a change in intrinsic height can reposition a panel even if its clipped box keeps the same size. `Position` values remain in viewport CSS pixels. Custom renderers can use `localPopupPosition(position, panel, content)` to convert them into element-local CSS lengths when an ancestor or the panel uses CSS `zoom`. This conversion preserves placement and does not change the supplied position. Native Popover, DropdownMenu, Link Preview and Tooltip account for effective CSS zoom. Call `update()` after geometry changes not covered by the observers, including a CSS zoom change that does not resize an observed box. `mountPopover({root,trigger,panel,content})` enhances connected native markup in the document or a shadow root, handling trigger activation, Escape, outside dismissal, initial/return focus and cleanup; provide accessible labels and your own content. A custom `initialFocus` resolver cannot focus an obsolete opening after closing or destroying it. Focus intentionally moved by the resolver, a close subscriber or the close callback is preserved; ordinary programmatic opening still applies its requested initial focus. Canceling native opening via `beforetoggle`, `close()` or disabling the binding during native opening leaves it logically closed without a spurious open notification. Nested closing and destruction do not publish duplicate close states. `mountTooltip(element, options)` owns its plain-text tooltip, preserves existing aria-describedby IDs and returns `update(value)` and `dispose()`; disposal releases resources. Canceled native tooltip openings do not install viewport or Escape listeners. Changes requested by native transition callbacks settle after that transition, before the outer call returns. Disabling or disposing a pending tooltip cancels its opening; a detached anchor cannot open a new tooltip. `mountDropdownMenu(host, options)` creates a native menu panel with multiple trigger bindings, optional context activation, accessible item/group roles, keyboard navigation and focus restoration. Bind each trigger with `bindTrigger(trigger, { context, contextOnly })`; its cleanup restores attributes. Labels and shortcuts are plain text. Menu groups and decorative icons are prepared before opening or applying an updated configuration. Exceptions from these factories leave the prior committed menu intact. A newer menu operation, removal or destruction during preparation supersedes the pending opening. Selection is forwarded only if closing and restoring focus did not supersede that action or its trigger binding. Focus recovery does not override newer application focus. `open()` and `openAt()` report actual opening success; canceled native openings are not accepted. The HTML popover show algorithm disallows synchronous opening during another native popover show or hide. A nested request during this menu's own native transition returns `false` without replacing the panel, superseding the outer operation or scheduling an implicit retry. Retry after the native transition returns. `nextMenuIndex`, `menuItems` and `focusMenuItem` are also available for custom menus.

### Link preview

`mountLink(host, options)` renders a native anchor with optional local HTTP(S) address preview. The returned binding supports silent `update`, `close` and idempotent `destroy`. Icon factories are resolved before applying an updated configuration or moving their returned nodes. If a factory throws, the last accepted link and open preview remain intact, unless a newer operation supersedes that update. Native opening must complete successfully before the preview reports itself open. Requests made by synchronous native transition callbacks settle after that transition, before the outer operation returns. An obsolete copy completion cannot replace feedback for a newer attempt or preview. Preview never fetches a remote page. `resolveLinkRel` isolates new tabs and `resolveLinkPreviewAddress` resolves only HTTP(S) addresses. Load `@palmui/styles/link.css` and `@palmui/popover/link-preview.css` with tokens.

## Component guides

[popover](https://github.com/palmui/palmui.github.io/blob/main/docs/components/popover.md) · [dropdown menu](https://github.com/palmui/palmui.github.io/blob/main/docs/components/dropdown-menu.md) · [link](https://github.com/palmui/palmui.github.io/blob/main/docs/components/link.md). [Vue adapter](https://github.com/palmui/vue/tree/main/packages/popover). The gallery uses pinned dependencies; its examples are not a complete reference for every source revision.

MIT — [license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md).
