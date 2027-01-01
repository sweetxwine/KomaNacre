"""Runs the library and the page collector in Chrome with a stand-in for the Windows host.

Needs Python, Playwright and Pillow. Usage: python tests/browser_check.py [screenshot-folder]
"""
import base64, http.server, io, json, mimetypes, pathlib, re, sys, tempfile, threading, uuid
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
APP, OFFLINE = 'https://app.komanacre.example', 'https://offline.komanacre.example'
SITE, CDN = 'http://127.0.0.1:8123', 'http://localhost:8124'
store = pathlib.Path(tempfile.mkdtemp())
requests = []

def picture(n, w=800, h=1200):
    image = Image.new('RGB', (w, h), ((40 + n * 37) % 200, (70 + n * 61) % 200, (110 + n * 23) % 200))
    draw = ImageDraw.Draw(image)
    if h < 100: out = io.BytesIO(); image.save(out, 'JPEG'); return out.getvalue()
    draw.polygon([(0, 0), (w, 0), (w, h * .4), (0, h * .55)], fill=(235, 235, 240))
    draw.rectangle([30, h * .62, w - 30, h - 30], outline=(255, 255, 255), width=8)
    draw.text((60, h * .7), f'page {n}', fill=(255, 255, 255), font_size=90)
    out = io.BytesIO(); image.save(out, 'JPEG', quality=80); return out.getvalue()

def img(n, lazy=False, size=''):
    address = f'{CDN}/p{n}{size}.jpg'
    return f'<img src="{CDN}/blank{size}.jpg" data-url="{address}">' if lazy else f'<img loading="lazy" src="{address}">'

pages = {
    # Lazy strip, with a banner, a sidebar of covers and a small icon that must be left out.
    '/glass/chapter-3': '<title>Glass Garden - Chapter 3 | Site</title><header><img src="%s/p90-banner.jpg"></header><div id="wrap"><div class="strip">%s</div></div><aside>%s</aside>'
        % (CDN, ''.join(f'<div>{img(i, True)}</div>' for i in range(1, 25)), ''.join(img(i, size='-cover') for i in range(91, 95))),
    '/glass/chapter-4': '<title>Glass Garden - Chapter 4 | Site</title><main>%s</main>' % ''.join(img(i) for i in range(30, 42)),
    # Images are only added while scrolling.
    '/tide/chapter-1': '<title>Golden Tide Chapter 1</title><main></main><div style="height:1500px"></div><script>let n=50;addEventListener("scroll",()=>{if(n<58){const i=new Image();i.src="%s/p"+n+++".jpg";document.querySelector("main").append(i)}})</script>' % CDN,
    # Pages drawn on a canvas, and pages shown from blobs, are protected.
    '/canvas': '<title>Shielded Chapter 1</title><canvas width=900 height=1300></canvas>',
    '/blob': '<title>Shielded Chapter 2</title><script>onload=()=>{const c=document.createElement("canvas");c.width=800;c.height=1200;c.toBlob(b=>{for(let i=0;i<4;i++){const m=new Image();m.src=URL.createObjectURL(b);document.body.append(m)}})}</script>',
    '/home': '<title>Site home</title>' + ''.join(img(i, size='-cover') for i in range(60, 70)),
}

