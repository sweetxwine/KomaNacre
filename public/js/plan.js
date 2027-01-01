import { seriesName, seriesKey, seriesMatches, chapterTitle, chapterNumber } from './series.js';

// Decides which chapters to download. Nothing in here touches the page or the Windows host.

/** One spelling of an address, because Windows and the browser escape some characters differently. */
export function sameUrl(value) {
  try { const u = new URL(value); u.hash = ''; try { return decodeURI(u.href); } catch { return u.href; } } catch { return ''; }
}

/** The series name on a series page or a chapter page. */
export const pageSeries = title => {
  const name = seriesName(title);
  return (name.split(/\s+[|–—]\s+/)[0] || name).trim().slice(0, 100);
};

/** Lists what was found, and says why a chapter does not need saving or cannot be saved. */
export function planChapters(found, { titles = [], saved = [], queue = [], openedTitle = '', site = '' } = {}) {
  const name = pageSeries(found.title), url = found.list || found.address;
  const title = seriesMatches(titles, { url, site, title: name })[0] ||
    chapterTitle({ title: name, series: name, url, contextTitleId: openedTitle }, titles);
  const savedUrls = new Set(saved.map(c => sameUrl(c.url)));
  const queued = new Set(queue.filter(e => e.state !== 'failed').map(e => sameUrl(e.url)));
  const key = seriesKey(name);
  const savedNumbers = new Set(saved.filter(c => {
    const owner = chapterTitle(c, titles);
    return title ? owner?.id === title.id : key.length > 1 && seriesKey(c.series || c.title) === key;
  }).map(chapterNumber).filter(n => n !== null));
  const numbers = found.chapters.map(c => c.number).filter(n => n !== null && n !== undefined);
  // Seasons restart their numbers, so numbers only identify chapters when most are used once.
  const distinct = new Set(numbers).size > numbers.length * 0.8;
  const seen = new Set();
  const chapters = found.chapters.map(c => {
    const number = c.number ?? null;
    const address = sameUrl(c.url);
    let state = '';
    if (savedUrls.has(address) || (distinct && number !== null && savedNumbers.has(number))) state = 'saved';
    else if (queued.has(address)) state = 'queued';
    else if (c.locked) state = 'locked';
    else if (distinct && number !== null && seen.has(number)) state = 'repeat';
    if (number !== null) seen.add(number);
    return { url: c.url, label: c.label || (number === null ? 'Chapter' : 'Chapter ' + number), number, state };
  });
  return { name: title?.title || name, title: title || null, chapters };
}

/** Positions to tick for the quick choices above the list. */
export function pick(chapters, choice, { after = 0, from = null, to = null } = {}) {
  const open = chapters.map((c, i) => [c, i]).filter(([c]) => !c.state);
  if (choice === 'all') return open.map(([, i]) => i);
  if (choice === 'next') return open.filter(([c]) => c.number === null ? !after : c.number > after).slice(0, 10).map(([, i]) => i);
  if (choice === 'range') return open.filter(([c]) => c.number !== null && (from === null || c.number >= from) && (to === null || c.number <= to)).map(([, i]) => i);
  return [];
}

export const queueEntry = (chapter, series, titleId = '') =>
  ({ url: chapter.url, label: chapter.label, number: chapter.number, series, titleId });

/** Chapters that appeared since a series was followed. Locked ones are left for a later check. */
export function newChapters(follow, found) {
  const known = new Set(follow.known.map(sameUrl));
  return found.filter(c => !c.locked && !known.has(sameUrl(c.url)));
}

/** File names for a whole series that sort in reading order and never collide. */
export function exportNames(name, chapters) {
  const used = new Set();
  return chapters.map(c => {
    const n = chapterNumber(c);
    const [whole, part] = String(n ?? '').split('.');
    const base = n === null ? `${name} - ${c.title}` : `${name} - Chapter ${whole.padStart(3, '0')}${part ? '.' + part : ''}`;
    let unique = base;
    for (let i = 2; used.has(unique.toLowerCase()); i++) unique = `${base} (${i})`;
    used.add(unique.toLowerCase());
    return { id: c.id, name: unique };
  });
}

/** Pages that are shown together. The first page stands alone, like a cover, and so does a wide one. */
export function spreads(pages, two) {
  const wide = p => p.width > p.height, list = [];
  for (let i = 0; i < pages.length; i++) {
    if (two && i > 0 && i + 1 < pages.length && !wide(pages[i]) && !wide(pages[i + 1])) { list.push([i, i + 1]); i++; }
    else list.push([i]);
  }
  return list;
}
