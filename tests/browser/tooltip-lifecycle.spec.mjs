import {test,expect} from './coverage-fixture.mjs';

test.beforeEach(async({page})=>{
 await page.goto('/tests/browser/fixture.html');
 await expect(page.locator('body')).toHaveAttribute('data-ready','true');
});

// Inspect actual platform listeners, including capture listeners, not patched
// addEventListener methods. The ordinary open case is a positive control.
async function listenerCensus(session){
 const result={};
 try{
  for(const expression of ['window','document','window.visualViewport']){
   const {result:target}=await session.send('Runtime.evaluate',{expression,objectGroup:'tooltip-census'});
   if(!target.objectId){
    if(expression==='window.visualViewport'&&target.subtype==='null')continue;
    throw Error('Cannot resolve listener target '+expression);
   }
   const {listeners}=await session.send('DOMDebugger.getEventListeners',{objectId:target.objectId});
   for(const listener of listeners){
    const key=expression+':'+listener.type+':'+listener.useCapture;
    result[key]=(result[key]??0)+1;
   }
  }
  return result;
 }finally{await session.send('Runtime.releaseObjectGroup',{objectGroup:'tooltip-census'});}
}

async function mountProbe(page,mode,delays){
 await page.evaluate(async({mode,delays})=>{
  const {mountTooltip}=await import('/dist/index.js');
  const outer=document.createElement('div');outer.style.cssText='position:fixed;left:60px;top:80px;width:300px';document.body.append(outer);
  let root=outer;
  if(mode!=='document'){
   const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);root=inner.attachShadow({mode});
  }
  const style=document.createElement('style');style.textContent='.palm-ui-tooltip{position:fixed;inset:auto;margin:0;padding:4px;box-sizing:border-box;visibility:hidden}.palm-ui-tooltip[hidden]{display:none!important}.palm-ui-tooltip__content{display:block}';
  (mode==='document'?document.head:root).append(style);
  const anchor=document.createElement('button'),other=document.createElement('button'),hint=document.createElement('span');
  anchor.textContent='Trigger';other.textContent='Other';hint.id='probe-hint';hint.textContent='Hint';
  anchor.setAttribute('aria-describedby',hint.id);root.append(anchor,other,hint);
  const options={text:'Tooltip',...delays};
  const binding=mountTooltip(anchor,options);
  const tree=anchor.getRootNode();
  const id=anchor.getAttribute('aria-describedby').split(/\s+/).at(-1);
  const popup=tree.getElementById(id);
  const read=()=>({exists:popup.isConnected,topLayer:popup.matches(':popover-open'),hidden:popup.hidden,
   visible:popup.isConnected&&popup.getClientRects().length>0&&getComputedStyle(popup).visibility==='visible',
   text:popup.textContent,described:anchor.getAttribute('aria-describedby')?.split(/\s+/).includes(id)??false,
   original:anchor.getAttribute('aria-describedby')?.split(/\s+/).includes(hint.id)??false,aria:anchor.getAttribute('aria-describedby')});
  const pointer=(target,type,relatedTarget=null,pointerType='mouse')=>target.dispatchEvent(new PointerEvent(type,{relatedTarget,pointerType}));
  const escape=()=>{const event=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,composed:true,cancelable:true});other.dispatchEvent(event);return event.defaultPrevented;};
  let entered=0,dead=false;
  window.tooltipProbe={
   read,escape,focus:()=>anchor.focus(),blur:()=>other.focus(),enter:()=>pointer(anchor,'pointerenter'),leave:()=>pointer(anchor,'pointerleave'),
   touch:()=>pointer(anchor,'pointerenter',null,'touch'),toPopup:()=>{pointer(anchor,'pointerleave',popup);pointer(popup,'pointerenter',anchor);},
   fromPopup:()=>pointer(popup,'pointerleave',other),update:next=>binding.update({...options,...next}),remove:()=>anchor.remove(),
   arm(action){
    let armed=true;
    popup.addEventListener('beforetoggle',event=>{
     if(!armed||event.newState!==(action.startsWith('close-')?'closed':'open'))return;
     armed=false;entered++;
     if(action==='open-prevent')event.preventDefault();
     if(action==='open-disable')binding.update({...options,disabled:true});
     if(action==='open-dispose'||action==='close-dispose'){dead=true;binding.dispose();}
     if(action==='open-blur')other.focus();
     if(action==='close-enable')binding.update({...options,text:'New tooltip'});
    });
    anchor.focus();
    if(action.startsWith('close-'))binding.update({...options,disabled:true});
   },
   transitionState(){const state=read();return {exists:state.exists,topLayer:state.exists&&state.topLayer,hidden:state.exists?state.hidden:null,visible:state.visible,
    text:state.exists?state.text:null,described:state.described,original:state.original,entered};},
   retry(){if(dead)return null;other.focus();binding.update(options);anchor.focus();return this.transitionState();},
   dispose(){binding.dispose();return {exists:popup.isConnected,description:anchor.getAttribute('aria-describedby'),escape:escape()};},
   cleanup(){binding.dispose();outer.remove();style.remove();delete window.tooltipProbe;},
  };
 },{mode,delays});
}

