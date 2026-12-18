# Part photos finder (Bike Pharma). Python 3 stdlib only. Runs on the server.
#   python3 pp.py match hero        -> reads the source's sitemaps, matches our part numbers, saves ~/pp/hero_match.json, prints counts
#   python3 pp.py fetch hero [N]    -> for matched parts, opens each product page, downloads the photo (max N parts), resumable
import sys, os, re, json, gzip, csv, time, urllib.request, html
HOME = os.path.expanduser('~/pp'); os.makedirs(HOME, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124 Safari/537.36'}
up = lambda s: re.sub(r'[^A-Z0-9]', '', str(s or '').upper())
def disk_ok(min_gb=8):   # never fill the server: stop downloading below 8 GB free (Dec 2026: disk 85% full)
    st = os.statvfs(HOME); free = st.f_bavail * st.f_frsize / 1e9
    if free < min_gb: print(f'STOP: only {free:.1f} GB free on the disk'); return False
    return True
def get(u, t=40):
    for i in range(3):
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t); b = r.read()
            if u.endswith('.gz') or b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
            return b
        except Exception as e:
            err = e; time.sleep(3 * (i + 1))
    raise err
def ours(prefix):
    f = os.path.expanduser('~/parts_photo_list.csv.gz'); d = {}
    for r in csv.DictReader(gzip.open(f, 'rt')):
        if r['brand'].lower().startswith(prefix) and not r['photo']:
            for x in r['pn'].split(','): d.setdefault(up(x), x.strip())
    return d
def locs(xml): return re.findall(r'<loc>\s*([^<\s]+)\s*</loc>', xml)
# ---- sources: each gives brand prefix, list of (pn_key, page_url), and photo urls from a page ----
def hero_list():
    out = []
    for sm in locs(get('https://shop.heromotocorp.com/sitemap.xml').decode()):
        if 'sitemap-products' not in sm: continue
        for u in locs(get(sm).decode()):
            m = re.search(r'-([a-z0-9]+)/?$', u)
            if m: out.append((up(m.group(1)), u))
        time.sleep(1)
    return out
def hero_photos(page, pn):
    p = html.unescape(page)
    a = re.findall(r'https://shop\.heromotocorp\.com/s/[0-9a-f]+/g/[0-9a-f]+/[^"\'\s?]+?-800x800\.(?:jpe?g|png|webp)', p)
    if not a:
        a = re.findall(r'<meta[^>]+property="og:image"[^>]+content="([^"]+)"', p)
    seen = []
    for x in a:
        if x not in seen: seen.append(x)
    return seen
