import {test,expect} from './coverage-fixture.mjs';

test.beforeEach(async({page})=>{
 await page.setViewportSize({width:800,height:500});
 await page.goto('/tests/browser/fixture.html');
 await expect(page.locator('body')).toHaveAttribute('data-ready','true');
});

// The lower slot can contain exactly 160 CSS pixels, including borders.
// Adding 40px to its natural content should choose the larger upper slot,
// even when the clipped content's observed border-box size never changed.
for(const mode of ['document','open','closed']){
 for(const scenario of ['append','attribute','text','image','stable']){
  test('anchored content responds to '+scenario+' in '+mode,async({page})=>{
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   const result=await page.evaluate(async({mode,scenario})=>{
    const {observeAnchoredPosition}=await import('/dist/index.js');
    const outer=document.createElement('div');
    outer.style.cssText='position:fixed;left:40px;top:300px;--palm-popover-viewport-margin:12px;--palm-popover-popup-gap:8px';
    document.body.append(outer);
    let root=outer;
    if(mode!=='document'){
     const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);root=inner.attachShadow({mode});
    }
    const anchor=document.createElement('button');anchor.style.cssText='display:block;width:60px;height:20px;box-sizing:border-box';anchor.textContent='Anchor';
    const panel=document.createElement('div');panel.setAttribute('popover','manual');
    panel.style.cssText='position:fixed;inset:auto;margin:0;padding:0;border:1px solid;box-sizing:border-box;overflow:hidden';
    const content=document.createElement('div');
    content.style.cssText='display:block;box-sizing:border-box;width:160px;max-inline-size:var(--palm-anchored-content-max-width);max-block-size:var(--palm-anchored-content-max-height,calc(100vh - 26px));overflow:auto;padding:0;border:0';
    const child=document.createElement('div');
    if(scenario==='text'){
     child.style.cssText='white-space:pre;line-height:20px;font-size:12px;padding-bottom:18px';
     child.textContent='A\nB\nC\nD\nE\nF\nG';
    }else child.style.height='158px';
    content.append(child);panel.append(content);root.append(anchor,panel);panel.showPopover();
    let updates=0,position,dismissals=0;
    const binding=observeAnchoredPosition({anchor,panel,content,fitAvailableHeight:true,onPosition(p){
     updates++;position=p;
     for(const key of ['left','top','width','height','maxHeight'])panel.style[key]=p[key]+'px';
     panel.style.setProperty('--palm-anchored-content-max-height',p.contentMaxHeight+'px');
    },onDismiss(){dismissals++;}});
    const frames=async(count=8)=>{for(let i=0;i<count;i++)await new Promise(resolve=>requestAnimationFrame(resolve));};
    const read=()=>{
     const p=panel.getBoundingClientRect(),a=anchor.getBoundingClientRect(),c=content.getBoundingClientRect();
     return {updates,placement:position?.placement,height:p.height,top:p.top,bottom:p.bottom,
      scrollHeight:content.scrollHeight,contentHeight:c.height,anchorTop:a.top,anchorBottom:a.bottom,dismissals,
      visible:panel.matches(':popover-open')&&p.width>0&&p.height>0};
    };
    try{
     await frames();const before=read();
     if(scenario==='append'){const extra=document.createElement('div');extra.style.height='40px';content.append(extra);}
     if(scenario==='attribute')child.style.height='198px';
     if(scenario==='text')child.firstChild.data+='\nH\nI';
     if(scenario==='image'){
      const image=document.createElement('img');image.style.cssText='display:block;width:160px;height:auto';
      image.src='data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%22160%22%20height=%2240%22/%3E';
      content.append(image);await image.decode();
     }
     if(scenario==='stable')for(let i=0;i<20;i++)child.setAttribute('data-probe',String(i));
     await frames(10);const after=read();
     if(scenario==='append'||scenario==='image')content.lastChild.remove();
     else if(scenario==='text')child.firstChild.data='A\nB\nC\nD\nE\nF\nG';
     else if(scenario==='attribute')child.style.height='158px';
     await frames(10);const recovered=read();
     binding.destroy();const stopped=updates;
     child.style.height='400px';
     await frames(5);
     return {before,after,recovered,stopped:stopped===updates};
    }finally{binding.destroy();panel.remove();outer.remove();}
   },{mode,scenario});
   const original={placement:'bottom',height:160,top:328,bottom:488,scrollHeight:158,contentHeight:158,anchorTop:300,anchorBottom:320,dismissals:0,visible:true};
   expect(result.before).toMatchObject(original);
   expect(result.recovered).toMatchObject(original);
   if(scenario==='stable'){
    expect(result.after).toEqual(result.before);
    expect(result.recovered).toEqual(result.before);
   }else{
    expect(result.after).toMatchObject({placement:'top',height:200,top:92,bottom:292,scrollHeight:198,contentHeight:198,anchorTop:300,anchorBottom:320,dismissals:0,visible:true});
    expect(result.after.updates).toBeGreaterThan(result.before.updates);
    expect(result.recovered.updates).toBeGreaterThan(result.after.updates);
   }
   expect(result.stopped).toBe(true);
   expect(errors).toEqual([]);
  });
 }
}
