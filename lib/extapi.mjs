// 24zq (Sam 2026-12-01 "mujhe find part ka API dede mere bike surgeon me ohi dalunga"): Find Part for other systems (Bike Surgeon's PHP portals).
// Every call needs the key from the server's .env (FINDPART_API_KEYS, one or more keys, comma separated), sent as the header X-API-Key
// (or ?key= for a quick test). Reads only; 600 calls per 10 minutes per key. Answers are JSON.
//   GET /api/v1/part?pn=DH171023                       -> the part in every brand: name, section, MRP, qty per bike, the bikes and books that list it
//   GET /api/v1/search?q=shocker&brand=Bajaj&model=Pulsar 150&limit=50 -> parts whose name has the words (shop words like shocker, self, patti known);
//        &book=<the book /api/v1/chassis gave> -> only that bike's book
//   GET /api/v1/chassis?vin=MD2A13EY2JCD59266          -> the bike (brand, model, book) from the maker's site, as Find Part opens it
//   GET /api/v1/models                                 -> every brand and its models
// The app's own Find Part (bikepharma.com/app.html, a "catalogue" login) is the full search with diagrams; this API is its data for other systems.
import crypto from 'node:crypto';

const pk = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const norm = s => String(s || '').toLowerCase().replace(/\(old\)/g, '').replace(/\+/g, 'plus').replace(/[^a-z0-9]/g, '');

export function extApi({ keys, look, vinLook, limited, json, log }) {
  const K = String(keys || '').split(',').map(x => x.trim()).filter(x => x.length >= 16);
  const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

  // the bike for a chassis: the maker's site names it; its model code / SKU / name finds our model and book (the app's vinAsk, simpler)
  async function bike(vin) {
    const r = await vinLook(vin);
    if (/^MD2D[A-Z]{3}ZZ/.test(vin) && !(r && r.found)) {   // an old Bajaj chassis (before 2011): letters 6-7 are the model's SKU code (DH = Pulsar 150), its newest book of 2012 or before
      const b = (await look.books()).Bajaj, cd = vin.slice(5, 7), yv = v => +((String(v).match(/\b(19|20)\d\d\b/) || [0])[0]);
      if (b) { const L = b.vars.filter(v => { const k = String(v).match(/ · 00([A-Z]{2})[A-Z0-9]{2}ZZ$/); return k && k[1] === cd && yv(v) && yv(v) <= 2012; }).sort((x, y) => yv(y) - yv(x));
        const ms = [...new Set(L.map(v => b.vmod[v] || String(v).split(' · ')[0]))]; if (ms.length === 1) return { found: true, brand: 'Bajaj', site: 'Old Bajaj chassis, model code ' + cd, year: '', model: ms[0], book: L[0] }; }
    }
    if (!r || r.error || r.none || !r.found) return { found: false, ...(r && r.error ? { error: r.error } : {}), ...(r && r.none ? { note: 'No maker site for this chassis code yet' } : {}) };
    const B = await look.books(), vb = r.vb, b = B[vb] || B[Object.keys(B).find(x => x.toLowerCase() === String(vb).toLowerCase())];
    const out = { found: true, brand: vb, site: r.name || r.model || '', year: r.year || '' };
    if (!b) return out;
    const vm = v => b.vmod[v] || String(v).split(' · ')[0];
    const codes = [String(r.name || '').toUpperCase().match(/\b(00[A-Z0-9]{6})\b/)?.[1], r.mcode, ...String(r.code || '').toUpperCase().split(/[\/,]+/).map(x => x.trim())].filter(x => x && x.length >= 4);
    let v = b.vars.find(x => codes.some(c => { const u = String(x).toUpperCase(); return u.endsWith(' · ' + c) || u.includes('(' + c + ')') || u.includes(' · ' + c + ' '); }));
    if (!v) { const n = norm(String(r.model || '').replace(/\([^)]*\)/g, ' ').replace(/\b(19|20)\d\d\b/g, ' ')); const ms = [...new Set(b.vars.map(vm))].filter(m => n && (norm(m) === n || (norm(m).length > 3 && n.includes(norm(m)))));
      if (ms.length) { const L = Math.max(...ms.map(m => norm(m).length)); const m = ms.find(x => norm(x).length === L); return { ...out, model: m, book: null }; } return out; }
    return { ...out, model: vm(v), book: v };
  }

  async function handle(req, res, url) {
    req.resume();
    if (req.method !== 'GET') return json(res, 405, { error: 'GET only' });
    if (!K.length) return json(res, 503, { error: 'The Find Part API is not switched on (FINDPART_API_KEYS in the server .env)' });
    const key = String(req.headers['x-api-key'] || url.searchParams.get('key') || '');
    if (!K.some(k => same(k, key))) return json(res, 401, { error: 'Wrong or missing API key (header X-API-Key)' });
    const kid = crypto.createHash('sha1').update(key).digest('hex').slice(0, 8);
    if (limited('api:' + kid, 600, 10 * 60 * 1000)) return json(res, 429, { error: 'Too many calls, try again in a few minutes' });
    const p = url.pathname.replace(/\/+$/, ''), q = n => String(url.searchParams.get(n) || '').trim();
    try {
      if (p === '/api/v1/part') {
        const pn = q('pn'); if (pk(pn).length < 4) return json(res, 400, { error: 'pn: the part number (4 letters or more)' });
        const r = await look(pn);
        return json(res, 200, { pn: pn.toUpperCase(), found: r.hits.length > 0, ...(r.twin ? { sameAs: r.twin } : {}),
          parts: r.hits.map(h => ({ brand: h.vb, part: h.part, name: h.desc, section: h.asm, qty: h.qty, mrp: h.mrp || null, models: [...new Set(Object.values(h.vmod))], books: h.vv.slice(0, 40) })),
          ...(r.near && r.near.length ? { didYouMean: r.near.map(x => x.pn) } : {}) });
      }
      if (p === '/api/v1/search') {
        const s = q('q'); if (s.length < 2) return json(res, 400, { error: 'q: the part name (e.g. shocker, clutch plate)' });
        const parts = await look.search(s, { brand: q('brand'), model: q('model'), book: q('book'), limit: q('limit') });
        log && log('api search', kid, s, q('brand'), q('model'), parts.length);
        return json(res, 200, { q: s, brand: q('brand') || null, model: q('model') || null, count: parts.length, parts });
      }
      if (p === '/api/v1/chassis') {
        const vin = pk(q('vin')); if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return json(res, 400, { error: 'vin: the 17-letter chassis number' });
        if (limited('apivin:' + kid, 120, 10 * 60 * 1000)) return json(res, 429, { error: 'Too many chassis searches, try again in a few minutes' });
        return json(res, 200, { vin, ...(await bike(vin)) });
      }
      if (p === '/api/v1/models') return json(res, 200, { brands: await look.models() });
      return json(res, 404, { error: 'Unknown call. Use /api/v1/part, /api/v1/search, /api/v1/chassis or /api/v1/models' });
    } catch (e) { return json(res, 500, { error: 'Could not answer: ' + String(e && e.message || e).slice(0, 120) }); }
  }
  handle.bike = bike;   // 28e: the catalogue export (lib/twexport.mjs) finds the bike the same way
  return handle;
}
