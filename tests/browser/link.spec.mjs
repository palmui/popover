import {test,expect} from './coverage-fixture.mjs';
test.beforeEach(async({page})=>{await page.goto('/tests/browser/link.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true');});
test('preview is keyboard accessible, resolves relative URLs, isolates new tabs and restores focus',async({page})=>{
 const anchor=page.getByRole('link',{name:'Documentation'}),popup=page.getByRole('group',{name:'Preview'});
 await expect(anchor).toHaveAttribute('rel','nofollow noopener');await page.keyboard.press('Tab');await expect(anchor).toBeFocused();
 await expect(popup).toBeVisible();
 const expected=new URL('/docs?x=1',page.url()).href;
 await expect(popup.locator('a')).toHaveAttribute('href',expected);
 await expect(popup.locator('a')).toHaveAttribute('target','_blank');
 await expect(popup.locator('a')).toHaveAttribute('rel','noopener');
 // The dedicated trigger is intentionally hidden on hover-capable desktops.
 const trigger=page.locator('.palm-ui-link-preview__trigger');
 const id=await popup.getAttribute('id');expect(id).toBeTruthy();
 await expect(trigger).toHaveAttribute('aria-controls',id);
 await expect(trigger).toHaveAttribute('aria-expanded','true');
 await popup.getByRole('button',{name:'Copy'}).focus();await page.keyboard.press('Escape');
 await expect(popup).toHaveCount(0);await expect(anchor).toBeFocused();
 await anchor.hover();await expect(popup).toBeVisible();await page.locator('#outside').click();await expect(popup).toHaveCount(0);
});
test('preview excludes unsupported protocols, copies the actual URL and cleans up pending work',async({page})=>{
 await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied=text;}}});});
 const anchor=page.getByRole('link',{name:'Documentation'}),popup=page.getByRole('group',{name:'Preview'});
 await anchor.hover();await expect(popup).toBeVisible();await popup.getByRole('button',{name:'Copy'}).click();
 await expect(popup.getByRole('status')).toHaveText('Copied');
 expect(await page.evaluate(()=>window.copied)).toBe(new URL('/docs?x=1',page.url()).href);
 await page.evaluate(()=>window.api.link.update({href:'mailto:hello@example.test'}));
 await expect(popup).toHaveCount(0);await expect(page.locator('.palm-ui-link-preview__trigger')).toHaveCount(0);
 await page.evaluate(()=>window.api.link.update({href:'/new'}));
 await page.locator('#outside').hover();
 await anchor.hover();
 await expect(popup).toBeVisible();
 await expect(popup.locator('a')).toHaveAttribute('href',new URL('/new',page.url()).href);
 expect(await page.evaluate(()=>window.api.link.open)).toBe(true);
 const original=await popup.elementHandle();
 try{
  await page.evaluate(()=>{window.api.link.destroy();window.api.link.destroy();});
  await expect(anchor).toHaveCount(0);await expect(popup).toHaveCount(0);await expect(page.locator('#keep')).toHaveText('Keep');
  expect(await original.evaluate(node=>node.isConnected)).toBe(false);
  expect(await page.evaluate(()=>window.api.link.open)).toBe(false);
 }finally{await original.dispose();}
});

for(const mode of ['open','closed']){
 test('link preview retains internal focus and dismisses outside in '+mode+' nested shadow roots',async({page})=>{
  const result=await page.evaluate(async mode=>{
   const {mountLink}=await import('/dist/index.js');
   const outer=document.createElement('div');outer.style.cssText='position:fixed;top:100px;left:24px;width:300px';document.body.append(outer);
   const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);
   const root=inner.attachShadow({mode}),host=document.createElement('div'),sibling=document.createElement('button');
   sibling.textContent='Other';root.append(host,sibling);
   const link=mountLink(host,{href:'/docs',text:'Docs',preview:true});
   const trigger=host.querySelector('button'),pointer=target=>target.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true}));
   try{
    trigger.click();const opened=link.open;
    const panel=host.querySelector('[role=group]'),copy=panel.querySelector('button');
    pointer(copy);copy.focus();const inside=link.open&&root.activeElement===copy;
    copy.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,composed:true,cancelable:true}));
    const restored=!link.open&&root.activeElement===trigger;
    trigger.click();pointer(sibling);const siblingClosed=!link.open;
    trigger.click();pointer(document.body);const documentClosed=!link.open;
    trigger.click();host.querySelector('[role=group] button').focus();sibling.focus();const focusClosed=!link.open;
    return {opened,inside,restored,siblingClosed,documentClosed,focusClosed};
   }finally{link.destroy();outer.remove();}
  },mode);
  expect(result).toEqual({opened:true,inside:true,restored:true,siblingClosed:true,documentClosed:true,focusClosed:true});
 });
}
