import { esc, webUrl, uid, ago, plural, host } from './util.js';
import { icon } from './icons.js';
import { send, on, isApp, isWindows, isAndroid } from './bridge.js';
import { fetchText, parseFeed, findUpdate } from './updates.js';
import { store, load, save, saveExtras, saveProgress, restore, makeBackup, backupNow, onChange, findTitle, findSite, setChapter, cleanTitle, STATUSES } from './store.js';
import { parseChapter, seriesName, seriesMatches, chapterNumber, chapterTitle } from './series.js';
import { modal, closeModal, modalOpen, confirmAction, toast, field, select, check } from './dialogs.js';
import { loadTheme, setTheme, addTheme, setCalm, PARTS, presets, choice } from './theme.js';
import { ui, view, sidebar, tabbar, libraryResults, btn } from './views.js';
import { cover } from './cover.js';
import { startOffline, savedFor, chapterById, chapterLabel, groups, setProgress } from './offline.js';
import { downloads, queue, waiting, failed, startDownloads, continueDownloads, startDownload, checkFollows, removeFollow } from './downloads.js';
import { exportNames } from './plan.js';
import { openChapter, closeReader, readerKey, readerOpen, savedChanged } from './offline-reader.js';

const main = document.getElementById('main'), side = document.getElementById('side'), tabs = document.getElementById('tabs');

function render() {
  side.innerHTML = sidebar();
  side.classList.toggle('open', ui.menu);
  tabs.innerHTML = tabbar();
  const typing = document.activeElement?.dataset?.input === 'search';
  main.innerHTML = `<button class="icon-btn menu-btn" data-action="menu" aria-label="Menu">${icon('menu')}</button>` + view();
  if (typing) focusSearch();
}

function navigate(page) {
  Object.assign(ui, { page, menu: false, search: '', status: 'all' });
  closeModal();
  render();
  window.scrollTo(0, 0);
}

function focusSearch() {
  const input = main.querySelector('[data-input="search"]');
  input?.focus();
  input?.setSelectionRange(input.value.length, input.value.length);
}
function searchLibrary() {
  if (readerOpen()) closeReader();
  navigate('library');
  focusSearch();
}

function openWeb(url, name, site = '', title = '') {
  const address = webUrl(url);
  if (!address) return toast('This entry has no reading link yet.');
  closeModal();
  if (send('open-reader', { url: address, site, title, name })) return;
  ui.reader = { url: address, name, site, title };
  navigate('web');
}

function resume(id) {
  const t = findTitle(id);
  if (!t) return;
  const site = findSite(t.site);
  const isHome = url => { try { const u = new URL(url); return u.pathname === '/' && !u.search && !u.hash; } catch { return true; } };
  if (t.url && !isHome(t.url)) return openWeb(t.url, t.title, t.site, t.id);
  const saved = savedFor(t.id);
  if (saved.length) return openChapter((saved.find(c => !store.progress[c.id]?.done) || saved[0]).id);
  modal('Add a reading link', `<form data-form="link" data-id="${esc(t.id)}"><p>Paste the address of the series page, or the chapter you want to return to, for ${esc(t.title)}.</p>${field('Address', 'url', '', 'url', 'required placeholder="https://"')}<footer>${site ? btn('browse-site', 'Browse ' + site.name, { id: site.id }) : ''}<button class="btn primary">Save and open</button></footer></form>`);
}

