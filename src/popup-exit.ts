import { hideNativePopover } from './positioner.js';

/** The logical state closes synchronously. A leaving surface is inert until
 * its visual exit finishes; reopen and destroy always settle the old surface. */
export function createPopupExit(panel:HTMLElement, animationName:string, onHide?:()=>void) {
  let generation=0, pending=false, previousInert:string|null=null, previousClosing:string|null=null;
  function finish() {
    generation++;
    if(pending){
      pending=false;
      if(previousClosing===null)panel.removeAttribute('data-palm-popup-closing');
      else panel.setAttribute('data-palm-popup-closing',previousClosing);
      if(previousInert===null)panel.removeAttribute('inert');
      else panel.setAttribute('inert',previousInert);
    }
    hideNativePopover(panel);panel.hidden=true;onHide?.();
  }
  function close(animate=true) {
    if(pending)finish();
    const view=panel.ownerDocument.defaultView;
    if(!animate||!view||!panel.isConnected||panel.hidden||view.matchMedia('(prefers-reduced-motion: reduce)').matches||view.getComputedStyle(panel).visibility==='hidden'||typeof panel.getAnimations!=='function'){
      finish();return;
    }
    const token=++generation;
    previousInert=panel.getAttribute('inert');previousClosing=panel.getAttribute('data-palm-popup-closing');
    pending=true;panel.setAttribute('inert','');panel.setAttribute('data-palm-popup-closing','');
    // Reading the animations flushes the CSS animation triggered by the attribute.
    const animations=panel.getAnimations().filter(animation=>'animationName' in animation&&animation.animationName===animationName);
    if(!animations.length){finish();return;}
    void Promise.allSettled(animations.map(animation=>animation.finished)).then(()=>{
      if(token===generation&&pending)finish();
    });
  }
  return {close,finish,prepare(){if(pending)finish();}};
}
