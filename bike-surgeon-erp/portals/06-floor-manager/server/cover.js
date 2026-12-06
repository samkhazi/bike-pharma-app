'use strict';
// Cover access (Sam 6 Dec 2026, Saddam Bhai's ask: "Sultan bhai ko ek option dena he Prasad ka portal ka access Rihan ko enable
// karne ka ... jab prasad leave me rahega tabhi ... aise hi sameer ka access bhi ravi ko dega jab sameer absent rahega tabhi";
// Figma "Cover access (6 Dec)" 634:2, Sam's "HAA OKAY" 9:30 IST): Sultan (the service manager) and the owners give Prasad's parts
// push to Rihan, and Sameer's mechanic floor to Ravi, only while the attendance app says that person is not in the shop (on
// leave, absent, week off, not marked yet, or left for the day). For that day only: it ends by itself at 11:59 PM, or as soon as
// the person marks attendance, or when Sultan takes it back. The stand-in works in their own name, their own pages stay; Prasad's
// and Sameer's own logins keep working; Prasad's Inventory (stock) is not part of it.
// The stand-ins are the numbers on this panel's setting cover_to (front-door/tools/name-logins.js): {"pp": [..], "mech": [..]};
// the covered people are the numbers on parts_push (pp) and mech_mgr (mech), as for their own logins (mech.js).
// The attendance is read from the attendance app on this server (attendance/web/api/feed.php, read only) with the key that the
// server update made for the two (ATT_FEED_KEY in this panel's .env, read again when it changes, no restart).
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const db = require('./db');

const env = k => String(process.env[k] || '').trim();
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const pad = n => String(n).padStart(2, '0');
// the real clock (Indian time, index.js), never the demo clock: a cover is for today
const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const ymd = (d = new Date()) => stamp(d).slice(0, 10);
const first = s => String(s || '').trim().split(/\s+/)[0] || '';
const t12 = t => { const m = /(\d{1,2}):(\d{2})/.exec(String(t || '')); if (!m) return ''; const h = +m[1]; return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`; };
const cut = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

// the two pairs: what the stand-in gets (the same flags as the person's own login, mech.js / server/index.js)
const PAIRS = {
  pp: { title: 'Parts push', short: 'parts push', of: 'parts_push', label: 'Parts', pages: 'Parts push page and the job cards',
    gets: ['Parts push page and the job cards: push parts, For invoice / For checking, Given to the counter'] },
  mech: { title: 'Mechanic manager', short: 'mechanic floor', of: 'mech_mgr', label: 'Mechanic manager', pages: 'Mechanic floor, Trays, Bays and Mechanics',
    gets: ['Mechanic floor, Trays, Bays and Mechanics: assign mechanics and bays, the Level 2 checks', 'The job cards and Online bookings (to look at)'] },
};
const pairOf = k => (Object.prototype.hasOwnProperty.call(PAIRS, k) ? PAIRS[k] : null);

// ---------------- who --------------------------------------------------------------------------------------------------------
const ph10 = p => String(p ?? '').replace(/\D/g, '').slice(-10);
function phones(k) { try { const l = JSON.parse(db.setting(k, '[]') || '[]'); return Array.isArray(l) ? [...new Set(l.map(ph10).filter(p => p.length === 10))] : []; } catch { return []; } }
// the stand-ins of each pair (setting cover_to)
function toMap() {
  let o = {};
  try { o = JSON.parse(db.setting('cover_to', '{}') || '{}') || {}; } catch { o = {}; }
  const out = {};
  for (const k of Object.keys(PAIRS)) out[k] = new Set((Array.isArray(o[k]) ? o[k] : []).map(ph10).filter(p => p.length === 10));
  return out;
}
const byPhone = p => db.one('SELECT id, name, phone, role FROM users WHERE phone = ? AND active = 1', p) || null;
// the people whose pages a pair gives: the logins on its list (Prasad on parts_push, Sameer on mech_mgr)
const holders = k => phones(PAIRS[k].of).map(byPhone).filter(u => u && u.role !== 'owner');
const standins = k => [...toMap()[k]].map(byPhone).filter(u => u && u.role !== 'owner');
const names = list => list.map(u => first(u.name)).join(' and ');
// a stand-in's own pages (they stay as they are)
function ownOf(phone) {
  const has = k => phones(k).includes(phone);
  return has('pickup') ? 'Pickups and Calls' : has('followup') ? 'Booking follow-ups' : has('parts_push') ? 'Parts push' : has('mech_mgr') ? 'Mechanic floor' : '';
}
// Sultan (the service manager) and the owners, signed in as themselves (not a parts, pickup, follow-up or mechanic login)
const isMgr = u => !!u && !u.mech && !u.pp && !u.pick && !u.fu && !u.stand && !u.idle && ['owner', 'service_manager'].includes(u.role);
function mgrOnly(u) { if (!isMgr(u)) throw fail(403, 'Only Sultan and the owners can give or take back a cover.'); }

// ---------------- this panel's own table -------------------------------------------------------------------------------------
let MADE = false;
function local() {
  if (MADE) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS cover (id INTEGER PRIMARY KEY, k TEXT NOT NULL, to_phone TEXT NOT NULL, to_name TEXT, for_name TEXT,
      away TEXT, by_name TEXT, at TEXT NOT NULL, till TEXT NOT NULL, end_at TEXT, end_by TEXT, end_why TEXT);
    CREATE INDEX IF NOT EXISTS cover_open ON cover (k, end_at);
    CREATE INDEX IF NOT EXISTS cover_to ON cover (to_phone, end_at);`);
  MADE = true;
}
const active = k => db.one('SELECT * FROM cover WHERE k = ? AND end_at IS NULL AND till > ? ORDER BY id DESC LIMIT 1', k, stamp()) || null;
// a cover of a day gone by ends at 11:59 PM of that day
function sweep() {
  db.run("UPDATE cover SET end_at = till, end_by = 'Day end', end_why = 'The day ended (11:59 PM)' WHERE end_at IS NULL AND till <= ?", stamp());
}
function endByAtt(row, u, x) {
  db.run("UPDATE cover SET end_at = ?, end_by = 'Attendance', end_why = ? WHERE id = ? AND end_at IS NULL", stamp(),
    `${first(u.name)} marked attendance${x && x.entry ? ' at ' + t12(x.entry) : ''}`, row.id);
}

