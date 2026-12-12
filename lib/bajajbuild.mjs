// Bajaj catalogue made on the server from Sam's folder Downloads > Bajaj Catalogue (uploaded by Admin into FILES_DIR/catalogues/bajaj, 12b):
// Raw Data/bajaj_build.json (all 290 books of PDF > Models: the Bajaj EPC viewer's plates for 247 of them, the model PDFs' own tables for
// the others, old -> new numbers from Excel/Bajaj_Band_Parts.xlsx; made on Sam's Mac) and the model PDFs: every diagram is the picture on
// its PDF page (pdf: refs, Sam's new colour PDFs); a picture only the Viewer_img zips have would be read out of them (pf: refs).
// 12c: plus every other part of each book's Bajaj BOM (Raw Data bajaj_bom_*), put into bajaj_build.json on the Mac.
// Sam 2026-10-23: no web prices (no 99rpm, no MRP csv); 16p: MRP only from Bajaj's own DMS list in bajaj_alt.json and no KTM / Husqvarna from the Bajaj EPC.
// Out: DATA_DIR/cat/bajaj.json + bajaj-dg.json (the app's brand file format) and the Bajaj lines of the app (part number table, models).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pnrOf, writeApp, zipIndex, xlsxRows } from './herobuild.mjs';

export const BAJAJ_ZIPS = Array.from({ length: 16 }, (_, i) => 'Viewer_img_' + String(i + 1).padStart(2, '0') + '.zip');   // only when a plate has no picture in its PDF (none now)
export const BAJAJ_RAW = ['bajaj_build.json'];
export const BAJAJ_ALT = 'bajaj_alt.json';
// 24zn (Sam 2026-11-29 'dlap me sabhi catalogues he'): Bajaj's spares catalogue PDFs (DLAP portal), read each week by brand_sync/bajaj_spc.py into spc/spc.json
export const BAJAJ_SPC = 'spc/spc.json';   // 16n: Raw Data/bajaj_alt.json (made on the Mac from Excel > Bajaj_DMS_Alternates + Bajaj_Parts_Rationalisation_2019): [old, new, 'n'|'a', source]
const SRC = "Bajaj EPC catalogue viewer (plates, diagrams), Bajaj spares catalogue PDFs (DLAP) and Bajaj model PDFs, old and new numbers from Bajaj's Excel, Sam's folder Downloads > Bajaj Catalogue";
export const OTHER = 'Other Bajaj (no model name)';
// the app's Bajaj names, on sale now first (CUR of them)
const ORDER = ['Pulsar 150', 'Pulsar 125', 'Pulsar 150 Twin Disc', 'Pulsar N160', 'Pulsar N150', 'Pulsar N125', 'Pulsar NS125', 'Pulsar NS160', 'Pulsar NS200',
  'Pulsar RS200', 'Pulsar N250', 'Pulsar F250', 'Pulsar NS400Z', 'Pulsar 220F', 'Pulsar P150', 'Platina 100', 'Platina 110', 'CT 110X', 'CT 125X',
  'Freedom 125 CNG', 'Avenger 160 Street', 'Avenger 220 Cruise', 'Dominar 400', 'Dominar 250',
  'Avenger 220 Street', 'Pulsar 180', 'CT 100', 'CT 110', 'Avenger 150 Street', 'Avenger 180 Street', 'Pulsar 135 LS', 'Pulsar AS150', 'Pulsar NS150',
  'Pulsar AS200', 'Pulsar 200', 'V15', 'V12', 'Discover 125', 'Discover 110', 'Discover 100', 'Discover 150', 'Discover 125M', 'Discover 100M',
  'Discover 125 ST', 'Discover 125T', 'Discover 100T', 'Discover D102C', 'Discover D105B',
  'Discover 135', 'Platina 125', 'XCD 125', 'XCD 135', 'Avenger 200', 'Boxer 150', 'Kristal', OTHER];   // 24zn: models only Bajaj's spares catalogue PDFs have
const CUR = 24;
const CC = { 'Pulsar 150': 149, 'Pulsar 125': 125, 'Pulsar 150 Twin Disc': 149, 'Pulsar N160': 165, 'Pulsar N150': 149, 'Pulsar N125': 125, 'Pulsar NS125': 125,
  'Pulsar NS160': 160, 'Pulsar NS200': 199, 'Pulsar RS200': 199, 'Pulsar N250': 249, 'Pulsar F250': 249, 'Pulsar NS400Z': 373, 'Pulsar 220F': 220,
  'Pulsar P150': 149, 'Platina 100': 102, 'Platina 110': 115, 'CT 110X': 115, 'CT 125X': 125, 'Freedom 125 CNG': 125, 'Avenger 160 Street': 160,
  'Avenger 220 Cruise': 220, 'Avenger 220 Street': 220, 'Dominar 400': 373, 'Dominar 250': 248, 'Pulsar 180': 178, 'CT 100': 102, 'CT 110': 115,
  'Avenger 150 Street': 150, 'Avenger 180 Street': 180, 'Pulsar 135 LS': 135, 'Pulsar AS150': 149, 'Pulsar NS150': 149, 'Pulsar AS200': 199,
  'Pulsar 200': 199, 'V15': 150, 'V12': 125, 'Discover 125': 125, 'Discover 110': 115, 'Discover 100': 102, 'Discover 150': 144, 'Discover 125M': 125,
  'Discover 100M': 102, 'Discover 125 ST': 125, 'Discover 125T': 125, 'Discover 100T': 102,
  'Discover 135': 134, 'Platina 125': 125, 'XCD 125': 125, 'XCD 135': 135, 'Avenger 200': 200, 'Boxer 150': 144, 'Kristal': 95 };
const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const up = s => String(s ?? '').trim().toUpperCase();
const tc = s => String(s).toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());

// the app's model for a PDF folder + edition title (the title decides: Pulsar 125's folder also has NS 125 books)
export function bajajModel(folder, title) {
  const t = up(title).replace(/\s+/g, ' '), f = up(folder);
  if (/^SKU /.test(t) || /UNNAMED/.test(f)) return OTHER;
  if (/KRISTAL/.test(t)) return 'Kristal'; if (/BOXER/.test(t)) return 'Boxer 150';   // 24zn: the spares catalogues' old models
  { const m = t.match(/\bXCD ?(\d{3})/); if (m) return 'XCD ' + m[1]; }
  if (/^DIS(COVER)? ?135|DISCOVER DTS-I 135/.test(t)) return 'Discover 135';
  if (/PLATINA 125/.test(t)) return 'Platina 125';
  if (/AVENGER (DTS-I )?200/.test(t)) return 'Avenger 200';
  if (/AVENGER/.test(t)) { const n = (t.match(/AVENGER (\d{3})/) || [])[1];
    if (n === '220') return /CRUISE/.test(t) ? 'Avenger 220 Cruise' : /STREET/.test(t) ? 'Avenger 220 Street' : 'Avenger 220 Cruise';
    return n ? 'Avenger ' + n + ' Street' : tc(folder); }
  if (/^CT ?1/.test(t)) { const m = t.match(/^CT ?(\d{3}) ?(X)?/); return m[1] === '125' ? 'CT 125X' : 'CT ' + m[1] + (m[2] ? 'X' : ''); }
  if (/^DISCO|^D10\dC?/.test(t) || /DISCOVER/.test(f)) {
    if (/D102C/.test(t)) return 'Discover D102C'; if (/D105B/.test(t)) return 'Discover D105B';
    if (/^DISCO-M|^DISCOVER M /.test(t)) return 'Discover 100M'; if (/DISCOVER-H/.test(t)) return 'Discover 150';
    const n = (t.match(/DISCOVER[- ]?(\d{3})/) || [])[1] || (f.match(/(\d{3})/) || [])[1];
    if (n === '100' || n === '125') { if (/ ST\b/.test(t)) return 'Discover ' + n + ' ST'; if (/ M[- ]/.test(t)) return 'Discover ' + n + 'M'; if (/ T[- ]/.test(t)) return 'Discover ' + n + 'T'; }
    return 'Discover ' + n; }
  if (/DOMINAR/.test(t)) return /250/.test(t) ? 'Dominar 250' : 'Dominar 400';
  if (/FREEDOM/.test(t)) return 'Freedom 125 CNG';
  if (/PLATINA/.test(t)) return /110/.test(t) ? 'Platina 110' : 'Platina 100';
  if (/^V ?1[25]/.test(t)) return /^V ?12/.test(t) ? 'V12' : 'V15';
  if (/PULS/.test(t)) {
    let m;
    if ((m = t.match(/\bNS ?(\d{3})|(\d{3}) NS\b/))) { const n = m[1] || m[2]; return n === '400' ? 'Pulsar NS400Z' : 'Pulsar NS' + n; }
    if ((m = t.match(/\bAS ?(\d{3})/))) return 'Pulsar AS' + m[1];
    if (/\bRS ?200|200 SS/.test(t)) return 'Pulsar RS200';
    if ((m = t.match(/\bN ?(\d{3})/))) return 'Pulsar N' + m[1];
    if (/F ?250/.test(t)) return 'Pulsar F250';
    if (/P ?150/.test(t)) return 'Pulsar P150';
    if (/135/.test(t)) return 'Pulsar 135 LS';
    if (/220/.test(t)) return 'Pulsar 220F';
    if (/200/.test(t)) return 'Pulsar 200';
    if (/180/.test(t)) return 'Pulsar 180';
    if (/150/.test(t)) return /TWIN DIS[CK]|\bTD\b/.test(t) ? 'Pulsar 150 Twin Disc' : 'Pulsar 150';
    if (/125/.test(t)) return 'Pulsar 125';
  }
  return tc(folder);
}

