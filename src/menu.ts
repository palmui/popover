import { activeElementInTree, canRestoreFocus, createCleanupScope, createStore, listenOutsideInteraction, viewportBounds, type Cleanup, type ReadableStore } from '@palmui/core';
import { observeAnchoredPosition, showNativePopover, type Positioner } from './positioner.js';
import { focusMenuItem, menuItems, type MenuNavigationKey } from './menu-navigation.js';
import { restorePopupFocus } from './focus.js';
import { anchorVisible, type Alignment, type Point } from './geometry.js';
import { createPopupExit } from './popup-exit.js';
import { localPopupPosition } from './position-css.js';

export interface MenuItem { readonly id:string; readonly label:string; readonly shortcut?:string|undefined; readonly disabled?:boolean|undefined; readonly danger?:boolean|undefined; readonly checked?:boolean|undefined }
export interface MenuGroup { readonly id:string; readonly label?:string|undefined; readonly items:readonly MenuItem[] }
export interface MenuOptions {
  groups:readonly MenuGroup[];
  groupsFor?:((trigger:HTMLElement)=>readonly MenuGroup[])|undefined;
  label?:string|undefined; align?:Alignment|undefined; activation?:'click'|'context'|undefined; disabled?:boolean|undefined;
  /** Creates a fresh, decorative icon for an item. The caller owns its contents. */
  renderIcon?:((item:MenuItem,document:Document)=>Node|null|undefined)|undefined;
  onSelect?:((item:MenuItem,trigger:HTMLElement)=>void)|undefined;
}
export interface MenuTriggerOptions { context?:boolean|undefined; contextOnly?:boolean|undefined }
export interface MenuState { readonly open:boolean; readonly trigger:HTMLElement|null }
export interface MenuBinding extends ReadableStore<MenuState> {
  readonly menuId:string;
  bindTrigger(trigger:HTMLElement,options?:MenuTriggerOptions):Cleanup;
  isOpenFor(trigger:HTMLElement):boolean;
  open(trigger:HTMLElement,focus?:'first'|'last'):boolean;
  openAt(trigger:HTMLElement,point:Point):boolean;
  contextEnabled():boolean;
  close(restoreFocus?:boolean):void;
  update(options:Partial<MenuOptions>):void;
  destroy():void;
}
let sequence=0;
const mounted=new WeakSet<HTMLElement>();
/** Owns only the panel and trigger attributes; existing host and trigger markup remain caller-owned. */
export function mountDropdownMenu(host:HTMLElement,initial:MenuOptions):MenuBinding {
  const document=host.ownerDocument,view=document.defaultView;
  if(!view||!host.isConnected)throw new Error('Dropdown menu requires a connected host');
  if(mounted.has(host))throw new Error('Dropdown menu already mounted');
  const scope=createCleanupScope();
  const store=createStore<MenuState>(Object.freeze({open:false,trigger:null}));
  const triggers=new Map<HTMLElement,Cleanup>();
  let options={...initial},disposed=false,positioner:Positioner|undefined,anchor:HTMLElement|null=null,point:Point|null=null,revision=0,openingRevision=0;
  let records=new Map<HTMLButtonElement,MenuItem>();
  let stopOutside:Cleanup|undefined;
  const element=<K extends keyof HTMLElementTagNameMap>(tag:K,cls='')=>{const el=document.createElement(tag);el.className=cls;return el;};
  let menuId:string;do{menuId='palm-ui-native-menu-'+ ++sequence;}while((host.getRootNode() as Document|ShadowRoot).getElementById(menuId));
  function createSurface(){
    const panel=element('div','palm-ui-dropdown-menu'),content=element('div','palm-ui-dropdown-menu__content');
    panel.id=menuId;panel.tabIndex=-1;panel.hidden=true;panel.setAttribute('role','menu');panel.setAttribute('popover','manual');
    panel.style.visibility='hidden';panel.append(content);
    const motion=createPopupExit(panel,'palm-ui-dropdown-menu-leave',()=>{panel.style.visibility='hidden';});
    return {panel,content,motion};
  }
  let {panel,content,motion}=createSurface();
  function bindSurface(surface:HTMLElement){
    try{surface.addEventListener('keydown',onKey);surface.addEventListener('click',select);}
    catch(error){unbindSurface(surface);throw error;}
  }
  function unbindSurface(surface:HTMLElement){surface.removeEventListener('keydown',onKey);surface.removeEventListener('click',select);}
  function replaceFinishingSurface(){
    // Native hide still owns the old element. A synchronous open cannot
    // successfully reuse it until beforetoggle has returned. Transfer the
    // stable public menu ID to a fresh owned surface instead.
    const previous=panel,previousMotion=motion,next=createSurface();
    bindSurface(next.panel);
    unbindSurface(previous);
    ({panel,content,motion}=next);
    records=new Map();
    previousMotion.retire();
    previous.remove();
    // Disconnected consumer icons may have started a newer operation or
    // destroyed the binding. Do not reattach their retired successor.
    if(!disposed&&panel===next.panel&&panel.parentNode!==host)host.append(panel);
  }
  function groupsFor(trigger:HTMLElement,config=options){return (config.groupsFor?.(trigger)??config.groups).filter(group=>group.items.length);}
  const current=(ticket:number)=>!disposed&&ticket===revision;
  const availableTrigger=(trigger:HTMLElement)=>trigger.ownerDocument===document&&trigger.isConnected&&!trigger.matches(':disabled,[aria-disabled="true"]');
  function syncTrigger(trigger:HTMLElement){
    trigger.setAttribute('aria-haspopup','menu');trigger.setAttribute('aria-expanded',String(anchor===trigger));
    if(anchor===trigger)trigger.setAttribute('aria-controls',menuId);else trigger.removeAttribute('aria-controls');
  }
  function publish(){
    // Binding initializes each trigger. A menu transition affects only the
    // previously published trigger and the new anchor, even in a large table.
    const previous=store.getSnapshot().trigger;
    if(previous&&previous!==anchor&&triggers.has(previous))syncTrigger(previous);
    if(anchor&&triggers.has(anchor))syncTrigger(anchor);
    store.setSnapshot(Object.freeze({open:anchor!==null,trigger:anchor}));
  }
  // Consumer factories can synchronously close, replace or destroy the menu.
  // Prepare detached content before adopting a new menu/configuration.
  function prepare(groups:readonly MenuGroup[],config:MenuOptions,ticket:number){
    const next=new Map<HTMLButtonElement,MenuItem>(),fragment=document.createDocumentFragment();
    for(const [index,group] of groups.entries()){
      if(index){const separator=element('div','palm-ui-dropdown-menu__separator');separator.setAttribute('role','separator');fragment.append(separator);}
      const section=element('div');section.setAttribute('role',group.label?'group':'presentation');
      if(group.label){section.setAttribute('aria-label',group.label);const title=element('div','palm-ui-dropdown-menu__heading');title.textContent=group.label;title.setAttribute('aria-hidden','true');section.append(title);}
      for(const item of group.items){
        const button=element('button','palm-ui-dropdown-menu__item');button.type='button';button.tabIndex=-1;button.disabled=!!item.disabled;
        button.setAttribute('role',item.checked===undefined?'menuitem':'menuitemradio');
        if(item.checked!==undefined)button.setAttribute('aria-checked',String(item.checked));
        if(item.danger)button.dataset.danger='true';
        const icon=config.renderIcon?.(item,document);
        if(!current(ticket))return;
        if(icon){const wrapper=element('span','palm-ui-dropdown-menu__icon');wrapper.setAttribute('aria-hidden','true');wrapper.append(icon);button.append(wrapper);}
        const title=element('span','palm-ui-dropdown-menu__label');title.textContent=item.label;button.append(title);
        if(item.shortcut){const shortcut=element('kbd');shortcut.textContent=item.shortcut;shortcut.setAttribute('aria-hidden','true');button.append(shortcut);}
        section.append(button);next.set(button,item);
      }
      fragment.append(section);
    }
    return current(ticket)?{records:next,fragment}:undefined;
  }
  function render(prepared:NonNullable<ReturnType<typeof prepare>>,ticket:number){
    const previous=activeElementInTree(panel),wasFocused=panel.contains(previous);
    const previousItem=previous instanceof view!.HTMLButtonElement?records.get(previous):undefined;
    records=prepared.records;content.replaceChildren(prepared.fragment);
    if(current(ticket)&&wasFocused&&canRestoreFocus(panel,previous??undefined)){
      const eligible=menuItems(content);
      const target=eligible.find(button=>records.get(button)?.id===previousItem?.id)??eligible[0]??panel;
      target.focus({preventScroll:true});
    }
  }
  function release(){const current=positioner;positioner=undefined;current?.destroy();}
  function place(){
    release();const trigger=anchor;if(!trigger)return;
    const current=observeAnchoredPosition({anchor:trigger,panel,content,align:options.align,point,tokenPrefix:'dropdown-menu',fitAvailableHeight:true,logicalAlignment:true,scrollBehavior:'dismiss',
      onDismiss:()=>{if(anchor===trigger)close(false);},onPosition(position){
        if(anchor!==trigger)return;
        position=localPopupPosition(position,panel,content);
        panel.style.left=position.left+'px';panel.style.top=position.top+'px';panel.style.width=position.width+'px';panel.style.height=position.height+'px';panel.style.maxHeight=position.maxHeight+'px';
        panel.style.setProperty('--palm-anchored-content-max-height',position.contentMaxHeight+'px');
        panel.dataset.placement=position.placement;panel.style.visibility='visible';
      }});
    if(anchor===trigger)positioner=current;else current.destroy();
  }
  function closeCurrent(restore:boolean,ticket:number,recover=true){
    if(!anchor)return;
    openingRevision++;
    const previous=anchor,previousPoint=point,previousBinding=triggers.get(anchor),focused=activeElementInTree(panel);
    const removeOutside=stopOutside,previousPositioner=positioner,errors:unknown[]=[];
    // Retire both resources before invoking cleanup: a failure must not
    // prevent the remaining cleanup, native closure or committed snapshot.
    anchor=null;point=null;stopOutside=undefined;positioner=undefined;
    try{removeOutside?.();}catch(error){errors.push(error);}
    try{previousPositioner?.destroy();}catch(error){errors.push(error);}
    try{
      if(scope.disposed||anchor!==null)return;
      try{motion.close(!disposed);}catch(error){
        // A native close may have completed before its caller reports an error.
        // Reconcile only the completed transition, never a newer opening.
        if(scope.disposed||anchor!==null)throw error;
        errors.push(error);
        if(panel.matches(':popover-open')){
          // A refused close leaves the existing native surface active. Recover
          // only its still-current, available trigger, without publishing a
          // false close or replaying the opening's consumer factories.
          if(recover&&current(ticket)&&previousBinding&&triggers.get(previous)===previousBinding&&
            store.getSnapshot().trigger===previous&&!options.disabled&&availableTrigger(previous)){
            anchor=previous;point=previousPoint;
            try{stopOutside=listenOutsideInteraction([previous,panel],()=>close(false));}catch(cause){errors.push(cause);}
            // Avoid synchronously attempting another close for an already
            // invisible anchor. Explicit and outside dismissal remain usable.
            if(anchorVisible(previous.getBoundingClientRect(),viewportBounds(view!)))place();
            return;
          }
          // This owned surface has no valid owner. Disconnecting it actually
          // retires the native top layer; hiding it with CSS would not.
          panel.remove();
          if(scope.disposed||anchor!==null)return;
          motion.finish();
          if(!disposed)host.append(panel);
        }else{
          motion.finish();
        }
      }
      if(scope.disposed||anchor!==null)return;
      // Publication commits the closed snapshot even if a subscriber throws.
      try{if(store.getSnapshot().open)publish();}catch(error){errors.push(error);}
      if(restore&&current(ticket)&&!anchor&&canRestoreFocus(previous,focused&&panel.contains(focused)?focused:undefined))restorePopupFocus(previous);
    }catch(error){errors.push(error);}
    finally{
      if(errors.length===1)throw errors[0];
      if(errors.length>1)throw new AggregateError(errors,'Dropdown menu close failed');
    }
  }
  function close(restore=true){closeCurrent(restore,++revision);}
  function openMenu(trigger:HTMLElement,focus:'first'|'last',position:Point|null){
    if(disposed||options.disabled||!availableTrigger(trigger))return false;
    const ticket=++revision,binding=triggers.get(trigger),config=options;
    const groups=groupsFor(trigger,config);
    if(!current(ticket)||triggers.get(trigger)!==binding||!availableTrigger(trigger)||!groups.length)return false;
    if(!binding)throw new Error('Bind a trigger before opening its menu');
    const prepared=prepare(groups,config,ticket);
    if(!prepared||triggers.get(trigger)!==binding||!availableTrigger(trigger))return false;
    if(anchor&&anchor!==trigger)closeCurrent(false,ticket);
    if(!current(ticket)||triggers.get(trigger)!==binding||!availableTrigger(trigger))return false;
    if(motion.finishing&&panel.matches(':popover-open'))replaceFinishingSurface();
    else motion.prepare();
    if(!current(ticket))return false;
    // A native close refusal can retire the owned panel while consumer DOM
    // callbacks request a new opening. Reattach it before acquiring resources.
    if(panel.parentNode!==host)host.append(panel);
    if(!current(ticket)||triggers.get(trigger)!==binding||!availableTrigger(trigger))return false;
    // A configuration update of this anchor must not cancel its initial
    // show/focus work. A different opening or close owns that lifecycle.
    const opening=++openingRevision;
    anchor=trigger;point=position;
    const stillOpen=()=>!disposed&&anchor===trigger&&triggers.get(trigger)===binding;
    const ownsOpening=()=>stillOpen()&&opening===openingRevision;
    try{
      stopOutside?.();stopOutside=listenOutsideInteraction([trigger,panel],()=>close(false));
      render(prepared,ticket);
      if(!ownsOpening())return stillOpen();
      panel.setAttribute('aria-label',options.label||'Действия');
      if(trigger.id)panel.setAttribute('aria-labelledby',trigger.id);else panel.removeAttribute('aria-labelledby');
      panel.hidden=false;panel.style.visibility='hidden';showNativePopover(panel);
      if(!ownsOpening())return stillOpen();
      // A canceled native beforetoggle must not publish an open menu or
      // suppress the caller's default context-menu action.
      if(typeof panel.showPopover==='function'&&panel.hasAttribute('popover')&&!panel.matches(':popover-open')){
        closeCurrent(false,ticket);return false;
      }
      publish();
      if(!ownsOpening())return stillOpen();
      place();
      if(ownsOpening()&&!focusMenuItem(content,focus==='first'?'Home':'End'))panel.focus();
      return stillOpen();
    }catch(error){if(ownsOpening())close(false);throw error;}
  }
  function onKey(event:KeyboardEvent){
    if(event.defaultPrevented||event.isComposing)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
    if(event.key==='Tab'){close();return;}
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();focusMenuItem(content,event.key as MenuNavigationKey);}
  }
  function select(event:MouseEvent){
    if(event.defaultPrevented||!anchor||!(event.target instanceof view!.Element))return;
    const button=event.target.closest<HTMLButtonElement>('button'),item=button?records.get(button):undefined;
    if(!item||item.disabled||button?.disabled)return;
    // Closing restores focus and publishes state before forwarding the action.
    // Those callbacks may invalidate the item or replace its trigger binding.
    const trigger=anchor,binding=triggers.get(trigger),callback=options.onSelect,ticket=++revision;
    closeCurrent(true,ticket);
    if(current(ticket)&&triggers.get(trigger)===binding&&availableTrigger(trigger)&&!options.disabled)callback?.(item,trigger);
  }
  function bindTrigger(trigger:HTMLElement,config:MenuTriggerOptions={}):Cleanup{
    if(disposed||trigger.ownerDocument!==document)throw new Error('Menu trigger must belong to its active document');
    if(triggers.has(trigger))throw new Error('Menu trigger is already bound');
    const original=new Map(['aria-haspopup','aria-expanded','aria-controls','tabindex','id'].map(name=>[name,trigger.getAttribute(name)]));
    let active=true;
    const context=()=>config.contextOnly||config.context||options.activation==='context';
    function click(event:MouseEvent){
      if(event.defaultPrevented||config.contextOnly)return;
      if(context()&&event.detail!==0&&!view!.matchMedia('(pointer:coarse)').matches)return;
      if(anchor===trigger)close();else openMenu(trigger,'first',null);
    }
    function contextmenu(event:MouseEvent){
      if(event.defaultPrevented||!context())return;
      if(event.target instanceof view!.Element){
        const editable=event.target.closest('a[href],input,textarea,select,[contenteditable]:not([contenteditable="false"])');
        if(config.contextOnly&&editable&&editable!==trigger&&trigger.contains(editable))return;
      }
      if(openMenu(trigger,'first',{x:event.clientX,y:event.clientY}))event.preventDefault();
    }
    function key(event:KeyboardEvent){
      if(event.defaultPrevented||event.isComposing||event.target!==trigger||event.altKey||event.ctrlKey||event.metaKey)return;
      if(context()&&(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10')){if(openMenu(trigger,'first',null))event.preventDefault();return;}
      if(event.key==='Escape'&&anchor===trigger){event.preventDefault();event.stopPropagation();close();return;}
      if(!config.contextOnly&&(event.key==='ArrowDown'||event.key==='ArrowUp')){if(openMenu(trigger,event.key==='ArrowUp'?'last':'first',null))event.preventDefault();}
    }
    function detach(){
      if(!active)return;active=false;triggers.delete(trigger);
      // Release the trigger before publishing close: subscribers may bind it
      // again or throw, and the retired owner must not touch their resources.
      trigger.removeEventListener('click',click);trigger.removeEventListener('contextmenu',contextmenu);trigger.removeEventListener('keydown',key);
      for(const [name,value] of original){if(value===null)trigger.removeAttribute(name);else trigger.setAttribute(name,value);}
      if(anchor===trigger)close(false);
    }
    try{
      if(!trigger.id){
        // A caller may register a trigger before inserting it into a tree.
        // Detached element roots do not implement getElementById.
        let id:string;const tree=trigger.getRootNode() as Element|Document|DocumentFragment;
        do{id=menuId+'-trigger-'+ ++sequence;}while(document.getElementById(id)||tree.querySelector('#'+id));
        trigger.id=id;
      }
      if(context()&&trigger.tabIndex<0&&!trigger.hasAttribute('tabindex'))trigger.tabIndex=0;
      trigger.addEventListener('click',click);trigger.addEventListener('contextmenu',contextmenu);trigger.addEventListener('keydown',key);
      triggers.set(trigger,detach);syncTrigger(trigger);return detach;
    }catch(error){detach();throw error;}
  }
  try{
    mounted.add(host);scope.add(()=>mounted.delete(host));host.append(panel);scope.add(()=>panel.remove());
    scope.add(store.destroy);scope.add(release);scope.add(()=>motion.finish());
    scope.add(()=>{unbindSurface(panel);stopOutside?.();stopOutside=undefined;});
    bindSurface(panel);
    scope.add(()=>{for(const detach of [...triggers.values()])detach();});
  }catch(error){scope.dispose();throw error;}
  return {
    menuId,getSnapshot:store.getSnapshot,subscribe:store.subscribe,bindTrigger,isOpenFor:trigger=>anchor===trigger,
    open:(trigger,focus='first')=>openMenu(trigger,focus,null),openAt:(trigger,position)=>openMenu(trigger,'first',position),
    contextEnabled:()=>options.activation==='context',close,
    update(next){
      if(disposed)return;
      const ticket=++revision,config={...options,...next},trigger=anchor;
      if(!trigger){options=config;return;}
      const groups=config.disabled?[]:groupsFor(trigger,config);
      if(!current(ticket)||anchor!==trigger)return;
      if(!groups.length){options=config;closeCurrent(false,ticket,false);return;}
      const prepared=prepare(groups,config,ticket);
      if(!prepared||anchor!==trigger)return;
      options=config;render(prepared,ticket);
      if(current(ticket)&&anchor===trigger)place();
    },
    destroy(){
      if(disposed)return;disposed=true;
      const errors:unknown[]=[];
      try{close(false);}catch(error){errors.push(error);}
      // Native close may fail, or destroy may run inside its beforetoggle.
      // Settle the retired snapshot before releasing its store.
      try{if(store.getSnapshot().open)publish();}catch(error){errors.push(error);}
      try{scope.dispose();}catch(error){errors.push(error);}
      if(errors.length===1)throw errors[0];
      if(errors.length>1)throw new AggregateError(errors,'Dropdown menu destruction failed');
    },
  };
}