function details(id) {
  const t = findTitle(id);
  if (!t) return;
  const saved = savedFor(t.id).sort((a, b) => (chapterNumber(a) ?? 0) - (chapterNumber(b) ?? 0));
  modal(t.title, `<div class="details">${cover(t, { saved: saved.length > 0 })}<div>
      <p>${t.author ? esc(t.author) + '<br>' : ''}${STATUSES[t.status]}${t.collection ? ` in ${esc(t.collection)}` : ''}<br><span class="muted">Updated ${ago(t.updated)}</span></p>
      <div class="stepper"><button class="icon-btn" data-action="step" data-id="${esc(t.id)}" data-by="-1" aria-label="One chapter back" ${t.chapter <= 0 ? 'disabled' : ''}>&minus;</button><output>Chapter ${t.chapter}${t.total ? ' of ' + t.total : ''}</output><button class="icon-btn" data-action="step" data-id="${esc(t.id)}" data-by="1" aria-label="One chapter forward">+</button></div>
      <div class="rating" role="group" aria-label="Rating">${[1, 2, 3, 4, 5].map(n => `<button data-action="rate" data-id="${esc(t.id)}" data-by="${n}" class="${n <= t.rating ? 'on' : ''}" aria-label="${plural(n, 'star')}" aria-pressed="${n === t.rating}">${icon('star', 18)}</button>`).join('')}</div>
      <div class="actions">${btn('resume', 'Continue reading', { id: t.id, kind: 'primary' })}${btn('favorite', t.favorite ? 'Remove favourite' : 'Favourite', { id: t.id })}${btn('edit-title', 'Edit', { id: t.id })}</div></div></div>
      ${t.description ? `<p class="description">${esc(t.description)}</p>` : ''}${t.notes ? `<h3>Notes</h3><p class="description">${esc(t.notes)}</p>` : ''}
      ${saved.length ? `<h3>Saved offline</h3><ol class="rows">${saved.map(c => `<li><button class="row-open" data-action="read-offline" data-id="${c.id}"><strong>${esc(chapterLabel(c))}</strong><span>${plural(c.pages.length, 'page')}</span></button></li>`).join('')}</ol>` : ''}`, { wide: true });
}

function titleForm(id, draft) {
  const t = findTitle(id) || cleanTitle({ status: 'planned', collection: ui.page === 'collection' ? ui.collection : '', ...draft });
  modal(id ? 'Edit title' : 'Add title', `<form data-form="title" data-id="${esc(id || '')}" class="grid">
    ${field('Title', 'title', t.title, 'text', 'required maxlength="100"')}
    <div class="row">${field('Current chapter', 'chapter', t.chapter, 'number', 'min="0" step="any" required')}${field('Total chapters', 'total', t.total || '', 'number', 'min="0" step="any"')}</div>
    <div class="row">${select('Status', 'status', Object.entries(STATUSES), t.status)}${select('Collection', 'collection', [['', 'Unsorted'], ...store.data.collections.map(c => [c, c])], t.collection)}</div>
    ${field('Reading link', 'url', t.url, 'url', 'placeholder="https://"')}
    <div class="row">${select('Website', 'site', [['', 'None'], ...store.data.sites.map(s => [s.id, s.name])], t.site)}${field('Author', 'author', t.author, 'text', 'maxlength="100"')}</div>
    ${field('Cover image address', 'coverUrl', t.coverUrl, 'url', 'placeholder="https://"')}
    <label>Description<textarea name="description" rows="3" maxlength="1500">${esc(t.description)}</textarea></label>
    <label>Notes<textarea name="notes" rows="2" maxlength="3000">${esc(t.notes)}</textarea></label>
    <footer>${id ? btn('delete-title', 'Delete', { id, kind: 'danger' }) : ''}<button class="btn primary">Save title</button></footer></form>`);
}

function siteForm(id) {
  const s = findSite(id) || { name: '', url: '', color: '#7752a9' };
  modal(id ? 'Edit website' : 'Add website', `<form data-form="site" data-id="${esc(id || '')}" class="grid">${field('Name', 'name', s.name, 'text', 'required maxlength="60"')}${field('Address', 'url', s.url, 'url', 'required placeholder="https://"')}${field('Colour', 'color', s.color, 'color')}<footer>${id ? btn('delete-site', 'Delete', { id, kind: 'danger' }) : ''}<button class="btn primary">Save website</button></footer></form>`);
}

// --- Bookmarking a page from a reader tab ---------------------------------------------------
let pending = null; // the page being bookmarked

