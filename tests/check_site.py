"""Browser checks for the portfolio.

    pip install playwright && playwright install chromium webkit
    python tests/check_site.py --browser webkit --out results

Prints one line per check, writes log.txt, screenshots and a video to --out, exits 1 on any failure.
"""
import argparse, functools, glob, http.server, os, re, sys, threading, urllib.error, urllib.request
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--browser', default='chromium', choices=['chromium', 'webkit', 'firefox'])
ap.add_argument('--out', default='results')
ap.add_argument('--external', action='store_true', help='also request every external link')
A = ap.parse_args()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.makedirs(A.out, exist_ok=True)
LOG, count = open(f'{A.out}/log.txt', 'w', encoding='utf-8'), {'ok': 0, 'FAIL': 0}


def say(line):
    print(line, flush=True); LOG.write(line + '\n')


def T(name, passed, detail=''):
    r = 'ok' if passed else 'FAIL'; count[r] += 1
    say(f'{r:4} {name}' + ('' if passed else f'  -> {detail}'))


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_port}/'
PAGES = [d + f for d in ('', 'a/', 'b/', 'c/') for f in ('index.html', 'gazprom-pay.html', 'mercuryo.html', 'sber-id-business.html', 'delivery-dashboard.html')]
SCENES = (('mobile', 5), ('b2b', 3), ('platform', 2), ('ai-analytics', 4), ('personal', 2))
CUR = "id=>[...document.querySelectorAll('#'+id+' [role=tab]')].findIndex(t=>t.getAttribute('aria-selected')=='true')"

# ---------- files ----------
BANNED = ['160+', 'more than 160', 'более 160', '14.4%', '14,4%', '17.2%', '17,2%', '3.3 million', '3,3 млн', '+159', 'since 2024', 'с 2024', 'data-src']
for f in PAGES:
    s = open(f'{ROOT}/{f}', encoding='utf-8').read()
    T(f'facts {f}', not [w for w in BANNED if w in s], [w for w in BANNED if w in s])
    T(f'no local addresses {f}', not re.search(r'localhost|127\.0\.0\.1|file://', s))
    miss = [u for u in re.findall(r'(?:src|href)="/?((?:img|css|js|fonts)/[^"#?]+)"', s) if not os.path.exists(f'{ROOT}/{u}')]
    T(f'files {f}', not miss, miss[:3])
    if 'mercuryo' in f: T(f'mercuryo figures {f}', all(x in s for x in ('7.6 percentage points', '7,6 п.п.', '10,2 п.п.', '12.2026')))
    if 'gazprom-pay' in f: T(f'turnover has its source {f}', '2,5 млрд' in s and 'gazprombank.tech/blog/947' in s)
size = lambda p: sum(os.path.getsize(x) for x in glob.glob(f'{ROOT}/{p}'))
T('budget: all 3D pictures under 1 MB', size('img/3d/*') < 1e6, size('img/3d/*')); T('budget: device screens under 1 MB', size('img/screens/*') < 1e6)
T('budget: scripts and styles under 80 kB', size('js/*') + size('css/*') < 8e4)
meta = [os.path.basename(p) for p in glob.glob(f'{ROOT}/img/3d/*') + glob.glob(f'{ROOT}/img/screens/*') if re.search(rb'Exif\x00|EXIF|<x:xmpmeta|GPSLat', open(p, 'rb').read())]
T('no EXIF, GPS or XMP in new pictures', not meta, meta)