# Series pages. The list is split over pages, sits beside other series, and has a locked chapter.
def row(n, extra=''): return f'<li class="item{" is-locked" if extra else ""}"><a href="/manga/glass/chapter-{n}/">Chapter {n}</a> <span>{extra or "2 days ago"}</span></li>'
beside = '<aside>' + ''.join(f'<a href="/manga/other-{i}/chapter-{i}/">Chapter {i}</a>' for i in range(1, 9)) + '</aside>'
def listing(rows, n): return f'<title>Glass Garden | Site</title><h1>Glass Garden</h1><a href="/manga/glass/chapter-1/">Read first</a><ul>{"".join(rows)}</ul><a href="/manga/glass/?page=2">2</a>{beside}'
pages.update({
    '/manga/glass/': listing([row(25, 'Unlock with 3 coins')] + [row(n) for n in range(24, 12, -1)], 1),
    '/manga/glass/?page=1': listing([row(25, 'Unlock with 3 coins')] + [row(n) for n in range(24, 12, -1)], 1),
    '/manga/glass/?page=2': listing([row(n) for n in range(12, 0, -1)] + ['<li><a href="/manga/glass/prologue/">Prologue</a></li>'], 2),
    '/manga/glass/?page=3': listing([row(n) for n in range(12, 0, -1)], 2),
    '/manga/glass/chapter-5/': '<title>Glass Garden - Chapter 5 | Site</title><nav><a href="/">Home</a><a href="/manga/glass/">Glass Garden</a></nav><a class="prev" href="/manga/glass/chapter-4/">Prev</a><a class="next" href="/manga/glass/chapter-6/">Next</a>' + beside,
    '/solo-chapter-7/': '<title>Solo Chapter 7</title><a href="/solo-chapter-6/">Previous</a><a href="/solo-chapter-8/">Next Chapter</a><a href="/other-chapter-9/">Next</a>',
    '/latest/': '<title>Latest</title>' + beside,
    '/more/echo/': '<title>Echo</title><h1>Echo</h1><div id="l"><a href="/more/echo/ep-3">Ep. 3</a><a href="/more/echo/ep-4">Ep. 4</a><a href="/more/echo/ep-5">Ep. 5</a></div><button onclick="for(const n of [1,2])l.insertAdjacentHTML(\'beforeend\',`<a href=/more/echo/ep-${n}>Ep. ${n}</a>`);this.remove()">Show all episodes</button>',
    '/toon/list?title_no=95': '<title>Tower</title><h1>Tower</h1>' + ''.join(f'<li><a href="/toon/s{1 + (i > 3)}-ep/viewer?title_no=95&episode_no={i}">(S{1 + (i > 3)}) Ep. {i if i < 4 else i - 3}</a></li>' for i in range(6, 0, -1)) + '<li><a href="/toon/x/viewer?title_no=7&episode_no=1">Ep. 1</a></li>',
})

FEED = '<rss><channel><item><guid>1</guid><title>Echo 1</title><link>https://feed.example/1</link></item></channel></rss>'

class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args): pass
    def do_GET(self):
        requests.append(self.path)
        if self.path.endswith('.jpg'):
            n = int(re.sub(r'\D', '', self.path) or 0)
            size = (200, 280) if 'cover' in self.path else (1200, 200) if 'banner' in self.path else (20, 20) if 'blank' in self.path else (800, 1200)
            body, kind = picture(n, *size), 'image/jpeg'
        else:
            body, kind = ('<!doctype html><meta charset=utf-8>' + pages.get(self.path, '')).encode(), 'text/html'
        self.send_response(200); self.send_header('Content-Type', kind); self.send_header('Cache-Control', 'no-store'); self.end_headers()
        try: self.wfile.write(body)
        except ConnectionError: pass  # the page moved on before the image arrived

for port in (8123, 8124):
    threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever, daemon=True).start()

def collect(page, path):
    """The same steps as native/offline.ps1."""
    page.goto(SITE + path)
    if path == '/blob': page.wait_for_function('document.images.length === 4')
    page.evaluate((ROOT / 'page/collect-pages.js').read_text())
    page.wait_for_function('window.__komaOffline.state === "finished"', timeout=60000)
    return page.evaluate('window.__komaOffline.result')

def find(page, path, options='{}'):
    page.goto(SITE + path)
    page.evaluate('(' + (ROOT / 'page/find-chapters.js').read_text() + f')({options})')
    page.wait_for_function('window.__komaChapters.state === "finished"', timeout=60000)
    return page.evaluate('window.__komaChapters.result')

