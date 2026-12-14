// Part push (Sam, 1 Dec 2026 15:50: "पार्ट पुश खाली प्रसाद करेगा ... मैं जब भी कोई पार्ट सर्च करूँगा तो उसी गाड़ी का मेरे को पार्ट
// दिखाएगा ... एग्जैक्टली मैच होके पार्ट्स दिखाने हैं, डबल डबल डुप्लीकेट नहीं होना है"): the parts of ONE job card's vehicle, for the
// Service floor's part push (the parts login, the mechanic manager, the owners).
//   the vehicle  a model of Bike Pharma's catalogue of its brand, found from the job card's make + model, else from the RC that
//                VR Garage gave (vehicles.js saved it once: maker, model, year). When the match is not sure, the staff pick the
//                model once; the pick is kept for that vehicle number (vpart_pick) and used for its later job cards too.
//   the parts    every part number of that model in Bike Pharma's catalogue (name, section, years, MRP) with Bike Surgeon's own
//                stock (the billing's cms_products, read only), and our own items made for that model (their model text,
//                update 21). One row per part number: a part in both lists shows once, with our stock.
//   search       the part number, Bike Pharma's part names list (garage words -> the company's names), the words of the name
// Bike Pharma's catalogue is asked with Bike Surgeon's key (catalogue.js) and kept in memory only; nothing is written anywhere
// but the pick.
//   GET  /__gate/api/vparts?jc=<id>&q=<text>     the bike and its parts (or the models to pick from)
//   GET  /__gate/api/vparts/models?vb=<brand>    the models of a brand, to pick
//   POST /__gate/api/vparts/pick {jc, vb, vm}    keep the model of this vehicle (vm '' = find it by itself again)
'use strict';
const zlib = require('node:zlib');
const catalogue = require('./catalogue');
const vehicles = require('./vehicles');

