import sys, json, re, time; sys.path.insert(0, '.')
from common import load_env, env, data_dir; load_env()
from brands.honda import Honda, BASE, JS
from playwright.sync_api import sync_playwright
h = Honda()
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(data_dir('honda', 'browser'), args=['--disable-dev-shm-usage'], headless=True, viewport={'width': 1500, 'height': 900})
    page = ctx.pages[0] if ctx.pages else ctx.new_page(); page.set_default_timeout(120000)
    try:
        h.login(page); h.ensure_session(page)
        ms = page.evaluate('() => hModels()'); print('MODELS', len(ms)); mids = [x['MODELID'] for x in ms[::max(1, len(ms) // 6)]][:6]
        tot = hit = 0; ex = []
        for mid in mids:
          try:
            for ag in page.evaluate('m => hAggs(m)', mid)[:6]:
                for asm in page.evaluate('a => hAsms(a)', ag['ID'])[:4]:
                    n = {'_search': False, 'nd': int(time.time() * 1000), 'rows': -1, 'page': 1, 'sidx': 'Priority', 'sord': 'asc'}
                    raw = page.evaluate('([a, m, n]) => hPost("GetIllustrationPartsJQ", Object.assign(n, {Id: hE(a), ModelId: hE(m), SelDate: hE(""), svinno: hE(""), isSbom: hE(""), sbomId: hE(""), SessionDate: hE("")}))', [asm['ID'], mid, n])
                    for r in (raw or {}).get('rows') or []:
                        tot += 1
                        if r.get('PIMGID') or r.get('PCIMGID') or r.get('ImagId'):
                            hit += 1
                            if len(ex) < 5: ex.append({k: r.get(k) for k in ('PartNo', 'Description', 'PIMGID', 'PCIMGID', 'ImagId', 'PartId', 'ID')})
          except Exception as e:
            print('MODEL', mid, 'skipped:', str(e)[:80]); h.ensure_session(page)
        print('ROWS', tot, 'WITH PART IMAGE ID', hit)
        for e in ex: print('EX', json.dumps(e))
        srcs = page.evaluate('() => [...document.scripts].map(s => s.src).filter(Boolean)')
        texts = [page.content()] + [page.request.get(u, timeout=60000).text() for u in srcs if 'honda2wheelerparts' in u]
        js = 0
        for t in texts:
            for m in re.finditer(r'(?i)(PIMGID|PCIMGID|ImagId|PartImage|Type=Part)', t):
                js += 1
                if js > 12: break
                print('JS', t[max(0, m.start() - 200):m.start() + 250].replace('\n', ' ')[:450])
        if ex:
            e = ex[0]
            for q in [f"Type=PartImage&PartId={e['PIMGID']}", f"Type=PImage&Id={e['PIMGID']}", f"Type=Part&PartId={e['PartId']},&ImgId={e['PIMGID']}&Factor=1.00"]:
                r = page.request.get(f'{BASE}/ImageHandler.ashx?{q}', timeout=60000)
                print('TRY', q, r.status, r.headers.get('content-type'), len(r.body()))
    finally:
        ctx.close()
