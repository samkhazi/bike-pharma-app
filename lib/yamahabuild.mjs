// Yamaha catalogue made on the server from Sam's folder Downloads > Yamaha Catalogue (uploaded by Admin into FILES_DIR/catalogues/yamaha, 12e):
// Raw Data/yamaha_build.json (made on Sam's Mac from the 440 parts books of PDF > Models that have a text layer, with Excel: official MRP,
// superseding old -> new numbers, spares kit contents SPR118, colour codes, model names from the service schedule and labour rates) and the
// book PDFs: every diagram is the left part of its PDF page (pdf: refs). One edition per model code, from its newest book; older books of
// the same code add only the parts the newest one does not list, under "<fig> (<book date>)" with their own diagram.
// Out: DATA_DIR/cat/yamaha.json + yamaha-dg.json (the app's brand file format) and the Yamaha lines of the app (part number table, models).
import fs from 'node:fs';
import path from 'node:path';
import { pnrOf, writeApp, fillNames } from './herobuild.mjs';
import { readNews } from './ymnews.mjs';
import { addFound } from './partphotos.mjs';   // 28r: photos found on the web for parts with none

export const YAMAHA_RAW = ['yamaha_build.json'];
export const isYamahaExtra = f => /^yamaha_extra[A-Za-z0-9._-]*\.json$/.test(String(f));
export const isYamahaExtraDg = f => /^yamaha_extra[A-Za-z0-9._-]*\.zip$/.test(String(f));   // the redrawn diagrams of such a book, one zip
export const extraDgFiles = dir => { try { return fs.readdirSync(dir).filter(isYamahaExtraDg).sort(); } catch { return []; } };
export const extraFiles = dir => { try { return fs.readdirSync(dir).filter(isYamahaExtra).sort(); } catch { return []; } };
const SRC = "Yamaha parts books (IYM dealer portal), Yamaha MRP, superseding and kit lists, Sam's folder Downloads > Yamaha Catalogue";
export const OTHER = 'Other Yamaha (no model name)';
// on sale now first (CUR of them), then the older bikes
const NOW = ['R15 V4', 'R15 V3', 'MT-15 V2', 'XSR 155', 'FZ-S FI Version 4.0', 'FZ FI Version 4.0', 'FZ-S FI Hybrid', 'FZ-X', 'FZ 25', 'FZS 25', 'R3',
  'Aerox 155', 'Aerox 155 Version S', 'Fascino 125 FI', 'Cygnus Ray ZR 125 FI', 'Ray ZR Street Rally'];
const CC = { 'R15': 150, 'R15 V2': 150, 'R15 V3': 155, 'R15 V4': 155, 'MT-15': 155, 'MT-15 V2': 155, 'XSR 155': 155, 'R3': 321, 'FZ 25': 249, 'FZS 25': 249,
  'FZ16': 153, 'FZ-S': 153, 'FZ FI Version 2.0': 149, 'FZ FI Version 3.0': 149, 'FZ FI Version 4.0': 149, 'FZ-S FI Version 2.0': 149, 'FZ-S FI Version 3.0': 149,
  'FZ-S FI Version 4.0': 149, 'FZ-S FI Hybrid': 149, 'FZ-X': 149, 'FZ Rave': 149, 'Fazer': 153, 'Fazer FI': 149, 'Aerox 155': 155, 'Aerox 155 Version S': 155,
  'Fascino': 113, 'Fascino S': 113, 'Fascino 125 FI': 125, 'Cygnus Ray ZR 125 FI': 125, 'Ray ZR Street Rally': 125, 'Cygnus Ray ZR': 113, 'Cygnus Ray Z': 113,
  'Cygnus Ray': 113, 'Cygnus Alpha': 113, 'Alba': 106, 'Crux': 106, 'Libero': 106, 'YBR110': 106, 'YBR125': 123, 'YBX125': 123, 'YD125': 123, 'Enticer': 123,
  'Gladiator': 123, 'Saluto': 125, 'Saluto RX': 110, 'SZ': 153, 'SZ-R': 153, 'SZ-RR': 153, 'SZ-S': 153, 'SZ-X': 153, 'RX100': 98, 'RX135': 132 };
// 23h (Sam 2026-11-15, 4TL-F4100-60 'kounse bike ka part he eh bhi show nhi ho raha'): a part only the MRP list has carries no bike, but the first
// three characters of a Yamaha number are the code of the bike it was made for. Bikes with no parts book here, by that code (Sam checks this list):
export const OLD_CODE = { '36L': 'RX100', '4TL': 'RX135' };
const up = s => String(s ?? '').trim().toUpperCase();
// a Yamaha number without dashes, 12 long (B0T-E1102-10 -> B0TE11021000), as the MRP, superseding and kit lists write it
export const ymKey = pn => { const c = up(pn).replace(/[-–\s]/g, ''); return c.length === 10 ? c + '00' : c; };
// 23p: the colour types of one YPEC model file against the part keys its edition has: [[type, name, hide[], own[], products[]]] or null (one colour)
export function colourSets(m, pk) {
  const cols = m && Array.isArray(m.colors) ? m.colors : []; if (cols.length < 2 || !Array.isArray(m.figs)) return null;
  const base = new Map(m.figs.map(f => [f.no + '/' + f.br, f.parts || []])), keys = new Set(); for (const c of cols) for (const k of Object.keys(c.figs || {})) keys.add(k);
  const partsOf = (c, k) => { const v = (c.figs || {})[k]; return c.base || v == null ? base.get(k) || [] : Array.isArray(v) ? v : v.parts || []; };
  const common = new Set(); for (const [k, ps] of base) if (!keys.has(k)) for (const p of ps) if (p && p[1]) common.add(ymKey(p[1]));
  const G = new Map();   // diagram + ref no. -> colour type -> its part keys
  for (const k of keys) for (const c of cols) for (const p of partsOf(c, k)) { if (!p || !p[1]) continue; const gk = k + '|' + p[0], g = G.get(gk) || new Map(); if (!G.has(gk)) G.set(gk, g); (g.get(c.t) || g.set(c.t, new Set()).get(c.t)).add(ymKey(p[1])); }
  return cols.map(c => { const full = new Set(common); for (const k of keys) for (const p of partsOf(c, k)) if (p && p[1]) full.add(ymKey(p[1]));
    const hide = new Set(), own = new Set();
    for (const g of G.values()) { const want = g.get(c.t) || new Set(); if (![...want].every(x => pk.has(x))) continue;
      for (const [t, set] of g) { if (t === c.t) continue; for (const x of set) if (!full.has(x)) hide.add(x); }
      for (const x of want) if (cols.some(o => !(g.get(o.t) || new Set()).has(x))) own.add(x); }
    return [c.t, c.name, [...hide].sort(), [...own].sort(), c.products || []]; });
}
const noQty = q => q == null || /^(|-|–|0)$/.test(String(q).trim());

