#!/usr/bin/env python3
"""SAI ABS 2026 product catalogue (2 wheeler plastic moulded painted & non painted body parts) -> sai.json for Find Part.
usage: sai_parse.py "SAI ABS 2026 PRODUCT CATALOGUE.pdf" OUT.json [--photos sai_photos.zip] [-v]
--photos: each part's photo (the picture just above its code, cut from the page drawn at 2x: inside its own grid cell, below
the text of the row above, with the cell's border lines trimmed off; a picture taken out of the PDF alone loses parts of it) as a JPEG in a zip that stores
it as is; the part's img is then 'pf:catalogues/aftermarket/sai_photos.zip:<offset>:<length>', read by the app from that zip
once Admin has uploaded it (Admin > More > Catalogue files, Aftermarket set).
The catalogue is a text PDF: four parts a row, each a photo, the SAI code (SAI-63, SAI-63-BP, S202-06...) and under it
"<kind> Fit For <bike> <colour>". No MRP is printed. BP = bulk packing of the same part (its own code).
Every part gets its kind (front fender, headlight visor, side cowl...) from its own words, else from the page title;
the bike text after "Fit For" is what Find Part matches with our model names (lib/suprajitam.mjs mergeSuprajit)."""
import sys, os, re, json, collections
import pdfplumber
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))   # sai_bikes.py sits next to this file
from sai_bikes import bike_of

sp = lambda s: re.sub(r'\s+', ' ', str(s or '')).strip()
CODE = re.compile(r'^(SAI-[0-9]+[A-Za-z0-9-]*|S[0-9]{2,3}-[0-9]{2}[A-Z]?|S(?:RF|HC|MP|PM)-[0-9]{3}[A-Z]?(?:-[A-Z])?)$')
# kinds, first match wins ('first': goes before the kinds already in am.json, see lib/suprajitam.mjs); the same names and patterns go to am.json 'ty' (the patterns also read the bike makers' own part
# names, so an original fender's page in Find Part shows SAI's fender for the same bike)
TY = [
    ['Headlight visor glass', r'VISOR ?(GLASS|SCREEN)|(GLASS|SCREEN),? ?VISOR|WIND ?SCREEN|WIND ?SHIELD|SCREEN,? ?(WIND|VISOR)', 'first'],
    ['Speedometer glass', r'(SPEEDO ?METER|METER|SPEEDO).*(GLASS|LENS)|(GLASS|LENS),? ?(SPEEDO|METER)', 'first'],
    ['Meter cowling', r'METER ?(COVER|COWL|VISOR|CASE|HOUSING|PANEL)|(COVER|COWL|CASE),? ?(SPEEDO ?)?METER', 'first'],
    ['Garnish', r'^GARNISH'],
    ['Mesh', r'^MESH'],
    ['Grill', r'^GRILL'],
    ['Front fender', r'FENDER.*\b(FR|FRT|FRONT)\b|\b(FR|FRT|FRONT)\b\.? ?FENDER|MUD ?GUARD.*\b(FR|FRONT)\b|\b(FR|FRONT)\b ?MUD ?GUARD|^FRONT FENDER'],
    ['Rear fender', r'FENDER.*\b(RR|REAR)\b|\b(RR|REAR)\b\.? ?FENDER|MUD ?GUARD.*\b(RR|REAR)\b|\b(RR|REAR)\b ?MUD ?GUARD'],
    ['Headlight visor', r'VISOR|(HEAD ?LIGHT|HEAD ?LAMP|H/L) ?(COWL|FAIRING)|COWL,? ?(HEAD ?LIGHT|HEAD ?LAMP)', 'first'],
    ['Rear cowl center plate', r'^CENT(ER|RE) ?PLATE|COWL.{0,12}CENT(ER|RE) ?PLATE|CENT(ER|RE) ?PLATE.{0,12}COWL'],
    ['Back plate', r'^BACK ?PLATE|COWL.{0,12}BACK ?PLATE|BACK ?PLATE.{0,12}COWL'],
    ['Side cowl', r'SIDE ?COWL|COWL,? ?SIDE|SHROUD|TANK ?(SIDE ?)?(SCOOP|COWL)'],
    ['Rear cowl', r'REAR ?COWL|COWL,? ?(REAR|TAIL|SEAT)|TAIL ?COWL|SEAT ?COWL'],
    ['Side panel (TPFC)', r'T\.? ?P\.? ?F\.? ?C|FRAME ?COVER|COVER,? ?FRAME|SIDE ?COVER|COVER,? ?SIDE|SIDE ?PANEL'],
    ['Engine guard', r'ENGINE ?GUARD|GUARD,? ?ENGINE|SKID ?PLATE|BELLY ?PAN|UNDER ?COWL'],
    ['Fuel tank cover', r'TANK ?COVER|COVER,? ?(FUEL ?)?TANK'],
    ['Nose', r'\bNOSE|FRONT ?PANEL|PANEL,? ?FRONT'],
    ['Floor cover', r'FLOOR'],
    ['Lower body cover', r'LOWER ?(BODY ?)?COVER|COVER,? ?(BODY ?)?LOWER|BODY ?COVER ?LOWER'],
    ['Front body cover', r'FRONT ?(BODY ?)?COVER|COVER,? ?FRONT|LEG ?SHIELD'],
    ['Foot trim', r'FOOT ?TRIM'],
    ['Body parts kit', r'BODY ?(PARTS ?)?(FULL ?)?KIT|FULL ?BODY'],
    ['Inner cover', r'INNER ?(COVER|BOX)|COVER,? ?INNER'],
    ['Inner frame', r'INNER ?FRAME'],
    ['Sprocket cover', r'(SPROCKET|SPORCKET) ?(COVER|GUARD)|COVER,? ?(DRIVE ?)?SPROCKET', 'first'],
    ['Chain cover', r'CHAIN ?(CASE|COVER|GUARD)|COVER,? ?CHAIN|CASE,? ?CHAIN'],
    ['Hub cover', r'HUB ?(COVER|CAP)|COVER,? ?HUB'],
    ['Seat plate', r'SEAT ?PLATE'],
    ['Silencer guard', r'(SILENCER|MUFFLER|MUFFELER|EXHAUST) ?(PROTECTOR|GUARD|COVER)|(PROTECTOR|GUARD),? ?(MUFFLER|SILENCER|EXHAUST)', 'first'],
    ['Luggage box', r'(UTILITY|LUGGAGE|HELMET|STORAGE) ?BOX|BOX,? ?LUGGAGE'],
    ['Tail light bracket', r'TAIL ?(LIGHT|LAMP) ?(BRACKET|STAY|HOLDER)', 'first'],
]
TYC = [(k[0], re.compile(k[1])) for k in TY]
def ty_of(*ss):
    for s in ss:
        u = sp(s).upper()
        for n, x in TYC:
            if x.search(u): return n
    return ''

