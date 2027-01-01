"""Uses the real app, on Windows or on an Android emulator, against a small local website.

Windows: python tests/app_check.py windows dist/KomaNacre-Setup-3.0.0.exe
Android: python tests/app_check.py android app-debug.apk
Needs websocket-client and Pillow, and uiautomation on Windows.
"""
import base64, hashlib, http.server, io, json, os, pathlib, re, subprocess, sys, tempfile, threading, time, traceback, urllib.request, xml.etree.ElementTree, zipfile
import websocket
from PIL import Image, ImageDraw

PLATFORM, PACKAGE = sys.argv[1], pathlib.Path(sys.argv[2]).resolve()
WINDOWS = PLATFORM == 'windows'
SITE, PORT = 'http://127.0.0.1:8123', 9333
work = pathlib.Path(tempfile.mkdtemp())
hits, listed, allowed = [], [8, 7, 6, 5], set()

# --- The website ---
def picture(n):
    image = Image.new('RGB', (800, 1200), (40 + n * 15, 80, 220 - n * 12))
    ImageDraw.Draw(image).text((60, 400), f'Page {n}', fill='white', font_size=120)
    out = io.BytesIO(); image.save(out, 'JPEG'); return out.getvalue()
PICTURES = {n: picture(n) for n in range(1, 13)}

class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *args): pass
    def do_GET(self):
        path = self.path.split('?')[0]
        hits.append(path)
        code, kind, body = 200, 'text/html; charset=utf-8', ''
        chapter = re.fullmatch(r'/manga/glass-garden/chapter-(\d+)/', path)
        if re.fullmatch(r'/p\d+\.jpg', path): kind, body = 'image/jpeg', PICTURES[int(re.sub(r'\D', '', path))]
        elif path == '/manga/glass-garden/': body = '<title>Glass Garden</title><h1>Glass Garden</h1><ul>' + ''.join(f'<li><a href="/manga/glass-garden/chapter-{n}/">Chapter {n}</a></li>' for n in listed) + '</ul>'
        elif chapter and int(chapter[1]) == 7 and 7 not in allowed: code, body = 403, '<title>Refused</title>'
        elif chapter:
            n = int(chapter[1])
            images = ''.join(f"<img loading=lazy src=/p{i}.jpg width=800 height=1200 style='display:block;width:100%;height:auto'>" for i in range(1, 2 if n == 8 else 13 if n == 3 else 6))
            # Adverts: one page opens a window by itself, the others try to leave while they are read.
            advert = "window.open('/advert.html')" if n == 3 else "location.href='/advert.html'"
            body = f"<meta name=viewport content='width=device-width'><title>Glass Garden - Chapter {n}</title><body style='margin:0'><main>{images}</main><script>setTimeout(()=>{{{advert}}},{400 if n == 3 else 2600})</script>"
        elif path != '/advert.html': code, body = 404, '<title>Not found</title>'
        body = body if isinstance(body, bytes) else ('<!doctype html>' + body).encode()
        self.send_response(code); self.send_header('Content-Type', kind); self.send_header('Content-Length', str(len(body))); self.send_header('Cache-Control', 'no-store'); self.end_headers()
        try: self.wfile.write(body)
        except OSError: pass
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', 8123), Handler).serve_forever, daemon=True).start()

# --- Looking into the app's pages ---
def evaluate(part, script):
    """The value of a script in the page whose address contains part, or None when there is no such page."""
    with urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json', timeout=5) as reply: targets = json.load(reply)
    for target in targets:
        if target.get('type') != 'page' or part not in target.get('url', ''): continue
        socket = websocket.create_connection(target['webSocketDebuggerUrl'], timeout=20, suppress_origin=True)
        try:
            socket.send(json.dumps({'id': 1, 'method': 'Runtime.evaluate', 'params': {'expression': script, 'returnByValue': True, 'awaitPromise': True, 'userGesture': True}}))
            while True:
                answer = json.loads(socket.recv())
                if answer.get('id') == 1: break
        finally: socket.close()
        result = answer.get('result', {})
        if 'exceptionDetails' in result: raise RuntimeError(result['exceptionDetails'].get('exception', {}).get('description', 'script failed'))
        return result.get('result', {}).get('value')
    return None
