// 28r (Sam 2026-12-14 "part number ke saath part ka photo bhi dikhna he, jitne source ka help lega lele"): photos found on the web for parts
// that had none (tools/partphotos/pp.py: maker shops, parts shops, Google Images with the exact number on the picture's page).
// pp.py publish puts them in FILES_DIR/catalogues/part-photos/<brand>/ and an index <brand>.json { key: [file, size, w, h, src, page] }
// (key = part number in capitals without dashes). Each brand build adds them to its phf (the same photo list as the catalogue's own
// photos), only for numbers with no photo yet: a maker's own photo always wins.
import fs from 'node:fs';
import path from 'node:path';

const pk = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function addFound(cat, slug, catDir, rel = 'catalogues/part-photos') {
  if (!cat || !Array.isArray(cat.d) || cat.ph) return cat;   // a brand with photo pages (ph) shows phf only through them: left as it is
  // <slug>.json: found for this brand; shop.json: our own product photos (Admin > Add product), by part number, any brand: they win
  const rd = n => { try { const o = JSON.parse(fs.readFileSync(path.join(catDir, 'part-photos', n + '.json'), 'utf8')); return o && typeof o === 'object' ? o : null; } catch { return null; } };
  const own = rd('shop'), web = rd(slug); if (!own && !web) return cat;
  if (!cat.phf) cat.phf = {}; if (!cat.phz) cat.phz = [];
  if (!cat.phs) cat.phs = {};   // where a found photo came from: shown under it (o = our shop's own photo, m = the maker's shop, s = a parts shop, g = the web)
  const zi = new Map(); let n = 0;
  for (const r of cat.d) {
    const pn = r[5]; if (!pn || cat.phf[pn]) continue;
    const k = pk(pn), o = own && own[k], e = Array.isArray(o) ? o : web && web[k]; if (!Array.isArray(e) || !e[0] || !(e[1] > 0)) continue;
    const f = path.posix.basename(String(e[0])), p = `${rel}/${e === o ? 'shop' : slug}/${f}`;
    if (!zi.has(p)) { zi.set(p, cat.phz.length); cat.phz.push(p); }
    cat.phf[pn] = [zi.get(p), 0, +e[1], +e[2] || 400, +e[3] || 400]; cat.phs[pn] = String(e[4] || 'g').slice(0, 1); n++;
  }
  if (cat.info && typeof cat.info === 'object') cat.info.foundPhotos = n;
  return cat;
}
