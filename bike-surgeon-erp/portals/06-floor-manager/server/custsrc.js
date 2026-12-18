// Where the customers come from (Sam 18 Dec 2026, 3:47 PM IST: "job card end mai har cutomser ka professional hai aur konsa villgae
// hai aur how do u know abhout bikesurgeon soo advsior can write all things soo we can track how customers are coming"):
//   New job card   its last card (step 3, before Finish) asks the customer's profession, village or area, and how the customer
//                  knows Bike Surgeon; all three are needed to finish. The answers of the customer's last visit (the same mobile
//                  number, else the same vehicle) are filled in, to check with the customer
//   Customer sources  Sultan and the owners: the answers counted for the dates picked (how they know us, the areas, the
//                  professions, each advisor's job cards) and the latest ones
// Kept in this panel's own table jc_cust (one row per job card); the billing is not changed.
'use strict';
const C = require('./clock');
const db = require('./db');
const live = require('./billing');

const HOW = ['Instagram', 'Facebook', 'YouTube', 'Google / Google Maps', 'Friends or family', 'Saw the shop or our board', 'Old customer', 'Bike Surgeon app', 'Other'];
const PROF = ['Student', 'Private job', 'Government job', 'Business', 'Self-employed', 'Driver / delivery', 'Farmer', 'Homemaker', 'Retired'];
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const S = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const cut = (v, n) => Array.from(S(v)).slice(0, n).join('');
const int = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? n : 0; };
const regKey = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const mobile = v => { const d = String(v ?? '').replace(/\D/g, ''); return d.length === 12 && d.startsWith('91') ? d.slice(2) : d.slice(-10); };
// "davangere  " and "DAVANGERE" count as one area: the words with a capital first letter
const nice = v => cut(v, 60).toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const isDay = s => /^\d{4}-\d\d-\d\d$/.test(String(s || '')) && !!C.parse(s);

