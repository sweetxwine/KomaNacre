import { esc, bytes } from './util.js';
import { icon } from './icons.js';
import { store, saveExtras, setChapter } from './store.js';
import { pageUrl, chapterLabel, groupOf, chapterById, setProgress, finishChapter } from './offline.js';
import { send } from './bridge.js';

const root = document.getElementById('reader');
const modes = [['strip', 'Long strip'], ['ltr', 'Pages, left to right'], ['rtl', 'Pages, right to left']];
let open = null; // { chapter, group, page, finished }

const prefs = () => store.extras.offline;
const strip = () => prefs().mode === 'strip';
const neighbour = step => open.group.chapters[open.group.chapters.indexOf(open.chapter) + step];
export const readerOpen = () => !!open;

export function openChapter(id) {
  const chapter = chapterById(id);
  if (!chapter) return;
  if (open) remember();
  const seen = store.progress[id] || {};
  // A chapter that was already finished starts again from the top.
  const start = seen.done ? { page: 0, offset: 0 } : { page: Math.min(seen.page || 0, chapter.pages.length - 1), offset: seen.offset || 0 };
  open = { chapter, group: groupOf(id), page: start.page, offset: start.offset, finished: false };
  document.body.classList.add('reading');
  root.hidden = false;
  draw();
}

export function closeReader() {
  if (!open) return;
  remember();
  autoScroll(false);
  open = null;
  root.hidden = true;
  root.replaceChildren();
  document.body.classList.remove('reading');
  window.dispatchEvent(new Event('koma:reader-closed'));
}

function remember() {
  if (!open) return;
  setProgress(open.chapter.id, { page: open.page, offset: open.offset, total: open.chapter.pages.length });
}

function image(index, lazy) {
  const p = open.chapter.pages[index];
  const size = p.width && p.height ? `width="${Number(p.width)}" height="${Number(p.height)}"` : 'width="800" height="1200" data-unsized';
  return `<img src="${esc(pageUrl(open.chapter, index))}" ${size} alt="Page ${index + 1}" data-page="${index}" ${lazy ? 'loading="lazy"' : ''} decoding="async" draggable="false">`;
}

function endCard() {
  const next = neighbour(1);
  return `<div class="end"><p>End of ${esc(chapterLabel(open.chapter))}</p>${next
    ? `<button class="btn primary" data-read="next">Read ${esc(chapterLabel(next))}</button>`
    : '<p class="muted">This is the last chapter you have saved for this series.</p>'}<button class="btn" data-read="close">Back to library</button></div>`;
}

// Moves a long strip by itself. Any scroll by hand carries on from the new place.
let rolling = 0;
function autoScroll(on) {
  cancelAnimationFrame(rolling);
  rolling = 0;
  const button = root.querySelector('[data-read="scroll"]');
  if (button) { button.textContent = on ? 'Stop scroll' : 'Auto scroll'; button.setAttribute('aria-pressed', String(on)); }
  if (!on) return;
  let before = performance.now(), rest = 0;
  const step = now => {
    const stage = root.querySelector('.stage');
    if (!open || !stage || !strip()) return autoScroll(false);
    rest += Math.min(100, now - before) / 1000 * prefs().speed;
    before = now;
    const whole = Math.floor(rest);
    if (whole) { stage.scrollTop += whole; rest -= whole; }
    if (stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 1) return autoScroll(false);
    rolling = requestAnimationFrame(step);
  };
  rolling = requestAnimationFrame(step);
}
function changeSpeed(by) {
  prefs().speed = Math.max(20, Math.min(400, (Number(prefs().speed) || 80) + by));
  saveExtras();
}

