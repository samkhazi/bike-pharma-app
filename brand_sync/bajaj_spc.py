"""24zn (Sam 2026-11-29 'eh bajaj catalogues ke liye he isko weekly sync ke liye jod-de'): Bajaj's spares catalogue PDFs (the DLAP portal's
Service Library > Spares Catalogue) from Bajaj's public storage listing (no dealer login), once a week.

Bajaj's storage has about 660 PDFs, most of them copies and older revisions of the same book: only the newest revision of each book
is kept (the same name without its revision / date, newest date in the name), about 115 books, 1.6 GB.
A book Bajaj takes off the listing is kept here (Sam: nothing removed by a brand is removed from Bike Pharma).
Each new or changed PDF is read (pypdf) into spc.json: per book its plates, the page each plate is on, and the plate's lines
(ref no., part no., name, qty, remarks). lib/bajajbuild.mjs adds every book as a Bajaj edition with its pages as the diagrams.

  python bajaj_spc.py            # list, download what is new, read it
  python bajaj_spc.py --reparse  # read every kept PDF again
"""
import os, re, sys, json, time, urllib.parse, xml.etree.ElementTree as ET
import requests

BASE = 'https://bajajdtstrg.blob.core.windows.net/bajajdtsupport'
PREFIX = 'Spares Catalogue/'
HERE = os.path.dirname(os.path.abspath(__file__))
DEST = os.environ.get('BAJAJ_SPC_DIR') or os.path.join(HERE, '..', 'data', 'project-files', 'catalogues', 'bajaj', 'spc')
OUT = os.path.join(DEST, 'spc.json')
UA = {'User-Agent': 'Mozilla/5.0 (brand_sync; Bajaj spares catalogue sync)'}

PN = re.compile(r'^\s*(?:(\d{1,3})\s+)?([0-9A-Z]{2})\s?([0-9A-Z]{4})\s?([0-9A-Z]{2})\s+(.+)\s+(\d{1,3})(?:\s+([A-Za-z(*].*))?\s*$')
PLATE = re.compile(r'Plate No\.?\s*:?\s*(\d+)\s*:?\s*(.*)$')


def say(*a):
    print(time.strftime('%Y-%m-%d %H:%M:%S'), 'bajaj_spc:', *a, flush=True)


def listing():
    out, marker = [], ''
    while True:
        q = {'restype': 'container', 'comp': 'list', 'prefix': PREFIX, 'maxresults': '5000'}
        if marker: q['marker'] = marker
        r = requests.get(BASE, params=q, headers=UA, timeout=180); r.raise_for_status()
        root = ET.fromstring(r.content)
        for b in root.iter('Blob'):
            n, l = b.findtext('Name'), b.findtext('Properties/Content-Length')
            if n and l and int(l) > 0: out.append((n, int(l), b.findtext('Properties/Last-Modified') or ''))
        marker = root.findtext('NextMarker') or ''
        if not marker: return out


MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(); MR = '|'.join(MON)


def clean(n):
    """the file name without Bajaj's 8-letter upload code: 'SPC_PULSAR_220_ABS_REV_21_DEC_190e27111e.pdf' -> 'SPC PULSAR 220 ABS REV 21 DEC 19'"""
    f = re.sub(r'(?i)\.pdf$', '', n.split('/')[-1]); f = re.sub(r'[0-9a-f]{8}$', '', f)
    return re.sub(r'\s+', ' ', f.replace('_', ' ')).strip(' -')


def book_date(f):
    best = None
    for m in re.finditer(r'\b(%s)[a-z]*[\s.\-]*(\d{4}|\d{2})\b' % MR, f.lower()):
        y = int(m.group(2)); best = (y + 2000 if y < 100 else y, MON.index(m.group(1)) + 1)
    return best


def book_key(n):
    d = '/'.join(n.split('/')[1:-1]).lower(); f = clean(n).lower()
    f = re.sub(r'\brev\s*\d+\b', ' ', f); f = re.sub(r'\b\d{1,2}[\s\-]*(?=(%s))' % MR, ' ', f); f = re.sub(r'\b(%s)[a-z]*[\s.\-]*(\d{4}|\d{2})?\b' % MR, ' ', f)
    f = re.sub(r'\(\d+\)|\brev\b|\bspc\b|\bobd2b?\b|\bobs2\b|\bnew\b', '', f)
    return d + '|' + re.sub(r'[^a-z0-9]+', ' ', f).strip()


