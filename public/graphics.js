(() => {
  const key='komanacre.light-graphics.v1';
  let light=true;
  let mode={preferred:false,active:false};
  const send=(action,extra={})=>window.chrome?.webview?.postMessage(JSON.stringify({action,...extra}));
  window.komaRenderingMode=info=>{
    mode=info;
    if(info.error){if(typeof toast==='function')toast(info.error);return}
    if(info.saved){
      if(typeof closeModal==='function')closeModal();
      if(typeof toast==='function')toast('Rendering preference saved. Restart KomaNacre to apply it.');
    }
  };
  send('get-rendering-mode');
  function renderingSettings(){
    if(!window.chrome?.webview){toast('Rendering mode is available in the Windows desktop app.');return}
    modal('Rendering mode','<form data-rendering-form><div class="form-grid">'+
      '<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="software" style="width:auto" '+(mode.preferred?'checked':'')+'> Use software rendering</label>'+
      '<p class="intro">Current session uses '+(mode.active?'software rendering':'hardware acceleration')+'. Restart KomaNacre after changing this setting.</p>'+
      '<p class="intro">Software rendering may reduce GPU process memory on some systems. It can increase CPU usage and slow scrolling.</p></div>'+
      '<div class="modal-actions"><button class="btn primary">Save setting</button></div></form>');
  }
  try { light=localStorage.getItem(key)!=='off'; } catch {}
  const sheet=document.createElement('link');
  sheet.rel='stylesheet';sheet.href='./light-graphics.css';document.head.append(sheet);
  function apply(){document.documentElement.classList.toggle('koma-light-graphics',light)}
  apply();
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-rendering-settings]')){renderingSettings();return}
    const toggle=e.target.closest('[data-graphics-toggle]');
    if(toggle){
      light=!light;
      try {localStorage.setItem(key,light?'on':'off')} catch {}
      apply();toggle.textContent='Lightweight interface: '+(light?'On':'Off');
      return;
    }
    if(e.target.closest('[data-action="settings"]'))setTimeout(()=>{
      const grid=document.querySelector('#overlay .form-grid');
      if(!grid||grid.querySelector('[data-graphics-toggle]'))return;
      const button=document.createElement('button');
      button.className='btn secondary';button.dataset.graphicsToggle='';
      button.textContent='Lightweight interface: '+(light?'On':'Off');
      grid.prepend(button);
      if(window.chrome?.webview){
        const rendering=document.createElement('button');
        rendering.className='btn secondary';rendering.dataset.renderingSettings='';
        rendering.textContent='Rendering mode';grid.prepend(rendering);
        send('get-rendering-mode');
      }
    },0);
  });
  document.addEventListener('submit',e=>{
    const form=e.target;if(!form.matches('[data-rendering-form]'))return;
    e.preventDefault();
    send('set-rendering-mode',{softwareRendering:form.elements.software.checked});
  });
})();
