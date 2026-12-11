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

test('menu navigation traverses all interior positions and honors missing focus',()=>{
 for(const [key,expected] of [
  ['ArrowDown',[1,2,3,0]],['ArrowUp',[3,0,1,2]],['Home',[0,0,0,0]],['End',[3,3,3,3]],
 ])assert.deepEqual([0,1,2,3].map(index=>nextMenuIndex(4,index,key)),expected,key);
 for(const index of [-1,4,0.5,NaN,Infinity,-Infinity,Number.MAX_SAFE_INTEGER+1]){
  assert.equal(nextMenuIndex(4,index,'ArrowDown'),0);
  assert.equal(nextMenuIndex(4,index,'ArrowUp'),3);
 }
 for(const key of ['Home','End','ArrowDown','ArrowUp']){
  assert.equal(nextMenuIndex(1,0,key),0);
  for(const length of [0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.equal(nextMenuIndex(length,0,key),-1);
 }
 for(const key of ['Enter','Tab','ArrowLeft','Escape'])assert.equal(nextMenuIndex(4,1,key),-1);
});

test('menu navigation preserves exact indexes near safe-integer boundaries',()=>{
 const max=Number.MAX_SAFE_INTEGER;
 const lengths=[1,2,3,17,2**32-1,2**32,2**52-1,2**52,2**52+1,max-2,max-1,max];
 for(const length of lengths){
  const indexes=new Set([0,1,2,Math.floor(length/2),length-3,length-2,length-1].filter(index=>index>=0&&index<length));
  for(const index of indexes){
   // Exact arithmetic oracle, independent of IEEE-754 intermediate rounding.
   const n=BigInt(length),i=BigInt(index);
   for(const [key,expected] of [['ArrowDown',Number((i+1n)%n)],['ArrowUp',Number((i+n-1n)%n)],['Home',0],['End',length-1]]){
    assert.equal(nextMenuIndex(length,index,key),expected,`${key}: length=${length}, index=${index}`);
   }
  }
 }
});
