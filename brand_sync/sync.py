"""brand_sync - weekly check of brand parts catalogues; downloads only what changed.

usage:  python sync.py hero             # Hero e-catalogue (weekly): new models -> PDF, new parts, MRP changes, old<->new
        python sync.py hero_dms         # Hero Connect DMS (monthly): all part numbers, MRP changes, superseded, models
        python sync.py hero_dms --part 12310AAM000S   # live MRP of one part from the DMS
        python sync.py bajaj            # check Bajaj (incl. KTM/Husqvarna), update PDFs/Excel for changed BOMs
        python sync.py tvs              # TVS dealer DMS (weekly, OTP typed by Sam): NDP-MRP list, kits, e-catalogue
        python sync.py yamaha           # Yamaha pymidol (weekly, login from .env, OTP only if pymidol asks): MRP, old<->new, kits, new PDFs
        python sync.py honda            # Honda e-catalogue (weekly, login code typed by Sam): new/changed models, MRP, kits, old<->new
        python sync.py re_spares        # Royal Enfield spares store (weekly, public, robots.txt checked first): models, parts, MRP
        python sync.py re_dms           # Royal Enfield dealer DMS (Dynamics 365, weekly, Microsoft login from .env): Spare master = MRP list for royal_enfield
        python sync.py royal_enfield    # Royal Enfield EPC, India & SAARC (weekly, login from .env): new models/variants/diagrams/parts, MRP list
        python sync.py ktm              # KTM + Husqvarna India, ktmspcatalog.bajajauto.com (weekly, dealer login from .env): new model years, plates, parts, kits, alternates, circulars
        python sync.py all              # every brand enabled in .env (BRANDS=bajaj,...)
        python sync.py bajaj --full     # re-download everything (first run does this anyway)
        python sync.py bajaj --sn       # Bajaj: diagram numbers (S.No.) of every diagram page into the saved BOMs
        python sync.py bajaj --rebuild  # rebuild all PDFs/Excel from saved data, no download
"""
import os, sys, logging, argparse, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import load_env, env, data_dir
import builders

BRANDS = {}
def brand_cls(name):
    if name == 'bajaj':
        from brands.bajaj import Bajaj; return Bajaj
    if name == 'tvs':
        from brands.tvs import TVS; return TVS
    if name == 'honda':
        from brands.honda import Honda; return Honda
    if name == 'yamaha':
        from brands.yamaha import Yamaha; return Yamaha
    if name == 're_spares':
        from brands.re_spares import RESpares; return RESpares
    if name == 'royal_enfield':
        from brands.royal_enfield import RoyalEnfield; return RoyalEnfield
    if name == 're_dms':
        from brands.re_dms import REDms; return REDms
    if name == 'ktm':
        from brands.ktm import KTM; return KTM
    if name == 'hero':
        from brands.hero import Hero; return Hero
    if name == 'hero_dms':
        from brands.hero_dms import HeroDMS; return HeroDMS
    raise SystemExit(f'unknown brand: {name}')


def run_brand(name, full=False, rebuild=False):
    b = brand_cls(name)()
    out = data_dir('output', b.name)
    prices = builders.load_prices(env(f'{name.upper()}_PRICES_CSV'))
    if getattr(b, 'pdfs', True) is False and rebuild and hasattr(b, 'rebuild'):   # Honda makes its own PDFs
        return b.rebuild()
    if getattr(b, 'pdfs', True) is False or (env('SKIP_PDFS') == '1' and not rebuild):   # data-only (Hero DMS), or the Bike Pharma server, which builds its own catalogue
        return b.run(full=full)[0]
    if rebuild:
        keys, rep = None, None
    else:
        rep, changed = b.run(full=full)
        first = not os.path.exists(os.path.join(out, f'{b.name}_All_Parts.xlsx'))
        keys = None if (first or full) else set(changed)
    if hasattr(b, 'prices'):
        prices = {**b.prices(), **prices}
    variants = list(b.variants())
    src = f'Source: {b.name} parts catalogue, synced {datetime.date.today()}. Price column: {getattr(b, 'price_label', None) or env(f"{name.upper()}_PRICES_CSV") or "not set"}.'
    if keys is None or keys:
        paths = builders.build_pdfs(variants, os.path.join(out, 'PDF', 'Models'), prices, keys, src)
        n = builders.build_excel(variants, os.path.join(out, f'{b.name}_All_Parts.xlsx'), prices, b.name)
        logging.info('%s: %d PDFs written, %d part numbers in Excel', b.name, len(paths), n)
        if rep: rep.add('Files update hui', f'{len(paths)} PDFs, Excel me {n} part numbers')
    return rep