for(const mode of ['document','open','closed']){
 for(const action of ['normal','open-prevent','open-disable','open-dispose','open-blur','close-enable','close-dispose']){
  test('tooltip native transitions: '+action+' in '+mode,async({page,browserName,context})=>{
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   const session=browserName==='chromium'?await context.newCDPSession(page):null;
   const before=session?await listenerCensus(session):null;
   try{
    await mountProbe(page,mode,{openDelay:0,closeDelay:0});
    await page.evaluate(action=>window.tooltipProbe.arm(action),action);
    const dead=action.endsWith('dispose'),opened=action==='normal'||action==='close-enable';
    const expected={exists:!dead,topLayer:opened,hidden:dead?null:!opened,visible:opened,text:dead?null:action==='close-enable'?'New tooltip':'Tooltip',
     described:!dead&&action!=='open-disable',original:true,entered:1};
    expect(await page.evaluate(()=>window.tooltipProbe.transitionState())).toEqual(expected);
    if(session){
     const current=await listenerCensus(session);
     if(opened){
      // Prove the census observes a live tooltip's registrations.
      expect(current['document:keydown:true']??0).toBeGreaterThan(before['document:keydown:true']??0);
      expect(current['window:resize:false']??0).toBeGreaterThan(before['window:resize:false']??0);
     }else expect(current).toEqual(before);
    }
    expect(await page.evaluate(()=>window.tooltipProbe.escape())).toBe(opened);
    if(!dead){
     expect(await page.evaluate(()=>window.tooltipProbe.retry())).toEqual({exists:true,topLayer:true,hidden:false,visible:true,text:'Tooltip',described:true,original:true,entered:1});
    }
    expect(await page.evaluate(()=>window.tooltipProbe.dispose())).toEqual({exists:false,description:'probe-hint',escape:false});
    if(session)expect(await listenerCensus(session)).toEqual(before);
    expect(errors).toEqual([]);
   }finally{
    await page.evaluate(()=>window.tooltipProbe?.cleanup());
    await session?.detach();
   }
  });
 }
}

// Time checkpoints are explicit behavioral expectations. Playwright controls
// the clock while the actual browser dispatches timers and focus events.
const delayCases={
 'focus-delay':[['focus'],['advance',99],['visible',false],['advance',1],['visible',true],['blur'],['advance',79],['visible',true],['advance',1],['visible',false]],
 'cancel-open':[['focus'],['advance',50],['blur'],['advance',150],['visible',false],['focus'],['advance',100],['visible',true]],
 'cancel-close':[['focus'],['advance',100],['blur'],['advance',40],['focus'],['advance',80],['visible',true],['blur'],['advance',80],['visible',false]],
 'hover-transfer':[['enter'],['advance',100],['visible',true],['toPopup'],['advance',150],['visible',true],['fromPopup'],['advance',80],['visible',false]],
 'disable-pending':[['focus'],['advance',50],['update',{disabled:true}],['advance',150],['visible',false],['update',{disabled:false}],['advance',99],['visible',false],['advance',1],['visible',true]],
 'text-update':[['focus'],['advance',50],['update',{text:'Changed'}],['advance',49],['visible',false],['advance',1],['visible',true],['text','Changed']],
 'delay-update':[['focus'],['advance',50],['update',{openDelay:200}],['advance',199],['visible',false],['advance',1],['visible',true]],
 'escape-dismiss':[['focus'],['advance',100],['escape',true],['advance',200],['visible',false],['update',{text:'Changed'}],['advance',100],['visible',false],['blur'],['focus'],['advance',100],['visible',true]],
 'dispose-pending':[['focus'],['advance',50],['dispose'],['advance',200],['visible',false],['exists',false],['aria','probe-hint'],['escape',false]],
 'remove-pending':[['enter'],['advance',50],['remove'],['advance',100],['visible',false],['topLayer',false],['hidden',true],['escape',false]],
 'touch':[['touch'],['advance',200],['visible',false]],
};
for(const mode of ['document','open','closed']){
 for(const [name,steps] of Object.entries(delayCases)){
  test('tooltip clock: '+name+' in '+mode,async({page})=>{
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.clock.install({time:new Date('2025-01-01T00:00:00Z')});
   await page.clock.pauseAt(new Date('2025-01-02T00:00:00Z'));
   try{
    await mountProbe(page,mode,{openDelay:100,closeDelay:80});
    for(const [operation,expected] of steps){
     if(operation==='advance')await page.clock.runFor(expected);
     else if(['visible','exists','aria','text','topLayer','hidden'].includes(operation))
      expect(await page.evaluate(key=>window.tooltipProbe.read()[key],operation),operation).toEqual(expected);
     else if(operation==='escape')expect(await page.evaluate(()=>window.tooltipProbe.escape())).toBe(expected);
     else if(operation==='update')await page.evaluate(value=>window.tooltipProbe.update(value),expected);
     else await page.evaluate(name=>window.tooltipProbe[name](),operation);
    }
    expect(errors).toEqual([]);
   }finally{await page.evaluate(()=>window.tooltipProbe?.cleanup());}
  });
 }
}
