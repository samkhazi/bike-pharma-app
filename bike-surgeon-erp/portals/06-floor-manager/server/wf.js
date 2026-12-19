// The workflow of 4 Dec 2026 on the Service floor (Sam, 4 Dec 10:19 IST: "work flow sahi hai ... one shot"; Figma "Workflow
// (4 Dec)" A to E):
//   reviews    Flow 8: a job card with Service complete (Sameer's, or completed in the mechanic portal) waits for its advisor:
//              a note, then Complete job card; the Level 3 check (test ride) and check 3 of the bike check with the test ride
//              (server/insp.js, the job cards made after 5 Dec) are optional since Sam's 8 Dec ask. Bill Pay and Finalize
//              Memo stay locked until then (01-admin-panel billwrite.js wfLock reads wf_jc). Only the advisors, Sultan and the
//              owners.
//   returns    Flow 9: a part given back on a job card (Sameer's Return with its reason, or a return asked in the mechanic
//              portal) goes on Saniya's Return orders in the admin panel (wf_ret)
//   calls      Flow 2: Rihan calls each new online booking (pickup and visit): Confirmed, RNR, Busy / call cut, Switched off,
//              Call back later, Customer cancelled; every try is kept with its time; after 3 tries without an answer he pushes
//              it to reception. Change slot moves it (and the customer's app booking, with the notice "Your booking moved to")
//   follow-ups Misba (her number on this panel's setting followup, tools/name-logins.js): Due today / Later / Closed;
//              Confirmed, Change slot, Follow up again (a day and time), Not coming (with the reason)
//   pending    Flow 3: the vehicles in the showroom and what each waits for (the admin panel's Pending vehicles reads
//              /api/pub/pending, this machine only)
//   pickup     Flow 4: every part of a parts request on the bill: the parts login (Prasad) sees "Ready for pickup" and taps
//              Collected (prf_req.pick_at)
//   next       Flow 7: the parts the customer did not approve and the points left for the next service, on the bike's next
//              job card
// The admin panel's database (ADMIN_DB_FILE, as server/partask.js): this panel writes only wf_jc (a job card completed),
// wf_ret (a new return) and prf_req.pick_at; the calls are this panel's own tables (wf_bk, wf_bkc). The billing: the job card
// login of server/newjc.js (the online bookings' status and day, as the pickups do; reads of the job card and its checks).
'use strict';
const fs = require('node:fs');
const C = require('./clock');
const db = require('./db');
const live = require('./billing');
const NJ = require('./newjc');
const flow = require('./flow');

const env = k => String(process.env[k] || '').trim();
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const pad = n => String(n).padStart(2, '0');
// the machine's clock for what the admin panel reads (it writes real times too); C.now() for this panel's own lists
const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const S = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const cut = (v, n) => Array.from(S(v)).slice(0, n).join('');
const num = v => { const n = Number(String(v ?? '').replace(/[₹,\s]/g, '')); return Number.isFinite(n) ? n : 0; };
const int = v => Math.floor(num(v));
const regKey = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const on = () => live.on();
const jcLogin = () => !!(env('JC_DB_USER') && env('JC_DB_PASS'));
const bkWrite = () => require('./pickup').on();

// ---------------- the admin panel's database ---------------------------------------------------------------------------------
let ADB = null, TRIED = 0;
function adb() {
  if (ADB) return ADB;
  const f = env('ADMIN_DB_FILE');
  if (!f || Date.now() - TRIED < 30000) return null;
  TRIED = Date.now();
  if (!fs.existsSync(f)) { console.error('Workflow: no admin database at ADMIN_DB_FILE'); return null; }
  try {
    const { DatabaseSync } = require('node:sqlite');
    const d = new DatabaseSync(f);
    d.exec('PRAGMA busy_timeout = 5000;');
    ADB = d;
  } catch (e) { console.error('Workflow: the admin database did not open:', e.message); }
  return ADB;
}
// a table of the admin panel (it makes them with its update); null when it is not there (yet)
const HAS = new Map();
function tbl(t, col) {
  const d = adb();
  if (!d) return null;
  const key = t + '|' + (col || ''), h = HAS.get(key);
  if (h && (h.ok || Date.now() - h.at < 60000)) return h.ok ? d : null;
  let ok = false;
  try { ok = col ? d.prepare(`PRAGMA table_info(${t})`).all().some(c => c.name === col) : !!d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(t); } catch { ok = false; }
  HAS.set(key, { ok, at: Date.now() });
  return ok ? d : null;
}
function aset(k, fb) { const d = tbl('settings'); if (!d) return fb; try { const r = d.prepare('SELECT value FROM settings WHERE key = ?').get(k); return r ? r.value : fb; } catch { return fb; } }
// Sam 18 Dec 3:50 PM IST: the mechanics who left, marked Inactive by the owner on the admin panel's Mechanics page (its setting
// mech_off): not in this panel's lists and Assign any more (their job cards keep their names)
function mechOff() { try { const v = JSON.parse(S(aset('mech_off', '[]')) || '[]'); return new Set(Array.isArray(v) ? v.map(int).filter(n => n > 0) : []); } catch { return new Set(); } }
// Sam 19 Dec 2026 1:44 PM IST: the names Prasad picks a part from when it is not in Find Part (Oil, Cotton waste...), the list
// Saniya keeps on the admin panel's Parts requests page (its setting pp_items, server/billwrite.js ppSave)
function ppItems() {
  try { const v = JSON.parse(S(aset('pp_items', '[]')) || '[]'); return Array.isArray(v) ? v.map(x => S(x).slice(0, 60)).filter(Boolean).slice(0, 200) : []; } catch { return []; }
}
// the payment lock started with the admin panel's update: the job cards made from then on are completed here
const lockFrom = () => { const s = S(aset('wf_lock_from', '')); return /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s) ? s : ''; };

