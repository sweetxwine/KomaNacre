import { esc, plural, uid, webUrl, host } from './util.js';
import { send, on, isDesktop } from './bridge.js';
import { store, save, saveExtras, findTitle, cleanTitle } from './store.js';
import { offline } from './offline.js';
import { modal, closeModal, toast, field, check } from './dialogs.js';
import { planChapters, pick, queueEntry, newChapters, sameUrl } from './plan.js';

export const queue = { entries: [], paused: false, reason: '', url: '', note: '', saved: 0 };
export const waiting = () => queue.entries.filter(e => e.state !== 'failed');
export const failed = () => queue.entries.filter(e => e.state === 'failed');

const SIX_HOURS = 21600000;
const asked = new Map(); // series page -> when it was last asked for
let found = null;        // what the open chooser is about
let changed = () => {};

// --- Choosing chapters ----------------------------------------------------------------------
const states = { saved: 'Saved', queued: 'In downloads', locked: 'Locked', repeat: 'Same number' };

function choose(message) {
  const result = message.result || {};
  const plan = planChapters({ ...result, chapters: result.chapters || [] }, { titles: store.data.titles, saved: offline.chapters, queue: queue.entries, openedTitle: message.title, site: message.site });
  found = { ...plan, address: result.address, list: result.list, number: result.number ?? null, site: message.site || '' };
  const own = plan.title;
  const addIt = own ? '' : check('Add this series to my library', 'library', true);
  // Previous and next links alone are not a list of the series.
  const linksOnly = result.isChapter && !result.list && !!result.next && plan.chapters.length <= 3;
  if (plan.chapters.length < 2 || linksOnly) {
    if (!result.isChapter) return toast('No chapter list was found on that page.');
    if (!result.next) return toast('That page has no chapter list and no link to a next chapter. Open the page of the series and choose Save all there.');
    found.follow = true;
    modal('Save from this chapter on', `<form data-form="download" class="grid"><p>This website has no chapter list that can be read, so each chapter is saved and its link to the next one is followed.</p>${field('Series name', 'series', plan.name, 'text', 'required maxlength="100"')}${field('How many chapters', 'count', 20, 'number', 'required min="1" max="500"')}${addIt}<footer><button class="btn primary">Start saving</button></footer></form>`);
    return;
  }
  const after = own?.chapter || 0;
  const dialog = modal('Save chapters', `<form data-form="download" class="grid">
    ${field('Series name', 'series', plan.name, 'text', `required maxlength="100" ${own ? 'readonly' : ''}`)}
    <div class="picks"><button type="button" class="btn small" data-pick="all">All not saved</button><button type="button" class="btn small" data-pick="next">Next 10${after ? ` after chapter ${after}` : ''}</button><button type="button" class="btn small" data-pick="none">None</button>
    <span class="inline">Chapters <input type="number" min="0" step="any" data-range="from" aria-label="From chapter"> to <input type="number" min="0" step="any" data-range="to" aria-label="To chapter"></span></div>
    <div class="choose" role="group" aria-label="Chapters">${plan.chapters.map((c, i) => `<label><input type="checkbox" name="chapter" value="${i}" ${['saved', 'queued', 'locked'].includes(c.state) ? 'disabled' : ''}><span>${esc(c.label)}</span><small>${states[c.state] || ''}</small></label>`).join('')}</div>
    ${result.complete === false ? '<p class="muted">The website stopped answering before the whole list was read, so some chapters may be missing here.</p>' : ''}
    ${found.list ? check('Save new chapters automatically', 'follow', !!followOf(found.list), 'Checks this series every six hours while KomaNacre is open.') : ''}${addIt}
    <footer><button class="btn primary" data-start></button></footer></form>`, { wide: true });
  const boxes = [...dialog.querySelectorAll('[name=chapter]')], start = dialog.querySelector('[data-start]');
  const follow = dialog.querySelector('[name=follow]');
  const count = () => {
    const n = boxes.filter(b => b.checked).length;
    start.textContent = n ? `Save ${plural(n, 'chapter')}` : 'Save choice';
    start.disabled = !n && !follow;
  };
  const tick = list => { const set = new Set(list); boxes.forEach((b, i) => { b.checked = set.has(i); }); count(); };
  dialog.addEventListener('click', e => {
    const choice = e.target.closest('[data-pick]')?.dataset.pick;
    if (choice) tick(pick(plan.chapters, choice, { after }));
  });
  dialog.addEventListener('input', e => {
    if (!e.target.dataset.range) return count();
    const value = name => { const v = dialog.querySelector(`[data-range=${name}]`).value; return v === '' ? null : Number(v); };
    tick(pick(plan.chapters, 'range', { from: value('from'), to: value('to') }));
  });
  tick(pick(plan.chapters, 'all'));
  start.focus();
}

