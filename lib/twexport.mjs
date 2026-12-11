// 28e (Sam 2026-12-11 "same to same data I need ... for TrueWork", card "Haan, poora"): the catalogue for another shop's ERP (Sai Automobiles).
// Only catalogue data leaves this server: the brand books, their diagram/photo files, the cross-brand list, the aftermarket list, tyre/battery
// sizes, diagram number places, and live vehicle-number / chassis answers. Never bills, customers, stock, logins or prices other than MRP.
// The ERP signs every call with its own Ed25519 key; only the PUBLIC key sits in .env (FINDPART_PUBKEYS, base64 of the 32 raw bytes, comma
// separated), so no secret is ever typed or shown on this side.
//   headers: X-TW-Time (unix seconds, within 5 minutes), X-TW-Sig = base64(sign(`${time}\n${METHOD} ${path+query}`))
//   GET  /api/v1/tw/files            -> { files: [[name, size, mtime]] }  name = 'book/<file>.json' or 'catalogues/...'
//   GET  /api/v1/tw/file?f=<name>    -> the file (Range ok). Books are sent as the ERP may keep them (see cleanBook)
//   GET  /api/v1/tw/rc?no=<reg no>   -> RC details + the bike (brand, model, book) from its chassis
//   GET  /api/v1/tw/chassis?vin=     -> the bike for a chassis (as /api/v1/chassis)
//   GET/POST /api/v1/tw/hot?u=<diagram> -> the numbers' places on a diagram (as /api/dghot, for the 'tw' reader)
// TVS: old -> new / alternate numbers come from TVS's dealer sites, whose terms do not let us give them to another business: they are taken
// out of the TVS book (remarks) and out of the cross-brand list (n, r of TVS) before sending.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SPKI = Buffer.from('302a300506032b6570032100', 'hex');
const SKIP = /-(build|app|hot)\.json$/;
const EXTRA = ['fit.json'];   // made on this server in DATA_DIR (xref.json sits with the built books in data/cat)
const TVS_ALT = /\b(old|new|alt(ernate)?|supersed\w*|replac\w*|changed?)\b/i;

