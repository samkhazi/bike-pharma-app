#!/usr/bin/env python3
"""SAI ABS 2026 product catalogue (2 wheeler plastic moulded painted & non painted body parts) -> sai.json for Find Part.
usage: sai_parse.py "SAI ABS 2026 PRODUCT CATALOGUE.pdf" OUT.json [-v]
The catalogue is a text PDF: four parts a row, each a photo, the SAI code (SAI-63, SAI-63-BP, S202-06...) and under it
"<kind> Fit For <bike> <colour>". No MRP is printed. BP = bulk packing of the same part (its own code).
Every part gets its kind (front fender, headlight visor, side cowl...) from its own words, else from the page title;
the bike text after "Fit For" is what Find Part matches with our model names (lib/suprajitam.mjs mergeSuprajit)."""
import sys, re, json, collections
import pdfplumber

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
                out.append((w['text'], sp(' '.join(v['text'] for v in sorted(d, key=lambda v: v['x0']))), title))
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
            out.append((k['code'], sp(' '.join(w['text'] for w in dw)), title))
    return out


def main(src, out_f, v=False):
    rows, seen, odd, n = [], set(), [], collections.Counter()
    with pdfplumber.open(src) as pdf:
        for pi, page in enumerate(pdf.pages, 1):
            for code, d, title in cells(page):
                code = code.upper(); d = sp(re.sub(r'(\bFit\s*For\s+)+', 'Fit For ', d.replace('***', ''), flags=re.I))
                if not d: odd.append(f'p{pi} {code}: no text'); continue
                if code in seen: odd.append(f'p{pi} {code}: twice'); n['twice'] += 1; continue
                seen.add(code)
                m = re.search(r'\bfit\s*for\b', d, re.I)
                what, bike = (d[:m.start()], d[m.end():]) if m else ('', d)
                kind = ty_of(what, d) or ty_of(title)
                if not kind: odd.append(f'p{pi} {code}: kind? {d}'); kind = 'Body part'
                bike = sp(re.sub(r'\((BP|Bulk Packing)\)', '', bike, flags=re.I))
                bp = bool(re.search(r'-BP$|\((BP|Bulk Packing)\)', code + ' ' + d, re.I))
                nm = d + ('' if not bp or re.search(r'\((BP|Bulk Packing)\)', d, re.I) else ' (BP)')
                n[kind] += 1
                rows.append({'pn': code, 'nm': nm, 'ty': kind, 'sec': kind, 'mk': '', 'mrp': 0, 'oem': [], 'img': '',
                             'fit': bike, 'veh': bike, 'hay': hay(d), 'pg': pi})
    json.dump({'brand': 'SAI', 'src': 'SAI ABS 2026 product catalogue (plastic body parts, no MRP printed)', 'ty': TY, 'rows': rows},
              open(out_f, 'w'), ensure_ascii=False)
    print(len(rows), 'parts', dict(n.most_common()))
    print(len(odd), 'notes' + ('' if v else ' (-v)'))
    if v:
        for o in odd: print('  ', o)


if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x != '-v']
    main(a[0], a[1], '-v' in sys.argv)