// 18n: a part name without its colour words (and Bajaj's own short colour codes), so colour versions of one part can share a diagram number
const COLOURS = new Set('BLK BLACK RED BLUE BLU WHITE WHT WH SILVER SILV SIL SLV GREY GRAY GRY GREEN GRN YELLOW YLW ORANGE ORG INK EBNY EBONY EB MATT MATTE MAT GLOSS GLOSSY PEARL PRL METALLIC MET BROWN BRN GOLD GOLDEN COPPER BRONZE CHROME PURPLE VIOLET PINK MAROON BEIGE CREAM CYAN NAVY SPARKLE SPARKLING BURNT SATIN DEC DECAL DCL S B W R G Y O BL BK SLVR MT PR'.split(' '));
export function colourBase(d) { const t = String(d || '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean); const k = t.filter(x => !COLOURS.has(x)); return k.length && k.length < t.length ? k.join(' ') : ''; }
// 18o (Sam 9 Nov, Pulsar 150 TD Fig 45 Ref 703, 881): the upload's plates of the new EPC books carry the EPC item number as ref, not
// the diagram number. 18u (Sam 10 Nov, Fig 45: diagram 1 = fairing, list 1 = washer): the line's place was wrong too; such a plate takes
// the diagram number (S.No.) the weekly sync read from the EPC site for that plate + part number (sn), else no number. Real refs (1-40) stay.
export function seqRefs(list, sn) {
  const n = list.map(l => /^\d+$/.test(String(l[0] ?? '').trim()) ? +String(l[0]).trim() : null), mx = Math.max(0, ...n.filter(v => v != null));
  if (mx < 100 || mx <= 3 * list.length) return list;
  // 18x: sn = Map part no. -> [[diagram number, site qty]]; a part the site shows under two numbers (KBUA0512 = 5 and 18) is listed once per number
  const tot = new Map(), cnt = new Map(), up = l => String(l[1] || '').trim().toUpperCase(), out = [];
  for (const l of list) tot.set(up(l), (tot.get(up(l)) || 0) + 1);
  for (const l of list) { const pn = up(l), ns = (sn && sn.get(pn)) || [], k = cnt.get(pn) || 0; cnt.set(pn, k + 1);
    const o = l.slice(), me = ns[Math.min(k, ns.length - 1)]; o[0] = me ? me[0] : ''; if (me && me[1] && ns.length > 1) o[3] = me[1]; out.push(o);
    if (k + 1 === tot.get(pn)) for (const x of ns.slice(k + 1)) { const e = l.slice(); e[0] = x[0]; if (x[1]) e[3] = x[1]; out.push(e); } }
  return out;
}
// 16k: the weekly Bajaj EPC sync on this server (brand_sync/brands/bajaj.py): per SKU its newest BOM's lines valid today, plates and the
// plate pictures it downloaded. Returns Map sku -> { s: sku info, h: BOM header, plates: [[label, imgRef, [[ref, pn, desc, qty]]]] }
export function syncBoms(dir, syncRel = 'catalogues/hero-sync') {
  const sd = path.join(dir, 'bajaj'), rj = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  const st = rj(path.join(sd, 'state.json')); if (!st || !st.boms) return null;
  const skus = rj(path.join(sd, 'skus.json')) || st.skus || {}, today = new Date().toISOString().slice(0, 10), out = new Map(), allSns = new Map(); out.gone = new Map();
  // 19a (Sam 10 Nov, "sabhi numbers point hona he" like the EPC site): plate pictures the site gave number places for (bajaj/coords.json)
  const placed = new Set(Object.keys(rj(path.join(sd, 'coords.json')) || {}));
  const file = u => crypto.createHash('sha1').update(u).digest('hex').slice(0, 16) + (path.extname(String(u).split('?')[0]).toLowerCase() || '').slice(0, 5);
  const img = u => { if (!u) return null; const ext = (path.extname(String(u).split('?')[0]).toLowerCase() || '').slice(0, 5);
    const f = crypto.createHash('sha1').update(u).digest('hex').slice(0, 16) + ext; try { const z = fs.statSync(path.join(sd, 'img', f)).size; return z > 0 ? `pf:${syncRel}/bajaj/img/${f}:0:${z}` : null; } catch { return null; } };
  for (const [bid, b] of Object.entries(st.boms)) {
    const d = rj(path.join(sd, 'boms', bid + '.json')); if (!d || !d.rows) continue;
    const sku = String(b.sku || '').trim(), s = skus[sku] || {}, h = d.header || {};
    if (['Commercial Vehicle', 'KTM', 'Husqvarna'].includes(s.vertical) || (!skus[sku] && /^(00JG|00JP|00JU|00JY|00A|00B|00RA)/.test(sku))) continue;   // as bajaj.py skips them
    /* 24zk (Sam's screenshot 2026-11-29, Pulsar 220F 00DK06ZZ Fig 24: 4 of 17 numbers): an SKU's newer BOM can come without the diagram numbers an
       older BOM of the same SKU had; every BOM's numbers are kept, and the newest BOM's lines without one take them (below) */
    { let A = allSns.get(sku); if (!A) allSns.set(sku, A = new Map());
      for (const r of d.rows) { const sn = String(r.sn || '').trim(), pn = String(r.pn || '').trim().toUpperCase(); if (!sn || !pn || !r.plate) continue;
        if (!A.has(r.plate_id)) A.set(r.plate_id, new Map()); const M = A.get(r.plate_id); if (!M.has(pn)) M.set(pn, []); if (!M.get(pn).some(x => x[0] === sn)) M.get(pn).push([sn, String(r.snq || '').trim()]); } }
    const o = out.get(sku); if (o && String(o.h.valid_from || '') + String(+o.bid).padStart(9, '0') > String(h.valid_from || '') + String(+bid).padStart(9, '0')) continue;
    const best = new Map();
    for (const r of d.rows) { if ((r.valid_to || '9999') < today || r.status === 'DELETED' || !r.pn) continue; if (r.gone) out.gone.set(sku + '|' + String(r.pn).trim().toUpperCase(), r.gone);   // 24zi: a part Bajaj took off (kept by the sync)
      const k = r.plate_id + '|' + r.item + '|' + r.pn; if (!best.has(k) || String(r.valid_from) > String(best.get(k).valid_from)) best.set(k, r); }
    const pl = new Map(), sns = new Map(), pics = new Map();
    for (const r of [...best.values()].sort((a, b) => (parseInt(a.item, 10) || 0) - (parseInt(b.item, 10) || 0) || String(a.item).localeCompare(String(b.item)))) {
      if (!pl.has(r.plate_id)) pl.set(r.plate_id, [r.plate ? r.plate_id + ' - ' + r.plate : 'All parts', null, []]);
      const P = pl.get(r.plate_id); if (!P[1] && r.img) P[1] = img(r.img);
      if (r.img && !pics.has(r.plate_id) && placed.has(file(r.img))) { const ref = img(r.img); if (ref) { pics.set(r.plate_id, ref); P[1] = ref; } }   // 18g: the plate's picture from any of its lines that has one on disk (the first line's could be a 403 or empty: 15 of 48 Pulsar 150 TD plates had one)
      // 18u (Sam 10 Nov): ref = sn, the diagram number the sync read from the EPC site's sbom page (S.No.); the line's place (18m) was wrong; none when unknown
      const pn = String(r.pn).trim().toUpperCase(), sn = String(r.sn || '').trim();
      // 18x (Sam 10 Nov, Fig 45: 18 missing): the site shows one part under two numbers (KBUA0512 = 5 and 18): the sync keeps the others in snx
      // [[number, site qty]] and the line's own site qty in snq; the part is listed once per number, as on the site
      const q0 = String(r.qty || '').trim(), ex = r.plate && sn && Array.isArray(r.snx) ? r.snx.filter(x => Array.isArray(x) && String(x[0] || '').trim()) : [];
      P[2].push([r.plate ? sn : '', pn, r.desc || '', String(r.snq || '').trim() || q0]);
      for (const x of ex) P[2].push([String(x[0]).trim(), pn, r.desc || '', String(x[1] || '').trim() || q0]);
      if (sn) { if (!sns.has(r.plate_id)) sns.set(r.plate_id, new Map()); const M = sns.get(r.plate_id); if (!M.has(pn)) M.set(pn, []);
        M.get(pn).push([sn, String(r.snq || '').trim()], ...ex.map(x => [String(x[0]).trim(), String(x[1] || '').trim()])); } }
    const key = t => String(t).split(/(\d+)/).map(x => /^\d+$/.test(x) ? x.padStart(6, '0') : x).join('');
    out.set(sku, { bid, s, h, sns, pics, plates: [...pl].sort((a, b) => key(a[0]).localeCompare(key(b[0]))).map(x => x[1]) });
  }
  // 24zk: the older BOMs' numbers for lines the newest BOM gives none
  for (const [sku, x] of out) { const A = allSns.get(sku); if (!A) continue;
    for (const [pid, M] of A) { if (!x.sns.has(pid)) x.sns.set(pid, new Map()); const N = x.sns.get(pid); for (const [pn, v] of M) if (!N.has(pn)) N.set(pn, v); }
    for (const P of x.plates) { const pid = String(P[0]).split(' - ')[0], M = A.get(pid); if (!M) continue; const used = new Map();
      for (const r of P[2]) if (!r[0] && M.has(r[1])) { const v = M.get(r[1]), i = used.get(r[1]) || 0; if (v[i]) { r[0] = v[i][0]; used.set(r[1], i + 1); } } } }
  return out;
}

// 17b: two part names say the same part: at least half of their words (generic ones like ASSY, KIT left out) are shared; an unknown name is given the benefit of the doubt
const GENERIC = new Set('ASSY ASSEMBLY ASSLY ASLY COMP COMPLETE KIT SET WITH WTIH AND FOR THE OF NO'.split(' '));
const words = s => new Set(String(s || '').toUpperCase().split(/[^A-Z0-9]+/).filter(x => x.length > 1 && !GENERIC.has(x) && !/^\d+$/.test(x)));
// 17c: the EPC list's other pairs need at least one word in common (TOOLKIT = TOOL KIT): a battery case is never a fuel pump
export function shareWord(a, b) { if (!a || !b) return true; const A = words(a), B = words(b), jb = [...B].join(''), ja = [...A].join(''); for (const x of A) if (B.has(x) || (x.length > 3 && jb.includes(x))) return true; for (const x of B) if (x.length > 3 && ja.includes(x)) return true; return false; }
export const isKit = (pn, name) => /^36[A-Z]{2}[0-9A-Z]{4}$/.test(String(pn || '')) || /\bKIT\b/i.test(String(name || ''));
export function sameName(a, b) { if (!a || !b) return true; const A = words(a), B = words(b); let c = 0; for (const x of A) if (B.has(x)) c++; return c / Math.max(1, new Set([...A, ...B]).size) >= 0.5; }

/* dir: the uploaded folder (all files flat in it); rel: that folder as pf: refs name it. Returns { cat, dg, pnr, info } */
// 24zn: a spares catalogue's name from its file ('Obsoleted Models/SPC Pulsar 200 REV 00 SEPT 08.pdf' -> 'Pulsar 200 REV 00 SEPT 08') and its date
export function spcName(file) { return String(file).split('/').pop().replace(/\.pdf$/i, '').replace(/^(?:OBD2-?|NEW |SPC\b|[\s-])+/i, '').replace(/^(?:SPC\b|[\s-])+/i, '').replace(/\s+/g, ' ').trim(); }
export function spcDate(name) { let best = null; for (const m of String(name).toLowerCase().matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s.\-]*(\d{4}|\d{2})\b/g)) { const y = +m[2]; best = [y < 100 ? 2000 + y : y, MON.findIndex(x => x.toLowerCase() === m[1]) + 1]; } return best; }