function draw() {
  autoScroll(false);
  const { chapter, group } = open, p = prefs();
  root.className = strip() ? 'strip' : 'paged';
  root.innerHTML = `<header class="read-bar">
      <button class="icon-btn" data-read="close" aria-label="Back to library">${icon('back')}</button>
      <div class="read-title"><strong>${esc(group.name)}</strong><span>${esc(chapterLabel(chapter))}</span></div>
      <button class="btn small" data-read="previous" ${neighbour(-1) ? '' : 'disabled'}>Previous chapter</button>
      <button class="btn small" data-read="next" ${neighbour(1) ? '' : 'disabled'}>Next chapter</button>
      <button class="btn small" data-read="scroll" aria-pressed="false" ${strip() ? '' : 'hidden'}>Auto scroll</button>
      <select data-read-mode aria-label="Reading layout">${modes.map(([v, l]) => `<option value="${v}" ${v === p.mode ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label class="read-width" ${strip() ? '' : 'hidden'}>Width <input type="range" min="400" max="1600" step="50" value="${Number(p.width)}" data-read-width></label>
      <button class="icon-btn" data-read="fullscreen" aria-label="Full screen">${icon('full')}</button>
    </header>
    ${chapter.missing ? `<p class="read-note">${chapter.missing} page${chapter.missing === 1 ? '' : 's'} could not be saved. Open the original page and save it again to fill the gap.</p>` : ''}
    <div class="stage" tabindex="0"></div>
    <div class="read-progress"><span></span></div><output class="read-count" aria-live="off"></output>`;
  const stage = root.querySelector('.stage');
  if (strip()) {
    stage.style.setProperty('--strip', Number(p.width) + 'px');
    stage.innerHTML = chapter.pages.map((_, i) => image(i, true)).join('') + endCard();
    stage.addEventListener('scroll', track, { passive: true });
    goToAnchor(stage);
  } else drawPage();
  stage.focus({ preventScroll: true });
  count();
}

function goToAnchor(stage) {
  const img = stage.querySelector(`[data-page="${open.page}"]`);
  if (img) stage.scrollTop = img.offsetTop + open.offset * img.offsetHeight;
}

let saveTimer;
function track() {
  if (!open) return;
  const stage = root.querySelector('.stage'), y = stage.scrollTop + 1;
  const images = stage.querySelectorAll('img');
  let low = 0, high = images.length - 1;
  while (low < high) { const mid = (low + high + 1) >> 1; if (images[mid].offsetTop <= y) low = mid; else high = mid - 1; }
  open.page = low;
  open.offset = Math.max(0, Math.min(1, (y - images[low].offsetTop) / (images[low].offsetHeight || 1)));
  count();
  if (stage.scrollTop + stage.clientHeight >= images[images.length - 1].offsetTop + images[images.length - 1].offsetHeight - 40) finish();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(remember, 400);
}

function drawPage() {
  const stage = root.querySelector('.stage'), last = open.chapter.pages.length;
  stage.innerHTML = open.page >= last ? endCard() : image(open.page, false);
  if (open.page < last - 1) new Image().src = pageUrl(open.chapter, open.page + 1);
  if (open.page >= last - 1) finish();
  open.offset = 0;
  count();
  setProgress(open.chapter.id, { page: Math.min(open.page, last - 1), offset: 0, total: last });
}

function finish() {
  if (open.finished) return;
  open.finished = true;
  finishChapter(open.chapter, setChapter);
}

function count() {
  const total = open.chapter.pages.length, page = Math.min(open.page + 1, total);
  root.querySelector('.read-count').textContent = `${page} / ${total}`;
  root.querySelector('.read-progress span').style.width = (open.finished ? 100 : page / total * 100) + '%';
}

function turn(step) {
  if (strip()) {
    const stage = root.querySelector('.stage');
    stage.scrollBy({ top: step * stage.clientHeight * 0.88 });
    return;
  }
  const next = open.page + step;
  if (next < 0 || next > open.chapter.pages.length) return;
  open.page = next;
  drawPage();
}

root.addEventListener('click', e => {
  const name = e.target.closest('[data-read]')?.dataset.read;
  if (name === 'close') return closeReader();
  if (name === 'scroll') return autoScroll(!rolling);
  if (name === 'fullscreen') {
    if (!send('toggle-fullscreen')) document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.();
    return;
  }
  if (name === 'next' || name === 'previous') {
    const chapter = neighbour(name === 'next' ? 1 : -1);
    if (chapter) openChapter(chapter.id);
    return;
  }
  if (!strip() && e.target.closest('.stage')) {
    const forward = e.clientX > innerWidth / 2;
    turn((prefs().mode === 'rtl' ? !forward : forward) ? 1 : -1);
  }
});

root.addEventListener('input', e => {
  if (!e.target.matches('[data-read-width]')) return;
  prefs().width = Number(e.target.value);
  const stage = root.querySelector('.stage');
  stage.style.setProperty('--strip', prefs().width + 'px');
  goToAnchor(stage);
});
root.addEventListener('change', e => {
  if (e.target.matches('[data-read-width]')) saveExtras();
  if (e.target.matches('[data-read-mode]')) { prefs().mode = e.target.value; saveExtras(); open.page = Math.min(open.page, open.chapter.pages.length - 1); draw(); }
});
// Imported archives do not record page sizes, so take them from the image once it loads.
root.addEventListener('load', e => {
  if (!e.target.matches?.('img[data-unsized]')) return;
  e.target.width = e.target.naturalWidth; e.target.height = e.target.naturalHeight;
  e.target.removeAttribute('data-unsized');
}, true);
root.addEventListener('error', e => {
  if (!e.target.matches?.('.stage img')) return;
  const note = document.createElement('p');
  note.className = 'page-error'; note.textContent = `Page ${Number(e.target.dataset.page) + 1} is missing from the disk.`;
  e.target.after(note);
}, true);

/** Returns true when the key was used by the reader. */
export function readerKey(e) {
  if (!open || e.ctrlKey || e.altKey || e.metaKey || e.target.matches?.('select,input')) return false;
  const rtl = prefs().mode === 'rtl';
  const moves = {
    ArrowRight: () => turn(rtl ? -1 : 1), ArrowLeft: () => turn(rtl ? 1 : -1), PageDown: () => turn(1), PageUp: () => turn(-1),
    ' ': () => turn(e.shiftKey ? -1 : 1), Escape: closeReader,
    ']': () => neighbour(1) && openChapter(neighbour(1).id), '[': () => neighbour(-1) && openChapter(neighbour(-1).id),
    ...(strip() ? { a: () => autoScroll(!rolling), '+': () => changeSpeed(20), '=': () => changeSpeed(20), '-': () => changeSpeed(-20) } : {}),
    Home: () => { if (strip()) root.querySelector('.stage').scrollTop = 0; else { open.page = 0; drawPage(); } },
    End: () => { if (strip()) root.querySelector('.stage').scrollTop = 1e9; else { open.page = open.chapter.pages.length - 1; drawPage(); } }
  };
  if (e.key === ' ' && e.target.matches?.('button')) return false;
  if (!moves[e.key]) return false;
  e.preventDefault();
  moves[e.key]();
  return true;
}

export const describe = chapter => `${chapter.pages.length} pages, ${bytes(chapter.bytes)}`;