// ---------------- this panel's own tables (the calls of the online bookings) ----------------------------------------------
let MADE = false;
function local() {
  if (MADE) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS wf_bk (bk INTEGER PRIMARY KEY, st TEXT NOT NULL DEFAULT 'new', na INTEGER NOT NULL DEFAULT 0, tries INTEGER NOT NULL DEFAULT 0,
      last_at TEXT, last_res TEXT, last_by TEXT, cb_at TEXT, rec_at TEXT, rec_by TEXT, fu_at TEXT, done_at TEXT, done_by TEXT, why TEXT, note TEXT, slot TEXT, slot_at TEXT, slot_by TEXT);
    CREATE TABLE IF NOT EXISTS wf_bkc (id INTEGER PRIMARY KEY, bk INTEGER NOT NULL, at TEXT NOT NULL, by TEXT, res TEXT NOT NULL, note TEXT);
    CREATE INDEX IF NOT EXISTS wf_bkc_bk ON wf_bkc (bk);`);
  MADE = true;
}

// ---------------- who ------------------------------------------------------------------------------------------------------
function phones(k) { try { const l = JSON.parse(db.setting(k, '[]') || '[]'); return new Set(Array.isArray(l) ? l.map(String) : []); } catch { return new Set(); } }
// Misba's login: only the booking follow-ups
function flag(user) {
  if (user && user.role !== 'owner' && !user.mech && !user.pick && !user.pp && phones('followup').has(String(user.phone))) { user.fu = true; user.roleLabel = 'Follow-ups'; }
  return user;
}
const plain = u => !!u && !u.mech && !u.pp && !u.pick && !u.fu;
const isAdv = u => plain(u) && ['owner', 'service_manager', 'service_advisor'].includes(u.role);
const isMgr = u => plain(u) && ['owner', 'service_manager'].includes(u.role);
const canCalls = u => !!u && (u.pick === true || isMgr(u));
const canFu = u => !!u && (u.fu === true || isMgr(u));
const canPP = u => !!u && (u.pp === true || (plain(u) && u.role === 'owner'));
const who = u => cut(u && u.name, 60) || 'Staff';

// ---------------- the job cards (the billing's, read every few seconds by server/billing.js) -------------------------------
function V() { const v = live.view(); if (!v || !v.cards) throw fail(409, 'The Service floor is still reading the billing. Try again in a minute.'); return v; }
const cardOf = (v, jc) => v.cards.find(c => c.id === jc) || null;
const paid = c => !!(c.bill && ['PAID', 'CREDIT'].includes(c.bill.st));
// Service complete: Sameer's (this panel's note), else completed in the mechanic portal (status COMPLETED)
function scOf(c) {
  const f = flow.stateOf(c.id, c.ms, c.done);
  if (f && f.sc) return { at: f.sc, by: f.scBy || '' };
  if (c.ms === 'c') return { at: c.done || '', by: c.mech || '' };
  return null;
}
const daysOf = at => { const d = C.parse(at); return d ? Math.max(0, C.daysBetween(d, C.now())) : 0; };

// ---------------- Flow 3: Pending vehicles --------------------------------------------------------------------------------
// what a part of an open parts request waits for, and with whom (the admin panel's parts flow, billwrite.js prfSt)
function waitOf(it) {
  if (it.add_at || it.nf_at || it.ok === 'no') return null;
  const ctr = int(it.ctr) > 0 ? `Counter ${int(it.ctr)}` : 'the counter';
  if (it.san_at) return { with: 'Saniya', since: it.san_at, k: 'parts' };
  if (it.arr_at) return { with: ctr, since: it.arr_at, k: 'parts' };
  if (it.ap_at && !it.ok) return { with: 'the advisor', since: it.ap_at, k: 'approval' };
  if (it.ap_at) return { with: 'Nagaraj', since: it.ok_at || it.ap_at, k: 'parts' };
  if (it.sent_at) return { with: 'Nagaraj', since: it.sent_at, k: 'parts' };
  return { with: ctr, since: it.pushed, k: 'parts' };
}
function partsByJc() {
  const d = tbl('prf_req') && tbl('prf_item'), m = new Map();
  if (!d) return m;
  let L = [];
  try { L = d.prepare('SELECT i.*, r.jc, r.pushed, r.ctr FROM prf_item i JOIN prf_req r ON r.id = i.rid WHERE r.gone = 0 AND r.done_at IS NULL AND r.jc > 0 LIMIT 3000').all(); }
  catch (e) { console.error('Workflow, pending parts:', e.message); return m; }
  for (const it of L) {
    const w = waitOf(it);
    if (!w) continue;
    const k = int(it.jc);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push({ name: cut(it.name, 120) + (int(it.q) > 1 ? ' × ' + int(it.q) : ''), ...w });
  }
  return m;
}
// in the showroom: a job card of the last 30 days, not not-approved, its bill not paid; older and never billed: Old open
function pending() {
  const v = V(), now = C.now(), from = C.ymd(C.addDays(now, -30)), P = partsByJc(), list = [], old = [];
  for (const c of v.cards) {
    if (c.tab === 'n' || paid(c) || !c.at) continue;
    const base = { jc: c.id, plate: c.p, make: c.mk, model: c.mo, adv: c.by, mech: c.mech, in: c.at, days: daysOf(c.at) };
    if (c.at.slice(0, 10) < from) { if (!c.bill && ['p', 'o', 'x'].includes(c.tab)) old.push(base); continue; }
    const ps = P.get(c.id) || [], ap = ps.filter(x => x.k === 'approval'), pw = ps.filter(x => x.k === 'parts'), sc = scOf(c);
    const st = sc ? 'ready' : ap.length ? 'approval' : pw.length ? 'parts' : 'floor';
    const w = (st === 'approval' ? ap : st === 'parts' ? pw : []).sort((a, b) => String(a.since).localeCompare(String(b.since)));
    list.push({ ...base, st, wait: w.length ? { part: w[0].name, more: w.length - 1, with: w[0].with, since: S(w[0].since).slice(0, 16) }
      : sc ? { part: 'The customer to collect it', more: 0, with: c.bill ? `bill ${c.bill.no}` : 'no bill yet', since: sc.at } : null });
  }
  const byIn = (a, b) => String(a.in).localeCompare(String(b.in)) || a.jc - b.jc;
  return { now: C.stamp(now), today: C.ymd(now), list: list.sort(byIn), old: old.sort(byIn).slice(0, 300) };
}

// ---------------- Flow 8: Reviews and Complete job card --------------------------------------------------------------------
function doneMap(d, from) {
  try { return new Map(d.prepare('SELECT jc, done_at, done_by FROM wf_jc WHERE done_at IS NOT NULL AND done_at >= ?').all(from).map(r => [int(r.jc), r])); } catch { return new Map(); }
}
function reviews() {
  const v = V(), d = tbl('wf_jc'), from = lockFrom(), today = C.ymd(C.now());
  if (!d || !from) return { ready: false, today, list: [], done: [] };
  const dn = doneMap(d, from), list = [];
  for (const c of v.cards) {
    if (c.tab === 'n' || !c.at || c.at < from.slice(0, 16) || dn.has(c.id)) continue;
    const sc = scOf(c);
    if (sc) list.push({ jc: c.id, plate: c.p, make: c.mk, model: c.mo, adv: c.by, mech: c.mech, sc: sc.at, scBy: sc.by, bill: c.bill ? c.bill.no : '' });
    else {
      // Sameer's Work done: the advisor's Service complete is next (Sam 8 Dec 6:45 PM IST: Service complete is the advisors')
      const f = flow.stateOf(c.id, c.ms, c.done);
      if (f && f.wd) list.push({ jc: c.id, plate: c.p, make: c.mk, model: c.mo, adv: c.by, mech: c.mech, sc: '', wd: f.wd, wdBy: f.wdBy, bill: c.bill ? c.bill.no : '' });
    }
  }
  list.sort((a, b) => String(a.sc || a.wd).localeCompare(String(b.sc || b.wd)) || a.jc - b.jc);
  let done = [];
  try {
    done = d.prepare('SELECT jc, done_at, done_by, rep_st, rep_why FROM wf_jc WHERE done_at >= ? ORDER BY done_at DESC LIMIT 100').all(stamp(new Date(Date.now() - 7 * 864e5)))
      .map(r => { const c = cardOf(v, int(r.jc)); return { jc: int(r.jc), plate: c ? c.p : '', model: c ? c.mo : '', by: S(r.done_by), at: S(r.done_at).slice(0, 16), rep: S(r.rep_st), why: S(r.rep_why) }; });
  } catch { done = []; }
  return { ready: true, today, list, done };
}
// Level 3 of the 3-level check (the advisor's test ride, server/mech.js): needed when the job card has General Service points
async function level3(n) {
  if (!jcLogin()) return { req: false, known: false };
  const M = require('./mech')._;
  const [j] = await NJ.db.rows(`SELECT ${NJ.db.J({ gs: 'general_service_checklist' })} FROM \`job_card\` WHERE id = ${n};`);
  if (!j || !M.advisorPoints(j).length) return { req: false, known: true };
  const [x] = await NJ.db.rows(`SELECT ${NJ.db.J({ st: NJ.db.sub('status', 16), by: NJ.db.sub('checked_by', 60), at: NJ.db.sub('checked_at', 30) })} FROM \`job_card_qc\` WHERE job_card_id = ${n} AND level = 3 ORDER BY id DESC LIMIT 1;`);
  return { req: true, known: true, passed: !!x && S(x.st) === 'passed', st: x ? S(x.st) : '', by: x ? S(x.by) : '', at: x ? S(x.at).slice(0, 16) : '' };
}
// wf_jc.insp (the 3 bike checks, server/insp.js): the admin panel's update adds it; this panel adds it too when it starts first
function inspCol(d) {
  if (tbl('wf_jc', 'insp')) return true;
  try { d.exec('ALTER TABLE wf_jc ADD COLUMN insp TEXT'); } catch { /* added just now by the admin panel */ }
  HAS.delete('wf_jc|insp');
  return !!tbl('wf_jc', 'insp');
}
// the admin panel on this machine (as server/mrep.js): Complete job card asks it for the job card's invoice
const ADMIN = () => (env('ADMIN_LOCAL') || 'http://127.0.0.1:3040').replace(/\/+$/, '');
async function jcInvoice(n) {
  const r = await fetch(`${ADMIN()}/api/pub/jc-invoice/${n}`, { method: 'POST', signal: AbortSignal.timeout(20000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `the admin panel answered ${r.status}`);
  return d;
}
const DONE_BUSY = new Set();
async function complete(user, id, b) {
  if (!isAdv(user)) throw fail(403, 'Only the advisors, Sultan and the owners complete a job card.');
  const d = tbl('wf_jc'), from = lockFrom();
  if (!d || !from) throw fail(409, 'The admin panel does not have this yet: the owner runs the update first.');
  const n = int(id), v = V(), c = cardOf(v, n);
  if (!c) throw fail(404, `Job card #${n} is not in the list.`);
  if (c.at < from.slice(0, 16)) throw fail(409, 'This job card was made before the new flow: it is billed as before.');
  if (c.tab === 'n' || c.ms === 'n') throw fail(409, `The customer did not approve job card #${n} (zero bill): there is nothing to complete.`);
  if (DONE_BUSY.has(n)) throw fail(409, 'It is being saved just now.');
  DONE_BUSY.add(n);
  try {
    const ex = d.prepare('SELECT done_at, done_by FROM wf_jc WHERE jc = ?').get(n);
    if (ex && ex.done_at) throw fail(409, `${S(ex.done_by) || 'Someone'} completed this job card already.`);
    // Sam 11 Dec 11:35 AM IST: Complete job card at any stage. Work done and Service complete are saved by themselves first
    // (server/mech.js autoDone; left out when they cannot be: no mechanic given yet). The customer's issues, the bike checks,
    // the test ride and the Level 3 check stay optional (Sam 8 Dec), nothing waits for them.
    let sc = scOf(c);
    const M = require('./mech');
    if (!sc && M.on()) sc = await M.autoDone(user, n);
    if (!sc) sc = { at: stamp(), by: who(user) };
    // the 3 bike checks (server/insp.js) still go to the admin panel with the job card (wf_jc.insp), as far as they got; the
    // service report PDF shows only the 3 bike pictures
    const I = require('./insp'), k = I.applies(n) ? I.need(n) : null;
    let l3 = { req: false, known: false };
    try { l3 = await level3(n); } catch (e) { console.error('Workflow, level 3:', e.message); }
    const insp = k ? I.snapshot(n) : null, ic = insp !== null && inspCol(d);
    const note = cut(b.note, 500), t = stamp();
    const ch = d.prepare(`INSERT INTO wf_jc (jc, sc_at, sc_by, done_at, done_by, l3, note, adv${ic ? ', insp' : ''}) VALUES (?, ?, ?, ?, ?, ?, ?, ?${ic ? ', ?' : ''})
      ON CONFLICT(jc) DO UPDATE SET sc_at = excluded.sc_at, sc_by = excluded.sc_by, done_at = excluded.done_at, done_by = excluded.done_by, l3 = excluded.l3,
      note = excluded.note, adv = excluded.adv${ic ? ', insp = excluded.insp' : ''} WHERE wf_jc.done_at IS NULL`)
      .run(n, sc.at || null, sc.by || null, t, who(user), JSON.stringify(l3), note || null, c.by || null, ...(ic ? [insp] : [])).changes;
    if (!ch) throw fail(409, 'Someone completed it just now. Look again.');
    live.tick();
    // Sam 11 Dec: the job card's invoice is made by itself now, in Saniya's name (the admin panel: the job card's open invoice
    // is used when it has one, never a second); when the admin panel does not answer, its own loop makes it within a minute
    let inv = null;
    try { inv = await jcInvoice(n); } catch (e) { console.error('Workflow, the invoice of job card', n, e.message); }
    const iv = inv && inv.no ? `Its invoice ${inv.no} ${inv.existing ? 'is in' : 'is made:'} Ongoing invoices, for payment.` : 'Its invoice comes in Ongoing invoices within a minute.';
    return { msg: `Job card #${n} completed. ${iv} The service report goes to the customer on WhatsApp when an inspection was done.`, inv: inv && inv.no ? { id: int(inv.id), no: S(inv.no) } : null };
  } finally { DONE_BUSY.delete(n); }
}

// Sam 18 Dec 3:47 PM IST ("एडमिन के पास तो पूरा कंट्रोल होना चाहिए ... जॉब कार्ड कंप्लीट हुआ है तब भी ... ओपन कर सकता हूँ"): the owner
// opens a completed job card again. The advisors' Complete is undone (Bill Pay waits for Complete again; the WhatsApp service
// report is not sent a second time), and its paid, dealer-credit or locked bill opens on the admin panel (POST
// /api/pub/bill-reopen/:jc, this machine only), so its labour and parts can change. Sameer's Work done stays. A note of it is
// kept here (wf_reopen).
const plainOwner = u => plain(u) && u.role === 'owner';
let RO_T = false;
async function reopen(user, id) {
  if (!plainOwner(user)) throw fail(403, 'Only the owner opens a completed job card again.');
  const n = int(id);
  if (!(n > 0)) throw fail(400, 'Job card number is not right.');
  if (DONE_BUSY.has(n)) throw fail(409, 'It is being saved just now.');
  DONE_BUSY.add(n);
  try {
    const d = tbl('wf_jc'), ex = d ? d.prepare('SELECT done_at, done_by FROM wf_jc WHERE jc = ? AND done_at IS NOT NULL').get(n) : null;
    // 1. its closed bills open (nothing changes here when the admin panel does not answer)
    let r, j = {};
    try {
      r = await fetch(`${ADMIN()}/api/pub/bill-reopen/${n}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ by: who(user) }), signal: AbortSignal.timeout(20000) });
      j = await r.json().catch(() => ({}));
    } catch { throw fail(502, 'The admin panel did not answer: nothing changed. Try again in a minute.'); }
    if (!r.ok) throw fail(r.status === 404 ? 409 : r.status < 500 ? r.status : 502, j.error || 'The admin panel does not have this yet: the owner runs the update.');
    const bills = (Array.isArray(j.list) ? j.list : []).map(b => ({ no: cut(b.no, 30), was: cut(b.was, 20) }));
    // 2. the advisors' Complete is undone
    const undone = !!(ex && d && d.prepare('UPDATE wf_jc SET done_at = NULL, done_by = NULL WHERE jc = ? AND done_at IS NOT NULL').run(n).changes > 0);
    if (!undone && !bills.length) throw fail(409, `Job card #${n} is open already: it is not completed and its bill is not closed.`);
    if (!RO_T) { db.get().exec('CREATE TABLE IF NOT EXISTS wf_reopen (id INTEGER PRIMARY KEY, jc INTEGER NOT NULL, at TEXT NOT NULL, by_name TEXT, done_at TEXT, done_by TEXT, bills TEXT)'); RO_T = true; }
    db.run('INSERT INTO wf_reopen (jc, at, by_name, done_at, done_by, bills) VALUES (?, ?, ?, ?, ?, ?)', n, stamp(), who(user), ex ? S(ex.done_at) : null, ex ? S(ex.done_by) : null, JSON.stringify(bills));
    live.tick();
    console.log(`Reopen job card: #${n} by ${who(user)}${undone ? ' (Complete undone)' : ''}${bills.length ? '; bills ' + bills.map(b => b.no).join(', ') : ''}`);
    const bt = bills.length ? ` ${bills.length === 1 ? `Its bill ${bills[0].no} was ${bills[0].was}: it` : `Its bills ${bills.map(b => b.no).join(', ')}`} ${bills.length === 1 ? 'is' : 'are'} open again: change it, then take the payment again.` : '';
    return { msg: `Job card #${n} is open again.${undone ? ' An advisor completes it again after the changes; Bill Pay waits for that.' : ''}${bt}`, undone, bills };
  } finally { DONE_BUSY.delete(n); }
}

// ---------------- Flow 7 and the job card page: next service, returns, completion -----------------------------------------
async function nextOf(c, n) {
  const out = { parts: [], points: [] };
  if (!c || !c.p) return out;
  const key = regKey(c.p);
  if (key.length < 4) return out;
  const d = tbl('prf_item', 'ok');
  if (d) {
    try {
      out.parts = d.prepare(`SELECT i.name, i.q, i.ok_at, i.ap_amt, r.jc, r.plate, ${tbl('prf_item', 'ok_note') ? 'i.ok_note' : "'' AS ok_note"} FROM prf_item i JOIN prf_req r ON r.id = i.rid
        WHERE i.ok = 'no' AND i.add_at IS NULL AND r.jc <> ? ORDER BY i.ok_at DESC LIMIT 2000`).all(n)
        .filter(x => regKey(x.plate) === key && int(x.jc) < n).slice(0, 20)
        .map(x => ({ name: cut(x.name, 120), q: int(x.q) || 1, note: S(x.ok_note), jc: int(x.jc), at: S(x.ok_at).slice(0, 16), amt: x.ap_amt ?? null }));
    } catch (e) { console.error('Workflow, next service parts:', e.message); }
  }
  if (jcLogin()) {
    try {
      await NJ.db.ready();
      const [p] = await NJ.db.rows(`SELECT ${NJ.db.J({ id: 'id', at: NJ.db.sub('created_at', 30), cp: 'checkpoint_status' })} FROM \`job_card\`
        WHERE REPLACE(REPLACE(UPPER(vehicle_number), ' ', ''), '-', '') = ${NJ.db.q(key)} AND id < ${n} ORDER BY id DESC LIMIT 1;`);
      if (p) {
        let m = {}; try { const o = JSON.parse(p.cp || 'null'); if (o && typeof o === 'object') m = o; } catch { m = {}; }
        out.points = NJ.POINTS.filter(l => { const x = m[l]; return x && typeof x === 'object' ? x.status === 'not_approved' : x === 'not_approved'; }).map(label => ({ label, jc: int(p.id), at: S(p.at).slice(0, 10) }));
      }
    } catch (e) { console.error('Workflow, next service points:', e.message); }
  }
  return out;
}
function retsOf(n) {
  const d = tbl('wf_ret');
  if (!d) return [];
  try { return d.prepare('SELECT id, part, q, why, note, st, at, by FROM wf_ret WHERE jc = ? ORDER BY id DESC LIMIT 30').all(n).map(r => ({ id: int(r.id), part: S(r.part), q: int(r.q) || 1, why: S(r.why), note: S(r.note), st: S(r.st), at: S(r.at).slice(0, 16), by: S(r.by) })); }
  catch { return []; }
}
async function jcInfo(user, id) {
  const n = int(id);
  if (!(n > 0)) throw fail(400, 'Job card number is not right.');
  const v = live.view(), c = v ? cardOf(v, n) : null, d = tbl('wf_jc'), from = lockFrom();
  const out = { jc: n, adv: isAdv(user), ready: !!(d && from), sc: c ? scOf(c) : null, done: null, need: false, l3: null, next: { parts: [], points: [] }, ret: [], pp: null };
  if (d) {
    try { const r = d.prepare('SELECT done_at, done_by, note, rep_st, rep_why FROM wf_jc WHERE jc = ? AND done_at IS NOT NULL').get(n); if (r) out.done = { at: S(r.done_at).slice(0, 16), by: S(r.done_by), note: S(r.note), rep: S(r.rep_st), why: S(r.rep_why) }; } catch { /* older admin panel */ }
  }
  out.need = !!(d && from && c && c.at >= from.slice(0, 16) && c.tab !== 'n' && !out.done);
  // Sam 18 Dec: the owner's Reopen job card shows when it is completed or its bill is closed (paid, dealer credit, locked)
  out.own = plainOwner(user); out.shut = [];
  if (out.own && jcLogin()) {
    try {
      const { J, sub } = NJ.db;
      out.shut = (await NJ.db.rows(`SELECT ${J({ no: sub('invoice_no', 30), ps: sub('payment_status', 16), lk: 'IFNULL(is_locked, 0)' })} FROM \`invoice\` ` +
        `WHERE job_card_id = ${n} OR id IN (SELECT invoice_id FROM \`service_invoice\` WHERE job_card_id = '${n}');`))
        .map(x => { const ps = S(x.ps).toUpperCase(); return { no: cut(x.no, 30), st: ps === 'PAID' ? 'paid' : ps === 'CREDIT' ? 'on dealer credit' : int(x.lk) ? 'locked' : '' }; })
        .filter(x => x.st);
    } catch (e) { console.error('Workflow, the bills of job card', n, e.message); }
  }
  // Service complete is the advisors' (Sam 8 Dec 6:45 PM IST) after Work done; Sam 11 Dec: the advisors do every step, all
  // optional, and Complete job card works at any stage: its popup shows what is done (Work done, the issues marked)
  if (out.adv && c && !out.done) {
    // read from the billing now (the floor's view of it is a few seconds behind a Work done or Service complete just saved)
    let ms = c.ms, ca = c.done, mech = !!c.mech;
    out.iss = null;
    if (jcLogin()) {
      try {
        const { J, sub } = NJ.db, mk = "LOWER(TRIM(IFNULL(status, ''))) IN ('done', 'not_done')";
        const [r] = await NJ.db.rows(`SELECT ${J({ st: sub('jc.status', 24), ca: sub('jc.completed_at', 30), mech: 'IFNULL(jc.mechanic_id, 0)',
          n: `(SELECT COUNT(*) FROM \`job_card_checklist\` WHERE job_card_id = ${n})`, m: `(SELECT COUNT(*) FROM \`job_card_checklist\` WHERE job_card_id = ${n} AND ${mk})` })} ` +
          `FROM \`job_card\` jc WHERE jc.id = ${n};`);
        if (r) {
          const st = String(r.st ?? '').trim().toUpperCase();
          ms = st === 'ONGOING' ? 'o' : st === 'STREAM_STOPPED' ? 's' : st === 'COMPLETED' ? 'c' : '';
          ca = S(r.ca); mech = Math.floor(Number(r.mech)) > 0;
          out.iss = { n: int(r.n), marked: int(r.m) };
        }
      } catch (e) { console.error('Workflow, job card now:', e.message); }
    }
    const f = flow.stateOf(n, ms, ca);
    if (f && f.wd) out.wd = { at: S(f.wd).slice(0, 16), by: S(f.wdBy) };
    if (f && f.sc) out.sc = { at: f.sc, by: f.scBy || '' };
    out.ms = ms; out.mech = mech;
  }
  if (out.need && out.adv) { try { out.l3 = await level3(n); } catch (e) { out.l3 = { req: false, known: false }; console.error('Workflow, level 3:', e.message); } }
  // the 3 bike checks (server/insp.js): how far each is, for Complete job card
  try { const I = require('./insp'); if (I.applies(n)) out.insp = I.need(n); } catch (e) { console.error('Workflow, bike check:', e.message); }
  if (!user.pick && !user.fu) out.next = await nextOf(c, n);
  out.ret = retsOf(n);
  if (canPP(user)) { out.pp = ppList(n); out.ck = chkList(n); }
  return out;
}

// ---------------- Flow 9: a return from the job card -----------------------------------------------------------------------
const RET_WHY = ['Wrong part', 'Not fitting', 'Not needed', 'Damaged in box', 'Other'];
// Sameer's Return (server/mech.js giveBack): the billing's return request first (spr), then this row for Saniya
function retAdd(r) {
  const d = tbl('wf_ret');
  if (!d) return false;
  d.prepare('INSERT INTO wf_ret (jc, plate, model, part, q, why, note, mech, by, at, spr) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(int(r.jc), cut(r.plate, 24), cut(r.model, 80),
    cut(r.part, 200) || 'Part', int(r.q) || 1, RET_WHY.includes(r.why) ? r.why : 'Other', cut(r.note, 300) || null, cut(r.mech, 60) || null, cut(r.by, 60) || null, r.at || stamp(), int(r.spr) || null);
  return true;
}
// a return asked in the old mechanic portal (no reason there): on Saniya's list too, once (2 minutes old: Sameer's own
// Return writes its row itself)
let RS = false;
async function retSync() {
  const d = tbl('wf_ret'), from = lockFrom();
  if (RS || !d || !from || !jcLogin() || !on()) return;
  RS = true;
  try {
    await NJ.db.ready();
    const L = await NJ.db.rows(`SELECT ${NJ.db.J({ id: 'id', jc: 'job_card_id', at: NJ.db.sub('pushed_at', 30), prod: NJ.db.sub('products', 1000) })} FROM \`service_parts_request\`
      WHERE request_type = 'return' AND status = 'pending' AND pushed_at >= ${NJ.db.q(from)} ORDER BY id LIMIT 100;`);
    if (!L.length) return;
    const have = new Set(d.prepare(`SELECT spr FROM wf_ret WHERE spr IN (${L.map(x => int(x.id)).join(',')})`).all().map(x => int(x.spr)));
    const v = live.view(), now = C.now().getTime();
    for (const x of L) {
      const sid = int(x.id), at = C.parse(x.at);
      if (have.has(sid) || !at || now - at.getTime() < 2 * 60000) continue;
      let names = [];
      try { const p = JSON.parse(x.prod); names = Array.isArray(p) ? p.map(y => S(typeof y === 'string' ? y : y && (y.name || y.product_name))).filter(Boolean) : [S(x.prod)]; } catch { names = [S(x.prod)]; }
      const c = v && v.cards ? cardOf(v, int(x.jc)) : null;
      retAdd({ jc: int(x.jc), plate: c ? c.p : '', model: c ? [c.mk, c.mo].filter(Boolean).join(' ') : '', part: names.join(', ') || 'Part', why: 'Other',
        note: 'Asked in the mechanic portal', mech: c ? c.mech : '', by: 'Mechanic portal', at: S(x.at).slice(0, 19), spr: sid });
    }
  } catch (e) { console.error('Workflow, returns from the mechanic portal:', e.message); } finally { RS = false; }
}

// ---------------- Flow 4: Ready for pickup (the parts login) ---------------------------------------------------------------
function ppList(jc) {
  const d = tbl('prf_req') && tbl('prf_item');
  if (!d) return [];
  const pk = !!tbl('prf_req', 'pick_at'), since = stamp(new Date(Date.now() - 3 * 864e5));
  try {
    const R = d.prepare(`SELECT id, jc, plate, model, done_at${pk ? ', pick_at, pick_by' : ''} FROM prf_req WHERE gone = 0 AND jc > 0 AND done_at IS NOT NULL AND done_at >= ?${jc ? ' AND jc = ?' : ''} ORDER BY done_at DESC LIMIT 100`)
      .all(...(jc ? [since, jc] : [since]));
    if (!R.length) return [];
    // a part For checking that fits went on the bill while it was on the bike already (Sam 4 Dec): nothing to collect
    const used = tbl('prf_item', 'rd_at') ? ' AND rd_at IS NULL' : '';
    const cnt = new Map(d.prepare(`SELECT rid, SUM(CASE WHEN add_at IS NOT NULL${used} THEN 1 ELSE 0 END) AS b FROM prf_item WHERE rid IN (${R.map(r => int(r.id)).join(',')}) GROUP BY rid`).all().map(x => [int(x.rid), int(x.b)]));
    return R.filter(r => (cnt.get(int(r.id)) || 0) > 0).map(r => ({ rid: int(r.id), jc: int(r.jc), plate: S(r.plate), model: S(r.model), n: cnt.get(int(r.id)) || 0, done: S(r.done_at).slice(0, 16),
      pick: r.pick_at ? { at: S(r.pick_at).slice(0, 16), by: S(r.pick_by) } : null, can: pk }));
  } catch (e) { console.error('Workflow, ready for pickup:', e.message); return []; }
}
function picked(user, rid) {
  if (!canPP(user)) throw fail(403, 'Only the parts login (Prasad) marks the parts collected.');
  const d = tbl('prf_req', 'pick_at');
  if (!d) throw fail(409, 'The admin panel does not have this yet: the owner runs the update first.');
  const r = d.prepare('SELECT id, plate, done_at, pick_at FROM prf_req WHERE id = ?').get(int(rid));
  if (!r || !r.done_at) throw fail(409, 'These parts are not all on the bill yet.');
  if (r.pick_at) throw fail(409, 'Collected already.');
  d.prepare('UPDATE prf_req SET pick_at = ?, pick_by = ? WHERE id = ? AND pick_at IS NULL').run(stamp(), who(user), int(rid));
  return { msg: `${S(r.plate) || 'The parts'}: collected from the counter.` };
}

// ---------------- For checking (Sam 4 Dec, inventory points, 4): Prasad's push of a part only to try it on the bike ------------
// The billing row is a request as always; prf_chk tells the admin panel's parts flow it is For checking (billwrite.js). After
// Saniya's Part ready the part is out: Prasad sees Return due to the counter; after her Received back he taps Given to the counter.
const chkOn = () => !!(tbl('prf_chk') && tbl('prf_req', 'chk') && tbl('prf_item', 'cr_at'));
function chkAdd(spr, user, at) {
  const d = chkOn() ? adb() : null;
  if (!d || !(int(spr) > 0)) return false;
  d.prepare('INSERT OR IGNORE INTO prf_chk (spr, by, at) VALUES (?, ?, ?)').run(int(spr), who(user), S(at));
  d.prepare('UPDATE prf_req SET chk = 1 WHERE id = ? AND chk = 0').run(int(spr));
  return true;
}
// the parts out for checking not given to the counter yet (none back at the counter, none on the job card)
function chkList(jc) {
  if (!chkOn()) return [];
  try {
    const L = adb().prepare(`SELECT r.id AS rid, r.jc, r.plate, r.model, i.k, i.name, i.pn, i.q, i.san_by, i.rd_at, i.rd_by, i.rb_at, i.rb_by, i.gb_at
        FROM prf_item i JOIN prf_req r ON r.id = i.rid WHERE r.chk = 1 AND r.gone = 0 AND i.rd_at IS NOT NULL AND i.add_at IS NULL AND i.nf_at IS NULL
        AND i.gv_at IS NULL AND i.cr_at IS NULL${jc ? ' AND r.jc = ?' : ''} ORDER BY i.rd_at, r.id LIMIT 100`).all(...(jc ? [int(jc)] : []));
    return L.map(x => ({ rid: int(x.rid), k: String(x.k ?? ''), jc: int(x.jc), plate: S(x.plate), model: S(x.model), name: S(x.name), pn: S(x.pn), q: int(x.q) || 1,
      to: S(x.san_by), out: S(x.rd_at).slice(0, 16), back: x.rb_at ? { at: S(x.rb_at).slice(0, 16), by: S(x.rb_by) } : null }));
  } catch (e) { console.error('Workflow, for checking:', e.message); return []; }
}
function given(user, b) {
  if (!canPP(user)) throw fail(403, 'Only the parts login (Prasad) taps Given to the counter.');
  if (!chkOn()) throw fail(409, 'The admin panel does not have this yet: the owner runs the update first.');
  const rid = int(b.rid), k = String(b.k ?? '');
  const it = adb().prepare('SELECT i.name, i.rb_at, i.gv_at, i.add_at, i.cr_at FROM prf_item i JOIN prf_req r ON r.id = i.rid WHERE i.rid = ? AND i.k = ? AND r.chk = 1').get(rid, k);
  if (!it) throw fail(404, 'This part is not out for checking.');
  if (it.add_at) throw fail(409, `${S(it.name)} went on the job card: nothing to give back.`);
  if (it.gv_at || it.cr_at) throw fail(409, `${S(it.name)} is given to the counter already.`);
  if (!it.rb_at) throw fail(409, `Give ${S(it.name)} to Saniya first: she taps Received back, then you tap Given to the counter.`);
  adb().prepare('UPDATE prf_item SET gv_at = ?, gv_by = ? WHERE rid = ? AND k = ? AND rb_at IS NOT NULL AND gv_at IS NULL').run(stamp(), who(user), rid, k);
  return { msg: `${S(it.name)}: given to the counter.` };
}

// ---------------- the customer's app (its integration API, as server/partask.js) --------------------------------------------
const appOn = () => /^https?:\/\/[^\s]+$/.test(env('APP_API_URL')) && env('APP_API_KEY').length >= 24;
async function appCall(method, url, body) {
  let r;
  try {
    r = await fetch(env('APP_API_URL').replace(/\/+$/, '') + url, {
      method, headers: { 'x-api-key': env('APP_API_KEY'), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000),
    });
  } catch { throw Object.assign(new Error('The customer\'s app did not answer.'), { code: 'down' }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j && j.error && j.error.message) || `The customer's app answered ${r.status}.`), { code: (j && j.error && j.error.code) || 'http_' + r.status, http: r.status });
  return j;
}

// ---------------- the slots: one hour from 10 to 7, the app's places (2 online bookings a slot) -----------------------------
const OPEN_H = 10, CLOSE_H = 19, DAYS_N = 7;
const h12 = h => (h % 12) || 12, mer = h => (h % 24 < 12 ? 'AM' : 'PM');
const slotLabel = h => (mer(h) === mer(h + 1) ? `${h12(h)}–${h12(h + 1)} ${mer(h + 1)}` : `${h12(h)} ${mer(h)}–${h12(h + 1)} ${mer(h + 1)}`);
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const istIso = (day, h) => new Date(`${day}T${pad(h)}:00:00+05:30`).toISOString();
function localSlots() {
  const now = Date.now(), base = new Date(Date.now() + 19800000);
  return Array.from({ length: DAYS_N }, (_, i) => {
    const dd = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + i, 12)), day = dd.toISOString().slice(0, 10);
    return { date: day, weekday: WD[dd.getUTCDay()], day: dd.getUTCDate(), slots: Array.from({ length: CLOSE_H - OPEN_H }, (_, k) => {
      const h = OPEN_H + k, start = istIso(day, h);
      return { start, end: istIso(day, h + 1), label: slotLabel(h), left: null, state: Date.parse(start) <= now ? 'past' : 'open' };
    }) };
  });
}
async function slots() {
  if (appOn()) {
    try {
      const d = await appCall('GET', '/integration/v1/slots');
      if (Array.isArray(d) && d.length) return { app: true, days: d };
    } catch (e) { if (e.http !== 404) console.error('Workflow, the app\'s slots:', e.message); }
  }
  return { app: false, days: localSlots() };
}
// "5 Dec, 11 AM–12 PM" of a slot's start
function slotText(startIso) {
  const t = new Date(Date.parse(startIso) + 19800000), h = t.getUTCHours();
  return `${t.getUTCDate()} ${C.MONTHS[t.getUTCMonth()].slice(0, 3)}, ${slotLabel(h)}`;
}

