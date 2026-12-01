// The pickup portal of the Service floor (Sam, 29 Nov 2026: "Rihan ka pickup portal", the plan he said "haa" to): the customer
// app's home pickups (a_service_bookings with pickupType 'home', the same bookings as the service app's online-bookings.php):
//   new        each new home pickup pops up with a sound on the Service floor (the pickup login, the advisors, the owner)
//   accept     only the pickup login: the booking confirmed (online-bookings.php confirm) and a 4-digit pickup code in the
//              customer's app (a_notification, the customer found by the booking's phone, like the "Service Started" message)
//   start      Google Maps opens the way to the customer; while the pickup page is open his location is kept here and shown
//              on a map to the advisors and the owner (the customer's app cannot show it yet: that needs a change in the app)
//   picked     the code the customer tells him, typed here: the bike is picked up (and a "Bike Picked Up" app message).
//              The code works only after Start and at the customer's place (Sam, 1 Dec: "he did not reach the location, still
//              the code was taken"): his phone's location within NEAR_M of the booking's map point; a booking without a map
//              point has no distance check
//   job card   at the workshop the advisor's New job card opens with the booking's name and mobile number; once the job card
//              is made the booking is converted (online-bookings.php convert: attended_by, attended_by_name and attended_at
//              when they are empty, then status 'converted'); any booking (a service center visit too) can be made so
// The states, codes and locations are this panel's own (table pickups); the codes never leave the server. The database login
// is the job card login of server/newjc.js; bash /root/bs-erp-update.sh pickup gives it the bookings and switches this on
// (PICK_WRITE=1). The pickup login: its number on this panel's setting pickup (tools/name-logins.js writes it).
'use strict';
const crypto = require('node:crypto');
const C = require('./clock');
const db = require('./db');
const live = require('./billing');
const NJ = require('./newjc');
const { mysql, rows, ready, q, J, sub } = NJ.db;

const env = k => String(process.env[k] || '').trim();
const on = () => env('PICK_WRITE') === '1' && live.on() && !!(env('JC_DB_USER') && env('JC_DB_PASS'));
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const num = v => { const n = Number(String(v ?? '').replace(/[₹,\s]/g, '')); return Number.isFinite(n) ? n : 0; };
const pad = n => String(n).padStart(2, '0');
const ymdHis = d => `${C.ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const TRIES = 5, LOCK_MIN = 10;   // wrong codes in a row, then a wait
const NEAR_M = 300;                // the code works within this distance of the customer's map point
const FIX_MAX_MS = 2 * 60000;      // his last location from the open page counts this long

// ---------------- places -----------------------------------------------------------------------------------------------------
const given = v => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.trim() !== '');
// the booking's map point (the old tables keep it as text), else null
const pointOf = (la, ln) => {
  if (!given(la) || !given(ln)) return null;
  const lat = Number(String(la).trim()), lng = Number(String(ln).trim());
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0) ? { lat, lng } : null;
};
// a location sent by his page, else null
const fixOf = b => {
  const p = b && given(b.lat) && given(b.lng) ? pointOf(b.lat, b.lng) : null;
  if (!p) return null;
  const acc = given(b.acc) ? Number(b.acc) : NaN;
  return { lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6, acc: Number.isFinite(acc) && acc >= 0 ? Math.min(Math.round(acc), 99999) : null };
};
const metres = (a, b) => {
  const t = x => x * Math.PI / 180, dLa = t(b.lat - a.lat), dLn = t(b.lng - a.lng);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLn / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
};
const far = m => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);
// reached: within NEAR_M, the phone's own accuracy (up to 100 m) counted in his favour
const reached = (m, acc) => m - Math.min(Number(acc) > 0 ? Number(acc) : 0, 100) <= NEAR_M;

// ---------------- this panel's notes of each pickup --------------------------------------------------------------------------
let made = false;
function local() {
  if (made) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS pickups (bk INTEGER PRIMARY KEY, st TEXT NOT NULL, code TEXT, by_name TEXT, by_phone TEXT,
    acc_at TEXT, go_at TEXT, pick_at TEXT, lat REAL, lng REAL, acc REAL, loc_at TEXT, tries INTEGER NOT NULL DEFAULT 0, lock_ms INTEGER,
    jc INTEGER, conv_at TEXT)`);
  made = true;
}
const rowOf = id => { local(); return db.one('SELECT * FROM pickups WHERE bk = ?', Math.floor(num(id))) || null; };

