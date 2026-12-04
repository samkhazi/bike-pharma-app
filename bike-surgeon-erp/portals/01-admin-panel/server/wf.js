// The workflow of 4 Dec 2026 in the admin panel (Sam's voice note 08:34 IST, the plan and Figma "Workflow (4 Dec)" A-E, his OK
// 10:19 IST: one update for all of it):
//   settings     Settings > Workflow (the owner): Brand discounts (locked in the Inventory's Add to stock form), the counters'
//                names and 2 logos each (PNG / JPG / SVG up to 1 MB), the online booking range (the showroom pin + km, read by
//                the customer app's server on this machine), the directors' emails, the service report's WhatsApp template
//   stock add    the Inventory asks a part of a counter's Add to stock key and says when it is in stock (this machine only)
//   pending      Pending vehicles: the Service floor makes the list (it has every job card), this panel shows it
//   returns      Return orders (Flow 9): the mechanic manager / a mechanic asks a return on the Service floor; Saniya accepts
//                (off the bill, back to stock) or sends a damaged part with its photo to the manager; Sultan fines the
//                mechanic (Attendance shows the fine) or says no issue; Saniya closes it (back to stock / written off). No
//                manager action in 24 hours: the directors get an email, again every day
//   report       the service report PDF of a completed job card (3 bike pictures, the issues and what was done, the parts
//                the customer did not approve, the notes), sent on WhatsApp when its SmartPing template name is set
//   sultan       the team notes on a customer and the day's close of Sultan's portal
// The Service floor (06-floor-manager, the same Linux user) writes its own rows of wf_jc (Complete job card) and wf_ret (a
// return asked) in this database (ADMIN_DB_FILE); this file makes the tables.
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');
const bw = require('./billwrite');
const mail = require('./mail');

const X = bw._;
const { fail, iv, ptrim, mbCut } = X;
const env = k => String(process.env[k] || '').trim();
const now = () => X.now();
const S = v => String(v ?? '');
const clean = (v, n) => mbCut(ptrim(S(v).replace(/\s+/g, ' ')), n);
const J = (k, fb) => { try { const v = JSON.parse(db.setting(k, '') || 'null'); return v == null ? fb : v; } catch { return fb; } };
const isOwner = me => !!me && me.role === 'owner';
const isSvc = me => !!me && me.role === 'service';
const nameKey = s => S(s).toLowerCase().replace(/[^a-z]/g, '');
const isSaniya = me => !!me && ['saniya', 'sania', 'saniyabanu'].some(k => nameKey(me.name).startsWith(k));
const isNagaraj = me => !!me && /^nagaraja?/.test(nameKey(me.name));

