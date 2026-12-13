import test from 'node:test';
import assert from 'node:assert/strict';
import { anchoredPosition, anchorVisible, tooltipPosition } from '../dist/index.js';

const viewport = { left: 50, top: 40, width: 400, height: 300 };
const anchor = { left: 200, top: 140, width: 80, height: 40 };
const place = options => anchoredPosition({ anchor, viewport, width: 100, height: 60, ...options });

test('horizontal placement honors available space and vertical alignment', () => {
  assert.deepEqual(place({ placement: 'right', align: 'center' }), {
    placement: 'right', left: 288, top: 130, width: 100, height: 60, maxHeight: 276, contentMaxHeight: 276,
  });
  const left = place({ anchor: { ...anchor, left: 350 }, placement: 'right', align: 'end' });
  assert.equal(left.placement, 'left');
  assert.equal(left.left, 242);
  assert.equal(left.top, 120);
  const right = place({ anchor: { ...anchor, left: 65 }, placement: 'left' });
  assert.equal(right.placement, 'right');
  assert.equal(right.left, 153);
  assert.equal(right.top, 140);
});

test('vertical placements honor explicit top preference and logical start/end', () => {
  assert.deepEqual([place({ placement: 'top' }).placement, place({ placement: 'top' }).top], ['top', 72]);
  const flipped = place({ anchor: { ...anchor, top: 55 }, placement: 'top' });
  assert.equal(flipped.placement, 'bottom');
  assert.equal(flipped.top, 103);
  for (const [align, rtl, expected] of [['start', false, 200], ['end', false, 180], ['start', true, 180], ['end', true, 200], ['center', true, 190]]) {
    assert.equal(place({ align, rtl }).left, expected);
  }
});

test('height fitting distinguishes panel border and available content space', () => {
  const fitted = place({ height: 500, fitAvailableHeight: true, borderBlock: 20 });
  assert.deepEqual(fitted, {
    placement: 'bottom', left: 200, top: 188, width: 100, height: 140, maxHeight: 140, contentMaxHeight: 120,
  });
  const unfitted = place({ height: 500, borderBlock: 20 });
  assert.equal(unfitted.height, 276);
  assert.equal(unfitted.contentMaxHeight, 256);
  const horizontal = place({ placement: 'right', height: 500, fitAvailableHeight: true, borderBlock: 20 });
  assert.equal(horizontal.height, 276);
  assert.equal(horizontal.contentMaxHeight, 256);
  const noContent = place({ height: 500, fitAvailableHeight: true, borderBlock: 400 });
  assert.equal(noContent.contentMaxHeight, 0);
});

test('context points ignore anchor gap and clamp to the offset viewport', () => {
  const p = place({ placement: 'left', point: { x: 430, y: 320 }, gap: 30 });
  assert.deepEqual([p.placement, p.left, p.top], ['top', 338, 260]);
  const bottom = place({ point: { x: 55, y: 60 }, gap: 30 });
  assert.deepEqual([bottom.placement, bottom.left, bottom.top], ['bottom', 62, 60]);
});

test('visible intersection rejects edge-only contact and accepts partially visible anchors', () => {
  for (const hidden of [
    { left: 30, top: 100, width: 20, height: 20 },
    { left: 450, top: 100, width: 20, height: 20 },
    { left: 100, top: 20, width: 20, height: 20 },
    { left: 100, top: 340, width: 20, height: 20 },
  ]) assert.equal(anchorVisible(hidden, viewport), false);
  for (const visible of [
    { left: 30, top: 100, width: 21, height: 20 },
    { left: 449, top: 100, width: 20, height: 20 },
    { left: 100, top: 20, width: 20, height: 21 },
    { left: 100, top: 339, width: 20, height: 20 },
  ]) assert.equal(anchorVisible(visible, viewport), true);
});

test('tooltip honors each preferred side and flips horizontally near viewport edges', () => {
  const popup = { left: 0, top: 0, width: 100, height: 60 };
  for (const [side, left, top] of [['top', 190, 80], ['bottom', 190, 180], ['left', 100, 130], ['right', 280, 130]]) {
    assert.deepEqual(tooltipPosition(anchor, popup, viewport, side), { placement: side, left, top });
  }
  assert.deepEqual(tooltipPosition({ ...anchor, left: 55 }, popup, viewport, 'left'), { placement: 'right', left: 135, top: 130 });
  assert.deepEqual(tooltipPosition({ ...anchor, left: 360 }, popup, viewport, 'right'), { placement: 'left', left: 260, top: 130 });
});

test('anchored panels stay inside viewport margins across sizes and placements', () => {
  for (const width of [1, 120, 400, 900]) {
    for (const height of [1, 40, 300, 900]) {
      for (const ax of [-40, 50, 200, 449, 500]) {
        for (const ay of [-30, 40, 140, 339, 400]) {
          for (const placement of ['top', 'bottom', 'left', 'right']) {
            const result = place({ anchor: { ...anchor, left: ax, top: ay }, width, height, placement, fitAvailableHeight: true, borderBlock: 8 });
            const label = JSON.stringify({ width, height, ax, ay, placement });
            assert.ok(result.left >= 62 && result.left + result.width <= 438, label);
            assert.ok(result.top >= 52 && result.top + result.height <= 328, label);
            assert.ok(result.width >= 0 && result.width <= width, label);
            assert.ok(result.height >= 0 && result.height <= height && result.height <= result.maxHeight, label);
            assert.ok(result.contentMaxHeight >= 0 && result.contentMaxHeight <= result.maxHeight, label);
          }
        }
      }
    }
  }
});

test('anchored geometry preserves caller options and nested input bounds', () => {
  const anchor = { left: 200, top: 140, width: 80, height: 40 };
  const viewport = { left: 50, top: 40, width: 400, height: 300 };
  const point = { x: 220, y: 180 };
  const options = { anchor, viewport, point, width: 100, height: 60 };
  const before = structuredClone(options);

  anchoredPosition(options);

  assert.deepEqual(options, before);
  assert.equal(options.anchor, anchor);
  assert.equal(options.viewport, viewport);
  assert.equal(options.point, point);
});