def newest(L):
    """one PDF per book: the newest date in its name, then the highest revision, then the newest upload"""
    import email.utils
    def when(x):
        f = clean(x[0]); r = re.search(r'(?i)\brev\s*(\d+)', f)
        try: t = email.utils.parsedate_to_datetime(x[2]).timestamp()
        except Exception: t = 0
        return (book_date(f) or (0, 0), int(r.group(1)) if r else -1, t)
    g = {}
    for x in L:
        p = x[0][len(PREFIX):].lower()
        if not x[0].startswith(PREFIX) or not p.endswith('.pdf') or p.startswith('testf/'): continue
        k = book_key(x[0])
        if k not in g or when(x) > when(g[k]): g[k] = x
    seen, out = set(), []   # the same PDF put in two model folders by Bajaj: once
    for x in sorted(g.values()):
        if (clean(x[0]).lower(), x[1]) in seen: continue
        seen.add((clean(x[0]).lower(), x[1])); out.append(x)
    return out


def local(name):
    """the book's path under spc/: its folder ('Obsulated Models' is Bajaj's spelling) and its clean name"""
    parts = [x.strip() for x in name[len(PREFIX):].split('/')[:-1] if x.strip()]
    parts = ['Obsoleted Models' if x == 'Obsulated Models' else re.sub(r'[\\:]', '-', x) for x in parts]
    return '/'.join(parts + [re.sub(r'[\\/:]', '-', clean(name)) + '.pdf'])


def crop(pos, _k, W, H, x0, y0, no, t):
    """the diagram's part of the page (x0,y0,x1,y1, 0..1 from the top left).
    Newer books: the diagram is the half of the page without the table. Older books (two plates on a page, each a diagram over its table):
    the plate's half, from its title down to its table."""
    if not W or not H: return '0,0,1,1'
    P = [((x - x0) / W, 1 - (y - y0) / H) for k, x, y in pos if k == 'P']; T = [((x - x0) / W, 1 - (y - y0) / H) for k, x, y in pos if k == 'T']
    if not T: return '0,0,1,1'
    if len(P) >= 2 or (T and all(ty > 0.4 for _, ty in T)):   # older layout: table below the diagram
        hs = sorted(P, key=lambda q: q[0]); idx = sorted(re.findall(r'Plate No\.?\s*:?\s*(\d+)', t), key=lambda n: t.find('Plate No'))
        side = 0
        if len(hs) >= 2:   # which of the page's plate titles is this plate: the order they come in the text vs left / right
            order = re.findall(r'Plate No\.?\s*:?\s*(\d+)', t); i = order.index(no) if no in order else 0
            ps = [q for q in P]; px = ps[i][0] if i < len(ps) else hs[0][0]; side = 1 if px > 0.5 else 0
        elif P: side = 1 if P[0][0] > 0.5 else 0
        top = min([py for px, py in P if (px > 0.5) == bool(side)] or [0.05]) + 0.02
        bot = min([ty for tx, ty in T if (tx > 0.5) == bool(side)] or [0.95]) - 0.03
        a = 0.5 * side
        return '%.3f,%.3f,%.3f,%.3f' % (a, max(0, top), a + 0.5, min(1, max(top + 0.2, bot)))
    tx = T[0][0]   # newer layout: the table is one half, the diagram the other
    return '0,0.1,0.5,0.97' if tx > 0.5 else '0.5,0.1,1,0.97'