# the catalogue's own spellings, for the search text only
W = [('SPLENDER', 'SPLENDOR'), ('JUPITOR', 'JUPITER'), ('ACECSS', 'ACCESS'), ('ACESS', 'ACCESS'), ('MARRON', 'MAROON'), ('TURQUISE', 'TURQUOISE'),
     ('AMAGING', 'AMAZING'), ('DLX', 'DELUXE'), ('O/M', 'OLD MODEL'), ('N/M', 'NEW MODEL'), ('PULSER', 'PULSAR'), ('GLAMOR', 'GLAMOUR'), ('APACHI', 'APACHE')]
def hay(s):
    u = ' ' + sp(s).upper() + ' '
    for a, b in W: u = u.replace(' ' + a + ' ', ' ' + a + ' ' + b + ' ')
    return sp(u)


def cells(page):
    """[(code, description)] of one page: the words under a code, in the code's column, down to the next code of that column"""
    ws = page.extract_words(keep_blank_chars=False, use_text_flow=False)
    H, Wd = page.height, page.width
    body = [w for w in ws if 60 < w['top'] < H - 30 and not (w['top'] > H - 40 and re.match(r'^(\d{1,3}|www\..*)$', w['text']))]   # no page number / website line
    title = sp(' '.join(w['text'] for w in ws if w['top'] <= 110 and not CODE.match(w['text'])))
    if re.search(r'Part No\.? Description', sp(' '.join(w['text'] for w in ws[:40]))):
        # a list page (NEW NPD ITEMS): code, then its description on the same line
        out = []
        for w in body:
            if CODE.match(w['text']):
                d = [v for v in body if v is not w and abs(v['top'] - w['top']) < 4 and v['x0'] > w['x1']]
                out.append((w['text'], sp(' '.join(v['text'] for v in sorted(d, key=lambda v: v['x0']))), title, None))
        return out
    # four parts a row, each line of a description centred under its code. Two descriptions on one line can touch, and a long
    # one can reach over the quarter line, so a line is cut between two neighbour columns where both halves sit best under
    # their codes (and where the gap is wide)
    Q = lambda w: min(3, int(((w['x0'] + w['x1']) / 2) / (Wd / 4)))
    C = [Wd / 8 * (2 * i + 1) for i in range(4)]
    for i in range(4):
        xs = sorted((w['x0'] + w['x1']) / 2 for w in body if CODE.match(w['text']) and Q(w) == i)
        if xs: C[i] = xs[len(xs) // 2]
    lines = {}
    for w in body: lines.setdefault(round(w['top'] / 2), []).append(w)
    ctr = lambda g: (g[0]['x0'] + g[-1]['x1']) / 2
    for L in lines.values():
        L.sort(key=lambda w: w['x0'])
        for w in L: w['_c'] = Q(w)
        for _ in range(2):
            for i in range(3):
                g = [w for w in L if w['_c'] in (i, i + 1)]
                if len(g) < 2 or not any(w['_c'] == i for w in g) or not any(w['_c'] == i + 1 for w in g): continue
                best = min(range(1, len(g)), key=lambda k: abs(ctr(g[:k]) - C[i]) + abs(ctr(g[k:]) - C[i + 1]) - 2 * (g[k]['x0'] - g[k - 1]['x1']))
                for j, w in enumerate(g): w['_c'] = i if j < best else i + 1
    col = lambda w: w['_c']
    codes = []
    for i, w in enumerate(body):
        if CODE.match(w['text']):
            t = w['text']
            # "SAI-81 BP" (bulk packing code printed with a space)
            nx = [v for v in body if v is not w and v['text'] == 'BP' and abs(v['top'] - w['top']) < 3 and 0 < v['x0'] - w['x1'] < 8]
            if nx: t += '-BP'; nx[0]['_used'] = True
            codes.append(dict(w, code=t, col=col(w)))
    out = []
    for c in range(4):
        cs = sorted([k for k in codes if k['col'] == c], key=lambda k: k['top'])
        for j, k in enumerate(cs):
            lo, hi = k['top'] + 2, cs[j + 1]['top'] - 2 if j + 1 < len(cs) else H
            dw = [w for w in body if not w.get('_used') and not CODE.match(w['text']) and col(w) == c and lo < w['top'] < hi]
            dw.sort(key=lambda w: (round(w['top'] / 3), w['x0']))
            out.append((k['code'], sp(' '.join(w['text'] for w in dw)), title, k))
    return out


PHOTO_DIR = 'catalogues/aftermarket/sai_photos.zip'


def page_pics(page):
    """the pictures of a page: [(x0, top, x1, bottom)], the page's top and bottom bands left out"""
    return [(im['x0'], im['top'], im['x1'], im['bottom'], None) for im in page.images
            if im['x1'] - im['x0'] <= page.width * 0.6 and im['bottom'] - im['top'] >= 30]


def trim_lines(c):
    """cut a grid line off each edge of a crop: a thin dark band (at most 4 px) across nearly all of the edge, light just inside it
    (a dark part that fills the edge is the part itself and stays)"""
    g = c.convert('L'); W, H = g.size; px = g.load()
    fr = lambda y: sum(px[x, y] < 170 for x in range(W)) / W
    fc = lambda x: sum(px[x, y] < 170 for y in range(H)) / H
    def cut(n, f):
        for i in range(min(30, n // 4)):
            if f(i) > 0.55 and all(f(j) < 0.2 for j in range(i + 3, min(i + 8, n))):
                return i + 2
        return 0
    t = cut(H, fr); b = H - cut(H, lambda y: fr(H - 1 - y)); l = cut(W, fc); r = W - cut(W, lambda x: fc(W - 1 - x))
    return c.crop((l, t, r, b)) if r - l > 20 and b - t > 20 else c


def photo_of(pics, k, used):
    """the picture standing just above a code, in its column (its box can reach over the code: white edges)"""
    if not k: return None
    cx = (k['x0'] + k['x1']) / 2; best = None
    for i in range(len(pics)):
        if i in used: continue
        x0, top, x1, bot, _ = pics[i]
        icx, icy = (x0 + x1) / 2, (top + bot) / 2
        if abs(icx - cx) > 75 or icy > k['top'] or k['top'] - icy > 130: continue
        sc = abs(icx - cx) + (k['top'] - icy)
        if best is None or sc < best[0]: best = (sc, i)
    if best is None: return None
    used.add(best[1]); return best[1]


def main(src, out_f, v=False, photos=None):
    rows, seen, odd, n = [], set(), [], collections.Counter()
    pics = {}
    if photos:
        import io, subprocess, tempfile
        from PIL import Image
        tmp = tempfile.mkdtemp(prefix='saipg-')
    with pdfplumber.open(src) as pdf:
        for pi, page in enumerate(pdf.pages, 1):
            used, pp, img = set(), (page_pics(page) if photos else []), None
            words = page.extract_words() if photos else []
            for code, d, title, k in cells(page):
                code = code.upper(); d = sp(re.sub(r'(\bFit\s*For\s+)+', 'Fit For ', d.replace('***', ''), flags=re.I))
                if not d: odd.append(f'p{pi} {code}: no text'); continue
                if code in seen: odd.append(f'p{pi} {code}: twice'); n['twice'] += 1; continue
                seen.add(code)
                if photos:
                    i = photo_of(pp, k, used)
                    if i is not None:
                        x0, top, x1, bot, _ = pp[i]
                        if img is None:
                            base = f'{tmp}/p{pi}'
                            subprocess.run(['pdftoppm', '-r', '144', '-f', str(pi), '-l', str(pi), '-png', '-singlefile', src, base], check=True)
                            img = Image.open(base + '.png').convert('RGB')
                        cx, icy = (k['x0'] + k['x1']) / 2, (top + bot) / 2
                        x0, x1 = max(x0, cx - 68), min(x1, cx + 68)
                        above = [w['bottom'] for w in words if w['bottom'] < icy and w['x1'] > x0 and w['x0'] < x1 and w['bottom'] > top - 2]
                        top, bot = max([top, 100] + [y + 2 for y in above]), min(bot, k['top'] - 1)   # 100: the page's logo band
                        z = img.width / page.width
                        c = img.crop((int(x0 * z), int(top * z), int(x1 * z), int(bot * z)))
                        for _ in range(4):   # a cell can have two border lines
                            c2 = trim_lines(c)
                            if c2.size == c.size: break
                            c = c2
                        c.thumbnail((320, 320)); b = io.BytesIO(); c.save(b, 'JPEG', quality=82, optimize=True); pics[code] = b.getvalue()
                    else: n['no photo'] += 1
                m = re.search(r'\bfit\s*for\b', d, re.I)
                what, bike = (d[:m.start()], d[m.end():]) if m else ('', d)
                kind = ty_of(what, d) or ty_of(title)
                if not kind: odd.append(f'p{pi} {code}: kind? {d}'); kind = 'Body part'
                bike = sp(re.sub(r'\((BP|Bulk Packing)\)', '', bike, flags=re.I))
                bp = bool(re.search(r'-BP$|\((BP|Bulk Packing)\)', code + ' ' + d, re.I))
                nm = d + ('' if not bp or re.search(r'\((BP|Bulk Packing)\)', d, re.I) else ' (BP)')
                n[kind] += 1
                rows.append({'pn': code, 'nm': nm, 'ty': kind, 'sec': kind, 'mk': '', 'mrp': 0, 'oem': [], 'img': '',
                             'fit': bike, 'veh': bike, 'hay': hay(d), 'pg': pi, 'bk': list(bike_of(bike, d))})
    if photos:
        # stored as is (no compression), so a photo is one plain byte range of the zip
        import zipfile
        with zipfile.ZipFile(photos, 'w', zipfile.ZIP_STORED) as zf:
            for code, b in pics.items(): zf.writestr(re.sub(r'[^A-Z0-9-]', '_', code) + '.jpg', b)
        at = {}
        with open(photos, 'rb') as fh, zipfile.ZipFile(photos) as zf:
            for zi in zf.infolist():
                fh.seek(zi.header_offset); h = fh.read(30)
                at[zi.filename] = (zi.header_offset + 30 + int.from_bytes(h[26:28], 'little') + int.from_bytes(h[28:30], 'little'), zi.file_size)
        for r in rows:
            k = re.sub(r'[^A-Z0-9-]', '_', r['pn']) + '.jpg'
            if r['pn'] in pics and k in at: r['img'] = 'pf:%s:%d:%d' % (PHOTO_DIR, *at[k])
        print(len(pics), 'photos', round(os.path.getsize(photos) / 1e6, 1), 'MB')
    json.dump({'brand': 'SAI', 'src': 'SAI ABS 2026 product catalogue (plastic body parts, no MRP printed)', 'ty': TY, 'rows': rows},
              open(out_f, 'w'), ensure_ascii=False)
    print(len(rows), 'parts', dict(n.most_common()))
    print(len(odd), 'notes' + ('' if v else ' (-v)'))
    if v:
        for o in odd: print('  ', o)


if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x != '-v']
    ph = None
    if '--photos' in a: i = a.index('--photos'); ph = a[i + 1]; del a[i:i + 2]
    main(a[0], a[1], '-v' in sys.argv, ph)