library = lambda script: evaluate('app.komanacre.example', script)
def click(selector): library(f'document.querySelector({json.dumps(selector)}).click()')
def wait(check, seconds=60):
    until, problem, value = time.time() + seconds, None, None
    while time.time() < until:
        try:
            value = check()
            if value: return value
        except Exception as error: problem = error
        time.sleep(0.4)
    raise AssertionError(f'timed out; last value {value!r}, last problem {problem!r}')
saved = lambda: library("(async () => { const { offline } = await import('./js/offline.js'); return offline.chapters.map(c => ({ id: c.id, number: c.chapter, title: c.title, titleId: c.titleId, pages: c.pages.length, missing: c.missing, url: c.url })) })()") or []
queue = lambda: library("(async () => { const { queue } = await import('./js/downloads.js'); return { paused: queue.paused, reason: queue.reason, entries: queue.entries.map(e => [e.number, e.state, e.detail]) } })()")
has = lambda *numbers: {c['number'] for c in saved()} >= set(numbers)

# --- The two platforms ---
if WINDOWS:
    import uiautomation as auto
    from PIL import ImageGrab
    HOME = pathlib.Path(os.environ['LOCALAPPDATA']) / 'Programs' / 'KomaNacre'
    DATA = work / 'data'
    old = work / 'Downloads' / 'KomaNacre-old'
    env = {**os.environ, 'KOMANACRE_DATA': str(DATA), 'KOMANACRE_OLD': str(work / 'Downloads'), 'WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS': f'--remote-debugging-port={PORT} --remote-allow-origins=*'}
    process = None
    def window(): return auto.WindowControl(searchDepth=1, ProcessId=process.pid)
    def press(name):
        button = window().ButtonControl(searchDepth=5, Name=name)
        button.GetInvokePattern().Invoke()
    def go_to(url):
        window().EditControl(searchDepth=5, Name='Address').GetValuePattern().SetValue(url); press('Go')
    def install():
        subprocess.run([str(PACKAGE), '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], check=True, timeout=300)
        assert (HOME / 'KomaNacre.exe').is_file(), 'the installer did not install the app'
    def start(*files):
        global process
        process = subprocess.Popen([str(HOME / 'KomaNacre.exe'), *files], env=env)
    def kill(): subprocess.run(['taskkill', '/F', '/T', '/PID', str(process.pid)], capture_output=True); time.sleep(2)
    def page_bytes(chapter, n): return (DATA / 'offline' / chapter / f'{n:03}.jpg').read_bytes()
    def grab(): return ImageGrab.grab()
    SAVE, AGAIN = 'Save offline', 'Save again'
else:
    def adb(*args, **kw): return subprocess.run(['adb', *args], check=kw.pop('check', True), capture_output=True, timeout=180, **kw).stdout
    def nodes():
        adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml')
        return list(xml.etree.ElementTree.fromstring(adb('exec-out', 'cat', '/sdcard/ui.xml')).iter('node'))
    def press(name):
        def found():
            for node in nodes():
                if name in (node.get('text'), node.get('content-desc')) and node.get('package') == 'app.komanacre': return [int(x) for x in re.findall(r'\d+', node.get('bounds'))]
        x1, y1, x2, y2 = wait(found, 40)
        adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
    def go_to(url):
        press('Address'); time.sleep(1); adb('shell', 'input', 'keycombination', '113', '29'); adb('shell', 'input', 'text', url); adb('shell', 'input', 'keyevent', '66')
    def install():
        adb('install', '-r', str(PACKAGE)); adb('shell', 'pm', 'grant', 'app.komanacre', 'android.permission.POST_NOTIFICATIONS'); adb('reverse', 'tcp:8123', 'tcp:8123')
    def start(*files):
        adb('shell', 'am', 'start', '-W', '-n', 'app.komanacre/.MainActivity')
        pid = wait(lambda: adb('shell', 'pidof', 'app.komanacre', check=False).decode().strip())
        adb('forward', f'tcp:{PORT}', f'localabstract:webview_devtools_remote_{pid}')
    def kill(): adb('shell', 'am', 'force-stop', 'app.komanacre'); time.sleep(1)
    def page_bytes(chapter, n): return adb('exec-out', 'run-as', 'app.komanacre', 'cat', f'files/offline/{chapter}/{n:03}.jpg')
    def grab(): return Image.open(io.BytesIO(adb('exec-out', 'screencap', '-p')))
    SAVE, AGAIN = 'Save', 'Save again'

def show(name):
    """Prints a small picture of the screen into the log."""
    try:
        image = grab().convert('RGB'); image.thumbnail((900, 900)); out = io.BytesIO(); image.save(out, 'JPEG', quality=45)
        print(f'PICTURE {name} ' + base64.b64encode(out.getvalue()).decode(), flush=True)
    except Exception as error: print('no picture:', error)
def step(name):
    def run(action):
        begun = time.time()
        try: action()
        except Exception:
            print('FAIL ', name, flush=True); traceback.print_exc(); show('failure')
            try: print('queue', queue(), 'saved', saved(), 'last requests', hits[-15:])
            except Exception as error: print('no state:', error)
            kill(); sys.exit(1)
        print(f'ok    {name} ({time.time() - begun:.0f}s)', flush=True)
    return run

@step('installs and opens')
def _(): install(); start(); wait(lambda: library("document.querySelector('.welcome h1')?.textContent") == 'Start your shelf', 120); show('first-run')

backup = {'version': 1, 'workspace': {'titles': [{'id': 't0', 'title': 'Glass Garden', 'chapter': 2, 'total': 24, 'status': 'reading', 'collection': '', 'art': 1, 'url': SITE + '/manga/glass-garden/chapter-3/', 'site': '', 'updated': 1798700000000}], 'sites': [], 'collections': [], 'history': []}, 'extras': {'wifiOnly': False}, 'theme': None, 'palettes': None}
if WINDOWS:
    @step('brings over the library and chapters of the old version')
    def _():
        kill(); identity = 'a' * 32
        (old / 'KomaNacre Backups').mkdir(parents=True); (old / 'offline' / identity).mkdir(parents=True)
        (old / 'KomaNacre Backups' / 'KomaNacre-2026-12-30.json').write_text(json.dumps(backup))
        (old / 'offline' / identity / '001.jpg').write_bytes(PICTURES[1])
        (old / 'offline' / identity / 'chapter.json').write_text(json.dumps({'version': 1, 'id': identity, 'title': 'Glass Garden Chapter 1', 'series': '', 'chapter': 1, 'titleId': 't0', 'url': 'https://old.example/1', 'savedAt': 1, 'bytes': 9, 'missing': 0, 'pages': [{'file': '001.jpg', 'width': 800, 'height': 1200}]}))
        start(); wait(lambda: library("!!document.querySelector('[data-action=find-workspaces]')"), 90); click('[data-action=find-workspaces]')
        wait(lambda: library("!!document.querySelector('[data-action=load-workspace]')")); click('[data-action=load-workspace]')
        wait(lambda: library("document.querySelectorAll('.koma').length") == 1); wait(lambda: has(1))
else:
    @step('restores a library')
    def _():
        library(f"(async () => {{ const s = await import('./js/store.js'); s.restore({json.dumps(backup)}) }})()"); wait(lambda: library("document.querySelectorAll('.koma').length") == 1)

@step('opens a website in a tab')
def _(): click('[data-action=resume]'); wait(lambda: evaluate('/chapter-3/', 'document.images.length') == 12); show('reader')

@step('saves the open chapter, page for page')
def _():
    press(SAVE)
    chapter = wait(lambda: next((c for c in saved() if c['pages'] == 12), None), 90)
    assert chapter['missing'] == 0 and chapter['url'].endswith('/chapter-3/'), chapter
    for n in range(1, 13): assert hashlib.sha256(page_bytes(chapter['id'], n)).digest() == hashlib.sha256(PICTURES[n]).digest(), f'page {n} differs'
    assert '/advert.html' not in hits, 'an advert window opened'

@step('finds every chapter of the series')
def _():
    go_to(SITE + '/manga/glass-garden/'); wait(lambda: evaluate('/manga/glass-garden/', "document.querySelector('h1')?.textContent") == 'Glass Garden')
    time.sleep(1); press('Save all'); wait(lambda: library("document.querySelectorAll('.choose input:checked').length") == 4); show('choose')

@step('saves them one after another')
def _():
    library("document.querySelector('[name=follow]').checked = true; document.querySelector('[data-start]').click()")
    wait(lambda: has(5, 6), 120); show('downloads')
    assert all(c['titleId'] == 't0' and c['pages'] == 5 and not c['missing'] for c in saved() if c['number'] in (5, 6)), saved()

@step('pauses and explains when the website refuses')
def _(): wait(lambda: queue()['paused'] and 'refused' in queue()['reason'], 60); assert library("!!document.querySelector('.notice [data-action=queue-open]')")

@step('resumes, and leaves out a chapter with one page')
def _():
    allowed.add(7); click('[data-action=queue-resume]'); wait(lambda: has(7), 60)
    wait(lambda: [e[:2] for e in queue()['entries']] == [[8, 'failed']], 60); assert queue()['entries'][0][2].startswith('Only 1 page'), queue()

@step('saves a new chapter by itself')
def _(): listed.insert(0, 9); click('[data-action=follow-check]'); wait(lambda: has(9), 90)

ADD = "(async () => {{ const d = await import('./js/downloads.js'); d.downloads.add({0}.map(n => ({{ url: '{1}/manga/glass-garden/chapter-' + n + '/', label: 'Chapter ' + n, number: n, series: 'Glass Garden', titleId: 't0' }}))) }})()"
@step('keeps downloading in the background')
def _():
    library(ADD.format([10, 11], SITE))
    if WINDOWS: window().GetWindowPattern().SetWindowVisualState(auto.WindowVisualState.Minimized)
    else: adb('shell', 'input', 'keyevent', '3')
    wait(lambda: has(10, 11), 120)
    if WINDOWS: window().GetWindowPattern().SetWindowVisualState(auto.WindowVisualState.Normal)

@step('carries on after the app was killed')
def _():
    library(ADD.format([12, 13], SITE)); time.sleep(1.5); kill(); start()
    wait(lambda: has(12, 13), 150); assert all(c['pages'] == 5 for c in saved() if c['number'] in (12, 13))

@step('no advert replaced a chapter')
def _(): assert '/advert.html' not in hits, hits

@step('reads a saved chapter')
def _():
    click('[data-action=nav][data-id=offline]'); wait(lambda: library("!!document.querySelector('.series .btn.primary')")); show('saved')
    click('.series .btn.primary'); wait(lambda: library("document.querySelector('.stage img')?.naturalWidth") == 800); time.sleep(1); show('reading')

if WINDOWS:
    @step('opens a CBZ file in the running app')
    def _():
        cbz = work / 'Golden Tide Chapter 2.cbz'
        with zipfile.ZipFile(cbz, 'w') as z:
            for n in (1, 2, 10): z.writestr(f'page {n}.jpg', PICTURES[n])
        assert subprocess.run([str(HOME / 'KomaNacre.exe'), str(cbz)], env=env, timeout=30).returncode == 0
        chapter = wait(lambda: next((c for c in saved() if c['title'] == 'Golden Tide Chapter 2'), None)); assert page_bytes(chapter['id'], 3) == PICTURES[10]
    @step('closes, and uninstalling keeps the chapters')
    def _():
        window().GetWindowPattern().Close(); process.wait(20)
        assert json.loads((DATA / 'reader-session.json').read_text())['tabs'], 'the tabs were not kept'
        subprocess.run([str(HOME / 'unins000.exe'), '/VERYSILENT', '/SUPPRESSMSGBOXES'], check=True, timeout=120); wait(lambda: not (HOME / 'KomaNacre.exe').exists())
        assert len(list((DATA / 'offline').iterdir())) >= 10
else:
    @step('the Back button closes the chapter, then leaves')
    def _():
        adb('shell', 'input', 'keyevent', '4'); wait(lambda: library("document.getElementById('reader').hidden")); adb('shell', 'input', 'keyevent', '4'); wait(lambda: library("!!document.querySelector('.koma')"))
        adb('shell', 'input', 'keyevent', '4'); wait(lambda: 'mCurrentFocus' in (out := adb('shell', 'dumpsys', 'window').decode()) and 'app.komanacre' not in re.search(r'mCurrentFocus=.*', out)[0]); kill()
print('DONE')
