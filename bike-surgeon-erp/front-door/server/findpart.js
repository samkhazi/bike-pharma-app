// Find Part, Bike Surgeon's own page (Sam, 1 Dec 2026 23:18 IST, with his screenshots of the job card's parts box and of Bike
// Pharma's Pulsar 150 sections: "सारे कैटलॉग्स आप अब हमारे पोर्टल में ही खुलेगी ... बाइक सर्जन के अंदर आना है सारा ये डेटा ... फास्ट
// करना है"). No Bike Pharma page, logo or loading any more: this front door asks Bike Pharma's server for the catalogue data with
// Bike Surgeon's key (catalogue.js up, vparts.js head), keeps it, and the page (public/fp.*) is drawn here:
//   a bike     its book (the edition of its year: the RC's year when there is one), the book's sections in book order, each with
//              its diagram as a small picture
//   a section  its diagram in full quality and its parts: ref, part number, name, qty, MRP, Bike Surgeon's stock and rack (null: not
//              in our parts list; stk 0: our parts list could not be read)
//   job card   opened from a job card's part push on the Service floor (the parts login, the mechanic manager, the owners): Add
//              puts the part straight into that job card's list (the floor page that opened it, parts.js). Prasad and Sameer have
//              Find Part only there, not in the menu (index.js fpJobCardOnly).
// The diagrams are inside Bike Pharma's catalogue files (pictures in zips, pages of PDF books; cat/<brand>-dg.json says which
// picture each section has). Each is read once and kept on this server's disk (data/fp-cache, the least used dropped over
// FP_CACHE_MB): a picture as it is (its full quality), a PDF page drawn as Bike Pharma's own page draws it (pdftoppm: up to 14
// megapixels, white behind), a small copy for the grid and a screen copy for the section (up to 1400 pixels: sharp on a phone or a
// desk at its size there). A phone gets the small one first, the screen copy when the section opens and the full one only when the
// diagram is opened big, so it opens fast on a weak network (Sam 8 Dec 2026: Find Part was slow on Prasad's Android phone). When a
// book opens, its small copies, then its screen copies and its PDF pages' numbers are made ahead, one at a time, after what the
// phones ask now.
//   GET  /__gate/fp[?jc=<job card>]                 the page (index.js)
//   GET  /__gate/api/fp/jc?jc=<id>                  the job card's bike and its book (or the models to pick from)
//   GET  /__gate/api/fp/ours?jc=<id>&q=             Our stock: the job card's parts with no diagram (oil, consumables, Suzuki)
//   GET  /__gate/api/fp/book?vb=&vm=&v=             a book: its sections and their parts with our stock
//   GET  /__gate/api/fp/models?vb=                  the models of a brand
//   GET  /__gate/api/fp/reg?no=<vehicle number>     the bike of a vehicle number (RC: vehicles.js) and its book
//   GET  /__gate/api/fp/pn?q=<part number>          a part number in every catalogue, with our stock
//   GET  /__gate/api/fp/any?q=<part name>           Find Part's start: our stock items with that name, for any bike
//   GET  /__gate/api/fp/anycat?q=<part name>&n=     Find Part's start: that name in every catalogue (first n lines, with our stock)
//   POST /__gate/api/fp/pick {jc, vb, vm}           the model of the job card's vehicle (as the part push's pick)
//   POST /__gate/api/fp/ed {jc|reg, vb, vm, v}      the book of that vehicle (kept for its next job cards)
//   GET  /__gate/fp/img/<brand>/<diagram>?v=[&t=1|2]  a diagram (t=1: the small copy, t=2: the screen copy)
//   GET  /__gate/api/fp/nums?vb=&fi=&v=             where each number sits on a diagram (its parts' Ref): tap a number, its part
'use strict';
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { execFile } = require('node:child_process');
const catalogue = require('./catalogue');
const vparts = require('./vparts');
const vehicles = require('./vehicles');
const FPS = require('./fpsearch');

