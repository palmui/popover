import {test,expect} from './coverage-fixture.mjs';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('native popover positions, restores focus on Escape and cleans up owned attributes',async({page})=>{
 const trigger=page.locator('#trigger'), panel=page.locator('#panel');
 await trigger.click();
 await expect(panel).toBeVisible();
 await expect(page.getByRole('textbox',{name:'Name'})).toBeFocused();
 await expect(trigger).toHaveAttribute('aria-expanded','true');
 await expect(trigger).toHaveAttribute('aria-controls','panel');
 expect(await panel.evaluate(el=>el.matches(':popover-open'))).toBe(true);
 await page.keyboard.press('Escape');
 await expect(panel).toBeHidden(); await expect(trigger).toBeFocused();
 await expect(trigger).toHaveAttribute('aria-expanded','false');
 await expect(trigger).not.toHaveAttribute('aria-controls');
 await trigger.click(); await page.locator('#outside').click(); await expect(panel).toBeHidden(); await expect(page.locator('#outside')).toBeFocused();
 await page.evaluate(()=>window.popover.destroy());
 await expect(trigger).not.toHaveAttribute('aria-expanded'); await expect(panel).not.toHaveAttribute('popover');
});
test('tooltip escapes text, preserves description, dismisses and disposes',async({page})=>{
 const trigger=page.locator('#tip');
 await trigger.focus();
 const tip=page.getByRole('tooltip'); await expect(tip).toBeVisible(); await expect(tip).toHaveText('<safe>');
 const id=await tip.getAttribute('id');expect(id).toBeTruthy();expect(id).not.toBe('hint');
 expect((await trigger.getAttribute('aria-describedby')).split(/\s+/)).toEqual(['hint',id]);
 expect(await tip.evaluate(el=>el.getRootNode().getElementById(el.id)===el)).toBe(true);
 await page.keyboard.press('Escape'); await expect(tip).toBeHidden();
 await page.evaluate(()=>{window.tooltip.dispose();window.tooltip.dispose();});
 await expect(trigger).toHaveAttribute('aria-describedby','hint'); await expect(page.locator('.palm-ui-tooltip')).toHaveCount(0);
});

test('native dropdown skips disabled items, wraps and restores focus',async({page})=>{
 const trigger=page.locator('#menu-trigger');await trigger.click();
 const menu=page.getByRole('menu');await expect(menu).toBeVisible();
 await expect(page.getByRole('menuitem',{name:'Edit'})).toBeFocused();
 await page.keyboard.press('ArrowDown');await expect(page.getByRole('menuitem',{name:'<Delete>'})).toBeFocused();
 await page.keyboard.press('ArrowDown');await expect(page.getByRole('menuitem',{name:'Edit'})).toBeFocused();
 await page.keyboard.press('Enter');await expect(menu).toBeHidden();await expect(trigger).toBeFocused();
 expect(await page.evaluate(()=>window.chosen)).toEqual([['edit','menu-trigger']]);
 await trigger.click();await page.keyboard.press('Escape');await expect(trigger).toBeFocused();
});
test('context-only trigger and disposal preserve caller markup and attributes',async({page})=>{
 const trigger=page.locator('#menu-second');await trigger.click();await expect(page.getByRole('menu')).toBeHidden();
 await trigger.click({button:'right'});await expect(page.getByRole('menu')).toBeVisible();
 await expect(trigger).toHaveAttribute('aria-expanded','true');
 await page.keyboard.press('End');await page.keyboard.press('Enter');
 expect(await page.evaluate(()=>window.chosen)).toEqual([['delete','menu-second']]);
 await page.evaluate(()=>{window.unbind();window.menu.destroy();window.menu.destroy();});
 await expect(page.locator('#menu-trigger')).not.toHaveAttribute('aria-haspopup');
 await expect(trigger).not.toHaveAttribute('aria-expanded');
 await expect(page.locator('#menu-host')).toBeAttached();
 await expect(page.locator('.palm-ui-dropdown-menu')).toHaveCount(0);
});

test('native dropdown renders optional decorative icons without changing accessible item labels',async({page})=>{
 await page.evaluate(()=>window.menu.update({renderIcon:(item,document)=>{if(item.id!=='edit')return null;const icon=document.createElement('span');icon.textContent='✎';return icon;}}));
 await page.locator('#menu-trigger').click();
 const edit=page.getByRole('menuitem',{name:'Edit',exact:true});
 await expect(edit.locator('.palm-ui-dropdown-menu__icon')).toHaveAttribute('aria-hidden','true');
 await expect(edit.locator('.palm-ui-dropdown-menu__icon')).toHaveText('✎');
 await expect(page.getByRole('menuitem',{name:'<Delete>'}).locator('.palm-ui-dropdown-menu__icon')).toHaveCount(0);
 await page.keyboard.press('Escape');
 await page.locator('#menu-trigger').click();
 await expect(edit.locator('.palm-ui-dropdown-menu__icon')).toHaveCount(1);
});

