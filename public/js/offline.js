import { send, on } from './bridge.js';
import { store, saveProgress, findTitle } from './store.js';
import { groupChapters, chapterNumber, chapterTitle } from './series.js';
import { toast } from './dialogs.js';

export const ORIGIN = 'https://offline.komanacre.example/';
export const offline = { chapters: [], ready: false };

export const pageUrl = (chapter, index) => `${ORIGIN}${chapter.id}/${chapter.pages[index].file}`;
export const groups = () => groupChapters(offline.chapters, store.data.titles);
export const groupOf = id => groups().find(g => g.chapters.some(c => c.id === id));
export const chapterById = id => offline.chapters.find(c => c.id === id);
export const savedFor = titleId => offline.chapters.filter(c => chapterTitle(c, store.data.titles)?.id === titleId);

export function chapterLabel(chapter) {
  const n = chapterNumber(chapter);
  return n === null ? chapter.title : 'Chapter ' + n;
}

export function setProgress(id, patch) {
  store.progress[id] = { ...store.progress[id], ...patch, at: Date.now() };
  saveProgress();
}

/** Marks a saved chapter as read, and moves the library entry forward if this is further along. */
export function finishChapter(chapter, setChapter) {
  setProgress(chapter.id, { done: true });
  const title = chapterTitle(chapter, store.data.titles), number = chapterNumber(chapter);
  if (title && findTitle(title.id) && number !== null && number > title.chapter) {
    setChapter(title, number);
    toast(`${title.title} is now at chapter ${number}`);
  }
}

const isChapter = c => c && /^[0-9a-f]{32}$/.test(c.id) && Array.isArray(c.pages) && c.pages.length &&
  c.pages.every(p => /^\d{3,4}\.(jpg|png|webp|gif|avif)$/.test(p?.file));

export function startOffline(changed) {
  on('offline-list', message => {
    offline.chapters = (message.chapters || []).filter(isChapter);
    offline.ready = true;
    changed();
  });
  on('offline-message', message => toast(String(message.text || '')));
  send('offline-list');
}
