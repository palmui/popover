import test from 'node:test';
import assert from 'node:assert/strict';
import { anchorVisible } from '../dist/index.js';

const viewport = { left: 50, top: 40, width: 400, height: 300 };
const anchor = { left: 200, top: 140, width: 80, height: 40 };

for (const dimension of ['width', 'height']) {
  for (const extent of [0, -1]) {
    test(`a ${dimension} of ${extent} leaves an anchor without a visible area`, () => {
      assert.equal(anchorVisible({ ...anchor, [dimension]: extent }, viewport), false);
    });
    test(`a ${dimension} of ${extent} leaves a viewport without a visible area`, () => {
      // The collapsed viewport coordinate lies strictly inside the anchor.
      const collapsed = { left: 210, top: 150, width: 20, height: 20, [dimension]: extent };
      assert.equal(anchorVisible(anchor, collapsed), false);
    });
  }
}

test('positive subpixel overlap remains visible but boundary contact does not', () => {
  assert.equal(anchorVisible({ left: 449.75, top: 339.75, width: 0.5, height: 0.5 }, viewport), true);
  assert.equal(anchorVisible({ left: 450, top: 339.75, width: 0.5, height: 0.5 }, viewport), false);
  assert.equal(anchorVisible({ left: 449.75, top: 340, width: 0.5, height: 0.5 }, viewport), false);
});