test('native popover and dropdown reveal use theme motion tokens and reduced-motion bypass',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.evaluate(()=>{document.documentElement.style.setProperty('--palm-motion-duration-fast','1000ms');document.documentElement.style.setProperty('--palm-motion-duration-normal','1000ms');window.popover.show();});
 const panel=page.locator('#panel');
 await expect(panel).toBeVisible();
 const frames=await panel.evaluate(el=>el.getAnimations().flatMap(animation=>animation.effect.getKeyframes()));
 expect(frames.some(frame=>frame.clipPath&&frame.opacity!==undefined)).toBe(true);
 await page.keyboard.press('Escape');
 await expect(panel).toBeHidden();
 await page.evaluate(()=>window.menu.open(document.getElementById('menu-trigger')));
 const menu=page.getByRole('menu');
 await expect(menu).toBeVisible();
 const menuFrames=await menu.evaluate(el=>el.getAnimations().flatMap(animation=>animation.effect.getKeyframes()));
 expect(menuFrames.some(frame=>frame.clipPath&&frame.opacity!==undefined)).toBe(true);
 await page.keyboard.press('Escape');await expect(menu).toBeHidden();
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.evaluate(()=>window.popover.show());await expect(panel).toBeVisible();
 expect(await panel.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
 await page.keyboard.press('Escape');
 await page.evaluate(()=>window.menu.open(document.getElementById('menu-trigger')));
 await expect(menu).toBeVisible();
 expect(await menu.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
 await page.keyboard.press('Escape');
 await page.evaluate(()=>window.popover.destroy());
 await expect(panel).not.toHaveAttribute('data-palm-native-motion');
});

test('native popup closing is inert, restores focus, and cannot hide a reopened surface',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.evaluate(()=>{document.documentElement.style.setProperty('--palm-motion-duration-fast','500ms');window.popover.show();});
 const panel=page.locator('#panel'),trigger=page.locator('#trigger');
 await expect(panel).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(trigger).toHaveAttribute('aria-expanded','false');
 await expect(trigger).toBeFocused();
 await expect(panel).toHaveAttribute('inert','');
 await expect(panel).toHaveAttribute('data-palm-popup-closing','');
 await page.evaluate(()=>window.popover.show());
 await expect(panel).not.toHaveAttribute('inert');
 await expect(trigger).toHaveAttribute('aria-expanded','true');
 await page.waitForTimeout(600);
 await expect(panel).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(panel).toBeHidden();
 await expect(panel).not.toHaveAttribute('inert');
 await page.evaluate(()=>window.menu.open(document.getElementById('menu-trigger')));
 const menu=page.locator('.palm-ui-dropdown-menu'),menuTrigger=page.locator('#menu-trigger');
 await expect(menu).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(menuTrigger).toBeFocused();
 await expect(menu).toHaveAttribute('inert','');
 await page.evaluate(()=>window.menu.open(document.getElementById('menu-trigger')));
 await expect(menu).not.toHaveAttribute('inert');
 await page.waitForTimeout(600);await expect(menu).toBeVisible();
 await page.keyboard.press('Escape');
 await page.evaluate(()=>window.menu.destroy());await expect(menu).toHaveCount(0);
 await page.evaluate(()=>window.popover.destroy());
 await expect(panel).not.toHaveAttribute('data-palm-popup-closing');
});