function bookmark(page) {
  const url = webUrl(page.url);
  if (!url) return;
  const meta = page.metadata && webUrl(page.metadata.url) === url ? page.metadata : {};
  pending = { url, site: page.site || '', meta, chapter: parseChapter(meta.title, url) };
  const opened = findTitle(page.title);
  const matches = seriesMatches(store.data.titles, { url, site: pending.site, title: meta.title });
  // The tab may have moved on to another series since it was opened, so a name match comes first.
  const best = matches[0] || (opened && host(opened.url) === host(url) ? opened : null);
  if (!store.data.titles.length || !best) return newFromPage();
  const others = store.data.titles.filter(t => t !== best).sort((a, b) => a.title.localeCompare(b.title));
  modal('Bookmark this page', `<form data-form="bookmark" class="grid">${select('Title', 'title', [best, ...others].map(t => [t.id, t.title]), best.id)}${field('Chapter', 'chapter', pending.chapter ?? best.chapter, 'number', 'required min="0" step="any"')}<footer>${btn('new-from-page', 'Add as new title')}<button class="btn primary">Save bookmark</button></footer></form>`);
}

function newFromPage() {
  const { url, site, meta, chapter } = pending;
  titleForm('', { title: seriesName(meta.title), chapter: chapter || 0, status: 'reading', url, site: site || store.data.sites.find(s => host(s.url) === host(url))?.id || '', author: meta.author, description: meta.description, coverUrl: meta.coverUrl });
}

// --- Actions --------------------------------------------------------------------------------
async function deleteChapters(id, which) {
  const group = groups().find(g => g.id === id);
  const list = group?.chapters.filter(c => which === 'all' || store.progress[c.id]?.done) || [];
  if (!list.length || !await confirmAction(which === 'all' ? 'Delete saved series' : 'Delete read chapters', `Delete ${plural(list.length, which === 'all' ? 'saved chapter' : 'read chapter')} of ${group.name} from this device? This cannot be undone.`, `Delete ${plural(list.length, 'chapter')}`)) return;
  list.forEach(c => { delete store.progress[c.id]; });
  saveProgress();
  send('offline-delete-many', { ids: list.map(c => c.id) });
}

