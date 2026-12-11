// The bike check, 3 times (Sam, 5 Dec 2026 10:15 IST; Figma "Inspection (5 Dec)", his OK 11:13 IST). The same 23 parts
// (newjc.js POINTS, front tyre first) are checked:
//   1 Arrival     the service advisor, in New job card (step 2): Done, Work now, Later (a date), Next service; a note and a
//                 photo of a part
//   2 After work  the mechanic manager, after Work done: OK, or Not OK with the reason
//   3 Final       the service advisor, after Service complete: OK, or Not OK with the reason, and the test ride
// Sam, 8 Dec 2026 6:02 PM IST ("not to remove, but without that also the job card can be complete ... not need to make the
// mandatory"): the 3 checks are OPTIONAL. Saving the job card (newjc.js), Service complete (mech.js) and Complete job card
// (wf.js) never wait for them, and a check opens without the one before it being 23 of 23. Complete job card still keeps them
// with the job card in the admin panel (wf_jc.insp); the service report PDF shows only the 3 bike pictures, not the checks.
// Only the job cards made after 5 Dec's update have them (the job card numbers after the setting insp_from, written once at the
// first start); New job card shows check 1 on them, the older ones keep the old list (and cannot get the checks). A check stays
// open until the next one starts (check 3 until the job card is completed). The old apps keep working: after every mark each
// checked part's latest result goes into the job card's checkpoint_status as before (Done / Work now / Later / Next service):
// OK after the work = Done, Not OK = Next service, a Later keeps its date; the parts no check has marked keep what is there.
// This panel's own tables: insp_pt (one part of one check), insp_r (a check: when it got 23 of 23, the test ride), insp_ph
// (a photo of a part). INSP=0 in the .env switches it off.
'use strict';
const C = require('./clock');
const db = require('./db');
const live = require('./billing');
const flow = require('./flow');

const env = k => String(process.env[k] || '').trim();
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const int = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? n : 0; };
const clean = (v, n) => Array.from(String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, n).join('');
// the 23 parts: newjc.js POINTS (read when needed: newjc.js reads this file too)
const NJ = () => require('./newjc');
const N = 23;
const R1 = ['done', 'in_service', 'scheduled', 'not_approved'];
const R23 = ['ok', 'not_ok'];
const NAME = { 1: 'Check 1 (arrival)', 2: 'Check 2 (after work)', 3: 'Check 3 (final)' };
const on = () => env('INSP') !== '0' && live.on();
const jcLogin = () => !!(env('JC_DB_USER') && env('JC_DB_PASS'));

// ---------------- who --------------------------------------------------------------------------------------------------------
const plain = u => !!u && !u.mech && !u.pp && !u.pick && !u.fu;
const isAdv = u => plain(u) && ['owner', 'service_manager', 'service_advisor'].includes(u.role);
const isMM = u => !!u && (u.role === 'owner' || u.mech === true);
// Sam 11 Dec 11:35 AM IST: the advisors do check 2 (after work) too; checks 1 and 3 stay the advisors' (the owners do all)
const canRound = (u, r) => (r === 2 ? isMM(u) || isAdv(u) : isAdv(u));
const who = u => clean(u && u.name, 60) || 'Staff';