test('offscreen popover dismisses on initial measurement and releases its positioning ruler',async({page})=>{
 await page.evaluate(()=>{
   document.getElementById('root').style.marginTop='-2000px';
   window.popover.show();
 });
 const trigger=page.locator('#trigger'),panel=page.locator('#panel');
 await expect(trigger).toHaveAttribute('aria-expanded','false');
 await expect(panel).toBeHidden();
 await expect(panel.locator(':scope > span[aria-hidden=true]')).toHaveCount(0);
 await page.evaluate(()=>{
   document.getElementById('root').style.marginTop='100px';
   window.popover.show();
 });
 await expect(panel).toBeVisible();
 await expect(panel.locator(':scope > span[aria-hidden=true]')).toHaveCount(1);
 await page.evaluate(()=>window.popover.destroy());
 await expect(panel.locator(':scope > span[aria-hidden=true]')).toHaveCount(0);
});
test('a synchronous subscriber may reopen the popover without obsolete close notification',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.evaluate(()=>{
   window.changes=[];
   window.popover.update({onOpenChange:open=>window.changes.push(open)});
   window.popover.show();
   let reopen=true;
   window.popover.subscribe(()=>{
     if(reopen&&!window.popover.getSnapshot().open){reopen=false;window.popover.show();}
   });
   window.popover.close();
 });
 await expect(page.locator('#panel')).toBeVisible();
 await expect(page.locator('#trigger')).toHaveAttribute('aria-expanded','true');
 expect(await page.evaluate(()=>window.changes)).toEqual([true,true]);
 await expect(page.locator('#panel > span[aria-hidden=true]')).toHaveCount(1);
 await page.evaluate(()=>window.popover.destroy());
});

test('shared dropdown updates only its active and previous triggers',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 const result=await page.evaluate(()=>{
   const menu=window.menu,first=document.getElementById('menu-trigger'),second=document.getElementById('menu-second');
   const container=document.createElement('div');document.body.append(container);
   const fragment=document.createDocumentFragment(),buttons=[];
   for(let i=0;i<1000;i++){const button=document.createElement('button');button.textContent='Other '+i;fragment.append(button);buttons.push(button);}
   container.append(fragment);
   const release=buttons.map(button=>menu.bindTrigger(button,{contextOnly:true}));
   const observer=new MutationObserver(()=>{});
   observer.observe(container,{subtree:true,attributes:true});
   const transitions=[];
   menu.open(first);transitions.push([first.getAttribute('aria-expanded'),second.getAttribute('aria-expanded')]);
   menu.open(second);transitions.push([first.getAttribute('aria-expanded'),second.getAttribute('aria-expanded')]);
   menu.close(false);transitions.push([first.getAttribute('aria-expanded'),second.getAttribute('aria-expanded')]);
   const untouched=observer.takeRecords().length;
   const closed=buttons.every(button=>button.getAttribute('aria-expanded')==='false'&&!button.hasAttribute('aria-controls'));
   observer.disconnect();
   for(const detach of release)detach();
   const restored=buttons.every(button=>!button.hasAttribute('aria-expanded')&&!button.id);
   container.remove();
   return {untouched,closed,restored,transitions};
 });
 expect(result).toEqual({untouched:0,closed:true,restored:true,transitions:[['true','false'],['false','true'],['false','false']]});
});

test('native popover rejects detached markup before changing attributes',async({page})=>{
 const result=await page.evaluate(()=>{
   const root=document.createElement('div'),trigger=document.createElement('button'),panel=document.createElement('div'),content=document.createElement('div');
   panel.id='detached-panel';panel.append(content);root.append(trigger,panel);
   const before=root.outerHTML;
   let message='';
   try{window.mountPopover({root,trigger,panel,content}).destroy()}catch(error){message=error.message}
   return {message,unchanged:root.outerHTML===before};
 });
 expect(result.message).toMatch(/connected root/);
 expect(result.unchanged).toBe(true);
});

test('native popover generates shadow-local IDs and restores shadow-local focus',async({page})=>{
 await page.evaluate(()=>{
   const host=document.createElement('div');host.id='shadow-popover';host.style.cssText='position:fixed;top:20px;left:20px;z-index:10';
   document.body.append(host);
   const shadow=host.attachShadow({mode:'open'});
   const root=document.createElement('div'),trigger=document.createElement('button'),panel=document.createElement('div'),content=document.createElement('div'),input=document.createElement('input');
   trigger.textContent='Shadow trigger';input.setAttribute('aria-label','Shadow input');
   panel.style.cssText='position:fixed;margin:0;padding:0';content.style.cssText='width:180px;height:60px';
   content.append(input);panel.append(content);root.append(trigger,panel);shadow.append(root);
   window.shadowPopover=window.mountPopover({root,trigger,panel,content,initialFocus:'input'});
   window.shadowState=()=>({id:panel.id,localId:shadow.getElementById(panel.id)===panel,controls:trigger.getAttribute('aria-controls'),open:window.shadowPopover.getSnapshot().open,inputFocused:shadow.activeElement===input,triggerFocused:shadow.activeElement===trigger});
 });
 const host=page.locator('#shadow-popover'),trigger=host.getByRole('button',{name:'Shadow trigger'});
 await trigger.click();
 await expect(host.getByRole('textbox',{name:'Shadow input'})).toBeFocused();
 const open=await page.evaluate(()=>window.shadowState());
 expect(open.id).toMatch(/^palm-ui-popover-/);
 expect(open.localId).toBe(true);
 expect(open.controls).toBe(open.id);
 expect(open.open).toBe(true);
 await page.keyboard.press('Escape');
 await expect(trigger).toBeFocused();
 expect(await page.evaluate(()=>window.shadowState())).toMatchObject({open:false,triggerFocused:true,controls:null});
 await page.evaluate(()=>window.shadowPopover.destroy());
 expect(await page.evaluate(()=>window.shadowState().id)).toBe('');
});

