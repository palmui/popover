import { availablePopupFocus } from './focus.js';

export type MenuNavigationKey = 'ArrowDown' | 'ArrowUp' | 'Home' | 'End';
export function nextMenuIndex(length:number,index:number,key:MenuNavigationKey):number {
  if(!Number.isSafeInteger(length)||length<=0)return -1;
  if(key==='Home')return 0;
  if(key==='End')return length-1;
  if(key!=='ArrowDown'&&key!=='ArrowUp')return -1;
  if(!Number.isSafeInteger(index)||index<0||index>=length)return key==='ArrowUp'?length-1:0;
  // Avoid an unsafe intermediate sum for valid, large integer lengths.
  return key==='ArrowUp'?(index===0?length-1:index-1):(index===length-1?0:index+1);
}
export function menuItems(container:HTMLElement):HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>('.palm-ui-dropdown-menu__item:not(:disabled)')].filter(availablePopupFocus);
}
// The browser may reject focus for reasons hidden from a DOM-tree scan,
// including closed slots and document modality. A synchronous application
// focus handoff is a handled operation, not a reason to try another item.
function requestFocus(target:HTMLButtonElement):boolean {
  const root=target.getRootNode() as Document|ShadowRoot,document=target.ownerDocument;
  const previous=root.activeElement,previousDocument=document.activeElement;
  let received=false;
  const observe=()=>{received=true;};
  try{
    root.addEventListener('focus',observe,true);
    if(root!==document)document.addEventListener('focus',observe,true);
    target.focus();
  }finally{
    try{root.removeEventListener('focus',observe,true);}
    finally{if(root!==document)document.removeEventListener('focus',observe,true);}
  }
  return received||root.activeElement===target||root.activeElement!==previous||document.activeElement!==previousDocument;
}
export function focusMenuItem(container:HTMLElement,key:MenuNavigationKey):boolean {
  const items=[...container.querySelectorAll<HTMLButtonElement>('.palm-ui-dropdown-menu__item:not(:disabled)')];
  const length=items.length;
  if(!length)return false;
  const active=key==='Home'||key==='End'?-1:items.indexOf((container.getRootNode() as Document|ShadowRoot).activeElement as HTMLButtonElement);
  const focused=items[active];
  let index=nextMenuIndex(length,focused&&availablePopupFocus(focused)?active:-1,key);
  if(index<0)return false;
  const backwards=key==='ArrowUp'||key==='End';
  // Only inspect candidates until a target is found; visibility is never cached.
  for(let visited=0;visited<length;visited++){
    const target=items[index];
    if(target&&availablePopupFocus(target)&&requestFocus(target))return true;
    index=nextMenuIndex(length,index,backwards?'ArrowUp':'ArrowDown');
  }
  return false;
}