export function twExport({ pubkeys, dataDir, publicDir, filesDir, amFile, fitListDir, rcLook, rcSaved, chassis, hot, limited, json, log = () => {} }) {
  const KEYS = String(pubkeys || '').split(',').map(s => s.trim()).filter(Boolean).map(b => {
    try { const raw = Buffer.from(b, 'base64'); return raw.length === 32 ? { id: crypto.createHash('sha256').update(raw).digest('hex').slice(0, 8), k: crypto.createPublicKey({ key: Buffer.concat([SPKI, raw]), format: 'der', type: 'spki' }) } : null; } catch (e) { return null; }
  }).filter(Boolean);
  const seen = new Map();   // signatures used in the last 10 minutes (no replays)

  function who(req, url) {
    const t = +req.headers['x-tw-time'], sig = String(req.headers['x-tw-sig'] || '');
    if (!t || Math.abs(Date.now() / 1000 - t) > 300 || !sig) return null;
    const msg = Buffer.from(`${t}\n${req.method} ${url.pathname}${url.search}`), s = Buffer.from(sig, 'base64');
    const k = KEYS.find(x => { try { return crypto.verify(null, msg, x.k, s); } catch (e) { return false; } });
    if (!k) return null;
    if (req.method === 'POST' || !url.pathname.endsWith('/file')) {   // a file read may be retried with the same signature by a range resume; others may not
      const now = Date.now(); for (const [x, at] of seen) if (now - at > 600e3) seen.delete(x);
      if (seen.has(sig)) return null; seen.set(sig, now);
    }
    return k.id;
  }

  // the books: data/cat (built on this server) wins over public/cat (shipped)
  function books() {
    const out = new Map();
    for (const d of [publicDir && path.join(publicDir, 'cat'), path.join(dataDir, 'cat')]) {
      let l = []; try { l = fs.readdirSync(d); } catch (e) { continue; }
      for (const f of l) if (f.endsWith('.json') && !SKIP.test(f) && !/^(am|am-files|more-files|aftermarket-lists)\.json$/.test(f)) out.set(f, path.join(d, f));
    }
    for (const f of EXTRA) { const p = path.join(dataDir, f); if (fs.existsSync(p)) out.set(f, p); }
    const am = amFile && amFile(); if (am && fs.existsSync(am)) out.set('am.json', am);
    try { for (const f of fs.readdirSync(fitListDir)) if (f.endsWith('.json')) out.set('fit-lists/' + f, path.join(fitListDir, f)); } catch (e) {}
    return out;
  }
  // the catalogue files the books point at (diagrams + photos), nothing else of the files folder (sync raw data, DMS dumps stay here)
  let REF = { sig: '', set: new Set() };
  function refFiles(B) {
    const dg = [...B].filter(([f]) => /^[^/]+\.json$/.test(f));
    const sig = dg.map(([f, p]) => { try { const s = fs.statSync(p); return f + s.size + s.mtimeMs; } catch (e) { return f; } }).join('|');
    if (sig === REF.sig) return REF.set;
    const set = new Set(), put = r => { const m = /^(?:p[fa]|pdf):(catalogues\/[^\0]+?):\d+/.exec(String(r || '')); if (m) set.add(m[1]); };
    for (const [f, p] of dg) {
      try {
        const d = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (f.endsWith('-dg.json')) (d.f || []).forEach(put);
        else (d.phz || []).forEach(z => { if (/^catalogues\//.test(z)) set.add(z); });
      } catch (e) { log('tw refs', f, e.message); }
    }
    return (REF = { sig, set }).set;
  }
  const safeRel = r => { const x = path.posix.normalize('/' + String(r || '')).replace(/^\/+/, ''); return x.split('/').includes('..') ? '' : x; };

  function list() {
    const B = books(), files = [];
    for (const [f, p] of B) { try { const s = fs.statSync(p), buf = bookBuf(f, p); files.push(['book/' + f, buf ? buf.length : s.size, Math.floor(s.mtimeMs)]); } catch (e) {} }   // a cleaned book (TVS, cross list) is listed at its sent size
    for (const r of refFiles(B)) { try { const s = fs.statSync(path.join(filesDir, r)); if (s.isFile()) files.push([r, s.size, Math.floor(s.mtimeMs)]); } catch (e) {} }
    return files.sort((a, b) => a[0] < b[0] ? -1 : 1);
  }

  // TVS book and the cross list without TVS's old -> new numbers; everything else goes as it is
  function cleanBook(f, p) {
    if (f === 'tvs.json') {
      const d = JSON.parse(fs.readFileSync(p, 'utf8'));
      for (const r of d.d || []) if (r[8] && TVS_ALT.test(String(r[8]))) r[8] = '';
      return Buffer.from(JSON.stringify(d));
    }
    if (f === 'xref.json') {
      const d = JSON.parse(fs.readFileSync(p, 'utf8')), ti = (d.b || []).findIndex(b => String(b).toUpperCase() === 'TVS');
      if (ti >= 0) for (const k of ['n', 'r']) for (const pk in d[k] || {}) { delete d[k][pk][ti]; if (!Object.keys(d[k][pk]).length) delete d[k][pk]; }
      return Buffer.from(JSON.stringify(d));
    }
    return null;
  }
  const CLEAN = new Map();   // file -> { mt, size, buf }
  function bookBuf(f, p) {
    const s = fs.statSync(p), c = CLEAN.get(f);
    if (c && c.mt === s.mtimeMs && c.size === s.size) return c.buf;
    const buf = cleanBook(f, p); if (!buf) return null;
    CLEAN.set(f, { mt: s.mtimeMs, size: s.size, buf }); return buf;
  }

  function send(req, res, buf, file, size, mtime) {
    const h = { 'Content-Type': 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-TW-Mtime': String(mtime) };
    const m = /^bytes=(\d+)-(\d*)$/.exec(String(req.headers.range || ''));
    let a = 0, b = size - 1;
    if (m) { a = +m[1]; if (m[2]) b = Math.min(+m[2], size - 1); if (a > b || a >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); } }
    res.writeHead(m ? 206 : 200, { ...h, 'Content-Length': b - a + 1, ...(m ? { 'Content-Range': `bytes ${a}-${b}/${size}` } : {}) });
    if (buf) return res.end(buf.subarray(a, b + 1));
    fs.createReadStream(file, { start: a, end: b }).on('error', () => res.destroy()).pipe(res);
  }

  return async function handle(req, res, url) {
    if (!KEYS.length) { req.resume(); return json(res, 503, { error: 'Not switched on (FINDPART_PUBKEYS in the server .env)' }); }
    const kid = who(req, url);
    if (!kid) { req.resume(); return json(res, 401, { error: 'Not signed by a known key' }); }
    const p = url.pathname.replace(/\/+$/, ''), q = n => String(url.searchParams.get(n) || '').trim();
    try {
      if (p === '/api/v1/tw/hot') return await hot(req, res, url, { id: 'tw:' + kid, role: 'catalogue', name: 'ERP' });
      req.resume();
      if (req.method !== 'GET') return json(res, 405, { error: 'GET only' });
      if (p === '/api/v1/tw/files') {
        if (limited('twl:' + kid, 60, 3600e3)) return json(res, 429, { error: 'Too many calls' });
        return json(res, 200, { files: list() });
      }
      if (p === '/api/v1/tw/file') {
        if (limited('twf:' + kid, 30000, 3600e3)) return json(res, 429, { error: 'Too many calls' });
        const f = q('f');
        if (f.startsWith('book/')) {
          const name = f.slice(5), fp = books().get(name); if (!fp) return json(res, 404, { error: 'No such file' });
          const s = fs.statSync(fp), buf = bookBuf(name, fp);
          return send(req, res, buf, fp, buf ? buf.length : s.size, Math.floor(s.mtimeMs));
        }
        const rel = safeRel(f);
        if (!rel.startsWith('catalogues/') || !refFiles(books()).has(rel)) return json(res, 404, { error: 'No such file' });
        const fp = path.join(filesDir, rel), s = fs.statSync(fp);
        return send(req, res, null, fp, s.size, Math.floor(s.mtimeMs));
      }
      if (p === '/api/v1/tw/chassis') {
        const vin = q('vin').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return json(res, 400, { error: 'vin: the 17-letter chassis number' });
        if (limited('twv:' + kid, 120, 600e3)) return json(res, 429, { error: 'Too many chassis searches, try again in a few minutes' });
        return json(res, 200, { vin, ...(await chassis(vin)) });
      }
      if (p === '/api/v1/tw/rc') {
        const no = q('no').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(no) && !/^\d{2}BH\d{4}[A-Z]{1,2}$/.test(no)) return json(res, 400, { error: 'no: the vehicle number (like MH12AB1234)' });
        if (limited('twr:' + kid, 300, 24 * 3600e3)) return json(res, 429, { error: 'Vehicle number searches for today are used up' });
        // a number this shop already searched costs nothing; a new one is asked once and kept by the ERP (not stored here)
        const r = (rcSaved && rcSaved(no)) || await rcLook(no);
        if (!r || !r.found) return json(res, 200, { no, ...(r || { found: false }) });
        const vin = String(r.chassis || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const bike = /^[A-HJ-NPR-Z0-9]{17}$/.test(vin) ? await chassis(vin).catch(() => null) : null;
        log('tw rc', kid, no.slice(0, 4) + '***', bike && bike.found ? bike.brand + ' ' + (bike.model || '') : '-');
        return json(res, 200, { no, ...r, bike: bike && bike.found ? bike : null });
      }
      return json(res, 404, { error: 'Unknown call' });
    } catch (e) { return json(res, 500, { error: 'Could not answer: ' + String(e && e.message || e).slice(0, 120) }); }
  };
}
