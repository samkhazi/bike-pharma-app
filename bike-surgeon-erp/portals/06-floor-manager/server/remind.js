// Reminder calls (Sam 18 Dec 2026, 3:47 PM IST: "हर एक तीनों एडवाइज़र के पोर्टल में उनका जो उन्होंने गाड़ी कराई है तो उनका
// 2500 किलोमीटर के बाद सर्विस कॉल दिखेगा उनको ... ओल्ड डेटा भी"): each advisor calls the customers of the bikes they made the
// job card of, once the bike has run 2500 km after that service. Worked out here from the billing's job cards (server/billing.js
// reads them every few seconds), so every old job card counts too:
//   the bike     its latest job card (the number in any spelling); a newer job card of the bike ends the call (the bike came)
//   due          that job card COMPLETED: its completed day (else the day it was made) + the days to run 2500 km at its daily
//                running (daily_km_avg), at least 5 and at most 120 days; no daily running: 25 km a day (the job cards' middle),
//                100 days
//   whose call   the job card's advisor (created_by); Sultan and the owners see every advisor's, also of the ones who left
//   the old app  what was saved in the service app for the same job card (next_service_reminders: closed, RNR / NA with the next
//                call day, BOOKED) is kept, so a customer already called is not called again
// The calls are this panel's own tables (rc_st: where each job card's call stands, rc_call: every call); the billing is only read.
'use strict';
const C = require('./clock');
const db = require('./db');
const live = require('./billing');

const KM = 2500, DAY_KM = 25, MIN_D = 5, MAX_D = 120, BK_WAIT = 3, SOON = 7;
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const S = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const cut = (v, n) => Array.from(S(v)).slice(0, n).join('');
const int = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? n : 0; };
const regKey = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const isDay = s => /^\d{4}-\d\d-\d\d$/.test(String(s || '')) && !!C.parse(s);
const plus = (day, n) => C.ymd(C.addDays(C.parse(day), n));
// the days a bike takes to run 2500 km at its daily running (none given: 25 km a day)
const daysFor = kmd => (kmd > 0 ? Math.min(MAX_D, Math.max(MIN_D, Math.ceil(KM / kmd))) : Math.round(KM / DAY_KM));

// what the customer said: [label, where the call goes]
const RES = {
  booked: ['Booked: comes on a day', 'booked'],
  later: ['Call later (a day)', 'again'],
  rnr: ['No answer', 'again'],
  off: ['Switched off / not reachable', 'again'],
  no: ['Not interested', 'closed'],
  sold: ['Sold the bike / wrong number', 'closed'],
};
const OLD = { RNR: 'No answer', NA: 'Not reachable', CONNECTED: 'Spoke to the customer', BOOKED: 'Booked', NOT_INTERESTED: 'Not interested', PENDING: '' };