const actions = {
  nav: id => navigate(id),
  menu: () => { ui.menu = !ui.menu; render(); },
  close: closeModal,
  resume, details,
  'new-title': () => titleForm(''),
  'edit-title': id => titleForm(id),
  'new-from-page': newFromPage,
  'new-site': () => siteForm(''),
  'edit-site': id => siteForm(id),
  'browse-site': id => { const s = findSite(id); if (s) openWeb(s.url, s.name, s.id); },
  'open-tabs': () => send('show-tabs'),
  'open-collection': id => { ui.collection = id; navigate('collection'); },
  'new-collection': () => modal('Add collection', `<form data-form="collection" class="grid">${field('Name', 'name', '', 'text', 'required maxlength="40"')}<footer><button class="btn primary">Add collection</button></footer></form>`),
  'manage-collection': () => modal('Collection', `<form data-form="collection" data-id="${esc(ui.collection)}" class="grid">${field('Name', 'name', ui.collection, 'text', 'required maxlength="40"')}<footer>${btn('delete-collection', 'Delete', { kind: 'danger' })}<button class="btn primary">Rename</button></footer></form>`),
  step(id, by) { const t = findTitle(id); setChapter(t, Math.max(0, t.chapter + by)); details(id); },
  rate(id, by) { const t = findTitle(id); t.rating = t.rating === by ? 0 : by; save(); details(id); },
  favorite(id) { const t = findTitle(id); t.favorite = !t.favorite; save(); details(id); },

  async 'delete-title'(id) {
    const t = findTitle(id);
    if (!await confirmAction('Delete title', `Delete ${t.title} and its reading history? Chapters saved offline stay on this device.`, 'Delete title')) return;
    store.data.titles = store.data.titles.filter(x => x.id !== id);
    store.data.history = store.data.history.filter(h => h.id !== id);
    save(); toast('Title deleted');
  },
  async 'delete-site'(id) {
    if (!await confirmAction('Delete website', 'Remove this website from your list? Titles you saved from it stay in your library.', 'Delete website')) return;
    store.data.sites = store.data.sites.filter(s => s.id !== id);
    store.data.titles.forEach(t => { if (t.site === id) t.site = ''; });
    save(); toast('Website deleted');
  },
  async 'delete-collection'() {
    if (!await confirmAction('Delete collection', `Delete ${ui.collection}? Its titles stay in your library as unsorted.`, 'Delete collection')) return;
    store.data.collections = store.data.collections.filter(c => c !== ui.collection);
    store.data.titles.forEach(t => { if (t.collection === ui.collection) t.collection = ''; });
    ui.page = 'library'; save(); toast('Collection deleted');
  },
  async 'clear-samples'() {
    if (!await confirmAction('Remove samples', 'Remove the sample titles that came with an earlier version?', 'Remove samples')) return;
    const ids = new Set(store.data.titles.filter(t => t.sample).map(t => t.id));
    store.data.titles = store.data.titles.filter(t => !ids.has(t.id));
    store.data.history = store.data.history.filter(h => !ids.has(h.id));
    save(); toast('Sample titles removed');
  },

  // Saved chapters
  'read-offline': id => { closeModal(); openChapter(id); },
  'offline-import': () => send('offline-import'),
  'offline-folder': () => send('offline-folder'),
  'offline-export': id => { const g = groups().find(x => x.chapters.some(c => c.id === id)); if (g) send('offline-export', exportNames(g.name, g.chapters).find(x => x.id === id)); },
  async 'offline-delete'(id) {
    const c = chapterById(id);
    if (!c || !await confirmAction('Delete saved chapter', `Delete ${chapterLabel(c)} from this device? This cannot be undone.`, 'Delete chapter')) return;
    delete store.progress[id]; saveProgress();
    send('offline-delete-many', { ids: [id] });
  },
  'offline-edit': id => {
    const c = chapterById(id);
    if (!c) return;
    const linked = chapterTitle(c, store.data.titles);
    modal('Edit saved chapter', `<form data-form="offline" data-id="${id}" class="grid">${field('Page title', 'title', c.title, 'text', 'required maxlength="200"')}${select('Library title', 'titleId', [['', 'Not in my library'], ...[...store.data.titles].sort((a, b) => a.title.localeCompare(b.title)).map(t => [t.id, t.title])], linked?.id || '')}<div class="row">${field('Series name', 'series', c.series || seriesName(c.title), 'text', 'maxlength="100"')}${field('Chapter', 'chapter', chapterNumber(c) ?? '', 'number', 'min="0" step="any"')}</div><footer><button class="btn primary">Save chapter</button></footer></form>`);
  },

  'toggle-read': id => { const done = !store.progress[id]?.done; setProgress(id, { done, page: 0, offset: 0 }); render(); },
  'series-export': id => {
    const group = groups().find(g => g.id === id);
    if (group) send('offline-export-many', { items: exportNames(group.name, group.chapters) });
  },
  'series-delete-read': id => deleteChapters(id, 'read'),
  'series-delete': id => deleteChapters(id, 'all'),

  // Downloads
  'queue-pause': () => downloads.pause(),
  'queue-resume': () => downloads.resume(),
  'queue-retry': () => downloads.retry(),
  'queue-remove': id => downloads.remove([id]),
  'queue-clear-failed': () => downloads.remove(failed().map(e => e.id)),
  async 'queue-clear'() {
    if (await confirmAction('Cancel downloads', `Remove ${plural(waiting().length, 'chapter')} from the list? Chapters that are already saved stay.`, 'Cancel downloads')) downloads.remove(waiting().map(e => e.id));
  },
  'queue-open': id => { const e = queue.entries.find(x => x.id === id); openWeb(e?.url || queue.url, e?.label || 'Website', '', e?.titleId); },
  'follow-check': () => { checkFollows(true); toast('Checking for new chapters'); },
  'follow-remove': url => { removeFollow(url); render(); },

  // Alerts
  'new-feed': () => modal('Add feed', `<form data-form="feed" class="grid"><p>Use a public RSS or Atom address for a series or publisher.</p>${field('Name', 'name', '', 'text', 'required maxlength="80"')}${field('Feed address', 'url', '', 'url', 'required placeholder="https://"')}<footer><button class="btn primary">Add feed</button></footer></form>`),
  'delete-feed': i => { store.extras.feeds.splice(Number(i), 1); saveExtras(); render(); },
  'check-feeds': () => checkFeeds(true),
  'read-alerts': () => { store.extras.notifications.forEach(n => { n.read = true; }); saveExtras(); render(); },
  'open-alert': i => { const n = store.extras.notifications[Number(i)]; n.read = true; saveExtras(); render(); openWeb(n.url, n.title); },

  // Settings
  theme: id => { setTheme({ preset: id, accent: '' }); render(); },
  'reset-accent': () => { setTheme({ accent: '' }); render(); },
  'new-theme': () => modal('Create theme', `<form data-form="theme" class="grid">${field('Name', 'name', '', 'text', 'required maxlength="40"')}<div class="parts">${Object.entries(PARTS).map(([k, l]) => field(l, k, presets[choice.preset][k], 'color')).join('')}</div><footer><button class="btn primary">Save theme</button></footer></form>`),
  'reader-preferences': () => {
    const r = store.extras.reader;
    modal('Reader preferences', `<form data-form="reader" class="grid">${field('Zoom (%)', 'zoom', r.zoom, 'number', 'min="75" max="200" step="5" required')}${select('Image size', 'size', [['original', 'As the website sets it'], ['width', 'Fit to width'], ['height', 'Fit to screen height']], r.size)}${select('Reading direction', 'direction', [['ltr', 'Left to right'], ['rtl', 'Right to left'], ['vertical', 'Vertical']], r.direction)}${check('Keep only the current tab loaded', 'discardOnSwitch', r.discardOnSwitch, 'Other tabs reload when you return to them, at your last position where the website allows it.')}${check('Unload other tabs after five minutes', 'discardIdle', r.discardIdle, 'Applies when the option above is off.')}<footer><button class="btn primary">Save preferences</button></footer></form>`);
  },
  'memory-report': () => send('memory-report'),
  'backup-now': () => toast(backupNow() ? 'Backup saved' : 'Your library is empty, so there is nothing to back up yet.'),
  'backup-folder': () => send('open-backups'),
  'find-workspaces': () => send('find-workspaces'),
  'load-workspace': i => send('load-workspace', { index: Number(i) }),
  'check-update': () => checkUpdate(true),
  'open-update': () => send('open-link', { url: ui.update?.url }),
  export: () => {
    const name = `KomaNacre-library-${new Date().toLocaleDateString('en-CA')}.json`, text = JSON.stringify(makeBackup(), null, 2);
    // A web view on Android cannot download a file that the page makes itself.
    if (isAndroid) return void send('save-file', { name, text });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  },

  // Browser version
  'bookmark-web': () => bookmark({ url: ui.reader.url, site: ui.reader.site, title: ui.reader.title }),
  'open-external': () => window.open(ui.reader.url, '_blank', 'noopener,noreferrer')
};