export function buildBajaj(dir, rel = 'catalogues/bajaj', opt = {}) {
  const zix = opt.zipIndex || zipIndex;
  const B = JSON.parse(fs.readFileSync(path.join(dir, 'bajaj_build.json'), 'utf8'));
  const info = { models: 0, editions: 0, rows: 0, diagrams: 0, noDiagram: 0, pdfDiagrams: 0, oldNew: 0, bom: 0 };
  // the viewer's pictures: <hash>.jpg -> pf: ref in its zip
  const pic = new Map(), files = [];
  for (const f of BAJAJ_ZIPS) {
    const p = path.join(dir, f); if (!fs.existsSync(p)) continue;
    files.push([f, fs.statSync(p).size]);
    let ix; try { ix = zix(p); } catch (e) { console.log('bajaj: ' + f + ' not read:', e.message); continue; }
    for (const [n, [o, l]] of ix) { const h = path.basename(n).replace(/\.jpe?g$/i, ''); if (!pic.has(h)) pic.set(h, `pf:${rel}/${f}:${o}:${l}`); }
  }
  // old -> new numbers: a part's line says its new no., a new part's line its old ones
  const toNew = new Map(), toOld = new Map();
  // 17b (Sam 2026-10-30, JL511254 listed 8 'old numbers': a wiring harness plate, a drum bolt, a washer, a spring, a breather plate...): Bajaj's old/new list also
  // points many different parts at one new number (a kit, a colour set). A new number that 3 or more old numbers point at is kept only for the old parts with the same name.
  const nameOf = new Map(), nm = (pn, ds) => { pn = up(pn); ds = String(ds || '').trim(); if (pn && ds && !nameOf.has(pn)) nameOf.set(pn, ds); };
  for (const e of B.eds || []) { for (const [, , list] of e.plates || []) for (const [, pn, ds] of list || []) nm(pn, ds); for (const [, , pn, ds] of e.bom || []) nm(pn, ds); }
  const ON = (B.oldnew || []).map(([o, n]) => [o, String(n || '').split(',').map(x => x.trim()).filter(x => x && x !== o)]).filter(([o, ns]) => o && ns.length);
  const fan = new Map(); for (const [, ns] of ON) for (const n of ns) fan.set(n, (fan.get(n) || 0) + 1);
  info.oldNewDropped = 0;
  for (const [o, ns0] of ON) { const ns = ns0.filter(n => { const ok = (fan.get(n) || 0) < 3 ? shareWord(nameOf.get(o), nameOf.get(n)) : sameName(nameOf.get(o), nameOf.get(n)); if (!ok) info.oldNewDropped++; return ok; }); if (!ns.length) continue;
    const n = ns.join(', '); toNew.set(o, n); const a = toOld.get(n) || []; if (!a.includes(o)) a.push(o); toOld.set(n, a); }
  // 16n: Bajaj DMS alternates + the 2019 circular, like Hero: 'n' = the old no. is replaced by the new one, 'a' = both can be fitted (alternate, or the kit that has it)
  const alt = new Map(), mul = (m, k, v) => { const a = m.get(k) || []; if (!a.includes(v)) a.push(v); m.set(k, a); };
  let AL = null; try { AL = JSON.parse(fs.readFileSync(path.join(dir, BAJAJ_ALT), 'utf8')); } catch {}
  const rat = new Map();   // the 2019 circular's parts: 'Rationalised (Bajaj circular 0135, 26-08-2019)' on the old and the new line
  const nn = new Set(((AL && AL.pairs) || []).filter(p => p[2] === 'n').map(p => up(p[0]) + '|' + up(p[1])));   // listed both ways: either fits, so alternate
  for (const [o0, n0, k0, src] of (AL && AL.pairs) || []) { const o = up(o0), n = up(n0); if (!o || !n || o === n || /\(kit\)/i.test(String(src || ''))) continue;   // 17c (Sam 'alternate part mujhe exact chahiye'): a kit that has the part is not an alternate
    let k = k0 === 'n' && nn.has(n + '|' + o) ? 'a' : k0;
    if (k === 'n' && toNew.get(n) === o) { toNew.delete(n); const t = (toOld.get(o) || []).filter(x => x !== n); if (t.length) toOld.set(o, t); else toOld.delete(o); k = 'a'; }   // the Excel says the other way round: either fits
    const c = /^Bajaj circular\s+(\S+)\s*(.*)$/.exec(String(src || '')); if (c) { const t = 'Rationalised (Bajaj circular ' + c[1] + (c[2] ? ', ' + c[2].trim() : '') + ')'; rat.set(o, t); rat.set(n, t); }
    if (k !== 'n' && (isKit(o, nameOf.get(o)) || isKit(n, nameOf.get(n)))) continue;   // 17c: a kit is not an alternate of one of its parts
    if (k === 'n') { if (!toNew.has(o)) toNew.set(o, n); else if (toNew.get(o) !== n) mul(alt, o, n); mul(toOld, n, o); }
    else { mul(alt, o, n); mul(alt, n, o); } }
  info.alt = AL ? (AL.pairs || []).length : 0;
  // 16v (Sam 2026-10-30, JR403608): numbers linked through another number (DT402404 -> JR403608, JU402400 -> DT402404) are one part family: show them all
  // 16z (Sam 2026-10-30, JG561204 showed 9 'alternates'): follow the old -> new chain only (old of old, new of new); parts that only share a new number (several parts made into one kit) are not each other's alternates
  const chainOf = (m1, mN) => pn => { const out = new Set([pn]), q = [pn]; while (q.length && out.size <= 11) { const x = q.shift(); for (const y of [...(m1.has(x) ? [m1.get(x)] : []), ...(mN.get(x) || [])]) if (!out.has(y)) { out.add(y); q.push(y); } } return out; };
  const fwd = chainOf(toNew, new Map()), back = chainOf(new Map(), toOld);
  const famOf = pn => { const a = [...new Set([...fwd(pn), ...back(pn)])].filter(x => x !== pn); return a.length <= 10 ? a : []; };   // a long chain is more likely a data slip than one part
  const d = { brand: 'Bajaj', src: [SRC], bk: [[0, [], '']], models: [], cur: CUR, cc: {}, sheets: [], figs: [],
    vars: [], vmod: {}, asm: [], desc: [], d: [], fw: 'Fig', mrp: {} };
  const g = { f: [], p: {}, dir: rel, files, spare: [], pick: 'Downloads > Bajaj Catalogue' };
  const asmI = new Map(), descI = new Map(), fIdx = new Map();
  const ai = a0 => { const a = /DIAGRAM NAHI/i.test(a0) ? 'ALL PARTS (NO DIAGRAM IN EPC)' : a0; if (!asmI.has(a))   // 24n: Sam's English-only rule, the old Hinglish 'All parts' section name
     { asmI.set(a, d.asm.length); d.asm.push(a); } return asmI.get(a); };
  const di = a => { if (!descI.has(a)) { descI.set(a, d.desc.length); d.desc.push(a); } return descI.get(a); };
  const fi = f => { if (!fIdx.has(f)) { fIdx.set(f, g.f.length); g.f.push(f); } return fIdx.get(f); };
  const at = m => { const i = ORDER.indexOf(m); return i < 0 ? 1e3 : i; };
  const when = e => e.year * 12 + Math.max(0, MON.indexOf(e.mon));
  // 16k: SKUs the weekly EPC sync has and the upload does not -> new editions; for the others, the parts their EPC BOM has now and the upload lacks
  const SY = opt.sync ? syncBoms(opt.sync, opt.syncRel) : null, mine = new Set((B.eds || []).map(e => String(e.sku)));
  const eds0 = [...(B.eds || [])];
  if (SY) { info.sync = { models: [], parts: 0 };
    for (const [sku, x] of SY) { if (mine.has(sku) || !x.plates.length) continue;
      const vf = String(x.h.valid_from || ''), y = +vf.slice(0, 4) || new Date().getFullYear(), mo = MON[(+vf.slice(5, 7) || 1) - 1];
      eds0.push({ sku, title: x.s.desc || 'SKU ' + sku, folder: x.s.brand || 'Unnamed SKU', mon: mo, year: y, sync: x.plates }); info.sync.models.push(sku + ' ' + (x.s.desc || '')); } }
  // 23k (Sam 2026-11-16 '36DJ4005 hamare catalogue me hona chahiye tha'): a part Bajaj's dealer part list (DMS) has with an MRP and no book has is listed too,
  // under 'Other Bajaj', with the list's name and MRP (no bike, no diagram)
  if (AL && AL.nm) { const inB = new Set(nameOf.keys()); if (SY) for (const [, x] of SY) for (const [, , list] of x.plates) for (const [, pn] of list) inB.add(up(pn));
    const L = []; for (const [pn, ds] of Object.entries(AL.nm)) if (!inB.has(pn) && +AL.mrp[pn] > 0) L.push(['', pn, ds, '']);
    if (L.length) { const t = new Date(AL.dmsAt || Date.now()); eds0.push({ sku: 'DMS', title: 'Bajaj dealer part list, no bike named', folder: 'Unnamed SKU', mon: MON[t.getMonth()], year: t.getFullYear(), plates: [['Bajaj dealer part list', null, L]], bom: [] }); info.listOnly = L.length; }
    // 24zj: a part only an older dealer list has (no MRP there, or gone from the newer lists) comes back here, saying so
    const said = new Set(L.map(x => x[1])), L2 = [], rem2 = new Map();
    for (const [pn, [ds, ns, at]] of Object.entries(AL.old || {})) { if (inB.has(pn) || said.has(pn) || AL.nm[pn]) continue; L2.push(['', pn, ds, '']);
      rem2.set(pn, ['Only in the old Bajaj dealer list' + (at ? ' of ' + at : '') + ', not in the current one', +AL.mrp[pn] > 0 ? '' : 'no MRP there', ns ? 'Not serviceable (Bajaj)' : ''].filter(Boolean).join('; ')); }
    if (L2.length) { eds0.push({ sku: 'DMS-OLD', title: 'Bajaj old dealer list, no bike named', folder: 'Unnamed SKU', mon: 'Nov', year: 2026, plates: [['Bajaj old dealer list', null, L2]], bom: [], rem: rem2 }); info.oldList = L2.length; } }
  // 24zn: every Bajaj spares catalogue PDF (spc/spc.json, newest revision of each book) is an edition of its model: its plates, each plate's
  // diagram = its page of the PDF, its lines with the catalogue's own ref no., qty and remark ('For ABS Model')
  let SP = []; try { SP = JSON.parse(fs.readFileSync(path.join(dir, BAJAJ_SPC), 'utf8')); } catch {}
  {  info.spc = { books: 0, lines: 0, epcDiagrams: 0, epcNumbers: 0 };
    for (const b of SP) { if (!b || !b.file || !(b.plates || []).length) continue;
      const nm = spcName(b.file), dt = spcDate(nm), rem = new Map();
      const plates = b.plates.map(p => [p.no + ' - ' + String(p.name || 'Plate ' + p.no).toUpperCase(), ['pdf', p.page, /^[\d.]+,[\d.]+,[\d.]+,[\d.]+$/.test(String(p.crop || '')) ? p.crop : '0,0,1,1'],   // the diagram's part of the page (bajaj_spc.py)
       
        (p.rows || []).map(r => { const pn = up(r[1]); if (r[4] && !rem.has(pn)) rem.set(pn, 'Bajaj catalogue: ' + r[4]); info.spc.lines++; return [r[0], pn, r[2], r[3]]; })]);
      eds0.push({ sku: 'SPC-' + crypto.createHash('md5').update(b.file).digest('hex').slice(0, 6).toUpperCase(), title: nm + ' (Bajaj catalogue)',
        spcTitle: nm, folder: b.file.split('/')[0], mon: dt ? MON[dt[1] - 1] : 'Jan', year: dt ? dt[0] : 2000, file: 'spc/' + b.file, size: b.size, plates, bom: [], rem });
      info.spc.books++; } }
  const eds = eds0.map(e => ({ ...e, m: bajajModel(e.folder, e.spcTitle || e.title) }))
    .sort((a, b) => (at(a.m) - at(b.m)) || a.m.localeCompare(b.m) || (when(b) - when(a)) || String(b.sku).localeCompare(String(a.sku)));
  for (const e of eds) {
    if (!d.models.includes(e.m)) { d.models.push(e.m); if (CC[e.m]) d.cc[e.m] = CC[e.m]; }
    e.vi = d.vars.length; const v = `${e.m} · ${String(e.title).trim()} (${e.mon}, ${e.year}) · ${e.sku}`; d.vars.push(v); d.vmod[v] = e.m; g.p[String(e.vi)] = {};
  }
  /* 24zn (Sam 'jo kuch EPC me missing tha o sabhi isme he'): an EPC plate with no picture takes the same plate of the model's spares catalogue
     (the catalogue plate that has most of its parts, at least half of them and 2 or more), and its lines with no diagram number take the catalogue's number */
  const SPI = new Map();
  for (const b of SP) { if (!b || !b.file) continue; const nm = spcName(b.file), m = bajajModel(b.file.split('/')[0], nm), dt = spcDate(nm) || [0, 0];
    for (const p of b.plates || []) { const rf = new Map(); for (const r of p.rows || []) { const pn = up(r[1]); if (r[0] && !rf.has(pn)) rf.set(pn, String(r[0])); }
      if (!rf.size) continue; const a = SPI.get(m) || []; a.push({ when: dt[0] * 12 + dt[1], rf, ref: `pdf:${rel}/spc/${b.file}:0:${b.size}:${p.page}:${/^[\d.]+,[\d.]+,[\d.]+,[\d.]+$/.test(String(p.crop || '')) ? p.crop : '0,0,1,1'}` }); SPI.set(m, a); } }
  const spcFor = (m, pns) => { const P = [...new Set(pns.map(up).filter(Boolean))]; if (P.length < 2) return null; let best = null, bs = 0;
    for (const c of SPI.get(m) || []) { let n = 0; for (const pn of P) if (c.rf.has(pn)) n++; const sc = n / P.length + c.when / 1e7; if (n >= 2 && n / P.length >= 0.5 && sc > bs) { bs = sc; best = c; } }
    return best; };
  d.cur = d.models.filter(m => at(m) < CUR).length;
  info.models = d.models.filter(m => m !== OTHER).length; info.editions = eds.length;
  const rows = new Map();
  for (const e of eds) {
    const pg = g.p[String(e.vi)], seen = new Map(), plate = new Map();
    /* 18i (Sam 9 Nov, Pulsar 150 TD 2026: one 'All parts' page of 393 parts, no diagrams): when the upload has no diagram for this book but the weekly
       EPC sync has its plates with pictures, the plates come from the sync and the upload's other parts go under 'Fig 0 Other parts' */
    const xs = SY && !e.sync && SY.get(String(e.sku)), xs0 = SY && SY.get(String(e.sku));
    if (xs && xs.plates.some(p => p[1]) && !(e.plates || []).some(([, diag]) => (typeof diag === 'string' && pic.get(diag)) || (Array.isArray(diag) && diag[0] === 'pdf' && diag[2]))) { e.sync = xs.plates; e.syncAll = 1; info.syncAll = (info.syncAll || 0) + 1; }
    const add = (fig, asm, ref, rf, pn, ds, q, more) => {
      const rem = [], F0 = fwd(pn), B0 = back(pn); if (toNew.has(pn)) rem.push((B0.has(toNew.get(pn)) ? 'Alternate' : 'New') + ' no. ' + toNew.get(pn)); for (const o of toOld.get(pn) || []) rem.push((F0.has(o) ? 'Alternate' : 'Old') + ' no. ' + o); { const gd = SY && SY.gone && SY.gone.get(String(e.sku) + '|' + pn); if (gd) rem.push('Removed by Bajaj on ' + gd); }   /* 17d: Bajaj's lists say both ways (a loop): either fits */
      for (const x of alt.get(pn) || []) if (x !== toNew.get(pn)) rem.push('Alternate no. ' + x); { const said = new Set([pn, toNew.get(pn), ...(toOld.get(pn) || []), ...(alt.get(pn) || [])]); const F = F0, Bk = B0; for (const x of famOf(pn)) if (!said.has(x)) rem.push((F.has(x) && !Bk.has(x) ? 'New' : Bk.has(x) && !F.has(x) ? 'Old' : 'Alternate') + ' no. ' + x); }   /* 17d: new of new = New no., old of old = Old no. */ if (rat.has(pn)) rem.push(rat.get(pn)); if (more) rem.push(more);
      if (!String(ds || '').trim()) ds = nameOf.get(pn) || (AL && AL.nm && AL.nm[pn]) || (AL && AL.old && AL.old[pn] && AL.old[pn][0]) || '';   // 24zk: a book line with no name (00DK06ZZ fig 24 JC101112) takes the part's name from the other books / dealer lists
      const row = [0, ref ? -1 : -2, fig, ai(asm), String(rf ?? '').trim(), pn, di(String(ds || '').trim()), String(q ?? ''), rem.join('; '), 0, 0];
      const key = row.join('\u0001'), o = rows.get(key);
      if (o) o[11].add(e.vi); else { row.push(new Set([e.vi])); rows.set(key, row); }
    };
    if (e.sync) for (const [label, ref, list] of e.sync) {   // 16k: a model only the weekly EPC sync has: its plates, diagram = the plate picture it downloaded
      const m = /^\s*(\d+[A-Z]?)\s*-\s*(.*)$/i.exec(String(label)), f0 = m ? m[1] : String(label), asm = (m ? m[2] : String(label)).trim().toUpperCase();
      const nth = (seen.get(f0) || 0) + 1; seen.set(f0, nth); const fig = nth > 1 ? f0 + ' (' + nth + ')' : f0;
      const sm = !ref && !/^0$|NO DIAGRAM/.test(f0 + ' ' + asm) ? spcFor(e.m, list.map(x => x[1])) : null, r1 = ref || (sm && sm.ref);   // 24zn
      if (sm) info.spc.epcDiagrams++;
      if (r1) { pg[fig] = fi(r1); info.diagrams++; } else info.noDiagram++;
      for (const [rf, pn, ds, q] of list) { const r2 = sm && !String(rf ?? '').trim() ? sm.rf.get(up(pn)) || '' : rf; if (r2 !== rf) info.spc.epcNumbers++; add(fig, asm, r1, r2, pn, ds, q, sm ? 'Bajaj EPC (weekly sync); diagram from the Bajaj spares catalogue' : 'Bajaj EPC (weekly sync)'); }   // 18u: rf = the diagram number (S.No.) from the EPC site; none on 'All parts'
    }
    if (e.syncAll) { const have = new Set(); for (const r of rows.values()) if (r[11].has(e.vi)) have.add(r[5]);
      const rest = []; for (const [, , list] of e.plates || []) for (const [rf, pn0, ds, q] of list || []) rest.push([up(pn0), ds, q]); for (const [, , pn0, ds, q] of e.bom || []) rest.push([up(pn0), ds, q]);
      for (const [pn, ds, q] of rest) if (pn && !have.has(pn)) { have.add(pn); add('0', 'OTHER PARTS (NOT ON AN EPC PLATE)', null, '', pn, ds, q, 'Bajaj BOM list'); }
    }
    if (!e.syncAll) (e.plates || []).forEach(([label, diag, list], k) => {
      const m = /^\s*(\d+[A-Z]?)\s*-\s*(.*)$/i.exec(String(label || '')), f0 = m ? m[1] : String(k + 1), asm = (m ? m[2] : String(label || '')).trim().toUpperCase();
      const nth = (seen.get(f0) || 0) + 1; seen.set(f0, nth); const fig = nth > 1 ? f0 + ' (' + nth + ')' : f0;
      let ref = null;
      if (typeof diag === 'string') ref = pic.get(diag) || null;
      else if (Array.isArray(diag) && diag[0] === 'pdf' && diag[2]) { ref = `pdf:${rel}/${e.file}:0:${e.size}:${diag[1]}:${diag[2]}`; info.pdfDiagrams++; }
      // 19a: the book's picture (PDF page / viewer jpg) has no number places, so the numbers were only guessed by the reader and some were off or
      // missing; when the EPC site gave places on its own picture of this plate, that picture is shown (every number exactly where the site has it)
      { const sp = xs0 && xs0.pics && xs0.pics.get(f0); if (sp) { if (ref && String(ref).startsWith('pdf:')) info.pdfDiagrams--; ref = sp; info.sitePics = (info.sitePics || 0) + 1; } }
      const sm = !ref && !e.file?.startsWith?.('spc/') && !/^0$|NO DIAGRAM/.test(f0 + ' ' + asm) ? spcFor(e.m, (list || []).map(x => x[1])) : null;   // 24zn
      if (sm) { ref = sm.ref; info.spc.epcDiagrams++; }
      if (ref) { pg[fig] = fi(ref); info.diagrams++; } else info.noDiagram++;
      if (!plate.has(f0)) plate.set(f0, [fig, asm, ref, !!m, sm]);
      for (const [rf, pn0, ds, q] of seqRefs(list || [], xs0 && xs0.sns.get(f0))) { const pn = up(pn0); if (!pn) continue; const r2 = sm && !String(rf ?? '').trim() ? sm.rf.get(pn) || '' : rf; if (r2 !== rf) info.spc.epcNumbers++; add(fig, asm, ref, r2, pn, ds, q, [e.rem && e.rem.get(pn), sm ? 'Diagram from the Bajaj spares catalogue' : ''].filter(Boolean).join('; ')); }
    });
    // 12c: the rest of the Bajaj BOM (Raw Data bom files): every part of this book's BOM the plates do not list, under its plate (no ref no.)
    if (!e.syncAll) for (const [pl, name, pn0, ds, q, , to] of e.bom || []) {
      const pn = up(pn0); if (!pn) continue;
      const [fig, asm, ref, , sm] = plate.get(String(pl)) || [String(pl), up(name), null];
      /* 24zk: its diagram number from the EPC site (any BOM of this SKU), so it is circled on the diagram too (00DK06ZZ Fig 24: 13 lines) */
      const sv = xs0 && xs0.sns && xs0.sns.get(String(pl)), rf2 = sv && sv.get(pn) && sv.get(pn)[0] ? String(sv.get(pn)[0][0]) : (sm && sm.rf.get(pn)) || '';   // 24zn: or the spares catalogue's number when its diagram is shown
      add(fig, asm, ref, rf2, pn, ds, q, 'Bajaj BOM list' + (to ? ', used till ' + to : '')); info.bom++;
    }
    const x = SY && !e.sync && SY.get(String(e.sku));
    if (x) { const have = new Set(); for (const r of rows.values()) if (r[11].has(e.vi)) have.add(r[5]);
      for (const [label, ref, list] of x.plates) { const m = /^\s*(\d+[A-Z]?)\s*-\s*(.*)$/i.exec(String(label)), f0 = m ? m[1] : String(label);
        const P = plate.get(f0), [fig, asm, r1] = P && P[3] ? P : [P ? f0 + ' (EPC)' : f0, (m ? m[2] : String(label)).trim().toUpperCase(), ref], r0 = r1 || ref;   // 18i: never the upload's unnumbered 'All parts' page
        if (r0 && pg[fig] == null) { pg[fig] = fi(r0); info.diagrams++; }   // 18h: an uploaded plate with no picture takes the weekly sync's plate picture (Pulsar 150 TD 2026: 15 of 48)
        const fresh = new Set();   // 18x: a part this pass adds may come again under its other diagram number
        for (const [rf, pn, ds, q] of list) if (!have.has(pn) || fresh.has(pn)) { have.add(pn); fresh.add(pn); add(fig, asm, r0, rf, pn, ds, q, 'Bajaj EPC (weekly sync)'); info.sync.parts++; } } }
  }
  /* 24zs (Sam 2026-12-02 "bajaj me kounse models ki diagram show nhi hota"): a plate with no picture in its book (12 books had none at all:
     Pulsar 200 4V 00JL03ZZ, AS 200 00JL09ZZ, NS 160 FI 00JF03ZZ...) takes the picture of the same plate in another book of the same bike:
     the same section name and at least half of its part numbers on that plate (the closest date first) */
  { const an = x => String(d.asm[x] || '').toUpperCase().replace(/[^A-Z]/g, ''), mOf = vi => d.vmod[d.vars[vi]] || '', when = vi => { const m = String(d.vars[vi]).match(/\((\w+), (\d{4})\)/); return m ? +m[2] * 12 + Math.max(0, MON.indexOf(m[1])) : 0; };
    const P = new Map();   // edition -> fig -> { a: section, pns: Set }
    for (const r of rows.values()) for (const vi of r[11]) { let e = P.get(vi); if (!e) P.set(vi, e = new Map()); let x = e.get(r[2]); if (!x) e.set(r[2], x = { a: an(r[3]), pns: new Set() }); x.pns.add(r[5]); }
    const byM = new Map(); for (const vi of P.keys()) { const m = mOf(vi); if (!byM.has(m)) byM.set(m, []); byM.get(m).push(vi); }
    info.platesFromOtherBook = 0; const lent = new Map();   // 'edition|fig' -> [donor edition, donor fig]
    for (const [vi, figs] of P) { const pg = g.p[String(vi)] || (g.p[String(vi)] = {}); if (mOf(vi) === OTHER) continue;
      for (const [fig, x] of figs) { if (pg[fig] != null || fig === '0' || !x.a || /^(ALLPARTS|OTHERPARTS)/.test(x.a) || x.pns.size < 2) continue;
        let best = null, bs = -1;
        for (const vj of byM.get(mOf(vi)) || []) { if (vj === vi) continue; const pj = g.p[String(vj)]; if (!pj) continue;
          for (const [fj, y] of P.get(vj) || []) { if (pj[fj] == null || y.a !== x.a) continue; let n = 0; for (const p of x.pns) if (y.pns.has(p)) n++;
            if (n < 2 || n / x.pns.size < 0.5) continue; const sc = n / x.pns.size * 1e6 - Math.abs(when(vj) - when(vi)) + (fj === fig ? 1 : 0); if (sc > bs) { bs = sc; best = [vj, fj]; } } }
        if (best) { pg[fig] = g.p[String(best[0])][best[1]]; lent.set(vi + '|' + fig, best); info.platesFromOtherBook++; } } }
    // the numbers on a lent picture are the other book's: a line there takes that book's number for its part (when all its books took the same picture)
    if (lent.size) { const dRef = new Map(); for (const r of rows.values()) for (const vj of r[11]) if (String(r[4] || '').trim()) { const k = vj + '|' + r[2] + '|' + r[5]; if (!dRef.has(k)) dRef.set(k, String(r[4])); }
      for (const r of rows.values()) { const L = [...r[11]].map(vi => lent.get(vi + "|" + r[2])); if (!L.length || L.some(x => !x) || new Set(L.map(x => x.join('|'))).size > 1) continue;
        const rf = dRef.get(L[0][0] + '|' + L[0][1] + '|' + r[5]); if (rf) { r[4] = rf; r[1] = -1; } } } }
  /* 24zo (Sam 2026-11-30 "Bajaj ke bina-diagram parts"): a line with no diagram in its book goes on the plate of the same book where its other
     number (old / new / alternate) is, or the same part in another colour ("FUEL TANK ASSY EB BLK" = "FUEL TANK ASSY" on Fig 30), at that number */
  { const hasD = (vi, fig) => { const p = g.p[String(vi)]; return !!(p && p[fig] != null); };
    const byPn = new Map(), byCol = new Map();   // edition -> pn / colour-less name -> a line on a diagram
    const mOf = vi => d.vmod[d.vars[vi]] || '', an = x => String(d.asm[x] || '').toUpperCase().replace(/[^A-Z]/g, ''), byMod = new Map(), figAsm = new Map();   // 24zr: model|pn -> a line on a diagram in any of the model's books; edition -> fig -> section
    for (const r of rows.values()) for (const vi of r[11]) { if (!hasD(vi, r[2])) continue;
      let m = byPn.get(vi); if (!m) byPn.set(vi, m = new Map()); if (!m.has(r[5])) m.set(r[5], r);
      { const k = mOf(vi) + '|' + r[5]; if (!byMod.has(k)) byMod.set(k, r); let fa = figAsm.get(vi); if (!fa) figAsm.set(vi, fa = new Map()); if (!fa.has(r[2])) fa.set(r[2], an(r[3])); }
      const cb = colourBase(d.desc[r[6]]) || String(d.desc[r[6]] || '').toUpperCase().trim(); if (cb.length > 5) { let c = byCol.get(vi); if (!c) byCol.set(vi, c = new Map()); if (!c.has(cb)) c.set(cb, r); } }
    info.placed = { byNumber: 0, byColour: 0, byOtherBook: 0 };
    const figAll = new Map(); for (const r of rows.values()) for (const vi of r[11]) { let fa = figAll.get(vi); if (!fa) figAll.set(vi, fa = new Map()); if (!fa.has(r[2])) fa.set(r[2], an(r[3])); }   // every plate of a book, with a picture or not
    for (const r of rows.values()) { const V = [...r[11]]; if (V.some(vi => hasD(vi, r[2]))) continue;
      let hit = null, how = '';
      for (const vi of V) { const m = byPn.get(vi); if (!m) continue; for (const x of famOf(r[5])) { const o = m.get(x); if (o && shareWord(d.desc[r[6]], d.desc[o[6]])) { hit = o; how = 'n'; break; } } /* the same kind of part (Bajaj lists also link a decal to a frame) */ if (hit) break; }
      if (!hit) { const cb = colourBase(d.desc[r[6]]); if (cb && cb.length > 5) for (const vi of V) { const c = byCol.get(vi), o = c && c.get(cb); if (o && o[5] !== r[5]) { hit = o; how = 'c'; break; } } }
      /* 24zr (Sam 2026-12-02, 52JN0135 on Pulsar 150 00DH19ZZ: BOM list only, while the 2015 book has it on Fig 1 Cover Cylinder Head at 2):
         the same part on a diagram in another book of the same bike goes on this book's plate with the same number and section name */
      /* 24zs: and in a book with no plate of that name at all (a book with only its parts list), the other book's plate and picture come with it */
      if (!hit) for (const vi of V) { const o = byMod.get(mOf(vi) + '|' + r[5]); const fa = figAll.get(vi) || new Map(); if (o && (fa.has(o[2]) ? fa.get(o[2]) === an(o[3]) : true)) { hit = o; how = 'b'; break; } }
      if (hit && how === 'b') { const dv = [...hit[11]].find(v => hasD(v, hit[2])); if (dv == null) hit = null; else for (const vi of V) { const fa = figAll.get(vi) || new Map(); if (fa.has(hit[2]) && fa.get(hit[2]) !== an(hit[3])) { hit = null; break; } }
        if (hit) for (const vi of V) if (!hasD(vi, hit[2])) { const pg = g.p[String(vi)] || (g.p[String(vi)] = {}); pg[hit[2]] = g.p[String(dv)][hit[2]]; let fa = figAsm.get(vi); if (!fa) figAsm.set(vi, fa = new Map()); fa.set(hit[2], an(hit[3])); { let fb = figAll.get(vi); if (!fb) figAll.set(vi, fb = new Map()); fb.set(hit[2], an(hit[3])); } info.placed.platesMade = (info.placed.platesMade || 0) + 1; } }
      if (!hit || !V.every(vi => hasD(vi, hit[2]) && (how !== 'b' || (figAsm.get(vi) || new Map()).get(hit[2]) === an(hit[3])))) continue;
      r[2] = hit[2]; r[3] = hit[3]; r[1] = -1; if (how === 'b' || !String(r[4] || '').trim()) r[4] = hit[4];   /* a picture from another book: that book's number */
      r[8] = [r[8], how === 'b' ? 'On this diagram as in the bike\'s other book' : 'On the diagram at the place of ' + hit[5] + (how === 'c' ? ' (same part, other colour)' : '')].filter(Boolean).join('; ');
      if (how === 'n') info.placed.byNumber++; else if (how === 'b') info.placed.byOtherBook++; else info.placed.byColour++; } }
  for (const r of rows.values()) { r[11] = [...r[11]].sort((a, b) => a - b); if (r[8]) info.oldNew++; d.d.push(r); }
  // 23f (Sam 2026-11-14 'sabhi': every DMS detail on the site): Bajaj's dealer system Part List (bajaj_alt.json info, see bajajDms) gives every part's
  // HSN, GST, part group and whether it is serviceable: shown in the line's remarks (also on 23k's 'Bajaj dealer part list' lines, the DMS-only parts).
  const DI = (AL && AL.info) || {};
  if (Object.keys(DI).length) {
    const tag = v => { const [, hsn, gst, grp, sv] = v, t = []; if (hsn) t.push('HSN ' + hsn); if (gst) t.push('GST ' + gst); if (grp) t.push('Group ' + grp); if (sv === 'N') t.push('Not serviceable (Bajaj DMS)'); return t.join('; '); };
    info.dmsInfo = 0;
    for (const r of d.d) { const v = DI[r[5]]; if (!v) continue; const t = tag(v); if (t && !String(r[8]).includes(t)) { r[8] = r[8] ? r[8] + '; ' + t : t; info.dmsInfo++; } }
  }
  // 16p (Sam 2026-10-30 'MRP show nhi ho raha'): MRP from Bajaj's own dealer system (Excel > Bajaj_DMS_MRP New Price, BajajPartList MRP), never the purchase price
  info.mrp = 0; const pns = new Set(); for (const r of d.d) { pns.add(r[5]); for (const m of String(r[8]).matchAll(/(?:New|Old|Alternate) no\. ([A-Z0-9]+)/g)) pns.add(m[1]); }
  for (const [pn, v] of Object.entries((AL && AL.mrp) || {})) if (pns.has(pn) && +v > 0) { d.mrp[pn] = Math.round(+v * 100) / 100; info.mrp++; }
  info.rows = rows.size;
  return { cat: d, dg: g, pnr: pnrOf(d), info };
}