// ---------------- Flow 2: the calls of the online bookings ------------------------------------------------------------------
const RES = { confirmed: 'Confirmed', rnr: 'RNR (rang, no answer)', busy: 'Busy / call cut', off: 'Switched off / not reachable', later: 'Call back later',
  cancel: 'Customer cancelled', push: 'Pushed to reception', slot: 'Slot changed', again: 'Follow up again', notcoming: 'Not coming' };
const NA = ['rnr', 'busy', 'off'];
const NOT_COMING = ['Not needed now', 'Went to another shop', 'Price', 'Vehicle sold', 'Wrong number', 'Other'];
function bkRows() { local(); return new Map(db.all('SELECT * FROM wf_bk').map(r => [int(r.bk), r])); }
function callsOf(ids) {
  const m = new Map();
  if (!ids.length) return m;
  local();
  for (const r of db.all(`SELECT * FROM wf_bkc WHERE bk IN (${ids.map(int).join(',')}) ORDER BY id`)) {
    const k = int(r.bk);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push({ at: S(r.at).slice(0, 16), by: S(r.by), res: S(r.res), note: S(r.note) });
  }
  return m;
}
function bkView(b, w, calls) {
  return { id: b.id, n: b.n, ph: b.ph, type: b.type, mode: b.pick === 'home' ? 'pickup' : 'visit', addr: b.addr, bike: b.bike, note: b.note, at: b.at, sched: b.sched, f: b.f,
    ab: b.ab, ...(b.lat !== undefined ? { lat: b.lat, lng: b.lng } : {}),
    st: w ? S(w.st) : 'new', na: w ? int(w.na) : 0, tries: w ? int(w.tries) : 0, cb: w ? S(w.cb_at).slice(0, 16) : '', fu: w ? S(w.fu_at).slice(0, 16) : '',
    rec: w && w.rec_at ? { at: S(w.rec_at).slice(0, 16), by: S(w.rec_by) } : null, done: w && w.done_at ? { at: S(w.done_at).slice(0, 16), by: S(w.done_by) } : null,
    why: w ? S(w.why) : '', wnote: w ? S(w.note) : '', slot: w ? S(w.slot) : '', calls: calls || [] };
}
// the bookings of the last 14 days (or booked for today on), and every one with a call note
function bkList() {
  const v = V(), now = C.now(), since = C.ymd(C.addDays(now, -14)), today = C.ymd(now), W = bkRows();
  const L = v.bookings.filter(b => b.f !== 'converted' && b.f !== '' && (b.at.slice(0, 10) >= since || (b.sched && b.sched >= today) || W.has(b.id)));
  const calls = callsOf(L.map(b => b.id));
  return { v, now, today, list: L.map(b => bkView(b, W.get(b.id), calls.get(b.id))) };
}
const toCall = b => b.f === 'pending' && !['conf', 'rec', 'cancel'].includes(b.st);
const dueFu = (b, nowS) => b.f === 'pending' && b.st === 'rec' && (!b.fu || b.fu <= nowS);
function callsPage(user) {
  if (!canCalls(user)) throw fail(403, 'For Rihan\'s login, Sultan and the owners.');
  const { now, today, list } = bkList();
  return { now: C.stamp(now), today, write: bkWrite(), app: appOn(), res: RES, why: NOT_COMING, list };
}
function fuPage(user) {
  if (!canFu(user)) throw fail(403, 'For Misba\'s login, Sultan and the owners.');
  const { now, today, list } = bkList();
  return { now: C.stamp(now), today, write: bkWrite(), app: appOn(), res: RES, why: NOT_COMING, list: list.filter(b => b.rec) };
}
// the nav's counts: what waits for this login
function counts(user) {
  const out = { calls: null, fu: null, rev: null, pp: null };
  if (!live.view()) return out;
  try {
    if (canCalls(user) || canFu(user)) {
      const { now, list } = bkList(), nowS = C.stamp(now);
      if (canCalls(user)) out.calls = list.filter(b => toCall(b) && (b.st !== 'later' || !b.cb || b.cb <= nowS)).length;
      if (canFu(user)) out.fu = list.filter(b => dueFu(b, nowS)).length;
    }
    if (isAdv(user)) { const r = reviews(); out.rev = r.ready ? r.list.length : null; }
    if (canPP(user)) out.pp = ppList().filter(x => !x.pick).length + chkList().length;
  } catch (e) { if (e.status !== 409) console.error('Workflow, counts:', e.message); }
  return out;
}
function bkOf(id) {
  const v = V(), n = int(id), b = v.bookings.find(x => x.id === n);
  if (!b) throw fail(404, 'This booking is not in the list.');
  if (b.f === 'converted') throw fail(409, 'A job card is made for this booking already.');
  return b;
}
// the billing's booking: confirmed (a visit) or cancelled, as the online bookings page does; false when the login may not
async function bkStatus(id, st) {
  if (!bkWrite()) return false;
  await NJ.db.ready();
  const not = st === 'confirmed' ? "'converted','cancelled','confirmed'" : "'converted','cancelled'";
  const out = (await NJ.db.mysql(`UPDATE \`a_service_bookings\` SET status='${st}' WHERE id=${int(id)} AND status NOT IN (${not});\nSELECT ROW_COUNT();`)).trim().split('\n');
  live.tick();
  return int(out[out.length - 1]) > 0;
}
function note(bk, by, res, txt, t) { local(); db.run('INSERT INTO wf_bkc (bk, at, by, res, note) VALUES (?, ?, ?, ?, ?)', bk, t, by, res, txt || null); }
function put(bk, f) {
  local();
  db.run('INSERT INTO wf_bk (bk) VALUES (?) ON CONFLICT(bk) DO NOTHING', bk);
  for (const [k, v] of Object.entries(f)) db.run(`UPDATE wf_bk SET ${k} = ? WHERE bk = ?`, v, bk);
}
const BK_BUSY = new Set();
async function once(id, fn) {
  const k = int(id);
  if (BK_BUSY.has(k)) throw fail(409, 'This booking is being saved just now.');
  BK_BUSY.add(k);
  try { return await fn(); } finally { BK_BUSY.delete(k); }
}
const atOf = v => { const m = String(v ?? '').match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/); return m ? `${m[1]} ${m[2]}:${m[3]}` : ''; };
// Rihan's call (and Sultan's or the owner's): the result of one try
async function call(user, id, b) {
  if (!canCalls(user)) throw fail(403, 'Only Rihan\'s login, Sultan and the owners write the calls.');
  const res = S(b.res);
  if (!['confirmed', 'rnr', 'busy', 'off', 'later', 'cancel'].includes(res)) throw fail(400, 'Pick what the call was.');
  return once(id, async () => {
    const bk = bkOf(id), now = C.now(), t = C.stamp(now), by = who(user), txt = cut(b.note, 300);
    if (bk.f === 'cancelled' && res !== 'cancel') throw fail(409, 'This booking is cancelled.');
    const w = (local(), db.one('SELECT * FROM wf_bk WHERE bk = ?', bk.id) || null);
    if (w && w.st === 'rec' && !user.fu && !isMgr(user)) throw fail(409, 'This booking is with reception now.');
    let cb = '', why = '';
    if (res === 'later') { cb = atOf(b.at); if (!cb || cb <= t) throw fail(400, 'Pick when to call back (a time later today or another day).'); }
    if (res === 'cancel') { why = cut(b.why, 120); if (!why) throw fail(400, 'Write why the customer cancelled.'); }
    let msg = '', warn = '';
    if (res === 'confirmed') {
      if (bk.pick === 'home') msg = 'Confirmed. Now Accept it on Pickups: the customer gets the pickup code.';
      else if (bk.f === 'pending') { const ok = await bkStatus(bk.id, 'confirmed').catch(e => { warn = e.message; return false; }); msg = ok ? 'Confirmed. The advisors see it as Confirmed.' : 'Confirmed here.'; if (!ok && !warn && !bkWrite()) warn = 'The online bookings list is not changed from this panel yet (bash /root/bs-erp-update.sh pickup).'; }
      else msg = 'Confirmed.';
    } else if (res === 'cancel') {
      const ok = await bkStatus(bk.id, 'cancelled').catch(e => { warn = e.message; return false; });
      msg = ok ? 'Cancelled. The customer\'s app booking is cancelled too.' : 'Cancelled here.';
      if (!ok && !warn && !bkWrite()) warn = 'The online bookings list is not changed from this panel yet (bash /root/bs-erp-update.sh pickup).';
    }
    const na = (w ? int(w.na) : 0) + (NA.includes(res) ? 1 : 0);
    db.tx(() => {
      note(bk.id, by, res, [why, txt, cb ? 'call back ' + cb : ''].filter(Boolean).join(' · '), t);
      put(bk.id, { tries: (w ? int(w.tries) : 0) + 1, na, last_at: t, last_res: res, last_by: by,
        st: res === 'confirmed' ? 'conf' : res === 'cancel' ? 'cancel' : res === 'later' ? 'later' : (w && ['later', 'rec'].includes(w.st) ? w.st : 'new'),
        ...(res === 'later' ? { cb_at: cb } : {}), ...(res === 'confirmed' || res === 'cancel' ? { done_at: t, done_by: by } : {}), ...(why ? { why } : {}), ...(txt ? { note: txt } : {}) });
    });
    if (!msg) msg = NA.includes(res) ? (na >= 3 ? `${RES[res]} saved. ${na} tries without an answer: push it to reception.` : `${RES[res]} saved (${na} of 3 tries).`) : `Call back ${cb.slice(11)}${cb.slice(0, 10) !== C.ymd(now) ? ' on ' + cb.slice(8, 10) + '-' + cb.slice(5, 7) : ''}.`;
    return { msg, warn };
  });
}
async function push(user, id) {
  if (!canCalls(user)) throw fail(403, 'Only Rihan\'s login, Sultan and the owners push a booking to reception.');
  return once(id, async () => {
    const bk = bkOf(id), w = (local(), db.one('SELECT * FROM wf_bk WHERE bk = ?', bk.id) || null);
    if (bk.f !== 'pending') throw fail(409, 'This booking does not wait for a call any more.');
    if (w && w.st === 'rec') throw fail(409, 'It is with reception already.');
    if (!(w && int(w.na) >= 3) && !isMgr(user)) throw fail(409, 'Push to reception after 3 tries without an answer.');
    const t = C.stamp(C.now()), by = who(user);
    db.tx(() => { note(bk.id, by, 'push', '', t); put(bk.id, { st: 'rec', rec_at: t, rec_by: by, fu_at: t }); });
    return { msg: 'Pushed to reception: Misba follows it up today.' };
  });
}
// Misba: Confirmed, Follow up again, Not coming
async function fuAct(user, id, act, b) {
  if (!canFu(user)) throw fail(403, 'Only Misba\'s login, Sultan and the owners follow up the bookings.');
  if (!['confirmed', 'again', 'notcoming'].includes(act)) throw fail(404, 'Not found.');
  return once(id, async () => {
    const bk = bkOf(id), w = (local(), db.one('SELECT * FROM wf_bk WHERE bk = ?', bk.id) || null);
    if (!w || !w.rec_at) throw fail(409, 'This booking is not with reception.');
    if (w.st !== 'rec') throw fail(409, 'This follow-up is closed already.');
    const now = C.now(), t = C.stamp(now), by = who(user), txt = cut(b.note, 300);
    let msg = '', warn = '';
    if (act === 'again') {
      const at = atOf(b.at);
      if (!at || at <= t) throw fail(400, 'Pick the day and time of the next call (later than now).');
      db.tx(() => { note(bk.id, by, 'again', [at, txt].filter(Boolean).join(' · '), t); put(bk.id, { fu_at: at, last_at: t, last_res: 'again', last_by: by, tries: int(w.tries) + 1, ...(txt ? { note: txt } : {}) }); });
      return { msg: `Follow up again ${at.slice(8, 10)}-${at.slice(5, 7)} ${at.slice(11)}.` };
    }
    if (act === 'notcoming') {
      const why = S(b.why);
      if (!NOT_COMING.includes(why)) throw fail(400, 'Pick why the customer is not coming.');
      if (why === 'Other' && !txt) throw fail(400, 'Write the reason.');
      const ok = await bkStatus(bk.id, 'cancelled').catch(e => { warn = e.message; return false; });
      db.tx(() => { note(bk.id, by, 'notcoming', [why, txt].filter(Boolean).join(' · '), t); put(bk.id, { st: 'cancel', why, done_at: t, done_by: by, last_at: t, last_res: 'notcoming', last_by: by, tries: int(w.tries) + 1, ...(txt ? { note: txt } : {}) }); });
      msg = ok ? 'Closed: not coming. The customer\'s app booking is cancelled too.' : 'Closed: not coming.';
      return { msg, warn };
    }
    if (bk.f === 'cancelled') throw fail(409, 'This booking is cancelled.');
    if (bk.pick !== 'home' && bk.f === 'pending') await bkStatus(bk.id, 'confirmed').catch(e => { warn = e.message; return false; });
    db.tx(() => { note(bk.id, by, 'confirmed', txt, t); put(bk.id, { st: 'conf', done_at: t, done_by: by, last_at: t, last_res: 'confirmed', last_by: by, tries: int(w.tries) + 1, ...(txt ? { note: txt } : {}) }); });
    return { msg: bk.pick === 'home' ? 'Confirmed. Rihan accepts the pickup: the customer gets the pickup code.' : 'Confirmed.', warn };
  });
}
// Change slot: one of the one-hour slots (a full one cannot be taken); the customer's app booking moves with a notice
async function moveSlot(user, id, b) {
  if (!canCalls(user) && !canFu(user)) throw fail(403, 'Only Rihan\'s and Misba\'s logins, Sultan and the owners change a slot.');
  return once(id, async () => {
    const bk = bkOf(id);
    if (bk.f === 'cancelled') throw fail(409, 'This booking is cancelled.');
    const start = S(b.start);
    if (!Number.isFinite(Date.parse(start))) throw fail(400, 'Pick the new slot.');
    const { app, days } = await slots();
    const sl = days.flatMap(d => (d.slots || []).map(s => ({ ...s, date: d.date }))).find(s => Date.parse(s.start) === Date.parse(start));
    if (!sl) throw fail(400, 'This slot is not open for booking: pick another.');
    if (sl.state === 'past') throw fail(409, 'This slot has started: pick a later one.');
    if (sl.state === 'full') throw fail(409, 'This slot is full: pick another.');
    let moved = false, warn = '';
    if (app) {
      let job = null;
      try { job = await appCall('GET', `/integration/v1/old-bookings/${bk.id}`); } catch (e) { if (e.http !== 404) throw fail(502, `${e.message} Try again.`); }
      if (job && job.id) {
        try { await appCall('PATCH', `/integration/v1/job-cards/${encodeURIComponent(job.id)}/assignment`, { slotStart: sl.start, slotEnd: sl.end }); moved = true; }
        catch (e) { throw fail(e.code === 'job_closed' ? 409 : 502, e.code === 'job_closed' ? 'The customer\'s app booking is closed: it cannot move.' : `${e.message} Try again.`); }
      }
    }
    if (bkWrite()) {
      try { await NJ.db.mysql(`UPDATE \`a_service_bookings\` SET scheduled_for='${sl.date}' WHERE id=${bk.id} AND status NOT IN ('converted','cancelled');`); live.tick(); }
      catch (e) { warn = 'The day in the online bookings list did not change: ' + e.message; }
    }
    const t = C.stamp(C.now()), by = who(user), txt = slotText(sl.start);
    db.tx(() => { note(bk.id, by, 'slot', txt, t); put(bk.id, { slot: txt, slot_at: t, slot_by: by }); });
    return { msg: `Moved to ${txt}.${moved ? ' The customer\'s app shows "Your booking moved to ' + txt + '".' : ''}`, warn };
  });
}