document.addEventListener('click', e => {
  const target = e.target.closest('[data-action]');
  if (target) return void actions[target.dataset.action]?.(target.dataset.id, Number(target.dataset.by));
  if (ui.menu && !side.contains(e.target) && !tabs.contains(e.target)) { ui.menu = false; render(); }
});

// --- Forms ----------------------------------------------------------------------------------
const number = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
const forms = {
  title(v, id) {
    const old = findTitle(id);
    if (v.url.trim() && !webUrl(v.url)) return 'Enter a full web address for the reading link.';
    if (v.coverUrl.trim() && !webUrl(v.coverUrl)) return 'Enter a full web address for the cover.';
    if (!v.title.trim()) return 'Enter a title.';
    const chapter = number(v.chapter), total = number(v.total);
    if (total && chapter > total) return 'The current chapter is higher than the total.';
    const next = cleanTitle({ ...old, ...v, chapter, total, id: old?.id || uid(), art: old ? old.art : store.data.titles.length % 6, updated: Date.now() });
    if (chapter && old?.chapter !== chapter) store.data.history.unshift({ id: next.id, chapter, date: Date.now() });
    if (old) Object.assign(old, next); else store.data.titles.push(next);
    save(); closeModal(); toast('Title saved');
  },
  bookmark(v) {
    const t = findTitle(v.title);
    if (!t || !pending) return 'Choose a title.';
    const { meta } = pending;
    t.author ||= String(meta.author || '').slice(0, 100);
    t.description ||= String(meta.description || '').slice(0, 1500);
    t.coverUrl ||= webUrl(meta.coverUrl);
    setChapter(t, number(v.chapter), pending.url);
    closeModal(); toast('Bookmark saved');
  },
  link(v, id) {
    const t = findTitle(id), url = webUrl(v.url);
    if (!url) return 'Enter a full web address.';
    t.url = url; t.updated = Date.now(); save();
    openWeb(url, t.title, t.site, t.id);
  },
  site(v, id) {
    const url = webUrl(v.url), old = findSite(id);
    if (!v.name.trim() || !url) return 'Enter a name and a full web address.';
    const next = { id: old?.id || uid(), name: v.name.trim(), url, color: v.color };
    if (old) Object.assign(old, next); else store.data.sites.push(next);
    save(); closeModal(); toast('Website saved');
  },
  collection(v, old) {
    const name = v.name.trim();
    if (!name) return 'Enter a name.';
    if (store.data.collections.some(c => c !== old && c.toLowerCase() === name.toLowerCase())) return 'You already have a collection with this name.';
    if (old) {
      store.data.collections = store.data.collections.map(c => c === old ? name : c);
      store.data.titles.forEach(t => { if (t.collection === old) t.collection = name; });
      ui.collection = name;
    } else store.data.collections.push(name);
    save(); closeModal(); toast(old ? 'Collection renamed' : 'Collection added');
  },
  download: (v, id, form) => startDownload(v, form, () => navigate('downloads')),
  offline(v, id) {
    send('offline-update', { id, title: v.title.trim(), titleId: v.titleId, series: v.series.trim(), chapter: v.chapter === '' ? null : number(v.chapter) });
    closeModal();
  },
  feed(v) {
    const url = webUrl(v.url);
    if (!url) return 'Enter a full web address.';
    if (store.extras.feeds.some(f => f.url === url)) return 'This feed is already in your list.';
    store.extras.feeds.push({ name: v.name.trim(), url, seen: [], initialized: false });
    saveExtras(); closeModal(); render(); checkFeeds(false);
  },
  theme(v) {
    if (!addTheme(v.name, v)) return 'Enter a name for the theme.';
    closeModal(); render(); toast('Theme saved');
  },
  reader(v) {
    store.extras.reader = { zoom: Math.max(75, Math.min(200, Number(v.zoom) || 100)), size: v.size, direction: v.direction, discardIdle: v.discardIdle === 'on', discardOnSwitch: v.discardOnSwitch === 'on' };
    saveExtras(); send('reader-preferences', { preferences: store.extras.reader }); closeModal(); toast('Preferences saved');
  },
  address(v) {
    const url = webUrl(v.url);
    if (!url) return 'Enter a full web address.';
    ui.reader.url = url; render();
  }
};