// ---------------- who --------------------------------------------------------------------------------------------------------
function phones() { try { const l = JSON.parse(db.setting('pickup', '[]') || '[]'); return new Set(Array.isArray(l) ? l.map(String) : []); } catch { return new Set(); } }
function flag(user) { if (user && user.role !== 'owner' && !user.mech && phones().has(String(user.phone))) { user.pick = true; user.roleLabel = 'Pickup'; } return user; }
function pickOnly(u) { if (!u || u.pick !== true) throw fail(403, 'Only the pickup login can do this.'); }
const firstName = s => String(s || '').trim().split(/\s+/)[0] || '';

// ---------------- a booking, read again before each change ------------------------------------------------------------------
async function bookingOf(id) {
  const n = Math.floor(num(id));
  if (!(n > 0) || n > 2e9) throw fail(404, 'No such booking.');
  await ready();
  const r = (await rows(`SELECT ${J({ id: 'id', u: 'user_id', n: sub('name', 80), ph: sub('phone', 20), pick: sub('pickupType', 20), st: sub('status', 20),
    la: sub('latitude', 24), lo: sub('longitude', 24) })} ` +
    `FROM \`a_service_bookings\` WHERE id = ${n};`))[0];
  if (!r) throw fail(404, `Booking #${n} was not found.`);
  return { id: n, uid: Math.floor(num(r.u)), name: String(r.n ?? ''), phone: r.ph === null || r.ph === undefined ? '' : String(r.ph).trim(),
    home: String(r.pick ?? '').trim().toLowerCase() === 'home', f: String(r.st ?? '').trim().toLowerCase(), pt: pointOf(r.la, r.lo) };
}
// the customer: the booking's own, else by its phone (as typed, then its last 10 digits), else 0 (like sendAppNotification)
async function customerOf(b) {
  let uid = b.uid > 0 ? b.uid : 0;
  const ph10 = b.phone.replace(/\D/g, '').slice(-10);
  if (!uid && b.phone) {
    const [u] = await rows(`SELECT JSON_OBJECT('id', id) FROM \`user\` WHERE userphone IN (${q(b.phone)}, ${q(ph10)}) ORDER BY userphone = ${q(b.phone)} DESC, id LIMIT 1;`);
    if (u) uid = Math.floor(num(u.id));
  }
  return uid;
}
// one change of a booking at a time (two quick taps)
const BUSY = new Set();
async function one(id, fn) {
  const k = String(Math.floor(num(id)));
  if (BUSY.has(k)) throw fail(409, 'Saving, one moment.');
  BUSY.add(k);
  try { return await fn(); } finally { BUSY.delete(k); }
}
let REV = 0;
const bump = () => { REV++; };

// ---------------- accept: the booking confirmed, the code in the customer's app -----------------------------------------------
async function accept(user, id) {
  pickOnly(user);
  return one(id, async () => {
    const b = await bookingOf(id), had = rowOf(b.id);
    if (!b.home) throw fail(409, `Booking #${b.id} is a service center visit, not a home pickup.`);
    if (!['pending', 'confirmed'].includes(b.f)) throw fail(409, `Booking #${b.id} is already ${b.f || 'closed'}.`);
    if (had && ['accepted', 'started', 'picked'].includes(had.st)) throw fail(409, `Booking #${b.id} is already accepted${had.by_name ? ' by ' + had.by_name : ''}.`);
    const uid = await customerOf(b);
    const code = String(crypto.randomInt(1000, 10000)), ts = ymdHis(C.now()), who = firstName(user.name) || 'Our pickup person';
    await mysql(`START TRANSACTION;\nUPDATE \`a_service_bookings\` SET status='confirmed' WHERE id=${b.id};\n` +
      'INSERT INTO a_notification (title, description, status, datetime, user_id, user_phone) VALUES (' +
      `${q('🛵 Pickup Confirmed — Booking #' + b.id)}, ${q(`Your home pickup is confirmed! ${who} from Bike Surgeon will come to pick up your bike. ` +
        `Your pickup code is ${code}. Tell this code to ${who} only when you hand over your bike.`)}, 'new', ${q(ts)}, ${q(uid)}, ${q(b.phone)});\nCOMMIT;`);
    db.run(`INSERT INTO pickups (bk, st, code, by_name, by_phone, acc_at, tries) VALUES (?, 'accepted', ?, ?, ?, ?, 0)
      ON CONFLICT(bk) DO UPDATE SET st = 'accepted', code = excluded.code, by_name = excluded.by_name, by_phone = excluded.by_phone, acc_at = excluded.acc_at,
      go_at = NULL, pick_at = NULL, lat = NULL, lng = NULL, acc = NULL, loc_at = NULL, tries = 0, lock_ms = NULL`, b.id, code, String(user.name || ''), String(user.phone || ''), ts);
    bump(); live.tick();
    return { ok: true, msg: "Accepted! The pickup code is in the customer's app." };
  });
}

