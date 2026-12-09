import {test,expect} from './coverage-fixture.mjs';

test.beforeEach(async({page})=>{
 await page.goto('/tests/browser/fixture.html');
 await expect(page.locator('body')).toHaveAttribute('data-ready','true');
});

// The factories, focus events and observer callbacks exercise only the
// public menu binding. All assertions inspect its state and real DOM.
const modes=['document','open','closed'];
const cases=[
 ...modes.flatMap(mode=>['groups','icon'].flatMap(stage=>['normal','destroy','unbind','rebind','remove','disable','replace','reopen','close','throw'].map(action=>({mode,stage,action})))),
 ...modes.flatMap(mode=>['normal','destroy','unbind','rebind','remove','disable','replace','reopen','close'].map(action=>({mode,stage:'select',action}))),
 ...modes.map(mode=>({mode,stage:'close-subscriber',action:'outside'})),
 ...modes.flatMap(mode=>['updateGroups','updateIcon'].map(stage=>({mode,stage,action:'throw'}))),
 ...modes.flatMap(mode=>['normal','destroy','unbind','replace','reopen','close','outside'].map(action=>({mode,stage:'close-blur',action}))),
];
for(const scenario of cases){
 const {mode,stage,action}=scenario;
 test('native menu '+stage+' respects '+action+' in '+mode,async({page})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const result=await page.evaluate(async({mode,stage,action})=>{
   const {mountDropdownMenu}=await import('/dist/index.js');
   const outside=document.createElement('button');outside.textContent='Outside';outside.style.cssText='position:fixed;left:8px;top:8px';document.body.append(outside);
   const outer=document.createElement('div');outer.style.cssText='position:fixed;display:block;width:500px;left:40px;top:80px';document.body.append(outer);
   const root=mode==='document'?outer:outer.attachShadow({mode});
   const style=document.createElement('style');style.textContent='.palm-ui-dropdown-menu{position:fixed;inset:auto;margin:0;padding:0;border:1px solid;box-sizing:border-box}.palm-ui-dropdown-menu__content{display:block;width:180px}.palm-ui-dropdown-menu__item{display:block;width:100%;height:34px}.palm-ui-dropdown-menu[hidden]{display:none!important}';
   root.append(style);
   const a=document.createElement('button'),b=document.createElement('button'),host=document.createElement('div');a.textContent='A';b.textContent='B';root.append(a,b,host);
   const initial=[{id:'one',items:[{id:'old',label:'Old action'},{id:'other',label:'Other action'}]}];
   const changed=[{id:'new',items:[{id:'new',label:'New action'}]}];
   const events=[];let armed=false,entered=0,menu,unbindA;
   function handoff(){
    if(!armed)return;armed=false;entered++;
    if(action==='normal')return;
    if(action==='throw')throw Error('factory failed');
    if(action==='destroy')menu.destroy();
    if(action==='unbind')unbindA();
    if(action==='rebind'){unbindA();unbindA=menu.bindTrigger(a);}
    if(action==='remove')a.remove();
    if(action==='disable')menu.update({disabled:true});
    if(action==='replace')menu.update({groupsFor:undefined,renderIcon:undefined,groups:changed,onSelect:item=>events.push(['new',item.id])});
    if(action==='reopen')menu.open(b);
    if(action==='close')menu.close(false);
    if(action==='outside')outside.focus();
   }
   const options={groups:initial,groupsFor:trigger=>{if(stage==='groups'&&trigger===a)handoff();return initial;},
    renderIcon:()=>{if(stage==='icon')handoff();return null;},onSelect:(item,trigger)=>events.push(['old',item.id,trigger.textContent])};
   menu=mountDropdownMenu(host,options);unbindA=menu.bindTrigger(a);menu.bindTrigger(b);
   const panel=()=>host.querySelector('[role=menu]');
   const read=()=>{
    const state=menu.getSnapshot(),p=panel();
    return {open:state.open,trigger:state.trigger===a?'A':state.trigger===b?'B':null,logical:[menu.isOpenFor(a),menu.isOpenFor(b)],
     aria:[a.getAttribute('aria-expanded'),b.getAttribute('aria-expanded')],hasPopup:[a.getAttribute('aria-haspopup'),b.getAttribute('aria-haspopup')],controls:[a.getAttribute('aria-controls'),b.getAttribute('aria-controls')],menuId:p?.id??null,visible:Boolean(p&&!p.hidden&&p.matches(':popover-open')),
     items:p&&!p.hidden?[...p.querySelectorAll('[role=menuitem]')].map(e=>e.textContent):[],
     focus:document.activeElement===outside?'outside':a.getRootNode().activeElement===a?'A':b.getRootNode().activeElement===b?'B':p?.contains(p.getRootNode().activeElement)?'item':'none'};
   };
   let ret=null,error=null,stop=()=>{};
   try{
    if(stage==='select'||stage==='close-subscriber'||stage==='close-blur'||stage==='updateGroups'||stage==='updateIcon'){
     if(!menu.open(a))throw Error('baseline open failed');
     if(stage==='select')a.addEventListener('focus',handoff,{once:true});
     if(stage==='close-blur')panel().querySelector('[role=menuitem]').addEventListener('blur',handoff,{once:true});
     if(stage==='close-subscriber')stop=menu.subscribe(()=>{if(!menu.getSnapshot().open)handoff();});
    }
    armed=true;
    try{
     if(stage==='groups'||stage==='icon')ret=menu.open(a);
     else if(stage==='select')panel().querySelector('[role=menuitem]').click();
     else if(stage==='close-subscriber'||stage==='close-blur')menu.close();
     else if(stage==='updateGroups')menu.update({groupsFor:()=>{handoff();return changed;}});
     else if(stage==='updateIcon')menu.update({groupsFor:undefined,groups:changed,renderIcon:()=>{handoff();return null;}});
    }catch(e){error=e.message;}
    const state=read(),saved=events.slice();
    let recovered=null;
    if((stage==='updateGroups'||stage==='updateIcon')&&action==='throw'){
     try{menu.close(false);menu.open(a);recovered=read();}catch(e){recovered={error:e.message};}
    }
    return {entered,ret,error,state,events:saved,recovered};
   }finally{stop();menu.destroy();outer.remove();outside.remove();}
  },scenario);
  expect(result.entered).toBe(1);
  const old=['Old action','Other action'];
  const opened=trigger=>({open:true,trigger,logical:[trigger==='A',trigger==='B'],visible:true,items:old});
  const closed={open:false,trigger:null,logical:[false,false],visible:false,items:[]};
  if(stage==='groups'||stage==='icon'){
   if(action==='normal')expect(result).toMatchObject({ret:true,error:null,state:opened('A'),events:[]});
   else if(action==='reopen')expect(result).toMatchObject({ret:false,error:null,state:opened('B'),events:[]});
   else expect(result).toMatchObject({ret:action==='throw'?null:false,error:action==='throw'?'factory failed':null,state:closed,events:[]});
  }else if(stage==='select'){
   if(action==='normal')expect(result).toMatchObject({error:null,state:{...closed,focus:'A'},events:[['old','old','A']]});
   else if(action==='reopen')expect(result).toMatchObject({error:null,state:opened('B'),events:[]});
   else expect(result).toMatchObject({error:null,state:closed,events:[]});
  }else if(stage==='close-subscriber'){
   expect(result).toMatchObject({error:null,state:{...closed,focus:'outside'},events:[]});
  }else if(stage==='close-blur'){
   if(action==='reopen')expect(result).toMatchObject({error:null,state:opened('B'),events:[]});
   else expect(result).toMatchObject({error:null,state:{...closed,...(action==='outside'?{focus:'outside'}:{})},events:[]});
  }else{
   expect(result).toMatchObject({error:'factory failed',state:opened('A'),recovered:opened('A'),events:[]});
  }
  // Missing aria-expanded used to bypass this assertion for a still-bound
  // trigger. Derive ownership from the scenario, not the observed attributes.
  const bound=[action!=='destroy'&&action!=='unbind',action!=='destroy'];
  const assertAria=state=>{
   expect(state.aria).toEqual(bound.map((owned,i)=>owned?String(state.logical[i]):null));
   expect(state.hasPopup).toEqual(bound.map(owned=>owned?'menu':null));
   if(state.open)expect(state.menuId).toBeTruthy();
   expect(state.controls).toEqual(bound.map((owned,i)=>owned&&state.logical[i]?state.menuId:null));
  };
  assertAria(result.state);
  if(result.recovered)assertAria(result.recovered);
  expect(errors).toEqual([]);
 });
}