document.addEventListener('submit', e => {
  const form = e.target, handler = forms[form.dataset.form];
  if (!handler) return;
  e.preventDefault();
  const error = handler(Object.fromEntries(new FormData(form)), form.dataset.id || '', form);
  form.querySelector('.form-error')?.remove();
  if (error) form.querySelector('footer,button')?.insertAdjacentHTML('beforebegin', `<p class="form-error" role="alert">${esc(error)}</p>`);
});

document.addEventListener('input', e => {
  if (e.target.dataset.input !== 'search') return;
  ui.search = e.target.value;
  main.querySelector('#results').innerHTML = libraryResults();
});

async function restoreFrom(raw, source) {
  let incoming;
  try { incoming = raw.version === 1 && raw.workspace ? raw.workspace.titles.length : raw.titles.length; } catch { return toast('That file is not a KomaNacre library.'); }
  if (store.data.titles.length && !await confirmAction('Replace library', `Replace your current ${plural(store.data.titles.length, 'title')} with ${plural(incoming, 'title')} from ${source}?`, 'Replace library')) return;
  try {
    const count = restore(raw);
    loadTheme(); closeModal(); navigate('overview');
    send('reader-preferences', { preferences: store.extras.reader });
    toast(`${plural(count, 'title')} restored`);
    return true;
  } catch { toast('That file is not a KomaNacre library.'); }
}

