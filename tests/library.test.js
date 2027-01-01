const test = require('node:test');
const assert = require('node:assert/strict');

const memory = new Map();
globalThis.localStorage = { getItem: k => memory.has(k) ? memory.get(k) : null, setItem: (k, v) => memory.set(k, String(v)), removeItem: k => memory.delete(k) };
const series = import('../public/js/series.js'), storeModule = import('../public/js/store.js');

const chapter = (id, title, extra = {}) => ({ id, title, url: 'https://read.example/x', savedAt: 1, bytes: 10, pages: [], ...extra });

test('chapter numbers come from titles and addresses', async () => {
  const { parseChapter } = await series;
  assert.equal(parseChapter('Glass Garden - Chapter 12.5 | Site'), 12.5);
  assert.equal(parseChapter('Glass Garden Ep. 7'), 7);
  assert.equal(parseChapter('(S2) Ep. 41 - Return'), 41);
  assert.equal(parseChapter('Glass Garden #3'), 3);
  assert.equal(parseChapter('', 'https://a.example/glass/chapter-88/'), 88);
  assert.equal(parseChapter('https://a.example/viewer?title_no=95&episode_no=14'), 14);
  assert.equal(parseChapter('Chapter 0'), 0);
  assert.equal(parseChapter('Deep 9 Blue', 'https://a.example/step-4'), null);
});

test('series names drop the chapter part', async () => {
  const { seriesName } = await series;
  assert.equal(seriesName('Glass Garden - Chapter 12 | Site'), 'Glass Garden');
  assert.equal(seriesName('Read Glass Garden Ch. 4'), 'Glass Garden');
  assert.equal(seriesName('Chapter 4'), '');
  assert.equal(seriesName('Ashen Atlas'), 'Ashen Atlas');
});

test('a saved chapter is not credited to another series opened in the same tab', async () => {
  const { chapterTitle } = await series;
  const titles = [{ id: 'a', title: 'Glass Garden', url: 'https://read.example/glass' }];
  assert.equal(chapterTitle(chapter('1', 'Golden Tide Chapter 3', { contextTitleId: 'a' }), titles), null);
  assert.equal(chapterTitle(chapter('1', 'Chapter 3', { contextTitleId: 'a' }), titles).id, 'a');
  assert.equal(chapterTitle(chapter('1', 'Glass Garden Manhwa Chapter 3', { contextTitleId: 'a' }), titles).id, 'a');
  assert.equal(chapterTitle(chapter('1', 'Golden Tide Chapter 3', { titleId: 'a' }), titles).id, 'a');
});

test('saved chapters group by series in reading order', async () => {
  const { groupChapters } = await series;
  const groups = groupChapters([chapter('1', 'Glass Garden Chapter 10'), chapter('2', 'Glass Garden Chapter 9'), chapter('3', 'Glass Garden Chapter 9.5'), chapter('4', 'Other Chapter 1', { savedAt: 9 })], []);
  assert.deepEqual(groups.map(g => g.name), ['Other', 'Glass Garden']);
  assert.deepEqual(groups[1].chapters.map(c => c.id), ['2', '3', '1']);
});

test('a 1.x backup restores, and unsafe values are dropped', async () => {
  const { restore, store } = await storeModule;
  const old = { version: 1, workspace: {
    titles: [{ id: 't1', title: 'Glass Garden', chapter: 9, total: 24, status: 'reading', collection: 'Fantasy', art: 1, url: 'javascript:alert(1)', site: '', sample: true, updated: 5 }],
    sites: [{ id: 's', name: 'Site', url: 'https://s.example', color: 'red;}' }, { id: 'bad', name: 'Bad', url: 'file:///c:/' }],
    collections: ['Fantasy'], history: [{ id: 't1', chapter: 9, date: 5 }, { id: 'gone', chapter: 1, date: 5 }] },
    extras: { reader: { zoom: 125 }, feeds: [] }, theme: '{"preset":"ocean","accent":""}' };
  assert.equal(restore(old), 1);
  assert.equal(store.data.titles[0].url, '');
  assert.equal(store.data.titles[0].favorite, false);
  assert.equal(store.data.sites.length, 1);
  assert.equal(store.data.sites[0].color, '#7752a9');
  assert.equal(store.data.history.length, 1);
  assert.equal(store.extras.reader.zoom, 125);
  assert.equal(store.extras.reader.discardOnSwitch, true);
  assert.throws(() => restore({ hello: 1 }));
  assert.equal(store.data.titles.length, 1);
});

test('an unreadable library is kept aside instead of being overwritten', async () => {
  const { load, store } = await storeModule;
  memory.set('mangahaven.workspace.v1', '{"titles":"broken"}');
  load();
  assert.equal(store.data.titles.length, 0);
  assert.equal(memory.get('mangahaven.workspace.v1.unreadable'), '{"titles":"broken"}');
});

test('progress moves forward and completes a title', async () => {
  const { store, setChapter, cleanTitle, statistics } = await storeModule;
  store.data = { titles: [cleanTitle({ id: 'x', title: 'X', chapter: 1, total: 3, status: 'reading' })], sites: [], collections: [], history: [] };
  setChapter(store.data.titles[0], 2); setChapter(store.data.titles[0], 2);
  assert.equal(store.data.history.length, 1);
  setChapter(store.data.titles[0], 3);
  assert.equal(store.data.titles[0].status, 'completed');
  assert.equal(statistics().streak, 1);
});