/** Handles the chooser. Returns an error text, or nothing when it worked. */
export function startDownload(v, form, done) {
  const series = v.series.trim();
  if (!found || !series) return 'Enter a name for the series.';
  const chosen = found.follow ? [] : new FormData(form).getAll('chapter').map(i => found.chapters[i]);
  let title = found.title;
  if (!title && v.library === 'on') {
    title = cleanTitle({ id: uid(), title: series, status: 'planned', url: found.list || found.address, art: store.data.titles.length % 6,
      site: found.site || store.data.sites.find(s => host(s.url) === host(found.address))?.id || '' });
    store.data.titles.push(title);
    save();
  }
  const titleId = title?.id || '';
  const entries = found.follow
    ? [{ url: webUrl(found.address), label: found.number === null ? 'This chapter' : `Chapter ${found.number}`, number: found.number, series, titleId, follow: Math.max(1, Math.min(500, Math.round(Number(v.count)) || 1)) }]
    : chosen.map(c => queueEntry(c, series, titleId));
  if (found.list) setFollow(v.follow === 'on', series, titleId);
  if (entries.length) send('queue-add', { entries });
  closeModal();
  if (entries.length) done(); else toast('Choice saved');
}

// --- Series that are kept up to date --------------------------------------------------------
const followOf = url => store.extras.follows.find(f => sameUrl(f.url) === sameUrl(url));

function setFollow(wanted, name, titleId) {
  const old = followOf(found.list);
  if (!wanted) { if (old) removeFollow(old.url); return; }
  // Everything that is listed now counts as seen. Locked chapters are saved once they open up.
  const known = found.chapters.filter(c => c.state !== 'locked').map(c => c.url);
  if (old) Object.assign(old, { name, titleId, known, last: Date.now(), problem: false });
  else store.extras.follows.push({ url: found.list, name, titleId, known, last: Date.now(), problem: false });
  saveExtras();
}
export function removeFollow(url) {
  store.extras.follows = store.extras.follows.filter(f => f.url !== url);
  saveExtras();
}
export function checkFollows(now = false) {
  if (!isDesktop) return;
  for (const f of store.extras.follows) {
    if (!now && (Date.now() - f.last < SIX_HOURS || Date.now() - (asked.get(f.url) || 0) < SIX_HOURS)) continue;
    asked.set(f.url, Date.now());
    send('queue-scan', { url: f.url });
  }
}
function followResult({ url, result }) {
  const f = followOf(url);
  if (!f) return;
  const list = Array.isArray(result?.chapters) ? result.chapters : [];
  f.last = Date.now();
  f.problem = result?.state !== 'ready' || !list.length;
  const fresh = newChapters(f, list);
  f.known.push(...fresh.map(c => c.url));
  saveExtras();
  if (fresh.length) {
    const titleId = findTitle(f.titleId)?.id || '';
    send('queue-add', { quiet: true, entries: fresh.map(c => queueEntry({ ...c, number: c.number ?? null }, f.name, titleId)) });
    toast(`${f.name}: ${plural(fresh.length, 'new chapter')} added to downloads`);
  }
  changed();
}

export function startDownloads(onChanged) {
  changed = onChanged;
  on('queue-state', message => {
    Object.assign(queue, { paused: !!message.paused, reason: String(message.reason || ''), url: webUrl(message.url), note: String(message.note || ''), saved: Number(message.saved) || 0,
      entries: (Array.isArray(message.entries) ? message.entries : []).filter(e => e && webUrl(e.url)) });
    changed();
  });
  // Only the one line changes here, so the page is not drawn again for every image.
  on('queue-progress', message => {
    const entry = queue.entries.find(e => e.id === message.id);
    if (entry) entry.detail = String(message.text || '');
    const line = document.querySelector('[data-progress]');
    if (line && line.dataset.progress === message.id) line.textContent = entry.detail;
  });
  on('chapters-found', message => message.source === 'follow' ? followResult(message) : choose(message));
  send('queue-state');
  setTimeout(checkFollows, 20000);
  setInterval(checkFollows, 300000);
}
