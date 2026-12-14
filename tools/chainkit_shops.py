# Read-only: pulls chain / sprocket kit listings from public Shopify parts shops
# (their own /products.json), for the Rolon -> OE research. Writes ~/chainkits.json.gz
import json, gzip, re, time, urllib.request, html, os, sys
SHOPS = sys.argv[1:] or ['bikecare360.com', 'bikespares.in', 'motomitra.in', 'partonwheels.com',
         'boodmo.com', 'indianbikesspares.com', '2wheelerspares.com', 'safexbikes.com']
KEEP = re.compile(r'chain|sprocket|spkt|drive kit', re.I)
UA = {'User-Agent': 'Mozilla/5.0 (parts catalogue research)'}
out = {}
for s in SHOPS:
    rows, page = [], 1
    while page < 200:
        u = f'https://{s}/products.json?limit=250&page={page}'
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30))
        except Exception as e:
            print(s, 'page', page, 'stop:', str(e)[:80]); break
        ps = d.get('products') or []
        if not ps: break
        for p in ps:
            t = p.get('title', '')
            body = re.sub(r'<[^>]+>', ' ', html.unescape(p.get('body_html') or ''))
            if not KEEP.search(t + ' ' + ' '.join(p.get('tags') or [])): continue
            rows.append({'t': t, 'h': p.get('handle'), 'v': p.get('vendor'), 'tags': p.get('tags'),
                         'sku': [v.get('sku') for v in p.get('variants', [])],
                         'opt': [v.get('title') for v in p.get('variants', [])],
                         'b': re.sub(r'\s+', ' ', body)[:1500]})
        page += 1; time.sleep(1)
    print(s, 'chain/sprocket products:', len(rows))
    out[s] = rows
p = os.path.expanduser('~/chainkits.json.gz')
json.dump(out, gzip.open(p, 'wt')); print('wrote', p, os.path.getsize(p), 'bytes')
