const test = require('node:test');
const assert = require('node:assert/strict');

async function setup(before = null, saved = []) {
  const { createQueue } = await import('../public/js/queue.js');
  const t = { time: 1e6, sent: [], notes: [], scans: [], disk: before, saved: new Set(saved) };
  let id = 0;
  t.q = createQueue({
    send: (action, body) => t.sent.push({ action, ...body }), read: () => t.disk && JSON.parse(JSON.stringify(t.disk)), write: v => { t.disk = JSON.parse(JSON.stringify(v)); },
    changed() {}, notify: n => t.notes.push(n), isSaved: u => t.saved.has(u), same: u => u, found: (url, result) => t.scans.push([url, result]), now: () => t.time, random: () => 0, newId: () => 'id' + ++id
  });
  t.job = () => t.sent.filter(m => m.action === 'job-start').pop();
  t.reply = (outcome, extra = {}) => t.q.done({ id: t.job().id, outcome, ...extra });
  t.pass = seconds => { t.time += seconds * 1000; t.q.step(); };
  return t;
}
const c = (n, extra) => ({ url: 'u' + n, label: 'Chapter ' + n, number: n, series: 'Glass', ...extra });

test('chapters are saved one at a time with a pause between them', async () => {
  const t = await setup();
  t.q.add([c(1), c(2)]);
  assert.equal(t.job().url, 'u1');
  t.reply('ready', { saved: true });
  assert.equal(t.job().url, 'u1', 'the next one started at once');
  t.pass(2); assert.equal(t.job().url, 'u1');
  t.pass(3); assert.equal(t.job().url, 'u2');
  t.reply('ready', { saved: true });
  assert.deepEqual(t.notes, ['Downloads finished. Chapters saved: 2.']);
  assert.equal(t.sent.filter(m => m.action === 'queue-status').pop().active, false);
});

test('a refusal pauses and keeps the list, and resume carries on', async () => {
  const t = await setup();
  t.q.add([c(1), c(2)]);
  t.reply('refused');
  assert.ok(t.q.state.paused && t.q.state.url === 'u1' && t.q.waiting().length === 2);
  t.pass(1000); assert.equal(t.sent.filter(m => m.action === 'job-start').length, 1);
  t.q.resume(); assert.equal(t.job().url, 'u1');
});

test('a slow-down request waits two minutes, then ten, then pauses', async () => {
  const t = await setup();
  t.q.add([c(1)]);
  const count = () => t.sent.filter(m => m.action === 'job-start').length;
  t.reply('limited'); t.pass(60); assert.equal(count(), 1); t.pass(61); assert.equal(count(), 2);
  t.reply('limited'); t.pass(599); assert.equal(count(), 2); t.pass(2); assert.equal(count(), 3);
  t.reply('limited'); assert.ok(t.q.state.paused);
});

test('a broken page is tried twice, and three failures in a row pause', async () => {
  const t = await setup();
  t.q.add([1, 2, 3, 4].map(n => c(n)));
  t.reply('failed', { text: 'Slow', again: true }); t.pass(9);
  assert.deepEqual([t.job().url, t.job().keepGaps], ['u1', true]);
  for (let i = 0; i < 3; i++) { t.reply('failed', { text: 'No pages' }); t.pass(9); }
  assert.ok(t.q.state.paused);
  assert.deepEqual(t.q.state.entries.map(e => e.state), ['failed', 'failed', 'failed', 'waiting']);
  t.q.retry(); assert.equal(t.q.waiting().length, 4);
});

test('following links stops at the count and passes over saved chapters', async () => {
  const t = await setup(null, ['u2']);
  t.q.add([c(1, { follow: 3 })]);
  assert.equal(t.job().find, 'next');
  t.reply('ready', { saved: true, next: 'u2' }); t.pass(9);
  assert.deepEqual([t.job().url, t.job().save], ['u2', false]);
  t.reply('ready', { saved: false, next: 'u3' }); t.pass(9);
  assert.equal(t.job().url, 'u3');
  t.reply('ready', { saved: true, next: 'u4' }); t.pass(9);
  assert.equal(t.job().url, 'u3'); assert.equal(t.q.state.entries.length, 0);
});

test('the list survives a restart, and quiet additions respect a pause', async () => {
  const first = await setup();
  first.q.add([c(1), c(2)]);
  const t = await setup(first.disk);
  t.q.start();
  assert.equal(t.job(), undefined); t.pass(6); assert.equal(t.job().url, 'u1');
  t.q.pause();
  assert.equal(t.sent.at(-2).action === 'job-stop' || t.sent.some(m => m.action === 'job-stop'), true);
  t.q.add([c(3)], { quiet: true }); assert.ok(t.q.state.paused);
  t.q.add([c(4)]); assert.ok(!t.q.state.paused);
  t.q.done({ id: 'old', outcome: 'ready' }); assert.equal(t.q.waiting().length, 4, 'an answer from a stopped job counted');
});

test('scans answer, wait for Wi-Fi, and removing the current chapter moves on', async () => {
  const t = await setup();
  t.q.scan('s'); t.reply('ready', { result: { state: 'ready', chapters: [1] } });
  assert.deepEqual(t.scans, [['s', { state: 'ready', chapters: [1] }]]);
  t.pass(3); t.q.add([c(1), c(2)]);
  t.reply('metered'); assert.equal(t.q.state.note, 'Waiting for Wi-Fi.');
  t.pass(61); t.q.remove([t.q.state.entries[0].id]);
  assert.equal(t.job().url, 'u2');
});
