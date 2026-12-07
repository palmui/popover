import test from 'node:test';
import assert from 'node:assert/strict';
import {nextMenuIndex} from '../dist/index.js';
test('menu navigation handles boundaries, wrap, and absent focus',()=>{
 assert.equal(nextMenuIndex(3,-1,'ArrowDown'),0);
 assert.equal(nextMenuIndex(3,-1,'ArrowUp'),2);
 assert.equal(nextMenuIndex(3,2,'ArrowDown'),0);
 assert.equal(nextMenuIndex(3,0,'ArrowUp'),2);
 assert.equal(nextMenuIndex(3,1,'Home'),0);
 assert.equal(nextMenuIndex(3,1,'End'),2);
 assert.equal(nextMenuIndex(0,0,'Home'),-1);
});