// ---------------- this panel's tables ------------------------------------------------------------------------------------------
let MADE = false;
function local() {
  if (MADE) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS insp_pt (jc INTEGER NOT NULL, r INTEGER NOT NULL, pt INTEGER NOT NULL, st TEXT NOT NULL, note TEXT, date TEXT, by TEXT, at TEXT NOT NULL, PRIMARY KEY (jc, r, pt));
    CREATE TABLE IF NOT EXISTS insp_r (jc INTEGER NOT NULL, r INTEGER NOT NULL, done_at TEXT, done_by TEXT, who TEXT, ride_at TEXT, ride_by TEXT, PRIMARY KEY (jc, r));
    CREATE TABLE IF NOT EXISTS insp_ph (jc INTEGER NOT NULL, r INTEGER NOT NULL, pt INTEGER NOT NULL, data BLOB NOT NULL, at TEXT NOT NULL, by TEXT, PRIMARY KEY (jc, r, pt));`);
  MADE = true;
}
// the job cards after this number need the 3 checks (the newest job card when this update first started)
const fromId = () => int(db.setting('insp_from', '0'));
function setFrom() {
  if (fromId() > 0) return true;
  const v = live.view();
  if (!v || !Array.isArray(v.cards) || !v.cards.length) return false;
  const max = v.cards.reduce((m, c) => Math.max(m, int(c.id)), 0);
  if (!(max > 0)) return false;
  db.run("INSERT INTO settings (key, value) VALUES ('insp_from', ?) ON CONFLICT(key) DO NOTHING", String(max));
  console.log(`Bike check: the job cards after #${fromId()} need the 3 checks.`);
  return true;
}
const applies = n => on() && fromId() > 0 && int(n) > fromId();

// ---------------- reading ------------------------------------------------------------------------------------------------------
function rowsOf(jc) {
  local();
  const pts = db.all('SELECT r, pt, st, note, date, by, at FROM insp_pt WHERE jc = ?', jc), rs = db.all('SELECT * FROM insp_r WHERE jc = ?', jc);
  const ph = db.all('SELECT r, pt, at FROM insp_ph WHERE jc = ?', jc), out = {};
  for (const r of [1, 2, 3]) {
    const p = Array(N).fill(null);
    for (const x of pts) if (x.r === r && x.pt >= 0 && x.pt < N) p[x.pt] = { st: String(x.st), note: x.note || '', date: x.date || '', by: x.by || '', at: x.at || '' };
    const m = rs.find(x => x.r === r) || {};
    out[r] = { pts: p, n: p.filter(Boolean).length, done: m.done_at ? { at: m.done_at, by: m.done_by || '', who: m.who || '' } : null,
      ride: m.ride_at ? { at: m.ride_at, by: m.ride_by || '' } : null, ph: Object.fromEntries(ph.filter(x => x.r === r).map(x => [x.pt, x.at])) };
  }
  return out;
}
const cardOf = jc => { const v = live.view(); return v && Array.isArray(v.cards) ? v.cards.find(c => c.id === jc) || null : null; };
// Complete job card (the admin panel's wf_jc, written by wf.js)
function doneOf(jc) {
  try {
    const d = require('./wf')._.tbl('wf_jc');
    const r = d ? d.prepare('SELECT done_at, done_by FROM wf_jc WHERE jc = ? AND done_at IS NOT NULL').get(jc) : null;
    return r ? { at: String(r.done_at).slice(0, 16), by: String(r.done_by || '') } : null;
  } catch { return null; }
}
// when each check is open (and why not): 1 until check 2 starts, 2 from Work done until check 3 starts, 3 from Service complete
// until the job card is completed (Sam 8 Dec: none waits for the check before it)
function windows(jc, R, c) {
  const fl = c ? flow.stateOf(c.id, c.ms, c.done) : null;
  const wd = !!(fl && fl.wd) || !!(c && c.ms === 'c'), sc = !!(fl && fl.sc) || !!(c && c.ms === 'c');
  const done = doneOf(jc), no = c && c.tab === 'n';
  const why = { 1: '', 2: '', 3: '' };
  if (done) why[1] = why[2] = why[3] = 'The job card is completed: the checks are kept as they are.';
  else if (no) why[1] = why[2] = why[3] = 'The customer did not approve this job card.';
  else {
    if (R[2].n) why[1] = 'Check 2 has started: check 1 is kept as it was.';
    if (!wd) why[2] = 'Opens after Work done.';
    else if (R[3].n) why[2] = 'Check 3 has started: check 2 is kept as it was.';
    if (!sc) why[3] = 'Opens after Service complete.';
  }
  return { open: { 1: !why[1], 2: !why[2], 3: !why[3] }, why, wd, sc, done };
}
function view(user, id) {
  const jc = int(id);
  if (!(jc > 0)) throw fail(400, 'Job card number is not right.');
  const R = rowsOf(jc), c = cardOf(jc), w = windows(jc, R, c), ap = applies(jc);
  const off = !on() ? 'The bike check is switched off.' : !ap ? 'This job card was made before the 3 bike checks: they are not needed on it.' : '';
  // scCan: Service complete is the advisors' (Sam 8 Dec 6:45 PM IST), not the mechanic manager's
  return { jc, on: on(), applies: ap, today: C.ymd(C.now()), done: w.done, wd: w.wd, sc: w.sc, scCan: isAdv(user),
    card: c ? { p: c.p || '', mk: c.mk || '', mo: c.mo || '', mech: c.mech || '', adv: c.by || '', ms: c.ms || '', tab: c.tab || '' } : null,
    rounds: [1, 2, 3].map(r => ({ r, pts: R[r].pts, n: R[r].n, done: R[r].done, ride: R[r].ride, ph: R[r].ph, open: !off && w.open[r], why: off || w.why[r], can: canRound(user, r) })) };
}
// how far each check is (shown beside Service complete and Complete job card; nothing waits for it since 8 Dec)
function need(jc) { const R = rowsOf(int(jc)); return { applies: applies(jc), n1: R[1].n, n2: R[2].n, n3: R[3].n, ride: R[3].ride, N }; }
// check 1 as the billing keeps it: { 'Front Tyre': { status, date } } (newjc.js services)
function points1(jc) {
  const R = rowsOf(int(jc)), P = NJ().POINTS, out = {};
  P.forEach((l, i) => { const p = R[1].pts[i]; out[l] = p ? { status: p.st, date: p.st === 'scheduled' && p.date ? p.date : null } : { status: 'not_checked', date: null }; });
  return out;
}
// the 3 checks for the admin panel (wf_jc.insp, the service report): [status, note, date] of each part
function snapshot(jc) {
  const R = rowsOf(int(jc));
  return JSON.stringify({ v: 1, r: [1, 2, 3].map(r => ({ r, at: R[r].done ? R[r].done.at : '', by: R[r].done ? R[r].done.by : '', who: R[r].done ? R[r].done.who : '',
    ride: r === 3 && R[3].ride ? R[3].ride.at : '', p: R[r].pts.map(p => (p ? [p.st, p.note, p.date] : null)) })) });
}

