import { webUrl, uid, readJson } from './util.js';
import { send } from './bridge.js';

// Keys and the backup format are unchanged from 1.x, so old backups restore here.
const KEYS = {
  workspace: 'mangahaven.workspace.v1',
  extras: 'komanacre.extras.v1',
  theme: 'komanacre.theme.v1',
  palettes: 'komanacre.custom-palettes.v1',
  progress: 'komanacre.offline-progress.v1'
};

export const STATUSES = {
  reading: 'Reading', planned: 'Plan to read', paused: 'On hold', completed: 'Completed', dropped: 'Dropped'
};

const starterSites = [
  { id: 'mplus', name: 'MANGA Plus', url: 'https://mangaplus.shueisha.co.jp/', color: '#e45c4d' },
  { id: 'viz', name: 'VIZ', url: 'https://www.viz.com/', color: '#5479d9' },
  { id: 'webtoon', name: 'WEBTOON', url: 'https://www.webtoons.com/', color: '#1ca768' }
];

const text = (value, max) => String(value ?? '').trim().slice(0, max);
const count = value => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : 0; };

export function cleanTitle(t) {
  return {
    id: text(t.id, 80) || uid(), title: text(t.title, 100), chapter: count(t.chapter), total: count(t.total),
    status: STATUSES[t.status] ? t.status : 'planned', collection: text(t.collection, 40), site: text(t.site, 80),
    url: webUrl(t.url), author: text(t.author, 100), description: text(t.description, 1500), coverUrl: webUrl(t.coverUrl),
    art: count(t.art), updated: count(t.updated) || Date.now(), sample: t.sample === true,
    favorite: t.favorite === true, rating: Math.min(5, Math.round(count(t.rating))), notes: text(t.notes, 3000)
  };
}

/** Accepts a workspace from any version. Throws when the shape is wrong. */
export function cleanWorkspace(w) {
  if (!w || !['titles', 'sites', 'collections', 'history'].every(k => Array.isArray(w[k]))) throw new Error('Not a KomaNacre library');
  const titles = w.titles.filter(t => t && text(t.title, 100)).map(cleanTitle);
  const ids = new Set(titles.map(t => t.id));
  return {
    titles,
    sites: w.sites.filter(s => s && text(s.name, 60) && webUrl(s.url)).map(s => ({
      id: text(s.id, 80) || uid(), name: text(s.name, 60), url: webUrl(s.url), color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#7752a9'
    })),
    collections: [...new Set(w.collections.filter(c => typeof c === 'string').map(c => text(c, 40)).filter(Boolean))],
    history: w.history.filter(h => h && ids.has(h.id) && Number.isFinite(h.chapter) && Number.isFinite(h.date))
      .map(h => ({ id: h.id, chapter: h.chapter, date: h.date }))
  };
}

const defaultExtras = () => ({
  reader: { zoom: 100, size: 'original', direction: 'ltr', discardIdle: false, discardOnSwitch: true },
  offline: { mode: 'strip', width: 900, gap: 0, speed: 80, cleanup: false },
  feeds: [], notifications: [], lastCheck: 0, follows: [], wifiOnly: true, lastUpdate: 0
});

export function cleanExtras(raw) {
  const base = defaultExtras(), e = raw && typeof raw === 'object' ? raw : {};
  return {
    ...base, ...e,
    reader: { ...base.reader, ...e.reader }, offline: { ...base.offline, ...e.offline },
    feeds: (Array.isArray(e.feeds) ? e.feeds : []).filter(f => f && webUrl(f.url)),
    notifications: (Array.isArray(e.notifications) ? e.notifications : []).filter(n => n && webUrl(n.url)),
    follows: (Array.isArray(e.follows) ? e.follows : []).filter(f => f && webUrl(f.url)).map(f => ({
      url: webUrl(f.url), name: text(f.name, 100), titleId: text(f.titleId, 80), known: (Array.isArray(f.known) ? f.known : []).filter(webUrl), last: count(f.last), problem: f.problem === true
    }))
  };
}