test('closed nested shadow trees distinguish internal interaction, shadow siblings and document outside clicks',async({page})=>{
 const result=await page.evaluate(()=>{
   const outer=document.createElement('div');outer.style.cssText='position:fixed;top:20px;left:20px';
   document.body.append(outer);
   const outerTree=outer.attachShadow({mode:'closed'}),inner=document.createElement('div'),outerSibling=document.createElement('button');
   outerTree.append(inner,outerSibling);
   const tree=inner.attachShadow({mode:'closed'});
   const root=document.createElement('div'),trigger=document.createElement('button'),panel=document.createElement('div'),content=document.createElement('div'),input=document.createElement('input'),sibling=document.createElement('button');
   trigger.textContent='Trigger';sibling.textContent='Sibling';
   panel.style.cssText='position:fixed;margin:0;padding:0';content.style.cssText='width:180px;height:60px';
   content.append(input);panel.append(content);root.append(trigger,panel);tree.append(root,sibling);
   const binding=window.mountPopover({root,trigger,panel,content,initialFocus:'input'});
   const open=()=>binding.getSnapshot().open;
   const down=element=>element.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true}));
   try{
     binding.show();
     const focused=tree.activeElement===input;
     down(input);
     const internal=open();
     down(sibling);const siblingClosed=!open();
     binding.show();down(outerSibling);const outerClosed=!open();
     binding.show();down(document.getElementById('outside'));const documentClosed=!open();
     binding.show();input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,composed:true}));
     const restored=tree.activeElement===trigger&&!open();
     return {focused,internal,siblingClosed,outerClosed,documentClosed,restored};
   }finally{binding.destroy();outer.remove();}
 });
 expect(result).toEqual({focused:true,internal:true,siblingClosed:true,outerClosed:true,documentClosed:true,restored:true});
});

for (const mode of ['open','closed']) {
 test('dropdown retains keyboard focus and distinguishes outside events in '+mode+' nested shadow roots',async({page})=>{
  const result=await page.evaluate(async mode=>{
   const {mountDropdownMenu}=await import('/dist/index.js');
   const outer=document.createElement('div');document.body.prepend(outer);
   const enclosing=outer.attachShadow({mode:'closed'}),inner=document.createElement('div');enclosing.append(inner);
   const root=inner.attachShadow({mode}),style=document.createElement('style');style.textContent='.palm-ui-dropdown-menu{position:fixed;inset:auto;margin:0}.palm-ui-dropdown-menu__item{display:block}';
   const trigger=document.createElement('button'),host=document.createElement('div'),sibling=document.createElement('button');
   trigger.textContent='Menu';sibling.textContent='Outside';root.append(style,trigger,host,sibling);
   const groups=[{id:'g',items:[{id:'first',label:'First'},{id:'second',label:'Second'}]}];
   const menu=mountDropdownMenu(host,{groups});menu.bindTrigger(trigger);
   const pointer=target=>target.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true}));
   try {
    menu.open(trigger);const first=root.activeElement?.textContent;
    root.activeElement?.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,composed:true}));
    const second=root.activeElement?.textContent;
    pointer(root.activeElement);const inside=menu.isOpenFor(trigger);
    menu.update({groups:[{id:'g',items:[{id:'first',label:'First'},{id:'second',label:'Updated'}]}]});
    const retained=root.activeElement?.textContent;
    pointer(sibling);const siblingClosed=!menu.isOpenFor(trigger);
    menu.open(trigger);pointer(document.body);const documentClosed=!menu.isOpenFor(trigger);
    menu.open(trigger);sibling.focus();const focusClosed=!menu.isOpenFor(trigger);
    return {first,second,inside,retained,siblingClosed,documentClosed,focusClosed};
   } finally {menu.destroy();outer.remove();}
  },mode);
  expect(result).toEqual({first:'First',second:'Second',inside:true,retained:'Updated',siblingClosed:true,documentClosed:true,focusClosed:true});
 });
}

