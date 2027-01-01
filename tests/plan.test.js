const test = require('node:test');
const assert = require('node:assert/strict');
const plan = import('../public/js/plan.js');

const at = n => `https://read.example/glass/chapter-${n}`;
const row = (n, extra = {}) => ({ url: at(n), label: 'Chapter ' + n, number: n, locked: false, ...extra });
const saved = (n, title = 'Glass Garden') => ({ id: 's' + n, title: `${title} - Chapter ${n}`, url: at(n), pages: [], savedAt: 1 });
const found = (chapters, title = 'Glass Garden | Site') => ({ title, list: 'https://read.example/glass', address: 'https://read.example/glass', chapters });

test('chapters that are saved, queued, locked or repeated are not picked', async () => {
  const { planChapters, pick } = await plan;
  const p = planChapters(found([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => row(n, { locked: n === 9 })).concat({ ...row(4), url: 'https://read.example/glass/chapter-4-b' })), {
    saved: [{ ...saved(1) }, { ...saved(2), url: 'https://other.example/glass-2' }, saved(3, 'Golden Tide')].map((c, i) => i === 2 ? { ...c, url: 'https://read.example/tide/3' } : c),
    queue: [{ url: at(5), state: 'waiting' }, { url: at(6), state: 'failed' }]
  });
  assert.equal(p.name, 'Glass Garden');
  assert.deepEqual(p.chapters.map(c => c.state), ['saved', 'saved', '', '', 'queued', '', '', '', 'locked', '', 'repeat']);
  assert.deepEqual(pick(p.chapters, 'all'), [2, 3, 5, 6, 7, 9]);
  assert.deepEqual(pick(p.chapters, 'next', { after: 6 }), [6, 7, 9]);
  assert.deepEqual(pick(p.chapters, 'range', { from: 4, to: 7 }), [3, 5, 6]);
  assert.deepEqual(pick(p.chapters, 'none'), []);
});

test('seasons that restart their numbers are all offered', async () => {
  const { planChapters, pick } = await plan;
  const list = [1, 2, 3, 1, 2, 3].map((n, i) => ({ url: `https://read.example/v?title_no=9&episode_no=${i + 1}`, label: `(S${i < 3 ? 1 : 2}) Ep. ${n}`, number: n }));
  assert.equal(pick(planChapters(found(list)).chapters, 'all').length, 6);
});

test('the library entry is found by name, and names lose the website', async () => {
  const { planChapters, pageSeries } = await plan;
  const titles = [{ id: 'a', title: 'Glass Garden', url: 'https://read.example/glass', chapter: 2 }];
  assert.equal(planChapters(found([row(1), row(2)]), { titles }).title.id, 'a');
  assert.equal(planChapters({ ...found([row(1), row(2)], 'Golden Tide'), list: 'https://read.example/tide' }, { titles, openedTitle: 'a' }).title, null);
  assert.equal(pageSeries('Re:Zero - Chapter 4 | Site'), 'Re:Zero');
  assert.equal(pageSeries('Glass Garden – Site'), 'Glass Garden');
});

test('only new, unlocked chapters of a followed series are added', async () => {
  const { newChapters } = await plan;
  const follow = { known: [at(1), 'https://read.example/glass/%C3%A9-2'] };
  const list = [row(1), { url: 'https://read.example/glass/é-2' }, row(3), row(4, { locked: true })];
  assert.deepEqual(newChapters(follow, list).map(c => c.number), [3]);
});

test('exported names sort in reading order and never collide', async () => {
  const { exportNames } = await plan;
  const names = exportNames('Glass Garden', [saved(2), saved(10.5), { ...saved(2), id: 'again' }]).map(x => x.name);
  assert.deepEqual(names, ['Glass Garden - Chapter 002', 'Glass Garden - Chapter 010.5', 'Glass Garden - Chapter 002 (2)']);
});

test('two-page view keeps the cover and wide pages alone', async () => {
  const { spreads } = await plan;
  const page = (width = 800) => ({ width, height: 1200 });
  assert.deepEqual(spreads([page(), page(), page(), page(1600), page(), page()], true), [[0], [1, 2], [3], [4, 5]]);
  assert.deepEqual(spreads([page(), page()], false), [[0], [1]]);
});

test('updates compare version numbers', async () => {
  const { newer } = await import('../public/js/updates.js');
  assert.ok(newer('v3.1.0', '3.0.9') && newer('3.10.0', '3.9.0'));
  assert.ok(!newer('v3.0.0', '3.0.0') && !newer('2.9.9', '3.0.0'));
});
