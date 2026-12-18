# One Hero shop page in a headless browser: what loads, what the page says, every picture link it names.
import sys, re
from playwright.sync_api import sync_playwright
u = sys.argv[1]
with sync_playwright() as p:
    br = p.chromium.launch(args=['--disable-dev-shm-usage'])
    pg = br.new_page(viewport={'width': 1280, 'height': 900})
    reqs = []
    pg.on('response', lambda r: reqs.append((r.status, r.request.resource_type, r.url[:160])))
    try: pg.goto(u, wait_until='domcontentloaded', timeout=60000)
    except Exception as e: print('GOTO', str(e)[:200])
    pg.wait_for_timeout(15000)
    print('TITLE', pg.title(), '| URL', pg.url[:150])
    html = pg.content(); print('HTML size', len(html))
    print('TEXT', re.sub(r'\s+', ' ', pg.inner_text('body'))[:600])
    for s, t, x in reqs:
        if t in ('xhr', 'fetch', 'document', 'script') or s >= 400: print('REQ', s, t, x)
    print('IMGS', sorted(set(re.findall(r'[^"\'\s(]*\.(?:jpe?g|png|webp)', html)))[:15])
    pg.screenshot(path='/root/hero_page.png')
    br.close()