let MADE = false;
function local() {
  if (MADE) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS jc_cust (jc INTEGER PRIMARY KEY, phone TEXT, plate TEXT, prof TEXT NOT NULL, area TEXT NOT NULL,
      how TEXT NOT NULL, how_note TEXT, by TEXT, at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS jc_cust_phone ON jc_cust (phone);
    CREATE INDEX IF NOT EXISTS jc_cust_at ON jc_cust (at);`);
  MADE = true;
}

// the three answers of the page, checked (a missing one: 422 with what to do)
function check(b) {
  const typed = nice(b && b.prof), prof = PROF.find(x => x.toLowerCase() === typed.toLowerCase()) || typed;   // a chip keeps its own words
  const area = nice(b && b.area), how = S(b && b.how), note = cut(b && b.howNote, 80);
  if (Array.from(prof).length < 2) throw fail(422, 'Write what the customer does (profession).');
  if (Array.from(area).length < 2) throw fail(422, 'Write the customer\'s village or area.');
  if (!HOW.includes(how)) throw fail(422, 'Pick how the customer knows Bike Surgeon.');
  if (how === 'Other' && Array.from(note).length < 2) throw fail(422, 'Write how the customer knows Bike Surgeon.');
  return { prof, area, how, note: how === 'Other' ? note : '' };
}
function save(jc, who, a) {
  local();
  db.run(`INSERT INTO jc_cust (jc, phone, plate, prof, area, how, how_note, by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(jc) DO UPDATE SET phone = excluded.phone, plate = excluded.plate, prof = excluded.prof, area = excluded.area, how = excluded.how,
      how_note = excluded.how_note, by = excluded.by, at = excluded.at`,
  int(jc), mobile(who.phone), regKey(who.plate), a.prof, a.area, a.how, a.note || null, cut(who.by, 60), C.stamp(C.now()));
}
const row = r => (r ? { prof: S(r.prof), area: S(r.area), how: S(r.how), howNote: S(r.how_note), at: S(r.at), jc: int(r.jc) } : null);
// for the page: this job card's answers, else the customer's last ones; the areas used most, for the suggestions
function info(jc, phone, plate) {
  local();
  const n = int(jc), ph = mobile(phone), pk = regKey(plate);
  const saved = row(db.one('SELECT * FROM jc_cust WHERE jc = ?', n));
  const last = saved ? null : row((ph.length === 10 && db.one('SELECT * FROM jc_cust WHERE phone = ? AND jc != ? ORDER BY jc DESC LIMIT 1', ph, n))
    || (pk.length >= 6 && db.one('SELECT * FROM jc_cust WHERE plate = ? AND jc != ? ORDER BY jc DESC LIMIT 1', pk, n)) || null);
  const areas = db.all('SELECT area, COUNT(*) AS n FROM jc_cust GROUP BY area ORDER BY n DESC, area LIMIT 12').map(r => S(r.area));
  return { saved, last, areas, how: HOW, prof: PROF };
}

// ---------------- Customer sources (Sultan and the owners) -------------------------------------------------------------------------
const plain = u => !!u && !u.mech && !u.pp && !u.pick && !u.fu && !u.idle;
const may = u => plain(u) && ['owner', 'service_manager'].includes(u.role);
function rangeOf(q) {
  const today = C.ymd(C.now()), t = C.parse(today), r = S(q && q.range) || 'this_month';
  const ymd = d => C.ymd(d), first = (y, m) => ymd(new Date(y, m, 1)), lastDay = (y, m) => ymd(new Date(y, m + 1, 0));
  const y = t.getFullYear(), m = t.getMonth();
  if (r === 'today') return { range: r, from: today, to: today };
  if (r === 'last_month') return { range: r, from: first(y, m - 1), to: lastDay(y, m - 1) };
  if (r === 'last_3') return { range: r, from: first(y, m - 2), to: today };
  if (r === 'all') return { range: r, from: '2000-01-01', to: today };
  if (r === 'custom') {
    const from = S(q.from), to = S(q.to);
    if (!isDay(from) || !isDay(to) || from > to) throw fail(422, 'Pick the From and To dates.');
    return { range: r, from, to };
  }
  return { range: 'this_month', from: first(y, m), to: today };
}
function report(user, q) {
  if (!may(user)) throw fail(403, 'Customer sources are for Sultan and the owners.');
  local();
  const R = rangeOf(q || {});
  const rows = db.all('SELECT * FROM jc_cust WHERE substr(at, 1, 10) BETWEEN ? AND ? ORDER BY jc DESC', R.from, R.to);
  const v = live.view(), cards = new Map(((v && v.cards) || []).map(c => [c.id, c]));
  const count = key => {
    const m = new Map();
    for (const r of rows) { const k = key(r); if (k) m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n || a.k.localeCompare(b.k));
  };
  const how = count(r => S(r.how)), byHow = new Map(how.map(x => [x.k, x]));
  for (const h of HOW) if (!byHow.has(h)) how.push({ k: h, n: 0 });
  // what was written for Other
  const others = count(r => (S(r.how) === 'Other' ? nice(r.how_note) : '')).slice(0, 20);
  return {
    range: R, total: rows.length, since: S((db.one('SELECT MIN(at) AS a FROM jc_cust') || {}).a).slice(0, 10),
    how, others, areas: count(r => S(r.area)).slice(0, 30), profs: count(r => S(r.prof)).slice(0, 30), advs: count(r => S(r.by)),
    latest: rows.slice(0, 100).map(r => { const c = cards.get(int(r.jc)); return { jc: int(r.jc), at: S(r.at), p: S((c && c.p) || r.plate), n: S(c && c.n), bike: c ? [c.mk, c.mo].filter(Boolean).join(' ') : '',
      prof: S(r.prof), area: S(r.area), how: S(r.how), howNote: S(r.how_note), by: S(r.by) }; }),
  };
}

function routes(app, requireUser, canMake) {
  const wrap = fn => (req, res) => Promise.resolve().then(() => fn(req)).then(v => { res.setHeader('Cache-Control', 'no-store'); res.json(v); }, e => {
    const status = e.status && e.status < 600 ? e.status : 500;
    if (status === 500) console.error('Customer sources:', e);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : e.message });
  });
  app.get('/api/newjc-cust', requireUser, wrap(req => {
    if (!canMake(req.user)) throw fail(403, 'New job cards are made by the service advisors.');
    const q = req.query || {};
    return info(q.jc, q.phone, q.plate);
  }));
  app.get('/api/cs', requireUser, wrap(req => report(req.user, req.query || {})));
  app.get('/api/cs/on', requireUser, wrap(req => ({ on: may(req.user) })));
}

module.exports = { routes, check, save, info, HOW, PROF };