const C = catalogue._, V = vparts._;
const env = k => String(process.env[k] || '').trim();
const fail = (status, msg) => Object.assign(new Error(msg), { status });
let db = null;
const one = (sql, ...a) => db.prepare(sql).get(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
let DIR = '', CAP = 0;
function init(d) {
  db = d;
  db.exec('CREATE TABLE IF NOT EXISTS fp_ed (k TEXT PRIMARY KEY, vb TEXT NOT NULL, vm TEXT NOT NULL, vv TEXT NOT NULL, who TEXT, at TEXT NOT NULL)');
  DIR = path.resolve(env('FP_CACHE') || path.join(__dirname, '..', 'data', 'fp-cache'));
  CAP = Math.max(100, Number(env('FP_CACHE_MB')) || 2000) * 1048576;
  try { fs.mkdirSync(path.join(DIR, 'pdf'), { recursive: true }); } catch (e) { console.log('findpart: the picture folder:', e.message); }
  scan();
}

// ---------------- the catalogue's words (as Bike Pharma's page writes them: catTxt, catSecFix, catNice, catFigNm) ------------
const txt = s => String(s == null ? '' : s).replace(/&#(\d{2,6});/g, (m, n) => { try { return String.fromCodePoint(+n); } catch { return ''; } })
  .replace(/&amp;/g, '&').replace(/(?:[\s.]*[∙·•⋅]){2,}[\s.]*|\.{4,}/g, ' ').replace(/\s+/g, ' ').trim();
const secFix = s => String(s || '').replace(/\bALL PARTS \(NO DIAGRAM IN EPC\)/i, 'OTHER PARTS (NO DIAGRAM)').replace(/^KITS \(MATCHED BY PART CODE\)$/i, 'KITS')
  .replace(/^ALL PARTS$/i, 'OTHER PARTS').replace(/\b(REAR|FRONT)(WHEEL|FORK|BRAKE|FENDER|MUDGUARD|VIEW|SHOCK|SUSPENSION|HUB|AXLE|LAMP|PANEL|COWL|CARRIER|SEAT|SPROCKET|DISC|TYRE|RIM|CALIPER|COVER|GUARD)/gi, '$1 $2')
  .replace(/\b([A-Z]{4,}?)(ASSEMBLY|ASSY)\b/gi, '$1 $2');
const nice = s => txt(secFix(s)).toLowerCase().replace(/\b([a-z])/g, c => c.toUpperCase())
  .replace(/\b(Assy|Ks|Es|Lh|Rh|Tsl|Sai|Cdi|Efi|Bsvi|Bsiv|Sbs|Hd|Ns|Oem|Comp|Brkt|Crr|Mtg|Rr|Fr|Dia|Vrl|Ecu|Ii|Iii|Iv|Vi|Abs|Gt|Led|Tvs|Mrp|[A-Z]?\d+[A-Za-z0-9.x/]*|[A-Za-z]{1,6}\d[A-Za-z0-9]*)\b/g, w => w.toUpperCase());
const figName = f => (/^\s*fig\.?\s*(0*|all parts?)\s*$/i.test(f || '') ? 'Other Parts' : f || '');
const yrsText = sp => (!sp ? '' : sp[1] >= 9999 ? `${sp[0]}+` : sp[0] === sp[1] ? String(sp[0]) : `${sp[0]}-${sp[1]}`);
// a book's name without the model's own name in front ("Pulsar 150 · BS6 OBD2B (Apr, 2025)" -> "BS6 OBD2B (Apr, 2025)")
function edName(v, vm) {
  const s = txt(v), m = String(vm || '').toLowerCase().trim();
  if (m && s.toLowerCase().startsWith(m)) { const rest = s.slice(m.length).replace(/^[\s·\-–:,]+/, '').trim(); if (rest) return rest; }
  return s;
}

// ---------------- a model: its books and its sections -------------------------------------------------------------------------
// the books of a model, the newest first (a book with no year last)
function editions(h, vm) {
  return (h.mv.get(vm) || []).map((v, i) => ({ v, i, lab: edName(h.vars[v], vm), full: String(h.vars[v]), sp: h.span.get(v) || null }))
    .sort((a, b) => (b.sp ? b.sp[0] : -1) - (a.sp ? a.sp[0] : -1) || a.i - b.i);
}
const MD = new Map();
function modelData(vb, vm) {
  return V.stale(MD, vb + '|' + vm, 6 * 3600e3, async () => {
    const h = await V.head(vb);
    const vs = h.mv.get(vm);
    if (!vs || !vs.length) throw fail(404, `${vm} is not in the ${h.brand} catalogue.`);
    const S = new Set(vs);
    let rows, mrp;
    if (h.d) { rows = h.d.d.filter(r => Array.isArray(r) && (r[11] || []).some(i => S.has(i))); mrp = h.d.mrp || {}; }
    else { const r = await V.bp('POST', '/api/cat/rows', { b: vb, m: [vm] }); rows = Array.isArray(r.d) ? r.d : []; mrp = r.mrp || {}; }
    const mk = new Map();
    for (const k in mrp) { const v = Number(mrp[k]) || 0, x = C.pk(k); if (v > 0 && x && !mk.has(x)) mk.set(x, v); }
    const pages = new Map();
    for (const r of rows) {
      if (!Array.isArray(r)) continue;
      const mine = (r[11] || []).filter(i => S.has(i));
      if (!mine.length) continue;
      const key = r[0] + '.' + r[2];
      let pg = pages.get(key);
      if (!pg) {
        const bk = h.bk[r[0]] || [];
        pg = { key, g: String(r[2] == null ? '' : r[2]), asm: '', note: txt(bk[2] || ''), rows: [], vs: new Set(), all: new Set(), nofig: true };
        pages.set(key, pg);
      }
      if (!pg.asm && h.asm[r[3]]) pg.asm = String(h.asm[r[3]]);
      const pn = String(r[5] == null ? '' : r[5]).trim(), k = C.pk(pn);
      pg.rows.push({ ref: String(r[4] == null ? '' : r[4]).trim(), pn, k, n: txt(h.desc[r[6]] || ''), q: String(r[7] == null ? '' : r[7]).trim(),
        rem: txt(r[8] || ''), vs: mine, mrp: Number(mrp[pn]) || mrpOf(mk, k) });
      if (r[1] !== -2) pg.nofig = false;   // -2: a line of a price list, no diagram
      for (const v of mine) pg.vs.add(v);
      for (const v of r[11] || []) pg.all.add(v);
    }
    return { vb, vm, brand: h.brand, fw: h.fw || 'Plate', cc: Number(h.cc && h.cc[vm]) || 0, eds: editions(h, vm), pages: [...pages.values()], vars: h.vars, vmod: h.vmod };
  }, 12);
}
// a part's MRP by its number; Yamaha's number with or without its last 00, Hero's with or without its S (as our stock)
function mrpOf(mk, k) {
  if (!k) return 0;
  return mk.get(k) || (k.length === 10 && mk.get(k + '00')) || (k.length === 12 && k.endsWith('00') && mk.get(k.slice(0, 10))) || (/^[0-9A-Z]{6,}S$/.test(k) && mk.get(k.slice(0, -1))) || 0;
}
// the book a vehicle gets: the one kept for it, else the one of its year (a year either side: the RC's year of making and the
// maker's model year differ by one), else the newest
function edPick(md, kept, year) {
  if (kept) { const e = md.eds.find(x => x.full === kept); if (e) return e; }
  if (year) {
    const inY = d => md.eds.filter(x => x.sp && year >= x.sp[0] - d && year <= x.sp[1] + d);
    const a = inY(0); if (a.length) return a[0];
    const b = inY(1); if (b.length) return b[0];
    const any = md.eds.find(x => !x.sp); if (any) return any;
  }
  return md.eds[0];
}

// ---------------- the diagrams of a brand (cat/<brand>-dg.json) --------------------------------------------------------------
const DG = new Map();
function dgOf(vb) {
  return V.stale(DG, vb, 30 * 60000, async old => {
    const got = await V.bpFile(`/cat/${vb}-dg.json`, old && old.tag);
    if (got.same) return old;
    const d = got.d;
    if (!d || !Array.isArray(d.f) || !d.p || typeof d.p !== 'object') throw fail(502, `Bike Pharma's ${vb} diagram list looks different.`);
    return { f: d.f, p: d.p, tag: got.tag, ver: crypto.createHash('sha1').update(JSON.stringify(d.f)).digest('hex').slice(0, 10) };
  }, 12);
}
// the section's picture (Bike Pharma's dgFig): this book's own, else another book of this model with the same plate, else any
// book of these lines (then marked: "Picture from another book")
function figOf(dg, md, pg, v) {
  if (!dg || pg.nofig) return null;
  const has = i => { const x = dg.p[i]; return !!x && typeof x === 'object' && x[pg.g] != null && Number.isInteger(x[pg.g]) && x[pg.g] >= 0 && x[pg.g] < dg.f.length; };
  let w = has(v) ? v : -1;
  if (w < 0) for (const i of pg.vs) if (has(i)) { w = i; break; }
  if (w < 0) for (const i of pg.all) if (has(i)) { w = i; break; }
  if (w < 0) return null;
  return { fi: dg.p[w][pg.g], other: w === v ? '' : txt(md.vars[w] || '') };
}

// ---------------- a book: its sections and their parts, with our stock -------------------------------------------------------
// a section's parts in the order of their Ref, as the diagram numbers them (Sam 2 Dec 8:09 IST, Bike Pharma's list): 1, 2, 2A, 3,
// 10, 10-1, then a lettered Ref (A1), then the parts with no Ref; the same Ref keeps the book's order
const REF_RE = /^([A-Z]*)(\d+)([A-Z]*)(?:[-.](\d+))?/;
function refCmp(a, b) {
  const x = String(a == null ? '' : a).toUpperCase().trim(), y = String(b == null ? '' : b).toUpperCase().trim();
  if (!x || !y) return (!x) - (!y);
  const m = REF_RE.exec(x), n = REF_RE.exec(y);
  if (!m || !n) return (!m) - (!n) || (x < y ? -1 : x > y ? 1 : 0);
  return (m[1] < n[1] ? -1 : m[1] > n[1] ? 1 : 0) || (+m[2] - +n[2]) || (m[3] < n[3] ? -1 : m[3] > n[3] ? 1 : 0)
    || ((+m[4] || 0) - (+n[4] || 0)) || (x < y ? -1 : x > y ? 1 : 0);
}
const BOOK = new Map();
function book(vb, vm, v) {
  return V.cached(BOOK, `${vb}|${vm}|${v}`, 60000, async () => {
    const [md, dg, o] = await Promise.all([modelData(vb, vm), dgOf(vb).catch(e => { console.log('findpart: diagrams of', vb, e.message); return null; }), V.ours().catch(() => null)]);
    const ed = md.eds.find(x => x.v === v) || md.eds[0];
    const secs = [], allPn = new Set();
    let n = 0;
    for (const pg of md.pages) {
      if (!pg.vs.has(ed.v)) continue;
      const seen = new Set(), pk = new Set(), p = [];
      for (const r of pg.rows) {
        if (!r.vs.includes(ed.v)) continue;
        const key = r.ref + '|' + (r.k || '~' + r.n);
        if (seen.has(key)) continue;
        seen.add(key); pk.add(r.k || '~' + r.n); if (r.k) allPn.add(r.k);
        const hit = o && r.k.length >= 4 ? C.stockOf(o.byKey, r.k) : null;
        const st = hit ? hit.reduce((s, x) => s + x.st, 0) : null, rack = hit ? (hit.find(x => x.rack) || {}).rack || '' : '';
        const mrp = r.mrp || (hit ? (hit.find(x => x.mrp) || {}).mrp || 0 : 0);
        p.push([r.ref, r.pn, nice(r.n) || r.pn || '(no name in the catalogue)', r.q, mrp, st, rack, r.rem]);
      }
      if (!p.length) continue;
      p.sort((x, y) => refCmp(x[0], y[0]));
      n++;
      const fig = figOf(dg, md, pg, ed.v), g = `${md.fw} ${pg.g}`.trim();
      secs.push({ id: pg.key, n: nice(pg.asm) || figName(g) || 'Section', tag: pg.g && pg.g.length <= 10 && figName(g) !== 'Other Parts' ? pg.g : String(n),
        fi: fig ? fig.fi : -1, other: fig ? fig.other : '', note: pg.nofig ? pg.note || 'No diagram in the catalogue for these parts.' : '', np: pk.size, p });
    }
    return { vb, vm, brand: md.brand, cc: md.cc, fw: md.fw, v: ed.v, ed: ed.lab, yrs: yrsText(ed.sp), dgv: dg ? dg.ver : '',
      eds: md.eds.map(x => ({ v: x.v, lab: x.lab, yrs: yrsText(x.sp) })), pn: allPn.size, stk: o ? 1 : 0, secs };
  }, 60).then(b => { warm(b); return b; });
}

// ---------------- the pictures: read once from Bike Pharma, kept on this server's disk ---------------------------------------
const which = cmd => { for (const d of String(process.env.PATH || '/usr/local/bin:/usr/bin:/bin').split(':')) { const f = path.join(d, cmd); try { fs.accessSync(f, fs.constants.X_OK); return f; } catch { /* not here */ } } return ''; };
const T = { at: 0, pdftoppm: '', pdfinfo: '', pdftotext: '', im: '' };
function tools() {
  if (Date.now() - T.at < 60000) return T;
  T.pdftoppm = which('pdftoppm'); T.pdfinfo = which('pdfinfo'); T.pdftotext = which('pdftotext'); T.im = which('magick') || which('convert'); T.at = Date.now();
  return T;
}
const exec = (cmd, args, ms) => new Promise((ok, no) => execFile(cmd, args, { timeout: ms || 90000, maxBuffer: 8 << 20, windowsHide: true },
  (e, out, err) => (e ? no(Object.assign(new Error(String(err || e.message).trim().slice(0, 300) || 'failed'), { code: e.code })) : ok(String(out || '')))));
// one picture job at a time per picture; two at once in all (FP_JOBS); a picture asked for now goes before the ones made ahead
const RUN = new Map();
const once = (k, fn) => { let p = RUN.get(k); if (!p) { p = Promise.resolve().then(fn).finally(() => RUN.delete(k)); RUN.set(k, p); } return p; };
const JOBS = Math.min(6, Math.max(1, Number(env('FP_JOBS')) || 2));
let busy = 0;
const QH = [], QL = [];
async function slot(fn, low) {
  if (busy >= JOBS) await new Promise(r => (low ? QL : QH).push(r));
  busy++;
  try { return await fn(); } finally { busy--; const n = QH.shift() || QL.shift(); if (n) n(); }
}
const sha = s => crypto.createHash('sha1').update(String(s)).digest('hex');
const exists = f => fsp.stat(f).then(x => x.isFile() && x.size > 0, () => false);
// the folder's size, the least used pictures dropped over FP_CACHE_MB (and when the disk has less than FP_MIN_FREE_MB free)
const SZ = { n: 0, ready: false, pruning: false, at: 0 };
async function walk(fn) {
  for (const d of await fsp.readdir(DIR).catch(() => [])) {
    const p = path.join(DIR, d);
    for (const f of await fsp.readdir(p).catch(() => [])) { const x = path.join(p, f); const st = await fsp.stat(x).catch(() => null); if (st && st.isFile()) await fn(x, st); }
  }
}
function scan() { SZ.n = 0; walk((f, st) => { SZ.n += st.size; }).then(() => { SZ.ready = true; prune(); }, () => { SZ.ready = true; }); }
async function lowDisk() {
  try { const s = await fsp.statfs(DIR); return s.bavail * s.bsize < (Number(env('FP_MIN_FREE_MB')) || 1500) * 1048576; } catch { return false; }
}
async function prune() {
  if (!SZ.ready || SZ.pruning || Date.now() - SZ.at < 30000) return;
  const low = await lowDisk();
  if (SZ.n <= CAP && !low) return;
  SZ.pruning = true; SZ.at = Date.now();
  try {
    const list = [];
    await walk((f, st) => { if (!f.endsWith('.part')) list.push([st.mtimeMs, st.size, f]); });
    list.sort((a, b) => a[0] - b[0]);
    let total = list.reduce((s, x) => s + x[1], 0);
    const goal = low ? total / 2 : CAP * 0.8;
    for (const [, size, f] of list) { if (total <= goal) break; if (await fsp.unlink(f).then(() => true, () => false)) total -= size; }
    SZ.n = total;
  } finally { SZ.pruning = false; }
}
const added = n => { SZ.n += n; if (SZ.n > CAP) prune(); };
const touch = f => fsp.stat(f).then(st => { if (Date.now() - st.mtimeMs > 6 * 3600e3) { const t = new Date(); return fsp.utimes(f, t, t); } }).catch(() => {});
async function put(file, buf) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.part`;
  await fsp.writeFile(tmp, buf); await fsp.rename(tmp, file); added(buf.length);
}
// Bike Pharma's catalogue files: only its catalogues folder, the way its own page reads them (/api/files/read)
function relOk(rel) { const r = String(rel || ''); return r.startsWith('catalogues/') && !r.split('/').includes('..') && !r.includes('\0'); }
async function bpRead(rel, off, len, a85) {
  if (!relOk(rel)) throw fail(404, 'Not a catalogue file.');
  const r = await C.up('GET', `/api/files/read?path=${encodeURIComponent(rel)}&offset=${off}&length=${len}${a85 ? '&a85=1' : ''}`, { accept: '*/*' });
  if (r.statusCode !== 200) {
    r.resume();
    throw fail(r.statusCode === 404 ? 404 : r.statusCode === 401 || r.statusCode === 403 ? 503 : 502, r.statusCode === 404 ? "This diagram's file is not on Bike Pharma's server."
      : r.statusCode === 401 || r.statusCode === 403 ? "Bike Pharma's catalogue did not take Bike Surgeon's key. Owner: run bash /root/bs-erp-update.sh catalogue" : `Bike Pharma's catalogue answered ${r.statusCode}. Try again in a minute.`);
  }
  return C.read(r, len + 4096);
}
// ASCII85 text (a picture inside a KTM book) -> the JPEG's own bytes (when Bike Pharma sent the text itself)
function a85(b) {
  let s = b.toString('latin1').replace(/\s+/g, ''); if (s.startsWith('<~')) s = s.slice(2);
  const e = s.indexOf('~>'); if (e < 0) return null; s = s.slice(0, e);
  const out = []; let acc = 0, k = 0;
  const put4 = (v, c) => { for (let j = 0; j < c; j++) out.push((v >>> (24 - 8 * j)) & 255); };
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 122 && k === 0) { out.push(0, 0, 0, 0); continue; }
    if (c < 33 || c > 117) return null;
    acc = acc * 85 + (c - 33); if (++k === 5) { put4(acc >>> 0, 4); acc = 0; k = 0; }
  }
  if (k) { for (let j = k; j < 5; j++) acc = acc * 85 + 84; put4(acc >>> 0, k - 1); }
  return Buffer.from(out);
}
const kind = b => (!b || b.length < 12 ? '' : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 ? 'image/png' : b[0] === 0xFF && b[1] === 0xD8 ? 'image/jpeg'
  : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : /<svg[\s>]/.test(b.toString('utf8', 0, Math.min(b.length, 600))) ? 'image/svg+xml' : '');