def mrp_cmd(name, ok, recheck):
    """23g: Sam's word on the doubtful MRPs (common.mrp_guard). Works on the saved lists only, no site is opened."""
    import csv
    from common import mrp_guard, save_json
    b = brand_cls(name)(); st = b.state
    parts = getattr(b, 'parts', None)                       # hero_dms keeps its list beside the state
    def rec(pn):
        for m in (st.get('mrp'), st.get('parts'), parts):
            if isinstance(m, dict) and pn in m: return m, m[pn]
        return None, None
    def put(pn, val):
        m, r = rec(pn)
        if m is None: return False
        if isinstance(r, dict): r['mrp'] = val
        else: m[pn] = val
        return True
    def cur(pn):
        m, r = rec(pn)
        return r.get('mrp') if isinstance(r, dict) else r
    n = 0
    if recheck:
        for row in csv.DictReader(open(recheck, encoding='utf-8')):
            pn, old, new = row['part_no'], row['old_mrp'], row['new_mrp']
            try: o, v, c = float(old), float(new), float(cur(pn))
            except (TypeError, ValueError): continue
            if abs(c - v) >= 0.01: continue                 # the list has moved on since that run
            if mrp_guard(st, None, pn, o, v, row.get('name', '')) == o and put(pn, o):
                n += 1; print(f'{pn} {row.get("name", "")}: Rs {v:g} hataya, purana Rs {o:g} wapas (shak wali list me)')
        print(f'{name}: {n} MRP purane par wapas')
    else:
        held = st.get('mrp_hold') or {}
        for pn in (sorted(held) if ok.strip().lower() == 'all' else [x.strip().upper() for x in ok.split(',') if x.strip()]):
            h = held.get(pn)
            if not h: print(f'{pn}: shak wali list me nahi hai'); continue
            st.setdefault('mrp_ok', {})[pn] = h['new']; put(pn, h['new']); held.pop(pn); n += 1
            print(f'{pn} {h.get("name", "")}: naya MRP Rs {h["new"]} maan liya (pehle Rs {h["old"]})')
        print(f'{name}: {n} MRP maane; {len(held)} abhi bhi ruke hein')
    save_json(b.state_path, st)
    if parts is not None and hasattr(b, 'parts_path'): save_json(b.parts_path, parts)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('brand')
    ap.add_argument('--full', action='store_true')
    ap.add_argument('--rebuild', action='store_true')
    ap.add_argument('--compare-old', action='store_true', help='tvs only: compare the saved NDP-MRP list with the old MRP on the server')
    ap.add_argument('--sn', action='store_true', help='bajaj only: read the diagram numbers (S.No.) of every diagram page into the saved BOMs')
    ap.add_argument('--mrp-ok', metavar='PN,PN|all', help='23g: accept the held (doubtful, fell over 80%%) MRP of these parts; they are listed in the report under Shak wala MRP')
    ap.add_argument('--mrp-recheck', metavar='CSV', help="23g: a past run's mrp_changes CSV: any fall over 80%% it applied is put back to the old MRP and held")
    ap.add_argument('--probe', action='store_true', help='honda, tvs, re_dms: what the site sends to light a part on its diagram (read only, one diagram)')
    ap.add_argument('--labels', action='store_true', help="honda only: every downloaded diagram's number places (part lists asked again, no pictures)")
    ap.add_argument('--part', help='hero_dms only: live MRP of one part, e.g. 12310AAM000S')
    a = ap.parse_args()
    load_env()
    if a.compare_old:                                   # TVS: this NDP-MRP list vs the MRP of the catalogue on the server
        from brands.tvs import TVS
        from common import Report
        r = Report('TVS MRP vs purani list'); TVS().compare_old(r)
        md = r.markdown(); print(md)
        from notify import send
        send(md); return
    if a.part:
        import json
        from brands.hero_dms import HeroDMS
        print(json.dumps(HeroDMS().check_part(a.part.strip().upper()), ensure_ascii=False)); return
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(name)s %(message)s',
                        handlers=[logging.StreamHandler(), logging.FileHandler(os.path.join(data_dir('logs'), 'sync.log'))])
    if a.mrp_ok or a.mrp_recheck:
        return mrp_cmd(a.brand, a.mrp_ok, a.mrp_recheck)
    if a.labels:                            # 19c: Honda number places for the diagrams downloaded before
        from brands.honda import Honda
        logging.info('Honda: %d diagrams have number places', Honda().fill_labels()); return
    if a.probe:                             # 19b/19e: what the site sends for a diagram's numbers, read only (honda, tvs)
        brand_cls(a.brand)().probe(); return
    if a.sn:                                # Bajaj: diagram numbers for the BOMs saved before 18u
        from brands.bajaj import Bajaj
        logging.info('Bajaj: %d part lines have a diagram number', Bajaj().fill_sn()); return
    names = [x.strip() for x in env('BRANDS', 'bajaj').split(',')] if a.brand == 'all' else [a.brand]
    # 19o (Sam 11 Nov): an email when the run starts and one when it ends; the end email is the same table layout for every brand (runmail.py)
    import runmail
    from notify import send
    t0 = runmail.now()
    try:
        s_, t_, h_ = runmail.start_mail(a.brand, t0, otp=a.brand in ('tvs', 'honda', 'yamaha', 're_dms', 'all'))
        send(t_, subject=s_, html=h_)
    except Exception:
        logging.exception('start email failed')
    md, results = [], []
    for n in names:
        try:
            r = run_brand(n, a.full, a.rebuild)
            if r: md.append(r.markdown())
            results.append((n, r, ''))
        except SystemExit as e:
            md.append(f'## {n}\n\nERROR: {e}\n'); results.append((n, None, str(e) or 'stopped'))
        except Exception as e:
            logging.exception('%s failed', n)
            md.append(f'## {n}\n\nERROR: {e}\n'); results.append((n, None, f'{type(e).__name__}: {e}'))
    if md:
        p = os.path.join(data_dir('reports'), f'report_{datetime.date.today()}_{a.brand}.md')   # one file per run: the DMS and e-catalogue reports of one night both stay
        open(p, 'w', encoding='utf-8').write('\n'.join(md))
        print(open(p, encoding='utf-8').read())
    try:
        subj, text, htm, data, fname = runmail.done_mail(a.brand, t0, runmail.now(), results)
        send(text, subject=subj, html=htm, attach=(fname, data, 'text/csv') if data else None)
    except Exception:
        logging.exception('end email failed')
        if md: send('\n'.join(md))

if __name__ == '__main__':
    main()