for (const mode of ['open','closed']) {
 test('anchored surfaces update on shadow ancestor scroll but not their own scroll in '+mode+' roots',async({page})=>{
  const result=await page.evaluate(async mode=>{
   const {observeAnchoredPosition}=await import('/dist/index.js');
   const outer=document.createElement('div');outer.style.cssText='position:fixed;top:24px;left:24px;width:320px';document.body.append(outer);
   const enclosing=outer.attachShadow({mode:'closed'}),outerScroll=document.createElement('div'),inner=document.createElement('div');
   outerScroll.style.cssText='height:250px;overflow:auto';inner.style.cssText='display:block;height:500px';outerScroll.append(inner);enclosing.append(outerScroll);
   const root=inner.attachShadow({mode}),scroll=document.createElement('div'),space=document.createElement('div'),anchor=document.createElement('button');
   scroll.style.cssText='height:180px;overflow:auto';space.style.cssText='height:420px;padding-top:100px';anchor.textContent='Anchor';space.append(anchor);scroll.append(space);root.append(scroll);
   const panel=document.createElement('div'),content=document.createElement('div');panel.setAttribute('popover','manual');panel.style.cssText='position:fixed;inset:auto;margin:0;overflow:auto;max-height:80px';content.style.cssText='width:180px;height:120px';panel.append(content);root.append(panel);panel.showPopover();
   const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   let updates=0,positions=[],dismissals=0,binding;
   try {
    binding=observeAnchoredPosition({anchor,panel,content,onPosition(p){updates++;positions.push(p.top);panel.style.top=p.top+'px';panel.style.left=p.left+'px'},onDismiss(){dismissals++}});
    await frames();const before=positions.at(-1),initial=updates,anchorBefore=anchor.getBoundingClientRect().bottom;
    scroll.scrollTop=25;await frames();const innerDelta=positions.at(-1)-before;
    const innerChanged=scroll.scrollTop===25&&innerDelta===-25&&anchor.getBoundingClientRect().bottom-anchorBefore===-25&&updates>initial;
    const afterInner=positions.at(-1);outerScroll.scrollTop=10;await frames();
    const outerChanged=outerScroll.scrollTop===10&&positions.at(-1)-afterInner===-10&&anchor.getBoundingClientRect().bottom-anchorBefore===-35;
    await frames();const beforePanel=updates;panel.scrollTop=15;await frames();const ignored=panel.scrollTop===15&&updates===beforePanel;
    binding.destroy();const afterDestroy=updates;scroll.scrollTop=40;await frames();const stopped=updates===afterDestroy;
    binding=observeAnchoredPosition({anchor,panel,content,scrollBehavior:'dismiss',onPosition(){},onDismiss(){dismissals++}});
    scroll.scrollTop=45;await frames();const dismissed=dismissals===1;
    return {innerChanged,outerChanged,ignored,stopped,dismissed};
   } finally {binding?.destroy();outer.remove();}
  },mode);
  expect(result).toEqual({innerChanged:true,outerChanged:true,ignored:true,stopped:true,dismissed:true});
 });
}

for (const mode of ['open','closed']) {
 test('tooltip tracks non-composed shadow scrolling and restores its description on dispose in '+mode+' roots',async({page})=>{
  const result=await page.evaluate(async mode=>{
   const {mountTooltip}=await import('/dist/index.js');
   const outer=document.createElement('div');outer.style.cssText='position:fixed;left:24px;top:24px;width:300px';document.body.append(outer);
   const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);
   const root=inner.attachShadow({mode}),scroll=document.createElement('div'),space=document.createElement('div'),anchor=document.createElement('button');
   scroll.style.cssText='height:240px;overflow:auto';space.style.cssText='height:500px;padding-top:100px';anchor.textContent='Tip';anchor.setAttribute('aria-describedby','existing');
   space.append(anchor);scroll.append(space);root.append(scroll);
   const binding=mountTooltip(anchor,{text:'Help',openDelay:0,closeDelay:0});
   const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   try {
    anchor.focus();await frames();const popup=root.querySelector('[role=tooltip]'),before=parseFloat(popup.style.top);
    const opened=popup.matches(':popover-open'),local=root.getElementById(popup.id)===popup;
    const anchorBefore=anchor.getBoundingClientRect().top;
    scroll.scrollTop=25;await frames();
    const moved=scroll.scrollTop===25&&anchor.getBoundingClientRect().top-anchorBefore===-25&&Math.abs(parseFloat(popup.style.top)-before+25)<.1;
    anchor.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,composed:true,cancelable:true}));
    const closed=!popup.matches(':popover-open');binding.dispose();
    return {opened,local,moved,closed,removed:!popup.isConnected,description:anchor.getAttribute('aria-describedby')};
   }finally{binding.dispose();outer.remove();}
  },mode);
  expect(result).toEqual({opened:true,local:true,moved:true,closed:true,removed:true,description:'existing'});
 });
}

