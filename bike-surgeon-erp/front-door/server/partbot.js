// Find Part in the website's chatbot (Sam, 2 Dec 2026 22:22 IST, with bikesurgeon.in's index.html: "जो बॉट है ... कोई कस्टमर
// पार्ट तो पूछेगा ही ... फाइंड पार्ट का ऑप्शन चाहिए ... व्हीकल नंबर देंगे ... वी आर गैरेज का एपीआई फेच होगा ... सारा पार्ट दिखाएगा ...
// अवेलेबल है सर ... इंक्वायरी ... एडमिन पैनल में शो हो जाएगा"). The chatbot of the shop's website (public/partbot.js: the website
// loads it from here with one line in its index.html) asks this front door, with no sign in:
//   GET  /__pub/partbot.js            the part finder of the chatbot
//   GET  /__pub/pb/brands             the brands that have a catalogue
//   GET  /__pub/pb/models?vb=         a brand's models (names only)
//   GET  /__pub/pb/reg?no=            a vehicle number: its bike. VR Garage is asked as on the Vehicle number page (once per number,
//                                     kept for ever, vehicles.js); only the brand, model and year go out, never the owner, the
//                                     address, the chassis or the engine number
//   GET  /__pub/pb/guess?t=           the bike in the words typed ("brake shoe for activa 6g")
//   GET  /__pub/pb/parts?vb=&vm=&y=   a bike's parts by section: their NAMES only. No part number, price, stock or diagram: the
//                                     catalogues stay ours. Every part is "available": the shop arranges it.
//   POST /__pub/pb/enq                an enquiry: the customer's mobile number, the bike, the parts asked
//   POST /__pub/pb/seen               a part searched or picked (the "What customers searched" list)
// Only the website's own pages may ask (PB_ORIGINS, default https://bikesurgeon.in and https://www.bikesurgeon.in). A VR Garage
// search costs money: PB_VR_DAY new numbers a day from the website (40), PB_VR_VISITOR a visitor (6); numbers asked before cost
// nothing. Enquiries: 6 an hour from one visitor, the same mobile number within 30 minutes adds to its enquiry.
// The staff see the enquiries in the ERP: "Website enquiries" (/__gate/enq), the owners and the logins with the Website enquiries tick (Logins; Sam 8 Dec).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const catalogue = require('./catalogue');
const vehicles = require('./vehicles');
const vparts = require('./vparts');
const findpart = require('./findpart');

const V = vparts._, F = findpart._;
const env = k => String(process.env[k] || '').trim();
const now = () => new Date().toISOString();
const IST = 5.5 * 3600e3;
const istDay = (ms = Date.now()) => new Date(ms + IST).toISOString().slice(0, 10);
const dayFrom = () => new Date(Date.parse(istDay() + 'T00:00:00Z') - IST).toISOString();
const fail = (status, msg) => Object.assign(new Error(msg), { status });
let db = null;
const one = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
function init(d) {
  db = d;
  db.exec(`CREATE TABLE IF NOT EXISTS web_enq (id INTEGER PRIMARY KEY, at TEXT NOT NULL, phone TEXT NOT NULL, name TEXT, reg TEXT, bike TEXT, vb TEXT, vm TEXT,
      parts TEXT NOT NULL DEFAULT '[]', finds TEXT NOT NULL DEFAULT '[]', note TEXT, page TEXT, who TEXT, st TEXT NOT NULL DEFAULT 'new', st_by TEXT, st_at TEXT, staff_note TEXT);
    CREATE INDEX IF NOT EXISTS web_enq_at ON web_enq (at);
    CREATE INDEX IF NOT EXISTS web_enq_phone ON web_enq (phone);
    CREATE TABLE IF NOT EXISTS web_find (id INTEGER PRIMARY KEY, at TEXT NOT NULL, sid TEXT, bike TEXT, q TEXT NOT NULL, how TEXT, who TEXT);
    CREATE INDEX IF NOT EXISTS web_find_at ON web_find (at);`);
}