// 18y (Sam 2026-11-10 'bajaj ka updated files hein ... mere server update karna he'): Bajaj's dealer system (DMS) Excel exports, uploaded as they are into
// the Bajaj folder: 'Part List.xlsx' (every part with its MRP; its Purchase Price column is never read) and 'List of Alternate Items And Service Ability
// Indicator And MR.xlsx' (old -> new / alternate numbers). They are merged into bajaj_alt.json (the file every builder reads): a listed MRP replaces the
// old one, a listed pair is added (indicator S / KC = alternate, others = new number); nothing the old file has is removed. The first old file is kept as
// bajaj_alt.before-dms.json.
export const BAJAJ_DMS = [/^Part[ _]?List.*\.xlsx$/i, /^List[ _]of[ _]Alternate[ _]Items.*\.xlsx$/i];
export const isBajajDms = n => BAJAJ_DMS.some(re => re.test(n)) && !/^~\$/.test(n);
// 24t: excellon_parts.json, what lib/excellonsync.mjs reads every week from Bajaj's dealer system (Excellon) on this server: [code, name, MRP, from]
export const BAJAJ_EXCELLON = 'excellon_parts.json';
export function bajajDmsFiles(dir) {
  let ns = []; try { ns = fs.readdirSync(dir); } catch {}
  const out = BAJAJ_DMS.map(re => ns.filter(n => re.test(n) && !/^~\$/.test(n)).map(n => [n, fs.statSync(path.join(dir, n))]).sort((a, b) => b[1].mtimeMs - a[1].mtimeMs)[0] || null);
  out.push(ns.includes(BAJAJ_EXCELLON) ? [BAJAJ_EXCELLON, fs.statSync(path.join(dir, BAJAJ_EXCELLON))] : null);
  return out;
}
export function bajajDms(dir) {
  const [pl, al, ex] = bajajDmsFiles(dir); if (!pl && !al && !ex) return null;
  // 24z: mrp_ok.txt (part numbers, one a line, or ALL) = Sam accepts the held MRP drops below
  const okF = path.join(dir, 'mrp_ok.txt'); let okS = ''; try { okS = fs.readFileSync(okF, 'utf8'); } catch {}
  let oldF = []; try { oldF = fs.readdirSync(path.join(dir, 'old-dms')).filter(n => /\.xlsx(\.bak)?$/i.test(n) && !/^~\$/.test(n)).sort(); } catch {}
  const stamp = [pl, al, ex].map(f => f ? f[0] + '|' + f[1].size + '|' + Math.round(f[1].mtimeMs) : '').join(';') + ';v5;' + okS.length + ';' + oldF.join(',');   // 23f v5: also the parts' details (info)
  const af = path.join(dir, BAJAJ_ALT); let A = { pairs: [], mrp: {} }, had = false;
  try { A = JSON.parse(fs.readFileSync(af, 'utf8')); had = true; } catch {}
  if (A.dms === stamp) return null;
  A.pairs = A.pairs || []; A.mrp = A.mrp || {};
  const up = s => String(s == null ? '' : s).trim().toUpperCase(), num = v => { const x = +String(v == null ? '' : v).replace(/,/g, ''); return x > 0 && isFinite(x) ? Math.round(x * 100) / 100 : 0; };
  const info = { mrp: 0, mrpNew: 0, mrpChanged: 0, mrpHeld: 0, pairs: 0, pairsNew: 0 };
  // 24z (Sam 2026-11-28, as the other brands' mrp_guard 23g): an MRP that falls by more than BAJAJ_MRP_DROP_PCT (80) % in one list is a typing
  // slip more often than a real price: the old MRP stays, the part is listed in A.mrpHold (old, new) until mrp_ok.txt names it (or says ALL)
  const ok = new Set(okS.split(/[\s,;]+/).map(up).filter(Boolean)), drop = Math.min(99, Math.max(1, +process.env.BAJAJ_MRP_DROP_PCT || 80)) / 100;
  A.mrpHold = A.mrpHold || {};
  const setM = (pn, v, only) => { pn = up(pn); v = num(v); if (!pn || !v) return; const o = +A.mrp[pn] || 0; if (only && o) return;
    if (o && v < o * (1 - drop) && !ok.has(pn) && !ok.has('ALL')) { A.mrpHold[pn] = { old: o, new: v, at: new Date().toISOString().slice(0, 10) }; info.mrpHeld++; return; }
    delete A.mrpHold[pn]; if (!o) info.mrpNew++; else if (o !== v) info.mrpChanged++; A.mrp[pn] = v; info.mrp++; };
  if (pl) { const R = xlsxRows(path.join(dir, pl[0]), 1), h = R[0] || {};
    if (up(h.A) !== 'PART CODE' || up(h.I) !== 'MRP') throw new Error(pl[0] + ': not the Bajaj DMS part list (columns Part Code ... MRP)');
    // 23f: every part's [name, HSN, GST, part group, serviceable Y/N, UOM] (columns B C D E F J); its own alternate column (K) as an alternate pair
    A.info = {}; const at0 = new Set(A.pairs.flatMap(p => [up(p[0]) + '|' + up(p[1]), up(p[1]) + '|' + up(p[0])])); info.parts = 0; info.listAlt = 0;
    const gst = v => { const m = /(\d+(?:\.\d+)?)/.exec(String(v == null ? '' : v)); return m ? +m[1] + '%' : ''; };
    A.nm = {}; for (const r of R.slice(1)) { setM(r.A, r.I); const pn = up(r.A); if (!pn) continue; info.parts++;
      { const ds = String(r.B == null ? '' : r.B).trim(); if (ds && num(r.I)) A.nm[pn] = ds; }   // 23k: the list's part names
      A.info[pn] = [String(r.B == null ? '' : r.B).trim(), String(r.F == null ? '' : r.F).trim(), gst(r.C), String(r.J == null ? '' : r.J).trim(), /^(N|NO)$/.test(up(r.E)) ? 'N' : 'Y', String(r.D == null ? '' : r.D).trim()];
      const k = up(r.K); if (k && k !== pn && !at0.has(pn + '|' + k)) { at0.add(pn + '|' + k); at0.add(k + '|' + pn); A.pairs.push([pn, k, 'a', 'DMS part list alternate']); info.listAlt++; } } }
  // 24zj (Sam 2026-11-29 "sabhi brands ka data restock karde"): the older dealer lists kept in old-dms/ (Part List *.xlsx.bak): every part
  // they have is kept by number, name and whether Bajaj services it, so a part no current list has still shows (A.old)
  A.old = {}; for (const f of oldF) { let R = []; try { R = xlsxRows(path.join(dir, 'old-dms', f), 1); } catch { continue; } const h = R[0] || {};
    if (up(h.A) !== 'PART CODE') continue; const at = (/(\d{4}-\d{2}-\d{2})/.exec(f) || [])[1] || '';
    for (const r of R.slice(1)) { const pn = up(r.A); if (!pn || A.old[pn]) continue; A.old[pn] = [String(r.B == null ? '' : r.B).trim(), up(r.E) === 'N' || up(r.E) === 'NO' ? 'N' : '', at]; } }
  // 24t: the weekly Excellon list is the newest: its MRP and names win (nothing the older lists have is removed)
  if (ex) { let X = null; try { X = JSON.parse(fs.readFileSync(path.join(dir, ex[0]), 'utf8')); } catch (e) { throw new Error(ex[0] + ': ' + e.message); }
    if (!X || !Array.isArray(X.rows) || X.rows.length < 1000) throw new Error(ex[0] + ': too few parts');
    A.nm = A.nm || {}; info.excellon = X.rows.length;
    for (const [pn0, ds, v] of X.rows) { const pn = up(pn0); if (!pn) continue; setM(pn, v); if (ds && num(v)) A.nm[pn] = String(ds).trim(); } }
  if (al) { const R = xlsxRows(path.join(dir, al[0]), 1), h = R[0] || {};
    if (up(h.A) !== 'ORIGINAL ITEM' || up(h.D) !== 'ALTERNATE ITEM') throw new Error(al[0] + ': not the Bajaj DMS alternates list (columns Original Item ... Alternate Item)');
    const mrpCols = /^MRP\b/.test(up(h.C)) && /^MRP\b/.test(up(h.G));   // 24z: C and G must still be the MRP columns, else no MRP is taken from this file
    const at = new Map(A.pairs.map((p, i) => [up(p[0]) + '|' + up(p[1]), i]));
    for (const r of R.slice(1)) { const o = up(r.A), n = up(r.D); if (!o || !n || o === n) continue; const k = /^(S|KC)$/.test(up(r.F)) ? 'a' : 'n', key = o + '|' + n; info.pairs++;
      if (at.has(key)) { const p = A.pairs[at.get(key)]; if (/^DMS/i.test(String(p[3] || ''))) p[2] = k; }
      else { at.set(key, A.pairs.length); A.pairs.push([o, n, k, 'DMS alternate']); info.pairsNew++; }
      if (!mrpCols) continue; if (!pl) { setM(o, r.C); setM(n, r.G); } else { setM(o, r.C, 1); setM(n, r.G, 1); } }
    if (!mrpCols) info.altMrpSkipped = 'columns C/G are not MRP: ' + [h.C, h.G].join(' / '); }
  if (had && !fs.existsSync(path.join(dir, 'bajaj_alt.before-dms.json'))) fs.copyFileSync(af, path.join(dir, 'bajaj_alt.before-dms.json'));
  A.dms = stamp; A.dmsAt = new Date().toISOString(); A.dmsInfo = info;
  fs.writeFileSync(af + '.tmp', JSON.stringify(A)); fs.renameSync(af + '.tmp', af);
  return info;
}