// ---------------- the routes (before the panel's "read only" rule) ---------------------------------------------------------
const localOnly = req => /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(String(req.socket.remoteAddress || '')) && !req.headers['x-forwarded-for'] && !req.headers['x-real-ip'] && !req.headers.forwarded;
function routes(app, requireUser) {
  const wrap = fn => (req, res) => Promise.resolve().then(() => fn(req)).then(v => res.json(v), e => {
    const status = e.status && e.status < 600 ? e.status : 500;
    if (status === 500) console.error('Workflow:', e);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : String(e.message).replace(/^The billing database answered:/, 'The database answered:') });
  });
  const body = req => (req.body && typeof req.body === 'object' ? req.body : {});
  // the admin panel's Pending vehicles and Reviews (this machine only)
  const pub = fn => (req, res) => { if (!localOnly(req)) return res.status(404).type('text/plain').send('Not found.'); res.setHeader('Cache-Control', 'no-store'); return wrap(fn)(req, res); };
  app.get('/api/pub/pending', pub(() => pending()));
  app.get('/api/pub/reviews', pub(() => reviews()));
  app.get('/api/wf/me', requireUser, wrap(req => ({ counts: counts(req.user), fu: !!req.user.fu, calls: canCalls(req.user), fuOn: canFu(req.user), adv: isAdv(req.user), pp: canPP(req.user), why: RET_WHY })));
  app.get('/api/wf/reviews', requireUser, wrap(req => { if (!isAdv(req.user)) throw fail(403, 'For the advisors, Sultan and the owners.'); return reviews(); }));
  app.get('/api/wf/pending', requireUser, wrap(req => { if (!isAdv(req.user)) throw fail(403, 'For the advisors, Sultan and the owners.'); return pending(); }));
  app.get('/api/wf/jc/:id', requireUser, wrap(req => jcInfo(req.user, req.params.id)));
  app.post('/api/wf/jc/:id/complete', requireUser, wrap(req => complete(req.user, req.params.id, body(req))));
  app.post('/api/wf/jc/:id/reopen', requireUser, wrap(req => reopen(req.user, req.params.id)));
  app.get('/api/wf/bk', requireUser, wrap(req => callsPage(req.user)));
  app.get('/api/wf/fu', requireUser, wrap(req => fuPage(req.user)));
  app.get('/api/wf/slots', requireUser, wrap(req => { if (!canCalls(req.user) && !canFu(req.user)) throw fail(403, 'Not for this login.'); return slots(); }));
  app.post('/api/wf/bk/:id/call', requireUser, wrap(req => call(req.user, req.params.id, body(req))));
  app.post('/api/wf/bk/:id/push', requireUser, wrap(req => push(req.user, req.params.id)));
  app.post('/api/wf/bk/:id/slot', requireUser, wrap(req => moveSlot(req.user, req.params.id, body(req))));
  app.post('/api/wf/fu/:id/slot', requireUser, wrap(req => moveSlot(req.user, req.params.id, body(req))));
  app.post('/api/wf/fu/:id/:act', requireUser, wrap(req => fuAct(req.user, req.params.id, req.params.act, body(req))));
  app.get('/api/wf/pp', requireUser, wrap(req => { if (!canPP(req.user)) throw fail(403, 'For the parts login.'); return { list: ppList(), chk: chkList(), chkOn: chkOn() }; }));
  app.post('/api/wf/pp/:rid/picked', requireUser, wrap(req => picked(req.user, req.params.rid)));
  app.post('/api/wf/chk/given', requireUser, wrap(req => given(req.user, body(req))));
}
function start() {
  if (!on()) return [];
  const t = setInterval(() => { retSync(); }, 60000);
  setTimeout(() => { retSync(); }, 8000).unref();
  return [t];
}

module.exports = { on, flag, routes, start, retAdd, RET_WHY, pending, reviews, chkOn, chkAdd, mechOff, ppItems, _: { waitOf, slotLabel, localSlots, slotText, lockFrom, tbl, retSync, NOT_COMING, RES } };
