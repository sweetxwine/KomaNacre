// Runs inside a website tab as (script)(options). It lists the chapters of the series the page is
// about, oldest first, and finds the link to the next chapter. It reads ordinary links only, and
// marks chapters the website shows as locked so that they are left alone.
// Options: { nextOnly: true } skips the list and only looks for the next chapter.
(options => {
  const job = window.__komaChapters = { state: 'working', found: 0 };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const marker = '(?:chapter|chap|ch|episode|ep)';
  const inAddress = new RegExp(`(?:^|[^a-z])${marker}[-_/]?(\\d+(?:[.\\-_]\\d{1,2})?)(?![0-9a-z])`, 'i');
  const inText = new RegExp(`\\b${marker}\\.?\\s*[#:\\-]?\\s*(\\d+(?:\\.\\d+)?)`, 'i');
  const chapterParam = /^(?:ep|episode|ch|chapter)[_-]?(?:no|id|num|number)?$/i;
  const special = /\b(?:prologue|epilogue|one-?shot|side story|special|extra|bonus|afterword|finale?)\b/i;
  const lockedText = /\b(?:locked|unlock|coins?|fast ?pass|daily pass|premium|subscribers?|app[- ]only|early access)\b/i;
  const lockedClass = /(?:^|[-_\s])(?:lock|locked|premium|coin|coins)(?:[-_\s]|$)/i;
  const tidy = text => String(text || '').replace(/\s+/g, ' ').trim();

  function address(value, base) {
    try {
      const u = new URL(value, base);
      u.hash = '';
      return /^https?:$/.test(u.protocol) && u.origin === location.origin && u.href.length < 2000 ? u : null;
    } catch { return null; }
  }
  const paramOf = u => [...u.searchParams.keys()].find(k => chapterParam.test(k));
  function numberOf(text, u) {
    const match = tidy(text).match(inText) || tidy(text).match(/(?:^|\s)#(\d+(?:\.\d+)?)\b/);
    if (match) return Number(match[1]);
    const param = paramOf(u), value = param && u.searchParams.get(param);
    if (value && /^\d+(\.\d+)?$/.test(value)) return Number(value);
    const path = u.pathname.match(inAddress);
    return path ? Number(path[1].replace(/[-_]/, '.')) : null;
  }
  // Chapters of one series share this key: the part of the address in front of the chapter.
  function keyOf(u, text) {
    if (paramOf(u)) return 'q:' + [...u.searchParams].filter(([k, v]) => !chapterParam.test(k) && /^\d+$/.test(v) && !/^(?:page|p)$/i.test(k)).map(p => p.join('=')).sort().join('&');
    const match = u.pathname.match(inAddress);
    if (match) return 'p:' + u.pathname.slice(0, match.index + (/^[a-z]/i.test(match[0]) ? 0 : 1));
    return inText.test(tidy(text)) ? 'd:' + u.pathname.replace(/[0-9a-f]{8,}[0-9a-f-]*|\d+/gi, '*') : '';
  }
  function belongs(key, page) {
    const value = key.slice(2);
    if (key[0] === 'q') return value !== '' && value.split('&').every(p => page.search.slice(1).split('&').includes(p));
    if (key[0] !== 'p') return false;
    const slug = value.split('/').filter(Boolean).pop()?.replace(/[-_]+$/, '') || '';
    return slug.length > 2 && page.pathname.toLowerCase().split('/').some(part => part === slug.toLowerCase() || part.startsWith(slug.toLowerCase() + '-'));
  }
  function links(doc, base) {
    const list = [];
    for (const a of doc.querySelectorAll('a[href], option[value]')) {
      const raw = a.getAttribute(a.tagName === 'A' ? 'href' : 'value').trim();
      if (!raw || raw[0] === '#' || (a.tagName === 'OPTION' && !/^(?:https?:|\/)/.test(raw))) continue;
      const u = address(raw, base);
      if (!u) continue;
      const row = a.closest('li, tr') || a.parentElement || a;
      const text = tidy(a.textContent) || tidy(a.getAttribute('title') || a.getAttribute('aria-label'));
      const rowText = tidy(row.textContent);
      const locked = rowText.length < 300 && (lockedText.test(rowText) || [row, ...row.querySelectorAll('[class]')].some(e => lockedClass.test(e.getAttribute('class') || '')));
      list.push({ u, text, locked, key: keyOf(u, text) });
    }
    return list;
  }
  function seriesKey(list, page) {
    const counts = new Map();
    for (const l of list) if (l.key) counts.set(l.key, (counts.get(l.key) || new Set()).add(l.u.href));
    const all = [...counts].map(([key, urls]) => ({ key, size: urls.size, own: belongs(key, page) }));
    const own = all.filter(g => g.own).sort((a, b) => b.size - a.size)[0];
    if (own) return own.key;
    // Without a link to the page's own address, only a page that is mostly one series counts.
    // A home page lists a few chapters of many series, and none of them was asked for.
    const best = all.sort((a, b) => b.size - a.size)[0];
    return best && best.size >= 3 && best.size >= all.reduce((n, g) => n + g.size, 0) / 2 ? best.key : '';
  }
  function gather(list, key, into) {
    const before = into.size;
    for (const l of list) {
      const extra = key[0] === 'p' && key.endsWith('/') && l.u.pathname.startsWith(key.slice(2)) && l.u.pathname.length > key.length - 2 && special.test(l.text);
      if (l.key !== key && !extra) continue;
      const number = numberOf(l.text, l.u), old = into.get(l.u.href);
      // Buttons such as "Read first" come before the list, so the later and better label wins.
      // A chapter that an earlier list page already placed stays where it is.
      const named = inText.test(l.text) || special.test(l.text);
      if (old && (!old.named || (named && old.from === list))) into.delete(l.u.href);
      into.set(l.u.href, { url: l.u.href, label: (named || !old ? l.text : old.label).slice(0, 120), number, locked: l.locked || !!old?.locked, named: named || !!old?.named, from: old && old.named ? old.from : list });
    }
    return into.size - before;
  }
  function inOrder(map) {
    const list = [...map.values()], numbers = list.map(c => c.number).filter(n => n !== null);
    if (numbers.length === list.length && new Set(numbers).size === numbers.length) return list.sort((a, b) => a.number - b.number);
    let falling = 0;
    for (let i = 1; i < numbers.length; i++) falling += Math.sign(numbers[i - 1] - numbers[i]);
    return falling > 0 ? list.reverse() : list;
  }
  async function read(u) {
    const reply = await fetch(u.href, { credentials: 'same-origin' });
    if (!reply.ok || !/html/.test(reply.headers.get('content-type') || '')) return null;
    const final = address(reply.url || u.href, u.href);
    return final && { doc: new DOMParser().parseFromString(await reply.text(), 'text/html'), page: final };
  }
  // Some websites split the list: ?page=2 or /page/2. Reads on until a page brings nothing new.
  function pageAddress(list, page) {
    const bare = page.pathname.replace(/\/page\/\d+\/?$/, '/');
    for (const { u } of list) {
      const param = ['page', 'p', 'pg'].find(k => /^\d+$/.test(u.searchParams.get(k) || ''));
      if (param && u.pathname === page.pathname && !paramOf(u)) return n => { const next = new URL(u); next.searchParams.set(param, n); return next; };
      const match = u.pathname.match(/^(.*)\/page\/\d+(\/?)$/);
      if (match && match[1] + '/' === bare.replace(/\/?$/, '/')) return n => new URL(`${match[1]}/page/${n}${match[2]}${u.search}`, u);
    }
    return null;
  }
  async function readPages(list, page, key, into) {
    const at = pageAddress(list, page);
    if (!at) return true;
    for (let n = 1; n <= 100; n++) {
      // An address without a page number is page 1. Reading it again would upset the order.
      if (at(n).href === page.href || (n === 1 && !/[?&](?:page|p|pg)=\d|\/page\/\d/.test(page.href))) continue;
      await sleep(300);
      let next = null;
      try { next = await read(at(n)); } catch { }
      if (!next) return false;
      if (!gather(links(next.doc, next.page), key, into) && n > 1) return true;
      job.found = into.size;
    }
    return false;
  }
  // "Show all chapters" and "Load more" buttons. Real links are never pressed.
  async function expand() {
    const wanted = /^(?:show|view|load|see)\s+(?:all|more)(?:\s+(?:chapters?|episodes?))?$/i;
    for (let i = 0; i < 40; i++) {
      const button = [...document.querySelectorAll('button, [role=button], a:not([href]), a[href^="#"], a[href^="javascript:"]')]
        .find(b => wanted.test(tidy(b.textContent)) && b.getClientRects().length && !b.disabled &&
          (/chapter|episode/i.test(b.textContent) || [b.parentElement, b.parentElement?.parentElement].some(p => p && p !== document.body && links(p, location.href).filter(l => l.key).length > 2)));
      if (!button) return;
      const before = document.links.length;
      button.click();
      for (let wait = 0; wait < 20 && document.links.length === before; wait++) await sleep(150);
      if (document.links.length === before) return;
      await sleep(250);
    }
  }
  function nextChapter(page, key, number) {
    const anchors = [...document.querySelectorAll('link[rel~=next][href], a[rel~=next][href]'), ...[...document.querySelectorAll('a[href]')].filter(a => {
      const text = tidy(a.textContent);
      return /^(?:next(?: (?:chapter|chap|ch|episode|ep))?\.?)?\s*[»›→>]*$/i.test(text) && text ||
        /^next (?:chapter|episode)/i.test(tidy(a.getAttribute('title') || a.getAttribute('aria-label'))) || /(?:^|[-_\s])next(?:[-_](?:chapter|chap|ch|episode|ep|post))?(?:[-_\s]|$)/i.test(a.className);
    })];
    for (const a of anchors) {
      if (a.getAttribute('href').trim()[0] === '#') continue;
      const u = address(a.getAttribute('href'), location.href);
      if (!u || u.href === page.href) continue;
      const other = numberOf(a.textContent, u);
      if (number !== null && other !== null ? other > number : keyOf(u, '') === key && key) return u.href;
    }
    return '';
  }
  const heading = doc => {
    const h1 = tidy(doc.querySelector('h1')?.textContent);
    const og = [...doc.querySelectorAll('meta')].find(m => m.getAttribute('property') === 'og:title')?.getAttribute('content');
    return (h1 && h1.length <= 100 ? h1 : tidy(og) || tidy(doc.title)).slice(0, 200);
  };

  (async () => {
    const page = address(location.href, location.href);
    const title = tidy(document.title), ownNumber = numberOf(title, page);
    const ownKey = keyOf(page, title), isChapter = ownNumber !== null && !!ownKey;
    const next = isChapter ? nextChapter(page, ownKey, ownNumber) : '';
    const result = { state: 'ready', address: page.href, list: isChapter ? '' : page.href, title: isChapter ? title.slice(0, 200) : heading(document), isChapter, number: ownNumber, next, complete: true, chapters: [] };
    if (!options?.nextOnly) {
      if (!isChapter) await expand();
      let list = links(document, location.href), found = new Map();
      let key = isChapter && ownKey[0] !== 'd' ? ownKey : seriesKey(list, page);
      if (key) gather(list, key, found);
      job.found = found.size;
      if (!isChapter && key) result.complete = await readPages(list, page, key, found);
      if (isChapter) {
        // The series page normally holds the whole list. Its link is in the breadcrumb.
        const name = title.replace(new RegExp(`[\\s\\-|:–—,]*\\b${marker}\\b.*$`, 'i'), '').toLowerCase();
        const up = new Map();
        for (const l of list) {
          const path = l.u.pathname.replace(/\/?$/, '/'), own = page.pathname;
          const above = path.length > 1 && own.startsWith(path) && own !== l.u.pathname;
          const sameQuery = key[0] === 'q' && !paramOf(l.u) && belongs(key, l.u);
          const named = name.length > 2 && l.text.toLowerCase() === name && l.key !== key;
          if (above || sameQuery || named) up.set(l.u.href, { u: l.u, rank: (sameQuery || named ? 1000 : 0) + path.length });
        }
        for (const { u } of [...up.values()].sort((a, b) => b.rank - a.rank).slice(0, 3)) {
          let above = null;
          try { above = await read(u); } catch { }
          if (!above) continue;
          const aboveList = links(above.doc, above.page), aboveKey = /^[pq]/.test(key) ? key : seriesKey(aboveList, above.page), more = new Map();
          if (!aboveKey) continue;
          gather(aboveList, aboveKey, more);
          const complete = await readPages(aboveList, above.page, aboveKey, more);
          if (more.size < 2 || more.size < found.size) continue;
          Object.assign(result, { list: above.page.href, title: heading(above.doc), complete });
          found = more;
          break;
        }
        if (!found.has(page.href) && found.size) found.set(page.href, { url: page.href, label: title.slice(0, 120), number: ownNumber, locked: false });
      }
      result.chapters = inOrder(found).slice(0, 3000).map(({ url, label, number, locked }) => ({ url, label, number, locked }));
    }
    job.result = result;
    job.state = 'finished';
  })().catch(() => { job.result = { state: 'failed', chapters: [], next: '' }; job.state = 'finished'; });
  return true;
})