// ---------------- who asks -------------------------------------------------------------------------------------------------
const ORIGINS = () => new Set((env('PB_ORIGINS') || 'https://bikesurgeon.in,https://www.bikesurgeon.in').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean));
// the visitor (only for the limits, kept as a hash): Cloudflare's address of the visitor, else what nginx says, else the socket
function visitor(req) {
  const a = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  const local = a === '127.0.0.1' || a === '::1' || a === '';
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  const ip = local ? String(req.headers['cf-connecting-ip'] || '').trim() || String(req.headers['x-real-ip'] || '').trim() || xff[0] || a : a;
  return crypto.createHash('sha256').update('bs-partbot|' + env('GATE_KEY') + '|' + ip).digest('hex').slice(0, 16);
}
// count + limit: false when over max in this window (windows of ms, kept in memory)
const HITS = new Map();
function hit(key, max, ms) {
  const t = Date.now();
  if (HITS.size > 20000) for (const [k, e] of HITS) if (e.end <= t) HITS.delete(k);
  let e = HITS.get(key);
  if (!e || e.end <= t) { e = { end: (Math.floor(t / ms) + 1) * ms, n: 0 }; HITS.set(key, e); }
  e.n++;
  return e.n <= max;
}
const vrDay = () => Number(env('PB_VR_DAY')) || 40, vrVisitor = () => Number(env('PB_VR_VISITOR')) || 6;
const webVrToday = () => one("SELECT count(*) n FROM vr_calls WHERE at >= ? AND who = 'website'", dayFrom()).n;
const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const strs = (a, n, len) => [...new Set((Array.isArray(a) ? a : []).map(x => clip(x, len)).filter(Boolean))].slice(0, n);
// an Indian mobile number: 10 digits from 6-9 (+91 or 0 in front taken off)
function phoneOf(v) {
  let d = String(v == null ? '' : v).replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2); else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : '';
}