/* dir: the uploaded folder (all files flat in it); rel: that folder as pdf: refs name it. Returns { cat, dg, pnr, info } */
// the Yamaha sync's saved state (brand_sync/brands/yamaha.py, pymidol), or null when the sync has not run on this server
export function syncState(dir) { try { return JSON.parse(fs.readFileSync(path.join(dir, 'yamaha', 'state.json'), 'utf8')); } catch { return null; } }

export function buildYamaha(dir, rel = 'catalogues/yamaha', opt = {}) {
  const B = JSON.parse(fs.readFileSync(path.join(dir, 'yamaha_build.json'), 'utf8'));
  // 16h: the weekly pymidol sync on this server: its MRP list is the newest (MRP only), its superseding pairs and kits join the uploaded ones
  const S = opt.sync ? syncState(opt.sync) : null, MRP = { ...(B.mrp || {}) };
  if (S) { for (const [pn, v] of Object.entries(S.mrp || {})) if (+(v && v.mrp) > 0) MRP[ymKey(pn)] = +v.mrp;
    B.sup = [...(B.sup || []), ...(S.sup || [])];
    B.kits = [...(B.kits || [])]; for (const [k, kv] of Object.entries(S.kits || {})) for (const p of (kv && kv.parts) || []) if (p && p[0]) B.kits.push([k, p[0]]); }
  const info = { models: 0, editions: 0, books: 0, rows: 0, diagrams: 0, older: 0, mrp: 0, oldNew: 0, kits: 0, missing: [] };
  let books = [...(B.books || [])];   // a book PDF not uploaded yet only has no diagram till it is (the refs name it)
  // 23u (Sam 2026-11-19, RX135: 'jo doosre catalogues he waise chahiye', 'tk bhi number galat show nhi hona he'): more books, each as its own small
  // file yamaha_extra_<name>.json next to yamaha_build.json (same shape: books, names, sup). A book here was read from its PDF's own text; its
  // figs may carry hot = [[ref no., x0, y0, x1, y1]] (fractions of the diagram): the checked place of every number on the diagram.
  info.extra = []; const xBooks = [];
  for (const f of extraFiles(dir)) { let X = null; try { X = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
    if (!X || !Array.isArray(X.books)) continue;
    const have = new Set(books.map(b => b.file + '|' + b.size)); let n = 0;
    for (const bk of X.books) if (bk && bk.file && !have.has(bk.file + '|' + bk.size)) { books.push(bk); xBooks.push(bk); n++; }
    B.names = { ...(X.names || {}), ...(B.names || {}) }; B.sup = [...(B.sup || []), ...(X.sup || [])]; info.extra.push(f + ' (' + n + ')'); }
  // 23w (Sam 2026-11-19, all 43 old YPEC books as normal catalogues): such a book is the book of every model code YPEC lists its catalogue no.
  // for (lib/ypecsync.mjs pdfbooks.json), also a code its own pages do not print; a code no file names takes the name the book's other codes have,
  // else YPEC's name as the scanned books show it (23r: the last of its names the app knows)
  if (opt.sync && xBooks.length) { let px = null; try { px = JSON.parse(fs.readFileSync(path.join(opt.sync, 'yamaha', 'ypec', 'pdfbooks.json'), 'utf8')); } catch { px = null; }
    const byCat = new Map(); for (const bk of xBooks) { const k = up(path.basename(String(bk.file)).replace(/\.pdf$/i, '')); byCat.set(k, [...(byCat.get(k) || []), bk]); }
    B.names = B.names || {}; info.extraCodes = 0;
    const flat = n => up(n).replace(/[^A-Z0-9]/g, ''), known = new Map(); for (const n of [...Object.values(B.names), ...Object.values(OLD_CODE)]) if (n && !known.has(flat(n))) known.set(flat(n), n);
    for (const [c0, m] of Object.entries((px && px.models) || {}).sort((x, y) => x[0].localeCompare(y[0]))) { const code = up(c0); if (!/^[A-Z0-9]{3,4}$/.test(code) || !m) continue;
      for (const c of m.cats || []) for (const bk of byCat.get(up(String(c))) || []) {
        if (!(bk.codes || []).includes(code)) { bk.codes = [...(bk.codes || []), code]; info.extraCodes++; }
        if (!B.names[code]) { const own = (bk.codes || []).map(k => B.names[k]).find(Boolean), alt = String(m.name || '').split('/').map(t => known.get(flat(t))).filter(Boolean).pop() || '';
          const nm0 = String(m.name || '').replace(/\s*\/\s*/g, ' ').replace(/^YAMAHA\s*-?\s*/i, '').replace(/\s+/g, ' ').trim();
          const nm = own || known.get(flat(nm0)) || alt || nm0; if (nm) B.names[code] = nm; } } } }
  // a book with no part list in it (a scan) is not the book of a model code that another book lists parts for
  { const full = new Set(); for (const b of books) if ((b.figs || []).some(f => (f.rows || []).length)) for (const c of b.codes || []) full.add(c);
    books = books.map(b => (b.figs || []).some(f => (f.rows || []).length) ? b : { ...b, codes: (b.codes || []).filter(c => !full.has(c)) }); }
  for (const b of books) { const p = b.rel && /^catalogues\/[A-Za-z0-9._\/-]+$/.test(b.rel) && !b.rel.includes('..') ? path.join(dir, '..', '..', b.rel, b.file) : path.join(dir, b.file); if (!fs.existsSync(p) || fs.statSync(p).size !== b.size) info.missing.push(b.file); }
  // 16i: model catalogues the weekly sync downloaded and read (brand_sync/brands/yamaha_books.py): new models and newer books join the uploaded ones,
  // their diagrams are pages of the downloaded PDF (FILES_DIR/catalogues/hero-sync/output/Yamaha/PDF/Models)
  const names = { ...(B.names || {}) };
  if (S) { const known = new Set(books.map(b => path.basename(b.file) + '|' + b.size)), syncRel = (opt.syncRel || 'catalogues/hero-sync') + '/output/Yamaha/PDF/Models';
    const pre = new Map(); for (const [c, n] of Object.entries(names)) { const k = c.slice(0, 3), m = pre.get(k) || new Map(); m.set(n, (m.get(n) || 0) + 1); pre.set(k, m); }
    const tidy = n => String(n || '').replace(/^YAMAHA\s*-?\s*/i, '').replace(/\s+(IND|NPL|SEA|BGD|LKA)\b.*$/i, '').trim();
    info.sync = { books: 0, newModels: [] };
    for (const b of Object.values(S.books || {})) { if (!b || !b.rows || !(b.figs || []).length || known.has(b.file + '|' + b.size)) continue;
      books.push({ ...b, rel: syncRel }); info.sync.books++;
      for (const c of b.codes || []) if (!names[c]) { const m = pre.get(c.slice(0, 3)); names[c] = m ? [...m].sort((x, y) => y[1] - x[1])[0][0] : (tidy(b.name) || OTHER); info.sync.newModels.push(c + ' ' + names[c]); } } }
  // 23m (Sam 2026-11-16, RX100 36L0 / RX135 4TL1 / YBX125 are in YPEC, 'hamare paas q nhi aaye'): a model code that has no parts book here but that the
  // YPEC sync read (lib/ypecsync.mjs: its diagrams, parts, qty, new numbers) is an edition too, with YPEC's own pictures. No price comes from YPEC.
  if (opt.sync) { const ydir = path.join(opt.sync, 'yamaha', 'ypec', 'models'); let fl = []; try { fl = fs.readdirSync(ydir).filter(f => f.endsWith('.json')).sort(); } catch { fl = []; }
    const haveC = new Set(); for (const b of books) for (const c of b.codes || []) haveC.add(c);
    const pre = new Map(); for (const [c, n] of Object.entries(names)) { if (!n || n === OTHER) continue; const k = c.slice(0, 3), m = pre.get(k) || new Map(); m.set(n, (m.get(n) || 0) + 1); pre.set(k, m); }
    const pfmt = p => { p = up(p).replace(/–/g, '-'); if (p.includes('-') || !/^[A-Z0-9]{10}([A-Z0-9]{2})?$/.test(p)) return p; const b = p.slice(0, 10), t = p.length === 12 && p.slice(10) !== '00' ? '-' + p.slice(10) : ''; return (p[0] === '9' ? b.slice(0, 5) + '-' + b.slice(5) : b.slice(0, 3) + '-' + b.slice(3, 8) + '-' + b.slice(8)) + t; };
    info.ypec = { models: 0, parts: 0, names: [] }; B.sup = [...(B.sup || [])];
    for (const f of fl) { let m = null; try { m = JSON.parse(fs.readFileSync(path.join(ydir, f), 'utf8')); } catch { continue; }
      const code = up(m && m.code); if (!m || m.none || !Array.isArray(m.figs) || !/^[A-Z0-9]{3,4}$/.test(code) || haveC.has(code)) continue;
      const figs = [];
      for (const x of m.figs) { const rows = (x.parts || []).filter(p => p && p[1]).map(p => { const pn = pfmt(p[1]); if (p[4]) B.sup.push([pn, pfmt(p[4])]); return [p[0], pn, p[2], noQty(p[3]) ? null : { [code]: String(p[3]) }, p[5] || '']; });
        if (rows.length) { figs.push({ fig: String(x.no ?? '').trim() + (x.br && !/^0*$/.test(String(x.br).trim()) ? '-' + String(x.br).trim() : ''), name: x.name || '', ill: x.ill || '', rows }); info.ypec.parts += rows.length; } }
      // 23p: the parts only another colour type has (tank covers, graphics, wheels) are listed in their diagram too, named by colour, so the
      // colour buttons in the app can show the right one
      if (Array.isArray(m.colors)) { const lab = x => String(x.no ?? '').trim() + (x.br && !/^0*$/.test(String(x.br).trim()) ? '-' + String(x.br).trim() : '');
        for (const c of m.colors) for (const [k, v] of Object.entries(c.figs || {})) { const parts = Array.isArray(v) ? v : (v && v.parts) || [], [no, br] = k.split('/');
          const bx = m.figs.find(x => String(x.no) === no && String(x.br) === br), fl = lab(bx || { no, br }); let fg = figs.find(f => f.fig === fl);
          if (!fg) { fg = { fig: fl, name: (bx && bx.name) || (v && v.name) || '', ill: (bx && bx.ill) || (v && v.ill) || '', rows: [] }; figs.push(fg); }
          for (const p of parts) { if (!p || !p[1]) continue; const pn = pfmt(p[1]), tag = 'Colour ' + c.t + ' · ' + c.name, o = fg.rows.find(r => ymKey(r[1]) === ymKey(pn) && String(r[0]) === String(p[0]));
            if (o) { if (o.col && !o[4].includes(tag)) o[4] += ', ' + c.t + ' · ' + c.name; continue; }
            if (p[4]) B.sup.push([pn, pfmt(p[4])]); const row = [p[0], pn, p[2], noQty(p[3]) ? null : { [code]: String(p[3]) }, tag]; row.col = 1; fg.rows.push(row); info.ypec.parts++; } } }
      if (!figs.length) continue;
      const nm0 = String(m.name || '').replace(new RegExp('^\\s*' + code + '\\s+'), '').replace(/^YAMAHA\s*-?\s*/i, '').replace(/\s+/g, ' ').trim();
      if (!names[code]) { const pm = pre.get(code.slice(0, 3)); names[code] = pm ? [...pm].sort((x, y) => y[1] - x[1])[0][0] : (OLD_CODE[code.slice(0, 3)] || nm0 || OTHER); }
      books.push({ codes: [code], date: String(m.year || ''), title: nm0, file: 'YPEC ' + code, size: 0, figs, ypec: 1 }); haveC.add(code); info.ypec.models++; info.ypec.names.push(code + ' ' + names[code]); } }
  // 23q (Sam 2026-11-18 'haan'; Figma 'Yamaha scanned book (18 Nov)'): the old model codes YPEC has only as a scanned PDF book (RX100 36L0, RX135 4TL1,
  // Crux ...; lib/ypecsync.mjs pdfbooks.json). The scan has no part list to read, so the app shows the book's pages: scan = [[model, code, title,
  // year, [[catalogue no., file, size, pages]]]]. A book whose file is not on the server (or has another size) is left out.
  const scanB = [];
  if (opt.sync) { const yd = path.join(opt.sync, 'yamaha', 'ypec'), sRel = (opt.syncRel || 'catalogues/hero-sync') + '/yamaha/ypec/pdf/'; let x = null; try { x = JSON.parse(fs.readFileSync(path.join(yd, 'pdfbooks.json'), 'utf8')); } catch { x = null; }
    const pre = new Map(); for (const [c, n] of Object.entries(names)) { if (!n || n === OTHER) continue; const k = c.slice(0, 3), m = pre.get(k) || new Map(); m.set(n, (m.get(n) || 0) + 1); pre.set(k, m); }
    // YPEC writes 'CRUX': a bike the app already knows by another spelling ('Crux') keeps the app's name
    const flat = n => up(n).replace(/[^A-Z0-9]/g, ''), known = new Map(); for (const n of [...Object.values(names), ...Object.values(OLD_CODE), ...NOW, ...Object.keys(CC)]) if (n && n !== OTHER && !known.has(flat(n))) known.set(flat(n), n);
    for (const [c0, m] of Object.entries((x && x.models) || {}).sort((a, b) => a[0].localeCompare(b[0]))) { const code = up(c0); if (!/^[A-Z0-9]{3,4}$/.test(code) || !m) continue;
      const cats = [];
      for (const c of m.cats || []) { const b = x.books && x.books[c]; if (!b || !(b.pages > 0) || !/^[A-Za-z0-9._-]+$/.test(String(b.file))) continue; let z = -1; try { z = fs.statSync(path.join(yd, 'pdf', b.file)).size; } catch { z = -1; }
        if (z === b.size) cats.push([String(c), sRel + b.file, b.size, b.pages]); }
      if (!cats.length) continue;
      // 23r: YPEC names a book 'YD110 / YD1 / CRUX' or 'YBA125 / ENTICER': the last of its names the app knows is the bike (Crux, Enticer)
      const alt = String(m.name || '').split('/').map(t => known.get(flat(t))).filter(Boolean).pop() || '';
      const nm0 = String(m.name || '').replace(/\s*\/\s*/g, ' ').replace(/^YAMAHA\s*-?\s*/i, '').replace(/\s+/g, ' ').trim(), pm = pre.get(code.slice(0, 3));
      scanB.push([names[code] || (pm ? [...pm].sort((a, b) => b[1] - a[1])[0][0] : (OLD_CODE[code.slice(0, 3)] || known.get(flat(nm0)) || alt || nm0 || OTHER)), code, nm0, String(m.year || ''), cats]); }
    info.scan = { models: scanB.length, books: new Set(scanB.flatMap(s => s[4].map(c => c[0]))).size, pages: scanB.reduce((t, s) => t + s[4].reduce((a, c) => a + c[3], 0), 0) }; }
  info.books = books.length;
  // dashed number of every book part, so the lists' numbers read like the books'
  const dash = new Map();
  for (const b of books) for (const f of b.figs || []) for (const r of f.rows || []) { const p = up(r[1]).replace(/–/g, '-'); if (p && !dash.has(ymKey(p))) dash.set(ymKey(p), p); }
  // 19x (Sam 2026-11-11): a number only the MRP list has (12 characters, B44H35000300) is written the way the books write theirs (B44-H3500-03):
  // the dash places are taken from the books' own numbers that start the same way (3-5-2, or 5-5 for the 9.... standard parts); the last 00 is not written
  const dashAt = new Map(); for (const p of dash.values()) { const i = p.indexOf('-'); if (i !== 3 && i !== 5) continue; const c = dashAt.get(p[0]) || [0, 0]; c[i === 3 ? 0 : 1]++; dashAt.set(p[0], c); }
  const ymFmt = c => { if (!/^[A-Z0-9]{10}00$/.test(c)) return c; const n = dashAt.get(c[0]), five = n ? n[1] > n[0] : c[0] === '9', b = c.slice(0, 10);
    return five ? b.slice(0, 5) + '-' + b.slice(5) : b.slice(0, 3) + '-' + b.slice(3, 8) + '-' + b.slice(8); };
  const show = c => dash.get(c) || ymFmt(c);
  const toNew = new Map(), toOld = new Map();
  for (const [o0, n0] of B.sup || []) { const o = ymKey(o0), n = ymKey(n0); if (!o || !n || o === n) continue; toNew.set(o, n); const a = toOld.get(n) || []; if (!a.includes(o)) a.push(o); toOld.set(n, a); }
  const kit = new Map();
  for (const [k, pn] of B.kits || []) { const c = ymKey(pn), a = kit.get(c) || []; if (k && !a.includes(k)) a.push(String(k).trim()); kit.set(c, a); }
  // 24r (Sam 2026-11-27, YPEC News column / Parts News IYM:531): kits from the Parts News PDFs the YPEC sync keeps (lib/ymnews.mjs reads them).
  // A kit goes with a model code when that code's books have most of its parts (so the FZ25 kit is not put on an R15, which has its own);
  // there the kit is a section of its own (the kit and its parts, with quantities) and a part Yamaha sells only in the kit says so.
  const nKit = new Map(), nPart = new Map(); info.news = { files: 0, kits: 0, none: [] };
  if (opt.sync) { const nd = path.join(opt.sync, 'yamaha', 'ypec', 'news'); let fl = []; try { fl = fs.readdirSync(nd).filter(f => /\.PDF$/i.test(f)).sort(); } catch { fl = []; }
    const kn = k => MRP[k] > 0 || !!(S && S.mrp && (S.mrp[k] || S.mrp[k.replace(/00$/, '')])) || dash.has(k);
    const mName = k => String((S && S.mrp && S.mrp[k] && S.mrp[k].name) || '');
    const isKit = k => /\bKIT\b/i.test(mName(k)) || /^[A-Z0-9]{3}W[A-Z0-9]{8}$/.test(k);
    for (const f of fl) { const id = f.replace(/\.PDF$/i, ''), no = id.replace(/^PE0-MC-/i, ''), r = readNews(path.join(nd, f), kn, isKit); info.news.files++;
      if (r.error) { info.news.none.push(no + ': ' + r.error); continue; }
      const codes = new Set(r.codes || []); for (const [k, ps] of Object.entries(r.kits)) { if (nKit.has(k)) continue; nKit.set(k, { id, no, only: r.only, parts: ps, codes }); info.news.kits++;
        for (const [p] of ps) { const a = nPart.get(p) || []; if (!a.includes(k)) a.push(k); nPart.set(p, a); } } } }
  const col = B.colours || {};
  const colRem = s => String(s || '').trim().replace(/\s+/g, ' ').replace(/\b[A-Z0-9]{2,7}\b/g, w => col[w] && !/^\d+$/.test(w) ? w + ' (' + col[w] + ')' : w);
  // editions: one per model code, its books newest first
  const byCode = new Map();
  for (const b of books) for (const c of b.codes || []) { if (!byCode.has(c)) byCode.set(c, []); byCode.get(c).push(b); }
  for (const a of byCode.values()) a.sort((x, y) => String(y.date).localeCompare(String(x.date)) || x.file.localeCompare(y.file));
  const nameOf = c => names[c] || OTHER;
  const at = m => { const i = NOW.indexOf(m); return i < 0 ? (m === OTHER ? 2e3 : 1e3) : i; };
  const eds = [...byCode].map(([code, bs]) => ({ code, bs, m: nameOf(code) }))
    .sort((a, b) => (at(a.m) - at(b.m)) || a.m.localeCompare(b.m) || String(b.bs[0].date).localeCompare(String(a.bs[0].date)) || a.code.localeCompare(b.code));
  const d = { brand: 'Yamaha', src: [SRC], bk: [[0, [], '']], models: [], cur: 0, cc: {}, sheets: [], figs: [],
    vars: [], vmod: {}, asm: [], desc: [], d: [], fw: 'Fig', mrp: {} };
  const g = { f: [], p: {}, dir: rel, files: [], spare: [], pick: 'Downloads > Yamaha Catalogue' };
  const asmI = new Map(), descI = new Map(), fIdx = new Map();
  const ai = a => { if (!asmI.has(a)) { asmI.set(a, d.asm.length); d.asm.push(a); } return asmI.get(a); };
  const di = a => { if (!descI.has(a)) { descI.set(a, d.desc.length); d.desc.push(a); } return descI.get(a); };
  const fi = f => { if (!fIdx.has(f)) { fIdx.set(f, g.f.length); g.f.push(f); } return fIdx.get(f); };
  for (const e of eds) {
    if (!d.models.includes(e.m)) { d.models.push(e.m); if (CC[e.m]) d.cc[e.m] = CC[e.m]; }
    const b = e.bs[0]; e.vi = d.vars.length;
    const v = `${e.m} · ${e.code} ${String(b.title || '').trim()} (${b.date})`; d.vars.push(v); d.vmod[v] = e.m; g.p[String(e.vi)] = {};
  }
  d.cur = d.models.filter(m => at(m) < NOW.length).length;
  if (scanB.length) { d.scan = scanB; for (const sb of scanB) if (!d.models.includes(sb[0])) { const o = d.models.indexOf(OTHER); if (o < 0) d.models.push(sb[0]); else d.models.splice(o, 0, sb[0]); if (CC[sb[0]]) d.cc[sb[0]] = CC[sb[0]]; } }
  info.models = d.models.filter(m => m !== OTHER).length; info.editions = eds.length;
  const rows = new Map(), hot = {}; info.hot = 0;
  const dgOk = new Map(), dgHere = b => { const k = String(b.dg.file); if (!isYamahaExtraDg(k)) return false; if (!dgOk.has(k)) { let z = -1; try { z = fs.statSync(path.join(dir, k)).size; } catch { z = -1; } dgOk.set(k, z === b.dg.size); } return dgOk.get(k); };
  // 19l: YPEC's own picture of a diagram when the YPEC sync (lib/ypecsync.mjs) has it with the places of its numbers: that picture is shown, so
  // every number sits exactly where Yamaha's dealer catalogue has it. Matched per model code by fig number and name.
  const yp = opt.sync ? path.join(opt.sync, 'yamaha', 'ypec') : null, ypRel = (opt.syncRel || 'catalogues/hero-sync') + '/yamaha/ypec/img/';
  let ypC = {}; if (yp) try { ypC = JSON.parse(fs.readFileSync(path.join(yp, 'coords.json'), 'utf8')) || {}; } catch { ypC = {}; }
  const nm = s => up(s).replace(/[^A-Z0-9]/g, ''), ypSize = new Map(); info.sitePics = 0;
  const ypFigs = code => { let m = null; try { m = JSON.parse(fs.readFileSync(path.join(yp, 'models', code + '.json'), 'utf8')); } catch { return null; } return m && Array.isArray(m.figs) ? m.figs : null; };
  const ypRef = (figs, f) => {
    const n = String(f.fig).trim(), c = figs.filter(x => x.ill && (String(x.no) === n || (/^\d+$/.test(n) && /^\d+$/.test(String(x.no)) && +x.no === +n)));
    const x = c.find(x => nm(x.name) === nm(f.name)) || (c.length === 1 ? c[0] : null); if (!x) return null;
    const file = String(x.ill).replace(/[^A-Za-z0-9._-]/g, '_') + '.PNG'; if (!Array.isArray(ypC[file]) || !(ypC[file][2] || []).length) return null;
    if (!ypSize.has(file)) { let z = 0; try { z = fs.statSync(path.join(yp, 'img', file)).size; } catch { z = 0; } ypSize.set(file, z); }
    return ypSize.get(file) ? `pf:${ypRel}${file}:0:${ypSize.get(file)}` : null;
  };
  // 24r: which news kits go with which edition: the news names its model code (or YPEC's parts list of that code points to the news), and most
  // of the kit's parts are in the edition's books (one news has a kit per bike: the FZ25 kit is not put on the R15)
  const ypNews = code => { if (!opt.sync) return null; try { const m = JSON.parse(fs.readFileSync(path.join(opt.sync, 'yamaha', 'ypec', 'models', code + '.json'), 'utf8')); return m && m.news ? new Set(Object.keys(m.news)) : null; } catch { return null; } };
  const eKits = new Map(); if (nKit.size) for (const e of eds) { const yn = ypNews(e.code); const all = new Set(); for (const b of e.bs) for (const f of b.figs || []) for (const r of f.rows || []) if (r[1]) all.add(ymKey(r[1]));
    const ks = []; for (const [k, v] of nKit) { if (!v.codes.has(e.code) && !(yn && yn.has(v.id))) continue; const n = v.parts.length, hit = v.parts.filter(([p]) => all.has(p)).length; if (hit >= 2 && hit >= Math.ceil(0.6 * n)) ks.push([k, hit / n]); }
    // two kits of one news that share parts (the FZ25 and R15 race kits): only the one that fits this edition best
    const keep = ks.filter(([k, fr]) => !ks.some(([o, fo]) => o !== k && nKit.get(o).id === nKit.get(k).id && (fo > fr || (fo === fr && o < k)) && nKit.get(o).parts.some(([p]) => nKit.get(k).parts.some(([q]) => q === p))));
    if (keep.length) eKits.set(e.vi, new Set(keep.map(x => x[0]))); }
  const kitName = k => String((S && S.mrp && S.mrp[k] && S.mrp[k].name) || 'Kit').trim();
  for (const e of eds) {
    const pg = g.p[String(e.vi)], have = new Set(), yf = yp && Object.keys(ypC).length ? ypFigs(e.code) : null;
    e.bs.forEach((b, bi) => {
      const figs = new Map();   // this book's fig label -> its name, so a fig split over two pages stays one fig
      for (const f of b.figs || []) {
        const list = (f.rows || []).filter(r => r[1] && (r[3] && Object.prototype.hasOwnProperty.call(r[3], e.code) ? !noQty(r[3][e.code]) : ((b.codes || []).length === 1 || !!b.all)))
          .filter(r => bi === 0 || !have.has(ymKey(r[1])));
        if (!list.length) continue;
        const name = up(f.name), f0 = String(f.fig);
        let fig = bi ? f0 + ' (' + b.date + ')' : f0;
        if (figs.has(fig) && figs.get(fig) !== name) { let n = 2; while (figs.has(fig + ' (' + n + ')') && figs.get(fig + ' (' + n + ')') !== name) n++; fig = fig + ' (' + n + ')'; }
        let ref = null;
        if (!figs.has(fig)) {
          figs.set(fig, name);
          let sp = yf && !bi && !b.ypec && ypRef(yf, f);
          if (b.ypec && f.ill) { const file = String(f.ill).replace(/[^A-Za-z0-9._-]/g, '_') + '.PNG'; if (!ypSize.has(file)) { let z = 0; try { z = fs.statSync(path.join(yp, 'img', file)).size; } catch { z = 0; } ypSize.set(file, z); } if (ypSize.get(file)) sp = `pf:${ypRel}${file}:0:${ypSize.get(file)}`; }   // 23m: a YPEC-only model shows YPEC's picture
          if (sp) { ref = sp; pg[fig] = fi(ref); info.diagrams++; info.sitePics++; if (bi) info.older++; }
          else { const vec = b.dg && Array.isArray(f.svg) && f.svg[0] > 0 && f.svg[1] > 0 && dgHere(b);
            // 23u: the book's redrawn (vector) diagrams, kept as they are in one zip in the Yamaha folder: shown instead of the scanned page when that
            // zip is here. 23v: several books may share one zip (the same drawing), and a fig may have only the drawing (no page of its own)
            if (vec) { ref = `pf:${rel}/${b.dg.file}:${f.svg[0]}:${f.svg[1]}`; info.vector = (info.vector || 0) + 1; }
            else if (f.page && f.crop) ref = `pdf:${b.rel || rel}/${b.file}:0:${b.size}:${f.page}:${f.crop}`;
            if (ref) { pg[fig] = fi(ref); info.diagrams++; if (bi) info.older++;
              if (Array.isArray(f.hot) && f.hot.length && !hot[ref]) { hot[ref] = f.hot; info.hot++; } } }
        } else if (pg[fig] != null) ref = g.f[pg[fig]];
        for (const r of list) {
          const pn = up(r[1]).replace(/–/g, '-'), k = ymKey(pn); if (bi === 0) have.add(k); (e.pk ||= new Set()).add(k);
          const rem = [], rm = colRem(r[4]); if (rm) rem.push(rm);
          if (toNew.has(k)) rem.push('New no. ' + show(toNew.get(k)));
          for (const o of toOld.get(k) || []) rem.push('Old no. ' + show(o));
          const ks = kit.get(k); if (ks) { rem.push('In kit: ' + ks.slice(0, 3).join(', ') + (ks.length > 3 ? ' and ' + (ks.length - 3) + ' more' : '')); }
          const ek = eKits.get(e.vi); for (const kk of nPart.get(k) || []) if (ek && ek.has(kk)) { const v = nKit.get(kk); if (v.only) rem.push('Yamaha sells this part only in kit ' + show(kk) + ' (Parts News ' + v.no + ')'); }
          if (bi) rem.push('From the ' + b.date + ' book');
          const q = r[3] && r[3][e.code] != null ? String(r[3][e.code]).trim() : '';
          const row = [0, ref ? -1 : -2, fig, ai(name), String(r[0] ?? '').trim(), pn, di(String(r[2] || '').trim()), q, rem.join('; '), 0, 0];
          const key = row.join('\u0001'), o = rows.get(key);
          if (o) o[11].add(e.vi); else { row.push(new Set([e.vi])); rows.set(key, row); }
          if (d.mrp[pn] == null && MRP[k] > 0) { d.mrp[pn] = Math.round(+MRP[k]); info.mrp++; }
        }
      }
    });
  }
  // 24r: each news kit is a section of its editions, the way the app shows kits (17h): a 'Kit' row (the kit's number, name, MRP) and its parts
  // with their quantities, so the kit page lists them and every part in it says it also comes in this kit
  info.news.rows = 0;
  const descOf = new Map(); if (eKits.size) for (const r of rows.values()) { const k = ymKey(r[5]); if (!descOf.has(k) && d.desc[r[6]]) descOf.set(k, d.desc[r[6]]); }
  const kVis = new Map(); for (const [vi, ks] of eKits) for (const kk of ks) (kVis.get(kk) || kVis.set(kk, new Set()).get(kk)).add(vi);
  for (const [kk, vis] of kVis) { const v = nKit.get(kk), pn = show(kk), fig = 'Kit ' + pn, asm = ai(up(kitName(kk)) + ' · KIT (YAMAHA PARTS NEWS ' + v.no + ')');
    const fits = [...new Set([...vis].map(vi => d.vmod[d.vars[vi]]))].join(', ');
    const sup = [...(toNew.has(kk) ? ['New no. ' + show(toNew.get(kk))] : []), ...(toOld.get(kk) || []).map(o => 'Old no. ' + show(o))];
    rows.set('kit\u0001' + kk, [0, -2, fig, asm, 'Kit', pn, di(kitName(kk)), '1', [...sup, 'Kit', 'Parts News ' + v.no + (v.only ? ': Yamaha sells these parts only in this kit' : ''), 'fits ' + fits].join(' · '), 0, 0, new Set(vis)]); info.news.rows++;
    if (d.mrp[pn] == null && MRP[kk] > 0) { d.mrp[pn] = Math.round(+MRP[kk]); info.mrp++; }
    v.parts.forEach(([p, q], i) => { const ppn = show(p), nm = descOf.get(p) || String((S && S.mrp && S.mrp[p] && S.mrp[p].name) || '').trim();
      rows.set('kitp\u0001' + kk + '\u0001' + p, [0, -2, fig, asm, String(i + 1), ppn, di(nm), q || '1', '', 0, 0, new Set(vis)]);
      if (d.mrp[ppn] == null && MRP[p] > 0) { d.mrp[ppn] = Math.round(+MRP[p]); info.mrp++; } }); }
  // 23p (Sam 2026-11-17 'exact RC ke colour ke hisab se hi catalogue open hona chahiye'): the colour types of a model code (YPEC sync) go with its
  // edition: vcol[edition] = [[type, colour name, part keys to hide, part keys that are this colour's own, product codes]]. A part of another colour
  // is hidden only when this colour's part for the same diagram + ref no. is in the edition, so nothing is ever hidden without its replacement.
  if (yp) { d.vcol = {}; info.colours = 0;
    for (const e of eds) { let m = null; try { m = JSON.parse(fs.readFileSync(path.join(yp, 'models', e.code + '.json'), 'utf8')); } catch { continue; }
      const v = colourSets(m, e.pk || new Set()); if (v) { d.vcol[String(e.vi)] = v; info.colours += v.length; } } }
  // 16h: parts only in the sync's MRP list (new parts, accessories, no book yet): findable under one 'price list' edition, with MRP and old/new numbers
  // 19u (Sam 2026-11-11, B44H350003 'toh phir eh show q nhi ho raha'): a part only in the MRP list that is the new number of a part some book has is
  // listed in that part's places (same model, diagram and ref no.) and not under 'no model'
  const byK = new Map(); for (const r of rows.values()) { const k = ymKey(r[5]), a = byK.get(k); if (a) a.push(r); else byK.set(k, [r]); }
  const oldPlaces = k => { const seen = new Set([k]), q = [k], out = []; while (q.length && seen.size < 12) { const x = q.shift(); for (const o of toOld.get(x) || []) { if (seen.has(o)) continue; seen.add(o); if (byK.has(o)) out.push([o, byK.get(o)]); else q.push(o); } } return out; };
  info.newPlaced = 0;
  // 23h: code -> bike: the name most model codes starting with it carry (B44. -> Saluto RX), else the short list of old bikes above
  const preName = new Map(); { const cnt = new Map(); for (const [c, n] of Object.entries(names)) { if (!n || n === OTHER) continue; const k = up(c).slice(0, 3), m = cnt.get(k) || new Map(); m.set(n, (m.get(n) || 0) + 1); cnt.set(k, m); }
    for (const [k, m] of cnt) { const a = [...m].sort((x, y) => y[1] - x[1]), all = a.reduce((t, x) => t + x[1], 0); if (a[0][1] * 2 > all || a.length === 1) preName.set(k, a[0][0]); } }
  const bikeOf = k => { const c = k.slice(0, 3); return /^[A-Z0-9]{3}$/.test(c) && !/^9/.test(c) && /[A-Z]/.test(c) ? (preName.get(c) || OLD_CODE[c] || '') : ''; };
  const codeVar = new Map(); info.byCode = 0;
  if (S) { const inRows = new Set([...rows.values()].map(r => ymKey(r[5]))); let vi = -1; info.sync = { ...info.sync, mrp: Object.keys(S.mrp || {}).length, other: 0, at: S.last_run || '' };
    for (const [pn0, v] of Object.entries(S.mrp || {})) { const k = ymKey(pn0); if (!k || inRows.has(k) || !(+(v && v.mrp) > 0)) continue; inRows.add(k);
      const pn = show(k), rem = [];
      if (toNew.has(k)) rem.push('New no. ' + show(toNew.get(k)));
      for (const o of toOld.get(k) || []) rem.push('Old no. ' + show(o));
      const ks = kit.get(k); if (ks) rem.push('In kit: ' + ks.slice(0, 3).join(', ') + (ks.length > 3 ? ' and ' + (ks.length - 3) + ' more' : ''));
      rem.push('Yamaha MRP list (weekly sync)');
      const pls = oldPlaces(k);
      const bk = pls.length ? '' : bikeOf(k);
      if (bk) { const c = k.slice(0, 3), ck = bk + '\u0001' + c; let cv = codeVar.get(ck);   // 23h: listed under the bike its number's code names
        if (cv == null) { if (!d.models.includes(bk)) { const o = d.models.indexOf(OTHER); if (o < 0) d.models.push(bk); else d.models.splice(o, 0, bk); if (CC[bk]) d.cc[bk] = CC[bk]; }
          cv = d.vars.length; const n = `${bk} · parts by number code ${c} (Yamaha MRP list, not in a parts book)`; d.vars.push(n); d.vmod[n] = bk; g.p[String(cv)] = {}; codeVar.set(ck, cv); }
        rows.set('sync\u0001' + k, [0, -2, 'MRP list', ai(`${up(bk)} · BY NUMBER CODE ${c} (MRP LIST, NOT IN A PARTS BOOK)`), '', pn, di(String(v.name || '').trim()), '', [...rem.slice(0, -1), `Bike from the number's code ${c}: ${bk} (not in a Yamaha parts book, check before fitting)`, rem[rem.length - 1]].join('; '), 0, 0, new Set([cv])]); info.byCode++; }
      else if (!pls.length) { if (vi < 0) { if (!d.models.includes(OTHER)) d.models.push(OTHER); vi = d.vars.length; const n = OTHER + ' · Yamaha MRP list (weekly sync)'; d.vars.push(n); d.vmod[n] = OTHER; g.p[String(vi)] = {}; }
        rows.set('sync\u0001' + k, [0, -2, 'MRP list', ai('YAMAHA MRP LIST (NO MODEL)'), '', pn, di(String(v.name || '').trim()), '', rem.join('; '), 0, 0, new Set([vi])]); }
      if (d.mrp[pn] == null) d.mrp[pn] = Math.round(+v.mrp); info.sync.other++;
      const dsc = di(String(v.name || '').trim()), rm = rem.slice(0, -1);
      for (const [o, rs] of pls) for (const r of rs) { const key = 'new\u0001' + k + '\u0001' + r[1] + '\u0001' + r[2] + '\u0001' + r[3] + '\u0001' + r[4], h = rows.get(key);
        if (h) { for (const x of r[11]) h[11].add(x); continue; }
        rows.set(key, [0, r[1], r[2], r[3], r[4], pn, dsc, r[7], [...rm.filter(t => t !== 'Old no. ' + show(o)), 'New number of ' + show(o), 'Yamaha MRP list (weekly sync)'].join('; '), 0, 0, new Set(r[11])]); info.newPlaced++; } } }
  for (const r of rows.values()) { r[11] = [...r[11]].sort((a, b) => a - b); if (/(Old|New) no\./.test(r[8])) info.oldNew++; if (/In kit:/.test(r[8])) info.kits++; d.d.push(r); }
  if (S && S.mrp) { const n = fillNames(d.d, d, di, S.mrp, ymKey); if (n) (info.sync = info.sync || {}).names = n; }   // 20s: a part with no name takes the weekly sync's name
  info.rows = rows.size;
  return { cat: d, dg: g, pnr: pnrOf(d), info, hot };
}

// run as its own process (node lib/yamahabuild.mjs <public dir> <yamaha dir> <out dir>), so a build never holds up the server
export function writeYamaha(pub, dir, out, sync) {
  const t = Date.now(), r = buildYamaha(dir, 'catalogues/yamaha', sync ? { sync } : {});
  fs.mkdirSync(out, { recursive: true });
  const put = (n, s) => { fs.writeFileSync(path.join(out, n + '.tmp'), s); fs.renameSync(path.join(out, n + '.tmp'), path.join(out, n)); };
  put('yamaha-hot.json', JSON.stringify(r.hot || {})); put('yamaha-dg.json', JSON.stringify(r.dg)); put('yamaha.json', JSON.stringify(addFound(r.cat, 'yamaha', path.dirname(dir))));
  const ms = r.cat.models.filter(m => m !== OTHER), pns = new Set(r.cat.d.map(x => x[5]));
  put('yamaha-app.json', JSON.stringify({ brand: 'Yamaha', pnr: r.pnr, models: ms, cnt: { m: ms.length, pn: pns.size } }));
  writeApp(pub, out);
  put('yamaha-build.json', JSON.stringify({ at: new Date().toISOString(), ms: Date.now() - t, ...r.info, missing: r.info.missing.length, missingFiles: r.info.missing.slice(0, 50) }));
  return r.info;
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  try { const i = writeYamaha(process.argv[2], process.argv[3], process.argv[4], process.argv[5]); console.log('yamaha build:', i.editions, 'editions,', i.rows, 'rows,', i.diagrams, 'diagrams,', i.missing.length, 'books not uploaded yet'); }
  catch (e) { console.error('yamaha build failed:', e.message); process.exit(1); }
}
