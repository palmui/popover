import { hideNativePopover } from './positioner.js';

/** The logical state closes synchronously. A leaving surface is inert until
 * its visual exit finishes; reopen and destroy always settle the old surface. */
export function createPopupExit(panel:HTMLElement, animationName:string, onHide?:()=>void) {
  let generation=0, pending=false, finishing=false, previousInert:string|null=null, previousClosing:string|null=null;
  function finish() {
    const token=++generation;
    if(pending){
      pending=false;
      if(previousClosing===null)panel.removeAttribute('data-palm-popup-closing');
      else panel.setAttribute('data-palm-popup-closing',previousClosing);
      if(previousInert===null)panel.removeAttribute('inert');
      else panel.setAttribute('inert',previousInert);
    }
    const previousFinishing=finishing;
    finishing=true;
    try {
      const view=panel.ownerDocument.defaultView;
      try{hideNativePopover(panel);}
      catch(error){
        // Destruction inside beforetoggle may remove the native popover
        // attribute. Only a superseded native transition owns this error.
        if(token===generation||!view||!(error instanceof view.DOMException))throw error;
      }
      // A nested finish (such as destruction) may already have retired this
      // surface and restored caller-owned attributes.
      if(token===generation){panel.hidden=true;onHide?.();}
    } finally { finishing=previousFinishing; }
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
  return {close,finish,get finishing(){return finishing;},prepare(){if(pending)finish();},
    // The owner is permanently removing this surface during its native hide.
    retire(){generation++;pending=false;}};
}