SRC = {'hero': ('oe hero', hero_list, hero_photos)}
# Shopify part shops: the whole catalogue comes from /products.json (title, SKU, handle, photos) in a few hundred calls.
# A product matches when one of its words/SKUs is one of our part numbers (any brand). Photos come straight from the list.
SHOPS = ['underthehood.co.in', 'arovehic.com', 'shop.tvsmotor.com', 'thesparescompany.com', 'lrlmotors.com']   # 2026-12-18: + TVS's own shop, two parts shops
MAKER_SHOPS = {'shop.tvsmotor.com'}   # the maker's own shop: its photos are labelled like one
def shop_match(dom):
    mine = {}
    for r in csv.DictReader(gzip.open(os.path.expanduser('~/parts_photo_list.csv.gz'), 'rt')):
        if r['photo']: continue
        for x in r['pn'].split(','):
            k = up(x)
            if r['brand'].startswith('OE') and len(k) >= 6 and re.search(r'\d', k): mine.setdefault(k, (r['brand'], x.strip()))   # OE numbers only: short aftermarket codes like CD-110 hit model names
    hit = {}; n = 0; seen = set()
    def pages(base):
        for pg in range(1, 101):   # Shopify answers 400 past page 100 (25,000 products)
            try: L = json.loads(get(f'{base}/products.json?limit=250&page={pg}'))['products']
            except Exception as e: print('stop at page', pg, base, e); return
            if not L: return
            yield L; time.sleep(1)
    lists = [pages(f'https://{dom}')]
    def more():   # a big shop: also every collection's list (each one starts at page 1 again)
        if n < 24000: return
        for cp in range(1, 50):
            try: C = json.loads(get(f'https://{dom}/collections.json?limit=250&page={cp}'))['collections']
            except Exception as e: print('collections stop', e); return
            if not C: return
            for c in C: yield from pages(f"https://{dom}/collections/{c['handle']}")
    import itertools
    for L in itertools.chain(lists[0], more()):
        for pr in L:
            if pr.get('id') in seen: continue
            seen.add(pr.get('id'))
            n += 1; imgs = [i['src'] for i in pr.get('images', [])][:2]
            if not imgs: continue
            toks = set(re.findall(r'[A-Za-z0-9][A-Za-z0-9./-]{3,}', pr.get('title', '') + ' ' + pr.get('handle', '').replace('-', ' ')))
            toks |= {v.get('sku') or '' for v in pr.get('variants', [])}
            toks |= {i.rsplit('/', 1)[-1].split('?')[0].rsplit('.', 1)[0] for i in imgs}   # TVS's shop names photos after the part number (N9300490.png)
            for t in toks:
                if re.search(r'\d/\d', t): continue   # 160/180 is two bike models, not a part number (RE's 146318/A stays)
                k = up(t)
                if k in mine and k not in hit: hit[k] = {'brand': mine[k][0], 'pn': mine[k][1], 'title': pr.get('title'), 'page': f"https://{dom}/products/{pr.get('handle')}", 'img': imgs}
    try: old = json.load(open(f"{HOME}/shop_{dom}.json"))   # a re-run keeps photos already downloaded
    except Exception: old = {}
    for k, v in hit.items():
        if old.get(k, {}).get('files'): v['files'] = old[k]['files']
    json.dump(hit, open(f"{HOME}/shop_{dom}.json", 'w'))
    by = {}
    for v in hit.values(): by[v['brand']] = by.get(v['brand'], 0) + 1
    print(f'{dom}: products {n}, matched our parts {len(hit)}', by)
    for v in list(hit.values())[:5]: print('  e.g.', v['brand'], v['pn'], '|', v['title'])
def match(name):
    pre, lister, _ = SRC[name]; mine = ours(pre); L = lister(); hit = {}
    for k, u in L:
        for kk in (k, k[:-1] if k.endswith('S') else None):   # Hero shop adds S to the part number (14430KST940S = 14430-KST-940)
            if kk and kk in mine and kk not in hit: hit[kk] = u
    json.dump(hit, open(f'{HOME}/{name}_match.json', 'w'))
    print(f'{name}: site products {len(L)}, our parts without photo {len(mine)}, matched {len(hit)}')
    for k in list(hit)[:5]: print('  e.g.', mine[k], hit[k])
def shopfetch(dom):
    hit = json.load(open(f"{HOME}/shop_{dom}.json")); dn = f'{HOME}/{dom}'; os.makedirs(dn, exist_ok=True); ok = 0
    for i, (k, v) in enumerate(hit.items()):
        if v.get('files'): ok += 1; continue
        if i % 50 == 0 and not disk_ok(): break
        files = []
        for j, u in enumerate(v['img']):
            u = ('https:' + u if u.startswith('//') else u); u += ('&' if '?' in u else '?') + 'width=800'
            f = f'{k}-{j}.jpg'
            try: open(f'{dn}/{f}', 'wb').write(get(u)); files.append(f)
            except Exception as e: v['err'] = str(e)[:100]
            time.sleep(0.5)
        v['files'] = files; ok += 1 if files else 0
        if i % 100 == 0: json.dump(hit, open(f"{HOME}/shop_{dom}.json", 'w')); print(time.strftime('%H:%M:%S'), dom, i, '/', len(hit), 'ok', ok, flush=True)
    json.dump(hit, open(f"{HOME}/shop_{dom}.json", 'w')); print(dom, 'done, with photo', ok, 'of', len(hit))