/* ============================== tables ============================== */
let T = false;
function tables() {
  if (T) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS wf_logo (ctr INTEGER NOT NULL, i INTEGER NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL, at TEXT NOT NULL, PRIMARY KEY (ctr, i));
    CREATE TABLE IF NOT EXISTS wf_jc (jc INTEGER PRIMARY KEY, sc_at TEXT, sc_by TEXT, done_at TEXT, done_by TEXT, l3 TEXT, note TEXT, adv TEXT, rep_at TEXT, rep_st TEXT, rep_why TEXT);
    CREATE TABLE IF NOT EXISTS wf_ret (id INTEGER PRIMARY KEY, jc INTEGER NOT NULL, plate TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', part TEXT NOT NULL, q INTEGER NOT NULL DEFAULT 1,
      why TEXT NOT NULL, note TEXT, mech TEXT, by TEXT, at TEXT NOT NULL, spr INTEGER, st TEXT NOT NULL DEFAULT 'new', acc_at TEXT, acc_by TEXT, dmg_at TEXT, dmg_by TEXT, dmg_note TEXT,
      photo BLOB, photo_type TEXT, mgr_at TEXT, mgr_by TEXT, mgr_res TEXT, fine REAL, fine_why TEXT, close_at TEXT, close_by TEXT, close_res TEXT, mail_at TEXT, mail_n INTEGER NOT NULL DEFAULT 0, mail_err TEXT);
    CREATE INDEX IF NOT EXISTS wf_ret_st ON wf_ret (st);
    CREATE TABLE IF NOT EXISTS wf_note (id INTEGER PRIMARY KEY, ph TEXT NOT NULL, at TEXT NOT NULL, by TEXT, text TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS wf_note_ph ON wf_note (ph);
    CREATE TABLE IF NOT EXISTS wf_day (d TEXT PRIMARY KEY, closed_at TEXT, closed_by TEXT, sum TEXT, reopen_at TEXT, reopen_by TEXT, mail TEXT);`);
  T = true;
}
// the payment lock starts with this update: the job cards made from now on (billwrite.js wfLock)
function lockStart() {
  const s = S(db.setting('wf_lock_from', ''));
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s)) db.setSetting('wf_lock_from', now().ymdHis);
}

/* ============================== Settings > Workflow ============================== */
const BRANDS = ['Hero', 'Honda', 'Bajaj', 'TVS', 'Suzuki', 'Royal Enfield', 'Yamaha', 'KTM'];
const ctrNames = () => { const m = J('wf_ctr_names', {}); return m && typeof m === 'object' ? m : {}; };
const ctrLab = n => { const c = X.PRF_CTR.find(x => x.n === n); return c ? c.lab : ''; };
// the 8 brand logos are built in (Sam 4 Dec: his files, the white background taken out): public/brand-*.png, logo 1 and 2 of a
// counter are its 2 brands' (Counter 1 Hero, Honda; 2 Bajaj, TVS; 3 Suzuki, Royal Enfield; 4 Yamaha, KTM); a logo the owner
// uploads in Settings > Workflow > Counters is used in its place, and taking it out brings the built-in one back
const BRAND_FILE = { hero: 'brand-hero.png', honda: 'brand-honda.png', bajaj: 'brand-bajaj.png', tvs: 'brand-tvs.png', suzuki: 'brand-suzuki.png',
  'royal enfield': 'brand-re.png', yamaha: 'brand-yamaha.png', ktm: 'brand-ktm.png' };
const PUB = path.join(__dirname, '..', 'public');
const BUILT = new Map();   // file -> { type, data, v }
function builtIn(n, i) {
  const c = X.PRF_CTR.find(x => x.n === iv(n)), b = c && c.brands[iv(i) - 1], f = b && BRAND_FILE[b.toLowerCase()];
  if (!f) return null;
  if (!BUILT.has(f)) {
    let x = null;
    try { const data = fs.readFileSync(path.join(PUB, f)); x = { type: 'image/png', data, v: 'b' + crypto.createHash('sha1').update(data).digest('hex').slice(0, 7) }; } catch { x = null; }
    BUILT.set(f, x);
  }
  return BUILT.get(f);
}
function logoInfo() {
  tables();
  const have = new Map(db.all('SELECT ctr, i, at FROM wf_logo').map(r => [`${r.ctr}.${r.i}`, r.at]));
  const own = (n, i) => have.has(`${n}.${i}`);
  return X.PRF_CTR.map(c => ({ n: c.n, lab: c.lab, who: c.who, brands: c.brands, name: S(ctrNames()[c.n]) || `Counter ${c.n}`,
    logos: [1, 2].map(i => (own(c.n, i) ? crypto.createHash('sha1').update(have.get(`${c.n}.${i}`)).digest('hex').slice(0, 8) : (builtIn(c.n, i) || {}).v || '')),
    def: [1, 2].map(i => !own(c.n, i) && !!builtIn(c.n, i)) }));
}
// the showroom's spot of the customer app's map: the range counts from it until the owner saves a pin here (default 40 km)
const PIN = { lat: 14.4734864, lng: 75.8880148 };
const rangeOf = () => { const r = J('wf_range', {}) || {}, ok = v => v !== null && v !== undefined && v !== '' && Number.isFinite(+v), set = ok(r.lat) && ok(r.lng);
  return { lat: set ? +r.lat : PIN.lat, lng: set ? +r.lng : PIN.lng, km: +r.km > 0 ? +r.km : 40, set }; };
const directors = () => { const l = J('wf_directors', []); return Array.isArray(l) ? l.filter(mail.okAddr).slice(0, 4) : []; };
async function settings(me) {
  tables();
  const out = { counters: logoInfo(), range: rangeOf(), brands: BRANDS, lockFrom: S(db.setting('wf_lock_from', '')) };
  // mine = this login's counter (0 = none, or the owner), found the same way as on the parts requests: the front door shows
  // its strip (number, 2 logos, people) on top of every page of a counter's login (Sam 4 Dec 13:38 IST)
  let st = null; try { st = await X.staffOf(me); } catch { st = null; }
  const w = X.prfMe(me, st); out.mine = w.owner ? 0 : w.ctr;
  if (isOwner(me)) Object.assign(out, { brandDisc: bw.brandDiscAll(), directors: directors(), tpl: S(db.setting('wf_tpl_report', '')), tplBuilt: REP_TPL, mail: { ready: mail.ready(), from: mail.ready() ? (env('MAIL_FROM') || env('MAIL_USER')).replace(/^(.).*(@.*)$/, '$1…$2') : '' } });
  return out;
}
const pct = v => { const n = Number(String(v ?? '').replace(/[%\s]/g, '')); if (!(Number.isFinite(n) && n >= 0 && n <= 90)) throw fail(400, 'A discount is 0 to 90 %.'); return Math.round(n * 100) / 100; };
function saveSettings(me, b) {
  if (!isOwner(me)) throw fail(403, 'Only the owner changes the workflow settings.');
  tables();
  if (b.brandDisc && typeof b.brandDisc === 'object') {
    const m = {};
    for (const [k, v] of Object.entries(b.brandDisc).slice(0, 60)) { const name = clean(k, 40); if (!name || !v || typeof v !== 'object') continue; m[name] = { du: pct(v.du), dm: pct(v.dm), dw: pct(v.dw) }; }
    db.setSetting('brand_disc', JSON.stringify(m)); X.audit(me, 'brand discounts', JSON.stringify(m).slice(0, 400));
  }
  if (b.names && typeof b.names === 'object') {
    const m = {};
    for (const c of X.PRF_CTR) { const v = clean(b.names[c.n], 40); if (v) m[c.n] = v; }
    db.setSetting('wf_ctr_names', JSON.stringify(m)); X.audit(me, 'counter names', JSON.stringify(m));
  }
  if (b.range && typeof b.range === 'object') {
    let { lat, lng } = b.range;
    const link = S(b.range.link).trim();
    if (link) { const m = /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(link) || /[?&](?:q|ll|query)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(link) || /(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/.exec(link); if (!m) throw fail(400, 'This link has no map point: paste a Google Maps link with @lat,lng, or the two numbers.'); lat = m[1]; lng = m[2]; }
    const la = Number(lat), ln = Number(lng), km = Number(b.range.km);
    if (!(Number.isFinite(la) && Math.abs(la) <= 90 && Number.isFinite(ln) && Math.abs(ln) <= 180 && (la !== 0 || ln !== 0))) throw fail(400, 'Set the showroom pin: its latitude and longitude.');
    if (!(Number.isFinite(km) && km >= 1 && km <= 500)) throw fail(400, 'The range is 1 to 500 km.');
    db.setSetting('wf_range', JSON.stringify({ lat: Math.round(la * 1e6) / 1e6, lng: Math.round(ln * 1e6) / 1e6, km: Math.round(km * 10) / 10 })); X.audit(me, 'online booking range', `${km} km`);
  }
  if (Array.isArray(b.directors)) {
    const l = b.directors.map(x => S(x).trim()).filter(Boolean);
    const bad = l.find(x => !mail.okAddr(x)); if (bad) throw fail(400, `This email looks wrong: ${bad.slice(0, 60)}`);
    if (l.length > 4) throw fail(400, 'Up to 4 directors.');
    db.setSetting('wf_directors', JSON.stringify(l)); X.audit(me, 'directors\' emails', `${l.length}`);
  }
  if (typeof b.tpl === 'string') {
    const v = b.tpl.trim(); if (v && !/^[A-Za-z0-9_ .-]{2,60}$/.test(v)) throw fail(400, 'A template name: letters, numbers and _ only.');
    db.setSetting('wf_tpl_report', v); X.audit(me, 'service report template', v || '(none)');
  }
  db.setSetting('revision', Number(db.setting('revision', '0')) + 1);
  return settings(me);
}
// a logo: PNG, JPG or a plain SVG (no script, no links out), up to 1 MB
const SVG_BAD = /<script|<foreignObject|\bon[a-z]+\s*=|javascript:|<iframe|<embed|<object|(?:xlink:)?href\s*=\s*["']\s*(?!#|data:image\/(?:png|jpe?g);)/i;
function saveLogo(me, ctr, i, b) {
  if (!isOwner(me)) throw fail(403, 'Only the owner changes the logos.');
  tables();
  const n = iv(ctr), k = iv(i);
  if (!X.PRF_CTR.some(c => c.n === n) || ![1, 2].includes(k)) throw fail(404, 'No such counter logo.');
  if (b.remove) { db.run('DELETE FROM wf_logo WHERE ctr = ? AND i = ?', n, k); X.audit(me, 'counter logo removed', `${n}.${k}`); return settings(me); }
  const m = /^data:(image\/(?:png|jpeg|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/.exec(S(b.data));
  if (!m) throw fail(400, 'Pick a PNG, JPG or SVG picture.');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > 1024 * 1024) throw fail(400, 'The logo can be up to 1 MB.');
  const png = buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])), jpg = buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
  const txt = !png && !jpg ? buf.toString('utf8') : '', svg = !!txt && /<svg[\s>]/i.test(txt) && !/\u0000/.test(txt);
  const type = png ? 'image/png' : jpg ? 'image/jpeg' : svg ? 'image/svg+xml' : '';
  if (!type) throw fail(400, 'This file is not a PNG, JPG or SVG picture.');
  if (svg && SVG_BAD.test(txt)) throw fail(400, 'This SVG has scripts or links in it: save it again as a plain SVG, or use a PNG.');
  db.run('INSERT INTO wf_logo (ctr, i, type, data, at) VALUES (?,?,?,?,?) ON CONFLICT(ctr, i) DO UPDATE SET type = excluded.type, data = excluded.data, at = excluded.at', n, k, type, buf, now().ymdHis);
  X.audit(me, 'counter logo', `${n}.${k} ${type} ${buf.length} bytes`);
  db.setSetting('revision', Number(db.setting('revision', '0')) + 1);
  return settings(me);
}
function logo(ctr, i) { tables(); return db.one('SELECT type, data FROM wf_logo WHERE ctr = ? AND i = ?', iv(ctr), iv(i)) || builtIn(ctr, i); }

/* ============================== the Service floor's lists (this machine) ============================== */
const FLOOR = () => env('FLOOR_URL') || 'http://127.0.0.1:3026';
async function floorGet(p) {
  let r;
  try { r = await fetch(FLOOR() + p, { signal: AbortSignal.timeout(15000) }); } catch { throw fail(502, 'The Service floor did not answer. Try again in a minute.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(r.status === 404 ? 409 : 502, j.error || 'The Service floor has no such list yet: the owner runs the update.');
  return j;
}
const canPending = me => isOwner(me) || isSvc(me) || me.role === 'manager' || me.role === 'accountant' || isNagaraj(me);
async function pending(me) {
  if (!canPending(me)) throw fail(403, 'Pending vehicles are for Sultan, Ganesh, Nagaraj and the owners.');
  return floorGet('/api/pub/pending');
}
async function reviews(me) {
  if (!isOwner(me) && !isSvc(me)) throw fail(403, 'For Sultan and the owners.');
  return floorGet('/api/pub/reviews');
}

/* ============================== Return orders (Flow 9) ============================== */
const RET_WHY = ['Wrong part', 'Not fitting', 'Not needed', 'Damaged in box', 'Other'];
const retView = r => ({ id: r.id, jc: r.jc, plate: r.plate, model: r.model, part: r.part, q: r.q, why: r.why, note: r.note || '', mech: r.mech || '', by: r.by || '', at: r.at, st: r.st,
  acc: r.acc_at ? { at: r.acc_at, by: r.acc_by || '' } : null, dmg: r.dmg_at ? { at: r.dmg_at, by: r.dmg_by || '', note: r.dmg_note || '', photo: !!r.photo_type } : null,
  mgr: r.mgr_at ? { at: r.mgr_at, by: r.mgr_by || '', res: r.mgr_res || '', fine: r.fine ?? null, why: r.fine_why || '' } : null,
  close: r.close_at ? { at: r.close_at, by: r.close_by || '', res: r.close_res || '' } : null, mail: r.mail_at ? { at: r.mail_at, n: r.mail_n, err: r.mail_err || '' } : null });
const canRet = me => isOwner(me) || isSvc(me) || isSaniya(me) || ['manager', 'accountant'].includes(me.role);
function returns(me) {
  if (!canRet(me)) throw fail(403, 'Return orders are for Saniya, Sultan and the owners.');
  tables();
  const t = now(), since = t.ymd.slice(0, 8) + '01 00:00:00';
  const L = db.all(`SELECT id, jc, plate, model, part, q, why, note, mech, by, at, spr, st, acc_at, acc_by, dmg_at, dmg_by, dmg_note, photo_type, mgr_at, mgr_by, mgr_res, fine, fine_why,
    close_at, close_by, close_res, mail_at, mail_n, mail_err FROM wf_ret WHERE st NOT IN ('acc', 'closed') OR at >= ? OR close_at >= ? OR acc_at >= ? ORDER BY id DESC LIMIT 400`, since, since, since);
  return { now: t.ymdHis, today: t.ymd, list: L.map(retView), why: RET_WHY, me: { san: isSaniya(me) || isOwner(me), mgr: isSvc(me) || isOwner(me), owner: isOwner(me) },
    directors: directors().length, mail: mail.ready() };
}
function retOf(id) { tables(); const r = db.one('SELECT * FROM wf_ret WHERE id = ?', iv(id)); if (!r) throw fail(404, 'No such return.'); return r; }
// the part's line on the job card's bill (by its name), for Accept / Back to stock / Written off
async function lineOf(r) {
  await X.sqlMode();
  const inv = await X.one(`SELECT JSON_OBJECT('id', i.id, 'st', CAST(i.payment_status AS CHAR), 'lk', i.is_locked, 'no', CAST(i.invoice_no AS CHAR)) FROM invoice i WHERE i.job_card_id = ${iv(r.jc)} ORDER BY i.id DESC LIMIT 1;`);
  if (!inv) return { bill: null, line: null };
  const ic = await X.cols('invoice_items'), nm = ic.includes('name') ? "COALESCE(NULLIF(ii.name,''), p.name, '')" : "COALESCE(p.name, '')";
  const L = await X.rows(`SELECT JSON_OBJECT('id', ii.id, 'n', CAST(${nm} AS CHAR), 'sn', CAST(COALESCE(p.serial_no, '') AS CHAR)) FROM invoice_items ii LEFT JOIN cms_products p ON p.id = ii.product_id
    WHERE ii.invoice_id = ${iv(inv.id)} ORDER BY ii.id ASC;`);
  const want = S(r.part).split(' · '), name = nameKey(want[0]), pn = nameKey(want[1] || '');
  const line = L.find(x => (pn && nameKey(x.sn) === pn) || nameKey(x.n) === name || (name.length >= 6 && nameKey(x.n).includes(name))) || null;
  return { bill: { id: iv(inv.id), st: S(inv.st), locked: iv(inv.lk) === 1, no: S(inv.no) }, line };
}
async function offBill(me, r, back) {
  const { bill, line } = await lineOf(r);
  if (!bill || !line) return 'not on the bill';
  if (bill.st === 'PAID' || bill.st === 'CREDIT' || bill.locked) return `the bill ${bill.no || '#' + bill.id} is ${bill.locked ? 'locked' : bill.st.toLowerCase()}: change it there`;
  if (back) await X.removeItem(me, bill.id, iv(line.id)); else await X.writeOff(me, bill.id, iv(line.id));
  return back ? `off the bill ${bill.no || '#' + bill.id}, back to stock` : `off the bill ${bill.no || '#' + bill.id}, written off`;
}
async function closeSpr(me, r) { if (r.spr > 0) { try { await X.approveReturn(me, r.spr); } catch (e) { console.error('return: the billing request', r.spr, e.message); } } }
async function retAct(me, id, act, b) {
  const r = retOf(id), t = now().ymdHis, who = clean(me.name, 60) || 'Staff';
  const san = isSaniya(me) || isOwner(me), mgr = isSvc(me) || isOwner(me);
  if (act === 'accept') {
    if (!san) throw fail(403, 'Only Saniya accepts a return.');
    if (r.st !== 'new') throw fail(409, 'This return is not new any more.');
    const msg = await offBill(me, r, true);
    db.run("UPDATE wf_ret SET st = 'acc', acc_at = ?, acc_by = ?, close_res = ? WHERE id = ? AND st = 'new'", t, who, msg, r.id);
    await closeSpr(me, r);
    X.audit(me, 'return accepted', `${r.id} ${r.part}: ${msg}`);
    return { msg: `${r.part}: accepted, ${msg}.` };
  }
  if (act === 'damaged') {
    if (!san) throw fail(403, 'Only Saniya marks a return damaged.');
    if (r.st !== 'new') throw fail(409, 'This return is not new any more.');
    const m = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=\s]+)$/.exec(S(b.photo));
    if (!m) throw fail(400, 'Take a photo of the damaged part.');
    const buf = Buffer.from(m[2], 'base64');
    if (!buf.length || buf.length > 3 * 1024 * 1024) throw fail(400, 'The photo can be up to 3 MB.');
    db.run("UPDATE wf_ret SET st = 'mgr', dmg_at = ?, dmg_by = ?, dmg_note = ?, photo = ?, photo_type = ? WHERE id = ? AND st = 'new'", t, who, clean(b.note, 300), buf, m[1], r.id);
    X.audit(me, 'return damaged, to the manager', `${r.id} ${r.part}`);
    return { msg: `${r.part}: sent to the manager with the photo.` };
  }
  if (act === 'fine' || act === 'noissue') {
    if (!mgr) throw fail(403, 'Only Sultan (the manager) or the owner decides this.');
    if (r.st !== 'mgr') throw fail(409, 'This return does not wait for the manager.');
    if (act === 'fine') {
      const amt = Number(S(b.amt).replace(/[₹,\s]/g, '')), why = clean(b.why, 200);
      if (!(Number.isFinite(amt) && amt > 0 && amt <= 100000)) throw fail(400, 'Write the fine in rupees.');
      if (!why) throw fail(400, 'Write why the mechanic is fined.');
      if (!r.mech) throw fail(409, 'This return has no mechanic to fine.');
      db.run("UPDATE wf_ret SET st = 'dec', mgr_at = ?, mgr_by = ?, mgr_res = 'fine', fine = ?, fine_why = ? WHERE id = ? AND st = 'mgr'", t, who, Math.round(amt * 100) / 100, why, r.id);
      X.audit(me, 'return: mechanic fined', `${r.id} ${r.mech} ₹${amt}: ${why}`);
      return { msg: `${r.mech} fined ₹${amt}. It shows in Attendance > Fines. Saniya closes the return now.` };
    }
    db.run("UPDATE wf_ret SET st = 'dec', mgr_at = ?, mgr_by = ?, mgr_res = 'ok' WHERE id = ? AND st = 'mgr'", t, who, r.id);
    X.audit(me, 'return: no issue', `${r.id} ${r.part}`);
    return { msg: 'No issue. Saniya closes the return now.' };
  }
  if (act === 'stock' || act === 'off') {
    if (!san) throw fail(403, 'Only Saniya closes a return.');
    if (r.st !== 'dec') throw fail(409, r.st === 'mgr' ? 'The manager decides first.' : 'This return is not waiting to be closed.');
    const msg = await offBill(me, r, act === 'stock');
    db.run("UPDATE wf_ret SET st = 'closed', close_at = ?, close_by = ?, close_res = ? WHERE id = ? AND st = 'dec'", t, who, (act === 'stock' ? 'Back to stock' : 'Written off') + ' · ' + msg, r.id);
    await closeSpr(me, r);
    X.audit(me, 'return closed', `${r.id} ${r.part}: ${act} ${msg}`);
    return { msg: `${r.part}: ${act === 'stock' ? 'back to stock' : 'written off'} (${msg}).` };
  }
  throw fail(404, 'Unknown action.');
}
function retPhoto(id) { tables(); const r = db.one('SELECT photo, photo_type FROM wf_ret WHERE id = ?', iv(id)); return r && r.photo ? { type: r.photo_type, data: r.photo } : null; }
// Attendance's Fines page and salary read the fines of a month here (this machine only)
function fines(from, to) {
  tables();
  const f = /^\d{4}-\d\d-\d\d$/.test(S(from)) ? from : now().ymd.slice(0, 8) + '01', t = /^\d{4}-\d\d-\d\d$/.test(S(to)) ? to : now().ymd;
  return { list: db.all("SELECT id, mech, fine, fine_why, mgr_at, mgr_by, part, jc, plate FROM wf_ret WHERE mgr_res = 'fine' AND fine > 0 AND substr(mgr_at, 1, 10) BETWEEN ? AND ? ORDER BY mgr_at", f, t)
    .map(r => ({ ref: 'RET-' + r.id, name: r.mech, amount: r.fine, reason: `Return of ${r.part} (job card #${r.jc} ${r.plate}): ${r.fine_why}`, date: S(r.mgr_at).slice(0, 10), by: r.mgr_by })) };
}
// no manager action for 24 hours: the directors get an email, again every day while it waits
let MAILING = false;
async function remind() {
  if (MAILING) return; MAILING = true;
  try {
    tables();
    const t = now(), T0 = Date.parse(t.ymdHis.replace(' ', 'T') + 'Z');
    const ago = s => (T0 - Date.parse(S(s).replace(' ', 'T') + 'Z')) / 3600e3;
    const due = db.all("SELECT * FROM wf_ret WHERE st = 'mgr'").filter(r => ago(r.dmg_at) >= 24 && (!r.mail_at || ago(r.mail_at) >= 24));
    if (!due.length) return;
    const to = directors(), rows = due.map(r => `<tr><td>${esc(r.plate)}</td><td>#${r.jc}</td><td>${esc(r.part)}</td><td>${esc(r.why)}${r.note ? ' · ' + esc(r.note) : ''}</td><td>${esc(r.mech || '—')}</td><td>${esc(S(r.dmg_at).slice(0, 16))}</td><td>${Math.floor(ago(r.dmg_at) / 24)} day(s)</td></tr>`).join('');
    const html = `<p>These damaged parts are waiting for Sultan (the manager) for more than 24 hours: fine the mechanic or no issue, in Return orders of the ERP.</p>
      <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px"><tr><th>Vehicle</th><th>Job card</th><th>Part</th><th>Why</th><th>Mechanic</th><th>Sent to the manager</th><th>Waiting</th></tr>${rows}</table>
      <p style="color:#666;font-size:12px">Bike Surgeon ERP · this email comes every day while a return waits.</p>`;
    const err = await mail.send(to, `Return orders waiting for the manager: ${due.length}`, html);
    for (const r of due) db.run('UPDATE wf_ret SET mail_at = ?, mail_n = mail_n + ?, mail_err = ? WHERE id = ?', t.ymdHis, err ? 0 : 1, err || null, r.id);
    if (err) console.error('Return orders, the directors\' email:', err);
  } catch (e) { console.error('Return orders, the reminder:', e.message); } finally { MAILING = false; }
}
const esc = s => S(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ============================== the service report (Flow 7) ============================== */
// the 23 bike check points (06-floor-manager/server/newjc.js POINTS) on a side picture of a bike (front to the right, 400 x 220)
const POINTS = ['Front Tyre', 'Front Brake', 'Front Suspension/Forks', 'Front Mudguard', 'Headlight', 'Speedometer / Console', 'Handlebar / Switches',
  'Mirrors', 'Horn', 'Indicators (Front)', 'Fuel Tank', 'Seat', 'Engine', 'Exhaust / Silencer', 'Chain & Sprocket', 'Footrest', 'Rear Shock Absorber',
  'Rear Mudguard', 'Number Plate', 'Indicators (Rear)', 'Tail Light', 'Rear Brake', 'Rear Tyre'];
const XY = [[352, 186], [310, 160], [292, 116], [324, 104], [303, 76], [276, 50], [250, 36], [262, 16], [286, 98], [322, 80], [216, 64], [150, 66], [208, 128],
  [128, 144], [140, 172], [180, 152], [116, 104], [72, 104], [40, 116], [50, 88], [64, 76], [95, 160], [48, 196]];
const PST = { not_checked: ['Not checked', [0.62, 0.64, 0.67]], in_service: ['In service', [0.96, 0.77, 0.09]], done: ['Done', [0.18, 0.62, 0.36]],
  scheduled: ['Scheduled', [0.94, 0.55, 0.18]], not_approved: ['Next service', [0.84, 0.27, 0.27]] };
const q2c = (a, c, b, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [(1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]]; });
// the bike: wheels (circles), the body (closed shapes, light), the frame (lines)
const BIKE = [
  { c: [95, 160, 46] }, { c: [95, 160, 34] }, { c: [95, 160, 7] }, { c: [310, 160, 46] }, { c: [310, 160, 34] }, { c: [310, 160, 7] },
  { p: [...q2c([182, 60], [216, 38], [256, 56]), [252, 86], ...q2c([252, 86], [216, 92], [186, 84])], f: 1 },
  { p: [...q2c([108, 66], [150, 54], [190, 60]), [186, 78], [114, 80]], f: 1 },
  { p: [[56, 82], [112, 72], [124, 92], [70, 100]], f: 1 },
  { p: [[176, 102], [244, 102], [248, 150], [180, 156]], f: 1 },
  { p: [[96, 136], [166, 140], [166, 150], [104, 150]], f: 1 },
  { l: [[300, 152], [272, 54]] }, { l: [[316, 150], [286, 56]] }, { l: [[262, 46], [244, 34]] }, { l: [[262, 46], [266, 18]] },
  { l: [...q2c([282, 122], [310, 100], [338, 116])] }, { l: [...q2c([52, 122], [80, 96], [112, 108])] },
  { l: [[95, 160], [184, 142]] }, { l: [[120, 88], [110, 132]] }, { l: [[252, 62], [200, 140]] }, { l: [[132, 82], [186, 140]] },
  { e: [298, 76, 12, 9] }, { l: [[322, 80], [332, 80]] }, { l: [[50, 88], [40, 88]] }, { p: [[30, 108], [52, 108], [52, 124], [30, 124]], f: 2 },
];
const pointsOf = raw => { let d = null; try { d = JSON.parse(S(raw) || 'null'); } catch { d = null; } const m = d && typeof d === 'object' ? d : {};
  return POINTS.map((label, i) => { const v = m[label] || m[i] || {}; const st = typeof v === 'object' ? S(v.status) : S(v); return { n: i + 1, label, st: PST[st] ? st : 'not_checked', date: typeof v === 'object' ? S(v.date) : '' }; }); };
// draw the bike at (x, y) in the PDF, scale s; the points of `show` in their colours, the rest light
function pdfBike(pdf, x0, y0, s, pts, show) {
  const H = pdf.H, fx = v => String(Math.round(v * 100) / 100), P = (x, y) => `${fx(x0 + x * s)} ${fx(H - (y0 + y * s))}`, out = pdf.cur;
  const circle = (cx, cy, r) => { const k = 0.5523 * r; return `${P(cx + r, cy)} m ${P(cx + r, cy - k)} ${P(cx + k, cy - r)} ${P(cx, cy - r)} c ${P(cx - k, cy - r)} ${P(cx - r, cy - k)} ${P(cx - r, cy)} c ${P(cx - r, cy + k)} ${P(cx - k, cy + r)} ${P(cx, cy + r)} c ${P(cx + k, cy + r)} ${P(cx + r, cy + k)} ${P(cx + r, cy)} c`; };
  const ell = (cx, cy, rx, ry) => { const kx = 0.5523 * rx, ky = 0.5523 * ry; return `${P(cx + rx, cy)} m ${P(cx + rx, cy - ky)} ${P(cx + kx, cy - ry)} ${P(cx, cy - ry)} c ${P(cx - kx, cy - ry)} ${P(cx - rx, cy - ky)} ${P(cx - rx, cy)} c ${P(cx - rx, cy + ky)} ${P(cx - kx, cy + ry)} ${P(cx, cy + ry)} c ${P(cx + kx, cy + ry)} ${P(cx + rx, cy + ky)} ${P(cx + rx, cy)} c`; };
  out.push(`q 1 J 1 j ${fx(1.1)} w 0.35 0.35 0.38 RG`);
  for (const sh of BIKE) {
    if (sh.c) out.push(`${circle(...sh.c)} S`);
    else if (sh.e) out.push(`${ell(...sh.e)} S`);
    else if (sh.p) out.push(`${sh.f === 2 ? '0.97 0.97 0.97' : '0.93 0.93 0.94'} rg ${sh.p.map((p, i) => P(p[0], p[1]) + (i ? ' l' : ' m')).join(' ')} h B`);
    else if (sh.l) out.push(`${sh.l.map((p, i) => P(p[0], p[1]) + (i ? ' l' : ' m')).join(' ')} S`);
  }
  for (const p of pts) {
    const [x, y] = XY[p.n - 1], on = show.includes(p.st), col = on ? PST[p.st][1] : [0.86, 0.87, 0.88];
    out.push(`${col.map(fx).join(' ')} rg 1 1 1 RG ${fx(1.2)} w ${circle(x, y, 8.5)} B`);
    const t = String(p.n), w = t.length * 5.6 * s * 0.62;
    out.push(`BT /F2 ${fx(7.2 * s)} Tf ${on && p.st === 'in_service' ? '0 0 0' : '1 1 1'} rg ${fx(x0 + x * s - w / 2)} ${fx(H - (y0 + y * s) - 2.6 * s)} Td (${t}) Tj ET`);
  }
  out.push('Q');
}
async function reportData(jc) {
  await X.sqlMode();
  const n = iv(jc);
  if (!(n > 0)) throw fail(404, 'No such job card.');
  const jcc = await X.cols('job_card');
  const pick = ['id', 'vehicle_number', 'make', 'model', 'name', 'phone', 'odo_reading', 'service_type', 'created_at', 'completed_at', 'created_by_name', 'checkpoint_status'].filter(c => jcc.includes(c));
  const j = await X.one(`SELECT ${X.J(pick)} FROM job_card WHERE id = ${n};`);
  if (!j) throw fail(404, 'No such job card.');
  const iss = (await X.cols('job_card_checklist')).length ? await X.rows(`SELECT ${X.J(['item', 'status', 'reason'])} FROM job_card_checklist WHERE job_card_id = ${n} ORDER BY id;`) : [];
  const qc = (await X.cols('job_card_qc')).length ? await X.rows(`SELECT ${X.J(['level', 'status', 'checked_by', 'notes', 'checked_at'])} FROM job_card_qc WHERE job_card_id = ${n} ORDER BY id;`) : [];
  let no = [];
  try { X.prfTables(); no = db.all("SELECT i.name, i.q, i.ap_amt, i.ok_note FROM prf_item i JOIN prf_req r ON r.id = i.rid WHERE r.jc = ? AND i.ok = 'no'", n); } catch { no = []; }
  tables();
  const w = db.one('SELECT * FROM wf_jc WHERE jc = ?', n) || {};
  return { j, pts: pointsOf(j.checkpoint_status), iss, qc, no, w };
}
async function reportPdf(jc) {
  const { Pdf, wrap, fit } = require('./reports')._;
  const { j, pts, iss, qc, no, w } = await reportData(jc);
  const pdf = new Pdf(`Service report JC ${j.id}`), W = pdf.W, M = 36, YEL = [0.945, 0.761, 0.196], GREY = [0.4, 0.4, 0.42];
  pdf.add();
  pdf.rect(0, 0, W, 64, [0.1, 0.1, 0.1]);
  pdf.text(M, 30, 'BIKE SURGEON', { size: 18, bold: true, color: YEL });
  pdf.text(M, 48, 'Service report', { size: 10, color: [1, 1, 1] });
  pdf.text(W - M, 30, `Job card #${j.id}`, { size: 12, bold: true, color: [1, 1, 1], align: 'r' });
  pdf.text(W - M, 48, S(w.done_at || j.completed_at || '').slice(0, 16), { size: 9, color: [1, 1, 1], align: 'r' });
  let y = 88;
  const kv = (x, lab, v) => { pdf.text(x, y, lab, { size: 7.5, bold: true, color: GREY }); pdf.text(x, y + 13, fit(v || '—', 160, 10, true), { size: 10, bold: true }); };
  kv(M, 'VEHICLE', S(j.vehicle_number).toUpperCase()); kv(M + 130, 'MODEL', [S(j.make), S(j.model)].filter(Boolean).join(' ')); kv(M + 290, 'CUSTOMER', S(j.name)); kv(M + 430, 'ODOMETER', j.odo_reading ? S(j.odo_reading) + ' km' : '');
  y += 34;
  kv(M, 'SERVICE', fit(S(j.service_type), 250, 10, true)); kv(M + 290, 'ADVISOR', S(w.adv || j.created_by_name)); kv(M + 430, 'COMPLETED BY', S(w.done_by));
  y += 40;
  // the three pictures: done, still to do (in service / scheduled), next service
  const groups = [['What was done', ['done']], ['In service / scheduled', ['in_service', 'scheduled']], ['Next service', ['not_approved']]];
  const pw = (W - 2 * M - 20) / 3, s = pw / 400;
  groups.forEach(([t, show], i) => {
    const x = M + i * (pw + 10);
    pdf.rect(x, y, pw, 220 * s + 30, [0.97, 0.97, 0.97]);
    pdf.text(x + 8, y + 15, t, { size: 9, bold: true });
    pdf.text(x + pw - 8, y + 15, String(pts.filter(p => show.includes(p.st)).length), { size: 9, bold: true, align: 'r', color: PST[show[0]][1] });
    pdfBike(pdf, x, y + 24, s, pts, show);
  });
  y += 220 * s + 44;
  // the legend
  let lx = M;
  for (const [k, [lab, col]] of Object.entries(PST)) { pdf.rect(lx, y - 7, 8, 8, col); pdf.text(lx + 12, y, lab, { size: 8 }); lx += 18 + lab.length * 4.6 + 14; void k; }
  y += 18;
  const head = t => { y += 8; if (y > pdf.H - 80) { pdf.add(); y = 50; } pdf.rect(M, y - 11, W - 2 * M, 16, [1, 0.949, 0.8]); pdf.text(M + 6, y + 1, t, { size: 9.5, bold: true }); y += 18; };
  const line = (a, b, col) => { for (const l of wrap(a, W - 2 * M - 140, 9, false, 3)) { if (y > pdf.H - 50) { pdf.add(); y = 50; } pdf.text(M + 6, y, l, { size: 9 }); if (b) { pdf.text(W - M - 6, y, b, { size: 9, bold: true, align: 'r', color: col || [0, 0, 0] }); b = ''; } y += 13; } };
  head('The 23 check points');
  for (const p of pts) line(`${p.n}. ${p.label}`, `${PST[p.st][0]}${p.st === 'scheduled' && p.date ? ' · ' + p.date.split('-').reverse().join('-') : ''}`, PST[p.st][1]);
  head('Your issues and what was done');
  if (!iss.length) line('No issues were written on the job card.');
  for (const x of iss) { const st = S(x.status).toLowerCase(); line(S(x.item), st === 'done' ? 'Done' : st === 'not_done' ? 'Not done' : 'Open', st === 'done' ? PST.done[1] : PST.not_approved[1]); if (st === 'not_done' && x.reason) line('   Why: ' + S(x.reason)); }
  head('Parts you did not approve (for the next service)');
  if (!no.length) line('Nothing.');
  for (const x of no) line(`${S(x.name)}${x.q > 1 ? ' × ' + x.q : ''}${x.ok_note ? ' · ' + S(x.ok_note) : ''}`, x.ap_amt ? 'Rs. ' + x.ap_amt : '');
  head('Checks and notes');
  for (const x of qc) line(`Level ${x.level} check · ${S(x.checked_by)} · ${S(x.checked_at).slice(0, 16)}${x.notes ? ' · ' + S(x.notes) : ''}`, S(x.status) === 'passed' ? 'Passed' : 'Rework', S(x.status) === 'passed' ? PST.done[1] : PST.scheduled[1]);
  if (w.note) line('Advisor: ' + S(w.note));
  if (!qc.length && !w.note) line('No notes.');
  y += 8; line('Thank you for choosing Bike Surgeon. Show this report at your next service.');
  return { pdf: pdf.build(), j };
}
// the report on WhatsApp: once per completed job card, with the SmartPing template (campaign) service_report (document + 3
// words: the customer's name, the vehicle number, the job card number). 4 Dec 4:04 PM (Sam: "I made the template on SmartPing
// and it is approved: update it"): service_report is built in; a name typed in Settings > Workflow wins, "off" stops it.
const REP_TPL = 'service_report';
const repTpl = () => { const v = S(db.setting('wf_tpl_report', '')).trim(); return /^off$/i.test(v) ? '' : v || REP_TPL; };
let REP = false;
async function reportTick() {
  if (REP || !bw.isOn()) return; REP = true;
  try {
    tables();
    const tpl = repTpl();
    const L = db.all("SELECT jc FROM wf_jc WHERE done_at IS NOT NULL AND rep_at IS NULL AND done_at >= ? ORDER BY done_at LIMIT 5", S(db.setting('wf_lock_from', '')) || '9999');
    for (const { jc } of L) {
      const t = now().ymdHis;
      if (!tpl || !X.waOn()) { db.run('UPDATE wf_jc SET rep_at = ?, rep_st = ?, rep_why = ? WHERE jc = ?', t, 'not sent', !tpl ? 'The service report on WhatsApp is switched off (Settings > Workflow).' : 'WhatsApp is switched off.', jc); continue; }
      let st = 'sent', why = '';
      try {
        const { pdf, j } = await reportPdf(jc), c = X.WAC(), phone = S(j.phone).replace(/\D/g, '').slice(-10);
        if (!/^[6-9]\d{9}$/.test(phone)) throw new Error('the job card has no mobile number');
        const file = `report_${jc}_${crypto.randomBytes(6).toString('hex')}.pdf`;
        fs.writeFileSync(path.join(c.dir, file), pdf, { mode: 0o644 });
        const r = await X.postJson(c.url, { apiKey: X.waKey(), campaignName: tpl, destination: '+91' + phone, userName: S(j.name) || 'Customer', source: 'erp-report',
          templateParams: [S(j.name) || 'Customer', S(j.vehicle_number).toUpperCase(), String(jc)], media: { url: `${c.pub}/${file}`, filename: `Service report ${S(j.vehicle_number).toUpperCase()}.pdf` } });
        if (!(r.code >= 200 && r.code < 300)) throw new Error(`SmartPing answered ${r.code}`);
      } catch (e) { st = 'not sent'; why = e.code ? 'the report file could not be saved on the server (the bills folder)' : String(e.message).slice(0, 160); if (e.code) console.error('Service report:', e.message); }
      db.run('UPDATE wf_jc SET rep_at = ?, rep_st = ?, rep_why = ? WHERE jc = ?', t, st, why || null, jc);
    }
  } catch (e) { console.error('Service report:', e.message); } finally { REP = false; }
}

/* ============================== Customer approvals (Flow 5): Sultan or the owner writes the customer's answer ============================== */
// The advisor (or Sultan) calls the customer; nothing goes to the customer's phone. Approved: Nagaraj arranges the part. Not
// approved: it closes and shows on the bike's next job card (the Service floor) and in the service report.
async function approve(me, b) {
  if (!isOwner(me) && !isSvc(me)) throw fail(403, 'Sultan or the owner marks it here: the advisors mark it on the Service floor.');
  const rid = iv(b.rid), k = S(b.k), v = b.v === 'yes' ? 'yes' : b.v === 'no' ? 'no' : '';
  if (!v) throw fail(400, 'Approved or not approved?');
  X.prfTables();
  const it = db.one('SELECT * FROM prf_item WHERE rid = ? AND k = ? AND ap_at IS NOT NULL', rid, k);
  if (!it) throw fail(404, 'This part is not waiting for the customer\'s OK.');
  if (it.ok) throw fail(409, `The customer said ${it.ok === 'yes' ? 'yes' : 'no'} already.`);
  if (it.arr_at || it.nf_at || it.add_at) throw fail(409, 'This part does not wait for the customer\'s OK any more.');
  const note = clean(b.note, 300);
  if (v === 'no' && !note) throw fail(400, 'Write why the customer did not approve.');
  const t = now().ymdHis, by = clean(me.name, 60) || 'Manager';
  const ch = db.run(`UPDATE prf_item SET cs_at = COALESCE(cs_at, ?), cs_by = COALESCE(cs_by, ?), cs_j = COALESCE(cs_j, ''), cs_c = COALESCE(cs_c, ''), cs_x = COALESCE(cs_x, ''),
      ok = ?, ok_at = ?, ok_via = 'advisor', ok_by = ?, ok_note = ? WHERE rid = ? AND k = ? AND ok IS NULL AND arr_at IS NULL AND nf_at IS NULL AND add_at IS NULL`, t, by, v, t, by, note || null, rid, k).changes;
  if (!ch) throw fail(409, 'Someone else did this just now. Look again.');
  if (v === 'no') { try { X.prfDoneCheck(rid); } catch (e) { console.error('approve: done check', e.message); } }
  X.audit(me, v === 'yes' ? 'customer approved a part' : 'customer did not approve a part', `${rid}: ${it.name}${note ? ' · ' + note : ''}`);
  return { msg: v === 'yes' ? `${it.name}: approved. Nagaraj arranges it.` : `${it.name}: not approved. It closes and shows on the bike's next job card.` };
}

/* ============================== Sultan's portal: team notes, the day's close ============================== */
const canNote = me => isOwner(me) || isSvc(me) || ['manager', 'reception', 'advisor', 'accountant'].includes(me.role);
function notes(me, ph) {
  if (!canNote(me)) throw fail(403, 'Not for this login.');
  tables();
  const p = S(ph).replace(/\D/g, '').slice(-10);
  if (!/^\d{10}$/.test(p)) throw fail(400, 'Which customer?');
  return { list: db.all('SELECT id, at, by, text FROM wf_note WHERE ph = ? ORDER BY id DESC LIMIT 100', p) };
}
function addNote(me, b) {
  if (!canNote(me)) throw fail(403, 'Not for this login.');
  tables();
  const p = S(b.ph).replace(/\D/g, '').slice(-10), text = clean(b.text, 500);
  if (!/^\d{10}$/.test(p)) throw fail(400, 'Which customer?');
  if (!text) throw fail(400, 'Write the note.');
  db.run('INSERT INTO wf_note (ph, at, by, text) VALUES (?,?,?,?)', p, now().ymdHis, clean(me.name, 60), text);
  return notes(me, p);
}
function day(me, d) {
  if (!isOwner(me) && !isSvc(me) && !['manager', 'accountant'].includes(me.role)) throw fail(403, 'For Sultan and the owners.');
  tables();
  const ymd = /^\d{4}-\d\d-\d\d$/.test(S(d)) ? d : now().ymd;
  const r = db.one('SELECT * FROM wf_day WHERE d = ?', ymd);
  return { d: ymd, closed: r && r.closed_at ? { at: r.closed_at, by: r.closed_by, sum: (() => { try { return JSON.parse(r.sum || '{}'); } catch { return {}; } })(), mail: r.mail || '' } : null,
    reopened: r && r.reopen_at ? { at: r.reopen_at, by: r.reopen_by } : null };
}
async function closeDay(me, b) {
  if (!isOwner(me) && !isSvc(me)) throw fail(403, 'Sultan or the owner closes the day.');
  tables();
  const t = now(), d = t.ymd, cur = day(me, d);
  if (b.reopen) {
    if (!cur.closed) throw fail(409, 'The day is not closed.');
    db.run('UPDATE wf_day SET closed_at = NULL, reopen_at = ?, reopen_by = ? WHERE d = ?', t.ymdHis, clean(me.name, 60), d);
    X.audit(me, 'day reopened', d);
    return day(me, d);
  }
  if (cur.closed) throw fail(409, 'The day is closed already.');
  const sum = b.sum && typeof b.sum === 'object' ? JSON.parse(JSON.stringify(b.sum, (k, v) => (typeof v === 'string' ? v.slice(0, 200) : v)).slice(0, 8000)) : {};
  const html = `<p>Day close of ${esc(d.split('-').reverse().join('-'))} by ${esc(me.name)} at ${esc(t.ymdHis.slice(11, 16))}.</p><table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px">${Object.entries(sum).map(([k, v]) => `<tr><td>${esc(k)}</td><td><b>${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</b></td></tr>`).join('')}</table>`;
  const err = await mail.send(directors(), `Bike Surgeon day close ${d.split('-').reverse().join('-')}`, html);
  db.run('INSERT INTO wf_day (d, closed_at, closed_by, sum, mail) VALUES (?,?,?,?,?) ON CONFLICT(d) DO UPDATE SET closed_at = excluded.closed_at, closed_by = excluded.closed_by, sum = excluded.sum, mail = excluded.mail',
    d, t.ymdHis, clean(me.name, 60), JSON.stringify(sum), err ? 'Not emailed: ' + err : 'Emailed to the directors');
  X.audit(me, 'day closed', d);
  return day(me, d);
}

/* ============================== routes ============================== */
const run = fn => async (req, res) => {
  try { res.json(await fn(req, req.body && typeof req.body === 'object' ? req.body : {})); }
  catch (e) { if (!e.status) console.error('workflow:', e); res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong on the server.' }); }
};
const sendImg = (res, x) => {
  if (!x) return res.status(404).type('text/plain').send('Not found.');
  res.setHeader('Content-Type', x.type); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  res.end(Buffer.from(x.data));
};
// before the sign-in check: this machine only (the Inventory, the customer app's server, Attendance, the Service floor)
function pub(router, localOnly) {
  const lo = fn => (req, res) => { if (!localOnly(req)) return res.status(404).type('text/plain').send('Not found.'); res.setHeader('Cache-Control', 'no-store'); return fn(req, res); };
  router.get('/pub/stk/:tok', lo((req, res) => { const x = bw.prfStkInfo(req.params.tok); return x ? res.json(x) : res.status(404).json({ error: 'This Add to stock link is old: open it again from the parts request.' }); }));
  router.post('/pub/stk/:tok/done', lo(run(req => bw.prfStkDone(req.params.tok, req.body || {}))));
  router.get('/pub/range', lo((req, res) => { const r = rangeOf(); res.json({ on: r.lat !== null && r.lng !== null, ...r }); }));
  router.get('/pub/fines', lo((req, res) => res.json(fines(req.query.from, req.query.to))));
  router.get('/pub/brand-disc', lo((req, res) => res.json({ disc: bw.brandDiscAll() })));
  router.get('/pub/report/:jc.pdf', lo(async (req, res) => {
    try { const { pdf, j } = await reportPdf(req.params.jc); res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `inline; filename="Service report ${S(j.vehicle_number).toUpperCase().replace(/[^A-Z0-9 ]/g, '')}.pdf"`); res.end(pdf); }
    catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'The report could not be made.' }); }
  }));
  // Sam 4 Dec 4:46 PM ("I need to send one demo service report, give me the command"): the root word  report  sends one job
  // card's report to the mobile typed (a demo; the job card's own report stays as it is)
  router.post('/pub/report/:jc/send', lo(async (req, res) => {
    try { res.json(await demoReport(req.params.jc, (req.body || {}).phone)); }
    catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : `Not sent: ${S(e.message).slice(0, 200)}` }); }
  }));
}
async function demoReport(jc, to) {
  const tpl = repTpl();
  if (!tpl) throw fail(400, 'The service report on WhatsApp is off (Settings > Workflow: the template is "off").');
  if (X.waKey().length < 16) throw fail(400, 'There is no SmartPing key in the admin panel (root word whatsapp sets it).');
  const phone = S(to).replace(/\D/g, '').slice(-10);
  if (!/^[6-9]\d{9}$/.test(phone)) throw fail(400, 'Type a 10-digit mobile number.');
  const { pdf, j } = await reportPdf(jc), c = X.WAC(), n = iv(jc), veh = S(j.vehicle_number).toUpperCase();
  const file = `report_${n}_${crypto.randomBytes(6).toString('hex')}.pdf`;
  fs.writeFileSync(path.join(c.dir, file), pdf, { mode: 0o644 });
  const r = await X.postJson(c.url, { apiKey: X.waKey(), campaignName: tpl, destination: '+91' + phone, userName: S(j.name) || 'Customer', source: 'erp-report-demo',
    templateParams: [S(j.name) || 'Customer', veh, String(n)], media: { url: `${c.pub}/${file}`, filename: `Service report ${veh}.pdf` } });
  X.audit(null, 'service report demo', `job card #${n} to ••••••${phone.slice(-4)}: SmartPing ${r.code}`);
  if (!(r.code >= 200 && r.code < 300)) throw fail(502, `SmartPing answered ${r.code}: ${S(r.text).replace(/\s+/g, ' ').slice(0, 200)}`);
  return { ok: true, msg: `Sent: the service report of job card #${n} (${veh}) to ••••••${phone.slice(-4)} with the template ${tpl}. SmartPing: ${S(r.text).replace(/\s+/g, ' ').slice(0, 160)}` };
}
function routes(router) {
  router.get('/wf/settings', run(req => settings(req.me)));
  router.post('/wf/settings', run((req, b) => saveSettings(req.me, b)));
  router.post('/wf/logo/:ctr/:i', run((req, b) => saveLogo(req.me, req.params.ctr, req.params.i, b)));
  router.get('/wf/logo/:ctr/:i', (req, res) => sendImg(res, logo(req.params.ctr, req.params.i)));
  router.get('/wf/pending', run(req => pending(req.me)));
  router.get('/wf/reviews', run(req => reviews(req.me)));
  router.get('/wf/returns', run(req => returns(req.me)));
  router.post('/wf/returns/:id/:act', run(async (req, b) => ({ ...(await retAct(req.me, req.params.id, req.params.act, b)), ...returns(req.me) })));
  router.get('/wf/returns/:id/photo', (req, res) => sendImg(res, canRet(req.me) ? retPhoto(req.params.id) : null));
  router.get('/wf/report/:jc.pdf', async (req, res) => {
    try { if (!isOwner(req.me) && !isSvc(req.me) && !['manager', 'reception', 'advisor'].includes(req.me.role)) throw fail(403, 'Not for this login.');
      const { pdf, j } = await reportPdf(req.params.jc); res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `inline; filename="Service report ${S(j.vehicle_number).toUpperCase().replace(/[^A-Z0-9 ]/g, '')}.pdf"`); res.end(pdf); }
    catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'The report could not be made.' }); }
  });
  router.post('/wf/approve', run((req, b) => approve(req.me, b)));
  router.get('/wf/notes', run(req => notes(req.me, req.query.ph)));
  router.post('/wf/notes', run((req, b) => addNote(req.me, b)));
  router.get('/wf/day', run(req => day(req.me, req.query.d)));
  router.post('/wf/day', run((req, b) => closeDay(req.me, b)));
}
function start() {
  setTimeout(() => { try { tables(); lockStart(); } catch (e) { console.error('workflow start', e.message); } }, 5000).unref();
  setInterval(() => { remind(); reportTick(); }, 60000).unref();
}

module.exports = { pub, routes, start, settings, fines, remind, reportTick, reportPdf, pointsOf, _: { tables, POINTS, XY, PST, RET_WHY, isSaniya, isNagaraj } };
