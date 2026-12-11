import test from 'node:test';
import assert from 'node:assert/strict';
import { anchoredPosition, tooltipPosition } from '../dist/index.js';

const viewport = { left: 50, top: 40, width: 400, height: 300 };
const anchor = { left: 200, top: 140, width: 80, height: 40 };
const place = options => anchoredPosition({ anchor, viewport, width: 100, height: 60, ...options });

test('zero offsets are explicit and fractional panel dimensions round outward', () => {
  assert.deepEqual(anchoredPosition({
    viewport: { left: -40, top: -30, width: 200, height: 160 },
    anchor: { left: 20, top: 10, width: 20, height: 15 },
    width: 40.25, height: 20.1, margin: 0, gap: 0,
  }), { placement: 'bottom', left: 20, top: 25, width: 41, height: 21, maxHeight: 160, contentMaxHeight: 160 });
});

test('the smaller viewport axis limits margins and nonfinite geometry is sanitized', () => {
  assert.deepEqual(anchoredPosition({
    viewport: { left: 10, top: 20, width: 200, height: 8 },
    anchor: { left: 30, top: 22, width: 20, height: 2 },
    width: 80, height: 50, margin: 50, gap: 0,
  }), { placement: 'bottom', left: 30, top: 24, width: 80, height: 0, maxHeight: 0, contentMaxHeight: 0 });
  const invalid = anchoredPosition({
    viewport: { left: NaN, top: -Infinity, width: 300, height: 200 },
    anchor: { left: NaN, top: Infinity, width: NaN, height: NaN },
    width: Infinity, height: NaN, margin: NaN, gap: NaN, borderBlock: Infinity,
  });
  assert.deepEqual(invalid, { placement: 'bottom', left: 0, top: 0, width: 0, height: 0, maxHeight: 200, contentMaxHeight: 200 });
});

test('horizontal placement accepts exactly enough space and flips for a subpixel shortage', () => {
  for (const [side, left, expectedSide, expectedLeft] of [
    ['left', 170, 'left', 62], ['left', 169.75, 'right', 257.75],
    ['right', 250, 'right', 338], ['right', 250.25, 'left', 142.25],
  ]) {
    const actual = place({ anchor: { ...anchor, left }, placement: side });
    assert.deepEqual([actual.placement, actual.left, actual.top], [expectedSide, expectedLeft, 140], `${side} at ${left}`);
  }
  const narrow = { ...viewport, width: 260 };
  for (const [side, left, expectedLeft] of [['left', 170, 62], ['right', 150, 198]]) {
    const actual = place({ viewport: narrow, anchor: { ...anchor, width: 40, left }, placement: side });
    assert.deepEqual([actual.placement, actual.left], [side, expectedLeft]);
  }
});

test('vertical preference survives an exact fit and uses the available space on the selected side', () => {
  for (const [side, top, expectedSide, expectedTop] of [
    ['top', 120, 'top', 52], ['top', 119.75, 'bottom', 167.75],
    ['bottom', 220, 'bottom', 268], ['bottom', 140, 'bottom', 188],
  ]) {
    const actual = place({ anchor: { ...anchor, top }, placement: side });
    assert.deepEqual([actual.placement, actual.top], [expectedSide, expectedTop], `${side} at ${top}`);
  }
  const fitted = place({ anchor: { ...anchor, top: 250 }, height: 500, fitAvailableHeight: true, borderBlock: 20 });
  assert.deepEqual(fitted, { placement: 'top', left: 200, top: 52, width: 100, height: 190, maxHeight: 190, contentMaxHeight: 170 });
});

test('tooltip flips based on the relevant dimension and offset viewport space', () => {
  const popup = { left: 0, top: 0, width: 100, height: 60 };
  for (const [side, target, expected] of [
    ['top', { ...anchor, top: 120 }, { placement: 'top', left: 190, top: 60 }],
    ['top', { ...anchor, top: 100 }, { placement: 'top', left: 190, top: 40 }],
    ['top', { ...anchor, top: 99.75 }, { placement: 'bottom', left: 190, top: 139.75 }],
    ['bottom', { ...anchor, top: 260 }, { placement: 'top', left: 190, top: 200 }],
    ['bottom', { ...anchor, top: 220 }, { placement: 'bottom', left: 190, top: 260 }],
    ['left', { ...anchor, left: 130 }, { placement: 'right', left: 210, top: 130 }],
    ['right', { ...anchor, left: 290 }, { placement: 'left', left: 190, top: 130 }],
  ]) assert.deepEqual(tooltipPosition(target, popup, viewport, side), expected, side + ' ' + JSON.stringify(target));
});

test('tooltip clamps its entire box to the right and bottom viewport boundaries', () => {
  const popup = { left: 0, top: 0, width: 100, height: 60 };
  assert.deepEqual(tooltipPosition({ ...anchor, left: 430, width: 20 }, popup, viewport, 'top'), { placement: 'top', left: 350, top: 80 });
  assert.deepEqual(tooltipPosition({ ...anchor, left: 150, width: 40, top: 320, height: 20 }, popup, viewport, 'right'), { placement: 'right', left: 190, top: 280 });
});

test('tooltip retains the preferred side when the opposite side has no advantage', () => {
  const centered = { left: 210, top: 170, width: 80, height: 40 };
  const wide = { left: 0, top: 0, width: 180, height: 60 };
  // 160 pixels are available on each horizontal side, less than the
  // popup width. Switching sides cannot improve the fit.
  assert.deepEqual(tooltipPosition(centered, wide, viewport, 'left'), { placement: 'left', left: 50, top: 160 });
  assert.deepEqual(tooltipPosition(centered, wide, viewport, 'right'), { placement: 'right', left: 270, top: 160 });
});
