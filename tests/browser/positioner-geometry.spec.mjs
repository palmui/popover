import {test,expect} from './coverage-fixture.mjs';

test.beforeEach(async({page})=>{
 await page.setViewportSize({width:800,height:500});
 await page.goto('/tests/browser/positioner-geometry.html');
 await expect(page.locator('body')).toHaveAttribute('data-ready','true');
});

async function probe(page,options,check){
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.evaluate(options=>window.mountGeometry(options),options);
 try{await check(()=>page.evaluate(()=>window.geometryProbe.read()));}
 finally{await page.evaluate(()=>window.geometryProbe?.dispose());}
 expect(errors).toEqual([]);
}

for(const mode of ['document','open','closed']){
 test('popover recovers its intrinsic width after viewport changes in '+mode,async({page})=>{
  await page.setViewportSize({width:240,height:500});
  await probe(page,{mode},async read=>{
   await expect.poll(read).toMatchObject({width:216,content:214,inside:true,viewportFits:true});
   await page.setViewportSize({width:800,height:500});
   await expect.poll(read).toMatchObject({width:322,content:320,inside:true,viewportFits:true});
   await page.setViewportSize({width:300,height:500});
   await expect.poll(read).toMatchObject({width:276,content:274,inside:true,viewportFits:true});
   await page.setViewportSize({width:800,height:500});
   await expect.poll(read).toMatchObject({width:322,content:320,inside:true,viewportFits:true});
  });
 });
 test('positioning follows border-only anchor changes in '+mode,async({page})=>{
  await probe(page,{mode},async read=>{
   await expect.poll(read).toMatchObject({width:322,gap:8});
   const before=await read();
   await page.evaluate(()=>window.geometryProbe.anchorBorder());
   await expect.poll(read).toMatchObject({width:322,gap:8,top:before.top+16});
  });
 });
 test('positioning follows border-only panel changes in '+mode,async({page})=>{
  await probe(page,{mode},async read=>{
   await expect.poll(read).toMatchObject({width:322,content:320,inside:true,viewportFits:true});
   await page.evaluate(()=>window.geometryProbe.panelBorder());
   await expect.poll(read).toMatchObject({width:330,content:320,inside:true,viewportFits:true});
  });
 });
 test('dismiss behavior includes visual viewport scroll and dismisses once in '+mode,async({page})=>{
  await probe(page,{mode,scrollBehavior:'dismiss'},async read=>{
   expect((await read()).dismissals).toBe(0);
   await page.evaluate(()=>{window.geometryProbe.scrollVisual();window.geometryProbe.scrollVisual();});
   expect((await read()).dismissals).toBe(1);
  });
 });
 test('positioner restores the caller width property and stops observing on destruction in '+mode,async({page})=>{
  await probe(page,{mode,originalWidth:true},async read=>{
   await expect.poll(read).toMatchObject({width:322,content:320});
   const settled=await page.evaluate(async()=>{
    for(let i=0;i<5;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
    const before=window.geometryProbe.read();
    const restored=window.geometryProbe.destroyPositioner();
    window.geometryProbe.anchorBorder();window.geometryProbe.scrollVisual();
    for(let i=0;i<5;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
    return {restored,before:before.updates,after:window.geometryProbe.read().updates};
   });
   expect(settled.restored).toEqual(['123px','important']);
   expect(settled.after).toBe(settled.before);
  });
 });
 for(const kind of ['popover','menu','link']){
  test(kind+' fits its content in a scaled visual viewport and recovers after zoom in '+mode,async({page,browserName,context})=>{
   test.skip(browserName!=='chromium','Actual page scaling is exercised using Chromium CDP');
   const session=await context.newCDPSession(page);
   try{
    await probe(page,{mode,kind},async read=>{
     await expect.poll(read).toMatchObject({inside:true,viewportFits:true,visualWidth:800,layoutWidth:800});
     const before=await read();
     await session.send('Emulation.setPageScaleFactor',{pageScaleFactor:kind==='popover'?2.5:4});
     const width=kind==='popover'?320:200;
     await expect.poll(read).toMatchObject({visualWidth:width,layoutWidth:800,width:width-24,inside:true,viewportFits:true,...(kind==='popover'?{}:{controlFits:true})});
     await session.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
     await expect.poll(read).toMatchObject({width:before.width,content:before.content,inside:true,viewportFits:true,visualWidth:800});
    });
   }finally{
    await session.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
    await session.detach();
   }
  });
 }
}
