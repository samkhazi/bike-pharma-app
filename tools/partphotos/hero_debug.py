# one Hero shop page: every picture link the page names (to see how its photos are named)
import sys, re
from playwright.sync_api import sync_playwright
u = sys.argv[1]
with sync_playwright() as p:
    br = p.chromium.launch(args=['--disable-dev-shm-usage']); pg = br.new_page(); pg.goto(u, wait_until='networkidle', timeout=90000); pg.wait_for_timeout(4000)
    print('TITLE', pg.title())
    s = pg.evaluate("() => [...document.querySelectorAll('img,source')].map(e => (e.className||'') + ' | ' + (e.currentSrc || e.src || e.dataset.src || e.srcset || '')).join('\\n')")
    for l in s.split('\n')[:40]: print(l[:220])
    print('H1', pg.evaluate("() => (document.querySelector('h1')||{}).innerText || ''")[:120])
    br.close()
