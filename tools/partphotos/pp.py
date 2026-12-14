# Part photos finder (Bike Pharma). Python 3 stdlib only. Runs on the server.
#   python3 pp.py match hero        -> reads the source's sitemaps, matches our part numbers, saves ~/pp/hero_match.json, prints counts
#   python3 pp.py fetch hero [N]    -> for matched parts, opens each product page, downloads the photo (max N parts), resumable
import sys, os, re, json, gzip, csv, time, urllib.request, html
HOME = os.path.expanduser('~/pp'); os.makedirs(HOME, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124 Safari/537.36'}
up = lambda s: re.sub(r'[^A-Z0-9]', '', str(s or '').upper())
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
SHOPS = ['underthehood.co.in', 'arovehic.com']
def shop_match(dom):
    mine = {}
    for r in csv.DictReader(gzip.open(os.path.expanduser('~/parts_photo_list.csv.gz'), 'rt')):
        if r['photo']: continue
        for x in r['pn'].split(','):
            k = up(x)
            if r['brand'].startswith('OE') and len(k) >= 6 and re.search(r'\d', k): mine.setdefault(k, (r['brand'], x.strip()))   # OE numbers only: short aftermarket codes like CD-110 hit model names
    hit = {}; n = 0
    for pg in range(1, 400):
        try: L = json.loads(get(f'https://{dom}/products.json?limit=250&page={pg}'))['products']
        except Exception as e: print('stop at page', pg, e); break
        if not L: break
        for pr in L:
            n += 1; imgs = [i['src'] for i in pr.get('images', [])][:2]
            if not imgs: continue
            toks = set(re.findall(r'[A-Za-z0-9][A-Za-z0-9./-]{3,}', pr.get('title', '') + ' ' + pr.get('handle', '').replace('-', ' ')))
            toks |= {v.get('sku') or '' for v in pr.get('variants', [])}
            for t in toks:
                k = up(t)
                if k in mine and k not in hit: hit[k] = {'brand': mine[k][0], 'pn': mine[k][1], 'title': pr.get('title'), 'page': f"https://{dom}/products/{pr.get('handle')}", 'img': imgs}
        time.sleep(1)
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
if __name__ == '__main__':
    c, name = sys.argv[1], sys.argv[2]
    if c == 'shopfetch': [shopfetch(d) for d in (SHOPS if name == 'all' else [name])]; sys.exit()
    if c == 'shop': [shop_match(d) for d in (SHOPS if name == 'all' else [name])]; sys.exit()
    match(name) if c == 'match' else fetch(name, int(sys.argv[3]) if len(sys.argv) > 3 else 10**9)
