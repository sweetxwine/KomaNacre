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
    page.evaluate((ROOT / 'page/collect-pages.js').read_text())
    page.wait_for_function('window.__komaOffline.state === "finished"', timeout=60000)
    return page.evaluate('window.__komaOffline.result')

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
    def host(raw):
        m = json.loads(raw); sent.append(m); a = m['action']
        if a == 'offline-list': return {'type': 'offline-list', 'chapters': chapters}
        if a == 'find-workspaces': return {'type': 'workspaces', 'items': [{'folder': 'KomaNacre-Graphics', 'date': 1798700000000, 'titles': 6}]}
        if a == 'load-workspace': return {'type': 'workspace-data', 'folder': 'KomaNacre-Graphics', 'backup': old_backup}
        if a == 'offline-delete': chapters[:] = [c for c in chapters if c['id'] != m['id']]; return {'type': 'offline-list', 'chapters': chapters}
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
    shot('6-paged'); page.keyboard.press('Escape')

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
    for name in ('Library', 'Websites', 'Chapter alerts', 'History', 'Statistics', 'Settings'):
        page.locator('#side').get_by_role('button', name=name).first.click(); shot('8-' + name.lower().replace(' ', '-'))
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), name + ' scrolls sideways'
    page.get_by_role('button', name='Tankobon paper').click(); page.locator('#side').get_by_role('button', name='Overview').click(); shot('9-paper')
    page.reload(); page.locator('.koma').first.wait_for(); assert page.locator('.koma').count() == 4
    page.set_viewport_size({'width': 420, 'height': 800}); shot('10-narrow')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'narrow layout scrolls sideways'
    assert not errors, errors
    print('library: import, offline reading, bookmarks, search and settings behave, with no console errors')
    browser.close()