test('dropdown accepts detached trigger registration and restores original attributes',async({page})=>{
 const result=await page.evaluate(async()=>{
  const {mountDropdownMenu}=await import('/dist/index.js');
  const outer=document.createElement('div');document.body.prepend(outer);
  const root=outer.attachShadow({mode:'closed'}),host=document.createElement('div'),trigger=document.createElement('button'),sibling=document.createElement('button');
  trigger.textContent='Menu';trigger.setAttribute('aria-expanded','mixed');root.append(host,sibling);
  const menu=mountDropdownMenu(host,{groups:[{id:'one',items:[{id:'a',label:'Action'}]}]});
  try{
   const release=menu.bindTrigger(trigger);
   const bound=!!trigger.id&&trigger.getAttribute('aria-haspopup')==='menu';
   const rejected=!menu.open(trigger);
   root.prepend(trigger);const opened=menu.open(trigger);
   const inside=root.activeElement?.textContent==='Action';
   sibling.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true}));
   const closed=!menu.getSnapshot().open;
   release();release();
   return {bound,rejected,opened,inside,closed,restored:!trigger.id&&trigger.getAttribute('aria-expanded')==='mixed'&&!trigger.hasAttribute('aria-haspopup')};
  }finally{menu.destroy();outer.remove();}
 });
 expect(result).toEqual({bound:true,rejected:true,opened:true,inside:true,closed:true,restored:true});
});

for (const mode of ['open','closed']) {
 test('outside interaction distinguishes a shadow host from its protected descendants in '+mode+' roots',async({page})=>{
  const result=await page.evaluate(async mode=>{
   const {listenOutside}=await import('/dist/index.js');
   const outer=document.createElement('div');document.body.prepend(outer);
   const enclosing=outer.attachShadow({mode:'closed'}),inner=document.createElement('div');enclosing.append(inner);
   const tree=inner.attachShadow({mode}),surface=document.createElement('div'),protectedButton=document.createElement('button'),slot=document.createElement('slot'),sibling=document.createElement('button');
   slot.name='content';surface.append(protectedButton,slot);tree.append(surface,sibling);
   const slotted=document.createElement('button'),unslotted=document.createElement('button');slotted.slot='content';inner.append(slotted,unslotted);
   const event=new PointerEvent('pointerdown',{bubbles:true,composed:true});
   const counts=[];let calls=0;
   const stop=listenOutside(surface,()=>calls++);
   const send=target=>{target.dispatchEvent(event);counts.push(calls)};
   try{
    send(protectedButton);send(slotted);send(sibling);send(inner);send(outer);send(unslotted);send(sibling);
    inner.dispatchEvent(new FocusEvent('focusin',{bubbles:true,composed:true}));counts.push(calls);
    stop();send(sibling);send(outer);
    return counts;
   }finally{stop();outer.remove();}
  },mode);
  expect(result).toEqual([0,0,1,2,3,4,5,6,6,6]);
 });
}