def parse(path):
    import pypdf, logging
    logging.getLogger('pypdf').setLevel(logging.ERROR)   # its font warnings would fill the sync log
    r = pypdf.PdfReader(path); title = ''; bids = set(); plates = {}
    for i, p in enumerate(r.pages):
        pos = []   # where 'Plate No' and the table head 'Part No' are on the page: they say which part of the page is the diagram
        def vis(text, cm, tm, *_):
            if 'Plate No' in text or 'Part No' in text:
                x = tm[4] * cm[0] + tm[5] * cm[2] + cm[4]; y = tm[4] * cm[1] + tm[5] * cm[3] + cm[5]; pos.append(('P' if 'Plate No' in text else 'T', x, y))
        try: t = p.extract_text(visitor_text=vis) or ''
        except Exception: continue
        try: W, H = float(p.mediabox.width), float(p.mediabox.height); x00, y00 = float(p.mediabox.left), float(p.mediabox.bottom)
        except Exception: W = H = 0
        if not title:
            m = re.search(r"Catalogue for\s*[‘'\"]([^’'\"]{2,60})", t)
            if m: title = re.sub(r'\s+', ' ', m.group(1)).strip()
        if 'Part No' not in t: continue
        b = re.search(r'Brand ID\s*:\s*(\d{3}[A-Z]{2}\d{3})', t)
        if b: bids.add(b.group(1))
        plate = None; last = ''; lines = t.split('\n')
        for k, ln in enumerate(lines):
            pm = PLATE.search(ln)
            if pm:
                no = pm.group(1); nm = re.sub(r'\s*Pictorial Index.*$', '', pm.group(2)).strip(' :') or (lines[k + 1].strip() if k + 1 < len(lines) else '')
                plate = plates.setdefault(no, {'no': no, 'name': nm, 'page': i + 1, 'rows': [], 'crop': crop(pos, len([1 for x in pos if x[0] == 'P' and x is not None]) and k, W, H, x00, y00, no, t)}); last = ''; continue
            mm = PN.match(ln)
            if not mm or plate is None: continue
            ref = mm.group(1) or last; last = ref
            plate['rows'].append([ref, mm.group(2) + mm.group(3) + mm.group(4), mm.group(5).strip(), mm.group(6), (mm.group(7) or '').strip()])
    pl = sorted((p for p in plates.values() if p['rows']), key=lambda p: int(p['no']))
    return {'title': title, 'bids': sorted(bids), 'pages': len(r.pages), 'plates': pl}


def main():
    reparse = '--reparse' in sys.argv
    os.makedirs(DEST, exist_ok=True)
    try: old = {b['file']: b for b in json.load(open(OUT, encoding='utf-8'))}
    except Exception: old = {}
    A = listing(); L = newest(A)
    say(len(A), 'PDFs on Bajaj storage,', len(L), 'books (newest revision of each)')
    new = failed = 0
    for n, l, _ in L:
        rel = local(n); p = os.path.join(DEST, rel)
        if os.path.exists(p) and os.path.getsize(p) == l: continue
        os.makedirs(os.path.dirname(p), exist_ok=True); tmp = p + '.part'
        try:
            with requests.get(BASE + '/' + urllib.parse.quote(n), headers=UA, timeout=3600, stream=True) as r:
                r.raise_for_status()
                with open(tmp, 'wb') as f:
                    for c in r.iter_content(1 << 20): f.write(c)
            if os.path.getsize(tmp) != l: raise IOError('size %d, listing says %d' % (os.path.getsize(tmp), l))
            os.replace(tmp, p); new += 1; say('NEW', rel)
        except Exception as e:
            failed += 1; say('FAILED', rel, str(e)[:120])
            try: os.remove(tmp)
            except OSError: pass
    # read every PDF kept here (new or changed ones only, unless --reparse); a book gone from Bajaj's listing stays
    books, read = [], 0
    for dp, _, fs in os.walk(DEST):
        for f in fs:
            if not f.lower().endswith('.pdf'): continue
            p = os.path.join(dp, f); rel = os.path.relpath(p, DEST).replace(os.sep, '/'); sz = os.path.getsize(p)
            o = old.get(rel)
            if o and o.get('size') == sz and not reparse: books.append(o); continue
            try: b = parse(p)
            except Exception as e: say('NOT READ', rel, str(e)[:120]); continue
            b.update(file=rel, size=sz, at=time.strftime('%Y-%m-%d')); books.append(b); read += 1
    books.sort(key=lambda b: b['file'])
    if read or len(books) != len(old):
        tmp = OUT + '.tmp'; json.dump(books, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False); os.replace(tmp, OUT)
    say('done:', new, 'downloaded,', failed, 'failed,', read, 'read,', len(books), 'books,', sum(len(p['rows']) for b in books for p in b['plates']), 'lines')
    return 1 if failed and not new else 0


if __name__ == '__main__':
    sys.exit(main())
