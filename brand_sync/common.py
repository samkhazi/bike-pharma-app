"""Shared helpers: .env loading, polite HTTP session, state files, report."""
import os, re, json, time, datetime, logging, requests

ROOT = os.path.dirname(os.path.abspath(__file__))
log = logging.getLogger('brand_sync')


def load_env(path=None):
    path = path or os.path.join(ROOT, '.env')
    if not os.path.exists(path):
        return
    for line in open(path, encoding='utf-8'):
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        k, v = line.split('=', 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def env(name, default=None, required=False):
    v = os.environ.get(name, default)
    if required and not v:
        raise SystemExit(f'{name} missing in .env')
    return v


def data_dir(*parts):
    d = os.path.join(env('DATA_DIR', os.path.join(ROOT, 'data')), *parts)
    os.makedirs(d, exist_ok=True)
    return d


class Http:
    """requests.Session with timeout, retry and a small delay between calls (be gentle with the brand's server)."""
    def __init__(self, base, delay=None, timeout=90):
        self.base = base.rstrip('/')
        self.s = requests.Session()
        self.s.headers['User-Agent'] = 'Mozilla/5.0 (brand_sync; dealer catalogue sync)'
        self.delay = float(env('REQUEST_DELAY', delay if delay is not None else 0.5))
        self.timeout = timeout

    def url(self, path):
        return path if path.startswith('http') else self.base + path

    def req(self, method, path, tries=4, **kw):
        kw.setdefault('timeout', self.timeout)
        for i in range(tries):
            try:
                r = self.s.request(method, self.url(path), **kw)
                time.sleep(self.delay)
                if r.status_code >= 500 and i < tries - 1:
                    raise requests.HTTPError(f'{r.status_code}')
                return r
            except (requests.ConnectionError, requests.Timeout, requests.HTTPError) as e:
                log.warning('retry %s %s: %s', i + 1, path, e)
                time.sleep(5 * (i + 1))
        raise RuntimeError(f'failed: {method} {path}')

    def get(self, path, **kw): return self.req('GET', path, **kw)
    def post(self, path, **kw): return self.req('POST', path, **kw)


def load_json(path, default):
    try:
        return json.load(open(path, encoding='utf-8'))
    except (FileNotFoundError, ValueError):
        return default


def save_json(path, obj):
    tmp = path + '.tmp'
    json.dump(obj, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False)
    os.replace(tmp, path)


def today():
    return datetime.date.today().isoformat()


def keep_gone(prev, rows, key='pn'):
    """24zi (Sam 2026-11-29 "remove nhi hona he"): a part the brand took off a diagram stays on it, marked gone with the day it went.
    prev / rows: the diagram's old and new part lines (dicts). Lines back on the brand's list lose the mark."""
    now = {r.get(key) for r in rows if r.get(key)}
    out = [dict(r) for r in rows]
    for r in out: r.pop('gone', None)
    seen = set()
    for r in prev or []:
        k = r.get(key)
        if not k or k in now or k in seen: continue
        seen.add(k); g = dict(r); g['gone'] = r.get('gone') or today(); out.append(g)
    # 24zw (Sam 2026-12-05 "brand kuch hata ke uske badle me jo naya part number add karta he ... old part number new part number"):
    # a part the brand took off and a part it put on the same diagram in its place are linked: the same number on the diagram
    # (sn / ref) with a common word in the name, or the same name. The old line gets new_pn, the new one old_pn; links stay week to week.
    pv = {r.get(key): r for r in prev or [] if r.get(key)}
    for r in out:
        if r.get('gone') or not r.get(key): continue
        o = pv.get(r.get(key)) or {}
        if o.get('old_pn') and not r.get('old_pn'): r['old_pn'] = o['old_pn']
    added = [r for r in out if not r.get('gone') and r.get(key) and r.get(key) not in pv]
    nm = lambda r: ' '.join(re.sub(r'[^A-Z0-9 ]+', ' ', str(r.get('desc') or '').upper()).split())
    pos = lambda r: str(r.get('sn') or r.get('ref') or '').strip()
    for g in out:
        if not g.get('gone') or g.get('new_pn'): continue
        c = [r for r in added if (pos(g) and pos(r) == pos(g) and set(nm(g).split()) & set(nm(r).split())) or (nm(g) and nm(r) == nm(g))]
        if not c and pos(g):   # a part taken off in an earlier week: the one line now at its number, of the same kind
            c = [r for r in out if not r.get('gone') and r.get(key) and pos(r) == pos(g) and set(nm(g).split()) & set(nm(r).split())]
        if len(c) == 1 and c[0].get(key) != g.get(key):
            g['new_pn'] = c[0][key]; c[0]['old_pn'] = g.get(key)
    return out


def mrp_guard(state, rep, pn, old, new, name=''):
    """23g (Sam 2026-11-15): a brand's own list sometimes carries a wrong MRP (Yamaha B4GXF41350P0: Rs 1675 -> Rs 35.64, below its
    dealer price). When a part's MRP falls by more than MRP_DROP_PCT (80) % in one run, the old MRP stays and the part is listed
    under 'Shak wala MRP' until Sam accepts it (sync.py <brand> --mrp-ok PN,PN or all). Returns the MRP to keep."""
    try:
        o, n = float(old), float(new)
    except (TypeError, ValueError):
        return new
    held = state.setdefault('mrp_hold', {})
    if o >= float(env('MRP_DROP_MIN', '20')) and n < o * (1 - float(env('MRP_DROP_PCT', '80')) / 100):
        ok = (state.get('mrp_ok') or {}).get(pn)
        if ok is not None and abs(float(ok) - n) < 0.01:
            held.pop(pn, None)
            return new
        held[pn] = {'old': old, 'new': new, 'name': name, 'since': (held.get(pn) or {}).get('since') or today()}
        if rep is not None:
            rep.add('Shak wala MRP (purana rakha)', f'{pn} {name}: Rs {o:g} -> Rs {n:g} (brand ki list me {round(100 - 100 * n / o)}% gira; app me Rs {o:g} hi rahega jab tak aap haan na bolein)')
        return old
    held.pop(pn, None)
    return new


class Report:
    def __init__(self, brand):
        self.brand = brand
        self.lines = []
        self.counts = {}

    def add(self, section, text):
        self.lines.append((section, text))
        self.counts[section] = self.counts.get(section, 0) + 1

    def markdown(self):
        out = [f'## {self.brand}  ({today()})', '']
        if not self.lines:
            out.append('Koi naya badlav nahi mila.')
        cur = None
        for sec, t in self.lines:
            if sec != cur:
                out += ['', f'### {sec} ({self.counts[sec]})']
                cur = sec
            out.append(f'- {t}')
        return '\n'.join(out) + '\n'