def fetch(name, n):
    _, _, ph = SRC[name]; hit = json.load(open(f'{HOME}/{name}_match.json'))
    dn = f'{HOME}/{name}'; os.makedirs(dn, exist_ok=True)
    idxf = f'{HOME}/{name}_photos.json'; idx = json.load(open(idxf)) if os.path.exists(idxf) else {}
    todo = [k for k in hit if k not in idx][:n]; ok = 0
    for i, k in enumerate(todo):
        if i % 50 == 0 and not disk_ok(): break
        try:
            urls = ph(get(hit[k]).decode('utf8', 'replace'), k); files = []
            for j, u in enumerate(urls[:3]):
                ext = os.path.splitext(u.split('?')[0])[1] or '.jpg'; f = f'{k}-{j}{ext}'
                b = get(u); open(f'{dn}/{f}', 'wb').write(b); files.append(f)
            idx[k] = {'page': hit[k], 'files': files}; ok += 1 if files else 0
        except Exception as e:
            idx[k] = {'page': hit[k], 'files': [], 'err': str(e)[:100]}
        if i % 50 == 0:
            json.dump(idx, open(idxf, 'w')); print(time.strftime('%H:%M:%S'), i, '/', len(todo), 'with photo', ok, flush=True)
        time.sleep(1)
    json.dump(idx, open(idxf, 'w')); print('done', len(todo), 'with photo', ok, '| total saved', sum(1 for v in idx.values() if v['files']))
# ---------------- Google Images (DataForSEO, Sam 2026-12-14 chose "Google image search bhi") ----------------
#   python3 pp.py need                 -> ~/pp/need.csv: every part (OE + aftermarket) with no photo anywhere yet
#   python3 pp.py gpost <brand|all> N  -> asks Google Images for N parts (standard queue, ~$0.60 per 1,000)
#   python3 pp.py gget                 -> collects finished searches, keeps a photo only when the exact part number is on it
# Login: ~/.dfs (line 1 login, line 2 password), never printed.
import base64, glob as _glob
APP = '/home/bikepharma/htdocs/bikepharma.com'
BRAND = {'bajaj': 'Bajaj', 'hero': 'Hero', 'honda': 'Honda', 'yamaha': 'Yamaha', 'tvs': 'TVS', 'royal-enfield': 'Royal Enfield', 'ktm': 'KTM', 'husqvarna': 'Husqvarna', 'suzuki': 'Suzuki'}
def found_keys():
    k = set()
    for f in _glob.glob(f'{HOME}/*_photos.json'):
        k |= {x for x, v in json.load(open(f)).items() if v.get('files')}
    for f in _glob.glob(f'{HOME}/shop_*.json'):
        k |= {x for x, v in json.load(open(f)).items() if v.get('files')}
    gf = f'{HOME}/google_photos.json'
    if os.path.exists(gf): k |= {x for x, v in json.load(open(gf)).items() if v.get('files')}
    return k
def need():
    have = found_keys(); out = []; seen = set()
    for f in sorted(_glob.glob(f'{APP}/data/cat/*.json') + _glob.glob(f'{APP}/public/cat/*.json')):
        if re.search(r'-(dg|app|build|hot)\.json$|/(xref|am|more-files)\.json$', f): continue
        try: c = json.load(open(f))
        except Exception: continue
        if not isinstance(c, dict) or not isinstance(c.get('d'), list): continue
        b = os.path.basename(f)[:-5]; desc = c.get('desc') or []
        ph = set(c.get('phf') or {}) | {k for k, v in (c.get('ph') or {}).items() if not isinstance(v, int)}
        for x in c['d']:
            if len(x) < 7 or not x[5] or x[5] in ph: continue
            for pn in str(x[5]).split(','):
                k = up(pn)
                if len(k) < 5 or k in have or (b, k) in seen: continue
                seen.add((b, k)); nm = desc[x[6]] if isinstance(x[6], int) and x[6] < len(desc) else str(x[6])
                out.append(['OE ' + b, pn.strip(), nm])
    amf = next((f for f in [f'{APP}/data/am-rolon.json', f'{APP}/public/cat/am.json'] if os.path.exists(f)), None)
    if amf:
        a = json.load(open(amf))
        for p in a.get('p', []):
            if len(p) > 11 and p[11]: continue
            k = up(p[1])
            if len(k) < 4 or k in have or ('am', k) in seen: continue
            seen.add(('am', k)); out.append(['AM ' + a['b'][p[0]], p[1], p[2]])
    with open(f'{HOME}/need.csv', 'w', newline='') as g:
        w = csv.writer(g); w.writerow(['brand', 'pn', 'name']); w.writerows(out)
    by = {}
    for r in out: by[r[0]] = by.get(r[0], 0) + 1
    print('parts with no photo:', len(out)); [print('  %-28s %7d' % (b, n)) for b, n in sorted(by.items(), key=lambda x: -x[1])]
