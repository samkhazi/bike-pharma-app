// 28t (Sam 2026-12-14 "part number ke saath part ka photo bhi dikhna he, jitne source ka help lega lele"): photos found on the web for parts
// that had none (tools/partphotos/pp.py: maker shops, parts shops, Google Images with the exact number on the picture's page).
// pp.py publish puts them in FILES_DIR/catalogues/part-photos/<brand>/ and an index <brand>.json { key: [file, size, w, h, src, page] }
// (key = part number in capitals without dashes). Each brand build adds them to its phf (the same photo list as the catalogue's own
// photos), only for numbers with no photo yet: a maker's own photo always wins.
import fs from 'node:fs';
import path from 'node:path';

const pk = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function addFound(cat, slug, catDir, rel = 'catalogues/part-photos') {
  if (!cat || !Array.isArray(cat.d) || cat.ph) return cat;   // a brand with photo pages (ph) shows phf only through them: left as it is
  // our own shop photos are not here: the app shows them itself (28s pnPhBlock) and they win over these
  let web; try { web = JSON.parse(fs.readFileSync(path.join(catDir, 'part-photos', slug + '.json'), 'utf8')); } catch { return cat; }
  if (!web || typeof web !== 'object') return cat;
  if (!cat.phf) cat.phf = {}; if (!cat.phz) cat.phz = [];
  if (!cat.phs) cat.phs = {};   // where a found photo came from: shown under it (m = the maker's shop, s = a parts shop, g = the web)
  const zi = new Map(); let n = 0;
  for (const r of cat.d) {
    const pn = r[5]; if (!pn || cat.phf[pn]) continue;
    const e = web[pk(pn)]; if (!Array.isArray(e) || !e[0] || !(e[1] > 0)) continue;
    const f = path.posix.basename(String(e[0])), p = `${rel}/${slug}/${f}`;
    if (!zi.has(p)) { zi.set(p, cat.phz.length); cat.phz.push(p); }
    cat.phf[pn] = [zi.get(p), 0, +e[1], +e[2] || 400, +e[3] || 400]; cat.phs[pn] = String(e[4] || 'g').slice(0, 1); n++;
  }
  if (cat.info && typeof cat.info === 'object') cat.info.foundPhotos = n;
  return cat;
}
