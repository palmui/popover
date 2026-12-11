import { localPopupPosition } from './position-css.js';
import { listenOutsideInteraction, type Cleanup } from '@palmui/core';
import { observeAnchoredPosition, showNativePopover, hideNativePopover, type Positioner } from './positioner.js';
import { linkPreviewLabels, resolveLinkRel, resolveLinkPreviewAddress, type LinkProps } from './link-model.js';

export interface NativeLinkOptions extends LinkProps {
  text: string;
  renderLeading?: ((document: Document)=>Node) | undefined;
  renderTrailing?: ((document: Document)=>Node) | undefined;
  onClick?: ((event: MouseEvent)=>void) | undefined;
}
export interface NativeLinkBinding {
  readonly element: HTMLAnchorElement;
  readonly open: boolean;
  update(options: Partial<NativeLinkOptions>): void;
  close(): void;
  destroy(): void;
}
const glyphs={
  link:['M9 15l6 -6','M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464','M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463'],
  arrow:['M17 7l-10 10','M8 7l9 0l0 9'],
  world:['M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0','M3.6 9h16.8','M3.6 15h16.8','M11.5 3a17 17 0 0 0 0 18','M12.5 3a17 17 0 0 1 0 18'],
  copy:['M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666','M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1'],
  check:['M5 12l5 5l10 -10'],
} as const;
let sequence=0;
function icon(document:Document,name:keyof typeof glyphs){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'24',height:'24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
  for(const d of glyphs[name]){const path=document.createElementNS(ns,'path');path.setAttribute('d',d);svg.append(path);}
  return svg;
}
/** Owns one anchor, optional preview button and transient popup. No framework or remote requests. */
export function mountLink(host:HTMLElement,initial:NativeLinkOptions):NativeLinkBinding{
  const document=host.ownerDocument,view=document.defaultView;
  const make=<K extends keyof HTMLElementTagNameMap>(tag:K,cls:string):HTMLElementTagNameMap[K]=>{const el=document.createElement(tag);el.className=cls;return el;};
  const anchor=make('a','palm-ui-link'),label=make('span','palm-ui-link__label');
  const trigger=make('button','palm-ui-link-preview__trigger');trigger.type='button';trigger.append(icon(document,'link'));
  const panel=make('span','palm-ui-link-preview__popup');panel.setAttribute('popover','manual');panel.setAttribute('role','group');
  do{panel.id='palm-link-preview-'+(++sequence);}while((host.getRootNode() as Document|ShadowRoot).getElementById(panel.id));
  const content=make('span','palm-ui-link-preview__content'),row=make('span','palm-ui-link-preview__row');
  const address=make('a','palm-ui-link-preview__address'),addressText=make('span','palm-ui-link-preview__text');
  address.target='_blank';address.rel='noopener';address.append(icon(document,'world'),addressText,icon(document,'arrow'));
  const copy=make('button','palm-ui-link-preview__copy');copy.type='button';
  const status=make('span','palm-ui-link-preview__sr-only');status.setAttribute('role','status');
  row.append(address,copy);content.append(row,status);panel.append(content);
  let options={...initial},url='',visible=false,pinned=false,disposed=false,revision=0,copyRevision=0;
  let requestedOpen=false,transitioning=false,renderRevision=0;
  let timer:ReturnType<typeof setTimeout>|undefined,positioner:Positioner|undefined,stopOutside:Cleanup|undefined;
  const messages=()=>({...linkPreviewLabels,...options.previewLabels});
  const resolve=()=>options.preview?resolveLinkPreviewAddress(options.href,document.baseURI):'';
  function cancel(){if(timer!==undefined)clearTimeout(timer);timer=undefined;}
  function resetCopy(){copy.replaceChildren(icon(document,'copy'));status.className='palm-ui-link-preview__sr-only';status.textContent='';}
  function key(event:KeyboardEvent){
    if(event.key!=='Escape'||!visible||event.defaultPrevented||event.isComposing)return;
    event.preventDefault();event.stopPropagation();
    const ticket=revision;
    const restore=panel.contains((panel.getRootNode() as Document|ShadowRoot).activeElement);
    if(restore)(trigger.getClientRects().length?trigger:anchor).focus({preventScroll:true});
    if(!disposed&&ticket===revision)close();
  }
  function release(){const position=positioner,outside=stopOutside;positioner=undefined;stopOutside=undefined;try{position?.destroy();}finally{try{outside?.();}finally{document.removeEventListener('keydown',key,true);}}}
  function hidePanel(){
    visible=false;url='';
    const errors:unknown[]=[];
    // Positioning cleanup can fail after releasing its own resources. Still
    // collapse the trigger and remove the native panel, retaining all errors.
    try{release();}catch(error){errors.push(error);}
    trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-controls');resetCopy();
    try{hideNativePopover(panel);}
    catch(error){if(!disposed||!view||!(error instanceof view.DOMException))errors.push(error);}
    finally{panel.remove();}
    if(errors.length===1)throw errors[0];
    if(errors.length>1)throw new AggregateError(errors,'Link preview close failed');
  }
  function openPanel(){
    const next=resolve();
    if(disposed||!next||!anchor.isConnected||!view){requestedOpen=pinned=false;return;}
    const ticket=++revision,current=()=>!disposed&&requestedOpen&&ticket===revision;
    url=next;address.href=url;address.title=url;addressText.textContent=url;
    resetCopy();panel.style.visibility='hidden';
    try{
      host.append(panel);
      if(current())showNativePopover(panel);
      if(!current()){hidePanel();return;}
      if(typeof panel.showPopover==='function'&&panel.hasAttribute('popover')&&!panel.matches(':popover-open')){
        requestedOpen=pinned=false;hidePanel();return;
      }
      visible=true;trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-controls',panel.id);
      const binding=observeAnchoredPosition({anchor,panel,content,align:'center',placement:'top',tokenPrefix:'dropdown-menu',scrollBehavior:'dismiss',
        onDismiss:()=>{if(current())close();},onPosition(position){if(!current())return;position=localPopupPosition(position,panel,content);Object.assign(panel.style,{left:position.left+'px',top:position.top+'px',width:position.width+'px',height:position.height+'px',maxHeight:position.maxHeight+'px',visibility:'visible'});panel.style.setProperty('--palm-anchored-content-max-height',position.contentMaxHeight+'px');}});
      if(!current()){binding.destroy();hidePanel();return;}
      positioner=binding;
      stopOutside=listenOutsideInteraction([anchor,trigger,panel],close);document.addEventListener('keydown',key,true);
    }catch(error){
      const canceled=disposed||ticket!==revision;
      requestedOpen=pinned=false;hidePanel();
      if(!canceled||!(error instanceof view.DOMException))throw error;
    }
  }
  // Native beforetoggle is synchronous. Do not start a second native
  // transition while the browser is still settling the first one.
  function settle(){
    if(transitioning)return;
    transitioning=true;
    try{while(visible!==requestedOpen){if(requestedOpen)openPanel();else hidePanel();}}
    finally{transitioning=false;}
  }
  function close(){cancel();pinned=requestedOpen=false;revision++;settle();}
  function show(){cancel();if(disposed||requestedOpen||!resolve()||!anchor.isConnected||!view)return;requestedOpen=true;settle();}
  function enter(event:PointerEvent){if(event.pointerType!=='mouse')return;cancel();if(!visible&&resolve())timer=setTimeout(show,180);}
  function leave(event:PointerEvent){if(event.pointerType!=='mouse')return;cancel();if(visible&&!pinned)timer=setTimeout(()=>{if(!anchor.matches(':focus-visible')&&!panel.contains((panel.getRootNode() as Document|ShadowRoot).activeElement))close();},240);}
  function focus(){if(anchor.matches(':focus-visible')&&resolve())show();}
  function toggle(){cancel();if(pinned)close();else{show();pinned=requestedOpen;}}
  function click(event:MouseEvent){close();options.onClick?.(event);}
  async function copyAddress(){
    if(!visible||!url)return;
    const ticket=revision,attempt=++copyRevision,value=url;let success=false;
    try{const clipboard=view?.navigator.clipboard;if(!clipboard)throw Error('Clipboard unavailable');await clipboard.writeText(value);success=true;}catch{/* Report failure in the live region. */}
    if(disposed||!visible||revision!==ticket||copyRevision!==attempt||url!==value)return;
    copy.replaceChildren(icon(document,success?'check':'copy'));
    status.className=success?'palm-ui-link-preview__sr-only':'';status.textContent=messages()[success?'copied':'copyError'];
    positioner?.update();
  }
  function optionalAttr(el:Element,key:string,value:string|undefined){if(value===undefined)el.removeAttribute(key);else el.setAttribute(key,value);}
  function prepareIcons(config:NativeLinkOptions,ticket:number){
    const leading=config.renderLeading?.(document);
    if(disposed||ticket!==renderRevision)return;
    const trailing=config.external||config.renderTrailing?config.renderTrailing?.(document)??icon(document,'arrow'):undefined;
    if(disposed||ticket!==renderRevision)return;
    return {leading,trailing};
  }
  function render(ticket:number,prepared:NonNullable<ReturnType<typeof prepareIcons>>){
    const current=()=>!disposed&&ticket===renderRevision;
    if(!current())return;
    const labels=messages();
    anchor.setAttribute('href',options.href);optionalAttr(anchor,'target',options.target);optionalAttr(anchor,'rel',resolveLinkRel(options.target,options.rel));
    anchor.dataset.variant=options.variant??'accent';anchor.dataset.underline=options.underline??'always';anchor.dataset.underlineStyle=options.underlineStyle??'solid';
    const children:Node[]=[];
    if(prepared.leading){
      const leading=make('span','palm-ui-link__icon palm-ui-link__icon--leading');leading.setAttribute('aria-hidden','true');
      leading.append(prepared.leading);
      if(!current())return;
      children.push(leading);
    }
    label.textContent=options.text;children.push(label);
    if(prepared.trailing){
      const trailing=make('span','palm-ui-link__icon palm-ui-link__icon--trailing');trailing.setAttribute('aria-hidden','true');
      trailing.append(prepared.trailing);
      if(!current())return;
      children.push(trailing);
    }
    // Connecting a consumer-provided icon may synchronously supersede this render.
    anchor.replaceChildren(...children);
    if(!current())return;
    trigger.setAttribute('aria-label',labels.preview);trigger.setAttribute('aria-expanded',String(visible));copy.setAttribute('aria-label',labels.copy);panel.setAttribute('aria-label',labels.preview);
    if(resolve()){if(trigger.parentNode!==host)host.insertBefore(trigger,anchor);}else{close();if(current())trigger.remove();}
  }
  const hover: readonly HTMLElement[] = [anchor, trigger, panel];
  for(const element of hover){element.addEventListener('pointerenter',enter);element.addEventListener('pointerleave',leave);}
  anchor.addEventListener('focus',focus);anchor.addEventListener('click',click);trigger.addEventListener('click',toggle);copy.addEventListener('click',copyAddress);
  host.append(anchor);
  try{update({});}catch(error){destroy();throw error;}
  function destroy(){if(disposed)return;disposed=true;try{close();}finally{release();for(const element of hover){element.removeEventListener('pointerenter',enter);element.removeEventListener('pointerleave',leave);}anchor.removeEventListener('focus',focus);anchor.removeEventListener('click',click);trigger.removeEventListener('click',toggle);copy.removeEventListener('click',copyAddress);anchor.remove();trigger.remove();panel.remove();}}
  function update(next:Partial<NativeLinkOptions>){
    if(disposed)return;
    const ticket=++renderRevision,config={...options,...next};
    // Resolve both consumer factories before changing the committed link,
    // moving their nodes or closing a preview of the previous address.
    const prepared=prepareIcons(config,ticket);
    if(!prepared)return;
    const previous=resolve();options=config;
    if(previous!==resolve())close();
    render(ticket,prepared);
    if(!disposed&&ticket===renderRevision&&visible)positioner?.update();
  }
  return {element:anchor,get open(){return visible;},update,close,destroy};
}