// ---------------- the old apps: the latest result in checkpoint_status -------------------------------------------------------
// each part's latest result (check 3, else 2, else 1); a part no check has marked keeps what the job card has (Sam 8 Dec: the
// checks are optional, so a check can stop at any part)
function latest(R, i) {
  const a = R[1].pts[i], l = R[3].pts[i] || R[2].pts[i];
  if (!a && !l) return null;
  let st = a ? a.st : 'not_checked';
  if (l) st = l.st === 'ok' ? (a && ['scheduled', 'not_approved'].includes(a.st) ? a.st : 'done') : (a && a.st === 'scheduled' ? 'scheduled' : 'not_approved');
  return { status: st, date: st === 'scheduled' && a && a.date ? a.date : null };
}
async function mirror(jc) {
  if (!jcLogin()) return;
  const R = rowsOf(jc);
  if (!R[1].n && !R[2].n && !R[3].n) return;
  const { db: J } = NJ();
  await J.ready();
  const [x] = await J.rows(`SELECT ${J.J({ cp: 'checkpoint_status' })} FROM \`job_card\` WHERE id = ${jc};`);
  if (!x) return;
  let map = {};
  try { const d = JSON.parse(x.cp || 'null'); if (d && typeof d === 'object') map = Array.isArray(d) ? {} : d; } catch { map = {}; }
  const R2 = rowsOf(jc);   // read again: a mark saved while the job card was read
  NJ().POINTS.forEach((label, i) => { const v = latest(R2, i); if (v) map[label] = v; });
  await J.mysql(`UPDATE \`job_card\` SET checkpoint_status = ${J.q(require('./mech')._.phpJson(map))} WHERE id = ${jc};`);
}
// one at a time per job card; marks made meanwhile are written by one more run, with the checks as they are then
const MIRROR = new Map();
function mirrorLater(jc) {
  const m = MIRROR.get(jc);
  if (m) { m.again = true; return; }
  const st = { again: false };
  MIRROR.set(jc, st);
  (async () => {
    try { do { st.again = false; await mirror(jc).catch(e => console.error('Bike check, checkpoint_status of #' + jc + ':', e.message)); } while (st.again); }
    finally { MIRROR.delete(jc); }
  })();
}

