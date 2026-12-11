export type Placement = 'top' | 'bottom' | 'left' | 'right';
export type Alignment = 'start' | 'center' | 'end';
export interface Bounds { readonly left: number; readonly top: number; readonly width: number; readonly height: number }
export interface Point { readonly x: number; readonly y: number }
export interface PositionOptions {
  anchor: Bounds;
  viewport: Bounds;
  width: number;
  height: number;
  margin?: number | undefined;
  gap?: number | undefined;
  borderBlock?: number | undefined;
  placement?: Placement | undefined;
  align?: Alignment | undefined;
  rtl?: boolean | undefined;
  fitAvailableHeight?: boolean | undefined;
  point?: Point | null | undefined;
}
export interface Position {
  readonly placement: Placement;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly maxHeight: number;
  readonly contentMaxHeight: number;
}
const finite = (n: number) => Number.isFinite(n) ? n : 0;
const size = (n: number) => Math.max(0, finite(n));
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, Math.max(min, max)));
/** Geometry in viewport CSS pixels. Independent of DOM, rendering and framework. */
export function anchoredPosition(options: PositionOptions): Position {
  const { anchor, viewport, placement = 'bottom', align = 'start', rtl = false, fitAvailableHeight = false, point } = options;
  const x = finite(viewport.left), y = finite(viewport.top);
  const vw = size(viewport.width), vh = size(viewport.height);
  const margin = Math.min(size(options.margin ?? 12), vw / 2, vh / 2);
  const gap = point ? 0 : size(options.gap ?? 8);
  const aw = size(anchor.width), ah = size(anchor.height), ax = finite(anchor.left), ay = finite(anchor.top);
  const right = ax + aw, bottom = ay + ah;
  const w = Math.min(size(Math.ceil(options.width)), vw - margin * 2);
  const natural = size(Math.ceil(options.height));
  const border = size(options.borderBlock ?? 0);
  const start = point ? finite(point.y) : ay, end = point ? start : bottom;
  const before = ax - x - margin - gap, after = x + vw - right - margin - gap;
  const horizontal = !point && (placement === 'left' || placement === 'right') && Math.max(before, after) >= w;
  const above = start - y - margin - gap, below = y + vh - end - margin - gap;
  const upper = placement === 'top' ? above >= natural || above > below : below < natural && above > below;
  const leftSide = placement === 'left' ? before >= w : after < w;
  const resolved: Placement = horizontal ? leftSide ? 'left' : 'right' : upper ? 'top' : 'bottom';
  const available = upper ? above : below;
  const viewportHeight = vh - 2 * margin;
  const maxHeight = fitAvailableHeight && !horizontal && available > border
    ? Math.min(available, viewportHeight) : viewportHeight;
  const h = Math.min(natural, maxHeight);
  const alignEnd = (align === 'end') !== rtl;
  const left = horizontal ? leftSide ? ax - w - gap : right + gap :
    point ? finite(point.x) : align === 'center' ? ax + (aw - w) / 2 : alignEnd ? right - w : ax;
  const top = horizontal ? align === 'center' ? ay + (ah - h) / 2 : align === 'end' ? bottom - h : ay :
    upper ? start - h - gap : end + gap;
  return Object.freeze({ placement: resolved, left: clamp(left, x + margin, x + vw - w - margin),
    top: clamp(top, y + margin, y + vh - h - margin), width: w, height: h,
    maxHeight, contentMaxHeight: Math.max(0, maxHeight - border) });
}
export function anchorVisible(anchor: Bounds, viewport: Bounds): boolean {
  return anchor.width > 0 && anchor.height > 0 && viewport.width > 0 && viewport.height > 0 &&
    anchor.left + anchor.width > viewport.left && anchor.left < viewport.left + viewport.width &&
    anchor.top + anchor.height > viewport.top && anchor.top < viewport.top + viewport.height;
}
const opposite: Record<Placement, Placement> = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' };
export function tooltipPosition(anchor: Bounds, popup: Bounds, viewport: Bounds, preferred: Placement) {
  const available = { top: anchor.top - viewport.top, right: viewport.left + viewport.width - anchor.left - anchor.width,
    bottom: viewport.top + viewport.height - anchor.top - anchor.height, left: anchor.left - viewport.left };
  const extent = preferred === 'left' || preferred === 'right' ? popup.width : popup.height;
  const fallback = opposite[preferred];
  const placement = available[preferred] < extent && available[fallback] > available[preferred] ? fallback : preferred;
  const x = placement === 'left' ? anchor.left - popup.width : placement === 'right' ? anchor.left + anchor.width : anchor.left + (anchor.width - popup.width) / 2;
  const y = placement === 'top' ? anchor.top - popup.height : placement === 'bottom' ? anchor.top + anchor.height : anchor.top + (anchor.height - popup.height) / 2;
  return { placement, left: clamp(x, viewport.left, viewport.left + viewport.width - popup.width),
    top: clamp(y, viewport.top, viewport.top + viewport.height - popup.height) };
}