// a PDF book (alone, or inside a zip as it is): fetched once, in pieces of 16 MB (Bike Pharma sends up to 32 MB at a time)
async function pdfFile(rel, off, len) {
  const f = path.join(DIR, 'pdf', sha(`${rel}:${off}:${len}`) + '.pdf');
  if (await exists(f)) { touch(f); return f; }
  return once('pdf|' + f, async () => {
    if (await exists(f)) return f;
    if (len > 400 * 1048576) throw fail(502, 'This catalogue book is too big to read.');
    await fsp.mkdir(path.dirname(f), { recursive: true });
    const tmp = `${f}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.part`;
    const fh = await fsp.open(tmp, 'w');
    try {
      const CH = 16 * 1048576;
      for (let at = 0; at < len; at += CH) {
        const n = Math.min(CH, len - at), b = await bpRead(rel, off + at, n);
        if (b.length !== n) throw fail(502, 'A catalogue book came in short. Try again.');
        if (at === 0 && b.toString('latin1', 0, 1024).indexOf('%PDF') < 0) throw fail(502, 'This catalogue book is not a PDF.');
        await fh.write(b, 0, b.length, at);
      }
    } catch (e) { await fh.close().catch(() => {}); await fsp.unlink(tmp).catch(() => {}); throw e; }
    await fh.close(); await fsp.rename(tmp, f); added(len);
    return f;
  });
}
// a page's size as drawn (its crop box, turned when the page is turned)
const PGS = new Map();
async function pageSize(f, pg) {
  const k = f + '|' + pg; if (PGS.has(k)) return PGS.get(k);
  const out = await exec(tools().pdfinfo, ['-f', String(pg), '-l', String(pg), '-box', f], 30000);
  const box = new RegExp(`Page\\s+${pg}\\s+CropBox:\\s+([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)`).exec(out);
  const size = new RegExp(`Page\\s+${pg}\\s+size:\\s+([\\d.]+)\\s+x\\s+([\\d.]+)`).exec(out);
  const rot = new RegExp(`Page\\s+${pg}\\s+rot:\\s+(-?\\d+)`).exec(out);
  let w = box ? Math.abs(+box[3] - +box[1]) : size ? +size[1] : 0, h = box ? Math.abs(+box[4] - +box[2]) : size ? +size[2] : 0;
  if (!(w > 0 && h > 0)) throw fail(502, 'This page of the catalogue book could not be read.');
  if (rot && Math.abs(+rot[1]) % 180 === 90) [w, h] = [h, w];
  if (PGS.size > 5000) PGS.clear();
  PGS.set(k, { w, h });
  return { w, h };
}
const SMALL = 520;   // the grid's picture: its longer side, in pixels
async function pdfPic(m, size, out, low) {
  const t = tools(); if (!t.pdftoppm || !t.pdfinfo) throw fail(503, 'This server cannot draw PDF diagrams yet. Owner: run bash /root/bs-erp-update.sh');
  const f = await pdfFile(m[1], +m[2], +m[3]), pg = +m[4], { w, h } = await pageSize(f, pg);
  const x0 = Math.min(1, Math.max(0, +m[5])), y0 = Math.min(1, Math.max(0, +m[6])), x1 = Math.min(1, Math.max(x0, +m[7])), y1 = Math.min(1, Math.max(y0, +m[8]));
  const cw = Math.max(1, (x1 - x0) * w), ch = Math.max(1, (y1 - y0) * h);
  const sc = size === 'small' ? Math.min(5, SMALL / Math.max(cw, ch)) : size === 'screen' ? Math.min(5, SCREEN / Math.max(cw, ch)) : Math.min(5, Math.sqrt(14e6 / (cw * ch)));
  const jpg = size === 'small';   // the screen copy and the full one as PNG (a drawing's lines stay clean); see picture()
  const pre = `${out}.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  await slot(() => exec(t.pdftoppm, ['-f', String(pg), '-l', String(pg), '-cropbox', '-r', (72 * sc).toFixed(3), '-x', String(Math.round(x0 * w * sc)), '-y', String(Math.round(y0 * h * sc)),
    '-W', String(Math.max(1, Math.round(cw * sc))), '-H', String(Math.max(1, Math.round(ch * sc))), ...(jpg ? ['-jpeg', '-jpegopt', 'quality=78'] : ['-png']), '-singlefile', f, pre], 120000), low);
  const made = pre + (jpg ? '.jpg' : '.png'), st = await fsp.stat(made).catch(() => null);
  if (!st || !st.size) throw fail(502, 'This diagram could not be drawn.');
  await fsp.rename(made, out); added(st.size);
}
// a picture's smaller copy, px on its longer side (white behind a see-through picture): a JPEG (quality q), or a PNG of 64 colours
// (fmt 'png8': a drawing's lines stay clean and it is small); false when it cannot be made (the picture itself is sent then)
async function shrinkOf(full, out, px, low, fmt = 'jpg', q = 78) {
  const t = tools();
  if (!t.im) return false;
  const tmp = `${out}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.${fmt === 'png8' ? 'png' : 'jpg'}`;
  try {
    await slot(() => exec(t.im, ['-define', `jpeg:size=${px * 2}x${px * 2}`, full + '[0]', '-thumbnail', `${px}x${px}>`, '-background', 'white', '-alpha', 'remove', '-alpha', 'off',
      '-strip', ...(fmt === 'png8' ? ['+dither', '-colors', '64', 'PNG8:' + tmp] : ['-quality', String(q), 'jpg:' + tmp])], 60000), low);
    const st = await fsp.stat(tmp); if (!st.size) throw new Error('empty');
    await fsp.rename(tmp, out); added(st.size); return true;
  } catch (e) { await fsp.unlink(tmp).catch(() => {}); console.log('findpart: smaller picture not made:', e.message.slice(0, 160)); return false; }
}
// a heavy picture's screen copy: the smaller of a JPEG (a photo) and a 64-colour PNG (a drawing); 'same' when neither is smaller
// than the picture itself (max bytes)
async function screenOf(src, out, low, max) {
  const a = out + '.a', b = out + '.b';
  const sz = async (made, f) => (made ? (await fsp.stat(f).catch(() => ({ size: Infinity }))).size : Infinity);
  const sa = await sz(await shrinkOf(src, a, SCREEN, low, 'jpg', 82), a), sb = await sz(await shrinkOf(src, b, SCREEN, low, 'png8'), b);
  const best = sa <= sb ? a : b, n = Math.min(sa, sb);
  await fsp.unlink(best === a ? b : a).catch(() => {});
  if (!(n < max)) { await fsp.unlink(best).catch(() => {}); return 'same'; }
  await fsp.rename(best, out); return true;
}
const SCREEN = 1400, KEEP = 250 * 1024;   // the screen copy: its longer side; a picture up to KEEP bytes is its own screen copy
const kindOf = f => fsp.open(f, 'r').then(async fh => { try { const b = Buffer.alloc(600), { bytesRead } = await fh.read(b, 0, 600, 0); return kind(b.subarray(0, bytesRead)); } finally { await fh.close(); } }, () => '');
// the file of a diagram, made when it is not on the disk yet: size 'full' (the picture as it is, a PDF page up to 14 megapixels),
// 'small' (the grid's) or 'screen' (the section's)
async function picture(ref, size, low) {
  const id = sha(ref), dir = path.join(DIR, id.slice(0, 2)), file = path.join(dir, id + (size === 'small' ? '-s' : size === 'screen' ? '-m' : '') + '.img');
  const full = path.join(dir, id + '.img'), same = path.join(dir, id + '-m.same');
  if (await exists(file)) { touch(file); return file; }
  if (size === 'screen' && await exists(same) && await exists(full)) { touch(same); touch(full); return full; }
  return once(file, async () => {
    if (await exists(file)) return file;
    await fsp.mkdir(dir, { recursive: true });
    let m = /^pdf:(.+):(\d+):(\d+):(\d+):([\d.]+),([\d.]+),([\d.]+),([\d.]+)$/.exec(ref);
    if (m) {
      if (!relOk(m[1])) throw fail(404, 'Not a catalogue file.');
      await pdfPic(m, size, file, low);
      // a page's screen copy: PNG; a heavy one as the smaller of a JPEG and a 64-colour PNG (screenOf)
      const st = size === 'screen' ? await fsp.stat(file) : null;
      if (st && st.size > KEEP && (await screenOf(file, file + '.n', low, st.size)) === true) await fsp.rename(file + '.n', file);
      return file;
    }
    m = /^p([fa]):(.+):(\d+):(\d+)$/.exec(ref);
    if (!m) throw fail(404, 'This diagram is of a kind Find Part cannot show yet.');
    if (!(await exists(full))) {
      await once(full + '|get', async () => {
        if (await exists(full)) return;
        if (+m[4] > 64 * 1048576) throw fail(502, 'This diagram is too big.');
        let b = await bpRead(m[2], +m[3], +m[4], m[1] === 'a');
        if (m[1] === 'a' && !(b[0] === 0xFF && b[1] === 0xD8)) b = a85(b);
        if (!kind(b)) throw fail(502, 'This diagram could not be read from the catalogue file.');
        await put(full, b);
      });
    }
    if (size === 'full') return full;
    if (size === 'small') return (await shrinkOf(full, file, SMALL, low)) ? file : full;
    const st = await fsp.stat(full);
    const made = st.size <= KEEP || (await kindOf(full)) === 'image/svg+xml' ? 'same' : await screenOf(full, file, low, st.size);
    if (made === 'same') await put(same, Buffer.from('1'));
    return made === true ? file : full;
  });
}
// a book's pictures made ahead, one at a time, after what the phones ask for now: the small ones (the grid), then the screen
// copies and a PDF page's numbers (a section then opens at once)
const WARM = new Set();
function warm(b) {
  if (!b || !b.dgv || WARM.has(b.vb + '|' + b.vm + '|' + b.v) || !catalogue.on()) return;
  WARM.add(b.vb + '|' + b.vm + '|' + b.v); if (WARM.size > 400) WARM.clear();
  const fis = [...new Set(b.secs.map(s => s.fi).filter(x => x >= 0))].slice(0, 120);
  (async () => {
    const dg = await dgOf(b.vb).catch(() => null); if (!dg) return;
    for (const fi of fis) { const ref = dg.f[fi]; if (typeof ref === 'string') await picture(ref, 'small', true).catch(() => null); }
    for (const fi of fis) {
      const ref = dg.f[fi]; if (typeof ref !== 'string') continue;
      await picture(ref, 'screen', true).catch(() => null);
      // a PDF page's numbers from its own text, here; not Bike Pharma's places of a picture: asking for those can start its number
      // reader (only for a section someone opens, as before)
      if (ref.startsWith('pdf:')) await pdfNums(ref).catch(() => null);
    }
  })();
}

// ---------------- the numbers on a diagram ------------------------------------------------------------------------------------
// Sam 2 Dec 8:09 IST, with Bike Pharma's Pulsar 150 crankshaft: "उसका प्रीव्यू देखो कितना क्लीन ... आइडेंटिफ़ाई कर रहा है कि किस कौन-से पे
// कौन-सा है": a yellow box on each number of the diagram; tapping a number picks its part, picking a part lights its number. The places
// are fractions of the drawn diagram (the picture as it is, or the PDF page's part as pdfPic draws it):
//   tx    the numbers printed in a PDF page's own text (read here with pdftotext, the way Bike Pharma's page reads them with pdf.js)
//   toks  Bike Pharma's places (its reader's, or the maker's own site's; /api/dghot, only read), lo its unsure ones, ed its Admin's fixes
const HS_RE = /^[A-Z]?\d{1,3}[A-Z]?(?:-\d{1,2})?$/;
const unent = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// pdftotext -bbox: the words of the page with their boxes (points from the top left of the page as drawn, turned with the page)
function pdfWordNums(html, W, H, cx0, cy0, cx1, cy1) {
  const it = [], re = /<word xMin="([-\d.]+)" yMin="([-\d.]+)" xMax="([-\d.]+)" yMax="([-\d.]+)">([^<]*)<\/word>/g;
  for (let w; (w = re.exec(html)) && it.length < 40000;) { const s = unent(w[5]).trim(); if (s) it.push({ s, x0: +w[1], y0: +w[2], x1: +w[3], y1: +w[4], h: +w[4] - +w[2] }); }
  const nums = [], words = [];
  for (const o of it) {
    const parts = o.s.split('/').filter(Boolean), got = []; let at = 0, all = true;
    for (const p of parts) {
      const i = o.s.indexOf(p, at), t = p.toUpperCase(); at = i + p.length;
      if (!HS_RE.test(t)) { all = false; continue; }
      got.push({ t, x0: o.x0 + (o.x1 - o.x0) * i / o.s.length, x1: o.x0 + (o.x1 - o.x0) * (i + p.length) / o.s.length, y0: o.y0, y1: o.y1, h: o.h });
    }
    if (all && got.length) nums.push(...got); else if (/[A-Za-z]{2}|\d{4}/.test(o.s)) words.push(o);
  }
  // only the drawing's numbers: not a table's (a name or a part number on the same line), not the page number or a title (other size)
  const c = nums.filter(n => n.h > 0 && n.x0 >= 0 && n.y0 >= 0 && n.x1 <= W + 1 && n.y1 <= H + 1
    && !words.some(w => Math.abs((w.y0 + w.y1) / 2 - (n.y0 + n.y1) / 2) < 0.5 * n.h && w.x0 - n.x1 < 7 * n.h && n.x0 - w.x1 < 7 * n.h));
  if (!c.length) return [];
  const hc = new Map(); for (const n of c) { const k = Math.round(n.h * 4); hc.set(k, (hc.get(k) || 0) + 1); }
  const hm = [...hc.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0] / 4, cw = cx1 - cx0, ch = cy1 - cy0;
  if (!(cw > 0 && ch > 0)) return [];
  const q = v => Math.round(v * 1e4) / 1e4;
  return c.filter(n => Math.abs(n.h - hm) <= 0.22 * hm)
    .map(n => [n.t, q((n.x0 / W - cx0) / cw), q((n.y0 / H - cy0) / ch), q((n.x1 / W - cx0) / cw), q((n.y1 / H - cy0) / ch)])
    .filter(t => t[3] > 0 && t[4] > 0 && t[1] < 1 && t[2] < 1).slice(0, 600);
}
// a PDF page's numbers, read once and kept with its pictures
async function pdfNums(ref) {
  const m = /^pdf:(.+):(\d+):(\d+):(\d+):([\d.]+),([\d.]+),([\d.]+),([\d.]+)$/.exec(ref);
  if (!m || !relOk(m[1])) return [];
  const id = sha('nums|' + ref), file = path.join(DIR, id.slice(0, 2), id + '-n.json');
  const had = await fsp.readFile(file, 'utf8').then(t => JSON.parse(t), () => null);
  if (Array.isArray(had)) { touch(file); return had; }
  return once(file, async () => {
    const t = tools(); if (!t.pdftotext || !t.pdfinfo) return [];
    const f = await pdfFile(m[1], +m[2], +m[3]), pg = +m[4], { w, h } = await pageSize(f, pg);
    const html = await slot(() => exec(t.pdftotext, ['-f', String(pg), '-l', String(pg), '-bbox', '-cropbox', f, '-'], 60000));
    const list = pdfWordNums(html, w, h, Math.min(1, Math.max(0, +m[5])), Math.min(1, Math.max(0, +m[6])), Math.min(1, +m[7]), Math.min(1, +m[8]));
    await put(file, Buffer.from(JSON.stringify(list)));
    return list;
  });
}
// Bike Pharma's places of a diagram's numbers (GET only: a diagram it has not read yet stays without them here)
const fr = v => typeof v === 'number' && v >= -0.02 && v <= 1.02;
const tokOk = t => Array.isArray(t) && t.length >= 5 && /^[A-Z0-9][A-Z0-9 ./-]{0,9}$/i.test(String(t[0])) && t.slice(1, 5).every(fr);
const toks = a => (Array.isArray(a) ? a.filter(tokOk).slice(0, 800).map(t => [String(t[0]).toUpperCase().replace(/\s+/g, ''), ...t.slice(1, 5).map(Number)]) : []);
const eds = a => (Array.isArray(a) ? a.filter(e => e && ((e.a === 'add' && /^[A-Z0-9][A-Z0-9 ./-]{0,9}$/i.test(String(e.t)) && Array.isArray(e.b) && e.b.length === 4 && e.b.every(fr))
  || (e.a === 'del' && Array.isArray(e.p) && e.p.length >= 2 && e.p.slice(0, 2).every(fr)))).slice(-600)
  .map(e => (e.a === 'add' ? { a: 'add', t: String(e.t).toUpperCase().replace(/\s+/g, ''), b: e.b.map(Number) } : { a: 'del', p: e.p.slice(0, 2).map(Number) })) : []);
async function bpHot(ref) {
  const r = await C.up('GET', `/api/dghot?u=${encodeURIComponent(ref)}&ocr=1`, { accept: 'application/json', 'accept-encoding': 'gzip' });
  if (r.statusCode === 404) { r.resume(); return { toks: null, lo: [], ed: [], nf: 1 }; }
  if (r.statusCode === 429) { r.resume(); return { toks: null, lo: [], ed: [], off: 'busy' }; }
  if (r.statusCode !== 200) { r.resume(); throw fail(502, `Bike Pharma's catalogue answered ${r.statusCode}.`); }
  let buf = await C.read(r, 8e6);
  if (/gzip/i.test(String(r.headers['content-encoding'] || ''))) buf = zlib.gunzipSync(buf);
  const d = JSON.parse(buf.toString('utf8')) || {};
  return { toks: Array.isArray(d.toks) ? toks(d.toks) : null, lo: toks(d.lo), ed: eds(d.ed), off: d.off ? String(d.off).slice(0, 120) : d.need ? 'need' : '', site: d.site ? 1 : 0 };
}
// kept 6 hours (Bike Pharma's Admin may fix a number); a diagram not read yet is asked again after 10 minutes (Bike Pharma busy: 15 s)
const HOT = new Map();
function hotOf(ref) {
  const e = HOT.get(ref);
  if (e && e.v && Date.now() - e.at < (e.v.toks ? 6 * 3600e3 : e.v.off === 'busy' ? 15e3 : 600e3)) return Promise.resolve(e.v);
  if (e && e.busy) return e.busy;
  const n = { v: e ? e.v : null, at: 0, busy: null };
  if (HOT.size > 3000) HOT.clear();
  HOT.set(ref, n);
  n.busy = bpHot(ref).then(v => { n.v = v; n.at = Date.now(); n.busy = null; return v; },
    x => { n.busy = null; if (n.v) return n.v; HOT.delete(ref); throw x; });
  return n.busy;
}
async function numsOf(ref) {
  const [tx, hot] = await Promise.all([ref.startsWith('pdf:') ? pdfNums(ref).catch(e => { console.log('findpart: numbers of a page:', e.message.slice(0, 160)); return []; }) : [],
    hotOf(ref).catch(e => ({ toks: null, lo: [], ed: [], off: String(e.message || e).slice(0, 120) }))]);
  return { tx, toks: hot.toks, lo: hot.lo, ed: hot.ed, nf: hot.nf ? 1 : 0, off: hot.off || '', site: hot.site || 0 };
}

