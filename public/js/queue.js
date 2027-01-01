// Decides what is downloaded, when, and what happens after a failure. The app around the page only
// opens one address at a time and reports back, so Windows and Android behave the same.
// Everything outside is passed in, which lets tests/queue.test.js run it with a pretend clock.

const MAX = 3000;
const REFUSED = 'The website refused the page or wants to check who is visiting. Open it in a tab, sign in or finish the check yourself, then resume.';
const clip = (value, max) => String(value ?? '').trim().slice(0, max);

export function createQueue({ send, read, write, changed, notify, isSaved, same, found, wifiOnly = () => false, now = Date.now, random = Math.random, newId }) {
  const state = { entries: [], paused: false, reason: '', url: '', note: '', saved: 0 };
  let running = null, nextAt = 0, failures = 0, limited = 0, offline = 0, announced = false, active = false;
  const scans = [];

  const find = url => state.entries.find(e => same(e.url) === same(url));
  const waiting = () => state.entries.filter(e => e.state !== 'failed');

  function entry(item) {
    return {
      id: newId(), url: item.url, label: clip(item.label || item.url, 200), series: clip(item.series, 100), number: item.number ?? null,
      titleId: clip(item.titleId, 80), follow: Math.max(0, Math.min(500, Math.round(Number(item.follow)) || 0)), state: 'waiting', detail: '', attempts: 0
    };
  }
  function keep() {
    write({ paused: state.paused, reason: state.reason, url: state.url, entries: state.entries.map(({ url, label, series, number, titleId, follow, state: s, detail }) => ({ url, label, series, number, titleId, follow, failed: s === 'failed', detail: s === 'failed' ? detail : '' })) });
  }
  function update() {
    keep();
    // The app shows this in a notification on Android and keeps the computer awake on Windows.
    const left = waiting().length, busy = !state.paused && (left > 0 || !!running);
    if (busy || active) send('queue-status', { active: busy, left, saved: state.saved, text: running?.entry ? `${running.entry.series} ${running.entry.label}`.trim() : state.note });
    active = busy;
    changed();
  }
  function later(seconds) {
    nextAt = now() + seconds * 1000;
    send('wake', { ms: seconds * 1000 + 20 });
  }
  function pause(reason = '', url = '') {
    stop();
    Object.assign(state, { paused: true, reason, url, note: '' });
    if (reason) notify(`Downloads paused. ${reason}`);
    update();
  }
  function resume() {
    Object.assign(state, { paused: false, reason: '', url: '', note: '' });
    failures = limited = offline = nextAt = 0;
    update();
    step();
  }
  /** Drops the page that is being worked on. Its entry goes back to the list. */
  function stop() {
    if (!running) return;
    send('job-stop', { id: running.id });
    if (running.entry) Object.assign(running.entry, { state: 'waiting', detail: '' });
    else scans.unshift(running.scan);
    running = null;
  }
  function add(items, { quiet = false } = {}) {
    if (!waiting().length && !running) { state.saved = 0; announced = false; }
    let added = 0;
    for (const item of items) {
      if (state.entries.length >= MAX) break;
      const old = find(item.url);
      if (old) {
        // Asking again for a chapter that failed gives it another try.
        if (old.state === 'failed') { Object.assign(old, { state: 'waiting', detail: '', attempts: 0 }); added++; }
        continue;
      }
      if (!item.follow && isSaved(item.url)) continue;
      state.entries.push(entry(item));
      added++;
    }
    // New chapters of a followed series must not restart a queue that was paused on purpose.
    if (added && !quiet) resume(); else { update(); step(); }
    return added;
  }
  function remove(ids) {
    const gone = new Set(ids);
    if (running?.entry && gone.has(running.entry.id)) stop();
    state.entries = state.entries.filter(e => !gone.has(e.id));
    update();
    step();
  }
  function retry() {
    for (const e of state.entries) if (e.state === 'failed') Object.assign(e, { state: 'waiting', detail: '', attempts: 0 });
    resume();
  }
  function scan(url) {
    if (!scans.includes(url) && running?.scan !== url) scans.push(url);
    step();
  }

  function step() {
    if (running || state.paused) return;
    const e = state.entries.find(x => x.state === 'waiting');
    if (!e && !scans.length) {
      if (state.saved && !announced) {
        announced = true;
        const failed = state.entries.length;
        notify(`Downloads finished. Chapters saved: ${state.saved}.${failed ? ` Not saved: ${failed}.` : ''}`);
      }
      return;
    }
    const wait = nextAt - now();
    if (wait > 0) return void send('wake', { ms: wait + 20 });
    if (scans.length) {
      running = { id: newId(), scan: scans.shift() };
      send('job-start', { id: running.id, url: running.scan, find: 'all', save: false, wifiOnly: wifiOnly() });
      return;
    }
    running = { id: newId(), entry: e };
    Object.assign(e, { state: 'saving', detail: 'Opening the chapter', attempts: e.attempts + 1 });
    state.note = '';
    send('job-start', {
      id: running.id, url: e.url, series: e.series, number: e.number, titleId: e.titleId, wifiOnly: wifiOnly(),
      find: e.follow > 0 ? 'next' : '',
      // A chapter that is already here is only opened to find the one after it.
      save: !(e.follow > 0 && isSaved(e.url)), keepGaps: e.attempts > 1, minPages: 3
    });
    update();
  }

  function putBack(seconds, note) {
    Object.assign(running.entry, { state: 'waiting', detail: '', attempts: 0 });
    running = null;
    state.note = note;
    update();
    later(seconds);
  }
  function addFollowing(e, next) {
    if (!next || e.follow <= 1 || find(next)) return;
    state.entries.unshift(entry({ url: next, label: 'Next chapter', series: e.series, titleId: e.titleId, follow: e.follow - 1 }));
  }

  function done(message) {
    if (!running || message.id !== running.id) return;
    const { entry: e, scan: url } = running, outcome = message.outcome;
    if (!e) {
      running = null;
      found(url, outcome === 'ready' ? message.result : { state: outcome === 'metered' ? 'metered' : 'failed', chapters: [] });
      later(2);
      return update();
    }
    if (outcome === 'refused') return pause(REFUSED, e.url);
    if (outcome === 'space') return pause('Less than 1 GB is free. Make some room, then resume.');
    if (outcome === 'metered') return putBack(60, 'Waiting for Wi-Fi.');
    if (outcome === 'limited') {
      if (++limited >= 3) return pause('The website keeps asking for fewer requests. Try again later.', e.url);
      return limited === 2 ? putBack(600, 'The website asked to slow down. Trying again in ten minutes.') : putBack(120, 'The website asked to slow down. Trying again in two minutes.');
    }
    if (outcome === 'offline') {
      if (++offline >= 20) return pause('The website could not be reached. Check the connection, then resume.', e.url);
      return putBack(30, 'The website could not be reached. Trying again every 30 seconds.');
    }
    limited = offline = 0;
    running = null;
    if (outcome === 'ready') {
      state.entries = state.entries.filter(x => x !== e);
      if (message.saved) state.saved++;
      failures = 0;
      addFollowing(e, message.next);
    } else if (message.again && e.attempts < 2) {
      Object.assign(e, { state: 'waiting', detail: clip(message.text, 300) });
    } else {
      Object.assign(e, { state: 'failed', detail: clip(message.text, 300) || 'The chapter could not be saved.' });
      addFollowing(e, message.next);
      if (++failures >= 3) { failures = 0; return pause(`Three chapters in a row could not be saved. ${e.detail}`, e.url); }
    }
    later(4 + Math.floor(random() * 3));
    update();
    if (!waiting().length) step();
  }
  function progress(message) {
    if (!running?.entry || message.id !== running.id) return null;
    running.entry.detail = clip(message.text, 200);
    return running.entry;
  }
  function start() {
    const old = read();
    if (old && Array.isArray(old.entries)) {
      state.entries = old.entries.filter(e => e && e.url).slice(0, MAX).map(e => ({ ...entry(e), state: e.failed ? 'failed' : 'waiting', detail: e.failed ? clip(e.detail, 300) : '' }));
      Object.assign(state, { paused: !!old.paused, reason: clip(old.reason, 400), url: clip(old.url, 2000) });
    }
    update();
    // Gives the app a moment to open before the rest carries on.
    if (waiting().length) later(5);
  }
  return { state, add, remove, retry, pause, resume, scan, step, done, progress, start, waiting };
}