// ---------------- saving -------------------------------------------------------------------------------------------------------
function open(user, id, r0) {
  if (!on()) throw fail(409, 'The bike check is switched off on this server.');
  const jc = int(id), r = int(r0);
  if (!(jc > 0)) throw fail(400, 'Job card number is not right.');
  if (![1, 2, 3].includes(r)) throw fail(404, 'No such check.');
  if (!canRound(user, r)) throw fail(403, r === 2 ? 'Check 2 is done by the mechanic manager or the advisors.' : `${NAME[r]} is done by the service advisors.`);
  if (!applies(jc)) throw fail(409, fromId() > 0 ? 'This job card was made before the 3 bike checks: they are not needed on it.' : 'The bike check starts in a few seconds. Try again.');
  const R = rowsOf(jc), w = windows(jc, R, cardOf(jc));
  if (!w.open[r]) throw fail(409, w.why[r]);
  return { jc, r, R };
}
function roundDone(jc, r, by, name) {
  const n = db.one('SELECT COUNT(*) AS n FROM insp_pt WHERE jc = ? AND r = ?', jc, r).n;
  if (n < N) return false;
  db.run(`INSERT INTO insp_r (jc, r, done_at, done_by, who) VALUES (?, ?, ?, ?, ?) ON CONFLICT(jc, r) DO UPDATE SET done_at = COALESCE(insp_r.done_at, excluded.done_at),
    done_by = COALESCE(insp_r.done_by, excluded.done_by), who = COALESCE(insp_r.who, excluded.who)`, jc, r, C.stamp(C.now()), by, name);
  return true;
}
function put(user, id, r0, b) {
  const { jc, r } = open(user, id, r0);
  const pt = int(b.pt), st = String(b.st || '');
  if (!(pt >= 0 && pt < N) || String(b.pt ?? '') === '') throw fail(422, 'Pick the part.');
  if (!(r === 1 ? R1 : R23).includes(st)) throw fail(422, 'Pick how the part is.');
  const note = clean(b.note, 300);
  let date = null;
  if (r === 1 && st === 'scheduled') {
    date = String(b.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw fail(422, 'Pick the date for Later.');
    if (date < C.ymd(C.now())) throw fail(422, 'The date for Later is already past.');
  }
  if (r > 1 && st === 'not_ok' && !note) throw fail(422, 'Write the reason for Not OK.');
  const by = who(user), c = cardOf(jc);
  db.run(`INSERT INTO insp_pt (jc, r, pt, st, note, date, by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(jc, r, pt) DO UPDATE SET st = excluded.st,
    note = excluded.note, date = excluded.date, by = excluded.by, at = excluded.at`, jc, r, pt, st, note || null, date, by, C.stamp(C.now()));
  roundDone(jc, r, by, r === 2 ? clean(c && c.mech, 60) || by : by);
  mirrorLater(jc);
  return view(user, jc);
}
// a photo of a part (the page makes it a small JPEG first)
function photo(user, id, r0, pt0, b) {
  const { jc, r } = open(user, id, r0), pt = int(pt0);
  if (!(pt >= 0 && pt < N)) throw fail(422, 'Pick the part.');
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=\r\n]+)$/.exec(String(b.data || ''));
  if (!m) throw fail(422, 'The photo did not come as a JPEG picture. Take it again.');
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 800 || buf.length > 900000 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) throw fail(422, 'The photo could not be read. Take it again.');
  db.run('INSERT INTO insp_ph (jc, r, pt, data, at, by) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(jc, r, pt) DO UPDATE SET data = excluded.data, at = excluded.at, by = excluded.by',
    jc, r, pt, buf, C.stamp(C.now()), who(user));
  return view(user, jc);
}
function photoGet(id, r, pt) { local(); const x = db.one('SELECT data FROM insp_ph WHERE jc = ? AND r = ? AND pt = ?', int(id), int(r), int(pt)); return x ? Buffer.from(x.data) : null; }
function photoDel(user, id, r0, pt0) { const { jc, r } = open(user, id, r0); db.run('DELETE FROM insp_ph WHERE jc = ? AND r = ? AND pt = ?', jc, r, int(pt0)); return view(user, jc); }
// the test ride (check 3)
function ride(user, id, b) {
  const { jc } = open(user, id, 3), t = b && b.on ? C.stamp(C.now()) : null;
  db.run('INSERT INTO insp_r (jc, r, ride_at, ride_by) VALUES (?, 3, ?, ?) ON CONFLICT(jc, r) DO UPDATE SET ride_at = excluded.ride_at, ride_by = excluded.ride_by', jc, t, t ? who(user) : null);
  return view(user, jc);
}