// Actual browser focus and native top-layer state, including enclosing closed
// shadow trees. No mocking of focus(), positioning or the focus helpers.
const popupFocusCases=[
 ['initial-programmatic',true,'A',1,[true],[true]],
 ['initial-normal',true,'A',1,[true],[true]],
 ['initial-close',false,'sibling',1,[false],[true,false]],
 ['initial-destroy',false,'sibling',1,[false],[true,false]],
 ['initial-reopen',true,'B',1,[false,true],[true,false,true]],
 ['initial-inside',true,'inside',1,[true],[true]],
 ['initial-outside',true,'outside',1,[true],[true]],
 ['close-normal',false,'trigger',0,[true,false],[true,false]],
 ['event-sibling',false,'sibling',1,[true,false],[true,false]],
 ['event-outside',false,'outside',1,[true,false],[true,false]],
 ['subscriber-sibling',false,'sibling',1,[true,false],[true,false]],
 ['subscriber-outside',false,'outside',1,[true,false],[true,false]],
];
for(const mode of ['document','open','closed']){
 for(const [scenario,open,focus,entered,events,notified] of popupFocusCases){
  test('popover preserves current focus intent: '+scenario+' in '+mode,async({page})=>{
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   const result=await page.evaluate(async({mode,scenario})=>{
    const {mountPopover}=await import('/dist/index.js');
    const outside=document.createElement('button');outside.textContent='Outside';outside.style.cssText='position:fixed;left:8px;top:8px';document.body.append(outside);
    const outer=document.createElement('div');outer.style.cssText='position:fixed;left:50px;top:80px;width:500px';document.body.append(outer);
    let root=outer;
    if(mode!=='document'){
     const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);
     root=inner.attachShadow({mode});
    }
    const style=document.createElement('style');style.textContent='[popover]{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}[popover][hidden]{display:none!important}.popup-content{width:200px}';root.append(style);
    const host=document.createElement('div'),trigger=document.createElement('button'),inside=document.createElement('button'),sibling=document.createElement('button'),panel=document.createElement('div'),content=document.createElement('div'),a=document.createElement('input'),b=document.createElement('input');
    trigger.textContent='Trigger';inside.textContent='Inside root';sibling.textContent='Sibling';a.setAttribute('aria-label','A');b.setAttribute('aria-label','B');content.className='popup-content';panel.append(content);content.append(a,b);host.append(trigger,inside,panel);root.append(host,sibling);
    // When destroyed, caller-owned markup can be visible and focusable again.
    if(scenario!=='initial-destroy')panel.hidden=true;
    let binding,armed=false,entered=0,dead=false,events=[],notified=[];
    const chooseFocus=()=>{
     if(scenario==='initial-close'){binding.close(false);sibling.focus();}
     if(scenario==='initial-destroy'){binding.destroy();dead=true;sibling.focus();}
     if(scenario==='initial-reopen'){binding.close(false);binding.update({initialFocus:'input[aria-label="B"]'});binding.show();}
     if(scenario==='initial-inside')inside.focus();
     if(scenario==='initial-outside')outside.focus();
    };
    binding=mountPopover({root:host,trigger,panel,content,closeOnOutside:false,
     initialFocus:()=>{if(armed&&scenario.startsWith('initial-')){armed=false;entered++;chooseFocus();}return a;},
     onOpenChange:open=>{events.push(open);if(!open&&armed&&scenario.startsWith('event-')){armed=false;entered++;(scenario.endsWith('outside')?outside:sibling).focus();}}});
    const stop=binding.subscribe(()=>{const state=binding.getSnapshot().open;notified.push(state);if(!state&&armed&&scenario.startsWith('subscriber-')){armed=false;entered++;(scenario.endsWith('outside')?outside:sibling).focus();}});
    function read(){
     const tree=mode==='document'?document:root,active=tree.activeElement;
     return {open:binding.getSnapshot().open,visible:panel.matches(':popover-open')&&!panel.hidden,aria:trigger.getAttribute('aria-expanded'),controls:trigger.hasAttribute('aria-controls'),
      focus:document.activeElement===outside?'outside':active===trigger?'trigger':active===a?'A':active===b?'B':active===inside?'inside':active===sibling?'sibling':'other',
      entered,events:[...events],notified:[...notified],dead,restored:!panel.hasAttribute('popover')};
    }
    try{
     if(scenario==='initial-programmatic')outside.focus();else trigger.focus();
     if(scenario.startsWith('initial-')){armed=true;binding.show();}
     else{binding.show();armed=true;binding.close();}
     return read();
    }finally{stop();binding.destroy();outer.remove();outside.remove();}
   },{mode,scenario});
   const destroyed=scenario==='initial-destroy';
   expect(result).toEqual({open,visible:open,aria:destroyed?null:String(open),controls:open,focus,entered,events,notified,dead:destroyed,restored:destroyed});
   expect(errors).toEqual([]);
  });
 }
}