with sync_playwright() as p:
    b = getattr(p, A.browser).launch()

    def page(url, w=1440, h=900, block=None, **k):
        c = b.new_context(viewport={'width': w, 'height': h}, **k); g = c.new_page(); g.errs = []; g.bytes = []
        g.on('pageerror', lambda e: g.errs.append(str(e)))
        g.on('response', lambda r: (g.bytes.append(int(r.headers.get('content-length', 0))), g.errs.append(f'{r.status} {r.url}') if r.status >= 400 else None))
        g.route('**/*', lambda r: r.abort() if not r.request.url.startswith(BASE) or (block and block in r.request.url) else r.continue_())
        g.goto(BASE + url); g.wait_for_timeout(600); return g

    def mode(g, sid):
        # professional and personal work live in two tabs: open the one that holds this scene
        m = g.evaluate("id=>{const m=document.getElementById(id).closest('.mode');return m&&!m.getBoundingClientRect().height?m.id:''}", sid)
        if m: g.locator(f'[data-mode={m}]').click(); g.wait_for_timeout(300)

    def center(g, sid):
        mode(g, sid)
        g.evaluate("id=>document.querySelector('#'+id+' .stage').scrollIntoView({block:'center',behavior:'instant'})", sid); g.wait_for_timeout(450)

    # ---------- every page ----------
    for f in PAGES:
        for w in (1440, 768, 390):
            g = page(f + '?lang=ru', w); T(f'loads {f} {w}', not g.errs, g.errs[:2]); T(f'no sideways scroll {f} {w}', g.evaluate('document.documentElement.scrollWidth<=innerWidth'))
            if w == 1440:
                T(f'ru {f}', g.evaluate("document.documentElement.lang=='ru'&&getComputedStyle(document.querySelector('.en')).display=='none'"))
                g.click('[data-lang=en]'); T(f'en {f}', g.evaluate("document.documentElement.lang=='en'&&getComputedStyle(document.querySelector('.ru')).display=='none'"))
                bad = []
                for u in g.evaluate("[...document.querySelectorAll('a[href]')].map(a=>a.href)"):
                    if not u.startswith(BASE): continue
                    path, _, frag = u[len(BASE):].partition('#'); path = path.split('?')[0]
                    path = path + 'index.html' if path == '' or path.endswith('/') else path
                    if not os.path.exists(f'{ROOT}/{path}') or (frag and path.endswith('.html') and f'id="{frag}"' not in open(f'{ROOT}/{path}', encoding='utf-8').read()): bad.append(u)
                if f.endswith('index.html'):
                    n = g.evaluate("[...document.querySelectorAll('.case-link')].filter(a=>a.href.startsWith(location.origin)&&a.href.includes('lang=en')).length"); T(f'case buttons lead to this site and keep the language {f}', n >= 4, n)
                T(f'internal links and anchors {f}', not bad, bad[:3])
            g.context.close()

    # ---------- scenes ----------
    for w, h in ((1440, 900), (390, 844)):
        g = page('index.html?lang=ru', w, h)
        for sid, n in SCENES:
            center(g, sid); g.mouse.move(1, 1)
            for i in range(n):
                g.locator(f'#{sid} [role=tab]').nth(i).click(); g.wait_for_timeout(80)
                T(f'switch {w} {sid} {i + 1}/{n}', g.evaluate("""([id,i])=>{const r=document.getElementById(id);return r.querySelectorAll('.panel')[i].classList.contains('on')
                  &&r.querySelectorAll('.panel:not([inert])').length==1&&[...r.querySelectorAll('.screen')].every(s=>s.querySelectorAll('.scr')[i].classList.contains('on'))}""", [sid, i]))
            if sid == 'mobile': T(f'main case has no pause button {w}', not g.locator('#mobile .pause').is_visible()); continue
            box = g.locator(f'#{sid} .pause').bounding_box(); T(f'pause is on screen {w} {sid}', box and box['x'] >= 0 and box['x'] + box['width'] <= w and box['width'] >= 44, box)
        center(g, 'mobile'); g.locator('#mobile [role=tab]').first.click(); g.evaluate('document.activeElement.blur()'); g.mouse.move(1, 1); g.wait_for_timeout(6800)
        T(f'main case does not change by itself {w}', g.evaluate(CUR, 'mobile') == 0, g.evaluate(CUR, 'mobile'))
        g.locator('#mobile [role=tab]').nth(2).focus(); g.keyboard.press('ArrowRight'); T(f'arrow key {w}', g.evaluate(CUR, 'mobile') == 3)
        T(f'arrow key moves focus {w}', g.evaluate("document.activeElement.id") == 'mob-t3'); g.keyboard.press('Home'); T(f'Home key {w}', g.evaluate(CUR, 'mobile') == 0)
        g.wait_for_timeout(1000); center(g, 'mobile'); center(g, 'mobile'); x, y = g.evaluate("(()=>{const r=document.querySelector('#mobile .stage').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()")
        def drag(cancel=False):
            g.mouse.move(x + 60, y); g.mouse.down()
            if cancel: g.evaluate("dispatchEvent(new PointerEvent('pointercancel'))")
            g.mouse.move(x - 60, y, steps=4); g.mouse.up()
        was = g.evaluate(CUR, 'mobile'); drag(); g.wait_for_timeout(200); T(f'swipe {w}', g.evaluate(CUR, 'mobile') == (was + 1) % 5)
        was = g.evaluate(CUR, 'mobile'); drag(True); T(f'cancelled swipe does nothing {w}', g.evaluate(CUR, 'mobile') == was)
        T(f'names for screen readers {w}', g.evaluate("""[...document.querySelectorAll('.pause')].every(x=>/[а-я]/.test(x.ariaLabel))&&[...document.querySelectorAll('[role=tablist]')].every(x=>x.getAttribute('aria-label')&&!x.querySelector(':scope>:not([role=tab])'))
          &&[...document.querySelectorAll('[role=tabpanel]')].every(x=>document.getElementById(x.getAttribute('aria-labelledby')))"""))
        T(f'no script errors {w}', not g.errs, g.errs[:3]); g.context.close()

    # ---------- reduced motion, at the start and switched while the page is open ----------
    ANGLES = '__scenes[0].bodies[0].frames.filter(Boolean).length'
    LID = "(()=>{const s=__scenes.find(x=>x.root.id=='platform'),b=s.bodies[0];return [b.at,b.count-1,getComputedStyle(b.screen).opacity,s.lid,!!s.raf]})()"
    g = page('index.html?lang=ru', 1440, 900, reduced_motion='reduce'); T('reduced: still', g.evaluate("!document.querySelector('.playing')")); T('reduced: one phone picture only', g.evaluate(ANGLES) == 1)
    g.wait_for_timeout(300); T('reduced: laptop is open', g.evaluate(LID)[2] == '1')
    g.emulate_media(reduced_motion='no-preference'); center(g, 'mobile'); g.mouse.move(1, 1); g.wait_for_timeout(900); T('motion back on: main case stays manual', g.evaluate("!__scenes[0].root.classList.contains('playing')")); T('motion back on: other angles load', g.evaluate(ANGLES) == len(glob.glob(f'{ROOT}/img/3d/phone-*.webp')))
    g.context.close()
    g = page('index.html?lang=ru', 1440, 900); mode(g, 'platform'); g.evaluate("scrollTo({top:document.querySelector('#platform .stage').getBoundingClientRect().top+scrollY-innerHeight*.5,behavior:'instant'})"); g.wait_for_timeout(900)
    v = g.evaluate(LID); T('laptop is half open while scrolling', 0 < v[0] < v[1], v); g.screenshot(path=f'{A.out}/{A.browser}-lid.png')
    g.emulate_media(reduced_motion='reduce'); g.wait_for_timeout(200); v = g.evaluate(LID); T('switched to reduced: laptop fully open, nothing runs', v[0] == v[1] and v[2] == '1' and not v[3] and not v[4], v)
    g.evaluate("scrollBy({top:-150,behavior:'instant'})"); g.wait_for_timeout(300); T('switched to reduced: scrolling no longer moves the lid', g.evaluate(LID)[0] == v[1]); T('switched to reduced: autoplay stopped', g.evaluate("!document.querySelector('.playing')"))
    g.emulate_media(reduced_motion='no-preference'); center(g, 'platform'); g.locator('#platform .pause').click(); g.emulate_media(reduced_motion='reduce'); g.wait_for_timeout(100); g.emulate_media(reduced_motion='no-preference'); g.mouse.move(1, 1); g.evaluate('document.activeElement.blur()'); g.wait_for_timeout(300)
    T("visitor's own pause survives the switch", g.evaluate("__scenes.find(x=>x.root.id=='platform').paused&&!__scenes.find(x=>x.root.id=='platform').root.classList.contains('playing')")); T('no errors after switching', not g.errs, g.errs[:2]); g.context.close()
    g = page('index.html?lang=ru', 390, 844); center(g, 'mobile'); g.wait_for_timeout(5000); T('phone sways after it appears', g.evaluate('!!__scenes[0].raf'))
    g.evaluate('__scenes[0].paused=true;__scenes[0].sync()'); g.wait_for_timeout(4000); T('pause stops the sway', not g.evaluate('__scenes[0].raf'))
    g.evaluate('__scenes[0].paused=false;__scenes[0].sync()'); g.wait_for_timeout(300); T('sway goes on after the pause', g.evaluate('!!__scenes[0].raf'))
    g.wait_for_timeout(20000); T('sway ends by itself', not g.evaluate('__scenes[0].raf')); g.context.close()

    # ---------- without JavaScript, with a blocked script, with a missing picture ----------
    READ = "(()=>{const v=e=>e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility=='visible';return [[...document.querySelectorAll('.panel')].filter(v).length,[...document.querySelectorAll('.flat')].filter(v).length,[...document.querySelectorAll('#cases .card')].length,document.querySelector('.stage').getBoundingClientRect().height]})()"
    c = b.new_context(viewport={'width': 1440, 'height': 900}, java_script_enabled=False); g = c.new_page(); g.route('**/*', lambda r: r.continue_() if r.request.url.startswith(BASE) else r.abort()); g.goto(BASE + 'index.html')
    T('no JS: all 16 cases are readable', g.locator('.panel >> visible=true').count() == 16, g.locator('.panel >> visible=true').count()); T('no JS: flat screenshots are shown', g.locator('.flat >> visible=true').count() == 13, g.locator('.flat >> visible=true').count())
    T('no JS: detailed cases are in the page', g.locator('#cases .card').count() == 8, g.locator('#cases .card').count()); T('no JS: empty devices are hidden', g.locator('.stage >> visible=true').count() == 0); g.locator('#mobile').scroll_into_view_if_needed(); g.screenshot(path=f'{A.out}/{A.browser}-nojs.png'); c.close()
    for what in ('js/scenes.js', 'js/scene-meta.js'):
        g = page('index.html?lang=ru', 390, 844, block=what); v = g.evaluate(READ); T(f'{what} fails: flat page instead', v[0] == 16 and v[1] == 13 and v[3] == 0, v); T(f'{what} fails: no sideways scroll', g.evaluate('document.documentElement.scrollWidth<=innerWidth')); g.context.close()
    REST = 'phone-%02d.webp' % int((re.search(r'data-start="(\d+)"', open(f'{ROOT}/index.html', encoding='utf-8').read()) or [0, 0])[1])
    g = page('index.html?lang=ru', 390, 844, block=REST); g.locator('#mobile [role=tab]').nth(1).click(); g.wait_for_timeout(200); v = g.evaluate("(()=>{const r=document.getElementById('mobile');return [r.classList.contains('nopic'),r.querySelector('.panel.on .flat').getBoundingClientRect().height>0,r.querySelector('.stage').getBoundingClientRect().height]})()"); T('phone picture fails: screenshot in its place', v[0] and v[1] and v[2] == 0, v)
    g.locator('#mobile [role=tab]').nth(2).click(); T('phone picture fails: tabs still work', g.evaluate(CUR, 'mobile') == 2); g.context.close()

    # ---------- weight ----------
    for w, h in ((1440, 900), (390, 844)):
        g = page('index.html', w, h); g.wait_for_timeout(600); kb = sum(g.bytes) / 1000; T(f'first load within budget at {w}', kb < (1200 if w > 900 else 750), kb); say(f'     first load at {w}: {kb:.0f} kB'); g.context.close()

    # ---------- pictures and video for the reviewer ----------
    iphone = {k: v for k, v in p.devices['iPhone 15 Pro'].items() if k != 'default_browser_type'} if A.browser != 'firefox' else {'viewport': {'width': 390, 'height': 844}}
    for name, opt in (('desktop', {'viewport': {'width': 1440, 'height': 900}}), ('iphone', iphone)):
        c = b.new_context(**opt, record_video_dir=f'{A.out}/video', record_video_size=opt['viewport']); g = c.new_page(); g.route('**/*', lambda r: r.continue_() if r.request.url.startswith(BASE) else r.abort()); g.goto(BASE + 'index.html?lang=ru'); g.wait_for_timeout(1500)
        for i, (sid, n) in enumerate(SCENES):
            mode(g, sid); g.evaluate("id=>document.getElementById(id).scrollIntoView({behavior:'instant'})", sid); g.wait_for_timeout(300); g.evaluate("scrollBy(0,1)"); g.wait_for_timeout(1300); g.screenshot(path=f'{A.out}/{A.browser}-{name}-{i + 1}-{sid}.png')
            for k in range(1, n): g.locator(f'#{sid} [role=tab]').nth(k).click(); g.wait_for_timeout(1300)
        for sid in ('career', 'experience', 'contact'): mode(g, sid); g.evaluate("id=>document.getElementById(id).scrollIntoView({behavior:'instant'})", sid); g.wait_for_timeout(500); g.screenshot(path=f'{A.out}/{A.browser}-{name}-{sid}.png')
        T(f'{name}: no sideways scroll', g.evaluate('document.documentElement.scrollWidth<=innerWidth')); c.close()
        g.video.save_as(f'{A.out}/{A.browser}-{name}.webm')
    b.close()

if A.external:
    urls = sorted({u for f in PAGES for u in re.findall(r'<a [^>]*href="(https?://[^"]+)"', open(f'{ROOT}/{f}', encoding='utf-8').read())})
    for u in urls:
        try: code = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605.1.15'}), timeout=25).status
        except urllib.error.HTTPError as e: code = e.code
        except Exception as e: code = type(e).__name__
        if code in (404, 410): T(f'external {u}', False, code)
        elif code == 200: T(f'external {u}', True)
        else: say(f'?    external {u}: {code}, the site refuses robots, check by hand')

say(f"\n{A.browser}: {count['ok']} passed, {count['FAIL']} failed"); LOG.close(); sys.exit(count['FAIL'] > 0)
