import { esc, plural, ago, bytes, host } from './util.js';
import { icon } from './icons.js';
import { cover } from './cover.js';
import { isApp, isWindows, isAndroid } from './bridge.js';
import { store, STATUSES, findTitle, statistics } from './store.js';
import { offline, groups, savedFor, chapterLabel, pageUrl } from './offline.js';
import { describe } from './offline-reader.js';
import { queue, waiting, failed } from './downloads.js';
import { presets, choice, isCalm } from './theme.js';

export const ui = { page: 'overview', collection: '', search: '', status: 'all', sort: 'recent', menu: false, reader: null, rendering: { active: false, preferred: false }, version: '', update: null };

export const btn = (action, label, { id = '', kind = '', glyph = '', attrs = '' } = {}) =>
  `<button type="button" class="btn ${kind}" data-action="${action}" data-id="${esc(id)}" ${attrs}>${glyph ? icon(glyph, 16) : ''}${esc(label)}</button>`;

const percent = t => t.total > 0 ? Math.min(100, Math.round(t.chapter / t.total * 100)) : 0;
const head = (title, actions = '') => `<header class="page-head"><h1>${esc(title)}</h1><div class="actions">${actions}</div></header>`;
const empty = (message, actions = '') => `<div class="empty"><p>${esc(message)}</p>${actions}</div>`;
const place = t => t.chapter ? `Chapter ${t.chapter}${t.total ? ' of ' + t.total : ''}` : 'Not started';

export function sidebar() {
  const unread = store.extras.notifications.filter(n => !n.read).length;
  const item = (page, label, glyph, count) =>
    `<button data-action="nav" data-id="${page}" ${ui.page === page ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span>${count ? `<b>${count}</b>` : ''}</button>`;
  return `<div class="brand"><svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path class="pearl" d="M2 2h17l-4 17H2z"/><path d="M22 2h8v12H19zM2 22h12l-2 8H2zM17.5 17H30v13H14.5z"/></svg><span>KomaNacre</span></div>
  <div class="links">${item('overview', 'Overview', 'home')}${item('library', 'Library', 'library', store.data.titles.length)}${item('offline', 'Saved offline', 'offline', offline.chapters.length)}${isApp ? item('downloads', 'Downloads', 'queue', waiting().length || (failed().length ? '!' : 0)) : ''}${item('sites', 'Websites', 'globe')}${item('alerts', 'Chapter alerts', 'bell', unread)}${item('history', 'History', 'history')}${item('stats', 'Statistics', 'chart')}</div>
  <div class="links collections"><h2>Collections <button class="icon-btn" data-action="new-collection" aria-label="Add collection">${icon('plus', 15)}</button></h2>${store.data.collections.map(c =>
    `<button data-action="open-collection" data-id="${esc(c)}" ${ui.page === 'collection' && ui.collection === c ? 'aria-current="page"' : ''}><span>${esc(c)}</span><b>${store.data.titles.filter(t => t.collection === c).length || ''}</b></button>`).join('')}</div>
  <div class="links foot">${isApp ? `<button data-action="open-tabs">${icon('tabs')}<span>Reader tabs</span></button>` : ''}${item('settings', 'Settings', 'settings')}</div>`;
}

/** The bar along the bottom on phones. */
export function tabbar() {
  const item = (page, label, glyph, count) => `<button data-action="nav" data-id="${page}" ${ui.page === page ? 'aria-current="page"' : ''}>${icon(glyph, 21)}<span>${label}</span>${count ? `<b>${count}</b>` : ''}</button>`;
  return item('overview', 'Home', 'home') + item('library', 'Library', 'library') + item('sites', 'Browse', 'globe') + item('offline', 'Saved', 'offline') +
    (isApp ? item('downloads', 'Downloads', 'queue', waiting().length) : '') + `<button data-action="menu" aria-expanded="${ui.menu}">${icon('menu', 21)}<span>More</span></button>`;
}

