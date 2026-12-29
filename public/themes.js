(() => {
  const presets = {
    violet: {name:'Nacre Violet',bg:'#14141e',side:'#101019',panel:'#1d1c29',line:'#30303f',muted:'#9998ae',text:'#f2f0fa',accent:'#aa8bfa'},
    sakura: {name:'Sakura Ink',bg:'#1e151e',side:'#170f19',panel:'#2b1e2c',line:'#493247',muted:'#c09bb2',text:'#fff0f6',accent:'#ef91bd'},
    ocean: {name:'Abyss Blue',bg:'#101b25',side:'#0b141e',panel:'#182938',line:'#2b4053',muted:'#91adc2',text:'#e5f4ff',accent:'#69bdf5'},
    forest: {name:'Jade Garden',bg:'#131e19',side:'#0e1612',panel:'#1d2b23',line:'#35473a',muted:'#9aaf9e',text:'#edf6ed',accent:'#7acb9b'},
    ember: {name:'Ember Paper',bg:'#211812',side:'#18110d',panel:'#30241b',line:'#4c3829',muted:'#c1a68e',text:'#fff1df',accent:'#efaa6c'}
  };
  const key='komanacre.theme.v1';
  const customKey='komanacre.custom-palettes.v1';
  try {
    const custom=JSON.parse(localStorage.getItem(customKey)||'{}');
    for(const [id,p] of Object.entries(custom)) {
      if(id.startsWith('custom-')&&p&&['bg','side','panel','line','muted','text','accent'].every(k=>/^#[0-9a-f]{6}$/i.test(p[k]||'')))presets[id]=p;
    }
  } catch {}
  const valid=c=>/^#[0-9a-f]{6}$/i.test(c||'');
  const mix=(a,b,n)=>{
    const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
    const x=rgb(a),y=rgb(b);
    return '#'+x.map((v,i)=>Math.round(v*(1-n)+y[i]*n).toString(16).padStart(2,'0')).join('');
  };
  let choice={preset:'violet',accent:''};
  try { const saved=JSON.parse(localStorage.getItem(key)); if(saved&&presets[saved.preset])choice=saved; } catch {}
  function apply() {
    const p={...presets[choice.preset]};
    if(valid(choice.accent))p.accent=choice.accent;
    const root=document.documentElement.style;
    for(const k of ['bg','side','panel','line','muted','text','accent'])root.setProperty('--'+(k==='accent'?'purple':k),p[k]);
    root.setProperty('--bright',mix(p.accent,'#ffffff',.18));
    root.setProperty('--soft',mix(p.panel,p.accent,.16));
    let css=document.getElementById('theme-overrides');
    if(!css){css=document.createElement('style');css.id='theme-overrides';document.head.append(css)}
    css.textContent='.topbar{background:'+p.side+'}.primary{background:'+p.accent+'}.hero{background:radial-gradient(ellipse at 75% 40%,'+mix(p.panel,p.accent,.3)+','+p.panel+' 65%,'+p.bg+');border-color:'+p.line+'}.hero:after{background:linear-gradient(90deg,'+p.panel+' 0%,'+p.panel+' 29%,transparent 57%)}.nav button.active,.collection-link.active{background:'+mix(p.panel,p.accent,.22)+';color:'+p.accent+'}.brandmark{background:'+p.accent+'}.accent,.eyebrow,.linkbtn{color:'+p.accent+'}.progress span{background:'+p.accent+'}.btn.secondary,.field,input,select,.searchfield{border-color:'+p.line+'}';
    if(window.chrome?.webview)window.chrome.webview.postMessage(JSON.stringify({action:'set-theme',palette:p}));
    window.komaScheduleBackup?.();
  }
  function picker() {
    const dialog=document.createElement('dialog');
    dialog.className='modal theme-picker';
    dialog.style.color='var(--text)';
    dialog.style.margin='auto';
    dialog.innerHTML='<div class="modal-head"><h2>Appearance</h2><button class="mini" data-close-theme aria-label="Close">×</button></div><p class="intro">Choose a palette for the library and reader.</p><div class="theme-options" style="display:grid;gap:8px;margin:16px 0"></div><label style="display:flex;align-items:center;gap:12px">Custom accent <input type="color" value="'+(valid(choice.accent)?choice.accent:presets[choice.preset].accent)+'"></label><div class="modal-actions"><button class="btn ghost" data-reset-theme>Reset accent</button><button class="btn primary" data-close-theme>Done</button></div>';
    const options=dialog.querySelector('.theme-options');
    function draw(){
      options.innerHTML='';
      for(const [id,p] of Object.entries(presets)){
        const b=document.createElement('button');b.className='btn ghost';b.style.justifyContent='flex-start';
        b.innerHTML='<span style="width:22px;height:22px;border-radius:50%;background:'+p.accent+'"></span>';
        b.append(document.createTextNode(p.name+(choice.preset===id?' ✓':'')));
        b.onclick=()=>{choice={preset:id,accent:''};persist();dialog.querySelector('input').value=p.accent;draw()};
        options.append(b);
      }
    }
    function persist(){localStorage.setItem(key,JSON.stringify(choice));apply()}
    dialog.querySelector('input').oninput=e=>{choice.accent=e.target.value;persist()};
    dialog.querySelector('[data-reset-theme]').onclick=()=>{choice.accent='';dialog.querySelector('input').value=presets[choice.preset].accent;persist()};
    dialog.querySelectorAll('[data-close-theme]').forEach(b=>b.onclick=()=>dialog.close());
    dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);draw();dialog.showModal();
  }
  window.KomaTheme={
    save(name,colors){
      if(!name.trim()||!['bg','side','panel','line','muted','text','accent'].every(k=>valid(colors[k])))return false;
      const id='custom-'+Date.now();
      presets[id]={...colors,name:name.trim().slice(0,40)};
      try {
        const stored=JSON.parse(localStorage.getItem(customKey)||'{}');
        stored[id]=presets[id];localStorage.setItem(customKey,JSON.stringify(stored));
        choice={preset:id,accent:''};localStorage.setItem(key,JSON.stringify(choice));apply();return true;
      } catch {return false}
    },
    open:picker
  };
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-theme-picker]')){picker();return}
    if(e.target.closest('[data-action="settings"]'))queueMicrotask(()=>{
      const grid=document.querySelector('#overlay .form-grid');
      if(grid&&!grid.querySelector('[data-theme-picker]')){
        const b=document.createElement('button');b.className='btn secondary';b.dataset.themePicker='';b.textContent='Appearance and themes';grid.prepend(b);
      }
    });
  });
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply);else apply();
})();