// ---------------- who may open it --------------------------------------------------------------------------------------------
// the menu's Find Part: the owners and the logins that have it (Logins: the Find Part tick); a job card's: the owners, the parts
// login and the mechanic manager of the Service floor (vparts.js)
const ACC = new Map();
async function access(s, h) {
  const hit = ACC.get(s.token);
  if (hit && Date.now() - hit.at < 60000) return hit.a;
  const cat = !!s.owner || h.toolOk(s, 'cat');
  let jc = !!s.owner, down = null;
  if (!jc) {
    try { const me = await h.floorMe(s); jc = !!me && (me.role === 'owner' || !!me.mech || !!me.pp); }
    catch (e) { if (!cat) throw e; down = e; }   // the Service floor not answering: the menu's Find Part still opens
  }
  const a = { owner: !!s.owner, cat, jc, down };
  if (!down) { if (ACC.size > 500) ACC.clear(); ACC.set(s.token, { a, at: Date.now() }); }
  return a;
}
async function need(s, h, what) {
  const a = await access(s, h);
  if (what === 'jc' && !a.jc && a.down) throw a.down;
  if (what === 'jc' ? a.jc : what === 'cat' ? a.cat : a.cat || a.jc) return a;
  throw fail(403, what === 'jc' ? "A job card's Find Part is for the parts login, the mechanic manager and the owners." : 'Find Part is not on for your login. The owner can switch it on in Logins.');
}
const OFF_MSG = "Find Part is not switched on here yet. Owner: run bash /root/bs-erp-update.sh catalogue";

