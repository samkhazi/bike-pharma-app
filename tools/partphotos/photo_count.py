# Bike Pharma: how many part numbers, how many already have a photo. Read-only. Run from the app folder on the server.
import json, glob, os, re, csv, gzip, sqlite3, sys
from collections import defaultdict
up = lambda s: re.sub(r'[^A-Z0-9]', '', str(s or '').upper())
rows = {}  # key brand|pn -> [brand, pn, name, src, photo]
def add(b, pn, nm, src, ph=''):
    k = b + '|' + up(pn)
    if not up(pn): return
    r = rows.get(k)
    if not r: rows[k] = [b, str(pn).strip(), nm, src, ph]
    elif ph and not r[4]: r[4] = ph
skip = re.compile(r'-(dg|app|build|hot)\.json$|/(xref|am|more-files|am-rolon)\.json$')
seen = set()
for f in sorted(glob.glob('data/cat/*.json') + glob.glob('public/cat/*.json')):
    if skip.search(f): continue
    b = os.path.basename(f)[:-5]
    if b in seen: continue
    try: c = json.load(open(f))
    except Exception as e: print('skip', f, e); continue
    if not isinstance(c, dict) or not isinstance(c.get('d'), list): continue
    seen.add(b); desc = c.get('desc') or []
    for x in c['d']:
        try: pn = x[5]; nm = x[6]
        except Exception: continue
        if isinstance(nm, int) and 0 <= nm < len(desc): nm = desc[nm]
        add('OE ' + b, pn, str(nm), 'oe')
# aftermarket list as Find Part serves it
amf = next((f for f in ['data/am-rolon.json', 'data/project-files/catalogues/aftermarket/am_build.json', 'public/cat/am.json'] if os.path.exists(f)), None)
if amf:
    a = json.load(open(amf))
    for p in a.get('p', []):
        try: add('AM ' + a['b'][p[0]], p[1], p[2], 'am', p[11] if len(p) > 11 and p[11] else '')
        except Exception: pass
# shop products with photos (by part number)
shop = {}
try:
    db = sqlite3.connect('file:data/bikepharma.sqlite?mode=ro', uri=True)
    r = db.execute("SELECT json FROM state WHERE key='newProducts'").fetchone()
    for p in (json.loads(r[0]) if r else []):
        if p.get('photos') and up(p.get('pn')): shop[up(p['pn'])] = p['photos'][0]
except Exception as e: print('shop products not read:', e)
for r in rows.values():
    if not r[4] and up(r[1]) in shop: r[4] = 'shop:' + shop[up(r[1])]
tot = defaultdict(lambda: [0, 0])
for r in rows.values(): t = tot[r[0]]; t[0] += 1; t[1] += 1 if r[4] else 0
print('%-32s %9s %9s' % ('brand', 'parts', 'w/photo'))
for b in sorted(tot, key=lambda b: -tot[b][0]): print('%-32s %9d %9d' % (b, *tot[b]))
print('%-32s %9d %9d' % ('TOTAL', len(rows), sum(1 for r in rows.values() if r[4])))
print('unique part numbers (all brands):', len({up(r[1]) for r in rows.values()}), '| shop products with photo:', len(shop))
out = os.path.expanduser('~/parts_photo_list.csv.gz')
with gzip.open(out, 'wt', newline='') as g:
    w = csv.writer(g); w.writerow(['brand', 'pn', 'name', 'src', 'photo'])
    for r in sorted(rows.values()): w.writerow(r)
print('list saved:', out, os.path.getsize(out), 'bytes')