// ---------------- the signed-in login: a stand-in with a cover gets the covered person's flag (server/index.js) ----------------
function flag(user) {
  if (!user || user.role === 'owner') return user;
  const ph = ph10(user.phone), map = toMap(), ks = Object.keys(PAIRS).filter(k => map[k].has(ph));
  if (!ks.length) return user;
  local();
  user.stand = true;
  const cover = [];
  for (const r of db.all('SELECT * FROM cover WHERE to_phone = ? AND end_at IS NULL AND till > ? ORDER BY id', ph, stamp())) {
    if (!ks.includes(r.k) || cover.some(c => c.k === r.k)) continue;   // taken off the list since: no cover
    if (r.k === 'pp') user.pp = true; else user.mech = true;
    cover.push({ k: r.k, what: PAIRS[r.k].short, who: r.for_name || '', by: r.by_name || '', at: r.at, till: r.till });
  }
  if (cover.length) {
    user.cover = cover;
    user.roleLabel = [user.pick ? 'Pickup' : '', user.fu ? 'Follow-ups' : '', ...cover.map(c => `${PAIRS[c.k].label} (for ${c.who})`)].filter(Boolean).join(' + ');
  } else if (!user.mech && !user.pp && !user.pick && !user.fu) { user.idle = true; user.roleLabel = 'Stand-in'; }
  return user;
}