// ---------------- the answers ---------------------------------------------------------------------------------------------------
function send(req, res, status, v) {
  const raw = Buffer.from(JSON.stringify(v)), gz = raw.length > 1400 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  const b = gz ? zlib.gzipSync(raw, { level: 6 }) : raw;
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': b.length, vary: 'accept-encoding',
    'x-content-type-options': 'nosniff', ...(gz ? { 'content-encoding': 'gzip' } : {}) });
  res.end(b);
}
const kept = k => { const r = one('SELECT vb, vm, vv FROM fp_ed WHERE k = ?', k); return r || null; };
// a vehicle (a job card's, or a number typed): its bike as the part push finds it, and the bike's book
async function bikeBook(j, key) {
  const b = await V.bikeOf(j);
  if (!b.bike) return { src: b.src, bike: null, pick: b.pick };
  const md = await modelData(b.bike.vb, b.bike.vm), k = kept(key);
  const ed = edPick(md, k && k.vb === b.bike.vb && k.vm === b.bike.vm ? k.vv : '', b.bike.year);
  return { src: b.src, bike: b.bike, pick: null, book: await book(b.bike.vb, b.bike.vm, ed.v) };
}
async function jcAnswer(id) {
  const j = await V.jcOf(id);
  const base = { jc: j.id, plate: j.p };
  if (!catalogue.on()) return { ...base, off: true, msg: OFF_MSG };
  return { ...base, ...(await bikeBook(j, V.pickKey(j))) };
}
async function regAnswer(no, who) {
  const reg = vehicles.clean(no);
  if (!vehicles.isReg(reg)) throw fail(400, 'Type the full vehicle number, like KA17AB1234.');
  if (!catalogue.on()) return { reg, off: true, msg: OFF_MSG };
  const rc = await vehicles.rcFor(reg, who);
  const j = { id: 0, p: reg, mk: '', mo: '' };
  const out = await bikeBook(j, reg);
  return { reg, rc: rc.found ? { maker: String(rc.maker || ''), model: String(rc.model || ''), year: String(rc.mfg || rc.year || rc.regDate || rc.regdate || '').slice(0, 30) } : null, rcErr: rc.found ? '' : rc.error || '', ...out };
}
// a part number in every catalogue (Bike Pharma's pnlook), with our stock and the books it is in
async function pnAnswer(q) {
  const k = C.pk(q);
  if (k.length < 4) throw fail(400, 'Type at least 4 letters or numbers of the part number.');
  // Bike Pharma answers { hits: [{ vb: 'Honda' (the brand's name), part, desc, asm, qty, mrp, vv: [books], vmod: { book: model } }], twin }
  const [r, o] = await Promise.all([V.bp('GET', `/api/pnlook?q=${encodeURIComponent(k.slice(0, 40))}`), V.ours().catch(() => null)]);
  const hits = Array.isArray(r && r.hits) ? r.hits : [];
  const slug = name => { const n = String(name || '').toLowerCase().trim(); const b = V.BRAND_LIST.find(x => x.brand.toLowerCase() === n || x.vb === n); return b ? b.vb : ''; };
  const out = [];
  for (const x of hits.slice(0, 60)) {
    const pk = C.pk(x.part || x.pk || ''); if (!pk) continue;
    const hit = o ? C.stockOf(o.byKey, pk) : null, vm = x.vmod && typeof x.vmod === 'object' ? x.vmod : {};
    const models = [...new Set((Array.isArray(x.vv) ? x.vv : []).map(v => String(vm[v] || '').trim()).filter(Boolean))].slice(0, 40);
    out.push({ vb: slug(x.vb), brand: String(x.vb || ''), pn: String(x.part || ''), n: nice(x.desc || ''), sec: nice(x.asm || ''), q: String(x.qty == null ? '' : x.qty),
      mrp: Number(x.mrp) || (hit ? (hit.find(y => y.mrp) || {}).mrp || 0 : 0), st: hit ? hit.reduce((s, y) => s + y.st, 0) : null, rack: hit ? (hit.find(y => y.rack) || {}).rack || '' : '', models });
  }
  return { q: String(q).slice(0, 40), twin: r && r.twin ? String(r.twin) : '', n: out.length, stk: o ? 1 : 0, lines: out };
}
// Our stock (Sam 2 Dec, the parts request flow, Figma 514:7): a job card's parts with no diagram (oil, consumables) and Suzuki's (no
// catalogue yet): every item of Bike Surgeon's stock list by its name, part number or bar code; the bike's brand and the ones in
// stock first. Add there puts the item in the job card's list as it is in our stock (its part number, else its name).
async function oursAnswer(id, q) {
  const j = await V.jcOf(id), o = await V.ours();
  const query = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 60), vb = V.brandOf(`${j.mk} ${j.mo}`);
  if (query.length < 2) return { jc: j.id, q: query, n: 0, more: false, lines: [] };
  const qk = C.pk(query), num = qk.length >= 3 && /\d/.test(qk), words = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const sing = w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
  const found = [];
  for (const p of o.list) {
    const n = p.n.toLowerCase(), nw = n.split(/[^a-z0-9]+/).filter(Boolean), ks = [C.pk(p.sn), C.pk(p.bc)].filter(Boolean);
    let sc = 0;
    if (num && ks.some(k => k.includes(qk))) sc = ks.includes(qk) ? 4 : 3;
    else if (words.length && words.every(w => nw.some(x => x.startsWith(sing(w))))) sc = 2;
    else if (words.length && words.every(w => n.includes(sing(w)))) sc = 1;
    if (sc) found.push([sc + (vb && p.vb === vb ? 0.5 : 0) + (p.st > 0 ? 0.25 : 0), p]);
  }
  found.sort((a, b) => b[0] - a[0] || a[1].n.localeCompare(b[1].n));
  return { jc: j.id, q: query, n: found.length, more: found.length > 60,
    lines: found.slice(0, 60).map(([, p]) => ({ id: p.id, n: p.n || '(no name)', pn: p.sn || p.bc, st: p.st, rack: p.rack, mrp: p.mrp })) };
}
// a bike's search, the same as Bike Pharma's Find Part (Sam 14 Dec 2026; server/fpsearch.js): the lines found, with the garage and
// company names of Sam's part-names list (asked from Bike Pharma, waited for at most 1.5 s), and our own items for this bike or
// for every bike, as Bike Pharma's "In our stock list" box. The lines come with their section, so the page needs no index.
const within = (p, ms, dflt) => Promise.race([Promise.resolve(p).catch(() => dflt), new Promise(r => setTimeout(() => r(dflt), ms))]);
const SHOP = new WeakMap();   // our items for one bike, per stock list read (V.ours keeps one for 2 minutes)
// fit 2: the item's model column names this bike; 1: it says many bikes (MULTI, ALL, UNIVERSAL, COMMON; a bike maker's own part only
// for that maker's bikes) or only this bike's maker (HERO); 0: another bike, or not known (empty: left out, as Bike Pharma does)
const MANY = new Set(['multi', 'multiple', 'all', 'universal', 'common', 'model', 'models', 'bike', 'bikes', 'vehicle', 'vehicles', 'type', 'types']);
function fitOf(p, vb, alts) {
  if (alts.length && V.fits(p, vb, alts)) return 2;
  if (p.segs.length) return p.segs.every(seg => seg.every(t => MANY.has(t))) && (!p.vb || p.vb === vb) ? 1 : 0;
  return p.vb && p.vb === vb ? 1 : 0;
}
const shopOf = (p, fit) => ({ id: p.id, n: p.n || '(no name)', sn: p.sn, bc: p.bc, b: p.vb || '', st: p.st, rack: p.rack, mrp: p.mrp, fit });
// an item for many bikes whose name names another bike ("ENDU SHOCKER RR ACCESS", "D.YUGA") or another maker is left out: a bike
// model word that this bike's model has not (the model words people write in our stock list, misspelt ones too, and the model
// words of the catalogues read so far; the plain words among those do not count)
const MODEL_WORDS = new Set(('access activa pulsar pulser shine burgman duke splendor splender bullet passion dio discover rtr unicorn apache apachi ' +
  'platina gixxer xpulse himalayan jupiter jupitor wego glamour glamar ntorq entorq dream avenger thunderbird saluto meteor maestro mestro pleasure ' +
  'plesure raider yuga aviator electra cbf pep hornet xtreme xtream hayate boxer duet fzs fascino facino fasino phoenix crux avenis destini streak ' +
  'fazer karizma livo ybr cbz twister swish stunner dominar dominor interceptor hunk grazia scooty yzf aerox dsvr xcd radeon dazzler intruder rxz ' +
  'nxg gladiator achiever fiero zeus slingshot ybx xsr zmr libero bargman starcity ignitor xoom guerrilla cbr').split(' '));