function koma(t, lead) {
  const onDisk = savedFor(t.id).length;
  const art = t.coverUrl ? `<img class="wash" src="${esc(t.coverUrl)}" alt="" data-cover>` : '';
  return `<article class="koma${lead ? ' lead' : ''}">${art}<button class="koma-open" data-action="resume" data-id="${esc(t.id)}">${cover(t, { saved: onDisk > 0 })}<span class="koma-text"><strong>${esc(t.title)}</strong><span>${place(t)}</span>${t.total ? `<span class="bar"><i style="width:${percent(t)}%"></i></span>` : ''}${lead ? '<span class="btn primary">Continue reading</span>' : ''}</span></button></article>`;
}

function card(t) {
  const onDisk = savedFor(t.id).length;
  return `<article class="card"><button class="card-open" data-action="details" data-id="${esc(t.id)}">${cover(t, { saved: onDisk > 0 })}<strong>${t.favorite ? `<span class="fav" title="Favourite">${icon('star', 13)}</span>` : ''}${esc(t.title)}</strong><span>${place(t)}</span><span class="status ${t.status}">${STATUSES[t.status]}</span></button></article>`;
}

function chapterTile(chapter, name) {
  const p = store.progress[chapter.id] || {};
  const read = p.done ? 'Read' : p.page ? `Page ${p.page + 1} of ${chapter.pages.length}` : `${chapter.pages.length} pages`;
  return `<button class="tile on-disk" data-action="read-offline" data-id="${chapter.id}"><img src="${esc(pageUrl(chapter, 0))}" alt="" loading="lazy" data-cover><span><strong>${esc(name)}</strong><span>${esc(chapterLabel(chapter))}</span><span>${read}</span></span></button>`;
}

function overview() {
  const recent = [...store.data.titles].sort((a, b) => b.updated - a.updated);
  const reading = recent.filter(t => t.status === 'reading').slice(0, 4);
  const saved = groups().flatMap(g => g.chapters.map(c => [c, g.name])).sort((a, b) => b[0].savedAt - a[0].savedAt).slice(0, 6);
  if (!recent.length) {
    return `<div class="welcome"><h1>Start your shelf</h1><p>Open a website you read on, then choose Bookmark to keep your place or Save all to keep the whole series on this device.</p><div class="actions">${btn('nav', 'Browse websites', { id: 'sites', kind: 'primary', glyph: 'globe' })}${btn('new-title', 'Add a title by hand', { glyph: 'plus' })}${isWindows ? btn('find-workspaces', 'Bring in my old library', { glyph: 'folder' }) : ''}</div></div>${saved.length ? `<section><h2>Saved offline</h2><div class="tiles">${saved.map(([c, n]) => chapterTile(c, n)).join('')}</div></section>` : ''}`;
  }
  return `<h1 class="sr">Overview</h1>${reading.length ? `<section class="spread n${reading.length}">${reading.map((t, i) => koma(t, i === 0)).join('')}</section>`
    : empty('Nothing in progress. Open a title from your library to pick it up again.', btn('nav', 'Open library', { id: 'library' }))}
    ${saved.length ? `<section><h2>Saved offline</h2><div class="tiles">${saved.map(([c, n]) => chapterTile(c, n)).join('')}</div></section>` : ''}
    <section><h2>Recently updated</h2><div class="cards">${recent.slice(0, 12).map(card).join('')}</div></section>`;
}

const sorts = { recent: 'Recently updated', az: 'Title A to Z', rating: 'Highest rated', progress: 'Most complete' };
export function libraryResults() {
  const query = ui.search.trim().toLowerCase();
  const list = store.data.titles.filter(t => (ui.page !== 'collection' || t.collection === ui.collection) &&
    (ui.status === 'all' || (ui.status === 'favorite' ? t.favorite : t.status === ui.status)) &&
    (!query || `${t.title} ${t.author} ${t.notes}`.toLowerCase().includes(query)));
  const order = {
    recent: (a, b) => b.updated - a.updated, az: (a, b) => a.title.localeCompare(b.title),
    rating: (a, b) => b.rating - a.rating || b.updated - a.updated, progress: (a, b) => percent(b) - percent(a)
  };
  list.sort(order[ui.sort]);
  if (list.length) return `<div class="cards">${list.map(card).join('')}</div>`;
  return store.data.titles.length ? empty('No titles match. Try a shorter search or another status.') : empty('Your library is empty.', btn('new-title', 'Add title', { kind: 'primary', glyph: 'plus' }));
}

