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
function eligible(item:HTMLButtonElement):boolean {
  return !item.closest('[hidden], [inert]')&&item.getClientRects().length>0&&item.ownerDocument.defaultView?.getComputedStyle(item).visibility==='visible';
}
export function menuItems(container:HTMLElement):HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>('.palm-ui-dropdown-menu__item:not(:disabled)')].filter(eligible);
}
export function focusMenuItem(container:HTMLElement,key:MenuNavigationKey):boolean {
  const items=[...container.querySelectorAll<HTMLButtonElement>('.palm-ui-dropdown-menu__item:not(:disabled)')];
  const length=items.length;
  if(!length)return false;
  const active=key==='Home'||key==='End'?-1:items.indexOf((container.getRootNode() as Document|ShadowRoot).activeElement as HTMLButtonElement);
  const focused=items[active];
  let index=nextMenuIndex(length,focused&&eligible(focused)?active:-1,key);
  if(index<0)return false;
  const backwards=key==='ArrowUp'||key==='End';
  // Only inspect candidates until a target is found; visibility is never cached.
  for(let visited=0;visited<length;visited++){
    const target=items[index];
    if(target&&eligible(target)){target.focus();return true;}
    index=nextMenuIndex(length,index,backwards?'ArrowUp':'ArrowDown');
  }
  return false;
}