const C = catalogue._;
let db = null;
const one = (sql, ...a) => db.prepare(sql).get(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
function init(d) {
  db = d;
  db.exec('CREATE TABLE IF NOT EXISTS vpart_pick (k TEXT PRIMARY KEY, vb TEXT NOT NULL, vm TEXT NOT NULL, who TEXT, at TEXT NOT NULL)');
}
const fail = (status, msg) => Object.assign(new Error(msg), { status });

// ---------------- the brands of Bike Pharma's catalogue --------------------------------------------------------------------
// the first that matches wins: Hero Honda is Hero, a KTM sold by Bajaj is KTM
const BRANDS = [['hero', /\bhero\b/], ['royal-enfield', /\broyal ?enfield\b|\benfield\b|\beicher\b/], ['husqvarna', /\bhusqvarna\b|\bvitpilen\b|\bsvartpilen\b/],
  ['ktm', /\bktm\b/], ['honda', /\bhonda\b/], ['bajaj', /\bbajaj\b/], ['tvs', /\btvs\b/], ['yamaha', /\byamaha\b/], ['suzuki', /\bsuzuki\b/]];
const SLUGS = BRANDS.map(b => b[0]);
// the brands to pick from (Change on a known bike: no catalogue is read for it), the busy ones first
const ORDER = ['honda', 'hero', 'bajaj', 'tvs', 'yamaha', 'suzuki', 'royal-enfield', 'ktm', 'husqvarna'];
const BRAND_LIST = ORDER.map(vb => ({ vb, brand: { 'royal-enfield': 'Royal Enfield', ktm: 'KTM', tvs: 'TVS' }[vb] || vb[0].toUpperCase() + vb.slice(1) }));
const brandOf = t => { t = String(t || '').toLowerCase(); const b = BRANDS.find(([, re]) => re.test(t)); return b ? b[0] : ''; };
const BRAND_WORDS = /^\s*(hero honda|hero motocorp|hero|honda|bajaj|tvs|yamaha|suzuki|ktm|royal enfield|enfield|husqvarna)\b/i;
// not a bike: price lists, oils, "other models"
const NOT_BIKE = /other parts|other models|price list|oils|lubricant|more parts/i;
// makers that are not in Bike Pharma's catalogue: their parts are typed
const OTHER_MAKERS = /\b(aprilia|triumph|kawasaki|harley|benelli|jawa|yezdi|bmw|ducati|vespa|piaggio|mahindra|keeway|ola|ather|revolt|lml|kinetic|hyosung|cfmoto|zontes|moto ?morini|okinawa|ampere|simple)\b/i;

// ---------------- words of a model name ----------------------------------------------------------------------------------
const NOISE = new Set(['cc', 'abs', 'new', 'model', 'bike', 'motorcycle', 'motorcycles', 'scooter', 'scooters', 'the', 'and', 'with', 'dx', 'std', 'ks', 'es', 'ss',
  'iii', 'iv', 'vi', 'bsiii', 'bsiv', 'bsvi', 'dts', 'dtsi', 'ltd', 'pvt', 'limited', 'india', 'motors', 'company']);
const isNum = x => /^\d/.test(x);
// "FZ-S FI Version 3.0" -> fz s fi v 3.0; "Fzv3" -> fz v 3; "Activa 6G BS6" -> activa; "N torq" stays n torq (joined when matched)
function toks(s) {
  const raw = String(s || '').toLowerCase().replace(/\b(i3s|ibs|cbs)\b/g, ' ');   // Hero's idle stop, the combined brakes: not a model
  const t0 = raw.replace(/\+/g, ' plus ').replace(/['’`]/g, '').replace(/[^a-z0-9.]+/g, ' ')
    .replace(/(^|[^\d])\.|\.(?!\d)/g, '$1 ').replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').trim().split(/\s+/).filter(Boolean);
  const out = [], years = [];
  for (let i = 0; i < t0.length; i++) {
    let t = t0[i]; const nx = t0[i + 1];
    if (t === 'version' || t === 'ver') t = 'v';
    if (t === 'bs' || t === 'obd') { if (nx && isNum(nx)) i++; if (t0[i + 1] && /^[a-z]$/.test(t0[i + 1])) i++; continue; }   // BS6, OBD2B
    if (/^\d+$/.test(t) && nx === 'g') { i++; continue; }   // 6G: the generation of the same model
    if (t === 'v' && nx && /^1(\.0)?$/.test(nx)) { i++; continue; }   // version 1 = the first model
    if (/^(19[5-9]\d|20[0-4]\d)$/.test(t) && new RegExp(`(^|[^a-z0-9])${t}($|[^a-z0-9])`).test(raw)) { years.push(+t); continue; }   // a year (written apart) is not a model word
    if (/^[a-z]{2,}v$/.test(t) && nx && isNum(nx)) { out.push(t.slice(0, -1), 'v'); continue; }   // fzv3
    if (NOISE.has(t)) continue;
    out.push(t);
  }
  return { t: out, years };
}
function near1(a, b) {   // one letter changed, added, left out, or two side by side swapped
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  return s.slice(i) === l.slice(i + 1);
}
function same(a, b) {
  if (a === b) return true;
  const na = isNum(a), nb = isNum(b);
  if (na || nb) return na && nb && parseFloat(a) === parseFloat(b);
  if (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a))) return true;
  return a.length >= 4 && b.length >= 4 && near1(a, b);
}
// how well the words typed (T) name the model (M): a model word found +1 (a number +2), a typed number not in the model -2,
// a typed word not in it -0.7, a model word not typed -0.5. Written together counts too: fzs = fz s, n torq = ntorq.
function score(T, M) {
  const uT = T.map(() => false), uM = M.map(() => false);
  let s = 0;
  for (let j = 0; j < M.length; j++) for (let i = 0; i < T.length; i++) if (!uT[i] && !uM[j] && same(T[i], M[j])) { uT[i] = uM[j] = true; s += isNum(M[j]) ? 2 : 1; break; }
  for (let j = 0; j + 1 < M.length; j++) {
    if (uM[j] || uM[j + 1]) continue;
    const w = M[j] + M[j + 1], i = T.findIndex((t, k) => !uT[k] && t === w);
    if (i >= 0) { uT[i] = uM[j] = uM[j + 1] = true; s += 2; }
  }
  for (let i = 0; i + 1 < T.length; i++) {
    if (uT[i] || uT[i + 1]) continue;
    const w = T[i] + T[i + 1], j = M.findIndex((m, k) => !uM[k] && same(w, m));
    if (j >= 0) { uT[i] = uT[i + 1] = uM[j] = true; s += isNum(M[j]) ? 2 : 1; }
  }
  for (let i = 0; i < T.length; i++) if (!uT[i]) s -= isNum(T[i]) ? 2 : 0.7;
  for (let j = 0; j < M.length; j++) if (!uM[j]) s -= 0.5;
  return { s, exact: uT.every(Boolean) && uM.every(Boolean), hit: M.filter((x, j) => uM[j] && !isNum(x)).length };
}
// a model name with a "/" has two names (CB Shine / Shine 125): the better one counts
function scoreAlts(T, alts) {
  let best = null;
  for (const M of alts) { const r = score(T, M); if (!best || r.exact > best.exact || (r.exact === best.exact && r.s > best.s)) best = r; }
  return best || { s: -99, exact: false, hit: 0 };
}

// ---------------- Bike Pharma's catalogue (with Bike Surgeon's key) --------------------------------------------------------
const upFail = r => fail(r.statusCode === 401 || r.statusCode === 403 ? 503 : 502, r.statusCode === 401 || r.statusCode === 403 ? "Bike Pharma's catalogue did not take Bike Surgeon's key. Owner: run bash /root/bs-erp-update.sh catalogue" : `Bike Pharma's catalogue answered ${r.statusCode}. Try again in a minute.`);
async function bp(method, path, body) {
  const b = body ? Buffer.from(JSON.stringify(body)) : null;
  const r = await C.up(method, path, { accept: 'application/json', 'accept-encoding': 'gzip', ...(b ? { 'content-type': 'application/json' } : {}) }, b);
  if (r.statusCode !== 200) { r.resume(); throw upFail(r); }
  let buf = await C.read(r, 150e6);
  if (/gzip/i.test(String(r.headers['content-encoding'] || ''))) buf = zlib.gunzipSync(buf);
  return JSON.parse(buf.toString('utf8'));
}
// a catalogue file (cat/...) asked again with its ETag: when it did not change Bike Pharma answers 304, so nothing big comes over
// the network or is read again here (Sam 8 Dec 2026: Find Part was slow on Prasad's Android phone)
async function bpFile(path, tag) {
  const r = await C.up('GET', path, { accept: 'application/json', 'accept-encoding': 'gzip', ...(tag ? { 'if-none-match': tag } : {}) });
  if (r.statusCode === 304 && tag) { r.resume(); return { same: true, tag }; }
  if (r.statusCode !== 200) { r.resume(); throw upFail(r); }
  let buf = await C.read(r, 150e6);
  if (/gzip/i.test(String(r.headers['content-encoding'] || ''))) buf = zlib.gunzipSync(buf);
  return { d: JSON.parse(buf.toString('utf8')), tag: String(r.headers.etag || '').slice(0, 200) };
}
// one answer at a time per key, kept for ttl; when asking again fails, the old answer keeps working for another 30 s
function cached(map, key, ttl, fn, max = 0) {
  let e = map.get(key);
  if (e && e.v !== undefined && Date.now() - e.at < ttl) { map.delete(key); map.set(key, e); return Promise.resolve(e.v); }
  if (e && e.busy) return e.busy;
  if (!e) { e = { v: undefined, at: 0, busy: null }; map.set(key, e); }
  if (max && map.size > max) map.delete(map.keys().next().value);
  e.busy = Promise.resolve().then(() => fn(e.v)).then(v => { e.v = v; e.at = Date.now(); e.busy = null; return v; },
    x => { e.busy = null; if (e.v !== undefined) { e.at = Date.now() - ttl + 30000; return e.v; } map.delete(key); throw x; });
  return e.busy;
}
// the catalogue's data (it changes only when Bike Pharma's catalogue is updated): once there is an answer it is given at once, and
// after ttl a new one is asked for behind it (the next person gets the new one); only the first answer after a start is waited for
function stale(map, key, ttl, fn, max = 0) {
  const e = map.get(key);
  if (!e || e.v === undefined) return cached(map, key, ttl, fn, max);
  map.delete(key); map.set(key, e);
  if (Date.now() - e.at >= ttl && !e.busy) {
    e.busy = Promise.resolve().then(() => fn(e.v)).then(v => { e.v = v; e.at = Date.now(); e.busy = null; return v; },
      x => { e.busy = null; e.at = Date.now() - ttl + 60000; console.log('catalogue: kept the old answer of', key, '-', String((x && x.message) || x).slice(0, 160)); return e.v; });
  }
  return Promise.resolve(e.v);
}
// a variant's years: "2023-2024" and "(2022-2024)", "(2025+)", one year ("2021", "(Apr, 2025)", "2023 (MY23)") = from that year
// until the next later variant of the same model; none ("UG3", "Disc") = any year
function yearsOf(label) {
  const s = String(label || '');
  let m = /\b((?:19|20)\d\d)\s*[-–]\s*((?:19|20)\d\d)\b/.exec(s); if (m) return [+m[1], +m[2]];
  m = /\b((?:19|20)\d\d)\s*\+/.exec(s); if (m) return [+m[1], 9999];
  const ys = [...s.matchAll(/\b((?:19|20)\d\d)\b/g)].map(x => +x[1]).filter(y => y >= 1950 && y <= 2049);
  return ys.length ? [Math.min(...ys), null] : null;
}
// Royal Enfield's old and new bikes of one name: the new one from that year (Classic 350 Sep 2021, Bullet 350 Sep 2023)
const OLD_NEW = { 'royal-enfield': { 'classic 350': 2021, 'bullet 350': 2023 } };
const HEAD = new Map();
function head(vb) {
  return stale(HEAD, vb, 10 * 60000, async old => {
    const got = await bpFile(`/cat/${vb}.json`, old && old.tag);
    if (got.same) return old;
    const d = got.d;
    if (!d || !Array.isArray(d.models) || !Array.isArray(d.vars) || !d.vmod) throw fail(502, `Bike Pharma's ${vb} catalogue looks different: the part push needs an update.`);
    const mv = new Map();   // model -> its variants (index in vars)
    d.vars.forEach((v, i) => { const m = d.vmod[v]; if (!m) return; if (!mv.has(m)) mv.set(m, []); mv.get(m).push(i); });
    const span = new Map();   // variant -> [from, to] or null (any year)
    for (const vs of mv.values()) {
      const ys = vs.map(i => [i, yearsOf(d.vars[i])]);
      const starts = ys.filter(x => x[1]).map(x => x[1][0]);
      for (const [i, y] of ys) {
        if (!y) { span.set(i, null); continue; }
        const next = starts.filter(x => x > y[0]);
        span.set(i, [y[0], y[1] !== null ? y[1] : next.length ? Math.min(...next) - 1 : 9999]);
      }
    }
    const models = d.models.filter(m => typeof m === 'string' && mv.has(m) && !NOT_BIKE.test(m)).map(m => {
      const alts = m.replace(/\(old\)/i, ' ').split('/').map(x => toks(x).t).filter(t => t.length), vs = mv.get(m), sp = vs.map(i => span.get(i));
      const known = sp.every(Boolean), from = known ? Math.min(...sp.map(x => x[0])) : 0, to = known ? Math.max(...sp.map(x => x[1])) : 9999;
      const base = m.replace(/\(old\)/i, '').replace(/\s+/g, ' ').trim().toLowerCase(), cut = (OLD_NEW[vb] || {})[base];
      const old = /\(old\)/i.test(m);
      return { vm: m, alts, from: cut ? (old ? 0 : cut) : from, to: cut ? (old ? cut : 9999) : to };
    });
    return { vb, tag: got.tag, brand: String(d.brand || vb), d: d.split ? null : d, vars: d.vars, vmod: d.vmod, desc: d.desc || [], asm: d.asm || [], mv, span, models,
      bk: Array.isArray(d.bk) ? d.bk : [], fw: String(d.fw || ''), cc: d.cc && typeof d.cc === 'object' ? d.cc : {} };   // bk, fw, cc: Find Part (findpart.js)
  });
}

// ---------------- the model of a vehicle --------------------------------------------------------------------------------
// every model of the brands asked that shares a word with the model typed, best first
async function candidates(text, vbs) {
  const { t: T, years } = toks(String(text || '').replace(BRAND_WORDS, ' '));
  if (!T.length) return { c: [], year: 0 };
  const out = [];
  for (const vb of vbs) {
    let h; try { h = await head(vb); } catch { continue; }
    for (const m of h.models) {
      const r = scoreAlts(T, m.alts);
      if (r.hit) out.push({ vb, brand: h.brand, vm: m.vm, from: m.from, to: m.to, ...r });
    }
  }
  return { c: out.sort((a, b) => b.s - a.s || a.vm.length - b.vm.length), year: years[0] || 0 };
}
// sure, else the RC's year (or a year typed) keeps out a model made only in other years: Jupiter 110 or its 2024 model,
// Royal Enfield's old or new Classic 350
function decide(c, year) {
  const s = sure(c); if (s || !year) return s;
  return sure(c.filter(x => year >= x.from - 1 && year <= x.to + 1));
}
// sure: the only model that matches every word both ways, or a clear lead
function sure(c) {
  if (!c.length) return null;
  const ex = c.filter(x => x.exact);
  if (ex.length === 1) return ex[0];
  const [a, b] = c, gap = b ? a.s - b.s : 99;
  return a.hit >= 1 && (gap >= 1 || (a.s >= 0.5 && gap >= 0.5)) ? a : null;
}
const yearOf = d => { for (const v of [d.mfg, d.year, d.regDate, d.regdate]) { const m = /\b((?:19|20)\d\d)\b/.exec(String(v || '')); if (m) return +m[1]; } return 0; };
async function jcOf(id) {
  const n = Math.floor(Number(id));
  if (!(n > 0) || n > 2e9) throw fail(404, 'No such job card.');
  const j = vehicles._.L.cards.get(n);
  if (j) return { id: n, p: j.p, mk: j.mk, mo: j.mo };
  const out = await vehicles.mysql(`SELECT JSON_OBJECT('id', id, 'p', SUBSTRING(vehicle_number, 1, 30), 'mk', SUBSTRING(make, 1, 60), 'mo', SUBSTRING(model, 1, 80)) FROM \`job_card\` WHERE id = ${n}`);
  for (const line of out.split('\n')) { let r; try { r = JSON.parse(line); } catch { continue; } if (Number(r.id) === n) return { id: n, p: String(r.p || '').trim(), mk: String(r.mk || '').trim(), mo: String(r.mo || '').trim() }; }
  throw fail(404, `Job card #${n} was not found.`);
}
const pickKey = j => { const r = vehicles.clean(j.p); return vehicles.isReg(r) ? r : 'JC' + j.id; };
async function bikeOf(j) {
  const reg = vehicles.clean(j.p), key = pickKey(j);
  let rc = null;
  if (vehicles.isReg(reg)) {
    const v = one('SELECT found, d, model FROM vehicles WHERE reg = ?', reg);
    if (v) { let d = {}; try { d = JSON.parse(v.d || '{}'); } catch { /* kept as it is */ } if (v.found === 1 || v.model) rc = { maker: String(d.maker || ''), model: String(v.model || d.model || ''), year: yearOf(d) }; }
  }
  const src = { make: j.mk, model: j.mo, rc };
  const year = rc ? rc.year : 0;
  const saved = one('SELECT vb, vm, who, at FROM vpart_pick WHERE k = ?', key);
  if (saved) {
    try { const h = await head(saved.vb); if (h.models.some(m => m.vm === saved.vm)) return { src, bike: { vb: saved.vb, brand: h.brand, vm: saved.vm, how: 'picked', who: saved.who || '', year } }; } catch { /* asked again below */ }
  }
  // the job card's make + model first (the advisor saw the bike), then the RC's maker + model; the brand from both words
  const jText = `${j.mk} ${j.mo}`, rText = rc ? `${rc.maker} ${rc.model}` : '';
  const tries = [];
  for (const [brandText, modelText, how] of [[jText, j.mo.trim() ? j.mo : j.mk, 'job card'], [rText, rc ? rc.model : '', 'RC']]) {
    if (!modelText.trim() || OTHER_MAKERS.test(brandText)) continue;
    const b = brandOf(brandText), vbs = b ? [b] : SLUGS;
    let { c, year: typed } = await candidates(modelText, vbs), s = decide(c, year || typed);
    if (!s && b && !c.length) {   // no model of that brand has these words: a KTM written as Bajaj
      const all = (await candidates(modelText, SLUGS)).c, s2 = decide(all, year || typed);
      if (s2 || all.length) { c = all; s = s2; }
    }
    if (s) return { src, bike: { vb: s.vb, brand: s.brand, vm: s.vm, how, year } };
    const y = year || typed, inY = y ? c.filter(x => y >= x.from && y <= x.to) : c;   // the models of other years are not offered
    tries.push(...(inY.length ? inY : c).slice(0, 8));
  }
  const seen = new Set(), cands = [];
  for (const x of tries.sort((a, b) => b.s - a.s)) { const k = x.vb + '|' + x.vm; if (!seen.has(k)) { seen.add(k); cands.push({ vb: x.vb, brand: x.brand, vm: x.vm }); } }
  const brands = [];
  let why = '';
  for (const vb of ORDER) { try { brands.push({ vb, brand: (await head(vb)).brand }); } catch (e) { why = e.message; } }
  if (!brands.length) throw fail(502, why || "Bike Pharma's catalogue cannot be reached just now. Try again in a minute.");
  const hint = brandOf(jText) || brandOf(rText), other = OTHER_MAKERS.test(jText) || OTHER_MAKERS.test(rText);
  return { src, bike: null, pick: { cands: cands.slice(0, 8), brands, hint, other } };
}

// ---------------- Bike Surgeon's own parts (the billing's cms_products, read only) -------------------------------------------
const fl = v => { const m = String(v ?? '').match(/^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/); return m ? Number(m[0]) : 0; };
const OURS = new Map();
function ours() {
  return cached(OURS, 'all', 120000, async () => {
    const out = await vehicles.mysql("SELECT JSON_OBJECT('id', id, 'n', SUBSTRING(name, 1, 160), 'b', SUBSTRING(brand, 1, 60), 'm', SUBSTRING(model, 1, 300), 'sn', SUBSTRING(serial_no, 1, 100), " +
      "'bc', SUBSTRING(bar_code, 1, 100), 'st', SUBSTRING(stock, 1, 30), 'rk', SUBSTRING(rack, 1, 40), 'mrp', SUBSTRING(gross_selling_price, 1, 30)) FROM `cms_products`");
    const list = [], byKey = new Map();
    for (const line of out.split('\n')) {
      if (!line.trim()) continue;
      let r; try { r = JSON.parse(line); } catch { continue; }
      const id = Math.floor(Number(r.id)); if (!(id > 0)) continue;
      const m = String(r.m || '').replace(/\s+/g, ' ').trim(), segs = m ? m.split('/').map(x => x.trim()).filter(Boolean) : [];
      const vb = segs.length ? brandOf(segs[0].match(BRAND_WORDS) ? segs[0].match(BRAND_WORDS)[0] : '') || brandOf(r.b) : '';
      const p = { id, n: String(r.n || '').replace(/\s+/g, ' ').trim(), sn: String(r.sn || '').trim(), bc: String(r.bc || '').trim(),
        st: Math.trunc(fl(r.st)), rack: String(r.rk || '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 20), mrp: fl(r.mrp),
        vb, segs: segs.map(x => toks(x.replace(BRAND_WORDS, ' ')).t).filter(t => t.length), md: m.slice(0, 80) };
      list.push(p);
      for (const k of new Set([C.pk(p.sn), C.pk(p.bc)])) { if (k.length < 4) continue; if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(p); }
    }
    return { list, byKey };
  });
}
// our items with this part number (Yamaha's number with or without its last 00 and Hero's with or without its S, as on the
// Catalogue page)
const twinOf = (byKey, k) => C.stockOf(byKey, k);
// our item made for this model: one of its model names (update 21: "HONDA ACTIVA / AVIATOR / DIO") has only words of the model,
// and every engine size of the model (Activa is not Activa 125)
function fits(p, vb, alts) {
  if (p.vb !== vb) return false;
  return alts.some(mt => { const big = mt.filter(x => isNum(x) && parseFloat(x) >= 50);
    return p.segs.some(seg => seg.every(t => mt.some(m => same(t, m))) && big.every(n => seg.some(t => same(t, n)))); });
}

// ---------------- the parts of one model ---------------------------------------------------------------------------------
const MODEL = new Map();
const pkK = s => C.pk(s);
const ascii = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
function yrsText(sp) {
  if (!sp.length || sp.some(x => !x)) return '';
  const a = Math.min(...sp.map(x => x[0])), b = Math.max(...sp.map(x => x[1]));
  return b >= 9999 ? `${a}+` : a === b ? String(a) : `${a}-${b}`;
}
function catParts(vb, vm) {
  return cached(MODEL, vb + '|' + vm, 6 * 3600e3, async () => {
    const h = await head(vb);
    const vs = new Set(h.mv.get(vm) || []);
    let rows, mrp;
    if (h.d) { rows = h.d.d.filter(r => (r[11] || []).some(i => vs.has(i))); mrp = h.d.mrp || {}; }
    else { const r = await bp('POST', '/api/cat/rows', { b: vb, m: [vm] }); rows = Array.isArray(r.d) ? r.d : []; mrp = r.mrp || {}; }
    const mk = new Map(); for (const k in mrp) if (mrp[k] && !mk.has(pkK(k))) mk.set(pkK(k), mrp[k]);
    const parts = new Map();
    for (const r of rows) {
      const pn = String(r[5] || '').trim(), k = pkK(pn);
      if (k.length < 3) continue;
      const mine = (r[11] || []).filter(i => vs.has(i));
      if (!mine.length) continue;
      let p = parts.get(k);
      if (!p) { p = { k, pn, n: '', secs: new Set(), vs: new Set() }; parts.set(k, p); }
      const n = String(h.desc[r[6]] || '').replace(/\s+/g, ' ').trim(); if (n && !p.n) p.n = n;
      if (h.asm[r[3]]) p.secs.add(String(h.asm[r[3]]));
      for (const v of mine) p.vs.add(v);
    }
    const list = [...parts.values()].map(p => {
      const sp = [...p.vs].map(v => h.span.get(v));
      const secs = [...p.secs];
      return { k: p.k, pn: p.pn, n: p.n || '(no name in the catalogue)', sec: secs[0] || '', t: (p.n + ' | ' + secs.join(' | ')).toLowerCase(),
        w: p.n.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean), a: ascii(p.n), sp, yrs: yrsText(sp), mrp: Number(mrp[p.pn] || mk.get(p.k) || 0) || 0 };
    });
    return { vb, vm, brand: h.brand, list };
  }, 40);
}
const NAMES = new Map();
function namesOf(brand, q) {
  const k = brand + '|' + q.toLowerCase();
  return cached(NAMES, k, 10 * 60000, async () => {
    const r = await bp('GET', `/api/fpname?q=${encodeURIComponent(q.slice(0, 80))}&b=${encodeURIComponent(brand)}`);
    const l = r && r.names && Array.isArray(r.names[brand]) ? r.names[brand] : [];
    return new Set(l.map(ascii));
  }, 300).catch(() => new Set());
}
// the same for every brand at once (Find Part's start, no bike picked): brand name -> the names of this search
function namesAll(q) {
  return cached(NAMES, 'Any|' + q.toLowerCase(), 10 * 60000, async () => {
    const r = await bp('GET', `/api/fpname?q=${encodeURIComponent(q.slice(0, 80))}`), m = new Map();
    for (const [b, l] of Object.entries((r && r.names) || {})) if (Array.isArray(l)) m.set(b, new Set(l.map(ascii)));
    return m;
  }, 300).catch(() => new Map());
}
// a year either side: the RC's year of making and the maker's model year differ by one (Yamaha's model year runs ahead)
const fitOf = (sp, year) => (!year || !sp.length ? null : sp.some(x => !x || (year >= x[0] - 1 && year <= x[1] + 1)));
async function partsFor(bike, q) {
  const [cp, o] = await Promise.all([catParts(bike.vb, bike.vm), ours()]);
  const h = await head(bike.vb), alts = (h.models.find(x => x.vm === bike.vm) || { alts: [] }).alts;
  const shown = new Set(), rows = [];
  for (const p of cp.list) {
    const hit = twinOf(o.byKey, p.k), st = hit ? hit.reduce((s, x) => s + x.st, 0) : null, rack = hit ? (hit.find(x => x.rack) || {}).rack || '' : '';
    if (hit) for (const x of hit) shown.add(x.id);
    rows.push({ k: p.k, pn: p.pn, n: p.n, sec: p.sec, t: p.t, w: p.w, a: p.a, mrp: p.mrp || (hit ? (hit.find(x => x.mrp) || {}).mrp || 0 : 0), st, rack, yrs: p.yrs, fit: fitOf(p.sp, bike.year), src: 'cat' });
  }
  const catKeys = new Set(cp.list.map(p => p.k));
  for (const p of o.list) {
    if (shown.has(p.id) || !fits(p, bike.vb, alts)) continue;
    const k = C.pk(p.sn) || C.pk(p.bc);
    if (k && catKeys.has(k)) continue;
    shown.add(p.id);
    const n = p.n || '(no name)';
    rows.push({ k: 'P' + p.id, pn: p.sn || p.bc, n, sec: '', t: n.toLowerCase(), w: n.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean), a: ascii(n), mrp: p.mrp, st: p.st, rack: p.rack, yrs: '', fit: null, src: 'bs' });
  }
  const total = rows.length, inStock = rows.filter(r => r.st > 0).length;
  const query = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  let found;
  if (!query) found = rows.filter(r => r.st > 0).map(r => [1, r]);
  else {
    const qk = C.pk(query), words = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean), sing = w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
    const names = await namesOf(cp.brand, query);
    found = [];
    for (const r of rows) {
      let sc = 0;
      if (qk.length >= 4 && /\d/.test(qk) && C.pk(r.pn).includes(qk)) sc = 3;
      else if (names.size && names.has(r.a)) sc = 2.5;
      else if (words.length && words.every(w => r.w.some(x => x.startsWith(sing(w))))) sc = 2;
      else if (words.length && words.every(w => r.t.includes(sing(w)))) sc = 1.5;
      if (sc) found.push([sc, r]);
    }
  }
  const rank = f => (f === true ? 0 : f === null ? 1 : 2);
  found.sort((a, b) => b[0] - a[0] || rank(a[1].fit) - rank(b[1].fit) || (b[1].st > 0) - (a[1].st > 0) || a[1].n.localeCompare(b[1].n));
  const LIMIT = 80;
  return { q: query, total, inStock, found: found.length, more: found.length > LIMIT,
    parts: found.slice(0, LIMIT).map(([, r]) => ({ k: r.k, pn: r.pn, n: r.n, sec: r.sec, mrp: r.mrp, st: r.st, rack: r.rack, yrs: r.yrs, fit: r.fit, src: r.src })) };
}