// ---------------- start: on the way ------------------------------------------------------------------------------------------
async function start(user, id) {
  pickOnly(user);
  return one(id, async () => {
    const r = rowOf(id);
    if (!r || !['accepted', 'started'].includes(r.st)) throw fail(409, r && r.st === 'picked' ? 'This bike is already picked up.' : 'Accept this pickup first.');
    const b = await bookingOf(r.bk);
    if (b.f === 'cancelled' || b.f === 'converted') throw fail(409, `Booking #${b.id} is ${b.f}.`);
    if (r.st === 'accepted') { db.run("UPDATE pickups SET st = 'started', go_at = ? WHERE bk = ?", ymdHis(C.now()), r.bk); bump(); }
    return { ok: true, msg: 'On the way! Your location goes to the workshop while this page is open.' };
  });
}

// ---------------- his location, from the open pickup page ---------------------------------------------------------------------
const keep = (bk, f) => db.run('UPDATE pickups SET lat = ?, lng = ?, acc = ?, loc_at = ? WHERE bk = ?', f.lat, f.lng, f.acc, ymdHis(C.now()), bk);
async function loc(user, id, b) {
  pickOnly(user);
  const r = rowOf(id);
  if (!r || r.st !== 'started') throw fail(409, 'This pickup is not on the way.');
  const f = fixOf(b);
  if (!f) throw fail(422, 'No proper location.');
  keep(r.bk, f);
  bump();
  return { ok: true };
}

// ---------------- picked: the customer's code ---------------------------------------------------------------------------------
async function picked(user, id, b) {
  pickOnly(user);
  return one(id, async () => {
    const r = rowOf(id);
    if (!r || !['accepted', 'started'].includes(r.st)) throw fail(409, r && r.st === 'picked' ? 'This bike is already picked up.' : 'Accept this pickup first.');
    if (r.st !== 'started') throw fail(409, "Press Start first. The code works when you reach the customer's place.");
    const now = C.now().getTime();
    if (r.lock_ms && now - r.lock_ms < LOCK_MIN * 60000) throw fail(429, `Too many wrong codes. Try again after ${Math.ceil((LOCK_MIN * 60000 - (now - r.lock_ms)) / 60000)} minutes.`);
    const code = String(b.code ?? '').replace(/\D/g, '');
    if (code.length !== 4) throw fail(422, 'Type the 4-digit code the customer tells you.');
    // where he is now (the location sent with the code, else the page's last one of the last 2 minutes): the code is looked
    // at only at the customer's place
    const bk0 = await bookingOf(r.bk);
    if (bk0.pt) {
      const sent = fixOf(b);
      if (sent) { keep(r.bk, sent); bump(); }
      const f = sent || (r.lat !== null && r.lng !== null && (r.loc_at || '') >= ymdHis(new Date(now - FIX_MAX_MS)) ? { lat: r.lat, lng: r.lng, acc: r.acc } : null);
      if (!f) throw fail(409, "Your location is not here yet. Keep this page open with the phone's location (GPS) on, then press Picked up again.");
      const m = metres(f, bk0.pt);
      if (!reached(m, f.acc)) throw fail(409, `You are ${far(m)} from the customer. The code works when you reach the customer's place (within ${NEAR_M} m).`);
    }
    if (!crypto.timingSafeEqual(Buffer.from(code), Buffer.from(String(r.code || '0000').padEnd(4, '0').slice(0, 4)))) {
      const t = (r.tries || 0) + 1;
      if (t >= TRIES) db.run('UPDATE pickups SET tries = 0, lock_ms = ? WHERE bk = ?', now, r.bk);
      else db.run('UPDATE pickups SET tries = ?, lock_ms = NULL WHERE bk = ?', t, r.bk);
      throw fail(422, t >= TRIES ? `Wrong code ${TRIES} times. Try again after ${LOCK_MIN} minutes.` : `Wrong code. ${TRIES - t} more ${TRIES - t === 1 ? 'try' : 'tries'}.`);
    }
    db.run("UPDATE pickups SET st = 'picked', pick_at = ?, tries = 0, lock_ms = NULL WHERE bk = ?", ymdHis(C.now()), r.bk);
    bump();
    // the customer's app is told too (the new app reads this message for its tracker), like the pickup code at accept
    let warn = '';
    try {
      const bk = await bookingOf(r.bk), uid = await customerOf(bk), who = firstName(user.name) || firstName(r.by_name) || 'Our pickup person';
      await mysql('INSERT INTO a_notification (title, description, status, datetime, user_id, user_phone) VALUES (' +
        `${q('✅ Bike Picked Up — Booking #' + bk.id)}, ${q(`Your bike is picked up by ${who} from Bike Surgeon. It is on the way to the workshop.`)}, ` +
        `'new', ${q(ymdHis(C.now()))}, ${q(uid)}, ${q(bk.phone)});`);
    } catch (e) { warn = "Picked up, but the customer's app message could not be saved."; console.error('Pickups, picked message:', e.message); }
    return { ok: true, msg: 'Picked up! Bring the bike to the workshop.', ...(warn ? { warn } : {}) };
  });
}