// run as its own process (node lib/bajajbuild.mjs <public dir> <bajaj dir> <out dir>), so a build never holds up the server
export function writeBajaj(pub, dir, out, sync) {
  try { const m = bajajDms(dir); if (m) console.log('bajaj DMS lists merged:', JSON.stringify(m)); } catch (e) { console.log('bajaj DMS lists not read:', e.message); }
  const t = Date.now(), r = buildBajaj(dir, 'catalogues/bajaj', sync && fs.existsSync(sync) ? { sync } : {});
  fs.mkdirSync(out, { recursive: true });
  const put = (n, s) => { fs.writeFileSync(path.join(out, n + '.tmp'), s); fs.renameSync(path.join(out, n + '.tmp'), path.join(out, n)); };
  put('bajaj-dg.json', JSON.stringify(r.dg)); put('bajaj.json', JSON.stringify(r.cat));
  const ms = r.cat.models.filter(m => m !== OTHER), pns = new Set(r.cat.d.map(x => x[5]));
  put('bajaj-app.json', JSON.stringify({ brand: 'Bajaj', pnr: r.pnr, models: ms, cnt: { m: ms.length, pn: pns.size } }));
  writeApp(pub, out);
  put('bajaj-build.json', JSON.stringify({ at: new Date().toISOString(), ms: Date.now() - t, ...r.info }));
  return r.info;
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  try { const i = writeBajaj(process.argv[2], process.argv[3], process.argv[4], process.argv[5]); console.log('bajaj build:', i.editions, 'editions,', i.rows, 'rows,', i.diagrams, 'diagrams,', i.noDiagram, 'without'); }
  catch (e) { console.error('bajaj build failed:', e.message); process.exit(1); }
}
