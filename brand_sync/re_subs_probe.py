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
PN = (sys.argv[1] if len(sys.argv) > 1 else '148053/C').strip().upper()

PROBE = r"""
async ([plid, eid, pn]) => {
  const out = {pn, list: null, items: [], scripts: [], snippets: [], tries: []};
  // 1. the parts list, raw, with every expand the UI may use
  const raw = await reGet('partslists/' + encodeURIComponent(plid) + '/parts',
    {'$expand': 'associatedPart,associatedPartsLists,alternatePart', UOMLanguage: 'en-US', effectivity: reEff(eid), '$top': 500, '$skip': 0});
  const its = raw.items || [];
  out.list = {count: its.length, keys: Object.keys(raw)};
  const mine = its.filter(i => (i.attributes || {}).partNumber === pn);
  const flagged = its.filter(i => { const a = i.attributes || {}; return a.hasSubstitute || a.hasAlternate || i.alternatePart || a.hasKit; });
  for (const i of [...mine, ...flagged.filter(x => !mine.includes(x)).slice(0, 4)]) out.items.push(i);
  // 2. the EPC's own scripts: lines that talk about substitutes / supersession / alternates / tree
  const urls = [...new Set([...document.scripts].map(s => s.src).filter(Boolean)
    .concat(performance.getEntriesByType('resource').map(e => e.name).filter(n => /\.js(\?|$)/.test(n))))];
  const kw = /ubstitut|upersed|lternate|treeMode|TreeMode|tree mode|partHistory|PartHistory|interchang/g;
  for (const u of urls) {
    let t = ''; try { t = await (await fetch(u, {credentials: 'include'})).text(); } catch (e) { out.scripts.push([u, 'ERR ' + e]); continue; }
    out.scripts.push([u, t.length]);
    let m, n = 0; kw.lastIndex = 0;
    while ((m = kw.exec(t)) && n < 60) { n++; out.snippets.push([u.split('/').pop().slice(0, 40), t.slice(Math.max(0, m.index - 160), m.index + 160).replace(/\s+/g, ' ')]); }
  }
  // 3. likely calls for this one part (read only GETs)
  const it = mine[0];
  if (it) {
    const ids = {item: it.id, part: ((it.associatedPart || {}).id) || (it.attributes || {}).partId || ''};
    out.ids = ids;
    const cand = [];
    for (const id of [ids.part, ids.item].filter(Boolean)) {
      const e = encodeURIComponent(id);
      for (const s of ['', '/substitutes', '/supersessions', '/supersession', '/supersessionchain', '/supersessionChain', '/substitutechain',
                       '/alternates', '/alternateParts', '/history', '/partHistory', '/tree', '/kits', '/whereused', '/whereUsed'])
        cand.push('parts/' + e + s);
    }
    cand.push('partslists/' + encodeURIComponent(plid) + '/parts/' + encodeURIComponent(it.id) + '/substitutes');
    for (const c of cand) {
      try { const j = await reX(c, {effectivity: reEff(eid), UOMLanguage: 'en-US'}); out.tries.push([c.slice(0, 140), 'OK', JSON.stringify(j).slice(0, 3000)]); }
      catch (e) { out.tries.push([c.slice(0, 140), String(e)]); }
    }
  }
  return out;
}
"""


def main():
    re_ = RoyalEnfield()
    st = re_.state
    # the parts list that has this part, and a model that has that list
    key = next((k for k, v in st['pl'].items() if any(r[1] == PN for r in v['rows']) and v.get('models')), None)
    if not key:
        raise SystemExit(f'{PN}: kisi parts list me nahi mila (state.json)')
    model = st['pl'][key]['models'][0]
    print('part', PN, 'list', key, st['pl'][key]['n'], 'model', model)
    print('row in our data:', [r for r in st['pl'][key]['rows'] if r[1] == PN][0])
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
            out = re_.call(page, PROBE, [t[4], m['id'], PN])
        finally:
            ctx.close()
    f = os.path.join(data_dir('logs'), 're_subs_probe.json')
    json.dump(out, open(f, 'w'), indent=1)
    import shutil; shutil.copy(f, '/tmp/re_subs_probe.json'); os.chmod('/tmp/re_subs_probe.json', 0o644)
    ok = [x[0][-60:] for x in out['tries'] if x[1] == 'OK']
    print('items', len(out['items']), '| scripts', len(out['scripts']), '| script lines', len(out['snippets']), '| calls OK:', ok)
    print('DONE -> /tmp/re_subs_probe.json')


if __name__ == '__main__':
    main()