document.addEventListener('change', async e => {
  const el = e.target;
  switch (el.dataset.change) {
    case 'status': ui.status = el.value; main.querySelector('#results').innerHTML = libraryResults(); break;
    case 'sort': ui.sort = el.value; main.querySelector('#results').innerHTML = libraryResults(); break;
    case 'accent': setTheme({ accent: el.value }); render(); break;
    case 'calm': setCalm(el.checked); break;
    case 'cleanup': store.extras.offline.cleanup = el.checked; saveExtras(); break;
    case 'wifi': store.extras.wifiOnly = el.checked; saveExtras(); downloads.step(); break;
    case 'software': send('set-rendering-mode', { softwareRendering: el.checked }); break;
    case 'restore':
      if (!el.files[0]) break;
      try { await restoreFrom(JSON.parse(await el.files[0].text()), el.files[0].name); } catch { toast('That file is not a KomaNacre library.'); }
      el.value = '';
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'F11' && send('toggle-fullscreen')) return e.preventDefault();
  if (e.ctrlKey && e.key === 'Tab' && isWindows) { e.preventDefault(); return void send(e.shiftKey ? 'previous-tab' : 'next-tab'); }
  if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); return searchLibrary(); }
  if (modalOpen()) return;
  if (readerKey(e)) return;
  if (e.key === 'Escape') {
    if (ui.menu) { ui.menu = false; render(); } else send('exit-fullscreen');
  }
});

// --- Feeds ----------------------------------------------------------------------------------
const SIX_HOURS = 21600000;
let feedsAsked = false, feedsBusy = false;
async function checkFeeds(asked) {
  const { feeds } = store.extras;
  if (!feeds.length) return asked && toast('Add a feed first.');
  if (!isApp) return asked && toast('Checking feeds needs the Windows or Android app.');
  if (feedsBusy) return;
  feedsBusy = true;
  feedsAsked = asked;
  if (asked) toast('Checking feeds');
  const replies = await fetchText(feeds.map(f => f.url));
  feedsBusy = false;
  feedResults({ results: replies.map(r => { try { if (r.error) throw r.error; return { url: r.url, items: parseFeed(r.text) }; } catch { return { url: r.url, error: true }; } }) });
}
function feedResults({ results }) {
  let fresh = 0, failed = 0;
  for (const result of results || []) {
    const feed = store.extras.feeds.find(f => f.url === result.url);
    if (!feed) continue;
    if (result.error) { failed++; continue; }
    const items = (Array.isArray(result.items) ? result.items : []).filter(i => i && webUrl(i.url));
    const seen = new Set(feed.seen || []);
    // The first check only records what is already there, so old chapters do not become alerts.
    if (feed.initialized) for (const item of items) {
      if (seen.has(item.id)) continue;
      store.extras.notifications.unshift({ title: item.title || 'New chapter', url: webUrl(item.url), feed: feed.name, date: Date.now(), read: false });
      fresh++;
    }
    feed.seen = [...new Set([...items.map(i => i.id), ...seen])].slice(0, 300);
    feed.initialized = true;
  }
  store.extras.notifications = store.extras.notifications.slice(0, 100);
  store.extras.lastCheck = Date.now();
  saveExtras(); render();
  if (fresh) send('notify', { text: `New chapters found: ${fresh}` });
  if (fresh || failed || feedsAsked) toast((fresh ? plural(fresh, 'new chapter') : 'No new chapters') + (failed ? `. ${plural(failed, 'feed')} could not be reached.` : ''));
  feedsAsked = false;
}
const feedsDue = () => { if (isApp && store.extras.feeds.length && Date.now() - store.extras.lastCheck > SIX_HOURS) checkFeeds(false); };