// ---------------- a job card made from a booking (server/newjc.js, step 1) ----------------------------------------------------
// online-bookings.php convert: the advisor as the one who attended (only when nobody is there yet), then 'converted'; an answer
// other than '' is a warning (the job card itself is made either way)
async function convert(bkId, jc, adv) {
  const n = Math.floor(num(bkId));
  if (!(n > 0)) return '';
  if (!on()) return 'The booking stays as it is: the pickups are not switched on yet.';
  try {
    const b = await bookingOf(n);
    if (b.f === 'converted' || b.f === 'cancelled') return `Booking #${n} was already ${b.f}, so it stays as it is.`;
    const ts = ymdHis(C.now()), aid = adv ? Math.floor(num(adv.id)) : 0;
    await mysql('START TRANSACTION;\n' + (aid > 0 ? `UPDATE \`a_service_bookings\` SET attended_by=${aid}, attended_by_name=${q(String(adv.n || ''))}, ` +
      `attended_at=${q(ts)} WHERE id=${n} AND (attended_by IS NULL OR attended_by=0);\n` : '') +
      `UPDATE \`a_service_bookings\` SET status='converted' WHERE id=${n};\nCOMMIT;`);
    local();
    db.run("INSERT INTO pickups (bk, st, jc, conv_at) VALUES (?, 'none', ?, ?) ON CONFLICT(bk) DO UPDATE SET jc = excluded.jc, conv_at = excluded.conv_at", n, Math.floor(num(jc)), ts);
    bump(); live.tick();
    return '';
  } catch (e) {
    console.error('Pickups, booking converted:', e.message);
    return `The job card is made, but booking #${n} could not be marked converted (${String(e.message).replace(/^The billing database answered:\s*/, '').slice(0, 120)}).`;
  }
}

// ---------------- the pickups for the pages (no codes, no phones) -------------------------------------------------------------
function list(user) {
  local();
  const since = ymdHis(C.addDays(C.now(), -7));
  const out = {};
  for (const r of db.all("SELECT * FROM pickups WHERE st IN ('accepted', 'started') OR acc_at >= ? OR pick_at >= ? OR conv_at >= ?", since, since, since)) {
    const locked = r.lock_ms && C.now().getTime() - r.lock_ms < LOCK_MIN * 60000;
    out[r.bk] = { st: r.st, by: firstName(r.by_name), acc: r.acc_at || '', go: r.go_at || '', pick: r.pick_at || '', jc: r.jc || 0, conv: r.conv_at || '',
      ...(r.lat !== null && r.lng !== null ? { loc: { lat: r.lat, lng: r.lng, acc: r.acc, at: r.loc_at || '' } } : {}), ...(locked ? { locked: true } : {}) };
  }
  return { on: on(), rev: REV, me: { pick: !!(user && user.pick) }, list: out, now: ymdHis(C.now()), near: NEAR_M };
}

function routes(app, requireUser) {
  const wrap = fn => (req, res) => Promise.resolve().then(() => fn(req)).then(v => res.json(v), e => {
    const status = e.status && e.status < 500 ? e.status : 500;
    if (status === 500) console.error('Pickups:', e);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : String(e.message).replace(/^The billing database answered:/, 'The database answered:') });
  });
  const body = req => (req.body && typeof req.body === 'object' ? req.body : {});
  const P = (url, fn) => app.post('/api/pk' + url, requireUser, wrap(req => fn(req.user, req.params.id, body(req))));
  app.get('/api/pk', requireUser, wrap(req => list(req.user)));
  P('/:id/accept', accept);
  P('/:id/start', start);
  P('/:id/loc', loc);
  P('/:id/picked', picked);
}

module.exports = { on, flag, routes, convert, list };