def save_chapter(page, path, **extra):
    result = collect(page, path)
    assert result['state'] == 'ready', result
    before = len(requests)
    cdp = page.context.new_cdp_session(page)
    cdp.send('Page.enable')
    frame = cdp.send('Page.getFrameTree')['frameTree']['frame']['id']
    chapter_id = uuid.uuid4().hex
    (store / chapter_id).mkdir()
    saved = []
    for p in result['pages']:
        data = base64.b64decode(cdp.send('Page.getResourceContent', {'frameId': frame, 'url': p['url']})['content'])
        name = f'{len(saved) + 1:03}.jpg'
        (store / chapter_id / name).write_bytes(data)
        saved.append({'file': name, 'width': p['width'], 'height': p['height']})
    assert len(requests) == before, 'saving asked the website for images again'
    chapter = {'version': 1, 'id': chapter_id, 'title': result['title'], 'series': '', 'chapter': None, 'titleId': '', 'contextTitleId': '', 'site': '', 'url': SITE + path,
               'savedAt': 1798700000000 + len(list(store.iterdir())), 'bytes': sum(f.stat().st_size for f in (store / chapter_id).iterdir()), 'missing': 0, 'pages': saved, **extra}
    return chapter, [int(re.search(r'/p(\d+)', p['url'])[1]) for p in result['pages']]