// --- Updates --------------------------------------------------------------------------------
async function checkUpdate(asked) {
  if (!ui.version || (!asked && Date.now() - store.extras.lastUpdate < 86400000)) return;
  const update = await findUpdate(ui.version);
  if (update === null) return asked && toast('The update page could not be read. Try again later.');
  store.extras.lastUpdate = Date.now(); saveExtras();
  ui.update = update || null;
  if (update) toast(`KomaNacre ${update.version} is available. Get it in Settings.`); else if (asked) toast('You have the newest version.');
  if (ui.page === 'settings' && !readerOpen()) render();
}

// --- Messages from the app around this page ---------------------------------------------------------
on('bookmark-page', bookmark);
on('search-library', searchLibrary);
on('rendering-mode', message => {
  ui.rendering = { active: !!message.active, preferred: !!message.preferred };
  if (message.error) toast(message.error); else if (message.saved) toast('Saved. Restart KomaNacre to apply it.');
  if (ui.page === 'settings') render();
});
on('host', message => {
  ui.version = String(message.version || '');
  continueDownloads(message.queue);
  if (ui.page === 'settings') render();
  setTimeout(checkUpdate, 15000);
});
// The Back button or gesture on Android. The app closes when there is nothing left to go back to.
on('back', () => {
  if (modalOpen()) closeModal();
  else if (readerOpen()) closeReader();
  else if (ui.menu) { ui.menu = false; render(); }
  else if (ui.page !== 'overview') navigate('overview');
  else send('leave');
});
on('workspaces', ({ items }) => {
  const list = Array.isArray(items) ? items : [];
  modal('Bring in another library', list.length
    ? `<p>These copies were found on this computer. Choose one to bring its titles, websites, history, themes and saved chapters here.</p><ol class="rows">${list.map((w, i) => `<li><button class="row-open" data-action="load-workspace" data-id="${i}"><strong>${esc(w.folder)}</strong><span>${plural(Number(w.titles) || 0, 'title')}${w.chapters ? `, ${plural(Number(w.chapters), 'saved chapter')}` : ''}</span><span>${ago(Number(w.date))}</span></button></li>`).join('')}</ol>`
    : '<p>No older copy was found in Downloads, Desktop or Documents. Use Restore from file in Settings to pick a backup yourself.</p>');
});
on('workspace-data', async ({ index, folder, backup }) => { if (await restoreFrom(backup, folder)) send('copy-chapters', { index }); });

load();
loadTheme();
onChange(render);
window.addEventListener('koma:reader-closed', render);
render();
startOffline(() => { if (readerOpen()) savedChanged(); else render(); });
startDownloads(() => { if (!readerOpen()) render(); });
send('hello');
send('get-rendering-mode');
send('reader-preferences', { preferences: store.extras.reader });
backupNow();
feedsDue();
setInterval(feedsDue, 60000);
