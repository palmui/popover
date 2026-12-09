import {test,expect} from './coverage-fixture.mjs';

test.beforeEach(async({page})=>{
 await page.goto('/tests/browser/link.html');
 await expect(page.locator('body')).toHaveAttribute('data-ready','true');
});

// Native beforetoggle and focus reactions; inspect the public binding,
// accessible trigger state, real top layer, and ability to reopen.
const transitionCases=['open-normal','open-prevent','open-close','open-destroy','open-update',
 'close-normal','close-close','close-destroy','close-update','close-reopen',
 'escape-normal','escape-update','escape-destroy','escape-reopen','escape-outside'];
for(const mode of ['document','open','closed']){
 for(const scenario of transitionCases){
  test('link preview transition '+scenario+' in '+mode,async({page})=>{
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   const result=await page.evaluate(async({mode,scenario})=>{
    const {mountLink}=await import('/dist/index.js');
    const outer=document.createElement('div');outer.style.cssText='position:fixed;left:60px;top:80px;width:300px';document.body.append(outer);
    let root=outer;
    if(mode!=='document'){
     const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);root=inner.attachShadow({mode});
    }
    const style=document.createElement('style');style.textContent='.palm-ui-link-preview__popup{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}.palm-ui-link-preview__content{display:block;width:220px}.palm-ui-link-preview__row{display:flex}.palm-ui-link-preview__trigger{display:inline-block}';root.append(style);
    const host=document.createElement('div'),sibling=document.createElement('button');sibling.textContent='Other';root.append(host,sibling);
    const link=mountLink(host,{href:'https://example.test/old',text:'Link',preview:true,previewLabels:{preview:'Preview',copy:'Copy',copied:'Copied',copyError:'Failed'}});
    const trigger=host.querySelector('button'),panel=()=>host.querySelector('[role=group]');
    const active=()=> (mode==='document'?document:root).activeElement;
    const read=()=>{
     const popup=panel(),controls=trigger.getAttribute('aria-controls');
     const relation=popup?Boolean(controls&&controls===popup.id&&popup.getRootNode().getElementById(controls)===popup):controls===null;
     return {open:link.open,visible:!!popup&&popup.matches(':popover-open')&&getComputedStyle(popup).visibility==='visible'&&popup.getBoundingClientRect().width>0&&popup.getBoundingClientRect().height>0,panel:!!popup,
      aria:trigger.getAttribute('aria-expanded'),controls:controls!==null,relation,url:popup?.querySelector('a')?.href??null,status:popup?.querySelector('[role=status]')?.textContent??null,
      anchor:link.element.isConnected,focus:active()===trigger?'trigger':active()===sibling?'sibling':active()===link.element?'anchor':popup?.contains(active())?'panel':'other'};
    };
    const escape=target=>{const event=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,composed:true,cancelable:true});target.dispatchEvent(event);return event.defaultPrevented;};
    let entered=0,armed=true,dead=false,innerError=null,error=null;
    const stage=scenario.split('-')[0],action=scenario.slice(stage.length+1);
    function handoff(event){
     if(!armed)return;armed=false;entered++;
     try{
      if(action==='prevent')event.preventDefault();
      if(action==='close')link.close();
      if(action==='destroy'){dead=true;link.destroy();}
      if(action==='update')link.update({href:'https://example.test/new'});
      if(action==='reopen'){link.close();trigger.click();}
      if(action==='outside')sibling.focus();
     }catch(e){innerError=e.message;}
    }
    const handler=e=>{if(e.target.getAttribute('role')==='group'&&e.newState===(stage==='open'?'open':'closed'))handoff(e);};
    try{
     if(stage==='open'){root.addEventListener('beforetoggle',handler,true);trigger.focus();trigger.click();}
     else{
      trigger.focus();trigger.click();if(!link.open)throw Error('baseline opening failed');
      if(stage==='escape'){
       panel().querySelector('button').focus();trigger.addEventListener('focus',handoff,{once:true});escape(panel().querySelector('button'));
      }else{root.addEventListener('beforetoggle',handler,true);link.close();}
     }
    }catch(e){error=e.message;}
    try{
     const after=read(),eaten=escape(sibling),following=read();
     let recovery=null;if(!dead){link.close();trigger.click();recovery=read();}
     link.destroy();const remaining=host.children.length;
     return {after,following,eaten,recovery,entered,error,innerError,remaining};
    }finally{link.destroy();root.removeEventListener('beforetoggle',handler,true);outer.remove();}
   },{mode,scenario});
   const opened=['open-normal','close-reopen','escape-reopen'].includes(scenario),dead=scenario.endsWith('destroy');
   const expected={open:opened,visible:opened,panel:opened,aria:String(opened),controls:opened,relation:true,
    url:opened?'https://example.test/old':null,status:opened?'':null,anchor:!dead,focus:dead?'other':scenario==='escape-outside'?'sibling':'trigger'};
   expect(result).toMatchObject({after:expected,eaten:opened,entered:1,error:null,innerError:null,remaining:0,
    following:{open:false,visible:false,panel:false,aria:'false',controls:false,relation:true}});
   if(dead)expect(result.recovery).toBeNull();
   else expect(result.recovery).toMatchObject({open:true,visible:true,panel:true,aria:'true',controls:true,relation:true,
    url:'https://example.test/'+(scenario.endsWith('update')?'new':'old'),status:''});
   expect(errors).toEqual([]);
  });
 }
}