// ---------------- the answers ---------------------------------------------------------------------------------------------
function send(req, res, status, v, origin) {
  const raw = Buffer.from(JSON.stringify(v)), gz = raw.length > 1400 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  const b = gz ? zlib.gzipSync(raw, { level: 6 }) : raw;
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': b.length, vary: 'accept-encoding, origin',
    'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'cross-origin', ...(origin ? { 'access-control-allow-origin': origin } : {}), ...(gz ? { 'content-encoding': 'gzip' } : {}) });
  res.end(b);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => { let n = 0; const parts = [];
    req.on('data', d => { n += d.length; if (n > limit) { reject(fail(413, 'Too large.')); req.destroy(); } else parts.push(d); });
    req.on('end', () => { try { const t = Buffer.concat(parts).toString('utf8'); const v = t ? JSON.parse(t) : {}; resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : {}); } catch { reject(fail(400, 'Bad request.')); } });
    req.on('error', reject); });
}
// the chatbot's script, as the website loads it (a new version reaches the website within 5 minutes)
let JS = null;
function script(req, res) {
  const file = path.join(__dirname, '..', 'public', 'partbot.js'), st = fs.statSync(file);
  if (!JS || JS.mt !== st.mtimeMs) { const b = fs.readFileSync(file); JS = { mt: st.mtimeMs, b, gz: zlib.gzipSync(b, { level: 9 }), tag: '"' + crypto.createHash('sha1').update(b).digest('hex').slice(0, 16) + '"' }; }
  const gz = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  const head = { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=300', etag: JS.tag, vary: 'accept-encoding',
    'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'cross-origin', 'access-control-allow-origin': '*' };
  if (req.headers['if-none-match'] === JS.tag) { res.writeHead(304, head); return res.end(); }
  const b = gz ? JS.gz : JS.b;
  res.writeHead(200, { ...head, 'content-length': b.length, ...(gz ? { 'content-encoding': 'gzip' } : {}) });
  res.end(req.method === 'HEAD' ? undefined : b);
}

// the brands that have a catalogue (kept 10 minutes)
const KEEP = new Map();
const brands = () => V.cached(KEEP, 'brands', 10 * 60000, async () => {
  const out = [];
  let why = '';
  for (const b of V.BRAND_LIST) {
    try { const h = await V.head(b.vb); if (h.models.length) out.push({ vb: b.vb, brand: h.brand && h.brand !== b.vb ? h.brand : b.brand }); } catch (e) { why = e.message; }   // no catalogue of that brand
  }
  if (!out.length) throw fail(503, why || "The catalogue cannot be reached just now.");   // not kept: asked again next time
  return out;
});
async function models(vb) {
  if (!V.SLUGS.includes(vb)) throw fail(400, 'Please pick a brand.');
  const h = await V.head(vb);
  const ms = h.models.map(x => ({ vm: x.vm, y: x.from && x.to < 9999 ? `${x.from}-${x.to}` : x.from ? `${x.from}+` : '' }))
    .sort((a, b) => a.vm.localeCompare(b.vm, 'en', { numeric: true, sensitivity: 'base' }));
  return { on: true, vb, brand: h.brand, models: ms };
}
// a vehicle number: its bike (the brand, model and year only)
const yearOf = d => { for (const v of [d.mfg, d.year, d.regDate, d.regdate]) { const m = /\b((?:19|20)\d\d)\b/.exec(String(v || '')); if (m) return +m[1]; } return 0; };
async function regOf(no, who) {
  const reg = vehicles.clean(no);
  if (!vehicles.isReg(reg)) throw fail(400, 'Please type the full vehicle number, like KA17AB1234.');
  if (!one('SELECT 1 FROM vehicles WHERE reg = ? AND found IS NOT NULL', reg)) {   // a new number: VR Garage is asked (paid), within the website's limits
    if (webVrToday() >= vrDay() || !hit(`vr|${who}|${istDay()}`, vrVisitor(), 864e5)) return { reg, bike: null, why: 'busy' };
  }
  let rc;
  try { rc = await vehicles.rcFor(reg, 'website'); } catch (e) { console.log('partbot: vehicle number', e.message); return { reg, bike: null, why: 'busy' }; }
  if (!rc.found) return { reg, bike: null, why: rc.error ? 'busy' : 'notfound' };
  const seen = clip(rc.model || '', 60), y = yearOf(rc);
  let b;
  try { b = await V.bikeOf({ id: 0, p: reg, mk: '', mo: '' }); } catch (e) { console.log('partbot: the bike of a number', e.message); return { reg, bike: null, why: 'pick', seen, y, hint: V.brandOf(`${rc.maker || ''} ${rc.model || ''}`), cands: [] }; }
  if (b.bike) return { reg, bike: { vb: b.bike.vb, brand: b.bike.brand, vm: b.bike.vm, y: Number(b.bike.year) || y }, seen };
  return { reg, bike: null, why: 'pick', seen, y, hint: (b.pick && b.pick.hint) || '', cands: (b.pick ? b.pick.cands : []).slice(0, 6).map(x => ({ vb: x.vb, brand: x.brand, vm: x.vm })) };
}
// the bike in words typed: the part's words and a vehicle number are left out
const PART_WORDS = /\b(?:spare|spares|parts?|need|want|required|price|cost|available|for|of|my|the|a|an|and|with|bike|scooter|please|pls|kit|set|assy|assembly|front|rear|left|right|brake|brakes|shoe|shoes|pads?|disc|disk|clutch|plates?|cable|wire|filter|element|air|oil|chain|sprocket|mirror|bulb|light|lamp|head|headlight|tail|indicator|winker|horn|battery|tyre|tire|tube|rim|wheel|bearing|piston|ring|rings|gasket|seal|spark|plug|carburettor|carburetor|carb|silencer|muffler|mudguard|fender|seat|stand|side|main|handle|lever|grip|lock|key|meter|speedometer|cover|guard|tank|petrol|fuel|shocker|shock|absorber|suspension|fork|belt|roller|starter|self|kick|motor|cdi|ecu|wiring|harness|switch|panel|visor|footrest|pedal|gear|hai|kya|chahiye|ka|ki|ke|mera|meri|mujhe)\b/gi;
async function guess(t) {
  const reg = (String(t || '').toUpperCase().match(/\b[A-Z]{2}\s?-?\d{1,2}\s?-?[A-Z]{0,3}\s?-?\d{1,4}\b|\b\d{2}\s?BH\s?\d{4}\s?[A-Z]{1,2}\b/) || [''])[0];
  const text = clip(String(t || '').replace(reg, ' ').replace(PART_WORDS, ' '), 80);
  if (text.replace(/[^a-z0-9]/gi, '').length < 2) return { bike: null, cands: [] };
  const live = (await brands()).map(b => b.vb);
  if (!live.length) return { bike: null, cands: [] };
  const b = V.brandOf(text), vbs = b && live.includes(b) ? [b] : live;
  const { c, year } = await V.candidates(text, vbs);
  const s = V.decide(c, year);
  if (s) return { bike: { vb: s.vb, brand: s.brand, vm: s.vm, y: year || 0 }, cands: [] };
  const inY = year ? c.filter(x => year >= x.from - 1 && year <= x.to + 1) : c;
  return { bike: null, brand: b && live.includes(b) ? b : '', cands: (inY.length ? inY : c).slice(0, 6).map(x => ({ vb: x.vb, brand: x.brand, vm: x.vm })) };
}
// a bike's parts by section, names only (the book of its year, else the newest); kept 6 hours
const PARTS = new Map();
const keyOf = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// a catalogue name as a customer reads it: "Shoe Set, Brake" -> "Brake Shoe Set", "Winker ASSY., R. FR." -> "Right Front Winker"
const WORDS = [[/\b(?:ASSY|ASSEMBLY|COMPL|COMP)\b\.?/gi, ''], [/\bFR\b\.?/g, 'Front'], [/\bRR\b\.?/g, 'Rear'], [/\bRH\b\.?/g, 'Right'], [/\bLH\b\.?/g, 'Left'],
  [/(^|[\s,(])R\.(?=[\s,)]|$)/g, '$1Right'], [/(^|[\s,(])L\.(?=[\s,)]|$)/g, '$1Left'], [/\bAir\/C\b\.?/gi, 'Air Filter'], [/(^|[\s,(])Ex\.(?=[\s,)]|$)/g, '$1Exhaust']];
function friendly(s, flip = true) {
  let n = String(s || '');
  for (const [re, to] of WORDS) n = n.replace(re, to);
  n = n.replace(/\s+([,.)])/g, '$1').replace(/\(\s+/g, '(').replace(/,(\s*,)+/g, ',').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').replace(/^[\s,.]+|[\s,]+$/g, '');
  const m = flip && /^([^,()]+),\s*([^,()]+?)\s*(\([^()]*\))?$/.exec(n);
  if (m) { const a = m[1].trim(), b = m[2].trim(); if (b.length > 1 && b.split(' ').length <= 3 && a.split(' ').length <= 4) n = `${b} ${a}${m[3] ? ` ${m[3]}` : ''}`; }
  return n.replace(/\s{2,}/g, ' ').trim();
}
function parts(vb, vm, y) {
  if (!V.SLUGS.includes(vb)) throw fail(400, 'Please pick a brand.');
  if (!vm || vm.length > 120) throw fail(400, 'Please pick a model.');
  const year = y >= 1950 && y <= 2100 ? Math.floor(y) : 0;
  return V.cached(PARTS, `${vb}|${vm}|${year}`, 6 * 3600e3, async () => {
    const md = await F.modelData(vb, vm), ed = F.edPick(md, '', year);
    const secs = new Map();
    for (const pg of md.pages) {
      if (!pg.vs.has(ed.v)) continue;
      const rows = pg.rows.filter(r => r.vs.includes(ed.v)).sort((a, b) => F.refCmp(a.ref, b.ref));
      const name = friendly(F.nice(pg.asm), false) || F.figName(`${md.fw} ${pg.g}`.trim()) || 'Other Parts';
      let sec = secs.get(keyOf(name));
      if (!sec) { sec = { n: name.slice(0, 80), p: [], k: new Set() }; secs.set(keyOf(name), sec); }
      for (const r of rows) {
        const n = friendly(F.nice(r.n)), k = keyOf(n);
        if (!k || k.length < 2 || sec.k.has(k) || sec.p.length >= 400) continue;
        sec.k.add(k); sec.p.push(n.slice(0, 90));
      }
    }
    const out = [...secs.values()].filter(s => s.p.length).map(s => ({ n: s.n, p: s.p }));
    return { vb, vm, brand: md.brand, ed: ed.lab, yrs: ed.sp ? (ed.sp[1] >= 9999 ? `${ed.sp[0]}+` : ed.sp[0] === ed.sp[1] ? String(ed.sp[0]) : `${ed.sp[0]}-${ed.sp[1]}`) : '',
      n: out.reduce((t, s) => t + s.p.length, 0), secs: out };
  }, 300);
}
// an enquiry from the chatbot
const pageOf = (v, origin) => { try { const u = new URL(String(v || '')); return ORIGINS().has(u.origin) ? (u.origin + u.pathname).slice(0, 200) : origin; } catch { return origin; } };
function enquiry(b, who, origin) {
  if (clip(b.hp, 20)) return { ok: true, id: 0 };   // the hidden box: only a robot fills it
  const phone = phoneOf(b.phone);
  if (!phone) throw fail(400, 'Please type a valid 10-digit mobile number.');
  if (!hit(`enq|${who}`, 6, 3600e3)) throw fail(429, 'Too many enquiries in a short time. Please call our showroom.');
  if (one('SELECT count(*) n FROM web_enq WHERE at >= ?', new Date(Date.now() - 864e5).toISOString()).n >= 400) throw fail(429, 'Please call our showroom.');
  const reg0 = vehicles.clean(b.reg), reg = vehicles.isReg(reg0) ? reg0 : '';
  const vb = V.SLUGS.includes(String(b.vb || '')) ? String(b.vb) : '';
  const parts = strs(b.parts, 20, 120), finds = strs(b.finds, 20, 80), note = clip(b.note, 300);
  if (!parts.length && !note && !finds.length) throw fail(400, 'Please tell us the part you need.');
  // the same number again within 30 minutes (another part after the first enquiry): the same enquiry, with the new parts
  const was = one("SELECT * FROM web_enq WHERE phone = ? AND at >= ? AND st = 'new' ORDER BY id DESC LIMIT 1", phone, new Date(Date.now() - 30 * 60000).toISOString());
  if (was) {
    const js = s => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
    run('UPDATE web_enq SET parts = ?, finds = ?, note = ?, reg = ?, bike = ?, vb = ?, vm = ?, name = ? WHERE id = ?', JSON.stringify(strs([...js(was.parts), ...parts], 30, 120)),
      JSON.stringify(strs([...js(was.finds), ...finds], 30, 80)), clip([was.note, note].filter(Boolean).join(' · '), 600), reg || was.reg || '', clip(b.bike, 120) || was.bike || '',
      vb || was.vb || '', clip(b.vm, 80) || was.vm || '', clip(b.name, 60) || was.name || '', was.id);
    return { ok: true, id: was.id, again: true };
  }
  if (one('SELECT count(*) n FROM web_enq WHERE phone = ? AND at >= ?', phone, dayFrom()).n >= 6) throw fail(429, 'We have your enquiries for today. Our showroom will call you.');
  const r = run('INSERT INTO web_enq (at, phone, name, reg, bike, vb, vm, parts, finds, note, page, who) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', now(), phone, clip(b.name, 60), reg,
    clip(b.bike, 120), vb, clip(b.vm, 80), JSON.stringify(parts), JSON.stringify(finds), note, pageOf(b.page, origin), who);
  return { ok: true, id: Number(r.lastInsertRowid) };
}
// a part searched (typed + Enter) or picked: the "What customers searched" list (90 days)
function seen(b, who) {
  if (!hit(`seen|${who}`, 60, 600e3)) return;
  const q = clip(b.q, 80); if (q.length < 2) return;
  run('INSERT INTO web_find (at, sid, bike, q, how, who) VALUES (?,?,?,?,?,?)', now(), clip(b.sid, 24), clip(b.bike, 120), q, b.how === 'pick' ? 'pick' : 'typed', who);
  if (Math.random() < 0.01) run('DELETE FROM web_find WHERE at < ?', new Date(Date.now() - 90 * 864e5).toISOString());
}

async function handle(req, res, u) {
  const p = u.pathname, m = req.method, q = k => String(u.searchParams.get(k) || '');
  const origin = String(req.headers.origin || '').replace(/\/+$/, ''), okOrigin = !origin || ORIGINS().has(origin), allow = origin && okOrigin ? origin : '';
  try {
    if (p === '/__pub/partbot.js') { if (m !== 'GET' && m !== 'HEAD') throw fail(405, 'Not allowed.'); return script(req, res); }
    if (!okOrigin) throw fail(403, 'This is only for the Bike Surgeon website.');
    if (m === 'OPTIONS') {
      res.writeHead(204, { ...(allow ? { 'access-control-allow-origin': allow } : {}), 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type',
        'access-control-max-age': '600', vary: 'origin' });
      return res.end();
    }
    const who = visitor(req);
    if (!hit(`all|${who}`, 300, 600e3)) throw fail(429, 'Too many questions in a short time. Please wait a minute.');
    if (m === 'GET' && p === '/__pub/pb/brands') return send(req, res, 200, catalogue.on() ? { on: true, brands: await brands() } : { on: false, brands: [] }, allow);
    if (!catalogue.on() && p !== '/__pub/pb/enq' && p !== '/__pub/pb/seen') return send(req, res, 200, { on: false }, allow);
    if (m === 'GET' && p === '/__pub/pb/models') return send(req, res, 200, await models(q('vb')), allow);
    if (m === 'GET' && p === '/__pub/pb/reg') return send(req, res, 200, await regOf(q('no'), who), allow);
    if (m === 'GET' && p === '/__pub/pb/guess') return send(req, res, 200, await guess(q('t').slice(0, 120)), allow);
    if (m === 'GET' && p === '/__pub/pb/parts') return send(req, res, 200, await parts(q('vb'), q('vm'), Number(q('y')) || 0), allow);
    if (m === 'POST' && (p === '/__pub/pb/enq' || p === '/__pub/pb/seen')) {
      if (!allow) throw fail(403, 'This is only for the Bike Surgeon website.');
      const b = await readBody(req, 8000);
      if (p === '/__pub/pb/seen') { seen(b, who); return send(req, res, 200, { ok: true }, allow); }
      return send(req, res, 200, enquiry(b, who, origin), allow);
    }
    throw fail(404, 'Not found.');
  } catch (e) {
    let st = e.status || 500;
    if (st === 502 || st === 503) st = 503;   // Bike Pharma's catalogue not answering: the chatbot says so and offers the enquiry
    if (st >= 500 && st !== 503) console.error('partbot:', e);
    if (!res.headersSent) send(req, res, st, { error: st >= 500 && st !== 503 ? 'Something went wrong. Please try again.' : e.message }, allow);
    else res.destroy();
  }
}

// ---------------- Website enquiries in the ERP (the owners and the logins with its tick in Logins) ----------------------------
// Sam 8 Dec: its own tick in Logins ('enq'); it came with Find Part before (Sajiya and Misba keep it without Find Part)
const canSee = (s, h) => !!s.owner || h.toolOk(s, 'enq');
const newCount = () => one("SELECT count(*) n FROM web_enq WHERE st = 'new'").n;
const js = s => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const view = r => ({ id: r.id, at: r.at, phone: r.phone, name: r.name || '', reg: r.reg || '', bike: r.bike || '', parts: js(r.parts), finds: js(r.finds), note: r.note || '',
  page: r.page || '', st: r.st, stBy: r.st_by || '', stAt: r.st_at || '', staffNote: r.staff_note || '' });
const ENQ_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'";
async function admin(req, res, u, s, h) {
  const p = u.pathname, m = req.method;
  if (!canSee(s, h)) throw fail(403, 'Website enquiries are not on for your login. The owner can switch it on in Logins.');
  if (m === 'GET' && p === '/__gate/enq') return h.page(res, 'enq.html', 200, {}, ENQ_CSP);
  if (m === 'GET' && p === '/__gate/api/enq') {
    const st = String(u.searchParams.get('st') || 'new'), q = clip(u.searchParams.get('q'), 60).toLowerCase();
    const where = [], a = [];
    if (['new', 'called', 'done'].includes(st)) { where.push('st = ?'); a.push(st); }
    if (q) { where.push("lower(phone || ' ' || ifnull(name, '') || ' ' || ifnull(reg, '') || ' ' || ifnull(bike, '') || ' ' || parts || ' ' || finds || ' ' || ifnull(note, '')) LIKE ?"); a.push('%' + q.replace(/[%_\\]/g, '') + '%'); }
    const rows = all(`SELECT * FROM web_enq ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT 300`, ...a).map(view);
    const counts = { new: 0, called: 0, done: 0 };
    for (const c of all('SELECT st, count(*) n FROM web_enq GROUP BY st')) counts[c.st] = c.n;
    return h.json(res, 200, { rows, counts });
  }
  if (m === 'GET' && p === '/__gate/api/enq/finds') {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const last = all('SELECT at, bike, q, how FROM web_find ORDER BY id DESC LIMIT 300');
    const top = all("SELECT min(q) q, count(*) n, max(at) last FROM web_find WHERE at >= ? GROUP BY lower(q) ORDER BY n DESC, last DESC LIMIT 30", since);
    return h.json(res, 200, { last, top });
  }
  const mt = /^\/__gate\/api\/enq\/(\d{1,9})$/.exec(p);
  if (m === 'POST' && mt) {
    const b = await h.body(req, 4000), id = +mt[1];
    const r = one('SELECT * FROM web_enq WHERE id = ?', id);
    if (!r) throw fail(404, 'This enquiry is not there any more.');
    const st = b.st == null ? r.st : String(b.st);
    if (!['new', 'called', 'done'].includes(st)) throw fail(400, 'Unknown status.');
    const note = b.staffNote == null ? r.staff_note || '' : clip(b.staffNote, 300);
    const who = clip(s.name || h.idOf(s), 80);
    run('UPDATE web_enq SET st = ?, staff_note = ?, st_by = ?, st_at = ? WHERE id = ?', st, note, st !== r.st ? who : r.st_by || '', st !== r.st ? now() : r.st_at || '', id);
    if (st !== r.st) h.audit(h.idOf(s), `website enquiry #${id}: ${st}`);
    return h.json(res, 200, { ok: true, row: view(one('SELECT * FROM web_enq WHERE id = ?', id)), newCount: newCount() });
  }
  throw fail(404, 'Not found.');
}

module.exports = { init, handle, admin, canSee, newCount, _: { friendly, phoneOf, guess, parts, regOf, brands, models, enquiry, seen, visitor, hit, HITS, PARTS, KEEP, PART_WORDS } };