// ---------------- the API (the Service floor's parts login, the mechanic manager, the owners) -------------------------------
async function answer(jc, q) {
  const j = await jcOf(jc);
  const base = { jc: j.id, plate: j.p };
  if (!catalogue.on()) return { ...base, off: true, msg: "Bike Pharma's catalogue is not switched on here: type the part. Owner: bash /root/bs-erp-update.sh catalogue" };
  const b = await bikeOf(j);
  if (!b.bike) return { ...base, src: b.src, bike: null, pick: b.pick };
  return { ...base, src: b.src, bike: b.bike, pick: null, brands: BRAND_LIST, ...(await partsFor(b.bike, q)) };
}
async function api(req, res, u, s, h) {
  const p = u.pathname, m = req.method;
  const me = s.owner ? { role: 'owner' } : await h.floorMe(s);
  if (!me || !(me.role === 'owner' || me.mech || me.pp)) throw h.err(403, 'The part push is for the parts login, the mechanic manager and the owners.');
  if (m === 'GET' && p === '/__gate/api/vparts') return h.json(res, 200, await answer(u.searchParams.get('jc'), u.searchParams.get('q')));
  if (m === 'GET' && p === '/__gate/api/vparts/models') {
    const vb = String(u.searchParams.get('vb') || '');
    if (!SLUGS.includes(vb)) throw h.err(400, 'Pick a brand.');
    const hd = await head(vb);
    return h.json(res, 200, { vb, brand: hd.brand, models: hd.models.map(x => x.vm) });
  }
  if (m === 'POST' && p === '/__gate/api/vparts/pick') {
    const b = await h.body(req), j = await jcOf(b.jc), key = pickKey(j), vb = String(b.vb || ''), vm = String(b.vm || '');
    if (!vm) { run('DELETE FROM vpart_pick WHERE k = ?', key); return h.json(res, 200, await answer(j.id, '')); }
    if (!SLUGS.includes(vb)) throw h.err(400, 'Pick a brand.');
    const hd = await head(vb);
    if (!hd.models.some(x => x.vm === vm)) throw h.err(400, 'This model is not in the catalogue.');
    run('INSERT INTO vpart_pick (k, vb, vm, who, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(k) DO UPDATE SET vb = excluded.vb, vm = excluded.vm, who = excluded.who, at = excluded.at',
      key, vb, vm, String(s.name || 'staff').slice(0, 80), new Date().toISOString());
    return h.json(res, 200, await answer(j.id, ''));
  }
  throw h.err(404, 'Not found.');
}

module.exports = { init, api, _: { namesOf, namesAll, toks, score, scoreAlts, same, sure, decide, candidates, bikeOf, yearsOf, brandOf, fits, head, partsFor, answer, HEAD, MODEL, OURS, NAMES,
  bp, bpFile, cached, stale, ours, jcOf, pickKey, twinOf, BRAND_LIST, SLUGS, ORDER, OTHER_MAKERS, BRAND_WORDS } };   // the second line: Find Part (findpart.js)
