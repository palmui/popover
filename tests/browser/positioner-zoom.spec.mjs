import {test,expect} from './coverage-fixture.mjs';

test.beforeEach(async({page})=>{
 await page.setViewportSize({width:1000,height:800});
 await page.goto('/tests/browser/positioner-zoom.html');
 await expect(page.locator('body')).toHaveAttribute('data-ready','true');
});

// The controlled dimensions isolate CSS coordinate conversion. Real native
// bindings, DOM rectangles, top layer and observers run in every engine.
for(const mode of ['document','open','closed']){
 for(const kind of ['popover','menu','link','tooltip']){
  for(const zoom of [.75,1,1.25,1.5,2]){
   test(kind+' keeps viewport geometry at CSS zoom '+zoom+' in '+mode,async({page})=>{
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const result=await page.evaluate(async({mode,kind,zoom})=>{
     const {mountPopover,mountDropdownMenu,mountLink,mountTooltip}=await import('/dist/index.js');
     const outer=document.createElement('div');outer.style.cssText='position:fixed;left:40px;top:130px;width:300px;zoom:'+zoom;
     document.body.append(outer);let root=outer;
     if(mode!=='document'){
      const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);root=inner.attachShadow({mode});
     }
     const style=document.createElement('style');style.textContent=`
      button{box-sizing:border-box;width:60px;height:20px;padding:0;border:1px solid}
      .palm-ui-popover__panel,.palm-ui-dropdown-menu,.palm-ui-link-preview__popup,.palm-ui-tooltip{position:fixed;inset:auto;margin:0;padding:0;border:1px solid;box-sizing:border-box;overflow:hidden}
      .palm-ui-popover__content,.palm-ui-dropdown-menu__content,.palm-ui-link-preview__content{display:block;box-sizing:border-box;width:120px;max-width:var(--palm-anchored-content-max-width,100%);height:40px;max-height:var(--palm-anchored-content-max-height,100vh);overflow:auto}
      .palm-ui-tooltip__content{display:block;width:120px;height:40px}
      .palm-ui-dropdown-menu__item{width:100%;height:40px}
      .palm-ui-link-preview__trigger{display:inline-block}
      .palm-ui-link-preview__row{display:flex;align-items:center;height:40px}
      .palm-ui-link-preview__address{display:flex;align-items:center;min-width:0;flex:1}
      .palm-ui-link-preview__text{overflow:hidden;white-space:nowrap;min-width:0}
      .palm-ui-link-preview__copy{width:24px;flex:none}
      .palm-ui-link-preview__popup svg{width:16px;height:16px;flex:none}
      .palm-ui-link-preview__sr-only{position:absolute;width:1px;height:1px;overflow:hidden}
      [hidden]{display:none!important}
     `;root.append(style);
     const host=document.createElement('div');host.style.cssText='--palm-popover-popup-gap:8px;--palm-popover-viewport-margin:12px;--palm-dropdown-menu-popup-gap:8px;--palm-dropdown-menu-viewport-margin:12px';root.append(host);
     let anchor=document.createElement('button'),panel,content,binding,dispose;
     anchor.textContent='Trigger';host.append(anchor);
     if(kind==='popover'){
      panel=document.createElement('div');panel.className='palm-ui-popover__panel';panel.hidden=true;
      content=document.createElement('div');content.className='palm-ui-popover__content';
      const child=document.createElement('div');child.style.height='40px';content.append(child);panel.append(content);host.append(panel);
      binding=mountPopover({root:host,trigger:anchor,panel,content});binding.show();dispose=()=>binding.destroy();
     }else if(kind==='menu'){
      binding=mountDropdownMenu(host,{groups:[{id:'one',items:[{id:'action',label:'One'}]}]});binding.bindTrigger(anchor);binding.open(anchor);
      panel=host.querySelector('[role=menu]');content=panel.querySelector('.palm-ui-dropdown-menu__content');dispose=()=>binding.destroy();
     }else if(kind==='link'){
      anchor.remove();binding=mountLink(host,{href:'https://example.test/one',text:'Link',preview:true});anchor=binding.element;
      host.querySelector('button').click();panel=host.querySelector('[role=group]');content=panel.querySelector('.palm-ui-link-preview__content');dispose=()=>binding.destroy();
     }else{
      // In document DOM Tooltip mounts into body; in shadow DOM it mounts
      // into the local root. Scale its actual containing tree in each case.
      if(mode==='document'){outer.style.zoom='1';document.body.style.zoom=String(zoom);document.head.append(style);}
      binding=mountTooltip(anchor,{text:'Tip',openDelay:0,closeDelay:0,placement:'bottom'});anchor.focus();
      panel=(mode==='document'?document:root).querySelector('[role=tooltip]');content=panel.firstElementChild;dispose=()=>binding.dispose();
     }
     const settle=async()=>{for(let i=0;i<5;i++)await new Promise(r=>requestAnimationFrame(r));};
     const read=()=>{
      const a=anchor.getBoundingClientRect(),p=panel.getBoundingClientRect(),c=content.getBoundingClientRect();
      return {gap:kind==='link'?a.top-p.bottom:p.top-a.bottom,width:p.width,height:p.height,content:c.width,contentHeight:c.height,
       inside:c.left>=p.left-.05&&c.right<=p.right+.05&&c.top>=p.top-.05&&c.bottom<=p.bottom+.05,
       viewport:p.left>=0&&p.top>=0&&p.right<=innerWidth+.05&&p.bottom<=innerHeight+.05,
       visible:panel.matches(':popover-open')&&getComputedStyle(panel).visibility==='visible'&&p.width>0&&p.height>0};
     };
     try{
      await settle();const first=read();
      if(kind==='tooltip'&&mode==='document')document.body.style.zoom='1';else outer.style.zoom='1';
      // A viewport notification requests measurement. CSS zoom need not
      // change the unscaled box observed by ResizeObserver.
      window.dispatchEvent(new Event('resize'));await settle();return {first,second:read()};
     }finally{dispose();outer.remove();style.remove();document.body.style.zoom='';}
    },{mode,kind,zoom});
    for(const [sample,factor] of [[result.first,zoom],[result.second,1]]){
     expect(sample).toMatchObject({inside:true,viewport:true,visible:true});
     expect(Math.abs(sample.gap-(kind==='tooltip'?0:8*factor))).toBeLessThanOrEqual(1.05);
     expect(Math.abs(sample.content-120*factor)).toBeLessThanOrEqual(1.05);
     expect(Math.abs(sample.contentHeight-40*factor)).toBeLessThanOrEqual(1.05);
     // A 1px CSS border on each side is subject to device-pixel rounding.
     expect(sample.width).toBeGreaterThanOrEqual(sample.content);
     expect(sample.width-sample.content).toBeLessThanOrEqual(2*factor+1.05);
     expect(sample.height).toBeGreaterThanOrEqual(sample.contentHeight);
     expect(sample.height-sample.contentHeight).toBeLessThanOrEqual(2*factor+1.05);
    }
    expect(errors).toEqual([]);
   });
  }
 }
 for(const tall of [false,true]){
  test('public Position remains in viewport pixels under compound zoom in '+mode+', tall='+tall,async({page})=>{
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.setViewportSize({width:360,height:500});
   const result=await page.evaluate(async({mode,tall})=>{
    const {observeAnchoredPosition,localPopupPosition}=await import('/dist/index.js');
    const outer=document.createElement('div');outer.style.cssText='position:fixed;left:40px;top:80px;zoom:1.25';document.body.append(outer);
    let root=outer;
    if(mode!=='document'){const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);root=inner.attachShadow({mode});}
    const host=document.createElement('div');host.style.cssText='zoom:1.2;--palm-popover-popup-gap:8px;--palm-popover-viewport-margin:12px';root.append(host);
    const anchor=document.createElement('button');anchor.style.cssText='display:block;width:60px;height:20px;box-sizing:border-box';anchor.textContent='Trigger';host.append(anchor);
    const panel=document.createElement('div');panel.setAttribute('popover','manual');panel.style.cssText='position:fixed;inset:auto;margin:0;padding:0;border:1px solid;box-sizing:border-box;overflow:hidden';host.append(panel);
    const content=document.createElement('div');content.style.cssText='display:block;width:320px;max-width:var(--palm-anchored-content-max-width);max-height:var(--palm-anchored-content-max-height,calc(100vh - 26px));overflow:auto';
    const child=document.createElement('div');child.style.height=tall?'300px':'40px';content.append(child);panel.append(content);panel.showPopover();
    let position;
    const binding=observeAnchoredPosition({anchor,panel,content,fitAvailableHeight:true,onPosition(p){
     position=p;const local=localPopupPosition(p,panel,content);
     for(const key of ['left','top','width','height','maxHeight'])panel.style[key]=local[key]+'px';
     panel.style.setProperty('--palm-anchored-content-max-height',local.contentMaxHeight+'px');
    },onDismiss(){}});
    const settle=async()=>{for(let i=0;i<5;i++)await new Promise(r=>requestAnimationFrame(r));};
    const read=()=>{
     const p=panel.getBoundingClientRect(),a=anchor.getBoundingClientRect(),c=content.getBoundingClientRect();
     return {position:{...position},p:{x:p.x,y:p.y,w:p.width,h:p.height},a:{top:a.top,bottom:a.bottom,left:a.left},c:{w:c.width,h:c.height},scroll:content.scrollHeight};
    };
    try{await settle();const first=read();child.style.height='40px';await settle();return {first,last:read()};}
    finally{binding.destroy();panel.remove();outer.remove();}
   },{mode,tall});
   for(const sample of [result.first,result.last]){
    const {p,a,c,position}=sample;
    expect(position.placement).toBe('bottom');
    expect(Math.abs(p.x-position.left)).toBeLessThanOrEqual(1.05);
    expect(Math.abs(p.y-position.top)).toBeLessThanOrEqual(1.05);
    expect(Math.abs(p.w-position.width)).toBeLessThanOrEqual(1.05);
    expect(Math.abs(p.h-position.height)).toBeLessThanOrEqual(1.05);
    expect(Math.abs(p.y-a.bottom-12)).toBeLessThanOrEqual(1.05);
    expect(Math.abs(p.w-324)).toBeLessThanOrEqual(1.05);
    expect(p.x).toBeGreaterThanOrEqual(17);
    expect(p.x+p.w).toBeLessThanOrEqual(343);
    expect(p.y+p.h).toBeLessThanOrEqual(483);
    expect(c.w).toBeLessThanOrEqual(p.w);
    expect(c.h).toBeLessThanOrEqual(p.h);
   }
   expect(result.first.scroll).toBe(tall?300:40);
   expect(result.last.scroll).toBe(40);
   if(tall)expect(result.first.p.h-result.last.p.h).toBeGreaterThan(200);
   expect(errors).toEqual([]);
  });
 }
}