// ---------------- the attendance (attendance/web/api/feed.php on this server) ------------------------------------------------
let KEY = { at: -1, key: '' };
function feedKey() {
  const f = path.join(__dirname, '..', '.env');
  try {
    const at = fs.statSync(f).mtimeMs;
    if (at !== KEY.at) { const m = /^ATT_FEED_KEY=(.*)$/m.exec(fs.readFileSync(f, 'utf8')); KEY = { at, key: m ? m[1].trim().replace(/^(["'])(.*)\1$/, '$2') : '' }; }
  } catch { KEY = { at: -1, key: '' }; }
  return KEY.key || env('ATT_FEED_KEY');
}
// the attendance runs in the billing site on this server, reached like the front door does (front-door/server/attendance.js);
// the hop never leaves this server, so its certificate is not checked
const UP = () => { try { return new URL(env('ATT_UP') || 'https://127.0.0.1:443'); } catch { return null; } };
const SITE = () => env('ATT_SITE') || 'billing.bikesurgeon.online';
const STS = ['in', 'left', 'leave', 'week_off', 'absent', 'not_yet', 'none', 'two'];
function ask(list) {
  const key = feedKey(), up = UP();
  if (key.length < 32) return Promise.resolve({ ok: false, why: 'The attendance link has no key yet (the server update makes it).' });
  if (!up || !list.length) return Promise.resolve({ ok: false, why: 'Nobody to ask.' });
  const body = JSON.stringify({ phones: list }), tls = up.protocol === 'https:';
  return new Promise(done => {
    let over = false;
    const end = v => { if (!over) { over = true; done(v); } };
    const req = (tls ? https : http).request({ hostname: up.hostname, port: up.port || (tls ? 443 : 80), path: '/attendance/api/feed.php', method: 'POST',
      ...(tls ? { servername: SITE(), rejectUnauthorized: false } : {}), timeout: 6000, agent: false,
      headers: { host: SITE(), 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-att-key': key, accept: 'application/json' } }, res => {
      let t = '';
      res.setEncoding('utf8');
      res.on('data', c => { if (t.length < 100000) t += c; });
      res.on('error', e => end({ ok: false, why: e.message }));
      res.on('end', () => {
        let d = null;
        try { d = JSON.parse(t); } catch { /* not JSON */ }
        if (res.statusCode === 200 && d && d.ok && Array.isArray(d.people) && d.people.length === list.length) {
          return end({ ok: true, at: String(d.at || '').slice(0, 5), date: String(d.date || '').slice(0, 10),
            people: d.people.map(x => ({ st: STS.includes(x && x.st) ? x.st : 'none', entry: cut(x && x.entry, 8), exit: cut(x && x.exit, 8) })) });
        }
        end({ ok: false, why: `The attendance answered ${res.statusCode}${d && d.message ? ': ' + cut(d.message, 120) : ''}.` });
      });
    });
    req.on('timeout', () => req.destroy(new Error('no answer in 6 seconds')));
    req.on('error', e => end({ ok: false, why: `The attendance could not be reached (${cut(e.message, 120)}).` }));
    req.end(body);
  });
}
// the page asks every 30 s while it is open: the answer is kept 15 s (two managers on the page ask once)
let CACHE = { k: '', at: 0, v: null };
async function attOf(list, fresh) {
  const k = list.join(',');
  if (!fresh && CACHE.v && CACHE.k === k && Date.now() - CACHE.at < 15000) return CACHE.v;
  const v = await ask(list);
  CACHE = { k, at: Date.now(), v };
  return v;
}
const LABEL = { in: x => `In the shop${x.entry ? ' since ' + t12(x.entry) : ''}`, left: x => `Left for the day${x.exit ? ' at ' + t12(x.exit) : ''}`,
  leave: () => 'On leave today', week_off: () => 'Week off today', absent: () => 'Absent today', not_yet: () => 'Not marked yet today',
  none: () => 'Not in the attendance', two: () => 'Two people have this number in the attendance' };
const SHORT = { in: 'In the shop', left: 'Left for the day', leave: 'On leave', week_off: 'Week off', absent: 'Absent', not_yet: 'Not marked yet', none: 'Not in the attendance', two: 'Not in the attendance' };
const TONE = { in: 'green', left: 'orange', leave: 'orange', week_off: 'orange', absent: 'red', not_yet: 'orange', none: 'gray', two: 'gray' };
const attLine = x => { const st = x && LABEL[x.st] ? x.st : 'none'; return { st, label: LABEL[st](x || {}), tone: TONE[st] }; };
const UNREAD = { st: 'unread', label: 'Attendance not read', tone: 'gray' };

// ---------------- the pages --------------------------------------------------------------------------------------------------
// GET /api/cover/me (every login, every few seconds): a stand-in's covers today, or the number of covers on for Sultan's menu
function me(user) {
  const mgr = isMgr(user);
  const out = { stand: !!user.stand, idle: !!user.idle, cover: user.cover || [], mgr, n: 0, of: [] };
  if (mgr) { local(); sweep(); out.n = db.one('SELECT COUNT(*) AS n FROM cover WHERE end_at IS NULL AND till > ?', stamp()).n; }
  if (user.stand) { const map = toMap(); out.of = Object.keys(PAIRS).filter(k => map[k].has(ph10(user.phone))).map(k => ({ k, who: names(holders(k)), what: PAIRS[k].short })); }
  return out;
}
// what a stand-in gets: the pair's pages, their own pages stay, everything in their own name
function gets(k, u) {
  const n = first(u.name), own = ownOf(u.phone);
  return [...PAIRS[k].gets, ...(own ? [`${n}'s own ${own} stay as they are`] : []), `Everything is saved in ${n}'s own name`];
}
// the last 90 days of covers, newest first: one line when given, one when it ended (the end first, so that a cover given and
// taken back in the same second still reads newest first: the sort keeps the order of equal times)
function log() {
  const ev = [];
  for (const r of db.all('SELECT * FROM cover WHERE at >= ? ORDER BY id DESC LIMIT 60', stamp(new Date(Date.now() - 90 * 864e5)))) {
    const P = pairOf(r.k) || { short: r.k }, to = first(r.to_name);
    if (r.end_at) {
      ev.push({ at: r.end_at, by: r.end_by === 'Day end' ? 'Day end' : r.end_by || '',
        what: r.end_by === 'Attendance' ? `${to}'s cover ended by itself: ${r.end_why || 'attendance marked'}` : r.end_by === 'Day end' ? `${to}'s cover ended at 11:59 PM`
          : `${to}'s cover was taken back` });
    }
    ev.push({ at: r.at, what: `${to} got ${r.for_name || 'someone'}'s ${P.short}${r.away ? ` (${r.away})` : ''}`, by: r.by_name || '' });
  }
  return ev.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 80);
}
// GET /api/cover: Sultan's Cover access page
async function view(user) {
  mgrOnly(user);
  local(); sweep();
  const P2 = Object.keys(PAIRS).map(k => ({ k, fors: holders(k), tos: standins(k) }));
  const list = [...new Set(P2.flatMap(x => x.fors.map(u => u.phone)))];
  const a = list.length ? await attOf(list) : { ok: false, why: 'Nobody has these logins yet.' };
  const att = ph => (a.ok ? attLine(a.people[list.indexOf(ph)]) : UNREAD);
  // a person who marked attendance ends the cover at once (the check every minute does it too)
  if (a.ok) for (const x of P2) { const on = active(x.k), u = x.fors.find(f => att(f.phone).st === 'in'); if (on && u) endByAtt(on, u, a.people[list.indexOf(u.phone)]); }
  const pairs = P2.map(({ k, fors, tos }) => {
    const P = PAIRS[k], on = active(k), inn = fors.find(f => att(f.phone).st === 'in');
    return { k, title: P.title, short: P.short, pages: P.pages, who: names(fors),
      for: fors.map(u => ({ name: u.name, att: att(u.phone) })),
      to: tos.map(u => ({ id: u.id, name: u.name, on: !!(on && on.to_phone === u.phone), gets: gets(k, u) })),
      on: on ? { to: on.to_name || '', by: on.by_name || '', at: on.at, till: on.till, away: on.away || '' } : null,
      block: !fors.length ? `Nobody has the ${P.short} login on the Service floor` : !tos.length ? 'No stand-in is set for this login' : inn ? `${first(inn.name)} is in the shop today` : '' };
  });
  return { pairs, att: a.ok ? { ok: true, at: a.at } : { ok: false, why: a.why }, log: log(), now: stamp() };
}
// POST /api/cover/:k/give {to: the stand-in's user id}
const BUSY = new Set();
async function give(user, k, b) {
  mgrOnly(user);
  const P = pairOf(k);
  if (!P) throw fail(404, 'No such cover.');
  if (BUSY.has(k)) throw fail(409, 'This cover is being saved just now. Try again in a moment.');
  BUSY.add(k);
  try {
    local(); sweep();
    let on = active(k);
    if (on) throw fail(409, `${first(on.to_name)} already has the ${P.short} today.`);
    const fors = holders(k);
    if (!fors.length) throw fail(409, `Nobody has the ${P.short} login on the Service floor.`);
    const id = Math.floor(Number(b && b.to)), to = standins(k).find(u => u.id === id);
    if (!to) throw fail(400, 'Pick the stand-in who gets it.');
    if (fors.some(u => u.phone === to.phone)) throw fail(400, `${first(to.name)} has the ${P.short} login already.`);
    const who = names(fors), a = await attOf(fors.map(u => u.phone), true);
    let away = 'Attendance not read', warn = '';
    if (a.ok) {
      const i = a.people.findIndex(x => x.st === 'in');
      if (i >= 0) { const n = first(fors[i].name), e = a.people[i].entry; throw fail(409, `${n} is in the shop today${e ? ` (since ${t12(e)})` : ''}. The cover opens only while ${n} is away.`); }
      away = fors.map((u, j) => `${first(u.name)}: ${SHORT[attLine(a.people[j]).st]}`).join(', ');
    } else warn = 'The attendance could not be read just now, so it was given on your word.';
    on = active(k);
    if (on) throw fail(409, `${first(on.to_name)} already has the ${P.short} today.`);
    db.run('INSERT INTO cover (k, to_phone, to_name, for_name, away, by_name, at, till) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      k, to.phone, cut(to.name, 60), cut(who, 120), cut(away, 160), cut(user.name, 60), stamp(), `${ymd()} 23:59:59`);
    return { ok: true, msg: `${first(to.name)} has ${who}'s ${P.short} now, till 11:59 PM tonight.`, warn };
  } finally { BUSY.delete(k); }
}
// POST /api/cover/:k/back
function takeBack(user, k) {
  mgrOnly(user);
  const P = pairOf(k);
  if (!P) throw fail(404, 'No such cover.');
  local(); sweep();
  const on = active(k);
  if (!on) throw fail(409, `The ${P.short} is not with a stand-in now.`);
  db.run("UPDATE cover SET end_at = ?, end_by = ?, end_why = 'Taken back' WHERE id = ? AND end_at IS NULL", stamp(), cut(user.name, 60), on.id);
  return { ok: true, msg: `Taken back: ${first(on.to_name)} no longer has ${on.for_name}'s ${P.short}.` };
}

// ---------------- every minute while a cover is on: ended when the person marks attendance ------------------------------------
let CHECKING = false;
async function check() {
  if (CHECKING) return;
  CHECKING = true;
  try {
    local(); sweep();
    const open = Object.keys(PAIRS).map(k => ({ on: active(k), fors: holders(k) })).filter(x => x.on && x.fors.length);
    if (!open.length) return;
    const list = [...new Set(open.flatMap(x => x.fors.map(u => u.phone)))];
    const a = await attOf(list, true);
    if (!a.ok) return;
    for (const x of open) {
      const u = x.fors.find(f => (a.people[list.indexOf(f.phone)] || {}).st === 'in');
      if (u) endByAtt(x.on, u, a.people[list.indexOf(u.phone)]);
    }
  } catch (e) { console.error('Cover access check:', e); }
  finally { CHECKING = false; }
}
function start() { return [setInterval(check, Math.max(5000, Number(env('COVER_CHECK_MS')) || 60000))]; }

function routes(app, requireUser) {
  const wrap = fn => (req, res) => Promise.resolve().then(() => fn(req)).then(v => res.json(v), e => {
    const status = e.status && e.status < 500 ? e.status : 500;
    if (status === 500) console.error('Cover access:', e);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : String(e.message) });
  });
  const body = req => (req.body && typeof req.body === 'object' ? req.body : {});
  app.get('/api/cover/me', requireUser, wrap(req => me(req.user)));
  app.get('/api/cover', requireUser, wrap(req => view(req.user)));
  app.post('/api/cover/:k/give', requireUser, wrap(req => give(req.user, req.params.k, body(req))));
  app.post('/api/cover/:k/back', requireUser, wrap(req => takeBack(req.user, req.params.k)));
}

module.exports = { flag, routes, start, isMgr, _: { ask, check, attLine, toMap } };
