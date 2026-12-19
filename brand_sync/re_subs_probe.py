"""One-time check (read only): how the RE EPC gives a part's Superseded chain, Alternates and "View in Tree mode".

Run on the server like the weekly RE sync (same login, same browser profile):
    cd /home/bikepharma/htdocs/bikepharma.com/brand_sync
    sudo -u bikepharma -H xvfb-run -a .venv/bin/python re_subs_probe.py [PART_NO]
Default part 148053/C (Sam's screenshot: superseded by RAB00724/A). Nothing is changed in the EPC or in our data:
it only reads one parts list, looks in the EPC's own JavaScript for the calls its Superseded / Alternates / Tree
screens make, and tries those calls for this one part. Full output: data/logs/re_subs_probe.json
"""
import sys, os, json, logging
from common import env, data_dir, load_env
load_env()
from brands.royal_enfield import RoyalEnfield, JS

logging.basicConfig(level=logging.INFO, format='%(asctime)s %(message)s')
PNS = [x.strip().upper() for x in (sys.argv[1:] or ['148053/C', '585027/A'])]
PN = PNS[0]

PROBE = r"""
async ([plid, eid, pns]) => {
  const out = {pns, items: [], refs: [], tries: [], paths: []};
  const raw = await reGet('partslists/' + encodeURIComponent(plid) + '/parts',
    {'$expand': 'associatedPart,associatedPartsLists,alternatePart', UOMLanguage: 'en-US', effectivity: reEff(eid), '$top': 500, '$skip': 0});
  const mine = (raw.items || []).filter(i => pns.includes((i.attributes || {}).partNumber));
  const get = async (label, href) => { try { const x = await fetch(href, {headers: {Accept: 'application/vnd.ptc.sc+json;version=2', 'X-Requested-With': 'XMLHttpRequest',
      'x-ptc-dealer-affiliation': reDealer(), 'Accept-Language': 'en-US'}, credentials: 'include'}); out.refs.push([label, href.split('?')[0].slice(-90), x.status, (await x.text()).slice(0, 60000)]); }
    catch (e) { out.refs.push([label, href.slice(0, 90), 'ERR ' + e]); } };
  for (const it of mine) {
    out.items.push(it);
    const pn = it.attributes.partNumber, ap = (it.objects || {}).associatedPart || {};
    for (const [k, r] of Object.entries(ap.collectionRefs || {})) await get(pn + ' part.' + k, r.href);
    for (const [k, r] of Object.entries(it.collectionRefs || {})) await get(pn + ' item.' + k, r.href);
    const e = encodeURIComponent(it.id);
    for (const s of ['supersessions', 'alternates', 'alternateparts', 'kits', 'relatedkits', 'includedinkits', 'xrefs'])
      try { const j = await reX('parts/' + e + '/' + s, {effectivity: reEff(eid), UOMLanguage: 'en-US'}); out.tries.push([pn, s, 'OK', JSON.stringify(j).slice(0, 60000)]); }
      catch (x) { out.tries.push([pn, s, String(x)]); }
  }
  // the EPC's own scripts: every REST path piece that names supersession / alternate / kit / tree
  const urls = [...new Set([...document.scripts].map(s => s.src).filter(Boolean)
    .concat(performance.getEntriesByType('resource').map(e => e.name).filter(n => /\.js(\?|$)/.test(n))))];
  const rx = /[^\n]{0,140}(supersession|alternate[sP]|Alternates|relatedKits|includedInKits|treeMode|TreeMode|ViewInTree|viewInTree)[^\n]{0,140}/g;
  const seen = new Set();
  for (const u of urls) {
    let t = ''; try { t = await (await fetch(u, {credentials: 'include'})).text(); } catch (e) { continue; }
    let m; while ((m = rx.exec(t))) { const k = m[0].replace(/\s+/g, ' '); if (/datepicker|ConditionalExpression|TransitionSuperseded/.test(k) || seen.has(k)) continue; seen.add(k); if (out.paths.length < 400) out.paths.push([u.split('/').pop().slice(0, 40), k]); }
  }
  return out;
}
"""


def main():
    re_ = RoyalEnfield()
    st = re_.state
    # the parts list that has this part, and a model that has that list
    has = lambda v, pn: any(r[1] == pn for r in v['rows'])
    key = next((k for k, v in st['pl'].items() if v.get('models') and all(has(v, x) for x in PNS)), None) or \
          next((k for k, v in st['pl'].items() if v.get('models') and has(v, PN)), None)
    if not key:
        raise SystemExit(f'{PN}: kisi parts list me nahi mila (state.json)')
    model = st['pl'][key]['models'][0]
    print('part', PN, 'list', key, st['pl'][key]['n'], 'model', model)
    print('rows in our data:', [r for r in st['pl'][key]['rows'] if r[1] in PNS])
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(data_dir('royal_enfield', 'browser'), headless=False,
            args=['--no-sandbox', '--disable-dev-shm-usage', '--disable-blink-features=AutomationControlled', '--window-size=1500,900'],
            ignore_default_args=['--enable-automation'], viewport={'width': 1500, 'height': 900})
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.set_default_timeout(600000)
        try:
            re_.login(page)
            page.evaluate(JS)
            regs = re_.call(page, '() => reRegions()')
            ind = next(r for r in regs if r['n'] == env('RE_REGION', 'INDIA & SAARC'))
            mods = re_.call(page, 'id => reChildren(id)', ind['id'])
            m = next(x for x in mods if x['n'] == model)
            known = {vn: r for vn, r in st['models'].get(model, {}).get('variants', {}).items() if r}
            d = re_.call(page, '([id, k]) => reModel(id, k)', [m['id'], known])
            t = next(x for x in d['tree'] if x[1] == key)
            out = re_.call(page, PROBE, [t[4], m['id'], PNS])
        finally:
            ctx.close()
    f = os.path.join(data_dir('logs'), 're_subs_probe.json')
    json.dump(out, open(f, 'w'), indent=1)
    import shutil; shutil.copy(f, '/tmp/re_subs_probe.json'); os.chmod('/tmp/re_subs_probe.json', 0o644)
    print('items', len(out['items']), '| refs', [(r[0], r[2]) for r in out['refs']], '| calls', [(x[0], x[1], x[2][:8]) for x in out['tries']], '| script lines', len(out['paths']))
    print('DONE -> /tmp/re_subs_probe.json')


if __name__ == '__main__':
    main()