const empty = () => ({ titles: [], sites: starterSites.map(s => ({ ...s })), collections: [], history: [] });

export const store = { data: empty(), extras: defaultExtras(), progress: {} };

export function load() {
  const saved = readJson(KEYS.workspace, null);
  try { store.data = saved ? cleanWorkspace(saved) : empty(); } catch {
    // Keep the unreadable copy so that nothing is lost when the next save replaces it.
    localStorage.setItem(KEYS.workspace + '.unreadable', localStorage.getItem(KEYS.workspace));
    store.data = empty();
  }
  store.extras = cleanExtras(readJson(KEYS.extras, {}));
  store.progress = readJson(KEYS.progress, {});
}

const listeners = new Set();
export const onChange = fn => listeners.add(fn);

let backupTimer;
export function backupSoon() {
  clearTimeout(backupTimer);
  backupTimer = setTimeout(backupNow, 600);
}

export function makeBackup() {
  return {
    version: 1, workspace: store.data, extras: store.extras, offlineProgress: store.progress,
    theme: localStorage.getItem(KEYS.theme), palettes: localStorage.getItem(KEYS.palettes)
  };
}

export function backupNow() {
  // An empty library must never replace a good backup from earlier the same day.
  if (!store.data.titles.length) return false;
  return send('backup-workspace', { backup: makeBackup() });
}

export function save() {
  localStorage.setItem(KEYS.workspace, JSON.stringify(store.data));
  backupSoon();
  listeners.forEach(fn => fn());
}

export function saveExtras() {
  localStorage.setItem(KEYS.extras, JSON.stringify(store.extras));
  backupSoon();
}

export function saveProgress() {
  localStorage.setItem(KEYS.progress, JSON.stringify(store.progress));
}

/** Takes either a full backup or a plain exported workspace. */
export function restore(raw) {
  const full = raw?.version === 1 && raw.workspace;
  const data = cleanWorkspace(full ? raw.workspace : raw);
  store.data = data;
  if (full) {
    store.extras = cleanExtras(raw.extras);
    if (raw.offlineProgress && typeof raw.offlineProgress === 'object') store.progress = { ...raw.offlineProgress, ...store.progress };
    if (typeof raw.theme === 'string') localStorage.setItem(KEYS.theme, raw.theme);
    if (typeof raw.palettes === 'string') localStorage.setItem(KEYS.palettes, raw.palettes);
  }
  saveExtras(); saveProgress(); save();
  return data.titles.length;
}

export const findTitle = id => store.data.titles.find(t => t.id === id);
export const findSite = id => store.data.sites.find(s => s.id === id);

/** Records reading progress and adds a history entry when the chapter changed. */
export function setChapter(title, chapter, url) {
  if (title.chapter !== chapter) store.data.history.unshift({ id: title.id, chapter, date: Date.now() });
  title.chapter = chapter;
  if (title.total && chapter > title.total) title.total = chapter;
  if (url) title.url = url;
  title.status = title.total && chapter >= title.total ? 'completed' : 'reading';
  title.updated = Date.now();
  save();
}

export function statistics(now = new Date()) {
  const history = store.data.history;
  const key = d => d.toLocaleDateString('en-CA');
  const perDay = new Map();
  for (const h of history) { const k = key(new Date(h.date)); perDay.set(k, (perDay.get(k) || 0) + 1); }
  const cursor = new Date(now);
  let streak = 0;
  if (!perDay.has(key(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (perDay.has(key(cursor))) { streak++; cursor.setDate(cursor.getDate() - 1); }
  const days = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(now); d.setDate(d.getDate() - (29 - i));
    return { date: key(d), count: perDay.get(key(d)) || 0 };
  });
  const collections = {};
  for (const h of history) {
    const name = findTitle(h.id)?.collection || 'Unsorted';
    collections[name] = (collections[name] || 0) + 1;
  }
  return {
    updates: history.length, streak, series: new Set(history.map(h => h.id)).size, days,
    collections: Object.entries(collections).sort((a, b) => b[1] - a[1])
  };
}