function library() {
  const filters = [['all', 'All statuses'], ['favorite', 'Favourites'], ...Object.entries(STATUSES)];
  const options = (list, value) => list.map(([v, l]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${l}</option>`).join('');
  return head(ui.page === 'collection' ? ui.collection : 'Library', (ui.page === 'collection' ? btn('manage-collection', 'Rename or delete') : '') + btn('new-title', 'Add title', { kind: 'primary', glyph: 'plus' })) +
    `<div class="toolbar"><label class="search">${icon('search', 16)}<input type="search" data-input="search" placeholder="Search titles, authors and notes" value="${esc(ui.search)}" aria-label="Search library"></label><select data-change="status" aria-label="Status">${options(filters, ui.status)}</select><select data-change="sort" aria-label="Sort by">${options(Object.entries(sorts), ui.sort)}</select></div><div id="results">${libraryResults()}</div>`;
}

function offlinePage() {
  const all = groups(), total = offline.chapters.reduce((n, c) => n + (c.bytes || 0), 0);
  const tools = isApp ? btn('offline-import', 'Import CBZ', { glyph: 'plus' }) + (isWindows ? btn('offline-folder', 'Open folder', { glyph: 'folder' }) : '') : '';
  if (!isApp) return head('Saved offline') + empty('Saving chapters needs the Windows or Android app.');
  if (!all.length) return head('Saved offline', tools) + empty('No chapters saved yet. Open a series in a reader tab and choose Save all in the toolbar, or Save offline for one chapter.', btn('nav', 'Browse websites', { id: 'sites', kind: 'primary' }));
  return head('Saved offline', tools) + `<p class="lede">${plural(offline.chapters.length, 'chapter')} on this device, using ${bytes(total)}.</p>` + all.map(g => {
    const first = g.chapters.find(c => !store.progress[c.id]?.done) || g.chapters[0];
    return `<section class="series"><header>${cover(g.title || { title: g.name, art: g.name.length }, { image: pageUrl(g.chapters[0], 0), saved: true })}<div><h2>${esc(g.name)}</h2><p>${plural(g.chapters.length, 'chapter')}, ${bytes(g.bytes)}</p><div class="actions">${btn('read-offline', 'Read ' + chapterLabel(first), { id: first.id, kind: 'primary' })}${g.title ? btn('details', 'Library entry', { id: g.title.id }) : ''}${btn('series-export', 'Export all', { id: g.id })}${g.chapters.some(c => store.progress[c.id]?.done) ? btn('series-delete-read', 'Delete read', { id: g.id }) : ''}${btn('series-delete', 'Delete all', { id: g.id, kind: 'danger' })}</div></div></header><ol>${g.chapters.map(c => {
      const p = store.progress[c.id] || {};
      return `<li><button class="row-open" data-action="read-offline" data-id="${c.id}"><strong>${esc(chapterLabel(c))}</strong><span>${describe(c)}${c.missing ? `, ${c.missing} missing` : ''}</span><span>${p.done ? 'Read' : p.page ? `Page ${p.page + 1}` : 'Unread'}</span></button><button class="icon-btn${p.done ? ' on' : ''}" data-action="toggle-read" data-id="${c.id}" aria-pressed="${!!p.done}" aria-label="Mark ${esc(chapterLabel(c))} as read">${icon('check', 16)}</button><button class="icon-btn" data-action="offline-edit" data-id="${c.id}" aria-label="Edit ${esc(chapterLabel(c))}">${icon('edit', 16)}</button><button class="icon-btn" data-action="offline-export" data-id="${c.id}" aria-label="Export ${esc(chapterLabel(c))} as CBZ">${icon('export', 16)}</button><button class="icon-btn" data-action="offline-delete" data-id="${c.id}" aria-label="Delete ${esc(chapterLabel(c))}">${icon('trash', 16)}</button></li>`;
    }).join('')}</ol></section>`;
  }).join('');
}

function downloadsPage() {
  const todo = waiting(), bad = failed(), current = todo.find(e => e.state === 'saving'), rest = todo.filter(e => e !== current);
  const name = e => `<strong>${esc(e.label)}</strong><span>${esc(e.series)}</span>`;
  const remove = e => `<button class="icon-btn" data-action="queue-remove" data-id="${esc(e.id)}" aria-label="Remove ${esc(e.label)}">${icon('close', 16)}</button>`;
  const tools = (todo.length ? (queue.paused ? btn('queue-resume', 'Resume', { kind: 'primary' }) : btn('queue-pause', 'Pause')) + btn('queue-clear', 'Cancel all') : '');
  const follows = store.extras.follows;
  return head('Downloads', tools) +
    (queue.paused && todo.length ? `<div class="notice"><p><strong>Paused.</strong> ${esc(queue.reason || 'Nothing is being saved.')}</p>${queue.url ? btn('queue-open', 'Open the page') : ''}</div>` : '') +
    (todo.length ? `<p class="lede" role="status">${plural(todo.length, 'chapter')} to go${queue.saved ? `, ${queue.saved} saved` : ''}. You can keep reading while this runs.${queue.note ? ' ' + esc(queue.note) : ''}</p>` : empty(queue.saved ? `All done. ${plural(queue.saved, 'chapter')} saved.` : 'Nothing is downloading. Open a series in a reader tab and choose Save all in the toolbar.', queue.saved ? btn('nav', 'Read saved chapters', { id: 'offline', kind: 'primary' }) : btn('nav', 'Browse websites', { id: 'sites', kind: 'primary' }))) +
    (current ? `<div class="now"><div><strong>${esc(current.label)}</strong><span>${esc(current.series)}</span></div><span data-progress="${esc(current.id)}">${esc(current.detail)}</span>${remove(current)}</div>` : '') +
    (rest.length ? `<section><h2>Up next</h2><ol class="rows">${rest.slice(0, 200).map(e => `<li><div class="row-open">${name(e)}<span>${esc(e.detail)}</span></div>${remove(e)}</li>`).join('')}</ol>${rest.length > 200 ? `<p>And ${rest.length - 200} more.</p>` : ''}</section>` : '') +
    (bad.length ? `<section><h2>Not saved</h2><div class="actions">${btn('queue-retry', 'Try again')}${btn('queue-clear-failed', 'Clear')}</div><ol class="rows failed">${bad.slice(0, 200).map(e => `<li><button class="row-open" data-action="queue-open" data-id="${esc(e.id)}">${name(e)}<small>${esc(e.detail)}</small></button>${remove(e)}</li>`).join('')}</ol></section>` : '') +
    (follows.length ? `<section><h2>Saved automatically</h2><p>New chapters of these series are downloaded when they appear. They are checked every six hours while KomaNacre is open.</p><div class="actions">${btn('follow-check', 'Check now')}</div><ol class="rows failed">${follows.map(f => `<li><div class="row-open"><strong>${esc(f.name)}</strong><span>${esc(host(f.url))}</span><span>${f.problem ? 'Not reached' : ago(f.last)}</span></div><button class="icon-btn" data-action="follow-remove" data-id="${esc(f.url)}" aria-label="Stop saving ${esc(f.name)} automatically">${icon('close', 16)}</button></li>`).join('')}</ol></section>` : '');
}

const sitesPage = () => head('Websites', btn('new-site', 'Add website', { kind: 'primary', glyph: 'plus' })) +
  `<div class="sites">${store.data.sites.map(s => `<article class="site" style="--site:${esc(s.color)}"><button class="site-open" data-action="browse-site" data-id="${esc(s.id)}"><strong>${esc(s.name)}</strong><span>${esc(host(s.url))}</span></button><button class="icon-btn" data-action="edit-site" data-id="${esc(s.id)}" aria-label="Edit ${esc(s.name)}">${icon('edit', 16)}</button></article>`).join('')}</div>`;

const historyPage = () => head('History') + (store.data.history.length ? `<ol class="rows">${store.data.history.slice(0, 300).map(h => {
  const t = findTitle(h.id);
  return t ? `<li><button class="row-open" data-action="details" data-id="${esc(t.id)}"><strong>${esc(t.title)}</strong><span>Chapter ${h.chapter}</span><span>${ago(h.date)}</span></button></li>` : '';
}).join('')}</ol>` : empty('Chapters appear here when you bookmark a page or finish a saved chapter.'));

function statsPage() {
  const s = statistics(), max = Math.max(1, ...s.days.map(d => d.count)), top = Math.max(1, ...s.collections.map(c => c[1]));
  if (!s.updates) return head('Statistics') + empty('Record a chapter to start your reading statistics.');
  return head('Statistics') + `<p class="lede">You have recorded ${plural(s.updates, 'chapter update')} across ${plural(s.series, 'title')}. ${s.streak ? `Your current streak is ${plural(s.streak, 'day')}.` : 'Read today to start a streak.'}</p>
    <section><h2>Last 30 days</h2><div class="chart" role="img" aria-label="${s.days.reduce((n, d) => n + d.count, 0)} updates in the last 30 days">${s.days.map(d => `<i title="${d.date}: ${plural(d.count, 'update')}" class="${d.count ? '' : 'none'}" style="height:${d.count ? Math.max(6, d.count / max * 100) : 2}%"></i>`).join('')}</div><div class="axis"><span>${ago(s.days[0].date + 'T12:00')}</span><span>today</span></div></section>
    <section><h2>By collection</h2><dl class="meter">${s.collections.map(([name, n]) => `<dt>${esc(name)}</dt><dd><i style="width:${n / top * 100}%"></i>${n}</dd>`).join('')}</dl></section>`;
}

function alertsPage() {
  const { notifications, feeds } = store.extras;
  return head('Chapter alerts', btn('check-feeds', 'Check now') + (notifications.some(n => !n.read) ? btn('read-alerts', 'Mark all read') : '') + btn('new-feed', 'Add feed', { kind: 'primary', glyph: 'plus' })) +
    (notifications.length ? `<ol class="rows">${notifications.slice(0, 50).map((n, i) => `<li class="${n.read ? '' : 'unread'}"><button class="row-open" data-action="open-alert" data-id="${i}"><strong>${esc(n.title)}</strong><span>${esc(n.feed)}</span><span>${ago(n.date)}</span></button></li>`).join('')}</ol>` : empty('New chapters from your feeds appear here. Feeds are checked every six hours while the app is open.')) +
    (feeds.length ? `<section><h2>Feeds</h2><ol class="rows">${feeds.map((f, i) => `<li><div class="row-open"><strong>${esc(f.name)}</strong><span>${esc(host(f.url))}</span></div><button class="icon-btn" data-action="delete-feed" data-id="${i}" aria-label="Remove ${esc(f.name)}">${icon('trash', 16)}</button></li>`).join('')}</ol></section>` : '');
}

function settingsPage() {
  const samples = store.data.titles.some(t => t.sample);
  const shortcuts = [['Ctrl + K', 'Search library'], ['Ctrl + Tab', 'Next reader tab'], ['Ctrl + Shift + Tab', 'Previous reader tab'], ['Ctrl + S', 'Bookmark the page in a reader tab'], ['F11', 'Full screen'], ['Space, arrows', 'Turn pages in a saved chapter'], ['[ and ]', 'Previous and next saved chapter'], ['D', 'One or two pages side by side'], ['A, then + or -', 'Scroll a saved chapter by itself, faster or slower'], ['Esc', 'Close a dialog or saved chapter']];
  return head('Settings') + `
    <section><h2>Appearance</h2><div class="swatches">${Object.entries(presets).map(([id, p]) => `<button data-action="theme" data-id="${esc(id)}" aria-pressed="${choice.preset === id}" style="--a:${p.bg};--b:${p.panel};--c:${p.accent};--d:${p.text}"><i></i><span>${esc(p.name)}</span></button>`).join('')}</div>
      <div class="actions"><label class="inline">Accent <input type="color" data-change="accent" value="${choice.accent || presets[choice.preset].accent}"></label>${choice.accent ? btn('reset-accent', 'Use theme accent') : ''}${btn('new-theme', 'Create theme')}</div>
      <label class="check"><input type="checkbox" data-change="calm" ${isCalm() ? 'checked' : ''}><span>Lightweight interface<small>Plain panels without slants, textures or motion.</small></span></label></section>
    ${isApp ? `<section><h2>Website reader</h2><p>Zoom, image sizing, reading direction and how many tabs stay loaded.</p><div class="actions">${btn('reader-preferences', 'Reader preferences')}${isWindows ? btn('memory-report', 'Memory report') : ''}</div>
      ${isWindows ? `<label class="check"><input type="checkbox" data-change="software" ${ui.rendering.preferred ? 'checked' : ''}><span>Software rendering<small>For graphics problems only. Takes effect after a restart and can slow scrolling. This session uses ${ui.rendering.active ? 'software rendering' : 'hardware acceleration'}.</small></span></label>` : ''}</section>` : ''}
    ${isApp ? `<section><h2>Saved chapters</h2>${isAndroid ? `<label class="check"><input type="checkbox" data-change="wifi" ${store.extras.wifiOnly ? 'checked' : ''}><span>Download on Wi-Fi only<small>Downloads wait while this device uses mobile data.</small></span></label>` : ''}
      <label class="check"><input type="checkbox" data-change="cleanup" ${store.extras.offline.cleanup ? 'checked' : ''}><span>Delete chapters after reading<small>A chapter is deleted from this device when you finish it and go on to the next one.</small></span></label></section>` : ''}
    <section><h2>Library and backups</h2><p>${isApp ? 'A dated backup is written each day you make changes. Saved chapters are not part of a backup. To move to another device, export the library here and restore the file there.' : 'This library lives in this browser. Export it to move it somewhere else.'}</p><div class="actions">${isApp ? btn('backup-now', 'Back up now') : ''}${isWindows ? btn('backup-folder', 'Open backup folder') + btn('find-workspaces', 'Bring in another library') : ''}${btn('export', 'Export library')}<label class="btn file">Restore from file<input type="file" accept=".json,application/json" data-change="restore"></label>${samples ? btn('clear-samples', 'Remove sample titles', { kind: 'danger' }) : ''}</div></section>
    ${isAndroid ? '' : `<section><h2>Keyboard shortcuts</h2><dl class="keys">${shortcuts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></section>`}
    ${ui.version ? `<section><h2>About</h2><p>KomaNacre ${esc(ui.version)}${ui.update ? `. Version ${esc(ui.update.version)} is available.` : ''}</p><div class="actions">${ui.update ? btn('open-update', 'Get the update', { kind: 'primary' }) : btn('check-update', 'Check for updates')}</div></section>` : ''}`;
}

function webPage() {
  const r = ui.reader;
  return head(r.name, btn('bookmark-web', 'Bookmark', { kind: 'primary' }) + btn('open-external', 'Open in new window')) +
    `<form class="toolbar" data-form="address"><input name="url" type="url" required value="${esc(r.url)}" aria-label="Page address"><button class="btn">Go</button></form><iframe class="web" title="${esc(r.name)}" src="${esc(r.url)}" referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe><p class="lede">Some websites refuse to open inside another page. The Windows app does not have this limit.</p>`;
}

const pages = { overview, library, collection: library, offline: offlinePage, downloads: downloadsPage, sites: sitesPage, history: historyPage, stats: statsPage, alerts: alertsPage, settings: settingsPage, web: webPage };
export const view = () => pages[ui.page]();
