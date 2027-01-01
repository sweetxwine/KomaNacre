// Runs inside a reader tab when the person chooses "Save offline". It lists the chapter images
// that the page itself shows, in reading order, and waits for the browser to load them. It never
// reads canvases or blob images: a site that draws pages that way has chosen to protect them.
(() => {
  const job = window.__komaOffline = { state: 'working', done: 0, total: 0 };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const lazyNames = ['data-src', 'data-url', 'data-original', 'data-lazy-src', 'data-lazy'];
  const http = value => {
    try {
      const u = new URL(value, location.href);
      u.hash = '';
      return /^https?:$/.test(u.protocol) && u.href.length < 3000 ? u.href : '';
    } catch { return ''; }
  };
  const isPage = img => img.naturalWidth >= 400 && img.naturalHeight >= 120 && img.naturalWidth / img.naturalHeight < 4;
  const area = img => img.naturalWidth * img.naturalHeight;
  const settled = img => img.complete || !img.src;

  // The tightest element that still holds at least 80% of the page-sized image area.
  // This leaves out banners, covers of other series and site furniture around the chapter.
  function chapterRoot(images) {
    const total = images.reduce((n, i) => n + area(i), 0);
    let root = document.body;
    for (;;) {
      const next = Array.from(root.children).find(child => {
        const inside = images.filter(i => child.contains(i));
        return inside.length && inside.reduce((n, i) => n + area(i), 0) >= total * 0.8;
      });
      if (!next || next.tagName === 'IMG' || next.tagName === 'PICTURE') return root;
      root = next;
    }
  }
  async function load(images) {
    job.total = images.length;
    for (const img of images) {
      img.loading = 'eager';
      const lazy = lazyNames.map(n => img.getAttribute(n)).map(v => v && http(v.trim())).find(Boolean);
      if (lazy && !isPage(img) && http(img.currentSrc || img.src) !== lazy) img.src = lazy;
    }
    let last = -1, lastChange = Date.now();
    for (let i = 0; i < images.length; i++) {
      if (!document.hidden && i % 2 === 0 && images[i].isConnected) { images[i].scrollIntoView({ block: 'center', behavior: 'instant' }); await sleep(40); }
      job.done = images.filter(settled).length;
    }
    while (Date.now() - lastChange < 15000) {
      const done = job.done = images.filter(settled).length;
      if (done === images.length) break;
      if (done !== last) { last = done; lastChange = Date.now(); }
      await sleep(150);
    }
  }
  const meta = name => Array.from(document.querySelectorAll('meta'))
    .find(m => (m.getAttribute('property') || m.getAttribute('name') || '').toLowerCase() === name)?.getAttribute('content')?.trim() || '';

  (async () => {
    const root = document.scrollingElement || document.documentElement;
    const top = root.scrollTop, left = root.scrollLeft;
    const tried = new Set();
    // A second pass picks up readers that only add images while you scroll. It is limited so
    // that an endless feed cannot pull the next chapters into this one.
    for (let pass = 0; pass < 2; pass++) {
      const fresh = Array.from(document.images).filter(i => !tried.has(i)).slice(0, 600);
      fresh.forEach(i => tried.add(i));
      await load(fresh);
      if (Array.from(document.images).filter(isPage).length > 2 || document.hidden) break;
      for (let i = 0; i < 40 && root.scrollTop + innerHeight < root.scrollHeight - 4; i++) { root.scrollBy(0, innerHeight * 0.9); await sleep(150); }
    }
    root.scrollTop = top; root.scrollLeft = left;
    const large = Array.from(document.images).filter(isPage);
    const readable = large.filter(i => http(i.currentSrc || i.src));
    const seen = new Set(), pages = [];
    if (readable.length) {
      const holder = chapterRoot(readable);
      for (const img of readable) {
        const url = http(img.currentSrc || img.src);
        if (!holder.contains(img) || seen.has(url)) continue;
        seen.add(url);
        pages.push({ url, width: img.naturalWidth, height: img.naturalHeight });
      }
    }
    const drawn = large.length > readable.length ||
      Array.from(document.querySelectorAll('canvas')).some(c => c.width >= 400 && c.height >= 400);
    const shielded = drawn && pages.length < 3;
    job.result = {
      state: pages.length && !shielded ? 'ready' : 'failed',
      reason: shielded ? 'protected' : pages.length ? '' : 'none',
      address: location.href,
      title: (meta('og:title') || document.title || location.hostname).slice(0, 200),
      pages: shielded ? [] : pages.slice(0, 500)
    };
    job.state = 'finished';
  })().catch(() => { job.result = { state: 'failed', reason: 'error', pages: [] }; job.state = 'finished'; });
  return true;
})()
