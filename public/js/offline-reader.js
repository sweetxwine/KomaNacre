import { esc, bytes } from './util.js';
import { icon } from './icons.js';
import { store, saveExtras, saveProgress, setChapter } from './store.js';
import { pageUrl, chapterLabel, groupOf, chapterById, setProgress, finishChapter } from './offline.js';
import { send } from './bridge.js';
import { spreads } from './plan.js';

const root = document.getElementById('reader');
const modes = [['strip', 'Long strip'], ['ltr', 'Pages, left to right'], ['rtl', 'Pages, right to left'], ['ltr2', 'Two pages, left to right'], ['rtl2', 'Two pages, right to left']];
const phone = () => innerWidth <= 800;
let open = null; // { chapter, group, page, finished }
const rightToLeft = () => prefs().mode.startsWith('rtl');

const shown = () => { const list = spreads(open.chapter.pages, prefs().mode.endsWith('2')); return { list, at: open.page >= open.chapter.pages.length ? list.length : Math.max(0, list.findIndex(s => s.includes(open.page))) }; };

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
  send('reading', { on: true });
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
  send('reading', { on: false });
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
    <div class="read-foot"><button class="btn small" data-read="previous" ${neighbour(-1) ? '' : 'disabled'}>Previous</button><button class="btn small" data-read="next" ${neighbour(1) ? '' : 'disabled'}>Next chapter</button></div>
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

function bare(on) { root.classList.toggle('bare', on); }

/** Opens another chapter. With clean-up on, a chapter that was read to the end is deleted on the way. */
function goTo(chapter, forward) {
  const left = open.chapter, read = open.finished;
  openChapter(chapter.id);
  if (!forward || !read || !prefs().cleanup) return;
  delete store.progress[left.id];
  saveProgress();
  send('offline-delete-many', { ids: [left.id], quiet: true });
}
/** Chapters can arrive or be deleted while one is open. */
export function savedChanged() {
  if (!open) return;
  const group = groupOf(open.chapter.id);
  if (!group) return;
  open.group = group;
  open.chapter = group.chapters.find(c => c.id === open.chapter.id);
  for (const [name, step] of [['previous', -1], ['next', 1]]) root.querySelectorAll(`.read-bar [data-read="${name}"], .read-foot [data-read="${name}"]`).forEach(b => { b.disabled = !neighbour(step); });
  const end = root.querySelector('.end');
  if (end) end.outerHTML = endCard();
}

function goToAnchor(stage) {
  const img = stage.querySelector(`[data-page="${open.page}"]`);
  if (img) stage.scrollTop = img.offsetTop + open.offset * img.offsetHeight;
}

// A sideways swipe turns the page on touch screens.
let touch = null;
root.addEventListener('touchstart', e => { touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
root.addEventListener('touchend', e => {
  if (!touch || !open || strip() || !e.target.closest?.('.stage')) return;
  const x = e.changedTouches[0].clientX - touch.x, y = e.changedTouches[0].clientY - touch.y;
  touch = null;
  if (Math.abs(x) < 50 || Math.abs(x) < Math.abs(y) * 1.5) return;
  if (visualViewport && visualViewport.scale > 1.05) return;
  e.preventDefault();
  turn((rightToLeft() ? x > 0 : x < 0) ? 1 : -1);
});

let saveTimer, lastTop = 0;
function track() {
  if (!open) return;
  const stage = root.querySelector('.stage'), y = stage.scrollTop + 1;
  const images = stage.querySelectorAll('img');
  let low = 0, high = images.length - 1;
  while (low < high) { const mid = (low + high + 1) >> 1; if (images[mid].offsetTop <= y) low = mid; else high = mid - 1; }
  if (phone() && Math.abs(stage.scrollTop - lastTop) > 12) { bare(stage.scrollTop > lastTop && stage.scrollTop > 60); lastTop = stage.scrollTop; }
  open.page = low;
  open.offset = Math.max(0, Math.min(1, (y - images[low].offsetTop) / (images[low].offsetHeight || 1)));
  count();
  if (stage.scrollTop + stage.clientHeight >= images[images.length - 1].offsetTop + images[images.length - 1].offsetHeight - 40) finish();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(remember, 400);
}

function drawPage() {
  const stage = root.querySelector('.stage'), last = open.chapter.pages.length, { list, at } = shown();
  const pages = list[at] || [];
  if (pages.length) open.page = pages[0];
  stage.innerHTML = pages.length ? `<div class="leaf${pages.length > 1 ? ' two' : ''}">${(rightToLeft() ? [...pages].reverse() : pages).map(i => image(i, false)).join('')}</div>` : endCard();
  for (const i of list[at + 1] || []) new Image().src = pageUrl(open.chapter, i);
  if (at >= list.length - 1) finish();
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
  const total = open.chapter.pages.length, together = strip() ? [] : shown().list[shown().at] || [];
  const page = Math.min(open.page + (together.length || 1), total);
  root.querySelector('.read-count').textContent = `${together.length > 1 ? `${page - 1}-` : ''}${page} / ${total}`;
  root.querySelector('.read-progress span').style.width = (open.finished ? 100 : page / total * 100) + '%';
}

function turn(step) {
  if (strip()) {
    const stage = root.querySelector('.stage');
    stage.scrollBy({ top: step * stage.clientHeight * 0.88 });
    return;
  }
  const { list, at } = shown(), next = at + step;
  if (next < 0 || next > list.length) return;
  open.page = next === list.length ? open.chapter.pages.length : list[next][0];
  if (phone()) bare(true);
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
    if (chapter) goTo(chapter, name === 'next');
    return;
  }
  if (!e.target.closest('.stage') || e.target.closest('.end')) return;
  // The middle shows and hides the bar. On paged layouts the sides turn the page.
  const where = e.clientX / innerWidth;
  if (strip() && !phone()) return;
  if (strip() || (where > 0.33 && where < 0.67)) return bare(!root.classList.contains('bare'));
  turn((rightToLeft() ? where < 0.5 : where > 0.5) ? 1 : -1);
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
  const rtl = rightToLeft();
  const moves = {
    ArrowRight: () => turn(rtl ? -1 : 1), ArrowLeft: () => turn(rtl ? 1 : -1), PageDown: () => turn(1), PageUp: () => turn(-1),
    ' ': () => turn(e.shiftKey ? -1 : 1), Escape: closeReader,
    ']': () => neighbour(1) && goTo(neighbour(1), true), '[': () => neighbour(-1) && openChapter(neighbour(-1).id),
    ...(strip() ? { a: () => autoScroll(!rolling), '+': () => changeSpeed(20), '=': () => changeSpeed(20), '-': () => changeSpeed(-20) } : {}),
    d: () => { if (!strip()) { prefs().mode = prefs().mode.endsWith('2') ? prefs().mode.slice(0, -1) : prefs().mode + '2'; saveExtras(); draw(); } },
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