// The clipboard is the external system boundary. Control its completion order,
// assert the actual requested URLs and visible status rather than internal tokens.
const copyCases={
 'newest-success':['Copied','Copied'],
 'newest-failure':['Failed','Failed'],
 'older-first':['','Failed'],
 'replace':['','Copied'],
 'reopen':['','Copied'],
 'destroy':[null],
 'single-success':['Copied'],
 'single-failure':['Failed'],
};
for(const mode of ['document','open','closed']){
 for(const [scenario,expected] of Object.entries(copyCases)){
  test('link preview clipboard '+scenario+' in '+mode,async({page})=>{
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   const result=await page.evaluate(async({mode,scenario})=>{
    const {mountLink}=await import('/dist/index.js');
    const outer=document.createElement('div');outer.style.cssText='position:fixed;left:60px;top:80px;width:300px';document.body.append(outer);
    let root=outer;
    if(mode!=='document'){
     const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);root=inner.attachShadow({mode});
    }
    const style=document.createElement('style');style.textContent='.palm-ui-link-preview__popup{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}.palm-ui-link-preview__content{display:block;width:220px}.palm-ui-link-preview__trigger{display:inline-block}';root.append(style);
    const host=document.createElement('div');root.append(host);
    const previous=Object.getOwnPropertyDescriptor(navigator,'clipboard'),writes=[];
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText(value){return new Promise((resolve,reject)=>writes.push({value,resolve,reject}));}}});
    const link=mountLink(host,{href:'https://example.test/old',text:'Link',preview:true,previewLabels:{preview:'Preview',copy:'Copy',copied:'Copied',copyError:'Failed'}});
    const trigger=host.querySelector('button'),panel=()=>host.querySelector('[role=group]');
    const open=()=>trigger.click(),click=()=>panel().querySelector('button').click();
    const status=()=>panel()?.querySelector('[role=status]')?.textContent??null;
    const finish=async(index,success)=>{
     const entry=writes[index];if(success)entry.resolve();else entry.reject(Error('Rejected'));
     await Promise.resolve();await Promise.resolve();
    };
    const samples=[];
    try{
     open();click();
     if(scenario==='newest-success'){click();await finish(1,true);samples.push(status());await finish(0,false);samples.push(status());}
     else if(scenario==='newest-failure'){click();await finish(1,false);samples.push(status());await finish(0,true);samples.push(status());}
     else if(scenario==='older-first'){click();await finish(0,true);samples.push(status());await finish(1,false);samples.push(status());}
     else if(scenario==='replace'){link.update({href:'https://example.test/new'});open();click();await finish(0,true);samples.push(status());await finish(1,true);samples.push(status());}
     else if(scenario==='reopen'){link.close();open();await finish(0,false);samples.push(status());click();await finish(1,true);samples.push(status());}
     else if(scenario==='destroy'){link.destroy();await finish(0,true);samples.push(status());}
     else if(scenario==='single-success'){await finish(0,true);samples.push(status());}
     else if(scenario==='single-failure'){await finish(0,false);samples.push(status());}
     const state={samples,values:writes.map(w=>w.value),open:link.open};link.destroy();return {...state,remaining:host.children.length};
    }finally{link.destroy();if(previous)Object.defineProperty(navigator,'clipboard',previous);else delete navigator.clipboard;outer.remove();}
   },{mode,scenario});
   const values=Array(expected.length).fill('https://example.test/old');
   if(scenario==='replace')values[1]='https://example.test/new';
   expect(result).toEqual({samples:expected,values,open:scenario!=='destroy',remaining:0});
   expect(errors).toEqual([]);
  });
 }
}
