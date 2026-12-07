import test from 'node:test';
import assert from 'node:assert/strict';
import { anchoredPosition, anchorVisible, tooltipPosition } from '../dist/index.js';
const viewport={left:0,top:0,width:400,height:300};
test('preferred bottom and available-space flip',()=>{
 const anchor={left:100,top:30,width:80,height:30};
 const a=anchoredPosition({anchor,viewport,width:120,height:60});
 assert.deepEqual([a.placement,a.left,a.top],['bottom',100,68]);
 const b=anchoredPosition({anchor:{...anchor,top:250},viewport,width:120,height:60});
 assert.equal(b.placement,'top');assert.equal(b.top,182);
});
test('logical alignment and context point with visual viewport offset',()=>{
 const anchor={left:180,top:80,width:100,height:20};
 const v={left:50,top:40,width:300,height:180};
 const a=anchoredPosition({anchor,viewport:v,width:80,height:30,rtl:true});
 assert.equal(a.left,200);
 const b=anchoredPosition({anchor,viewport:v,width:80,height:30,point:{x:330,y:200}});
 assert.equal(b.placement,'top');assert.equal(b.left,258);assert.equal(b.top,170);
});
test('tiny viewport cannot yield negative or nonfinite dimensions',()=>{
 const a=anchoredPosition({anchor:{left:0,top:0,width:1,height:1},viewport:{left:0,top:0,width:5,height:7},width:400,height:600,margin:50});
 assert.equal(a.width,0); assert.ok(a.height>=0);
 for(const value of [a.width,a.height,a.left,a.top,a.maxHeight,a.contentMaxHeight])assert.ok(Number.isFinite(value)&&value>=0);
});
test('horizontal placement falls back vertically and available height is constrained',()=>{
 const anchor={left:140,top:100,width:80,height:20};
 const a=anchoredPosition({anchor,viewport,width:100,height:50,placement:'left'});
 assert.equal(a.placement,'left');assert.equal(a.left,32);
 const b=anchoredPosition({anchor,viewport,width:350,height:500,placement:'left',fitAvailableHeight:true});
 assert.equal(b.placement,'bottom');assert.equal(b.height,160);
 assert.ok(anchorVisible(anchor,viewport));assert.ok(!anchorVisible({...anchor,left:400},viewport));
});
test('tooltip flips and stays within the visual viewport',()=>{
 const anchor={left:10,top:5,width:30,height:20}, popup={left:0,top:0,width:100,height:35};
 const p=tooltipPosition(anchor,popup,viewport,'top');
 assert.deepEqual(p,{placement:'bottom',left:0,top:25});
});
