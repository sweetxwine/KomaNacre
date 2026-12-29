(p => {
  if (!p) return;
  let stopped=false;
  const stop=()=>{stopped=true;cleanup()};
  const events=['wheel','pointerdown','touchstart','keydown'];
  const cleanup=()=>events.forEach(name=>window.removeEventListener(name,stop,true));
  events.forEach(name=>window.addEventListener(name,stop,true));
  const restore = () => {
    if(stopped)return;
    const root = document.scrollingElement || document.documentElement;
    if (root) { root.scrollLeft = p.x || 0; root.scrollTop = p.y || 0; }
    if (p.selector) {
      try {
        const el = document.querySelector(p.selector);
        if (el) { el.scrollLeft = p.left || 0; el.scrollTop = p.top || 0; }
      } catch {}
    }
  };
  restore();
  setTimeout(restore, 400);
  setTimeout(restore, 1400);
  setTimeout(restore, 3500);
  setTimeout(()=>{restore();cleanup()},6000);
})
