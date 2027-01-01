(p => {
  if(window.__komaReaderObserver)window.__komaReaderObserver.disconnect();
  if(window.__komaReaderLoad)document.removeEventListener('load',window.__komaReaderLoad,true);
  if(window.__komaReaderRefresh)window.__komaReaderRefresh();
  window.__komaReaderPrefs=p;
  const style=document.getElementById('koma-reader-style')||document.createElement('style');
  style.id='koma-reader-style';
  style.textContent=
    (p.size==='width'?'.koma-large-image{width:100%!important;max-width:100%!important;height:auto!important}':'')+
    (p.size==='height'?'.koma-large-image{max-height:95vh!important;width:auto!important;max-width:100%!important;object-fit:contain!important}':'')+
    (p.direction==='rtl'?'.koma-image-row{direction:rtl!important}':'')+
    (p.direction==='vertical'?
      '.koma-vertical-stack{display:flex!important;flex-direction:column!important;align-items:center!important;direction:ltr!important;height:auto!important;max-height:none!important;overflow:visible!important;scroll-snap-type:none!important;transform:none!important}'+
      '.koma-vertical-stack > .koma-vertical-page{position:static!important;transform:none!important;flex:none!important;order:initial!important;max-width:100%!important;scroll-snap-align:none!important}'+
      '.koma-vertical-stack img{max-width:100%!important}':'');
  (document.head||document.documentElement).append(style);
  const mark=()=>{
    if(p.size==='original'&&p.direction==='ltr')return;
    const groups=new Map();
    for(const img of document.images){
      if(img.naturalWidth<500)continue;
      img.classList.add('koma-large-image');
      const parent=img.parentElement;
      if(parent&&p.direction==='rtl'&&parent.querySelectorAll(':scope > img').length>1)parent.classList.add('koma-image-row');
      if(p.direction==='vertical'&&parent){
        // Only adapt groups of visible page images or simple image wrappers.
        const rect=img.getBoundingClientRect();
        if(!rect.width||!rect.height||getComputedStyle(img).visibility==='hidden')continue;
        let page=img,stack=parent;
        if(parent.children.length===1&&parent.parentElement){page=parent;stack=parent.parentElement}
        if(!groups.has(stack))groups.set(stack,[]);
        groups.get(stack).push(page);
      }
    }
    if(p.direction==='vertical'){
      for(const [stack,pages] of groups){
        if(pages.length<2||new Set(pages).size!==pages.length)continue;
        if(stack===document.body||stack===document.documentElement)continue;
        const pageSet=new Set(pages);
        const hasOtherContent=Array.from(stack.children).some(child=>{
          if(pageSet.has(child)||getComputedStyle(child).display==='none')return false;
          return !!child.textContent.trim()||child.matches('button,input,select,a,video,canvas')||!!child.querySelector('button,input,select,a,video,canvas,img');
        });
        if(hasOtherContent)continue;
        stack.classList.add('koma-vertical-stack');
        pages.forEach(page=>page.classList.add('koma-vertical-page'));
      }
    }
  };
  window.__komaReaderRefresh=()=>{
    document.querySelectorAll('.koma-large-image,.koma-image-row,.koma-vertical-stack,.koma-vertical-page').forEach(el=>el.classList.remove('koma-large-image','koma-image-row','koma-vertical-stack','koma-vertical-page'));
  };
  mark();
  let scheduled=false;
  const schedule=()=>{
    if(scheduled)return;
    scheduled=true;
    setTimeout(()=>{scheduled=false;if(window.__komaReaderPrefs===p)mark()},250);
  };
  if(p.size!=='original'||p.direction!=='ltr'){
    window.__komaReaderLoad=e=>{if(e.target instanceof HTMLImageElement)schedule()};
    document.addEventListener('load',window.__komaReaderLoad,true);
    const observer=new MutationObserver(records=>{
      if(records.some(r=>Array.from(r.addedNodes).some(n=>
        n.nodeType===1&&(n.matches('img')||n.querySelector('img')))))schedule();
    });
    observer.observe(document.documentElement,{childList:true,subtree:true});
    window.__komaReaderObserver=observer;
  }else{
    window.__komaReaderObserver=null;
    window.__komaReaderLoad=null;
  }
  if(!window.__komaShortcutKeys){
    window.__komaShortcutKeys=true;
    window.addEventListener('keydown',e=>{
      if(!e.ctrlKey)return;
      let action='';
      if(e.key==='Tab')action=e.shiftKey?'previous-tab':'next-tab';
      if(e.key.toLowerCase()==='s'&&!e.shiftKey)action='save-reader';
      if(e.key.toLowerCase()==='k'&&!e.shiftKey)action='search-library';
      if(action){e.preventDefault();window.chrome.webview.postMessage(JSON.stringify({action}));}
    },true);
  }
}) 