def serve(route):
    url = route.request.url.split('?')[0]
    base, folder = (APP, ROOT / 'public') if url.startswith(APP) else (OFFLINE, store)
    file = folder / url[len(base) + 1:]
    if file.is_file(): route.fulfill(body=file.read_bytes(), content_type='text/javascript' if file.suffix == '.js' else mimetypes.guess_type(file.name)[0])
    else: route.fulfill(status=404)

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome')
    site = browser.new_page(viewport={'width': 1200, 'height': 800})
    three, order = save_chapter(site, '/glass/chapter-3'); assert order == list(range(1, 25)), order
    four, order = save_chapter(site, '/glass/chapter-4'); assert order == list(range(30, 42)), order
    tide, order = save_chapter(site, '/tide/chapter-1'); assert order == list(range(50, 58)), order
    assert collect(site, '/canvas')['reason'] == 'protected'
    assert collect(site, '/blob')['reason'] == 'protected'
    assert collect(site, '/home')['reason'] == 'none'
    listed = find(site, '/manga/glass/')
    numbers = [c['number'] for c in listed['chapters']]
    assert [n for n in numbers if n is not None] == list(range(1, 26)), numbers
    assert numbers[0] is None, 'the prologue belongs first'
    assert [c['number'] for c in listed['chapters'] if c['locked']] == [25], listed
    assert listed['title'] == 'Glass Garden' and listed['complete'] and not listed['isChapter']
    inside = find(site, '/manga/glass/chapter-5/')
    assert inside['list'] == SITE + '/manga/glass/' and len(inside['chapters']) == 26 and inside['next'].endswith('/chapter-6/'), inside
    solo = find(site, '/solo-chapter-7/', '{nextOnly:true}'); assert solo['next'].endswith('/solo-chapter-8/') and solo['number'] == 7, solo
    solo = find(site, '/solo-chapter-7/')
    assert find(site, '/latest/')['chapters'] == [], 'a page of many series was taken for one'
    assert [c['number'] for c in find(site, '/more/echo/')['chapters']] == [1, 2, 3, 4, 5]
    toon = find(site, '/toon/list?title_no=95')['chapters']
    assert [re.search(r'episode_no=(\d+)', c['url'])[1] for c in toon] == list('123456'), toon
    print('finder: split lists, chapter pages, locked chapters, seasons and next links behave')
    print('collector: lazy strip, scroll-loaded, protected and non-chapter pages behave')

    context = browser.new_context(viewport={'width': 1320, 'height': 820})
    context.route(re.compile(r'https://(app|offline)\.komanacre\.example/'), serve)
    sent, chapters = [], [three, four, tide]
    old_backup = {'version': 1, 'workspace': {
        'titles': [dict(id=f't{i}', title=t, chapter=c, total=n, status=s, collection=g, art=i, url=u, site='', updated=1798700000000 - i * 9e7) for i, (t, c, n, s, g, u) in enumerate([
            ('Glass Garden', 2, 24, 'reading', 'Fantasy', SITE + '/glass'), ('Midnight Courier', 18, 32, 'reading', 'Adventure', 'https://m.example/c'), ('Crimson Echo', 26, 40, 'reading', 'Drama', ''),
            ('The Lighthouse Keeper of Saltmarsh', 4, 0, 'reading', 'Drama', ''), ('Ashen Atlas', 0, 20, 'planned', 'Adventure', ''), ('Golden Tide', 12, 12, 'completed', 'Fantasy', '')])],
        'sites': [{'id': 'w', 'name': 'WEBTOON', 'url': 'https://www.webtoons.com/', 'color': '#1ca768'}], 'collections': ['Adventure', 'Fantasy', 'Drama'],
        'history': [{'id': 't0', 'chapter': 2, 'date': 1798700000000}]}, 'extras': {}, 'theme': None, 'palettes': None}
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

    def reply(message): page.evaluate('m => window.__host(m)', message)
    jobs = []
    def finish(outcome, **extra): reply({'type': 'job-done', 'id': jobs[-1]['id'], 'outcome': outcome, **extra})
    def host(raw):
        m = json.loads(raw); sent.append(m); a = m['action']
        if a == 'offline-list': return {'type': 'offline-list', 'chapters': chapters}
        if a == 'find-workspaces': return {'type': 'workspaces', 'items': [{'folder': 'KomaNacre-Graphics', 'date': 1798700000000, 'titles': 6}]}
        if a == 'load-workspace': return {'type': 'workspace-data', 'folder': 'KomaNacre-Graphics', 'backup': old_backup}
        if a == 'hello': return {'type': 'host', 'platform': 'windows', 'version': '3.0.0'}
        if a == 'job-start': jobs.append(m)
        if a == 'fetch-text': return {'type': 'fetch-result', 'id': m['id'], 'results': [{'url': u, 'text': '{"tag_name":"v9.1.0"}' if 'github' in u else FEED} for u in m['urls']]}
        if a == 'offline-delete-many': chapters[:] = [c for c in chapters if c['id'] not in m['ids']]; return {'type': 'offline-list', 'chapters': chapters}
        return None
    context.expose_function('__post', host)
    context.add_init_script('''if (location.hostname === 'app.komanacre.example') {
      const listeners = []; window.__host = data => listeners.forEach(l => l({ data }));
      window.chrome = { webview: { addEventListener: (n, l) => listeners.push(l), postMessage: async m => { const r = await window.__post(m); if (r) window.__host(r); } } }; }''')
    def shot(name):
        page.wait_for_timeout(250)
        if SHOTS: page.screenshot(path=str(SHOTS / f'{name}.png'))

    page.goto(APP + '/index.html')
    page.get_by_role('heading', name='Start your shelf').wait_for()
    shot('1-first-run')
    assert not any(m['action'] == 'backup-workspace' for m in sent), 'an empty library was backed up'
    page.get_by_role('button', name='Bring in my old library').click()
    page.get_by_role('button', name='KomaNacre-Graphics').click()
    page.get_by_text('6 titles restored').wait_for()
    shot('2-overview')

    page.get_by_role('button', name='Saved offline').first.click()
    shot('3-offline')
    assert page.locator('.series').count() == 2
    page.get_by_role('button', name='Read Chapter 3').click()
    stage = page.locator('.stage'); stage.wait_for()
    page.wait_for_function("document.querySelector('.stage img').naturalWidth === 800")
    stage.evaluate("s => { s.scrollTop = s.querySelector('[data-page=\"9\"]').offsetTop + 300 }"); page.wait_for_timeout(700)
    shot('4-reader'); assert page.locator('.read-count').inner_text() == '10 / 24'
    page.keyboard.press('Escape'); page.get_by_role('button', name='Read Chapter 3').click(); page.wait_for_timeout(300)
    assert page.locator('.read-count').inner_text() == '10 / 24', 'the place in the chapter was not kept'
    page.keyboard.press('End'); page.get_by_text('Glass Garden is now at chapter 3').wait_for(); shot('5-chapter-end')
    page.keyboard.press(']'); page.wait_for_timeout(200)
    assert 'Chapter 4' in page.locator('.read-title').inner_text()
    page.locator('[data-read-mode]').select_option('rtl'); stage.focus()
    page.keyboard.press('ArrowLeft'); page.keyboard.press('ArrowLeft'); assert page.locator('.read-count').inner_text() == '3 / 12'
    shot('6-paged'); page.keyboard.press('d'); assert page.locator('.leaf.two img').count() == 2 and page.locator('.read-count').inner_text() == '2-3 / 12'
    shot('6b-two'); page.keyboard.press('ArrowLeft'); assert page.locator('.read-count').inner_text() == '4-5 / 12'; page.keyboard.press('d'); page.keyboard.press('Escape')

    page.get_by_role('button', name='Delete Chapter 4').click(); page.get_by_role('button', name='Delete chapter', exact=True).click(); page.wait_for_timeout(200)
    assert len(chapters) == 2
    page.keyboard.press('Control+k'); page.keyboard.type('glass'); assert page.locator('.card').count() == 1
    assert page.evaluate("document.activeElement.value") == 'glass'
    page.locator('.card-open').click(); shot('7-details')
    page.get_by_role('button', name='One chapter forward').click(); page.get_by_text('Chapter 4 of 24').first.wait_for(); page.keyboard.press('Escape')
    reply({'type': 'bookmark-page', 'url': SITE + '/glass/chapter-5', 'site': '', 'title': 't1', 'metadata': {'url': SITE + '/glass/chapter-5', 'title': 'Glass Garden Chapter 5'}})
    assert page.locator('[name=title]').input_value() == 't0' and page.locator('[name=chapter]').input_value() == '5'
    page.get_by_role('button', name='Save bookmark').click(); page.get_by_text('Bookmark saved').wait_for()
    page.get_by_role('button', name='Add title').click(); page.locator('[name=title]').fill('<img src=x onerror=alert(1)>'); page.get_by_role('button', name='Save title').click()
    page.get_by_text('Title saved').wait_for()
    # Save all: the chooser, the queue, and a series that is kept up to date.
    reply({'type': 'chapters-found', 'source': 'tab', 'url': SITE + '/manga/glass/', 'title': '', 'site': '', 'result': listed})
    assert page.locator('.choose input:checked').count() == 24, 'chapter 3 is saved and 25 is locked'
    shot('11-choose')
    page.locator('[data-range=from]').fill('4'); page.locator('[data-range=to]').fill('9'); page.get_by_role('button', name='Save 6 chapters').wait_for()
    page.get_by_role('button', name='All not saved').click(); page.locator('[name=follow]').check()
    page.get_by_role('button', name='Save 24 chapters').click(); page.get_by_role('heading', name='Downloads').wait_for()
    entries = lambda: page.evaluate("JSON.parse(localStorage.getItem('komanacre.queue.v1')).entries")
    assert len(entries()) == 24 and all(e['titleId'] == 't0' and e['series'] == 'Glass Garden' for e in entries()), entries()
    assert jobs[-1]['save'] and jobs[-1]['url'].endswith('/prologue/'), jobs
    reply({'type': 'job-progress', 'id': jobs[-1]['id'], 'text': 'Saving page 7 of 40'}); page.get_by_text('Saving page 7 of 40').wait_for()
    shot('12-downloads'); finish('failed', text='The website no longer has this page.'); page.get_by_text('The website no longer has this page.').wait_for()
    page.wait_for_timeout([m for m in sent if m['action'] == 'wake'][-1]['ms']); reply({'type': 'wake'}); page.wait_for_timeout(100); assert jobs[-1]['url'].endswith('/chapter-1/'), jobs[-1]
    finish('refused'); page.get_by_role('button', name='Resume').wait_for(); shot('13-paused')
    page.get_by_role('button', name='Open the page').click(); assert sent[-1]['action'] == 'open-reader'
    page.get_by_role('button', name='Resume').click(); page.get_by_role('button', name='Check now').click()
    finish('ready', saved=True); page.wait_for_timeout(6100); reply({'type': 'wake'}); page.wait_for_timeout(100); assert jobs[-1]['find'] == 'all', jobs[-1]
    finish('ready', result={**listed, 'chapters': listed['chapters'] + [{'url': SITE + '/manga/glass/chapter-26/', 'label': 'Chapter 26', 'number': 26, 'locked': False}]})
    page.get_by_text('1 new chapter added to downloads').wait_for(); assert entries()[-1]['number'] == 26
    page.get_by_role('button', name='Cancel all').click(); page.get_by_role('button', name='Cancel downloads').click(); page.get_by_text('All done. 1 chapter saved.').wait_for()
    reply({'type': 'chapters-found', 'source': 'tab', 'url': SITE + '/solo-chapter-7/', 'title': '', 'site': '', 'result': solo})
    page.locator('[name=count]').fill('12'); shot('14-follow-links'); page.get_by_role('button', name='Start saving').click(); page.wait_for_timeout(200)
    assert jobs[-1]['find'] == 'next' and entries()[-1]['follow'] == 12 and entries()[-1]['titleId'], entries()
    page.locator('#side').get_by_role('button', name='Saved offline').click(); shot('15-series')
    page.get_by_role('button', name='Export all').first.click(); assert sent[-1]['items'][0]['name'].endswith('Chapter 003') or sent[-1]['items'][0]['name'].endswith('Chapter 001'), sent[-1]
    page.get_by_role('button', name='Read Chapter').first.click(); page.locator('[data-read-mode]').select_option('strip')
    page.wait_for_function("document.querySelector('.stage img').naturalWidth === 800"); stage.evaluate('s => { s.scrollTop = 0 }'); page.locator('.stage').focus()
    page.keyboard.press('a'); page.wait_for_timeout(700); moved = stage.evaluate('s => s.scrollTop'); page.keyboard.press('a'); assert moved > 20, moved
    page.keyboard.press('Escape')
    page.get_by_role('button', name='Mark Chapter 1 as read').click(); page.locator('.series', has_text='Golden Tide').get_by_role('button', name='Delete read').click()
    page.get_by_role('button', name='Delete 1 chapter').click(); page.wait_for_timeout(200); assert len(chapters) == 1
    for name in ('Library', 'Websites', 'Chapter alerts', 'History', 'Statistics', 'Settings'):
        page.locator('#side').get_by_role('button', name=name).first.click(); shot('8-' + name.lower().replace(' ', '-'))
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), name + ' scrolls sideways'
    page.locator('#side').get_by_role('button', name='Chapter alerts').click(); page.get_by_role('button', name='Add feed').click()
    page.locator('dialog [name=name]').fill('Echo'); page.locator('dialog [name=url]').fill('https://feed.example/rss'); page.locator('dialog .btn.primary').click(); page.get_by_text('feed.example').wait_for()
    assert page.evaluate("JSON.parse(localStorage.getItem('komanacre.extras.v1')).feeds[0].seen") == ['1']
    page.locator('#side').get_by_role('button', name='Settings').click(); page.get_by_role('button', name='Get the update').click();  # found by the check that runs by itself
    assert sent[-1]['url'].startswith('https://github.com/sweetxwine/')
    page.get_by_role('button', name='Tankobon paper').click(); page.locator('#side').get_by_role('button', name='Overview').click(); shot('9-paper')
    page.reload(); page.locator('.koma').first.wait_for(); assert page.locator('.koma').count() == 4
    page.set_viewport_size({'width': 420, 'height': 800}); shot('10-narrow'); assert page.locator('#tabs button').count() == 6
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'narrow layout scrolls sideways'
    # The Android shell: other bridge, touch, and the Back button.
    phone = browser.new_context(viewport={'width': 412, 'height': 860}, has_touch=True, is_mobile=True, device_scale_factor=2)
    phone.route(re.compile(r'https://(app|offline)\.komanacre\.example/'), serve); posted = []
    def post(raw):
        m = json.loads(raw); posted.append(m)
        if m['action'] == 'offline-list': return {'type': 'offline-list', 'chapters': saved_all}
        if m['action'] == 'hello': return {'type': 'host', 'platform': 'android', 'version': '3.0.0'}
    saved_all = [three, four, tide]
    phone.expose_function('__post', post)
    phone.add_init_script("window.KomaAndroid = { post: async m => { const r = await window.__post(m); if (r) window.__komaReceive(r); } }")
    hand = phone.new_page(); hand.on('pageerror', lambda e: errors.append(str(e)))
    def snap(name):
        hand.wait_for_timeout(250)
        if SHOTS: hand.screenshot(path=str(SHOTS / f'p-{name}.png'))
    hand.goto(APP + '/index.html'); hand.locator('#tabs').get_by_text('Saved').wait_for(); snap('1-home')
    hand.locator('#tabs').get_by_text('Saved').tap(); hand.locator('.series').first.wait_for(); snap('2-saved')
    hand.evaluate("document.querySelector('[data-action=nav][data-id=settings]').click()"); hand.locator('[data-change=cleanup]').check(); assert hand.locator('[data-change=wifi]').is_checked(); snap('3-settings')
    hand.locator('#tabs').get_by_text('Saved').tap(); hand.get_by_role('button', name='Read Chapter 3').tap(); hand.locator('.stage img').first.wait_for(); snap('4-reader')
    hand.touchscreen.tap(200, 400); assert hand.locator('.read-bar').is_hidden(); hand.touchscreen.tap(200, 400); assert hand.locator('.read-bar').is_visible()
    hand.locator('.stage').evaluate('s => { s.scrollTop = 1e9 }'); hand.get_by_role('button', name='Read Chapter 4').tap(); hand.wait_for_timeout(300)
    assert [m for m in posted if m['action'] == 'offline-delete-many'][-1]['ids'] == [three['id']], 'the finished chapter was not cleaned up'
    saved_all.remove(three); hand.evaluate('m => window.__komaReceive(m)', {'type': 'offline-list', 'chapters': saved_all}); assert hand.locator('.read-bar [data-read=previous]').is_disabled()
    hand.locator('[data-read-mode]').select_option('ltr'); hand.touchscreen.tap(390, 400); assert hand.locator('.read-count').inner_text() == '2 / 12'; snap('5-paged')
    back = lambda: hand.evaluate("window.__komaReceive({ type: 'back' })")
    back(); assert hand.locator('#reader').is_hidden(); back(); back(); hand.wait_for_timeout(100); assert posted[-1]['action'] == 'leave'
    for name in ('offline', 'downloads', 'settings', 'stats', 'sites'):
        hand.evaluate("id => document.querySelector(`[data-action=nav][data-id=${id}]`).click()", name); assert hand.evaluate('document.documentElement.scrollWidth <= innerWidth'), name + ' scrolls sideways on a phone'
    print('phone: bottom bar, touch reading, clean-up and Back behave')
    assert not errors, errors
    print('library: import, offline reading, bookmarks, search and settings behave, with no console errors')
    browser.close()
