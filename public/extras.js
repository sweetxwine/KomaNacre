(() => {
  const key='komanacre.extras.v1';
  const style=document.createElement('style');
  style.textContent='.stat-tile{flex:1;min-width:0;padding:12px 8px;background:var(--soft);border:1px solid var(--line);border-radius:10px}.stat-tile strong,.stat-tile small{display:block}.stat-tile strong{font-size:21px;color:var(--purple)}.stat-tile small{color:var(--muted);font-size:11px;margin-top:4px}.stat-chart{height:105px;display:flex;align-items:flex-end;gap:3px;padding:8px 0;border-bottom:1px solid var(--line)}.stat-chart span{flex:1;min-width:2px;background:var(--purple);border-radius:3px 3px 0 0}.form-grid input[type=color]{width:54px;height:32px;padding:2px}.nav [data-extra]{font:inherit}';
  document.head.append(style);
  const defaults={reader:{zoom:100,size:'original',direction:'ltr',discardIdle:false,discardOnSwitch:true},feeds:[],notifications:[],lastCheck:0};
  let prefs;
  try { prefs={...defaults,...JSON.parse(localStorage.getItem(key)||'{}')}; } catch { prefs=defaults; }
  prefs.reader={...defaults.reader,...prefs.reader};
  const desktop=()=>!!window.chrome?.webview;
  const send=(action,body={})=>{if(desktop())window.chrome.webview.postMessage(JSON.stringify({action,...body}))};
  const escExtra=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const webUrl=s=>{try{const u=new URL(s);return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}};
  function persist(){localStorage.setItem(key,JSON.stringify(prefs));}
  function backup(){
    send('backup-workspace',{backup:{version:1,workspace:data,extras:prefs,
      theme:localStorage.getItem('komanacre.theme.v1'),palettes:localStorage.getItem('komanacre.custom-palettes.v1')}});
  }
  let backupTimer;
  function scheduleBackup(){clearTimeout(backupTimer);backupTimer=setTimeout(backup,500);}
  window.komaScheduleBackup=scheduleBackup;
  const originalSave=save;
  save=function(){originalSave();scheduleBackup()};
  const originalRender=render;
  render=function(){
    originalRender();
    const navEl=document.querySelector('.nav');
    if(navEl)navEl.insertAdjacentHTML('beforeend','<button data-extra="stats">'+ico('history')+'Reading statistics</button><button data-extra="notifications">'+ico('spark')+'Chapter alerts'+(prefs.notifications.filter(n=>!n.read).length?' <span class="count">'+prefs.notifications.filter(n=>!n.read).length+'</span>':'')+'</button>');
  };
  function btn(label,action,id=''){return '<button type="button" class="btn ghost" data-extra="'+action+'" data-id="'+escExtra(id)+'">'+escExtra(label)+'</button>'}
  function input(label,name,value,type='text',attrs=''){return '<label>'+escExtra(label)+'<input name="'+name+'" type="'+type+'" value="'+escExtra(value)+'" '+attrs+'></label>'}
  function select(label,name,options,value){return '<label>'+escExtra(label)+'<select name="'+name+'">'+options.map(([v,l])=>'<option value="'+v+'" '+(v===value?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'}
  function stats(){
    const history=data.history.filter(h=>Number.isFinite(h.date));
    const day=d=>new Date(d).toLocaleDateString('en-CA');
    const days=new Set(history.map(h=>day(h.date)));
    const cursor=new Date();let streak=0;
    if(!days.has(day(cursor)))cursor.setDate(cursor.getDate()-1);
    while(days.has(day(cursor))&&streak<10000){streak++;cursor.setDate(cursor.getDate()-1)}
    const buckets=[];
    for(let i=29;i>=0;i--){let d=new Date();d.setDate(d.getDate()-i);buckets.push({date:day(d),count:history.filter(h=>day(h.date)===day(d)).length})}
    const max=Math.max(1,...buckets.map(b=>b.count));
    const genres={};for(const h of history){const t=data.titles.find(t=>t.id===h.id);if(t){const g=t.collection||'Unsorted';genres[g]=(genres[g]||0)+1}}
    modal('Reading statistics','<div class="form-grid"><div class="row">'+[['Chapter updates',history.length],['Current streak',streak+' days'],['Series read',new Set(history.map(h=>h.id)).size]].map(([l,v])=>'<div class="stat-tile"><strong>'+v+'</strong><small>'+l+'</small></div>').join('')+'</div><h3>Last 30 days</h3><div class="stat-chart">'+buckets.map(b=>'<span title="'+escExtra(b.date+' · '+b.count)+' updates" style="height:'+Math.max(3,b.count/max*90)+'px;opacity:'+(b.count?1:.25)+'"></span>').join('')+'</div><h3>Activity by collection</h3>'+(Object.entries(genres).sort((a,b)=>b[1]-a[1]).map(([g,n])=>'<div class="sub">'+escExtra(g)+' · '+n+' updates</div>').join('')||'<p class="intro">Save chapter progress to start tracking activity.</p>')+'<p class="intro">Statistics use recorded chapter updates.</p></div>');
  }
  function readerPrefs(){
    const r=prefs.reader;
    modal('Reader preferences','<form data-extra-form="reader"><div class="form-grid">'+
      input('Zoom (%)','zoom',r.zoom,'number','min="75" max="200" step="5" required')+
      select('Image sizing','size',[['original','Original website sizing'],['width','Fit large images to width'],['height','Fit large images to screen height']],r.size)+
      select('Reading direction','direction',[['ltr','Left to right'],['rtl','Right to left'],['vertical','Vertical scroll']],r.direction)+
      '<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" style="width:auto" name="discardOnSwitch" '+(r.discardOnSwitch?'checked':'')+'> Keep only the active reader loaded</label>'+
      '<p class="intro">Background tabs reload when selected. Saved scroll positions are restored where supported.</p>'+
      '<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" style="width:auto" name="discardIdle" '+(r.discardIdle?'checked':'')+'> Release other readers after 5 minutes</label>'+
      '<p class="intro">Vertical scroll stacks available page images when the site exposes them. Websites with a single page or custom viewer keep their own navigation.</p></div><div class="modal-actions"><button class="btn primary">Save preferences</button></div></form>');
  }
  function customTheme(){
    const colors={bg:'#14141e',side:'#101019',panel:'#1d1c29',line:'#30303f',muted:'#9998ae',text:'#f2f0fa',accent:'#aa8bfa'};
    modal('Create a theme','<form data-extra-form="theme"><div class="form-grid">'+input('Theme name','name','','text','required maxlength="40"')+
      Object.entries(colors).map(([k,v])=>input(k[0].toUpperCase()+k.slice(1),k,v,'color')).join('')+'</div><div class="modal-actions"><button class="btn primary">Save and apply</button></div></form>');
  }
  function feeds(){
    modal('Chapter alerts','<div class="form-grid"><p class="intro">Add a public RSS or Atom feed for a series or publisher. Feeds are checked every six hours while the app is open.</p>'+
      (prefs.notifications.length?prefs.notifications.slice(0,30).map((n,i)=>'<div class="history-item"><div><strong>'+escExtra(n.title)+'</strong><div class="sub">'+escExtra(n.feed)+' · '+escExtra(new Date(n.date).toLocaleDateString())+'</div></div>'+btn('Open','open-notification',i)+'</div>').join(''):'<p class="intro">No new chapters recorded yet.</p>')+
      '<h3>Feeds</h3>'+prefs.feeds.map((f,i)=>'<div class="history-item"><div><strong>'+escExtra(f.name)+'</strong><div class="sub">'+escExtra(f.url)+'</div></div>'+btn('Remove','remove-feed',i)+'</div>').join('')+
      '<form data-extra-form="feed" class="form-grid">'+input('Feed name','name','','text','required maxlength="80"')+input('RSS or Atom address','url','','url','required')+
      '<button class="btn primary">Add feed</button></form><div class="modal-actions">'+btn('Check now','check-feeds')+btn('Mark all read','read-notifications')+'</div><p class="sub" id="feed-status"></p></div>');
  }
  function backups(){
    modal('Automatic backups','<div class="form-grid"><p class="intro">The desktop app saves a dated backup of your library, preferences and themes when changes are made. One backup is kept per day.</p>'+
      btn('Open backup folder','backup-folder')+'<label>Restore a KomaNacre backup<input id="extra-restore" type="file" accept=".json,application/json"></label>'+
      btn('Save backup now','backup-now')+'</div>');
  }
  function shortcuts(){modal('Keyboard shortcuts','<div class="form-grid">'+
    [['Ctrl + K','Search library'],['Ctrl + Tab','Next reader tab'],['Ctrl + Shift + Tab','Previous reader tab'],['Ctrl + S','Save current reader page'],['F11','Toggle fullscreen'],['Esc','Exit fullscreen or close a dialog']].map(([k,v])=>'<div class="history-item"><strong>'+k+'</strong><span class="sub">'+v+'</span></div>').join('')+'</div>')}
  function checkFeeds(){
    if(!prefs.feeds.length){toast('Add a feed first.');return}
    if(!desktop()){toast('Feed checks require the desktop app.');return}
    const status=document.getElementById('feed-status');if(status)status.textContent='Checking feeds…';
    send('check-feeds',{feeds:prefs.feeds.map(f=>({name:f.name,url:f.url}))});
  }
  window.komaFeedResults=function(results){
    let fresh=0,errors=0;
    for(const r of results||[]){
      const f=prefs.feeds.find(f=>f.url===r.url);if(!f)continue;
      if(r.error){errors++;continue}
      const items=Array.isArray(r.items)?r.items:[];
      const seen=new Set(f.seen||[]);
      if(f.initialized)for(const item of items){
        if(!seen.has(item.id)&&webUrl(item.url)){
          prefs.notifications.unshift({title:item.title||'New chapter',url:item.url,feed:f.name,date:Date.now(),read:false});fresh++;
        }
      }
      f.seen=[...new Set([...items.map(i=>i.id),...seen])].slice(0,300);f.initialized=true;
    }
    prefs.notifications=prefs.notifications.slice(0,100);prefs.lastCheck=Date.now();persist();scheduleBackup();render();
    if(fresh&&desktop())send('notify-chapters',{count:fresh});
    const status=document.getElementById('feed-status');
    if(status)status.textContent=fresh+' new entries'+(errors?' · '+errors+' feeds unavailable':'');
    else if(fresh)toast(fresh+' new chapter alerts');
  };
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-extra]');
    if(b){
      const i=Number(b.dataset.id);
      switch(b.dataset.extra){
        case 'stats':stats();break;
        case 'reader-prefs':readerPrefs();break;
        case 'custom-theme':customTheme();break;
        case 'notifications':feeds();break;
        case 'backups':backups();break;
        case 'shortcuts':shortcuts();break;
        case 'check-feeds':checkFeeds();break;
        case 'remove-feed':prefs.feeds.splice(i,1);persist();scheduleBackup();feeds();break;
        case 'read-notifications':prefs.notifications.forEach(n=>n.read=true);persist();scheduleBackup();render();feeds();break;
        case 'open-notification':{
          const n=prefs.notifications[i];if(!n)break;n.read=true;persist();scheduleBackup();closeModal();render();
          if(webUrl(n.url))showReader(n.url,n.title);break
        }
        case 'backup-folder':send('open-backups');break;
        case 'backup-now':backup();toast('Backup requested');break;
        case 'memory-report':send('memory-report');break;
      }
      return;
    }
    if(e.target.closest('[data-action="settings"]'))queueMicrotask(()=>{
      const grid=document.querySelector('#overlay .form-grid');if(!grid||grid.querySelector('[data-extra]'))return;
      grid.insertAdjacentHTML('afterbegin',btn('Reader preferences','reader-prefs')+btn('Memory report','memory-report')+btn('Create custom theme','custom-theme')+btn('Automatic backups','backups')+btn('Keyboard shortcuts','shortcuts')+btn('Chapter alerts','notifications'));
    });
  });
  document.addEventListener('submit',e=>{
    const f=e.target;if(!f.dataset.extraForm)return;e.preventDefault();
    const v=Object.fromEntries(new FormData(f));
    if(f.dataset.extraForm==='reader'){
      prefs.reader={zoom:Math.max(75,Math.min(200,Number(v.zoom)||100)),size:v.size,direction:v.direction,discardIdle:v.discardIdle==='on',discardOnSwitch:v.discardOnSwitch==='on'};
      persist();send('reader-preferences',{preferences:prefs.reader});scheduleBackup();closeModal();toast('Reader preferences saved');
    }else if(f.dataset.extraForm==='theme'){
      const colors={};for(const k of ['bg','side','panel','line','muted','text','accent'])colors[k]=v[k];
      if(window.KomaTheme?.save(v.name,colors)){scheduleBackup();closeModal();toast('Custom theme applied')}
      else toast('Could not save theme');
    }else if(f.dataset.extraForm==='feed'){
      const url=webUrl(v.url);if(!url){toast('Enter a valid feed address');return}
      if(prefs.feeds.some(f=>f.url===url)){toast('Feed already added');return}
      prefs.feeds.push({name:v.name.trim(),url,seen:[],initialized:false});persist();scheduleBackup();feeds();checkFeeds();
    }
  });
  document.addEventListener('change',async e=>{
    if(e.target.id!=='extra-restore'||!e.target.files[0])return;
    try{
      const b=JSON.parse(await e.target.files[0].text()),w=b.workspace;
      if(b.version!==1||!Array.isArray(w?.titles)||!Array.isArray(w.sites)||!Array.isArray(w.collections)||!Array.isArray(w.history))throw Error();
      if(!confirm('Replace your current workspace and preferences with this backup?'))return;
      data=w;if(b.extras)prefs={...defaults,...b.extras};persist();
      if(b.theme)localStorage.setItem('komanacre.theme.v1',b.theme);
      if(b.palettes)localStorage.setItem('komanacre.custom-palettes.v1',b.palettes);
      originalSave();location.reload();
    }catch{toast('Could not restore that backup')}
  });
  document.addEventListener('keydown',e=>{
    if(desktop()&&e.ctrlKey&&e.key==='Tab'){e.preventDefault();send(e.shiftKey?'previous-tab':'next-tab')}
    if(e.ctrlKey&&e.key.toLowerCase()==='k'){e.preventDefault();navigate('library');document.querySelector('[data-input="search"]')?.focus()}
    if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==='s'){e.preventDefault();stats()}
  });
  render();
  send('reader-preferences',{preferences:prefs.reader});
  backup();
  if(desktop()&&prefs.feeds.length&&Date.now()-(prefs.lastCheck||0)>21600000)checkFeeds();
  setInterval(()=>{if(desktop()&&prefs.feeds.length&&Date.now()-(prefs.lastCheck||0)>21600000)checkFeeds()},60000);
})();