def dfs(method, path, body=None):
    lg, pw = open(os.path.expanduser('~/.dfs')).read().split()[:2]
    h = {'Authorization': 'Basic ' + base64.b64encode(f'{lg}:{pw}'.encode()).decode(), 'Content-Type': 'application/json'}
    rq = urllib.request.Request('https://api.dataforseo.com/v3/serp/google/images/' + path, data=json.dumps(body).encode() if body is not None else None, headers=h, method=method)
    return json.loads(urllib.request.urlopen(rq, timeout=120).read())
def gpost(which, n):
    asked_f = f'{HOME}/google_asked.json'; asked = json.load(open(asked_f)) if os.path.exists(asked_f) else {}
    rows = [r for r in csv.DictReader(open(f'{HOME}/need.csv')) if (which == 'all' or r['brand'].lower().endswith(which.lower())) and (r['brand'] + '|' + up(r['pn'])) not in asked][:n]
    sent = 0
    for i in range(0, len(rows), 100):
        tasks = []
        for r in rows[i:i + 100]:
            bn = BRAND.get(r['brand'][3:], r['brand'][3:]) if r['brand'].startswith('OE') else r['brand'][3:]
            tasks.append({'keyword': f'{bn} {r["pn"]}', 'location_code': 2356, 'language_code': 'en', 'depth': 20, 'tag': r['brand'] + '|' + r['pn']})
        j = dfs('POST', 'task_post', tasks)
        if j.get('status_code') != 20000: print('stopped:', j.get('status_code'), j.get('status_message')); break
        for t in j.get('tasks', []):
            if t.get('status_code') == 20100: asked[t['data']['tag'].split('|')[0] + '|' + up(t['data']['tag'].split('|', 1)[1])] = t['id']; sent += 1
        json.dump(asked, open(asked_f, 'w'))
    print('asked Google for', sent, 'parts; cost about $%.2f' % (sent * 0.0006), '| total asked', len(asked))
def gget():
    gf = f'{HOME}/google_photos.json'; got = json.load(open(gf)) if os.path.exists(gf) else {}
    dn = f'{HOME}/google'; os.makedirs(dn, exist_ok=True); n = ok = 0
    while True:
        j = dfs('GET', 'tasks_ready'); ids = [x['id'] for t in j.get('tasks', []) for x in (t.get('result') or [])]
        if not ids: break
        if not disk_ok(): break
        for tid in ids:
            try: t = dfs('GET', 'task_get/advanced/' + tid)['tasks'][0]
            except Exception as e: print('task', tid, e); continue
            tag = (t.get('data') or {}).get('tag', '|'); brand, pn = tag.split('|', 1); k = up(pn); n += 1
            items = [x for r in (t.get('result') or []) for x in (r.get('items') or []) if x.get('type') == 'images_search']
            best = None
            for x in items:   # the exact part number must be written on the picture's own title, alt text or page/picture link
                hay = up(' '.join(str(x.get(f) or '') for f in ('title', 'alt', 'url', 'source_url')))
                if k in hay and (x.get('source_url') or x.get('encoded_url')): best = x; break
            rec = {'brand': brand, 'pn': pn, 'files': [], 'hits': len(items)}
            if best:
                u = best.get('source_url') or best.get('encoded_url'); rec.update(page=best.get('url'), img=u, title=best.get('title'))
                try:
                    b = get(u, 30)
                    if len(b) > 2000 and (b[:3] == b'\xff\xd8\xff' or b[:4] == b'\x89PNG' or b[8:12] == b'WEBP'):
                        ext = '.jpg' if b[:3] == b'\xff\xd8\xff' else '.png' if b[:4] == b'\x89PNG' else '.webp'
                        f = f'{k}{ext}'; open(f'{dn}/{f}', 'wb').write(b); rec['files'] = [f]; ok += 1
                except Exception as e: rec['err'] = str(e)[:100]
            got[brand + '|' + k] = rec
            if n % 100 == 0: json.dump(got, open(gf, 'w')); print(time.strftime('%H:%M:%S'), 'read', n, 'photo', ok, flush=True)
    json.dump(got, open(gf, 'w')); print('read', n, 'searches, photo found for', ok, '| total google photos', sum(1 for v in got.values() if v['files']))
if __name__ == '__main__' and sys.argv[1] in ('need', 'gpost', 'gget'):
    c = sys.argv[1]
    need() if c == 'need' else gpost(sys.argv[2], int(sys.argv[3])) if c == 'gpost' else gget()
    sys.exit()

