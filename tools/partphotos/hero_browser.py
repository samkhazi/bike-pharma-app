# Hero shop (StoreHippo, pages drawn by JavaScript): open each matched product page in a headless browser and keep its photos.
# Run as root with the brand_sync venv and the bikepharma user's browsers:
#   PLAYWRIGHT_BROWSERS_PATH=/home/bikepharma/.cache/ms-playwright /home/bikepharma/htdocs/bikepharma.com/brand_sync/.venv/bin/python hero_browser.py [N]
# Reads ~/pp/hero_match.json (pp.py match hero), writes ~/pp/hero/<key>-<i>.<ext> and ~/pp/hero_photos.json (what pp.py publish reads).
import os, re, sys, json, time
from playwright.sync_api import sync_playwright
HOME = os.path.expanduser('~/pp'); up = lambda s: re.sub(r'[^A-Z0-9]', '', str(s or '').upper())
hit = json.load(open(f'{HOME}/hero_match.json')); idxf = f'{HOME}/hero_photos.json'
idx = json.load(open(idxf)) if os.path.exists(idxf) else {}
idx = {k: v for k, v in idx.items() if v.get('files')}   # the first run found none: try those again
dn = f'{HOME}/hero'; os.makedirs(dn, exist_ok=True)
todo = [k for k in hit if k not in idx][:int(sys.argv[1]) if len(sys.argv) > 1 else 10**9]
def free_gb(): st = os.statvfs(HOME); return st.f_bavail * st.f_frsize / 1e9
ok = 0
with sync_playwright() as p:
    br = p.chromium.launch(args=['--disable-dev-shm-usage']); ctx = br.new_context(viewport={'width': 1280, 'height': 900})
    ctx.route(re.compile(r'\.(png|jpe?g|webp|gif|svg|woff2?|ttf|mp4)(\?|$)', re.I), lambda r: r.abort())   # the page only has to name its photos
    page = ctx.new_page(); page.set_default_timeout(45000)
    GAL = re.compile(r'/g/[0-9a-f]{32}/'); got = []
    def keep(r):   # the product data the page fetches (JSON) names the gallery photos
        try:
            if r.request.resource_type in ('xhr', 'fetch') and 'json' in (r.headers.get('content-type') or ''): got.append(r.text())
        except Exception: pass
    page.on('response', keep)
    for i, k in enumerate(todo):
        if i % 50 == 0:
            json.dump(idx, open(idxf, 'w')); print(time.strftime('%H:%M:%S'), i, '/', len(todo), 'with photo', ok, flush=True)
            if free_gb() < 8: print('STOP: disk below 8 GB free'); break
        u = hit[k]; rec = {'page': u, 'files': []}
        try:
            got.clear()
            page.goto(u, wait_until='domcontentloaded')
            for _ in range(20):   # up to 20 s for the product data to arrive
                page.wait_for_timeout(1000)
                if any(GAL.search(t) for t in got) or GAL.search(page.content()): break
            page.wait_for_timeout(1000)
            srcs = ' '.join(got) + ' ' + page.content() + ' ' + page.evaluate("() => [...document.querySelectorAll('img,source,[style*=background]')].flatMap(e => [e.currentSrc, e.src, e.dataset && e.dataset.src, e.srcset, getComputedStyle(e).backgroundImage]).filter(Boolean).join(' ')")
            srcs = srcs.replace('\\/', '/')
            urls = []
            for x in re.findall(r'(?:https?:)?//[^\s"\'(),]+\.(?:jpe?g|png|webp)|/s/[^\s"\'(),]+\.(?:jpe?g|png|webp)', srcs, re.I):
                x = ('https:' + x) if x.startswith('//') else ('https://shop.heromotocorp.com' + x) if x.startswith('/') else x
                # a product's own photos sit in a gallery folder /g/<32 hex>/ and are named after its number, often shortened
                # (50600-ACL-000 -> 50600-acl-800x800.jpeg): the name must start with the number's first 8 characters
                nm = up(x.rsplit('/', 1)[-1])
                if re.search(r'/g/[0-9a-f]{32}/', x) and (k in nm or (len(k) >= 8 and nm.startswith(k[:8]))) and x not in urls: urls.append(x)
            big = sorted(urls, key=lambda x: (0 if '800x800' in x else 1))   # the 800x800 copies first
            for j, x in enumerate(big[:2]):
                r = ctx.request.get(x, timeout=45000)
                b = r.body() if r.ok else b''
                if len(b) > 2000:
                    ext = '.png' if b[:4] == b'\x89PNG' else '.webp' if b[8:12] == b'WEBP' else '.jpg'
                    f = f'{k}-{j}{ext}'; open(f'{dn}/{f}', 'wb').write(b); rec['files'].append(f)
            if not urls:
                g = sorted(set(re.findall(r'/g/[0-9a-f]{32}/[^\s"\'(),]+', srcs)))
                rec['err'] = 'no photo on the page'; rec['seen'] = g[:6]
                if i < 5: print('  ', k, 'gallery links seen:', g[:6], '| json responses', len(got), flush=True)
        except Exception as e:
            rec['err'] = str(e)[:120]
        idx[k] = rec; ok += 1 if rec['files'] else 0
        time.sleep(0.5)
    br.close()
json.dump(idx, open(idxf, 'w')); print('done', len(todo), 'with photo', ok, '| total', sum(1 for v in idx.values() if v.get('files')))