let MADE = false;
function local() {
  if (MADE) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS rc_st (jc INTEGER PRIMARY KEY, st TEXT NOT NULL DEFAULT '', day TEXT, tries INTEGER NOT NULL DEFAULT 0,
      last_at TEXT, last_res TEXT, last_by TEXT, note TEXT);
    CREATE TABLE IF NOT EXISTS rc_call (id INTEGER PRIMARY KEY, jc INTEGER NOT NULL, adv INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL, by TEXT,
      res TEXT NOT NULL, day TEXT, note TEXT);
    CREATE INDEX IF NOT EXISTS rc_call_jc ON rc_call (jc);`);
  MADE = true;
}

// ---------------- who --------------------------------------------------------------------------------------------------------
const plain = u => !!u && !u.mech && !u.pp && !u.pick && !u.fu && !u.idle;
const can = u => plain(u) && ['owner', 'service_manager', 'service_advisor'].includes(u.role);
const all = u => plain(u) && ['owner', 'service_manager'].includes(u.role);
const who = u => cut(u && u.name, 60) || 'Staff';

// ---------------- the list ---------------------------------------------------------------------------------------------------
let CACHE = { key: '', list: [], by: new Map() }, LREV = 0;
function stateOf(s, o, today) {
  if (s) {
    const r = { st: S(s.st), day: S(s.day), tries: int(s.tries), last: s.last_at ? { at: S(s.last_at), res: S(s.last_res), lbl: (RES[s.last_res] || [S(s.last_res)])[0], by: S(s.last_by), note: S(s.note) } : null };
    if (r.st === 'booked' && isDay(r.day) && plus(r.day, BK_WAIT) < today) return { ...r, st: '', missed: r.day };   // booked, did not come
    if (r.st === 'again' && (!isDay(r.day) || r.day <= today)) return { ...r, st: '' };
    return r;
  }
  if (o) {
    const ost = S(o.st).toUpperCase(), tries = int(o.n), at = S(o.lat).slice(0, 16), ncd = S(o.ncd).slice(0, 10), bat = S(o.bat).slice(0, 10);
    const last = at || tries ? { at, res: 'old', lbl: OLD[ost] ?? ost, by: 'Service app', note: S(o.rm) } : null;
    if (int(o.bk) === 1) return { st: 'closed', day: '', tries, last, old: true };
    if (ost === 'BOOKED' && isDay(bat)) return plus(bat, BK_WAIT) >= today ? { st: 'booked', day: plus(bat, BK_WAIT), tries, last, old: true } : { st: '', day: '', tries, last, missed: bat, old: true };
    if ((ost === 'RNR' || ost === 'NA') && isDay(ncd) && ncd > today) return { st: 'again', day: ncd, tries, last, old: true };
    return { st: '', day: '', tries, last, old: true };
  }
  return { st: '', day: '', tries: 0, last: null };
}
function build() {
  const v = live.view();
  if (!v || !v.cards) throw fail(409, 'The Service floor is still reading the billing. Try again in a minute.');
  const today = C.ymd(C.now()), key = `${v.at}.${LREV}.${today}`;
  if (CACHE.key === key) return CACHE;
  local();
  // the latest job card of each bike
  const last = new Map();
  for (const c of v.cards) { const k = regKey(c.p); if (k.length < 6) continue; const b = last.get(k); if (!b || c.id > b.id) last.set(k, c); }
  const st = new Map(db.all('SELECT * FROM rc_st').map(r => [int(r.jc), r]));
  const advs = new Map((v.advisors || []).map(a => [a.id, a]));
  const list = [], by = new Map();
  for (const c of last.values()) {
    if (c.tab !== 'c' || /STREAM/.test(c.st)) continue;   // completed only (a paused job is still in the shop)
    const from = isDay(S(c.done).slice(0, 10)) ? S(c.done).slice(0, 10) : isDay(S(c.at).slice(0, 10)) ? S(c.at).slice(0, 10) : '';
    if (!from) continue;
    const kmd = int(c.kmd), days = daysFor(kmd), a = advs.get(c.bid);
    const x = { jc: c.id, p: c.p, n: c.n, ph: c.ph, bike: [c.mk, c.mo].filter(Boolean).join(' '), km: int(String(c.km).replace(/\D/g, '')), kmd, from, days,
      due: plus(from, days), adv: c.bid, advN: (a && a.n) || c.by || '', advOn: a ? a.active !== false : false,
      ...stateOf(st.get(c.id), v.remOld && v.remOld.get(c.id), today) };
    list.push(x); by.set(x.jc, x);
  }
  CACHE = { key, list, by, today };
  return CACHE;
}
// the group of a call today: call (due now), again (a later day), booked, soon (due in the next 7 days), closed, '' (later)
function groupOf(x, today) {
  if (x.st === 'closed') return 'closed';
  if (x.st === 'booked') return 'booked';
  if (x.st === 'again') return 'again';
  if (x.due <= today) return 'call';
  return x.due <= plus(today, SOON) ? 'soon' : '';
}
function scope(user, adv) {
  if (!can(user)) throw fail(403, 'The reminder calls are for the advisors, Sultan and the owners.');
  if (all(user)) return { all: true, me: null, adv: int(adv) };
  const me = live.advisorOf(user);
  return { all: false, me, adv: me ? me.id : -1 };
}
const mineOf = (sc, x) => (sc.adv ? x.adv === sc.adv : sc.all);
const out = x => ({ jc: x.jc, p: x.p, n: x.n, ph: x.ph, bike: x.bike, km: x.km, kmd: x.kmd, from: x.from, due: x.due, days: x.days, adv: x.adv, advN: x.advN,
  st: x.st, day: x.day, tries: x.tries, last: x.last, missed: x.missed || '', old: !!x.old });
const CAP = { call: 600, again: 300, booked: 300, soon: 300, closed: 200 };
function page(user, q) {
  const sc = scope(user, q && q.adv), { list, today } = build();
  const G = { call: [], again: [], booked: [], soon: [], closed: [] }, per = new Map();
  let callAll = 0;
  for (const x of list) {
    const g = groupOf(x, today);
    if (g === 'call' && all(user)) { const p = per.get(x.adv) || 0; per.set(x.adv, p + 1); callAll++; }
    if (!g || !mineOf(sc, x)) continue;
    G[g].push(x);
  }
  // booked but did not come first, then the newest due; the others by their day
  G.call.sort((a, b) => (b.missed ? 1 : 0) - (a.missed ? 1 : 0) || b.due.localeCompare(a.due) || b.jc - a.jc);
  G.again.sort((a, b) => a.day.localeCompare(b.day) || a.jc - b.jc);
  G.booked.sort((a, b) => a.day.localeCompare(b.day) || a.jc - b.jc);
  G.soon.sort((a, b) => a.due.localeCompare(b.due) || a.jc - b.jc);
  G.closed.sort((a, b) => String(b.last && b.last.at).localeCompare(String(a.last && a.last.at)) || b.jc - a.jc);
  const counts = {}, lists = {};
  for (const k of Object.keys(G)) { counts[k] = G[k].length; lists[k] = G[k].slice(0, CAP[k]).map(out); }
  // a search: every bike of this scope with a reminder (any state, also not due yet), by its number, mobile or name
  const s = S(q && q.q).slice(0, 40), sk = regKey(s), sd = s.replace(/\D/g, ''), sn = s.toLowerCase().replace(/[^a-z ]/g, '').trim();
  let hits = null;
  if (sk.length >= 3) {
    hits = list.filter(x => mineOf(sc, x) && (regKey(x.p).includes(sk) || (sd.length >= 4 && String(x.ph).replace(/\D/g, '').includes(sd)) || (sn.length >= 3 && x.n.toLowerCase().includes(sn))))
      .sort((a, b) => b.jc - a.jc).slice(0, 50).map(x => ({ ...out(x), g: groupOf(x, today) }));
  }
  const v = live.view(), advs = all(user) ? (v.advisors || []).map(a => ({ id: a.id, n: a.n, on: a.active !== false, call: per.get(a.id) || 0 })).filter(a => a.on || a.call)
    .sort((a, b) => (b.on ? 1 : 0) - (a.on ? 1 : 0) || b.call - a.call || a.n.localeCompare(b.n)) : [];
  return { today, km: KM, dayKm: DAY_KM, all: sc.all, me: sc.me, adv: sc.adv > 0 ? sc.adv : 0, linked: sc.all || !!sc.me, advs, callAll, counts, ...lists, q: s, hits,
    res: Object.entries(RES).map(([k, [l]]) => ({ k, l })) };
}
// the menu's number and the Today page's: the calls due now (this advisor's, or every advisor's)
function count(user) {
  if (!can(user)) return null;
  const sc = scope(user), { list, today } = build();
  let n = 0;
  for (const x of list) if (mineOf(sc, x) && groupOf(x, today) === 'call') n++;
  return { call: n, linked: sc.all || !!sc.me };
}
function kpi(user, me) {
  if (!live.view() || !live.view().cards) return null;
  const { list, today } = build();
  let mine = 0, every = 0;
  for (const x of list) if (groupOf(x, today) === 'call') { every++; if (me && x.adv === me.id) mine++; }
  return { mine, all: every };
}
function hist(user, id) {
  const sc = scope(user), x = build().by.get(int(id));
  if (!x || !mineOf(sc, x)) throw fail(404, 'This bike has no reminder call now.');
  local();
  // the old service app's last call shows too, also after a new call was saved here
  const v = live.view(), o = v && v.remOld && v.remOld.get(x.jc), old = o ? stateOf(null, o, C.ymd(C.now())).last : null;
  return { jc: x.jc, calls: db.all('SELECT at, by, res, day, note FROM rc_call WHERE jc = ? ORDER BY id DESC LIMIT 50', x.jc)
    .map(r => ({ at: S(r.at), by: S(r.by), res: S(r.res), lbl: (RES[r.res] || [S(r.res)])[0], day: S(r.day), note: S(r.note) })), old };
}
function save(user, id, b) {
  const sc = scope(user), today = C.ymd(C.now()), x = build().by.get(int(id));
  if (!x) throw fail(404, 'This bike has no reminder call now: a newer job card was made, or the job card is not completed.');
  if (!mineOf(sc, x) && !sc.all) throw fail(403, `This is ${x.advN || 'another advisor'}'s customer.`);
  const res = S(b && b.res);
  if (!RES[res]) throw fail(422, 'Pick what the customer said.');
  let day = S(b && b.day).slice(0, 10);
  if (res === 'booked' || res === 'later') {
    if (!isDay(day) || day < today) throw fail(422, res === 'booked' ? 'Pick the day the customer comes.' : 'Pick the day to call again.');
    if (day > plus(today, MAX_D)) throw fail(422, 'Pick a day in the next 4 months.');
  } else day = RES[res][1] === 'again' ? plus(today, 1) : '';
  const note = cut(b && b.note, 300), at = C.stamp(C.now()), by = who(user), st = RES[res][1];
  local();
  db.tx(() => {
    db.run('INSERT INTO rc_call (jc, adv, at, by, res, day, note) VALUES (?, ?, ?, ?, ?, ?, ?)', x.jc, x.adv || 0, at, by, res, day || null, note || null);
    db.run(`INSERT INTO rc_st (jc, st, day, tries, last_at, last_res, last_by, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(jc) DO UPDATE SET st = excluded.st, day = excluded.day, tries = excluded.tries, last_at = excluded.last_at, last_res = excluded.last_res,
        last_by = excluded.last_by, note = excluded.note`, x.jc, st, day || null, (x.tries || 0) + 1, at, res, by, note || null);
  });
  LREV++;
  const d = day ? `${int(day.slice(8, 10))} ${C.MONTHS[int(day.slice(5, 7)) - 1].slice(0, 3)}` : '';
  return { ok: true, msg: st === 'booked' ? `${x.p}: booked for ${d}.` : st === 'again' ? `${x.p}: call again on ${d}.` : `${x.p}: closed (${RES[res][0].toLowerCase()}).` };
}

function routes(app, requireUser) {
  const wrap = fn => (req, res) => Promise.resolve().then(() => fn(req)).then(v => { res.setHeader('Cache-Control', 'no-store'); res.json(v); }, e => {
    const status = e.status && e.status < 600 ? e.status : 500;
    if (status === 500) console.error('Reminder calls:', e);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : e.message });
  });
  app.get('/api/rc', requireUser, wrap(req => page(req.user, req.query || {})));
  app.get('/api/rc/n', requireUser, wrap(req => count(req.user) || { call: 0, off: true }));
  app.get('/api/rc/:jc', requireUser, wrap(req => hist(req.user, req.params.jc)));
  app.post('/api/rc/:jc', requireUser, wrap(req => save(req.user, req.params.jc, req.body && typeof req.body === 'object' ? req.body : {})));
}

module.exports = { routes, kpi, count, daysFor, KM, _: { build, groupOf, stateOf } };