# ---------------- publish: found photos -> the app (FILES_DIR/catalogues/part-photos/<brand>/ + <brand>.json) ----------------
#   python3 pp.py publish   (then the brand builds add them: Admin rebuild / next weekly sync)
import shutil, struct
def imsize(b):
    try:
        if b[:4] == b'\x89PNG': return struct.unpack('>II', b[16:24])
        if b[8:12] == b'WEBP':
            if b[12:16] == b'VP8X': return (int.from_bytes(b[24:27], 'little') + 1, int.from_bytes(b[27:30], 'little') + 1)
            if b[12:16] == b'VP8 ': w, h = struct.unpack('<HH', b[26:30]); return (w & 0x3fff, h & 0x3fff)
            if b[12:16] == b'VP8L': v = int.from_bytes(b[21:25], 'little'); return ((v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1)
        if b[:2] == b'\xff\xd8':
            i = 2
            while i < len(b) - 9:
                if b[i] != 0xFF: i += 1; continue
                m = b[i + 1]
                if m in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                    h, w = struct.unpack('>HH', b[i + 5:i + 9]); return (w, h)
                if m in (0xD8, 0x01) or 0xD0 <= m <= 0xD7: i += 2; continue
                i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
    except Exception: pass
    return (0, 0)
def publish():
    if not disk_ok(10): return
    out = f'{APP}/data/project-files/catalogues/part-photos'; os.makedirs(out, exist_ok=True)
    pick = {}   # (slug, key) -> (path, src, page); first source wins: maker shop, then parts shops, then Google
    def put(brand, k, f, src, page):
        if not brand.startswith('OE '): return
        slug = brand[3:]
        if (slug, k) not in pick and os.path.exists(f): pick[(slug, k)] = (f, src, page)
    for name in SRC:
        jf = f'{HOME}/{name}_photos.json'
        if os.path.exists(jf):
            for k, v in json.load(open(jf)).items():
                if v.get('files'): put('OE ' + name, k, f'{HOME}/{name}/{v["files"][0]}', 'm', v.get('page', ''))
    for dom in SHOPS:
        jf = f'{HOME}/shop_{dom}.json'
        if os.path.exists(jf):
            for k, v in json.load(open(jf)).items():
                if v.get('files'): put(v['brand'], k, f'{HOME}/{dom}/{v["files"][0]}', 'm' if dom in MAKER_SHOPS else 's', v.get('page', ''))
    gf = f'{HOME}/google_photos.json'
    if os.path.exists(gf):
        for v in json.load(open(gf)).values():
            if v.get('files'): put(v['brand'], up(v['pn']), f'{HOME}/google/{v["files"][0]}', 'g', v.get('page', ''))
    ix = {}
    for (slug, k), (f, src, page) in pick.items():
        b = open(f, 'rb').read(); w, h = imsize(b)
        if not w or not h or len(b) < 2000: continue
        ext = '.png' if b[:4] == b'\x89PNG' else '.webp' if b[8:12] == b'WEBP' else '.jpg'
        d = f'{out}/{slug}'; os.makedirs(d, exist_ok=True); fn = k + ext
        if not os.path.exists(f'{d}/{fn}') or os.path.getsize(f'{d}/{fn}') != len(b): shutil.copyfile(f, f'{d}/{fn}')
        ix.setdefault(slug, {})[k] = [fn, len(b), w, h, src, page]
    for slug, m in ix.items():
        t = f'{out}/{slug}.json.tmp'; json.dump(m, open(t, 'w')); os.replace(t, f'{out}/{slug}.json')
        print('%-16s %6d photos' % (slug, len(m)))
    os.system(f'chown -R --reference={APP}/data/project-files {out} 2>/dev/null')
if __name__ == '__main__' and sys.argv[1] == 'publish':
    publish(); sys.exit()

if __name__ == '__main__':
    c, name = sys.argv[1], sys.argv[2]
    if c == 'shopfetch': [shopfetch(d) for d in (SHOPS if name == 'all' else name.split(','))]; sys.exit()
    if c == 'shop': [shop_match(d) for d in (SHOPS if name == 'all' else name.split(','))]; sys.exit()
    match(name) if c == 'match' else fetch(name, int(sys.argv[3]) if len(sys.argv) > 3 else 10**9)
