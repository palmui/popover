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
  return [...container.querySelectorAll<HTMLButtonElement>('.palm-ui-dropdown-menu__item:not(:disabled)')].filter(item=>!item.closest('[hidden], [inert]')&&item.getClientRects().length>0&&item.ownerDocument.defaultView?.getComputedStyle(item).visibility==='visible');
}
export function focusMenuItem(container:HTMLElement,key:MenuNavigationKey):boolean {
  const items=menuItems(container);
  const index=items.indexOf((container.getRootNode() as Document|ShadowRoot).activeElement as HTMLButtonElement);
  const target=items[nextMenuIndex(items.length,index,key)];
  if(!target)return false;
  target.focus();return true;
}
