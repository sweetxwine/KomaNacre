const paths = {
  mark:'<path d="M5 3v18m0-9L18 3M5 12l13 9M12 12l7-5m-7 5 7 5"/>',
  book:'<path d="M3 5c4-1 7 0 9 2 2-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2z"/><path d="M12 7v14"/>',
  home:'<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="14" y="3" width="7" height="8" rx="2"/><rect x="3" y="14" width="8" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  library:'<path d="M4 4v16M8 4v16M12 5l4 14m1-15 4 15"/>',
  globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  history:'<path d="M3 12a9 9 0 1 0 3-7L3 8m0-5v5h5M12 7v5l4 2"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
  chevron:'<path d="m9 6 6 6-6 6"/>',
  spark:'<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z"/>',
  play:'<path d="m8 5 12 7-12 7z"/>',
  folder:'<path d="M3 7V5h7l2 3h9v11H3z"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3-8 8-8s8 3 8 8"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  external:'<path d="M13 4h7v7m0-7L9 15M10 5H4v15h15v-6"/>',
  menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m10 3-1 3-3 1-2 3 2 2-1 3 3 3 3-1 2 4 3-2 1-3 3-1 1-4-3-2-1-3-4-1z"/>'
};
function ico(name,size=20){return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||'')+'</svg>'}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
const uid=()=>crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)+Math.random().toString(36).slice(2);
const palettes=[
  ['#241c49','#9d77d6','#e3a9cb','#372558'],['#123c49','#4f9f9e','#b8e1be','#185363'],
  ['#48243c','#ca6481','#f5b49d','#702e4c'],['#283653','#678dbd','#c6d8e9','#354d75'],
  ['#483023','#c38b57','#f3ce8e','#754732'],['#34234d','#9071c6','#d6b9f4','#584478']
];
function cover(t){
  const base=drawnCover(t),url=validUrl(t.coverUrl||'');
  return url?base.replace('</div>','<img class="saved-cover" src="'+esc(url)+'" alt="" loading="lazy" onerror="this.remove()"></div>'):base;
}
function drawnCover(t){
  const p=palettes[(Number(t.art)||0)%palettes.length]||palettes[0];
  const n=(Number(t.art)||0)%3;
  let art='';
  for(let i=0;i<11;i++){let x=i*15-5,h=18+((i*17+(Number(t.art)||0)*11)%44); art+='<path d="M'+x+' 161v-'+h+'h12v'+h+'z" fill="'+p[3]+'" stroke="'+p[0]+'" stroke-width="1.3"/>';for(let j=0;j<3;j++) art+='<path d="M'+(x+3)+' '+(165-h+j*8)+'h6" stroke="'+p[1]+'" stroke-width="1"/>'}
  let subject=n===0?'<path d="M36 180q3-25 26-36l13-14 17 4 13 15q20 10 23 31z" fill="'+p[0]+'"/><path d="M60 89q-10 20 2 39 12 21 26 14 18-10 20-35l-9-25z" fill="'+p[2]+'"/><path d="M53 113q-8-32 14-43 23-13 41 9 14 18 1 46l-7-24-10 12 2-21q-15 17-39 24l1 23-11 17z" fill="'+p[0]+'"/><path d="m64 115 12-3m12-2 11-5m-23 24 10 2" stroke="'+p[0]+'" stroke-width="2"/>':
  n===1?'<path d="M35 179q6-28 29-36l9-14 22 2 13 18q17 10 23 30z" fill="'+p[0]+'"/><path d="M60 92q-10 19 4 40l19 12q18-9 22-33l-8-23z" fill="'+p[2]+'"/><path d="M51 116q-6-34 18-42 28-10 39 15l5 26-15-17-15 11 2-17q-17 17-34 24z" fill="'+p[0]+'"/><path d="m63 115 12 1m13-4 10-4" stroke="'+p[0]+'" stroke-width="2"/>':
  '<path d="M22 177l28-45 22 25 26-43 40 63z" fill="'+p[0]+'"/><path d="m49 132 10 13-10-4-9 8zm49-18 17 27-17-10-12 8z" fill="'+p[2]+'"/>';
  return '<div class="cover"><svg viewBox="0 0 160 210" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustrated cover for '+esc(t.title)+'"><rect width="160" height="210" fill="'+p[0]+'"/><circle cx="109" cy="62" r="39" fill="'+p[2]+'"/><g opacity=".35" stroke="'+p[1]+'"><path d="M0 33l160 46M0 44l160 46M0 55l160 46M0 66l160 46M0 77l160 46"/></g>'+art+subject+'<rect y="178" width="160" height="32" fill="'+p[0]+'"/><text x="80" y="192" fill="'+p[2]+'" font-family="Georgia,serif" font-size="'+(t.title.length>17?9:12)+'" font-weight="bold" text-anchor="middle" textLength="'+Math.min(145,t.title.length*7)+'" lengthAdjust="spacingAndGlyphs">'+esc(t.title)+'</text><path d="M55 199h50" stroke="'+p[1]+'"/></svg></div>';
}
function initial(){
  const sites=[
    {id:'mplus',name:'MANGA Plus',url:'https://mangaplus.shueisha.co.jp/',color:'#e45c4d'},
    {id:'viz',name:'VIZ',url:'https://www.viz.com/',color:'#5479d9'},
    {id:'webtoon',name:'WEBTOON',url:'https://www.webtoons.com/',color:'#1ca768'}
  ];
  const titles=[
    ['Midnight Courier',18,32,'reading','Adventure',0],['Glass Garden',9,24,'reading','Fantasy',1],
    ['Crimson Echo',26,40,'reading','Drama',2],['Ashen Atlas',0,20,'planned','Adventure',3],
    ['Golden Tide',12,12,'completed','Fantasy',4]
  ].map((a,i)=>({id:'sample'+i,title:a[0],chapter:a[1],total:a[2],status:a[3],collection:a[4],art:a[5],url:'',site:'',sample:true,updated:Date.now()-i*86400000}));
  return {sites,titles,collections:['Adventure','Fantasy','Drama'],history:[]};
}
const KEY='mangahaven.workspace.v1';
let data;
try{data=JSON.parse(localStorage.getItem(KEY))||initial()}catch{data=initial()}
let page='overview', selectedCollection='', readerUrl='', readerName='', readerSite='', readerTitle='', pendingMetadata={}, search='', filter='all', sort='recent', menu=false;
function save(){localStorage.setItem(KEY,JSON.stringify(data))}
function toast(s){let el=document.createElement('div');el.className='toast';el.textContent=s;document.body.append(el);setTimeout(()=>el.remove(),2600)}
function action(name,label,icon,cls='btn secondary',id=''){return '<button type="button" class="'+cls+'" data-action="'+name+'" data-id="'+esc(id)+'">'+(icon?ico(icon,17):'')+esc(label)+'</button>'}
function nav(name,label,icon,count){return '<button data-action="nav" data-id="'+name+'" class="'+(page===name?'active':'')+'">'+ico(icon)+label+(count===undefined?'':'<span class="count">'+count+'</span>')+'</button>'}
function side(){
  return '<aside class="sidebar '+(menu?'show':'')+'"><div class="brand"><div class="brandmark">'+ico('mark',23)+'</div><div><strong>KomaNacre</strong><small>Reading workspace</small></div></div><div class="navlabel">Workspace</div><nav class="nav">'+
  nav('overview','Overview','home')+nav('library','My library','library',data.titles.length)+nav('sites','Websites','globe',data.sites.length)+nav('history','Reading history','history')+
  '</nav><div class="side-rule"></div><div class="collection-heading"><div class="navlabel">Collections</div><button class="mini" data-action="collection" aria-label="Add collection">'+ico('plus',16)+'</button></div>'+
  data.collections.map((c,i)=>'<button class="collection-link '+(page==='collection'&&selectedCollection===c?'active':'')+'" data-action="open-collection" data-id="'+esc(c)+'"><span class="dot" style="background:'+['#ac8df8','#65bfa6','#e58da8','#e2b06f'][i%4]+'"></span>'+esc(c)+'<span class="count">'+data.titles.filter(t=>t.collection===c).length+'</span></button>').join('')+
  '<div class="side-bottom"><div class="avatar">'+ico('user',19)+'</div><div><strong>Local workspace</strong><small>Personal library</small></div><button class="mini" style="margin-left:auto" data-action="settings" aria-label="Workspace settings">'+ico('settings',17)+'</button></div></aside>';
}
const labels={overview:'Overview',library:'My library',sites:'Websites',history:'Reading history',collection:'Collection',reader:'Website viewer'};
function pct(t){return t.total>0?Math.min(100,Math.round(t.chapter/t.total*100)):0}
function statusLabel(s){return ({reading:'Reading',planned:'Plan to read',completed:'Completed'})[s]||s}
function continueCard(t){return '<button class="continue-card" data-action="resume" data-id="'+esc(t.id)+'">'+cover(t)+'<div class="continue-info"><h3>'+esc(t.title)+'</h3><div class="sub">Chapter '+t.chapter+(t.total?' / '+t.total:'')+'</div><div class="progress"><span style="width:'+pct(t)+'%"></span></div><div class="progress-label">'+(t.total?pct(t)+'% complete':'In progress')+'</div></div></button>'}
function libraryCard(t){return '<button class="library-card" data-action="resume" data-id="'+esc(t.id)+'">'+cover(t)+'<div class="card-info"><h3>'+esc(t.title)+'</h3><div class="sub">'+esc(t.collection||'Unsorted')+'</div><span class="badge '+esc(t.status)+'">'+statusLabel(t.status)+'</span></div></button>'}
function sectionHead(title,icon,link,label){return '<div class="section-head"><div class="section-title"><span class="accent">'+ico(icon,21)+'</span><h2>'+title+'</h2></div>'+(link?'<button class="linkbtn" data-action="nav" data-id="'+link+'">'+label+' '+ico('arrow',16)+'</button>':'')+'</div>'}
function overview(){
  let reading=data.titles.filter(t=>t.status==='reading').sort((a,b)=>b.updated-a.updated).slice(0,3);
  let titles=[...data.titles].sort((a,b)=>b.updated-a.updated).slice(0,10);
  return '<div class="hero"><div class="hero-art"></div><div class="hero-copy"><div class="eyebrow">'+ico('spark',14)+' YOUR READING WORKSPACE</div><h1>Your manga universe.</h1><p>All your favorite stories, websites, and reading progress in one place.</p>'+action('nav','Explore library','library','btn primary','library')+'</div></div>'+
  '<section class="section">'+sectionHead('Continue reading','play','history','Reading history')+(reading.length?'<div class="continue-grid">'+reading.map(continueCard).join('')+'</div>':'<div class="empty">No titles in progress yet. Add a title to start tracking.</div>')+'</section>'+
  '<section class="section">'+sectionHead('Your library','library','library','View library')+(titles.length?'<div class="library-grid">'+titles.map(libraryCard).join('')+'</div>':'<div class="empty">Your library is empty. '+action('new-title','Add a title','plus')+'</div>')+'</section>'+
  (data.titles.some(t=>t.sample)?'<p class="sub" style="margin-top:14px">Illustrated sample titles are included to get you started. Edit or remove them anytime.</p>':'');
}
function library(){
  let list=data.titles.filter(t=>(page!=='collection'||t.collection===selectedCollection)&&t.title.toLowerCase().includes(search.toLowerCase())&&(filter==='all'||t.status===filter));
  list.sort(sort==='az'?(a,b)=>a.title.localeCompare(b.title):(a,b)=>b.updated-a.updated);
  return '<div class="page-head"><div><h1 class="page-title">'+esc(page==='collection'?selectedCollection:'My library')+'</h1><p class="intro">Organize your stories and keep your place.</p></div><div class="top-actions">'+(page==='collection'?action('manage-collection','Manage','','btn ghost'):'')+action('new-title','Add title','plus','btn primary')+'</div></div>'+
  '<div class="toolbar"><label class="searchfield">'+ico('search',18)+'<input data-input="search" placeholder="Search titles…" value="'+esc(search)+'"></label><select data-change="filter" aria-label="Filter status">'+['all','reading','planned','completed'].map(s=>'<option value="'+s+'" '+(filter===s?'selected':'')+'>'+ (s==='all'?'All statuses':statusLabel(s))+'</option>').join('')+'</select><select data-change="sort" aria-label="Sort titles"><option value="recent" '+(sort==='recent'?'selected':'')+'>Recently updated</option><option value="az" '+(sort==='az'?'selected':'')+'>Title A–Z</option></select></div>'+
  (list.length?'<div class="library-grid">'+list.map(libraryCard).join('')+'</div>':'<div class="empty">No matching titles found.</div>');
}
function sites(){
  return '<div class="page-head"><div><h1 class="page-title">Websites</h1><p class="intro">Browse your reading websites and save titles to your library.</p></div>'+action('new-site','Add website','plus','btn primary')+'</div><div class="sites-grid">'+data.sites.map(s=>'<div class="site-card"><div class="site-icon" style="background:'+esc(s.color||'#7752a9')+'">'+esc(s.name.charAt(0).toUpperCase())+'</div><div><h3>'+esc(s.name)+'</h3><div class="sub">'+esc(s.url)+'</div></div><div class="site-actions">'+action('view-site','Browse site','globe','btn primary',s.id)+action('edit-site','Edit','','btn ghost',s.id)+'</div></div>').join('')+'</div>';
}
function historyPage(){return '<div class="page-head"><div><h1 class="page-title">Reading history</h1><p class="intro">Your recorded chapter updates, newest first.</p></div></div>'+(data.history.length?data.history.map(h=>{let t=data.titles.find(x=>x.id===h.id);return t?'<div class="history-item">'+cover(t)+'<div><h3>'+esc(t.title)+'</h3><div class="sub">Chapter '+h.chapter+' · '+esc(new Date(h.date).toLocaleString())+'</div></div>'+action('edit','Update','','btn ghost',t.id)+'</div>':''}).join(''):'<div class="empty">Chapter updates will appear here when you save reading progress.</div>')}
function reader(){
  let t=data.titles.find(x=>x.id===readerTitle),site=data.sites.find(x=>x.id===readerSite);
  return '<div class="page-head"><div><h1 class="page-title">'+esc(readerName)+'</h1><p class="intro">'+(site?esc(site.name)+' · ':'')+(t?'Chapter '+t.chapter:'Browse website')+'</p></div><div class="top-actions">'+action(t?'edit':'save-reading',t?'Edit progress':'Add to library',t?'book':'plus','btn primary',t?t.id:'')+action('external-url','Open externally','external','btn ghost')+'</div></div>'+
    '<form class="reader-address" data-form="address"><input id="reader-address" name="url" aria-label="Page address" type="url" required value="'+esc(readerUrl)+'"><button type="button" class="btn ghost" data-action="paste-address">Paste</button><button class="btn secondary">Go</button></form>'+
    '<div class="reader"><iframe title="Website viewer" src="'+esc(readerUrl)+'" referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="reader-note">Navigate using the website. To save a specific series or chapter, paste its page address above, choose Go, then save it. Embedded pages may prevent viewing here.</div></div>'+
    '<div class="toolbar">'+action(t?'save-position':'save-reading',t?'Save this page as last viewed':'Add this page to library','plus','btn secondary')+action('nav','Library','library','btn ghost','library')+action('nav','Websites','globe','btn ghost','sites')+'</div>';
}
function render(){
  let body=page==='overview'?overview():page==='library'||page==='collection'?library():page==='sites'?sites():page==='history'?historyPage():reader();
  document.getElementById('app').innerHTML='<div class="shell">'+side()+'<main class="main"><header class="topbar"><button class="iconbtn mobile-menu" data-action="menu" aria-label="Toggle navigation">'+ico('menu')+'</button><div class="crumb"><span class="workspace">Workspace</span>'+ico('chevron',14)+'<b>'+esc(labels[page])+'</b></div><div class="top-actions">'+(window.chrome?.webview?action('open-tabs','Reader tabs','book','btn ghost'):'')+'<button class="iconbtn" data-action="search" aria-label="Search library">'+ico('search',19)+'</button>'+action('new-title','Add title','plus','btn primary')+'</div></header><div class="content">'+body+'</div></main></div>';
  if(window.chrome?.webview){
    document.querySelector('.top-actions')?.insertAdjacentHTML('afterbegin',action('fullscreen','Full screen','','btn ghost'));
  }
}
function modal(title,content){
  document.getElementById('overlay').innerHTML='<div class="modal-back"><div class="modal" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class="modal-head"><h2>'+esc(title)+'</h2><button class="mini" data-action="close" aria-label="Close">'+ico('close',19)+'</button></div>'+content+'</div></div>';
  document.querySelector('.modal input,.modal select,.modal button')?.focus();
}
function closeModal(){document.getElementById('overlay').innerHTML=''}
function field(label,name,value='',type='text',extra=''){return '<label>'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>'}
function opt(value,label,selected){return '<option value="'+esc(value)+'" '+(selected?'selected':'')+'>'+esc(label)+'</option>'}
function titleForm(id,draft){
  let t=data.titles.find(x=>x.id===id)||draft||{title:'',chapter:0,total:0,status:'planned',collection:page==='collection'?selectedCollection:'',url:'',site:''};
  let exists=!!id;
  modal(exists?'Edit title':'Add a title','<form data-form="title" data-id="'+esc(id||'')+'"><div class="form-grid">'+field('Title','title',t.title,'text','required maxlength="100"')+
    '<label>Status<select name="status">'+['planned','reading','completed'].map(s=>opt(s,statusLabel(s),s===t.status)).join('')+'</select></label>'+
    '<div class="row">'+field('Current chapter','chapter',t.chapter,'number','min="0" step="1" required')+field('Total chapters (optional)','total',t.total||'','number','min="0" step="1"')+'</div>'+
    '<label>Collection<select name="collection">'+opt('','Unsorted',!t.collection)+data.collections.map(c=>opt(c,c,c===t.collection)).join('')+'</select></label>'+
    '<label>Website<select name="site">'+opt('','No website',!t.site)+data.sites.map(s=>opt(s.id,s.name,s.id===t.site)).join('')+'</select></label>'+
    field('Reading link (optional)','url',t.url,'url','placeholder="https://…"')+
    field('Author (optional)','author',t.author||'','text','maxlength="100"')+
    field('Cover image address (optional)','coverUrl',t.coverUrl||'','url','placeholder="https://…"')+
    '<label>Description<textarea name="description" rows="4" maxlength="1500">'+esc(t.description||'')+'</textarea></label></div>'+
    '<div class="modal-actions">'+(draft?.fromReader?action('choose-series','Existing series','','btn ghost'):'')+(exists?action('delete-title','Delete','','btn ghost danger',id):'')+(exists&&(t.url||t.site)?action('read-title','Read','external','btn secondary',id):'')+'<button class="btn primary" type="submit">Save title</button></div></form>');
}
function siteForm(id){
  let s=data.sites.find(x=>x.id===id)||{name:'',url:'',color:'#7752a9'};
  modal(id?'Edit website':'Add website','<form data-form="site" data-id="'+esc(id||'')+'"><div class="form-grid">'+field('Website name','name',s.name,'text','required maxlength="60"')+field('Website address','url',s.url,'url','required placeholder="https://example.com"')+field('Icon color','color',s.color,'color')+'</div><div class="modal-actions">'+(id?action('delete-site','Delete','','btn ghost danger',id):'')+'<button class="btn primary" type="submit">Save website</button></div></form>');
}
function collectionForm(){
  modal('Add collection','<form data-form="collection"><div class="form-grid">'+field('Collection name','name','','text','required maxlength="40"')+'</div><div class="modal-actions"><button class="btn primary">Create collection</button></div></form>');
}
function settings(){
  modal('Workspace settings','<div class="form-grid"><p class="intro">Your workspace is saved in this browser. Export a backup to move it to another device or browser.</p>'+
    action('export','Export workspace','external','btn secondary')+'<label>Import workspace<input id="import-file" type="file" accept=".json,application/json"></label>'+
    (data.titles.some(t=>t.sample)?action('clear-samples','Remove sample titles','','btn ghost danger'):'')+
    '<p class="intro">Collections can be managed from their sidebar entries.</p></div>');
}
function validUrl(v){
  try{let u=new URL(v);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}
}
function navigate(p){
  page=p;menu=false;search='';filter='all';sort='recent';closeModal();render();window.scrollTo(0,0);
}
function openExternal(url){let u=validUrl(url);if(u)window.open(u,'_blank','noopener,noreferrer');else toast('No valid reading link saved.')}
function showReader(url,name,site='',title=''){
  let u=validUrl(url);if(!u){toast('Save a reading link first.');return}
  if(window.chrome?.webview){
    window.chrome.webview.postMessage(JSON.stringify({action:'open-reader',url:u,site,title,name}));
    return;
  }
  readerUrl=u;readerName=name;readerSite=site;readerTitle=title;navigate('reader');
}
window.desktopSavePage=function(payload){
  let u=validUrl(payload.url||'');if(!u)return;
  pendingMetadata=payload.metadata||{};
  if(validUrl(pendingMetadata.url||'')!==u)pendingMetadata={};
  readerUrl=u;readerSite=payload.site||'';readerTitle=payload.title||'';
  let t=data.titles.find(x=>x.id===readerTitle);
  if(!t){
    let matches=seriesMatches(u,readerSite,pendingMetadata.title||'');
    if(matches.length){
      matchSeriesForm(matches);
      return;
    }
  }
  if(t){
    modal('Save reading position','<form data-form="position"><div class="form-grid">'+field('Link to the chapter or panel','url',u,'url','required')+field('Current chapter','chapter',t.chapter,'number','required min="0" step="1"')+'</div><div class="modal-actions"><button class="btn primary">Save position</button></div></form>');
  }else{
    newFromMetadata();
  }
};
function matchSeriesForm(matches){
  let ordered=[...matches,...data.titles.filter(t=>!matches.some(m=>m.id===t.id))];
  modal('Save chapter','<form data-form="match-series"><div class="form-grid"><p class="intro">Choose the library series this chapter belongs to.</p><label>Series<select name="series" required>'+opt('','Choose a series',true)+ordered.map(x=>opt(x.id,x.title,false)).join('')+'</select></label>'+field('Current chapter','chapter','','number','required min="0" step="1"')+'</div><div class="modal-actions">'+action('new-from-metadata','Add as new','','btn ghost')+'<button class="btn primary">Update series</button></div></form>');
}
function normalizedSeries(s){
  return String(s||'').toLowerCase().replace(/\b(?:chapter|ch\.?|episode|ep\.?)\s*\d+(?:\.\d+)?\b.*$/i,'').replace(/[\s\-|:–—]+$/g,'').trim();
}
function seriesMatches(url,site,title){
  let host;try{host=new URL(url).hostname}catch{return []}
  let name=normalizedSeries(title);
  return data.titles.filter(t=>{
    if(t.url===url)return true;
    let sameSite=site&&t.site===site;
    try{sameSite=sameSite||new URL(t.url).hostname===host}catch{}
    return sameSite&&name.length>2&&normalizedSeries(t.title)===name;
  });
}
function newFromMetadata(){
  let m=pendingMetadata;
  titleForm('',{fromReader:true,title:normalizedSeries(m.title)?String(m.title).replace(/\s*[-|:]?\s*(?:chapter|ch\.?|episode|ep\.?)\s*\d+.*$/i,'').trim():'',chapter:0,total:0,status:'reading',collection:'',url:readerUrl,site:readerSite,
    author:m.author||'',description:m.description||'',coverUrl:validUrl(m.coverUrl||'')});
}
function currentAddress(){
  return validUrl(document.getElementById('reader-address')?.value.trim()||readerUrl);
}
function seriesLink(t){
  let u=validUrl(t.url||''),s=data.sites.find(x=>x.id===t.site);
  if(!u)return '';
  if(s&&u.replace(/\/$/,'')===validUrl(s.url).replace(/\/$/,''))return '';
  try{if(new URL(u).pathname==='/'&&!new URL(u).search&&!new URL(u).hash)return ''}catch{return ''}
  return u;
}
function requestSeriesLink(t){
  modal('Link for '+t.title,'<form data-form="series-link" data-id="'+esc(t.id)+'"><div class="form-grid"><p class="intro">This entry has no saved series link. Paste the address of its series page or the chapter you last viewed.</p>'+field('Series or chapter address','url','','url','required placeholder="https://…"')+'</div><div class="modal-actions">'+action('browse-title-site','Browse website','globe','btn ghost',t.id)+'<button class="btn primary">Save and open</button></div></form>');
}
function resumeTitle(id){
  let t=data.titles.find(x=>x.id===id);if(!t)return;
  let u=seriesLink(t);if(!u){requestSeriesLink(t);return}
  showReader(u,t.title,t.site,t.id);
}
document.addEventListener('click',e=>{
  let b=e.target.closest('[data-action]');
  if(!b){if(e.target.classList.contains('modal-back'))closeModal();return}
  let a=b.dataset.action,id=b.dataset.id;
  switch(a){
    case 'nav':navigate(id);break;
    case 'menu':menu=!menu;render();break;
    case 'search':navigate('library');document.querySelector('[data-input="search"]')?.focus();break;
    case 'new-title':titleForm('');break;
    case 'edit':titleForm(id);break;
    case 'new-site':siteForm('');break;
    case 'edit-site':siteForm(id);break;
    case 'collection':collectionForm();break;
    case 'open-collection':selectedCollection=id;navigate('collection');break;
    case 'settings':settings();break;
    case 'new-from-metadata':newFromMetadata();break;
    case 'choose-series':matchSeriesForm([]);break;
    case 'open-tabs':window.chrome.webview.postMessage(JSON.stringify({action:'show-tabs'}));break;
    case 'fullscreen':window.chrome.webview.postMessage(JSON.stringify({action:'toggle-fullscreen'}));break;
    case 'close':closeModal();break;
    case 'visit':{let s=data.sites.find(x=>x.id===id);if(s)openExternal(s.url);break}
    case 'view-site':{let s=data.sites.find(x=>x.id===id);if(s)showReader(s.url,s.name,s.id);break}
    case 'resume':resumeTitle(id);break;
    case 'browse-title-site':{
      let t=data.titles.find(x=>x.id===id),s=data.sites.find(x=>x.id===t?.site);
      if(s)showReader(s.url,s.name,s.id);else toast('Choose a website for this title in Edit.');break
    }
    case 'paste-address':{
      navigator.clipboard?.readText().then(value=>{
        let u=validUrl(value.trim()),input=document.getElementById('reader-address');
        if(u&&input){input.value=u;toast('Address pasted. Choose Go or add to library.')}
        else toast('Copy a series or chapter link first.');
      }).catch(()=>{document.getElementById('reader-address')?.focus();toast('Paste the link into the address field.')});
      break
    }
    case 'save-reading':{
      let u=currentAddress();if(!u){toast('Enter a valid series or chapter address.');break}
      titleForm('',{title:'',chapter:0,total:0,status:'reading',collection:'',url:u,site:readerSite});break
    }
    case 'save-position':{
      let t=data.titles.find(x=>x.id===readerTitle);if(t)modal('Save reading position','<form data-form="position"><div class="form-grid">'+field('Link to the chapter or panel','url',currentAddress()||readerUrl,'url','required')+field('Current chapter','chapter',t.chapter,'number','required min="0" step="1"')+'<p class="intro">Use the chapter address you want to reopen.</p></div><div class="modal-actions"><button class="btn primary">Save position</button></div></form>');break
    }
    case 'external-url':openExternal(readerUrl);break;
    case 'read-title':resumeTitle(id);break;
    case 'delete-title':
      if(confirm('Delete this title and its reading history?')){data.titles=data.titles.filter(t=>t.id!==id);data.history=data.history.filter(h=>h.id!==id);save();closeModal();render();toast('Title deleted')}break;
    case 'delete-site':
      if(confirm('Remove this website from your directory?')){data.sites=data.sites.filter(s=>s.id!==id);data.titles.forEach(t=>{if(t.site===id)t.site=''});save();closeModal();render();toast('Website removed')}break;
    case 'manage-collection':
      modal('Manage collection','<form data-form="rename-collection"><div class="form-grid">'+field('Collection name','name',selectedCollection,'text','required maxlength="40"')+'</div><div class="modal-actions">'+action('delete-collection','Delete','','btn ghost danger')+'<button class="btn primary">Save</button></div></form>');break;
    case 'delete-collection':
      if(confirm('Delete this collection? Its titles will become unsorted.')){data.collections=data.collections.filter(c=>c!==selectedCollection);data.titles.forEach(t=>{if(t.collection===selectedCollection)t.collection=''});save();navigate('library');toast('Collection removed')}break;
    case 'clear-samples':
      if(confirm('Remove all sample titles?')){let ids=data.titles.filter(t=>t.sample).map(t=>t.id);data.titles=data.titles.filter(t=>!t.sample);data.history=data.history.filter(h=>!ids.includes(h.id));save();closeModal();render();toast('Sample titles removed')}break;
    case 'export':{
      let blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
      link.href=url;link.download='mangahaven-backup.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);break;
    }
  }
});
document.addEventListener('submit',e=>{
  let f=e.target;if(!f.dataset.form)return;e.preventDefault();
  let v=Object.fromEntries(new FormData(f)),id=f.dataset.id;
  if(f.dataset.form==='match-series'){
    let t=data.titles.find(x=>x.id===v.series),chapter=Number(v.chapter);
    if(!t)return;
    if(t.total&&chapter>t.total){toast('Chapter cannot exceed the total.');return}
    if(t.chapter!==chapter)data.history.unshift({id:t.id,chapter,date:Date.now()});
    t.url=readerUrl;t.chapter=chapter;t.status='reading';t.updated=Date.now();
    save();closeModal();render();toast('Series updated');return;
  }else if(f.dataset.form==='series-link'){
    let t=data.titles.find(x=>x.id===id),u=validUrl(v.url.trim());
    if(!t||!u){toast('Enter a valid series or chapter address.');return}
    let previous=t.url;t.url=u;
    if(!seriesLink(t)){t.url=previous;toast('Use the series or chapter page address.');return}
    t.updated=Date.now();save();showReader(u,t.title,t.site,t.id);return;
  }else if(f.dataset.form==='position'){
    let t=data.titles.find(x=>x.id===readerTitle),u=validUrl(v.url.trim()),chapter=Number(v.chapter);
    if(!t||!u){toast('Enter a valid chapter link.');return}
    if(t.total&&chapter>t.total){toast('Chapter cannot exceed the total.');return}
    if(t.chapter!==chapter)data.history.unshift({id:t.id,chapter,date:Date.now()});
    t.url=u;t.chapter=chapter;t.status='reading';t.updated=Date.now();readerUrl=u;
    if(!t.author)t.author=String(pendingMetadata.author||'').slice(0,100);
    if(!t.description)t.description=String(pendingMetadata.description||'').slice(0,1500);
    if(!t.coverUrl)t.coverUrl=validUrl(pendingMetadata.coverUrl||'');
    save();closeModal();render();toast('Reading position saved');return;
  }else if(f.dataset.form==='address'){
    let u=validUrl(v.url.trim());if(!u){toast('Enter a valid web address.');return}
    readerUrl=u;render();return;
  }else if(f.dataset.form==='title'){
    let title=v.title.trim(),url=v.url.trim()?validUrl(v.url.trim()):'';
    if(!title||v.url.trim()&&!url){toast('Enter a title and a valid web link.');return}
    let chapter=Number(v.chapter)||0,total=Number(v.total)||0;
    if(total&&chapter>total){toast('Chapter cannot exceed the total.');return}
    let old=data.titles.find(t=>t.id===id),previous=old?.chapter,status=v.status;
    let coverUrl=v.coverUrl?.trim()?validUrl(v.coverUrl.trim()):'';
    if(v.coverUrl?.trim()&&!coverUrl){toast('Enter a valid cover image address.');return}
    let t={id:id||uid(),title,chapter,total,status,collection:v.collection,site:v.site,url,
      author:(v.author||'').trim(),description:(v.description||'').trim(),coverUrl,
      art:old?old.art:data.titles.length%6,updated:Date.now(),sample:old?.sample||false};
    if(old){Object.assign(old,t)}else data.titles.push(t);
    if(chapter>0&&previous!==chapter)data.history.unshift({id:t.id,chapter,date:Date.now()});
    if(page==='reader'&&!id){readerTitle=t.id;readerName=t.title;readerSite=t.site;readerUrl=t.url||readerUrl}
    save();closeModal();render();toast('Title saved');
  }else if(f.dataset.form==='site'){
    let name=v.name.trim(),url=validUrl(v.url.trim());if(!name||!url){toast('Enter a valid website address.');return}
    let s={id:id||uid(),name,url,color:v.color};let old=data.sites.find(x=>x.id===id);
    if(old)Object.assign(old,s);else data.sites.push(s);
    save();closeModal();render();toast('Website saved');
  }else if(f.dataset.form==='collection'||f.dataset.form==='rename-collection'){
    let name=v.name.trim();if(!name)return;
    let rename=f.dataset.form==='rename-collection';
    if(data.collections.some(c=>c.toLowerCase()===name.toLowerCase()&&(!rename||c!==selectedCollection))){toast('Collection already exists.');return}
    if(rename){data.collections=data.collections.map(c=>c===selectedCollection?name:c);data.titles.forEach(t=>{if(t.collection===selectedCollection)t.collection=name});selectedCollection=name}
    else data.collections.push(name);
    save();closeModal();render();toast('Collection saved');
  }
});
document.addEventListener('input',e=>{
  if(e.target.dataset.input==='search'){let pos=e.target.selectionStart;search=e.target.value;render();let el=document.querySelector('[data-input="search"]');el.focus();el.setSelectionRange(pos,pos)}
});
document.addEventListener('change',async e=>{
  let el=e.target;
  if(el.dataset.change==='filter'){filter=el.value;render()}
  if(el.dataset.change==='sort'){sort=el.value;render()}
  if(el.id==='import-file'&&el.files[0]){
    try{
      let obj=JSON.parse(await el.files[0].text());
      if(!Array.isArray(obj.titles)||!Array.isArray(obj.sites)||!Array.isArray(obj.collections)||!Array.isArray(obj.history))throw Error();
      if(!obj.titles.every(t=>typeof t.id==='string'&&typeof t.title==='string'&&['reading','planned','completed'].includes(t.status)&&Number.isFinite(t.chapter)&&Number.isFinite(t.total)&&(!t.url||validUrl(t.url)))||
         !obj.sites.every(s=>typeof s.id==='string'&&typeof s.name==='string'&&validUrl(s.url)&&/^#[0-9a-f]{6}$/i.test(s.color))||
         !obj.collections.every(c=>typeof c==='string')||!obj.history.every(h=>typeof h.id==='string'&&Number.isFinite(h.chapter)&&Number.isFinite(h.date)))throw Error();
      if(confirm('Replace the current workspace with this backup?')){data=obj;save();navigate('overview');toast('Workspace imported')}
    }catch{toast('Could not import this backup.')}
  }
});
document.addEventListener('keydown',e=>{
  if(window.chrome?.webview&&(e.key==='F11'||e.key==='Escape')){
    if(e.key==='F11')e.preventDefault();
    window.chrome.webview.postMessage(JSON.stringify({action:e.key==='F11'?'toggle-fullscreen':'exit-fullscreen'}));
  }
  if(e.key==='Escape'){closeModal();if(menu){menu=false;render()}}
});
render();
if (!document.querySelector('script[src$="themes.js"]')) {
  const themeScript=document.createElement('script');
  themeScript.src='./themes.js';
  document.head.append(themeScript);
}
{
  const extrasScript=document.createElement('script');
  extrasScript.src='./extras.js';
  document.head.append(extrasScript);
}