// ---------------- the routes (before the panel's "read only" rule) ---------------------------------------------------------------
function routes(app, requireUser) {
  const wrap = fn => (req, res) => Promise.resolve().then(() => fn(req)).then(v => res.json(v), e => {
    const status = e.status && e.status < 500 ? e.status : 500;
    if (status === 500) console.error('Bike check:', e);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : e.message });
  });
  const body = req => (req.body && typeof req.body === 'object' ? req.body : {});
  const look = u => { if (u.pick || u.fu) throw fail(403, 'Not for this login.'); };
  app.get('/api/insp/:jc', requireUser, wrap(req => { look(req.user); return view(req.user, req.params.jc); }));
  app.post('/api/insp/:jc/:r/pt', requireUser, wrap(req => put(req.user, req.params.jc, req.params.r, body(req))));
  app.post('/api/insp/:jc/3/ride', requireUser, wrap(req => ride(req.user, req.params.jc, body(req))));
  app.post('/api/insp/:jc/:r/photo/:pt', requireUser, wrap(req => photo(req.user, req.params.jc, req.params.r, req.params.pt, body(req))));
  app.post('/api/insp/:jc/:r/photo/:pt/delete', requireUser, wrap(req => photoDel(req.user, req.params.jc, req.params.r, req.params.pt)));
  app.get('/api/insp/:jc/:r/photo/:pt', requireUser, (req, res) => {
    if (req.user.pick || req.user.fu) return res.status(403).json({ error: 'Not for this login.' });
    const x = photoGet(req.params.jc, req.params.r, req.params.pt);
    if (!x) return res.status(404).json({ error: 'No photo.' });
    res.setHeader('Content-Type', 'image/jpeg'); res.setHeader('Cache-Control', 'private, max-age=86400'); res.end(x);
  });
}
// the first start: the newest job card of the billing (read a few seconds after the start) is the last one without the checks
function start() {
  const t = setInterval(() => { try { if (!on() || setFrom()) clearInterval(t); } catch (e) { console.error('Bike check start:', e.message); } }, 5000);
  return [t];
}

module.exports = { on, applies, need, points1, snapshot, mirror, routes, start, view, N, _: { rowsOf, windows, fromId, setFrom, local } };