for(const mode of ['document','open','closed']){
 for(const stage of ['blur','before-close','before-open']){
  for(const action of stage==='before-open'?['destroy','close','disable','prevent']:['destroy','close','disable']){
   test('popover native transition '+stage+' respects '+action+' in '+mode,async({page})=>{
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const result=await page.evaluate(async({mode,stage,action})=>{
     const {mountPopover}=await import('/dist/index.js');
     const outer=document.createElement('div');outer.style.cssText='position:fixed;left:50px;top:80px;width:500px';document.body.append(outer);
     let root=outer;
     if(mode!=='document'){
      const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);root=inner.attachShadow({mode});
     }
     const style=document.createElement('style');style.textContent='[popover]{position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box}[popover][hidden]{display:none!important}.popup-content{width:200px}';root.append(style);
     const host=document.createElement('div'),trigger=document.createElement('button'),panel=document.createElement('div'),content=document.createElement('div'),input=document.createElement('input');
     trigger.textContent='Trigger';content.className='popup-content';panel.append(content);content.append(input);host.append(trigger,panel);root.append(host);
     panel.hidden=action!=='destroy';trigger.setAttribute('aria-expanded','mixed');
     let armed=false,entered=0,events=[],notified=[],error=null,innerError=null;
     const binding=mountPopover({root:host,trigger,panel,content,initialFocus:'input',onOpenChange:open=>events.push(open)});
     const stop=binding.subscribe(()=>notified.push(binding.getSnapshot().open));
     function act(event){
      if(!armed)return;armed=false;entered++;
      try{
       if(action==='destroy')binding.destroy();
       if(action==='close')binding.close(false);
       if(action==='disable')binding.update({disabled:true});
       if(action==='prevent')event.preventDefault();
      }catch(e){innerError=e.message;}
     }
     function read(){return {open:binding.getSnapshot().open,visible:panel.matches(':popover-open')&&!panel.hidden,aria:trigger.getAttribute('aria-expanded'),controls:trigger.hasAttribute('aria-controls'),
      entered,events:[...events],notified:[...notified],restored:!panel.hasAttribute('popover'),hidden:panel.hidden,error,innerError};}
     try{
      trigger.focus();
      if(stage==='before-open'){
       panel.addEventListener('beforetoggle',e=>{if(e.newState==='open')act(e);});
       armed=true;try{binding.show();}catch(e){error=e.message;}
      }else{
       binding.show();
       if(stage==='blur')input.addEventListener('blur',act);
       else panel.addEventListener('beforetoggle',e=>{if(e.newState==='closed')act(e);});
       armed=true;try{binding.close();}catch(e){error=e.message;}
      }
      const after=read();
      let recovery=null;
      if(action!=='destroy'){binding.update({disabled:false});binding.show();recovery=read();}
      return {after,recovery};
     }finally{stop();binding.destroy();outer.remove();}
    },{mode,stage,action});
    const destroyed=action==='destroy',notifications=stage==='before-open'?[]:[true,false];
    const expected={open:false,visible:false,aria:destroyed?'mixed':'false',controls:false,entered:1,
     events:notifications,notified:notifications,restored:destroyed,hidden:!destroyed,error:null,innerError:null};
    expect(result.after).toEqual(expected);
    expect(result.recovery).toEqual(destroyed?null:{...expected,open:true,visible:true,aria:'true',controls:true,hidden:false,
     events:[...notifications,true],notified:[...notifications,true]});
    expect(errors).toEqual([]);
   });
  }
 }
}

test('public menu focus helpers skip disabled, hidden and inert items',async({page})=>{
 const result=await page.evaluate(async()=>{
  const {menuItems,focusMenuItem}=await import('/dist/index.js');
  const menu=document.createElement('div'),outside=document.createElement('button');document.body.append(menu,outside);
  function item(id,parent=menu){const b=document.createElement('button');b.id=id;b.className='palm-ui-dropdown-menu__item';b.textContent=id;parent.append(b);return b;}
  const a=item('a'),disabled=item('disabled');disabled.disabled=true;
  const hiddenGroup=document.createElement('div');hiddenGroup.hidden=true;menu.append(hiddenGroup);item('hidden',hiddenGroup);
  const b=item('b'),inert=document.createElement('div');inert.inert=true;menu.append(inert);item('inert',inert);
  const fieldset=document.createElement('fieldset');fieldset.disabled=true;menu.append(fieldset);item('fieldset-disabled',fieldset);
  const c=item('c');
  try{
   outside.focus();
   const sequence=[];
   for(const key of ['ArrowDown','ArrowDown','ArrowDown','ArrowDown','ArrowUp','Home','End']){
    if(!focusMenuItem(menu,key))throw Error('Focus helper refused '+key);
    sequence.push(document.activeElement.id);
   }
   const eligible=menuItems(menu).map(node=>node.id);
   a.disabled=b.disabled=c.disabled=true;outside.focus();
   const empty=focusMenuItem(menu,'ArrowDown');
   return {eligible,sequence,empty,outside:document.activeElement===outside};
  }finally{menu.remove();outside.remove();}
 });
 expect(result).toEqual({eligible:['a','b','c'],sequence:['a','b','c','a','c','a','c'],empty:false,outside:true});
});
