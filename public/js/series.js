import { host } from './util.js';

const marker = '(?:chapter|chap|ch|episode|ep)';

/** Finds a chapter number in a page title or address. Returns null when there is none. */
export function parseChapter(...sources) {
  for (const source of sources) {
    const text = String(source ?? '');
    const isUrl = /^https?:/i.test(text);
    const match = isUrl
      ? text.match(new RegExp(`(?:^|[^a-z])${marker}(?:_?no)?[-_/=]?(\\d+(?:\\.\\d+)?)`, 'i'))
      : text.match(new RegExp(`\\b${marker}\\b\\.?\\s*[#:\\-]?\\s*(\\d+(?:\\.\\d+)?)`, 'i')) || text.match(/(?:^|\s)#(\d+(?:\.\d+)?)\b/);
    if (match) return Number(match[1]);
  }
  return null;
}

/** "Foo Bar - Chapter 12 | Site" becomes "Foo Bar". */
export function seriesName(title) {
  return String(title ?? '')
    .replace(new RegExp(`[\\s\\-|:–—,(\\[]*\\b${marker}\\b\\.?\\s*[#:\\-]?\\s*\\d+(?:\\.\\d+)?\\b.*$`, 'i'), '')
    .replace(/^\s*read\s+/i, '')
    .replace(/[\s\-|:–—]+$/g, '')
    .trim();
}

export const seriesKey = title => seriesName(title).toLowerCase();

/** Library titles that a page probably belongs to. */
export function seriesMatches(titles, { url, site, title }) {
  const pageHost = host(url), key = seriesKey(title);
  if (!pageHost) return [];
  return titles.filter(t => {
    if (t.url === url) return true;
    const sameSite = (site && t.site === site) || host(t.url) === pageHost;
    return sameSite && key.length > 2 && seriesKey(t.title) === key;
  });
}

/** Resolves which library title a saved chapter belongs to. A choice the reader made always wins. */
export function chapterTitle(chapter, titles) {
  if (chapter.titleId) return titles.find(t => t.id === chapter.titleId) ?? null;
  const key = seriesKey(chapter.series || chapter.title);
  const named = key.length > 1 && titles.find(t => seriesKey(t.title) === key);
  if (named) return named;
  // The tab may have been opened from a library title and then moved to another series on the same
  // site, so that title only counts when the names overlap or the page has no usable name.
  const opened = titles.find(t => t.id === chapter.contextTitleId);
  if (!opened || !host(opened.url) || host(opened.url) !== host(chapter.url)) return null;
  const openedKey = seriesKey(opened.title);
  return key.length < 2 || key.includes(openedKey) || openedKey.includes(key) ? opened : null;
}

export const chapterNumber = chapter => chapter.chapter ?? parseChapter(chapter.title, chapter.url);

/** Groups saved chapters into series, each in reading order. */
export function groupChapters(chapters, titles) {
  const groups = new Map();
  for (const chapter of chapters) {
    const title = chapterTitle(chapter, titles);
    const name = title?.title || chapter.series || seriesName(chapter.title) || 'Other pages';
    const id = title ? 'title:' + title.id : 'name:' + name.toLowerCase();
    if (!groups.has(id)) groups.set(id, { id, name, title, chapters: [] });
    groups.get(id).chapters.push(chapter);
  }
  for (const group of groups.values()) {
    group.chapters.sort((a, b) => (chapterNumber(a) ?? Infinity) - (chapterNumber(b) ?? Infinity) || a.savedAt - b.savedAt);
    group.bytes = group.chapters.reduce((sum, c) => sum + (c.bytes || 0), 0);
    group.latest = Math.max(...group.chapters.map(c => c.savedAt || 0));
  }
  return [...groups.values()].sort((a, b) => b.latest - a.latest);
}