const PLAIN = new Set(('adventure alpha bear blade blue boxer city classic cng continental deluxe dirt disc drum edge enduro flame flea flex flying ' +
  'freedom gen goan hybrid impulse interceptor jive lets list lubricants max models naked navi neo oils other parts plus price prime pro race rally ' +
  'rave ray scram shotgun sport star streak street super swish tft trials trigger twin victor xtec ismart zest hunter vida kristal').split(' '));
function otherWords(alts) {
  const mine = alts.flat(), out = new Set();
  const isMine = w => mine.includes(w) || (w.length >= 4 && mine.some(m => m.length >= 4 && /^[a-z]+$/.test(m) && m.slice(0, 4) === w.slice(0, 4)));
  for (const w of MODEL_WORDS) if (!isMine(w)) out.add(w);
  for (const e of V.HEAD.values()) {
    const h = e && e.v;
    if (!h || !Array.isArray(h.models)) continue;
    for (const md of h.models) for (const a of md.alts || []) for (const t of a) if (/^[a-z]{3,}$/.test(t) && !PLAIN.has(t) && !isMine(t)) out.add(t);
  }
  return out;
}
function shopItems(o, hd, vb, vm) {
  let m = SHOP.get(o); if (!m) { m = new Map(); SHOP.set(o, m); }
  const k = vb + '|' + vm;
  if (!m.has(k)) {
    const alts = hd ? (hd.models.find(x => x.vm === vm) || { alts: [] }).alts || [] : [];
    const bike = [], other = otherWords(alts);
    const elsewhere = p => { const mk = V.brandOf(p.n); return (!!mk && mk !== vb) || p.n.toLowerCase().split(/[^a-z0-9]+/).some(w => other.has(w)); };
    for (const p of o.list) { const fit = fitOf(p, vb, alts); if (fit === 2 || (fit === 1 && !elsewhere(p))) bike.push(shopOf(p, fit)); }
    m.set(k, { bike, byKey: o.byKey, fit: p => shopOf(p, fitOf(p, vb, alts)) });
  }
  return m.get(k);
}
// Sam 19 Dec 2026 1:44 PM IST ("सर्च करने पे कोई भी पार्ट दिख जाना अगर इन्वेंट्री में है तो हमारे पास, नहीं है तो भी दिखना है ... पार्ट
// नंबर भी सर्च करते हैं तब भी पुश होना है वहाँ पे उस गाड़ी के लिए"): the bike's search also shows our items made for other bikes (other:
// in stock first; up to 200: "सर्च में तो पूरा इन्वेंट्री आना है", 2:49 PM), and a part number this bike's catalogue has not is looked for in every catalogue (pnx); a job card adds any of them
const ALLI = new WeakMap();
function allItems(o) {
  let x = ALLI.get(o);
  if (!x) { x = { bike: o.list.map(p => shopOf(p, 0)), byKey: o.byKey, fit: p => shopOf(p, 0) }; ALLI.set(o, x); }
  return x;
}
async function findAnswer(b, text) {
  if (!text) return { v: b.v, q: '', total: 0, hits: [], shop: [], other: [], pnx: null };
  const [names, o, hd] = await Promise.all([text.length >= 2 ? within(V.namesOf(b.brand, text), 1500, null) : null,
    V.ours().catch(() => null), V.head(b.vb).catch(() => null)]);
  const r = FPS.search(b, text, names && names.size ? FPS.nameKeys(names) : null);
  const hits = r.hits.map(([si, j]) => { const s = b.secs[si]; return [s.id, s.n, s.p[j]]; });
  // the stock box reads the words as the catalogue search spelt them ("clucth cabel" = clutch cable)
  const sq = r.spell && !r.isPn ? r.spell.q : text;
  const shop = o ? FPS.shop(shopItems(o, hd, b.vb, b.vm), sq, r.isPn, r.keys).map(x => ({ id: x.id, n: x.n, pn: x.sn || x.bc, st: x.st, rack: x.rack, mrp: x.mrp, fit: x.fit })) : [];
  const seen = new Set(shop.map(x => x.id));
  const other = o ? FPS.shopAll(allItems(o), sq, r.isPn, r.keys).filter(x => !seen.has(x.id)).slice(0, 200)
    .map(x => ({ id: x.id, n: x.n, pn: x.sn || x.bc, st: x.st, rack: x.rack, mrp: x.mrp })) : [];
  // a part number that is not in this bike's catalogue: Bike Pharma's every-catalogue look-up (at most 6 seconds)
  let pnx = null;
  if (r.isPn && !hits.length && C.pk(text).length >= 4) { const a = await within(pnAnswer(text), 6000, null); pnx = a && Array.isArray(a.lines) ? a.lines.slice(0, 20) : null; }
  delete r.keys;
  return { v: b.v, ...r, hits, shop, other, pnx };
}
// Sam 14 Dec 2026 4:47 PM IST (his screenshot: "v bracket" on Find Part's start said only "Pick the brand below"): a part name or
// a mechanic's word with no bike picked = Bike Pharma's search with no bike (its stock box for every bike): our stock list items
// that have a model text (Bike Pharma leaves out the ones without), each with that text, in stock first; a word spelt another
// way is read as our list spells it ("clucth" = CLUTCH). The brand and the model then open the catalogue with the same words.
const ANY = new WeakMap(), ANY_MAX = 40;
function anyItems(o) {
  let x = ANY.get(o);
  if (!x) {
    const out = p => ({ ...shopOf(p, 0), md: p.md || '' });
    const bike = o.list.filter(p => p.segs.length).map(out);
    x = { bike, byKey: o.byKey, fit: out, rows: bike.map(p => ({ vb: 'Any', dw: FPS._.E.catNorm(p.n).split(' ').filter(Boolean) })) };
    ANY.set(o, x);
  }
  return x;
}
async function anyAnswer(text) {
  const q = text.replace(/\s+/g, ' ').trim().slice(0, 80);
  if (q.length < 2) return { q, total: 0, shop: [] };
  const it = anyItems(await V.ours()), E = FPS._.E;
  let hit = FPS.shopAll(it, q, false, null), spell = null;
  if (!hit.length) {
    E.bsRows(it.rows, 'Any');
    const sp = E.catSpell(q, 'Any');
    if (sp.fix.length) for (const q2 of sp.alts) { const h2 = FPS.shopAll(it, q2, false, null); if (h2.length) { hit = h2; spell = { q: q2 }; break; } }
  }
  return { q, spell, total: hit.length, shop: hit.slice(0, ANY_MAX).map(x => ({ id: x.id, n: x.n, pn: x.sn || x.bc, st: x.st, rack: x.rack, mrp: x.mrp, md: x.md })) };
}
// Sam 14 Dec 2026 6:09 PM IST ("catlogs ko read nahi kar raha hai", his screenshot: the start page showed our stock only): with no
// bike picked, Bike Pharma's Find Part searches every brand's catalogue (its brand "Any": m2AllLoad, catSearch, catSplitFind). The
// same here:
//  - in each brand, the part names that have every word of the search (or of a mechanics' name for it, or a close spelling) and the
//    sections that have one of them (Bike Pharma's catSplitFind); their lines, a split brand's from Bike Pharma (/api/cat/rows);
//  - Bike Pharma's search over the lines of all the brands at once: its ranking, its spelling help, Sam's garage names;
//  - one line per part number of a brand (its catDedupe), with the bikes it is in, its MRP and our stock; lines on no bike last.
// The search reads a line's name, section and number only, so the same part in the same section on many bikes is one line for it
// (a common word like "bracket" stays quick). The answer is kept 10 minutes; the stock is read each time.
const ALL_N = 40, ALL_MAX = 200;
const yieldNow = () => new Promise(r => setImmediate(r));
const HW = new WeakMap();   // a brand's head -> its part names and sections, as the search reads them
function headWords(h) {
  let x = HW.get(h);
  if (!x) {
    const E = FPS._.E, desc = (h.desc || []).map(d => nice(d)), asm = (h.asm || []).map(d => nice(d));
    const dw = desc.map(d => E.catNorm(d).split(' ').filter(Boolean)), aw = asm.map(d => E.catNorm(d).split(' ').filter(Boolean));
    const own = new Set(dw.flat());
    x = { desc, asm, dw, aw, own, near: [...own].filter(w => w.length >= 4 && !/\d/.test(w)), models: new Set(h.models.map(m => m.vm)) };
    HW.set(h, x);
  }
  return x;
}
let AW = { key: '', vocab: null, rows: null };   // every brand's part-name words (the search's word groups) and one line per name (spelling)
async function allWords(hs) {
  const key = hs.map(h => h.vb + ':' + h.tag).join('|');
  if (AW.key === key) return AW;
  const vocab = new Set(), rows = [], seen = new Set();
  for (const h of hs) {
    await yieldNow();
    const x = headWords(h);
    for (const w of x.own) vocab.add(w);
    x.dw.forEach((ws, i) => { const k = x.desc[i]; if (ws.length && !seen.has(k)) { seen.add(k); rows.push({ vb: 'All', dw: ws }); } });
  }
  return (AW = { key, vocab, rows });
}
const ALLQ = new Map();
async function catAll(text) {
  const E = FPS._.E, q = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (q.length < 2) return { q, total: 0, lines: [], fail: [], cut: [] };
  const fail = [], got = await Promise.all(V.ORDER.map(vb => V.head(vb).catch(() => { fail.push((V.BRAND_LIST.find(b => b.vb === vb) || { brand: vb }).brand); return null; })));
  const hs = got.filter(Boolean), A = await allWords(hs);
  return V.cached(ALLQ, A.key + '|' + E.catNorm(q), 10 * 60000, () => catAll0(q, hs, A, fail), 60);
}
// "v bracket": no catalogue writes a one-letter word, so with nothing found the search goes again without it (the stock box's rule)
async function catAll0(q, hs, A, fail) {
  const a = await catAllQ(q, hs, A, fail), ws = q.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const one = ws.filter(w => /^[A-Za-z]$/.test(w)), rest = ws.filter(w => !/^[A-Za-z]$/.test(w));
  if (a.total || !one.length || !rest.some(w => /[A-Za-z]{3}/.test(w))) return { ...a, fail: [...new Set(a.fail)] };
  const b = await catAllQ(rest.join(' '), hs, A, fail);
  return b.total ? { ...b, q, drop: one.map(w => w.toUpperCase()), left: rest.join(' '), fuzzy: 1, partial: 1, fail: [...new Set(b.fail)] } : { ...a, fail: [...new Set(a.fail)] };
}
async function catAllQ(q, hs, A, fail) {
  const E = FPS._.E, names = await within(V.namesAll(q), 1500, null), cut = [];
  // the words looked for: the search's own word groups and those of the spellings the catalogues know ("clucth cabel" = CLUTCH CABLE)
  E.bsRows(A.rows, 'All');
  const sp = E.catSpell(q, 'All'), al = new Set();
  for (const x of [q, ...(sp.fix.length ? sp.alts.slice(0, 4) : [])]) for (const a of E.catGroups(x, A.vocab).flat()) { const b = String(a).replace(/^[\^=~@]+/, ''); if (b) al.add(b); }
  const nk = new Map(), keys = new Set();   // Sam's garage names of this search: per brand, and all of them for the search
  if (names) for (const [b, l] of names) { const k = FPS.nameKeys(l); nk.set(b, k); for (const x of k) keys.add(x); }
  const R = [], by = new Map();
  for (const h of hs) {
    await yieldNow();
    const x = headWords(h), al2 = new Set(al);
    for (const a of al) {   // a close spelling of a word this brand writes another way (Bike Pharma's catSplitFind)
      if (a.includes(' ') || a.length < 4 || /\d/.test(a) || x.own.has(a)) continue;
      const m = a.length > 6 ? 2 : 1;
      for (const v of x.near) if (v !== a && E.dlev(a, v.slice(0, Math.min(v.length, a.length + 1)), m) <= m) al2.add(v);
    }
    const P = [...al2].map(a => a.split(' ')), di = [], ai = [], bn = nk.get(h.brand);
    x.dw.forEach((ws, i) => { if (ws.length && (P.some(p => p.every(w => E.catW(ws, w))) || bn && bn.has(ws.join('')))) di.push(i); });
    x.aw.forEach((ws, i) => { if (ws.length && P.some(p => p.some(w => E.catW(ws, w)))) ai.push(i); });
    if (!di.length && !ai.length) continue;
    let lines, mrp;
    try {
      if (h.d) { const D = new Set(di), S = new Set(ai); lines = h.d.d.filter(r => Array.isArray(r) && (D.has(r[6]) || S.has(r[3]))); mrp = h.d.mrp || {}; }
      else { const r = await V.bp('POST', '/api/cat/rows', { b: h.vb, di, ai }); lines = Array.isArray(r && r.d) ? r.d : []; mrp = (r && r.mrp) || {}; if (r && r.more) cut.push(h.brand); }
    } catch (e) { console.log('findpart: every catalogue,', h.vb, String((e && e.message) || e).slice(0, 160)); fail.push(h.brand); continue; }
    const mk = new Map();
    for (const k in mrp) { const v = Number(mrp[k]) || 0, kk = C.pk(k); if (v > 0 && kk && !mk.has(kk)) mk.set(kk, v); }
    for (const r of lines) {
      if (!Array.isArray(r)) continue;
      const part = String(r[5] == null ? '' : r[5]).trim(), pk = /\s/.test(part) && !/\d/.test(part) ? '' : E.catPk(part);
      const key = h.vb + '|' + (pk || '~') + '|' + r[6] + '|' + r[3];
      let row = by.get(key);
      if (!row) {
        const desc = x.desc[r[6]] || part || '(no name in the catalogue)', asm = x.asm[r[3]] || 'Section', n = E.catNorm(desc);
        row = { vb: h.vb, kind: 'd', desc, asm, part, pk, opk: '', spk: '', alt: E.catAlt(txt(r[8] || '')), dhay: ' ' + n + ' ', dw: n.split(' '),
          hw: E.catNorm(desc + ' ' + asm).split(' '), i: R.length, nk: n.replace(/ /g, ''), h, vs: new Set(), mrp: Number(mrp[part]) || mrpOf(mk, C.pk(part)) };
        by.set(key, row); R.push(row);
      }
      for (const v of r[11] || []) row.vs.add(v);
    }
  }
  if (!R.length) return { q, total: 0, spell: null, lines: [], fail, cut };
  await yieldNow();
  const { c, spell } = FPS.run(R, A.vocab, q, keys.size ? keys : null, A.rows, 'All');
  // the bikes of a part: every line of its number in the brand (catalogue order); a line on no bike of the list goes last
  const vsOf = new Map();
  for (const r of R) if (r.pk) { const k = r.vb + '|' + r.pk; let s = vsOf.get(k); if (!s) vsOf.set(k, s = new Set()); for (const v of r.vs) s.add(v); }
  const out = (c.list || []).map(r => {
    const h = r.h, x = headWords(h), on = new Set();
    for (const v of (r.pk ? vsOf.get(r.vb + '|' + r.pk) : r.vs) || []) { const m = h.vmod[h.vars[v]]; if (m && x.models.has(m)) on.add(m); }
    const models = h.models.map(m => m.vm).filter(m => on.has(m));
    return { vb: r.vb, brand: h.brand, pn: r.part, pk: r.pk, n: r.desc, sec: r.asm, mrp: r.mrp || 0, models: models.slice(0, 40), nm: models.length };
  });
  const lines = out.filter(l => l.nm).concat(out.filter(l => !l.nm));
  return { q, total: lines.length, spell: spell ? { q: spell.q } : null, fuzzy: c.fuzzy ? 1 : 0, partial: c.partial ? 1 : 0, kit: c.kit || 0,
    drum: c.drum || '', lines: lines.slice(0, ALL_MAX), fail, cut };
}
async function catAllAnswer(text, n) {
  const [a, o] = await Promise.all([catAll(text), V.ours().catch(() => null)]);
  const k = Math.min(ALL_MAX, Math.max(ALL_N, Number(n) || ALL_N));
  return { ...a, stk: o ? 1 : 0, lines: a.lines.slice(0, k).map(l => {
    const hit = o && l.pk.length >= 4 ? C.stockOf(o.byKey, l.pk) : null;
    return { ...l, pk: undefined, mrp: l.mrp || (hit ? (hit.find(y => y.mrp) || {}).mrp || 0 : 0), st: hit ? hit.reduce((t, y) => t + y.st, 0) : null, rack: hit ? (hit.find(y => y.rack) || {}).rack || '' : '' };
  }) };
}
async function api(req, res, u, s, h) {
  const p = u.pathname, m = req.method, q = k => String(u.searchParams.get(k) || '');
  if (m === 'GET' && p === '/__gate/api/fp/jc') { await need(s, h, 'jc'); return send(req, res, 200, await jcAnswer(q('jc'))); }
  if (m === 'GET' && p === '/__gate/api/fp/ours') { await need(s, h, 'jc'); return send(req, res, 200, await oursAnswer(q('jc'), q('q'))); }
  if (m === 'GET' && p === '/__gate/api/fp/book') {
    await need(s, h, 'any');
    if (!catalogue.on()) return send(req, res, 200, { off: true, msg: OFF_MSG });
    const vb = q('vb'), vm = q('vm'), v = Number(q('v'));
    if (!V.SLUGS.includes(vb)) throw fail(400, 'Pick a brand.');
    const md = await modelData(vb, vm), k = C.pk(q('pn'));
    // a bike button of a found part (pn): the newest book of the model that has that part, else the newest book
    const has = k.length >= 4 ? md.eds.find(e => md.pages.some(pg => pg.rows.some(r => r.k === k && r.vs.includes(e.v)))) : null;
    return send(req, res, 200, await book(vb, vm, md.eds.some(x => x.v === v) ? v : has ? has.v : edPick(md, '', 0).v));
  }
  if (m === 'GET' && p === '/__gate/api/fp/find') {   // a bike's search (Sam 14 Dec 2026: the same as Bike Pharma's)
    await need(s, h, 'any');
    if (!catalogue.on()) return send(req, res, 200, { off: true, msg: OFF_MSG });
    const vb = q('vb'), vm = q('vm'), v = Number(q('v')), text = q('q').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!V.SLUGS.includes(vb)) throw fail(400, 'Pick a brand.');
    const md = await modelData(vb, vm);
    return send(req, res, 200, await findAnswer(await book(vb, vm, md.eds.some(x => x.v === v) ? v : edPick(md, '', 0).v), text));
  }
  if (m === 'GET' && p === '/__gate/api/fp/any') {   // a part name with no bike picked (Find Part's start)
    await need(s, h, 'any');
    if (!catalogue.on()) return send(req, res, 200, { off: true, msg: OFF_MSG });
    return send(req, res, 200, await anyAnswer(q('q')));
  }
  if (m === 'GET' && p === '/__gate/api/fp/anycat') {   // the same, in every brand's catalogue (Bike Pharma's brand "Any")
    await need(s, h, 'any');
    if (!catalogue.on()) return send(req, res, 200, { off: true, msg: OFF_MSG });
    return send(req, res, 200, await catAllAnswer(q('q'), q('n')));
  }
  if (m === 'GET' && p === '/__gate/api/fp/models') {
    await need(s, h, 'any');
    if (!catalogue.on()) return send(req, res, 200, { off: true, msg: OFF_MSG });
    const vb = q('vb'); if (!V.SLUGS.includes(vb)) throw fail(400, 'Pick a brand.');
    const hd = await V.head(vb);
    return send(req, res, 200, { vb, brand: hd.brand, models: hd.models.map(x => ({ vm: x.vm, cc: Number(hd.cc && hd.cc[x.vm]) || 0, yrs: x.from && x.to < 9999 ? `${x.from}-${x.to}` : x.from ? `${x.from}+` : '' })) });
  }
  if (m === 'GET' && p === '/__gate/api/fp/nums') {
    await need(s, h, 'any');
    if (!catalogue.on()) return send(req, res, 200, { off: true, msg: OFF_MSG });
    const vb = q('vb'), fi = Number(q('fi'));
    if (!V.SLUGS.includes(vb)) throw fail(400, 'Pick a brand.');
    const dg = await dgOf(vb);
    if (q('v') !== dg.ver) throw fail(410, 'The diagrams were updated: open the page again.');
    const ref = Number.isInteger(fi) && fi >= 0 ? dg.f[fi] : null;
    if (typeof ref !== 'string') throw fail(404, 'No such diagram.');
    return send(req, res, 200, await numsOf(ref));
  }
  if (m === 'GET' && p === '/__gate/api/fp/brands') { await need(s, h, 'any'); return send(req, res, 200, { on: catalogue.on(), brands: V.BRAND_LIST }); }
  if (m === 'GET' && p === '/__gate/api/fp/reg') { await need(s, h, 'cat'); return send(req, res, 200, await regAnswer(q('no'), String(s.name || 'staff').slice(0, 80))); }
  if (m === 'GET' && p === '/__gate/api/fp/pn') {
    await need(s, h, 'cat');
    if (!catalogue.on()) return send(req, res, 200, { off: true, msg: OFF_MSG });
    return send(req, res, 200, await pnAnswer(q('q')));
  }
  if (m === 'POST' && p === '/__gate/api/fp/pick') {
    await need(s, h, 'jc');
    const b = await h.body(req), j = await V.jcOf(b.jc), key = V.pickKey(j), vb = String(b.vb || ''), vm = String(b.vm || '');
    if (!vm) run('DELETE FROM vpart_pick WHERE k = ?', key);
    else {
      if (!V.SLUGS.includes(vb)) throw fail(400, 'Pick a brand.');
      const hd = await V.head(vb);
      if (!hd.models.some(x => x.vm === vm)) throw fail(400, 'This model is not in the catalogue.');
      run('INSERT INTO vpart_pick (k, vb, vm, who, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(k) DO UPDATE SET vb = excluded.vb, vm = excluded.vm, who = excluded.who, at = excluded.at',
        key, vb, vm, String(s.name || 'staff').slice(0, 80), new Date().toISOString());
    }
    return send(req, res, 200, await jcAnswer(j.id));
  }
  if (m === 'POST' && p === '/__gate/api/fp/ed') {
    const b = await h.body(req), vb = String(b.vb || ''), vm = String(b.vm || ''), v = Number(b.v);
    let key;
    if (b.jc != null) { await need(s, h, 'jc'); key = V.pickKey(await V.jcOf(b.jc)); }
    else { await need(s, h, 'cat'); key = vehicles.clean(b.reg); if (!vehicles.isReg(key)) throw fail(400, 'No vehicle number.'); }
    if (!V.SLUGS.includes(vb)) throw fail(400, 'Pick a brand.');
    const md = await modelData(vb, vm), ed = md.eds.find(x => x.v === v);
    if (!ed) throw fail(400, 'This book is not in the catalogue.');
    run('INSERT INTO fp_ed (k, vb, vm, vv, who, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(k) DO UPDATE SET vb = excluded.vb, vm = excluded.vm, vv = excluded.vv, who = excluded.who, at = excluded.at',
      key, vb, vm, ed.full, String(s.name || 'staff').slice(0, 80), new Date().toISOString());
    return send(req, res, 200, { ok: true });
  }
  throw fail(404, 'Not found.');
}
// a diagram: the small one for the grid, the screen copy for the section, the full one for the diagram opened big
async function img(req, res, u, s, h) {
  const mt = /^\/__gate\/fp\/img\/([a-z-]{2,20})\/(\d{1,6})$/.exec(u.pathname);
  if (!mt || req.method !== 'GET' || !V.SLUGS.includes(mt[1])) throw fail(404, 'Not found.');
  await need(s, h, 'any');
  if (!catalogue.on()) throw fail(503, OFF_MSG);
  const dg = await dgOf(mt[1]), fi = +mt[2], t = u.searchParams.get('t'), size = t === '1' ? 'small' : t === '2' ? 'screen' : 'full';
  if (u.searchParams.get('v') !== dg.ver) { res.writeHead(410, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); return res.end('The diagrams were updated: open the page again.'); }
  const ref = dg.f[fi];
  if (typeof ref !== 'string') throw fail(404, 'No such diagram.');
  const file = await picture(ref, size, false);
  const tag = `"${path.basename(file, '.img')}"`;
  const head = { 'cache-control': 'private, max-age=2592000, immutable', etag: tag, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
    'content-security-policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:" };
  if (req.headers['if-none-match'] === tag) { res.writeHead(304, head); return res.end(); }
  const fh = await fsp.open(file, 'r');
  try {
    const st = await fh.stat(), b = Buffer.alloc(Math.min(600, st.size));
    await fh.read(b, 0, b.length, 0);
    const type = kind(b) || 'application/octet-stream';
    res.writeHead(200, { ...head, 'content-type': type, 'content-length': st.size });
    // Sam 14 Dec (the server's log: "Closing file descriptor on garbage collection"): a browser that went away mid-picture (a
    // quick scroll, another page) left this promise waiting and the file open until the memory clean-up; now it closes at once
    await new Promise((ok, no) => { const r = fh.createReadStream({ start: 0, autoClose: false }); r.on('error', no); r.on('end', ok);
      res.on('close', () => { r.destroy(); ok(); }); r.pipe(res); });
  } finally { await fh.close().catch(() => {}); }
}

module.exports = { init, api, img, access, _: { oursAnswer, txt, nice, secFix, figName, edName, editions, edPick, modelData, book, dgOf, figOf, picture, pdfFile, pageSize, a85, kind, tools, prune, SZ, MD, BOOK, DG, ACC, mrpOf, refCmp, pdfWordNums, pdfNums, numsOf, HOT } };