for(const mode of ['document','open','closed']){
 for(const stage of ['subscriber','connect','reopen']){
  for(const initialFocus of ['first','last']){
   test('opening retains current focus intent after '+stage+' update in '+mode+' with '+initialFocus,async({page})=>{
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const result=await page.evaluate(async({mode,stage,initialFocus})=>{
     const {mountDropdownMenu}=await import('/dist/index.js');
     const outer=document.createElement('div');outer.style.cssText='position:fixed;left:40px;top:80px;width:500px';document.body.append(outer);
     const root=mode==='document'?outer:outer.attachShadow({mode});
     const style=document.createElement('style');style.textContent='.palm-ui-dropdown-menu{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}.palm-ui-dropdown-menu__content{width:180px}.palm-ui-dropdown-menu__item{display:block;width:100%;height:34px}';root.append(style);
     const a=document.createElement('button'),host=document.createElement('div');a.textContent='A';root.append(a,host);
     const initial=[{id:'one',items:[{id:'a',label:'Old first'},{id:'b',label:'Old last'}]}],changed=[{id:'new',items:[{id:'c',label:'New first'},{id:'d',label:'New last'}]}];
     let menu,entered=0,armed=true,nested=null,events=[];
     const name='x-palm-menu-opening-probe';
     function handoff(){
      if(!armed)return;armed=false;entered++;
      if(stage==='reopen')nested=menu.open(a,initialFocus==='first'?'last':'first');
      else menu.update({groups:changed,renderIcon:undefined});
     }
     customElements.define(name,class extends HTMLElement{connectedCallback(){handoff();}});
     menu=mountDropdownMenu(host,{groups:initial,renderIcon:stage==='connect'?()=>document.createElement(name):undefined,onSelect:item=>events.push(item.id)});
     menu.bindTrigger(a);
     const stop=menu.subscribe(()=>{if(stage!=='connect'&&menu.getSnapshot().open)handoff();});
     try{
      const result=menu.open(a,initialFocus),panel=host.querySelector('[role=menu]'),focused=panel.getRootNode().activeElement;
      const state={result,open:menu.getSnapshot().open,trigger:menu.getSnapshot().trigger===a,expanded:a.getAttribute('aria-expanded'),visible:!panel.hidden&&panel.matches(':popover-open'),
       items:[...panel.querySelectorAll('[role=menuitem]')].map(e=>e.textContent),focused:focused?.textContent??null,nested,entered};
      if(panel.contains(focused))focused.click();
      return {...state,events,closed:!menu.getSnapshot().open};
     }finally{stop();menu.destroy();outer.remove();}
    },{mode,stage,initialFocus});
    const prefix=stage==='reopen'?'Old':'New';
    const wanted=stage==='reopen'?(initialFocus==='first'?'last':'first'):initialFocus;
    const item=stage==='reopen'?(wanted==='first'?'a':'b'):(wanted==='first'?'c':'d');
    expect(result).toEqual({result:true,open:true,trigger:true,expanded:'true',visible:true,items:[prefix+' first',prefix+' last'],focused:prefix+' '+wanted,
     nested:stage==='reopen'?true:null,entered:1,events:[item],closed:true});
    expect(errors).toEqual([]);
   });
  }
 }
}
