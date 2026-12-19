'use strict';
const crypto = require('node:crypto');
const express = require('express');
const db = require('./db');
const auth = require('./auth');
const store = require('./store');
const C = require('./clock');
const { seed } = require('./seed');

const router = express.Router();
const { requireUser, requireRole } = auth;

function clock() {
  const d = C.now();
  return { today: C.dmy(d), now: C.clock(d), long: C.long(d), month: `${C.MONTHS[d.getMonth()]} ${d.getFullYear()}`, wd: C.workingDays(d), demo: !!process.env.DEMO_CLOCK };
}

// ---- sign in -------------------------------------------------------------
router.post('/login', (req, res) => {
  const { phone, pin } = req.body || {};
  const r = auth.login(phone, pin);
  if (r.error) return res.status(r.status).json({ error: r.error });
  res.setHeader('Set-Cookie', auth.cookieHeader(r.cookie, auth.SESSION_DAYS * 86400));
  res.json({ me: r.me });
});

router.post('/logout', (req, res) => {
  auth.logout(req);
  res.setHeader('Set-Cookie', auth.cookieHeader('', 0));
  res.json({ ok: true });
});

// ---- gadbad alerts from the Bike Pharma spares portal (server to server) -------
// The spares portal sends: POST /api/alerts/incoming with header X-Alert-Key: <ALERT_KEY>
// body {kind: 'cancel' | 'stock' | 'disc', ref, who, detail, amt}
const ALERT_KINDS = ['cancel', 'stock', 'disc'];
// Both incoming endpoints need the shared key in the X-Alert-Key header
function spareKey(req, res) {
  const key = process.env.ALERT_KEY || '';
  if (!key) { res.status(503).json({ error: 'Alerts are not switched on. Set ALERT_KEY on this server.' }); return false; }
  const got = Buffer.from(String(req.headers['x-alert-key'] || '')), want = Buffer.from(key);
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) { res.status(401).json({ error: 'Wrong alert key.' }); return false; }
  return true;
}
const text = (v, n) => String(v ?? '').trim().slice(0, n);

router.post('/alerts/incoming', (req, res) => {
  if (!spareKey(req, res)) return;
  const b = req.body || {};
  if (!ALERT_KINDS.includes(b.kind)) return res.status(400).json({ error: `kind must be one of: ${ALERT_KINDS.join(', ')}.` });
  if (!text(b.ref, 120)) return res.status(400).json({ error: 'ref (bill number or part name) is needed.' });
  const amt = Number(b.amt);
  const d = C.now();
  // extId (optional): the sender's own id for the alert. The same one sent again (its answer was lost) is not a second alert (round 6)
  const extId = text(b.extId, 200);
  const id = db.tx(() => {
    const list = store.readCollection('alerts') || [];
    const had = extId && list.find(a => a.extId === extId);
    if (had) return had.id;
    const alert = { id: Math.max(0, ...list.map(a => a.id)) + 1, kind: b.kind, ref: text(b.ref, 120), who: text(b.who, 80) || 'Bike Pharma counter',
      detail: text(b.detail, 400), amt: Number.isFinite(amt) && amt > 0 ? Math.round(amt) : 0, at: `Today ${C.clock(d)}`, date: C.dmy(d), st: 'open', ...(extId ? { extId } : {}) };
    list.unshift(alert);
    store.writeCollection('alerts', list, null);
    db.run('INSERT INTO audit_log (at, action, collection, detail) VALUES (?,?,?,?)', C.stamp(d), 'alert received', 'alerts', `${alert.kind} ${alert.ref}`);
    db.setSetting('revision', store.revision() + 1);
    return alert.id;
  });
  res.status(201).json({ id });
});

// Owner approvals asked by the spares portal. They show on the admin's Approvals page.
// POST body {type: 'discount' | 'order' | 'writeoff' | 'margin', extId, ref, by, detail, amt, pct}
// extId is the spares portal's own request id: sending it again does not add a second request.
// The spares portal reads the decision with GET /api/approvals/incoming/:extId
const APPROVAL_TYPES = { discount: 'Big discount', order: 'Order above budget', writeoff: 'Stock write-off', margin: 'Low margin' };
router.post('/approvals/incoming', (req, res) => {
  if (!spareKey(req, res)) return;
  const b = req.body || {};
  if (!APPROVAL_TYPES[b.type]) return res.status(400).json({ error: `type must be one of: ${Object.keys(APPROVAL_TYPES).join(', ')}.` });
  const extId = text(b.extId, 80), ref = text(b.ref, 120);
  if (!extId) return res.status(400).json({ error: 'extId (your request id) is needed.' });
  if (!ref) return res.status(400).json({ error: 'ref (bill, order or part) is needed.' });
  const amt = Number(b.amt), pct = Number(b.pct);
  const d = C.now();
  const out = db.tx(() => {
    const list = store.readCollection('approvals') || [];
    const old = list.find(a => a.src === 'Bike Pharma' && a.extId === extId);
    if (old) return { id: old.id, st: old.st, existed: true };
    const ap = { id: Math.max(0, ...list.map(a => a.id)) + 1, type: APPROVAL_TYPES[b.type], ref, by: text(b.by, 80) || 'Spares Sales Manager',
      detail: text(b.detail, 400), amt: Number.isFinite(amt) && amt > 0 ? Math.round(amt) : 0, at: `Today ${C.clock(d)}`, date: C.dmy(d),
      st: 'pending', src: 'Bike Pharma', extId };
    if (Number.isFinite(pct) && pct > 0) ap.pct = Math.round(pct * 10) / 10;
    list.unshift(ap);
    store.writeCollection('approvals', list, null);
    db.run('INSERT INTO audit_log (at, action, collection, detail) VALUES (?,?,?,?)', C.stamp(d), 'approval asked', 'approvals', `${ap.type} ${ap.ref} (Bike Pharma)`);
    db.setSetting('revision', store.revision() + 1);
    return { id: ap.id, st: ap.st };
  });
  res.status(out.existed ? 200 : 201).json({ id: out.id, st: out.st });
});

router.get('/approvals/incoming/:extId', (req, res) => {
  if (!spareKey(req, res)) return;
  const ap = (store.readCollection('approvals') || []).find(a => a.src === 'Bike Pharma' && a.extId === req.params.extId);
  if (!ap) return res.status(404).json({ error: 'No such request.' });
  // st: pending | approved | rejected; note: why the owner said no (Spares and Supervisor show it)
  res.json({ id: ap.id, st: ap.st, by: ap.dec || null, ...(ap.note ? { note: ap.note } : {}) });
});

// Job card reopen and bill corrections from the service portal (Saniya). Ganesh or the owner decides in Approvals.
// POST /api/requests/incoming (X-Alert-Key)
//   {kind:'reopen', no, jc, plate, model, by, why}
//   {kind:'billfix', no, bill, jc, by, why, lines:[[name, amount]], diff}
// GET  /api/requests/incoming/:kind/:no  -> {st: asked|ok|no|done, okBy, okAt}. On 'ok' the service portal opens the
//      job card again (closed = null) or changes the bill, then POST /api/requests/incoming/billfix/:no/done.
const REQ_KINDS = ['reopen', 'billfix'];
router.post('/requests/incoming', (req, res) => {
  if (!spareKey(req, res)) return;
  const b = req.body || {};
  if (!REQ_KINDS.includes(b.kind)) return res.status(400).json({ error: 'kind must be reopen or billfix.' });
  const no = text(b.no, 30), why = text(b.why, 400);
  if (!no) return res.status(400).json({ error: 'no (the request number) is needed.' });
  if (!why) return res.status(400).json({ error: 'A reason is needed.' });
  const d = C.now();
  // src: which portal asked (round 8: Saniya's desk, the advisor portal or the cashier portal all ask here)
  const src = text(req.headers['x-portal'], 20);
  const row = { no, by: text(b.by, 80) || 'Service portal', at: `Today ${C.clock(d)}`, date: C.dmy(d), why, st: 'asked', ...(src ? { src } : {}) };
  if (b.kind === 'reopen') {
    if (!text(b.jc, 30)) return res.status(400).json({ error: 'jc (job card number) is needed.' });
    Object.assign(row, { jc: text(b.jc, 30), plate: text(b.plate, 20), model: text(b.model, 60) });
  } else {
    const lines = Array.isArray(b.lines) ? b.lines.filter(l => Array.isArray(l) && Number.isFinite(Number(l[1]))).slice(0, 30).map(l => [text(l[0], 120), Math.round(Number(l[1]))]) : [];
    if (!text(b.bill, 30) || !lines.length) return res.status(400).json({ error: 'bill and at least one line [name, amount] are needed.' });
    Object.assign(row, { bill: text(b.bill, 30), jc: text(b.jc, 30), lines, diff: lines.reduce((t, l) => t + l[1], 0) });
  }
  const out = db.tx(() => {
    const list = store.readCollection(b.kind) || [];
    const old = list.find(x => x.no === no);
    if (old) return { status: 200, st: old.st };
    list.unshift(row);
    store.writeCollection(b.kind, list, null);
    db.run('INSERT INTO audit_log (at, action, collection, detail) VALUES (?,?,?,?)', C.stamp(d), 'request received', b.kind, `${no} ${row.jc || row.bill}`);
    db.setSetting('revision', store.revision() + 1);
    return { status: 201, st: 'asked' };
  });
  res.status(out.status).json({ no, st: out.st });
});
router.get('/requests/incoming/:kind/:no', (req, res) => {
  if (!spareKey(req, res)) return;
  if (!REQ_KINDS.includes(req.params.kind)) return res.status(404).json({ error: 'No such list.' });
  const x = (store.readCollection(req.params.kind) || []).find(r => r.no === req.params.no);
  if (!x) return res.status(404).json({ error: 'No such request.' });
  res.json({ no: x.no, st: x.st, okBy: x.okBy || null, okAt: x.okAt || null, ...(x.noWhy ? { note: x.noWhy } : {}), ...(x.doneNo ? { doneNo: x.doneNo, mode: x.mode || null } : {}) });
});
// Round 8: the admin panel is the one approver. The cashier and Saniya's desk read every answer here each minute, so a
// reopen the advisor asked also holds / opens the job card at the cashier and on Saniya's desk.
// GET /api/requests/list (X-Alert-Key) -> {reqs: [{kind, no, jc, bill, by, why, st, okBy, okAt, note, src, doneNo}]}, newest 300
router.get('/requests/list', (req, res) => {
  if (!spareKey(req, res)) return;
  const pick = kind => (store.readCollection(kind) || []).slice(0, 150).map(x => ({ kind, no: x.no, date: x.date || null, jc: x.jc || null, ...(x.bill ? { bill: x.bill } : {}), by: x.by, why: x.why,
    st: x.st, okBy: x.okBy || null, okAt: x.okAt || null, ...(x.noWhy ? { note: x.noWhy } : {}), ...(x.src ? { src: x.src } : {}), ...(x.doneNo ? { doneNo: x.doneNo } : {}) }));
  res.json({ reqs: [...pick('reopen'), ...pick('billfix')] });
});
// The Cashier panel reads the real bills + job cards of the Bike Surgeon service counter (Sam 6 Nov: Misba's cashier panel on real data)
// GET /api/feed/cashier (X-Alert-Key) -> {live, at, v, invoices: Bike Surgeon bills of the last 40 days, jobs: today's + still open job cards}
// ?v=<the v it holds>: nothing changed = {same: true, v} (the Cashier asks every few seconds, the lists come only on a change)
router.get('/feed/cashier', (req, res) => {
  if (!spareKey(req, res)) return;
  const C = require('./clock'), ob = require('./oldbill');
  const vs = store.versions(), v = `${vs.invoices || 0}.${vs.jobs || 0}.${C.dmy(C.now())}.${ob.linked() ? 1 : 0}`;
  if (req.query.v && req.query.v === v) return res.json({ same: true, v });
  const k = d => String(d || '').split('-').reverse().join('-');
  const from = k(C.dmy(C.addDays(C.now(), -40)));
  const invoices = (store.readCollection('invoices') || []).filter(b => b.b === 'bs' && k(b.date) >= from);
  const jobs = store.readCollection('jobs') || [];
  res.json({ live: ob.linked(), at: C.stamp ? C.stamp(C.now()) : '', v, invoices, jobs });
});
// The Moto Lab panel reads the real items and bills of the Moto Lab billing (Sam 27 Nov: "all data live, Moto Lab connected")
// GET /api/feed/motolab (X-Alert-Key) -> {live, at, items: [...] (null = not read), bills: [...]}, worked out like the billing
router.get('/feed/motolab', (req, res) => {
  if (!spareKey(req, res)) return;
  const ob = require('./oldbill'), f = ob.motolab();
  res.json({ live: ob.linked() && !!f, at: f ? f.at : '', items: f ? f.items : null, bills: f ? f.bills : [] });
});
// bs-erp-update.sh asks whether each Live floor camera answers this server: GET /api/feed/livecheck (X-Alert-Key)
// -> {bays: [{name, ok, ms, why}], why}; the camera links themselves are not sent
router.get('/feed/livecheck', async (req, res) => {
  if (!spareKey(req, res)) return;
  const billing = require('./billing');
  if (!billing.on()) return res.json({ bays: [], why: 'the old panel link is off' });
  try { res.json(await billing.liveCheck()); } catch (e) { res.json({ bays: [], why: String(e.message).slice(0, 160) }); }
});
// The attendance app's Incentives page (same server, Sam 1 Dec) reads the numbers of a month: GET /api/feed/incentives?month=
// YYYY-MM with the header X-Att-Key: <ATT_FEED_KEY>. bs-erp-update.sh makes the key once, in this panel's .env and in the
// attendance's private folder; the .env is read again when it changed, so the key works without a restart.
let attKey = { at: -1, key: '' };
function attFeedKey() {
  const f = require('node:path').join(__dirname, '..', '.env'), fs = require('node:fs');
  try {
    const at = fs.statSync(f).mtimeMs;
    if (at !== attKey.at) { const m = /^ATT_FEED_KEY=(.*)$/m.exec(fs.readFileSync(f, 'utf8')); attKey = { at, key: m ? m[1].trim().replace(/^(["'])(.*)\1$/, '$2') : '' }; }
  } catch { attKey = { at: -1, key: '' }; }
  return attKey.key || process.env.ATT_FEED_KEY || '';
}
router.get('/feed/incentives', async (req, res) => {
  const key = attFeedKey();
  if (key.length < 32) return res.status(503).json({ error: 'The incentives feed is not switched on yet (no ATT_FEED_KEY on this server).' });
  const got = Buffer.from(String(req.headers['x-att-key'] || '')), want = Buffer.from(key);
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return res.status(401).json({ error: 'Wrong key.' });
  const month = String(req.query.month || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return res.status(400).json({ error: 'Give month=YYYY-MM.' });
  const billing = require('./billing');
  if (!billing.on()) return res.status(503).json({ error: 'The billing link of the admin panel is off.' });
  try { res.json(await billing.incentives(month)); } catch (e) { res.status(502).json({ error: 'The billing could not be read: ' + String(e.message).slice(0, 160) }); }
});
// The Workshop desk reads who is the backup today: GET /api/requests/backup -> {name, ph, setBy, at} or {}
router.get('/requests/backup', (req, res) => {
  if (!spareKey(req, res)) return;
  res.json(store.readCollection('backup') || {});
});
router.post('/requests/incoming/billfix/:no/done', (req, res) => {
  if (!spareKey(req, res)) return;
  const r = db.tx(() => {
    const list = store.readCollection('billfix') || [];
    const x = list.find(y => y.no === req.params.no);
    if (!x) return 404;
    if (x.st === 'done') return 200; // sent again (the desk did not get the first answer): already done, round 6
    if (x.st !== 'ok') return 409;
    // the admin is told which bill settled it (BS-xxxx-A), how, and by whom (round 7)
    const b = req.body || {};
    Object.assign(x, { st: 'done', doneNo: text(b.doneNo, 30) || null, mode: text(b.mode, 10) || null, doneBy: text(b.by, 60) || null, doneAt: text(b.at, 30) || null });
    db.run('INSERT INTO audit_log (at, action, collection, detail) VALUES (?,?,?,?)', C.stamp(C.now()), 'bill correction settled', 'billfix', `${x.no} ${x.doneNo || ''} ${x.mode || ''}`.trim());
    store.writeCollection('billfix', list, null);
    db.setSetting('revision', store.revision() + 1);
    return 200;
  });
  if (r !== 200) return res.status(r).json({ error: r === 404 ? 'No such request.' : 'Only an approved correction can be marked done.' });
  res.json({ no: req.params.no, st: 'done' });
});

// Reports from the Bike Pharma counter portal (14 Oct): warranty claims, rack checks, dead stock ideas,
// garage summaries, cancelled orders with advances returned, and bills made without internet.
// POST /api/import/counter with header X-Alert-Key: <ALERT_KEY>, body {list, rows: [...]}
// Rows are matched by their own number (garage summaries by phone + month): a row sent again replaces the old one.
const COUNTER_LISTS = { claims: 'no', rackc: 'no', deadsug: 'no', gsum: 'ph+month', bookings: 'no', offBills: 'no' };
router.post('/import/counter', (req, res) => {
  if (!spareKey(req, res)) return;
  const { list, rows } = req.body || {};
  const key = COUNTER_LISTS[list];
  if (!key) return res.status(400).json({ error: `list must be one of: ${Object.keys(COUNTER_LISTS).join(', ')}.` });
  if (!Array.isArray(rows) || !rows.length || rows.length > 500) return res.status(400).json({ error: 'rows must be a list of 1 to 500 items.' });
  const idOf = r => key === 'ph+month' ? (r.ph && r.month ? `${r.ph}|${r.month}` : '') : String(r.no || '');
  if (rows.some(r => !r || typeof r !== 'object' || Array.isArray(r) || !idOf(r))) return res.status(400).json({ error: key === 'ph+month' ? 'Every row needs ph and month.' : 'Every row needs its no.' });
  const out = db.tx(() => {
    const cur = store.readCollection(list) || [];
    const at = new Map(cur.map((r, i) => [idOf(r), i]));
    const fresh = new Map();
    let updated = 0;
    for (const r of rows) { const k = idOf(r); if (at.has(k)) { cur[at.get(k)] = r; updated++; } else fresh.set(k, r); }
    const added = fresh.size;
    store.writeCollection(list, [...[...fresh.values()].reverse(), ...cur], null);
    db.run('INSERT INTO audit_log (at, action, collection, detail) VALUES (?,?,?,?)', C.stamp(C.now()), 'counter import', list, `${added} added, ${updated} updated`);
    db.setSetting('revision', store.revision() + 1);
    return { added, updated };
  });
  res.json(out);
});

// Round 8: the workshop numbers come from the Floor Manager (service-portal), which sends its floor every minute.
// POST /api/import/workshop with X-Alert-Key, body {jobs, jobx, spareWait, month: {sales, labour, vehicles, past: {sales:[],
// labour:[], vehicles:[]}, today: {sales, labour, vehicles}, target}, at}. Today / Service floor / Waiting for spares and the
// Bike Surgeon target row then show the Floor Manager's numbers (money on the bill day, as the cashier and the accountant).
// While it is on, those three lists are read-only here (store.js).
router.post('/import/workshop', (req, res) => {
  if (!spareKey(req, res)) return;
  const b = req.body || {};
  const arr = (v, n) => Array.isArray(v) && v.length <= n && v.every(x => x && typeof x === 'object' && !Array.isArray(x));
  if (!arr(b.jobs, 500) || !arr(b.spareWait, 500) || !b.jobx || typeof b.jobx !== 'object' || Array.isArray(b.jobx)) return res.status(400).json({ error: 'Send {jobs: [...], jobx: {...}, spareWait: [...], month: {...}}.' });
  const m = b.month || {};
  const num = v => Math.round(Number(v) || 0);
  const nums = v => (Array.isArray(v) ? v : []).slice(0, 31).map(num);
  const month = { sales: num(m.sales), labour: num(m.labour), vehicles: num(m.vehicles), target: num(m.target),
    past: { sales: nums(m.past && m.past.sales), labour: nums(m.past && m.past.labour), vehicles: nums(m.past && m.past.vehicles) },
    today: { sales: num(m.today && m.today.sales), labour: num(m.today && m.today.labour), vehicles: num(m.today && m.today.vehicles) } };
  db.tx(() => {
    store.writeCollection('jobs', b.jobs, null);
    store.writeCollection('jobx', b.jobx, null);
    store.writeCollection('spareWait', b.spareWait, null);
    store.writeCollection('floor', { at: text(b.at, 30) || C.stamp(C.now()), date: C.dmy(C.now()), month }, null);
    db.setSetting('revision', store.revision() + 1);
  });
  res.json({ ok: true, jobs: b.jobs.length, spareWait: b.spareWait.length });
});

// The Moto Lab portal (Mehek Taj's store, 16 Oct): its bills, stock and month summary come in here so the admin shows
// The Moto Lab on its own page and in its own reports, never mixed into Bike Surgeon numbers.
// POST /api/import/motolab with X-Alert-Key (X-Portal: motolab), body with one or more of:
//   invoices: [{no, date, items: [[name, qty, rate]], lab, ...}]  upserted by no, always b 'ml'; read-only here (src 'motolab')
//   inventory: [{serial, name, stock, sp, cp, ...}]               upserted by serial among the b 'ml' rows; a new row gets the next id
//   summary: {date, at, month, today, orders, claims, budget, closing, byCat, top, stock}  replaces the collection motolab
// Rates may be negative (discount, exchange credit and MR- refund lines). Bill total = sum(qty * rate) + lab.
const ML_ST = ['paid', 'pending', 'draft', 'returned'];
router.post('/import/motolab', (req, res) => {
  if (!spareKey(req, res)) return;
  const b = req.body || {};
  const obj = v => v && typeof v === 'object' && !Array.isArray(v);
  const bad = msg => res.status(400).json({ error: msg });
  if (!obj(b) || (b.invoices === undefined && b.inventory === undefined && b.summary === undefined)) return bad('Send {invoices: [...], inventory: [...], summary: {...}} (one or more).');
  if (b.invoices !== undefined) {
    if (!Array.isArray(b.invoices) || b.invoices.length > 2000) return bad('invoices must be a list of up to 2000 bills.');
    for (const v of b.invoices) {
      if (!obj(v) || !text(v.no, 30)) return bad('Every bill needs its no.');
      if (!Array.isArray(v.items) || v.items.some(it => !Array.isArray(it) || !String(it[0] ?? '').trim() || !Number.isFinite(Number(it[1])) || !Number.isFinite(Number(it[2]))))
        return bad(`${text(v.no, 30)}: items must be [name, qty, rate] lines.`);
      if (v.lab != null && !Number.isFinite(Number(v.lab))) return bad(`${text(v.no, 30)}: lab must be a number.`);
    }
  }
  if (b.inventory !== undefined && store.invLink()) delete b.inventory;   // stock comes from the Inventory portal (29 Oct)
  if (b.inventory !== undefined) {
    if (!Array.isArray(b.inventory) || b.inventory.length > 5000) return bad('inventory must be a list of up to 5000 items.');
    if (b.inventory.some(x => !obj(x) || !text(x.serial, 60))) return bad('Every stock item needs its serial.');
  }
  if (b.summary !== undefined && (!obj(b.summary) || (b.summary.month != null && !obj(b.summary.month)) || (b.summary.today != null && !obj(b.summary.today))))
    return bad('summary must be an object ({date, at, month: {...}, today: {...}, ...}).');
  const d = C.now();
  const out = db.tx(() => {
    const r = {};
    const parts = [];
    if (b.invoices !== undefined) {
      const cur = store.readCollection('invoices') || [];
      const at = new Map(cur.map((v, i) => [v.no, i]));
      const fresh = new Map();
      let updated = 0;
      for (const v of b.invoices) {
        const row = { ...v, no: text(v.no, 30), b: 'ml', src: 'motolab', disc: 0, st: ML_ST.includes(v.st) ? v.st : 'paid',
          items: v.items.map(it => [String(it[0]).slice(0, 160), Number(it[1]), Number(it[2])]), lab: Number(v.lab) || 0 };
        row.amt = store.billTotal(row);
        if (at.has(row.no)) {
          const i = at.get(row.no);
          if (cur[i].b !== 'ml') continue;   // never overwrite a Bike Surgeon bill with the same number
          cur[i] = row; updated++;
        } else fresh.set(row.no, row);
      }
      store.writeCollection('invoices', [...[...fresh.values()].reverse(), ...cur], null);
      r.invoices = { added: fresh.size, updated };
      parts.push(`bills ${fresh.size} added, ${updated} updated`);
    }
    if (b.inventory !== undefined) {
      const cur = store.readCollection('inventory') || [];
      const at = new Map(); cur.forEach((x, i) => { if (x.b === 'ml') at.set(String(x.serial), i); });
      let next = Math.max(0, ...cur.map(x => Number(x.id)).filter(Number.isFinite)) + 1;
      let added = 0, updated = 0;
      for (const x of b.inventory) {
        const serial = text(x.serial, 60);
        if (at.has(serial)) { const i = at.get(serial); cur[i] = { ...cur[i], ...x, serial, id: cur[i].id, b: 'ml' }; updated++; }
        else { const row = { cd: 0, wd: 0, md: 0, ...x, serial, id: next++, b: 'ml' }; cur.push(row); at.set(serial, cur.length - 1); added++; }
      }
      store.writeCollection('inventory', cur, null);
      r.inventory = { added, updated };
      parts.push(`stock ${added} added, ${updated} updated`);
    }
    if (b.summary !== undefined) {
      store.writeCollection('motolab', { ...b.summary, got: C.stamp(d) }, null);
      r.summary = true;
      parts.push(`summary of ${text(b.summary.date, 20) || 'today'}`);
    }
    db.run('INSERT INTO audit_log (at, action, collection, detail) VALUES (?,?,?,?)', C.stamp(d), 'Moto Lab import', 'motolab', parts.join('; '));
    db.setSetting('revision', store.revision() + 1);
    return r;
  });
  res.json({ ok: true, ...out });
});

// The Inventory portal (12, 29 Oct): Bike Surgeon and The Moto Lab stock. POST /api/import/inventory with X-Alert-Key,
// body {parts: [{inv, b, active, serial, name, brand, model, stock, alert, rack, sp, cp, tax, hsn, cd, wd, md, date, lastSold, img}], url}.
// Rows are matched by `inv` (the Inventory portal's id); active: false removes the row. The first send replaces the
// stock list typed here (sample rows), and from then on stock and transfers are read-only in this panel.
// Discounts already set here (from the Spares portal, with discBy) are kept, except while the Inventory reads the billing
// (live: true): then the billing's discounts are sent and shown.
router.post('/import/inventory', (req, res) => {
  if (!spareKey(req, res)) return;
  const b = req.body || {};
  if (!Array.isArray(b.parts) || b.parts.length > 5000 || b.parts.some(x => !x || typeof x !== 'object' || !Number.isInteger(Number(x.inv)) || Number(x.inv) <= 0 || !['bs', 'ml'].includes(x.b)))
    return res.status(400).json({ error: 'Send {parts: [{inv, b: bs|ml, serial, name, stock, ...}]} (up to 5000).' });
  const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
  const out = db.tx(() => {
    const first = !store.invLink();
    const cur = first ? [] : (store.readCollection('inventory') || []);
    const at = new Map(cur.map((x, i) => [Number(x.inv), i]));
    let added = 0, updated = 0, removed = 0;
    const drop = new Set();
    for (const x of b.parts) {
      const inv = Number(x.inv), i = at.get(inv);
      if (x.active === false) { if (i !== undefined) { drop.add(i); removed++; } continue; }
      const row = { id: inv, inv, b: x.b, serial: text(x.serial, 60), name: text(x.name, 160), brand: text(x.brand, 60), model: text(x.model, 160),
        stock: Math.round(num(x.stock)), alert: Math.round(num(x.alert)), rack: text(x.rack, 30), sp: num(x.sp), cp: num(x.cp), tax: num(x.tax), hsn: text(x.hsn, 12),
        cd: num(x.cd), wd: num(x.wd), md: num(x.md), date: text(x.date, 10), lastSold: text(x.lastSold, 10), img: !!x.img, by: 'Inventory' };
      if (i !== undefined) {
        const o = cur[i];
        // while the Inventory portal reads the billing (live), the billing's discounts are the ones that count
        if (o.discBy && !b.live) { row.cd = o.cd; row.wd = o.wd; row.md = o.md; row.discBy = o.discBy; row.discAt = o.discAt; }
        cur[i] = row; updated++;
      } else { cur.push(row); at.set(inv, cur.length - 1); added++; }
    }
    const list = drop.size ? cur.filter((x, i) => !drop.has(i)) : cur;
    store.writeCollection('inventory', list, null);
    if (first) db.setSetting('inv_link', /^https:\/\//.test(String(b.url || '')) ? String(b.url).slice(0, 200) : 'linked');
    db.setSetting('inv_live', b.live ? '1' : '0');   // the Inventory reads the billing: its discounts are the ones shown
    db.run('INSERT INTO audit_log (at, action, collection, detail) VALUES (?,?,?,?)', C.stamp(C.now()), 'Inventory import', 'inventory', `${added} added, ${updated} updated, ${removed} removed${first ? ' (first send: the typed stock list was replaced)' : ''}`);
    db.setSetting('revision', store.revision() + 1);
    return { added, updated, removed, total: list.length };
  });
  res.json({ ok: true, ...out });
});

// Ganesh's part discounts from the Spares Manager portal (round 5, Spares is the one place they are set).
// POST /api/import/discounts with X-Alert-Key, body {discounts: [{pno, disc: {cust, mech, by, at} | null}]}.
// Matched to Inventory by part number (serial). C = cust, M = mech; W (wholesellers) gets the mechanic (trade) rate.
const normNo = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
router.post('/import/discounts', (req, res) => {
  if (!spareKey(req, res)) return;
  const list = (req.body || {}).discounts;
  if (!Array.isArray(list) || !list.length || list.length > 2000) return res.status(400).json({ error: 'discounts must be a list of 1 to 2000 items.' });
  if (list.some(d => !d || typeof d !== 'object' || !normNo(d.pno))) return res.status(400).json({ error: 'Every row needs its pno.' });
  // while the Inventory reads the billing, the Stock list shows the billing's discounts (the ones it bills with): these wait
  if (db.setting('inv_live', '0') === '1') return res.json({ updated: 0, unknown: [], live: true });
  const pct = v => Math.max(0, Math.min(100, Math.round((Number(v) || 0) * 10) / 10));
  const out = db.tx(() => {
    const inv = store.readCollection('inventory') || [];
    let updated = 0; const unknown = [];
    for (const d of list) {
      const hit = inv.filter(x => normNo(x.serial) === normNo(d.pno));
      if (!hit.length) { unknown.push(String(d.pno).slice(0, 40)); continue; }
      const disc = d.disc && typeof d.disc === 'object' ? d.disc : null;
      for (const x of hit) Object.assign(x, { cd: disc ? pct(disc.cust) : 0, md: disc ? pct(disc.mech) : 0, wd: disc ? pct(disc.mech) : 0,
        discBy: disc ? text(disc.by, 40) || 'Ganesh' : '', discAt: disc ? text(disc.at, 20) : '' });
      updated += hit.length;
    }
    if (updated) {
      store.writeCollection('inventory', inv, null);
      db.run('INSERT INTO audit_log (at, action, collection, detail) VALUES (?,?,?,?)', C.stamp(C.now()), 'discounts from Spares', 'inventory', `${updated} parts updated`);
      db.setSetting('revision', store.revision() + 1);
    }
    return { updated, unknown: unknown.slice(0, 50) };
  });
  res.json(out);
});

// update 26 (Sam 3 Dec): the pre-order receipt and the mechanic wallet slip as a page for the WhatsApp picture maker on this
// server (a long random link per receipt, nothing else), and the Moto Lab panel's customer orders (for Customer advances)
const ctr = require('./counter');
// the receipt pages the WhatsApp picture maker opens on this server (http://127.0.0.1:PORT): a 32-letter token, and only from
// this server itself (a request through the web server carries its forwarding headers and is refused)
const localOnly = req => /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(String(req.socket.remoteAddress || '')) && !req.headers['x-forwarded-for'] && !req.headers['x-real-ip'] && !req.headers.forwarded;
const pubPage = fn => (req, res) => { res.setHeader('Cache-Control', 'no-store'); const h = localOnly(req) ? fn(String(req.params.token)) : null; h ? res.type('html').send(h) : res.status(404).type('text/plain').send('Not found.'); };
router.get('/pub/po/:token', pubPage(t => ctr.pubPo(t)));
router.get('/pub/mw/:token', pubPage(t => ctr.pubMw(t)));
router.get('/pub/ml/:token', pubPage(t => ctr.pubMl(t)));
// Sam 4 Dec, the workflow (server/wf.js): what this server's other parts read here (the Inventory's Add to stock, the customer
// app's booking range, Attendance's return fines, the service report), from this machine only
const wf = require('./wf');
wf.pub(router, localOnly);
// Sam 11 Dec 2026: comebacks (server/comeback.js): the Service floor's New job card asks the last service and the repeat check here
const comeback = require('./comeback');
comeback.pub(router, localOnly);
// Sam 14 Dec 2026: the job card's estimate (server/estimate.js): the Service floor's advisor asks its lines, the PDF and Send here
const est = require('./estimate');
est.pub(router, localOnly);
// Mechanic onboarding from the Bike Pharma app (Sam 4 Dec 18:52 IST): the front door checks Bike Pharma's signature and hands the
// mechanic over here, on this server only. 4xx = the app shows the sentence and stops; 5xx = the app tries again later.
router.post('/pub/mech-onboard', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!localOnly(req)) return res.status(404).json({ ok: false, error: 'Not found.' });
  try { res.json(ctr.mechFromApp(req.body || {})); }
  catch (e) { if (!e.status) console.error('mechanic onboarding:', e.message); res.status(e.status || 500).json({ ok: false, error: e.status ? e.message : 'The panel could not save it just now.' }); }
});
router.post('/feed/motolab-orders', (req, res) => {
  if (!spareKey(req, res)) return;
  try { res.json(ctr.mlOrders((req.body || {}).orders)); } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
// Sam 8 Dec 10:35-10:41 PM IST: the Service floor (Sameer's Mechanics report today / Mechanics reports) and The Moto Lab panel (its
// Sales report PDF) ask here for the same reports as the owner's, from this machine only; they check their own login first.
// ?by= the name for "Made by" on the PDF.
const pubRep = async (req, res, fn) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!localOnly(req)) return res.status(404).json({ error: 'Not found.' });
  try {
    if (!billing.on()) throw Object.assign(new Error('The old panel link is off, so there is nothing to count.'), { status: 409 });
    await fn(require('./reports'), req.query || {});
  } catch (e) { if (!e.status) console.error('reports (pub):', e.message); res.status(e.status || 502).json({ error: e.status ? e.message : 'The bills could not be read just now. Try again in a minute.' }); }
};
const pubPdf = (res, f) => { res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `attachment; filename="${f.name}"`); res.end(f.body); };
const pubBy = q => ({ name: String(q.by || '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 60) });
router.get('/pub/mech-report.json', (req, res) => pubRep(req, res, async (rep, q) => res.json(await rep.mechJson(q))));
router.get('/pub/mech-report.pdf', (req, res) => pubRep(req, res, async (rep, q) => pubPdf(res, await rep.report('mechanics', q, pubBy(q)))));
router.get('/pub/ml-sales.pdf', (req, res) => pubRep(req, res, async (rep, q) => pubPdf(res, await rep.report('motolab', q, pubBy(q)))));
// Sam 9 Dec 8:27 AM IST: the same report shown on the Moto Lab panel's Reports page first (the PDF on a button); tg= Mehek's targets
router.get('/pub/ml-sales.json', (req, res) => pubRep(req, res, async (rep, q) => res.json(await rep.mlJson(q, pubBy(q)))));

router.use(requireUser);

// Bill desk logins (Sam 29 Nov: Saniya and the counter staff, for the parts requests): reception logins that see only the
// bills (New invoice, the service bill, Finalize job card, the payment, the bill prints) and the parts requests. Their
// phone numbers are the setting bill_desk, kept by the front door's name-wise logins (bash /root/bs-erp-update.sh names).
// Their page gets empty lists, and every other route is refused.
const deskSet = () => { try { const l = JSON.parse(db.setting('bill_desk', '[]') || '[]'); return new Set(Array.isArray(l) ? l.map(String) : []); } catch { return new Set(); } };
const DESK_OK = [/^\/me$/, /^\/me\/pin$/, /^\/state$/, /^\/rev$/, /^\/bill(\/|$)/, /^\/billing\/print\/(bill|invoice|service|thermal)$/, /^\/billing\/invoices$/,   // + All invoices (Sam 30 Nov)
  /^\/po(\/|$)/, /^\/mech(\/|$)/, /^\/ctr\/counts$/,   // + Pre-orders and the mechanics of Customer with Mechanic (Sam 3 Dec)
  /^\/wf\/(settings|logo\/\d+\/\d|returns(\/\d+\/[a-z]+)?|pending)$/];   // + Sam 4 Dec: the counters' logos, Saniya's Return orders, Nagaraj's Pending vehicles
router.use((req, res, next) => {
  if (!req.me || req.me.role !== 'reception' || !deskSet().has(String(req.me.phone))) return next();
  req.me.desk = true; req.me.roleLabel = 'Reception (bills)';
  if (DESK_OK.some(r => r.test(req.path))) return next();
  res.status(403).json({ error: 'Your login is for the bills and the parts requests only.' });
});

// The managers' sales report (Sam 30 Nov: the Admin panel is for the owners and the accountant; Ganesh and Sultan see only its
// Sales report, and All invoices + Ongoing invoices to look at). Their phone numbers are the setting report_view, kept by the
// name-wise logins (bash /root/bs-erp-update.sh names). Their page gets empty lists, and every other route is refused.
const repSet = () => { try { const l = JSON.parse(db.setting('report_view', '[]') || '[]'); return new Set(Array.isArray(l) ? l.map(String) : []); } catch { return new Set(); } };
const REP_OK = [/^\/me$/, /^\/me\/pin$/, /^\/state$/, /^\/rev$/, /^\/billing\/sales$/,
  // + All invoices and Ongoing invoices to look at and print (Sam 30 Nov: "also show in manager"); nothing is made or changed
  /^\/billing\/invoices$/, /^\/billing\/print\/(bill|invoice|service|thermal)$/, /^\/bill\/(state|pending|pending-parts|svc-search)$/,
  // Sam 14 Dec: a job card's estimate to print (server/estimate.js)
  /^\/bill\/est\/\d+\/pdf$/,
  // Sam 3 Dec: the Customer advances, the report PDFs and the invoices ZIP of the Sales report; the pre-orders to look at; Ganesh
  // checks the mechanics (Mechanic wallets)
  /^\/advances$/, /^\/reports\/[a-z-]+\.pdf$/, /^\/export\/invoices(\.zip)?$/, /^\/po$/, /^\/po\/\d+(\/receipt)?$/, /^\/mech(\/|$)/, /^\/ctr\/counts$/];
// Sam 1 Dec: Sultan (the service manager, whose reports login has the role service) also sees the Live floor: every bay with
// its camera and the job card in it
const REP_SVC_OK = [/^\/billing\/bays$/, /^\/live\/cam\/\d+\/(index\.m3u8|sub\.m3u8|seg)$/, /^\/live\/player(\/\d+|\.js)$/];
// Sam 4 Dec 10:19 IST: Sultan's portal. His login (the role service) sees every workshop page of the panel again, with the
// features of his portal (Overview, Vehicles, Mechanics, Live floor, Delivery, Spares, Customers, Reports, Daily closing, Settings
// to look at) and the workflow's pages (Pending vehicles, Reviews, Return orders, Customer approvals); he changes only the lists
// of his role (the server's rules in store.js), his decisions on the returns, the customers' team notes and the day's close.
const SVC_W = [/^\/me\/pin$/, /^\/sync$/, /^\/wf\/(returns\/\d+\/(fine|noissue)|notes|day|approve)$/];
router.use((req, res, next) => {
  if (!req.me || req.me.desk || ['owner', 'accountant'].includes(req.me.role) || !repSet().has(String(req.me.phone))) return next();
  if (req.me.role === 'service') {
    req.me.svc = true; req.me.roleLabel = 'Service manager';
    if (req.method === 'GET' || SVC_W.some(r => r.test(req.path))) return next();
    return res.status(403).json({ error: 'Your login looks at this: the counters, the billing or the owner change it.' });
  }
  req.me.rep = true; req.me.roleLabel = 'Reports';
  // Sam 19 Dec 2026 ("गणेश को क्रिएट इनवॉइस का ऑप्शन भी दिखने हैं सारे"): Ganesh (the manager's reports login; Sultan's is the role
  // service, above) makes bills too: every route of the bill desk logins (New invoice, the counter and service bills, the payment
  // and the prints, Finalize job card, Parts requests, the pre-orders, Pending vehicles, Return orders) besides his reports
  if (req.me.role === 'manager') { req.me.bills = true; req.me.roleLabel = 'Reports + Bills'; if (DESK_OK.some(r => r.test(req.path))) return next(); }
  // the pre-orders are only looked at from a reports login (Sam 3 Dec): none is made, changed or put on a bill there
  if (req.method !== 'GET' && /^\/po(\/|$)/.test(req.path)) return res.status(403).json({ error: 'Your login looks at the pre-orders only: the counter makes and changes them.' });
  if (REP_OK.some(r => r.test(req.path)) || (req.me.role === 'service' && REP_SVC_OK.some(r => r.test(req.path)))) return next();
  res.status(403).json({ error: req.me.bills ? 'Your login is for the bills and the reports only.' : 'Your login is for the reports only: Sales report, All invoices and Ongoing invoices.' });
});

router.get('/me', (req, res) => res.json({ me: req.me, clock: clock() }));
wf.routes(router);
comeback.routes(router);                                     // the Comebacks page (owners, the service manager): view only
wf.start();

router.post('/me/pin', (req, res) => {
  const { old, pin } = req.body || {};
  const a = db.one('SELECT pin_hash FROM accounts WHERE id = ?', req.me.id);
  if (!auth.oldPinOk(req.me.id, old, a.pin_hash)) return res.status(400).json({ error: 'Your current PIN is wrong.' });
  if (!/^\d{4}$/.test(String(pin))) return res.status(400).json({ error: 'The new PIN must be 4 digits.' });
  db.run('UPDATE accounts SET pin_hash = ? WHERE id = ?', auth.hashPin(pin), req.me.id);
  res.json({ ok: true });
});

// ---- data ----------------------------------------------------------------
router.get('/state', (req, res) => {
  let have = null;
  try { const h = req.query.have ? JSON.parse(String(req.query.have)) : null; if (h && typeof h === 'object' && !Array.isArray(h)) have = h; } catch { /* full state */ }
  const snap = store.snapshot(req.me, have);
  if (req.me.desk || req.me.rep) { for (const k of Object.keys(snap.state)) snap.state[k] = Array.isArray(snap.state[k]) ? [] : {}; snap.can = []; }
  res.json({ me: req.me, clock: clock(), ...snap });
});
router.get('/rev', (req, res) => res.json({ rev: store.revision(), today: clock().today }));
router.post('/sync', (req, res) => {
  const { changes, ver } = req.body || {};
  res.json(store.sync(req.me, changes, ver));
});

router.post('/reset', requireRole('owner'), (req, res) => {
  if (process.env.ALLOW_RESET !== '1') return res.status(403).json({ error: 'Reset is switched off on this server.' });
  seed({ force: true });
  res.json({ ok: true });
});

// ---- logins (owner) ------------------------------------------------------
router.get('/accounts', requireRole('owner'), (req, res) =>
  res.json(db.all('SELECT id, name, phone, role, business, active, created_at FROM accounts ORDER BY id')));

router.post('/accounts', requireRole('owner'), (req, res) => {
  const id = auth.addAccount(req.body || {});
  db.run('INSERT INTO audit_log (at, account_id, action, detail) VALUES (?,?,?,?)', C.stamp(C.now()), req.me.id, 'login added', `${req.body.name} (${req.body.role})`);
  res.status(201).json({ id });
});

router.post('/accounts/:id/pin', requireRole('owner'), (req, res) => {
  const { pin } = req.body || {};
  if (!/^\d{4}$/.test(String(pin))) return res.status(400).json({ error: 'PIN must be 4 digits.' });
  const r = db.run('UPDATE accounts SET pin_hash = ? WHERE id = ?', auth.hashPin(pin), Number(req.params.id));
  if (!r.changes) return res.status(404).json({ error: 'No such login.' });
  db.run('DELETE FROM sessions WHERE account_id = ?', Number(req.params.id));
  res.json({ ok: true });
});

router.post('/accounts/:id/active', requireRole('owner'), (req, res) => {
  const id = Number(req.params.id);
  if (id === req.me.id) return res.status(400).json({ error: 'You cannot switch off your own login.' });
  const active = req.body && req.body.active ? 1 : 0;
  const r = db.run('UPDATE accounts SET active = ? WHERE id = ?', active, id);
  if (!r.changes) return res.status(404).json({ error: 'No such login.' });
  if (!active) db.run('DELETE FROM sessions WHERE account_id = ?', id);
  res.json({ ok: true });
});

router.get('/audit', requireRole('owner', 'accountant'), (req, res) => {
  const limit = Math.min(500, Number(req.query.limit) || 100);
  res.json(db.all(`SELECT l.at, coalesce(a.name, 'System') who, l.action, l.collection, l.detail
                   FROM audit_log l LEFT JOIN accounts a ON a.id = l.account_id ORDER BY l.id DESC LIMIT ?`, limit));
});

router.get('/salary-runs', requireRole('owner', 'accountant'), (req, res) =>
  res.json(db.all('SELECT * FROM salary_runs ORDER BY created_at DESC')));

// ---- exports (CSV opens in Excel; the sales file imports into Tally / Zoho) --------
const cell = v => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;           // stops Excel running formulas
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = rows => '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
const r2 = n => Math.round(n * 100) / 100;
// '12-10-2026' -> '2026-10-12'
const iso = d => { const m = String(d || '').match(/^(\d{2})-(\d{2})-(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const inRange = (d, q) => { const x = iso(d); return (!q.from || x >= q.from) && (!q.to || x <= q.to) && (!q.month || x.startsWith(q.month)); };
const inBiz = (x, q) => !q.b || q.b === 'all' || x.b === q.b;

const EXPORTS = {
  sales(q) {
    const rows = [['Bill no', 'Date', 'Business', 'Branch', 'Customer', 'Phone', 'Vehicle', 'Customer type', 'Line', 'Kind', 'Qty', 'Rate', 'Discount %', 'Amount', 'Payment', 'Status', 'Billed by']];
    for (const v of store.readCollection('invoices') || []) {
      if (!inBiz(v, q) || !inRange(v.date, q) || (q.no && v.no !== q.no)) continue;
      const base = [v.no, iso(v.date), v.b === 'bs' ? 'Bike Surgeon' : 'The Moto Lab', (v.br || 'rnr').toUpperCase(), v.cust, v.ph, v.plate, v.type];
      const tail = [v.pay, v.st, v.by];
      // a minus line of an old bill (special discount, coupon, wallet) is a discount, not goods; the rate to the paisa
      for (const [name, qty, rate] of v.items || []) rows.push([...base, name, rate < 0 ? 'Discount' : 'Goods', qty, r2(rate), v.disc || 0, r2(qty * rate * (1 - (v.disc || 0) / 100)), ...tail]);
      if (v.lab) rows.push([...base, 'Labour', 'Service', 1, v.lab, 0, v.lab, ...tail]);
    }
    return rows;
  },
  inventory(q) {
    const rows = [['Item id', 'Business', 'Serial', 'Name', 'Brand', 'Model', 'Stock', 'Low stock alert', 'Rack', 'Cost price', 'Selling price', 'GST %', 'HSN', 'Last sold']];
    for (const x of store.readCollection('inventory') || []) if (inBiz(x, q))
      rows.push([x.id, x.b, x.serial, x.name, x.brand, x.model, x.stock, x.alert, x.rack, x.cp, x.sp, x.tax, x.hsn, iso(x.lastSold)]);
    return rows;
  },
  credit(q) {
    const rows = [['Name', 'Phone', 'Type', 'Business', 'Branch', 'Billed', 'Paid', 'Due']];
    for (const c of store.readCollection('credit') || []) if (inBiz(c, q)) {
      const billed = (c.bills || []).reduce((t, b) => t + b[2], 0);
      const paid = (c.bills || []).reduce((t, b) => t + b[3], 0);
      rows.push([c.name, c.ph, c.type, c.b, (c.br || 'rnr').toUpperCase(), billed, paid, billed - paid]);
    }
    return rows;
  },
  expenses(q) {
    const rows = [['Date', 'Type', 'Note', 'Amount', 'Mode', 'Business', 'Branch']];
    for (const x of store.readCollection('expenses') || []) if (inBiz(x, q) && inRange(x.date, q))
      rows.push([iso(x.date), x.cat, x.note, x.amt, x.mode, x.b, (x.br || 'rnr').toUpperCase()]);
    return rows;
  },
  feedback() {
    const rows = [['Job card', 'Vehicle', 'Model', 'Customer', 'Phone', 'Service', 'Status']];
    for (const f of store.readCollection('feedback') || []) rows.push([f.jc, f.plate, f.model, f.cust, f.ph, f.service, f.st]);
    return rows;
  },
  transfers(q) {
    const rows = [['Transfer no', 'Date', 'Direction', 'Part', 'Part no', 'Qty', 'MRP', 'Value', 'By', 'Sent with', 'Status', 'Qty received']];
    for (const t of store.readCollection('transfers') || []) if (inRange(t.date, q))
      rows.push([t.no, iso(t.date), t.dir === 'dvg-rnr' ? 'DVG to RNR' : 'RNR to DVG', t.part, t.pno, t.qty, t.mrp, r2(t.qty * t.mrp), t.by, t.via, t.st, t.rcv]);
    // Monthly totals at the bottom, like the old panel's Monthly Report
    const tot = dir => { const L = rows.slice(1).filter(r => r[2] === dir); return [L.length, L.reduce((s, r) => s + r[5], 0), r2(L.reduce((s, r) => s + r[7], 0))]; };
    rows.push([]);
    for (const dir of ['DVG to RNR', 'RNR to DVG']) { const [n, qty, val] = tot(dir); rows.push([`Total ${dir}`, '', '', `${n} transfers`, '', qty, '', val]); }
    return rows;
  },
  claims() {
    const rows = [['Claim no', 'Date', 'Counter', 'Bill', 'Part', 'Part no', 'Qty', 'Why', 'Customer gets', 'Vendor', 'Sent on', 'Status', 'Taken by']];
    for (const c of store.readCollection('claims') || []) rows.push([c.no, iso(c.date), c.ctr, c.bill, c.name, c.pno, c.qty || 1, c.why, c.give, c.v || '', c.sentAt ? iso(c.sentAt) : '', c.st, c.by]);
    return rows;
  },
  calls() {
    const rows = [['Vehicle', 'Customer', 'Advisor', 'Result', 'When']];
    for (const c of (store.readCollection('reminders') || {}).calls || []) rows.push(c);
    return rows;
  },
};
const EXPORT_ROLES = { sales: ['owner', 'accountant', 'manager'], inventory: ['owner', 'accountant', 'manager', 'reception'], credit: ['owner', 'accountant'], expenses: ['owner', 'accountant'], feedback: ['owner', 'manager', 'advisor', 'reception', 'service'], calls: ['owner', 'manager', 'advisor', 'service'], transfers: ['owner', 'manager'], claims: ['owner', 'accountant', 'manager'] };

router.get('/export/:kind.csv', (req, res) => {
  const kind = req.params.kind, make = Object.hasOwn(EXPORTS, kind) && EXPORTS[kind];
  if (!make) return res.status(404).json({ error: 'No such export.' });
  if (!EXPORT_ROLES[kind].includes(req.me.role)) return res.status(403).json({ error: 'Your login cannot download this.' });
  const q = {};
  for (const k of ['b', 'from', 'to', 'month', 'no']) if (typeof req.query[k] === 'string') q[k] = req.query[k];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${kind}-${C.ymd(C.now())}.csv"`);
  let rows = make(q);
  // reception does not see cost prices (see HIDDEN in store.js)
  if (store.HIDDEN[kind] && !store.HIDDEN[kind].roles.includes(req.me.role)) { const i = rows[0].indexOf('Cost price'); if (i >= 0) rows = rows.map(r => r.filter((_, j) => j !== i)); }
  res.send(csv(rows));
});

// ---- the old billing's own reports, worked out exactly like its PHP (server/billing.js, update 14) -------------------
// Read-only: every number comes from the billing's tables (same login as the live link), nothing is written there.
const billing = require('./billing');
const BILL_ROLES = { sales: ['owner', 'accountant', 'manager'], invoices: ['owner', 'accountant', 'manager', 'reception', 'service', 'advisor'],
  vendors: ['owner', 'accountant'], vendor: ['owner', 'accountant'],
  dealers: ['owner', 'accountant', 'manager', 'reception'], dealer: ['owner', 'accountant', 'manager', 'reception'], pnl: ['owner', 'accountant', 'manager'], chart: ['owner', 'accountant', 'manager'],
  bays: ['owner', 'accountant', 'manager', 'reception', 'service', 'advisor'] };
// the Zoho Books files of All invoices (zoho-bulk-export.php): Excel (or CSV), exactly the bills filtered on the page.
// The billing saves where the payment numbering stopped in its own bs_settings; the ERP never writes there, so it keeps its own copy.
router.get('/billing/zoho', async (req, res) => {
  if (!['owner', 'accountant', 'manager'].includes(req.me.role)) return res.status(403).json({ error: 'Your login cannot download this.' });
  if (!billing.on()) return res.status(409).json({ error: 'The old panel link is off.' });
  try {
    const out = await billing.zoho(req.query, { role: req.me.role });
    if (out.error) return res.status(out.status || 400).type('text/plain').send(out.error);
    if (out.html) return res.type('html').send(out.html);
    if (out.nextPay > 0) db.setSetting('zoho_next_payment_no', out.nextPay);
    res.setHeader('Content-Type', out.type);
    res.setHeader('Content-Disposition', `attachment; filename="${out.name}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(out.body);
  } catch (e) { console.error('zoho file:', e.message); res.status(502).type('text/plain').send('The old panel could not be read: ' + String(e.message).slice(0, 160)); }
});
// the Zoho Books bills file of a vendor (vendor_zoho_export.php): every bill of one vendor (?vendor_id=&all=1) or one bill (?bill_id=)
router.get('/billing/vendor-zoho', async (req, res) => {
  if (!BILL_ROLES.vendor.includes(req.me.role)) return res.status(403).json({ error: 'Your login cannot download this.' });
  if (!billing.on()) return res.status(409).json({ error: 'The old panel link is off.' });
  try {
    const out = await billing.vendorFile(req.query);
    res.setHeader('Content-Type', out.type);
    res.setHeader('Content-Disposition', `attachment; filename="${out.name}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(out.body);
  } catch (e) { console.error('vendor zoho file:', e.message); res.status(502).type('text/plain').send('The old panel could not be read: ' + String(e.message).slice(0, 160)); }
});
// the Excel of the Profit & loss page = the billing's Business report Excel (business-report.php?export=excel), 10 sheets
router.get('/billing/pnl-excel', async (req, res) => {
  if (!BILL_ROLES.pnl.includes(req.me.role)) return res.status(403).json({ error: 'Your login cannot download this.' });
  if (!billing.on()) return res.status(409).json({ error: 'The old panel link is off.' });
  try {
    const out = await billing.pnlFile(req.query);
    res.setHeader('Content-Type', out.type);
    res.setHeader('Content-Disposition', `attachment; filename="${out.name}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(out.body);
  } catch (e) { console.error('pnl excel:', e.message); res.status(502).type('text/plain').send('The old panel could not be read: ' + String(e.message).slice(0, 160)); }
});
// the dealer pages to print: a credit note (dealer-credit-note.php) and a dealer's statement (his ledger page, printed);
// the bill prints of All invoices: thermal (print-thermal.php), invoice (print_invoice.php, A5), service (print-invoice-service.php), bill (the one All invoices opens)
const BILL_PRINTS = { 'credit-note': ['creditNote', BILL_ROLES.dealer], dealer: ['dealerStatement', BILL_ROLES.dealer], thermal: ['printThermal', BILL_ROLES.invoices],
  invoice: ['printInvoice', BILL_ROLES.invoices], service: ['printService', BILL_ROLES.invoices], bill: ['printBill', BILL_ROLES.invoices] };
router.get('/billing/print/:kind', async (req, res) => {
  const p = Object.hasOwn(BILL_PRINTS, req.params.kind) ? BILL_PRINTS[req.params.kind] : null;
  if (!p) return res.status(404).type('text/plain').send('No such print.');
  if (!p[1].includes(req.me.role)) return res.status(403).type('text/plain').send('Your login cannot print this.');
  if (!billing.on()) return res.status(409).type('text/plain').send('The old panel link is off.');
  try { const out = await billing[p[0]](req.query, { role: req.me.role }); res.setHeader('Cache-Control', 'no-store'); res.status(out.status || 200).type('html').send(out.html); }
  catch (e) { console.error('billing print:', e.message); res.status(502).type('text/plain').send('The old panel could not be read: ' + String(e.message).slice(0, 160)); }
});
// Live floor cameras (Sam 29 Nov "no video in live streaming"): the bay's camera playlist and its pieces of video,
// fetched by this server from the camera server (http) and handed to the page over the ERP's own https.
// index.m3u8 = the bay's playlist; sub.m3u8?p= = a playlist inside it; seg?p= = a piece of video (piped as it comes).
const liveCam = file => async (req, res) => {
  if (!BILL_ROLES.bays.includes(req.me.role)) return res.status(403).json({ error: 'Your login cannot see the cameras.' });
  if (!billing.on()) return res.status(503).json({ error: 'The old panel link is off.' });
  let out;
  try { out = await billing.liveCam(req.params.id, file, String(req.query.p || '')); } catch (e) { return res.status(502).json({ error: 'The bays could not be read: ' + String(e.message).slice(0, 120) }); }
  if (out.status !== 200) return res.status(out.status).json({ error: out.error });
  if (out.text != null) { res.setHeader('Content-Type', out.type); res.setHeader('Cache-Control', 'no-store'); return res.end(out.text); }
  const r = out.res, h = { 'Content-Type': r.headers['content-type'] || 'video/mp2t', 'Cache-Control': 'private, max-age=60' };
  if (r.headers['content-length']) h['Content-Length'] = r.headers['content-length'];
  res.writeHead(200, h);
  res.on('close', () => r.destroy());
  r.on('error', () => res.destroy());
  r.pipe(res);
};
router.get('/live/cam/:id/index.m3u8', liveCam('index'));
router.get('/live/cam/:id/sub.m3u8', liveCam('sub'));
router.get('/live/cam/:id/seg', liveCam('seg'));
// The camera's own small page, shown in a frame on the Live floor. Its rules let the video play the way hls.js plays it
// (from a blob: address), which the panel's own pages do not allow. Its links are relative, so it works inside the one
// screen (/p/<panel>/api/live/player/<bay>) and on the panel's own address.
const PLAYER_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self'; img-src 'self' data:; frame-ancestors 'self'";
const PLAYER_JS = `'use strict';
(() => {
  const v = document.getElementById('v'), m = document.getElementById('m'), src = '../cam/' + document.body.dataset.bay + '/index.m3u8';
  const say = (t, again) => {
    m.hidden = !t; m.textContent = ''; if (!t) return;
    const s = document.createElement('span'); s.textContent = t; m.append(s);
    if (again) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Try again'; b.onclick = () => location.reload(); m.append(b); }
  };
  const fail = code => say(code === 404 ? 'This camera is not sending video now.' : code === 403 ? 'Your login cannot see the cameras.'
    : code === 503 ? 'The old panel link is off.' : 'The camera is not answering. It may be switched off.', true);
  v.addEventListener('playing', () => say(''));
  v.addEventListener('waiting', () => { if (m.hidden) say('Loading…'); });
  if (window.Hls && Hls.isSupported()) {
    const h = new Hls({ enableWorker: false, liveDurationInfinity: true, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 3, fragLoadingMaxRetry: 3 });
    let healed = false;
    h.on(Hls.Events.ERROR, (e, d) => {
      if (!d || !d.fatal) return;
      if (d.type === Hls.ErrorTypes.MEDIA_ERROR && !healed) { healed = true; h.recoverMediaError(); return; }
      h.destroy(); fail(d.response && d.response.code);
    });
    h.loadSource(src); h.attachMedia(v);
  } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
    v.src = src;
    v.addEventListener('error', () => fetch(src, { cache: 'no-store' }).then(r => fail(r.ok ? 0 : r.status), () => fail(0)), { once: true });
  } else say('This browser cannot play the camera. Open it in Chrome or Safari.');
  v.play().catch(() => {});
})();
`;
router.get('/live/player/:id', (req, res) => {
  if (!BILL_ROLES.bays.includes(req.me.role)) return res.status(403).json({ error: 'Your login cannot see the cameras.' });
  const id = String(Math.max(0, parseInt(req.params.id, 10) || 0));
  res.setHeader('Content-Security-Policy', PLAYER_CSP); res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bay camera</title>
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000}
#m{position:absolute;left:12px;right:12px;bottom:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;color:#eee;font:600 13px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
#m span{background:rgba(0,0,0,.65);padding:6px 10px;border-radius:8px}#m button{font:inherit;color:#111;background:#F8C018;border:0;border-radius:8px;padding:6px 12px;cursor:pointer}#m[hidden]{display:none}</style></head>
<body data-bay="${id}"><video id="v" muted autoplay playsinline controls></video><div id="m" role="status"><span>Connecting to the camera…</span></div>
<script src="../../../hls.light.min.js"></script><script src="../player.js"></script></body></html>`);
});
router.get('/live/player.js', (req, res) => {
  res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.setHeader('Cache-Control', 'no-cache'); res.end(PLAYER_JS);
});

router.get('/billing/:what', async (req, res) => {
  const what = req.params.what;
  if (!Object.hasOwn(BILL_ROLES, what)) return res.status(404).json({ error: 'No such report.' });
  if (!BILL_ROLES[what].includes(req.me.role) && !((req.me.rep || req.me.svc) && what === 'sales')) return res.status(403).json({ error: 'Your login cannot see this.' });
  if (!billing.on()) return res.json({ off: true });
  try {
    const out = await billing.api(what, req.query, { role: req.me.role, nextPay: db.setting('zoho_next_payment_no', '') });
    // Sam 7 Dec: the Sales report's money of these dates, each rupee on the day it came (an advance taken today shows today)
    if (what === 'sales' && out && out.range && out.reconcile) {
      try { out.money = await ctr.moneyIn(out, out.range.from, out.range.to, out.staff || ''); }
      catch (e) { console.error('sales money:', e.message); out.money = { error: 'The advances could not be read: ' + String(e.message).slice(0, 120) }; }
      delete out.reconcile.paid_adv;
    }
    if ((req.me.rep || req.me.svc) && out && typeof out === 'object') {   // the Zoho files stay with the owner and the accounts
      if ('zoho' in out) { out.zoho = false; out.zoho_next_pay = ''; }
      if (Array.isArray(out.rows)) for (const r of out.rows) if (r && typeof r === 'object') r.zoho = false;
    }
    res.json(out);
  }
  catch (e) { console.error('billing report:', e.message); res.status(e.status || 502).json({ error: e.status ? e.message : 'The old panel could not be read: ' + String(e.message).slice(0, 160) }); }
});

// ---- Bills made in the ERP (update 16, server/billwrite.js): the Settings switch is OFF until the owner turns it on ----------
const bw = require('./billwrite');
const bwRun = fn => async (req, res) => {
  try {
    if (req.me.business === 'ml') return res.status(403).json({ error: 'Your login is for The Moto Lab. Bike Surgeon bills are made by the Bike Surgeon logins.' });
    res.setHeader('Cache-Control', 'no-store');
    res.json(await fn(req, req.body || {}));
  } catch (e) {
    if (!e.status) console.error('bill:', e.message);
    res.status(e.status || 502).json({ error: e.status ? e.message : 'The old panel could not be reached: ' + String(e.message).slice(0, 160) });
  }
};
const ownerOnly = req => { if (req.me.role !== 'owner') throw Object.assign(new Error('Only the owner can change this.'), { status: 403 }); };
const billId = v => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw Object.assign(new Error('No such bill.'), { status: 404 }); return n; };
router.get('/bill/state', bwRun(() => bw.state()));
// Sam 14 Dec 2026 1:23 PM IST, 1:32 PM ("at least give estimate print to cashier", Figma "Estimate (14 Dec)" E3-E5): a job card's
// estimate (its labour and parts now, worked out like the bill) as an A4 PDF to print, from Ongoing invoices, its search and the
// bill page; each one is written down (who, when, the total) and shows on the bill page
router.get('/bill/est/:jc/pdf', async (req, res) => {
  try {
    if (req.me.business === 'ml') return res.status(403).type('text/plain').send('Your login is for The Moto Lab. Bike Surgeon estimates are made by the Bike Surgeon logins.');
    const { pdf, name } = await est.print(req.me, req.params.jc);
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${name.replace(/[^A-Za-z0-9 ._-]/g, '')}"`);
    res.send(pdf);
  } catch (e) {
    if (!e.status) console.error('estimate:', e.message);
    res.status(e.status || 502).type('text/plain').send(e.status ? e.message : 'The estimate could not be made: ' + String(e.message).slice(0, 160));
  }
});
// Send estimate on WhatsApp (the bill page's box, Figma E4): the same PDF from the server to the job card's mobile (SmartPing)
router.post('/bill/est/:jc/send', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.me.business === 'ml') return res.status(403).json({ error: 'Your login is for The Moto Lab. Bike Surgeon estimates are sent by the Bike Surgeon logins.' });
    res.json(await est.sendMe(req.me, req.params.jc));
  } catch (e) {
    if (!e.status) console.error('estimate WhatsApp:', e.message);
    res.status(e.status || 502).json({ error: e.status ? e.message : 'Not sent: ' + String(e.message).slice(0, 160) });
  }
});
router.get('/bill/settings', bwRun(req => { ownerOnly(req); return bw.settings(); }));
router.post('/bill/settings', bwRun((req, b) => { ownerOnly(req); return bw.saveSettings(req.me, b); }));
router.get('/bill/today', bwRun(req => bw.today(req.me)));
router.get('/bill/search', bwRun(req => bw.search(req.me, String(req.query.q || '').slice(0, 80))));
router.get('/bill/name', bwRun(req => bw.nameOf(req.me, String(req.query.phone || ''))));
// Sam 8 Dec: Create invoice also takes the customer's mobile and the ticked pre-orders of it (counter.js billNew)
router.post('/bill/new', bwRun((req, b) => ctr.billNew(req.me, b)));
// update 17: the service bill (vehicle number -> job card -> bill), the parts requests and the tray, the same way as the billing
router.get('/bill/jc-search', bwRun(req => bw.jcSearch(req.me, String(req.query.q || '').slice(0, 30))));
router.post('/bill/jc', bwRun((req, b) => bw.openJc(req.me, b.jc)));   // the counter staff only open a bill that is there (Sam 8 Dec)
router.get('/bill/ongoing', bwRun(req => bw.ongoing(req.me)));
// Ongoing invoices (pending-invoices.php): every bill not paid yet, the parts of one, the bike number / phone search
router.get('/bill/pending', bwRun(req => bw.pending(req.me)));
router.get('/bill/pending-parts', bwRun(req => bw.pendingParts(req.me, req.query.id)));
router.get('/bill/svc-search', bwRun(req => bw.svcSearch(req.me, String(req.query.q || '').slice(0, 30))));
router.get('/bill/parts-count', bwRun(req => bw.partsCount(req.me)));
router.get('/bill/parts', bwRun(req => bw.requests(req.me, String(req.query.missed || '').slice(0, 10), String(req.query.q || '').slice(0, 40))));
router.get('/bill/parts/history', bwRun(req => bw.prHistory(req.me, req.query.jc)));
// Sam 2 Dec: the parts request flow's overview for the owner (today / this month)
router.get('/bill/parts/overview', bwRun(req => bw.prfOverview(req.me, String(req.query.p || ''))));
const PARTS_ACTS = {
  // olddone (Sam 7 Dec): the owner marks the old open requests done, the history stays
  attend: (me, b) => bw.attend(me, b.ids), done: (me, b) => bw.markDone(me, b.id), olddone: me => bw.oldDone(me), 'return': (me, b) => wf.retSpr(me, b.id), 'delete': (me, b) => bw.delRequest(me, b.id),
  assign: (me, b) => bw.assign(me, b), unassign: (me, b) => bw.unassign(me, b.id), weekly: (me, b) => bw.weekly(me, b),
  order: (me, b) => bw.orderPart(me, b),   // Sam 1 Dec: a requested part onto the billing's Daily Order Sheet, brand-wise
  // Sam 2 Dec, the parts request flow: the brand's counter attends, adds each part, sends the rest to Nagaraj; Nagaraj arranges
  // Sam 10 Dec 11:33 IST: Saniya's Open invoice (fopen; fadd of an older page opens it too: the pushed part is never added by
  // itself), Not in stock = to Nagaraj from her (fnis); Sam 16 Dec: Done (fmark) after she added any part on the invoice: no line
  // is picked and no part number is traced
  fattend: (me, b) => bw.prfAttend(me, b), fopen: (me, b) => bw.prfOpen(me, b), fadd: (me, b) => bw.prfOpen(me, b), fsend: (me, b) => bw.prfSend(me, b),
  fmark: (me, b) => bw.prfMark(me, b), fnis: (me, b) => bw.prfNis(me, b),
  farr: (me, b) => bw.prfArranged(me, b), fnf: (me, b) => bw.prfNotFound(me, b),
  fask: (me, b) => bw.prfAsk(me, b),   // Sam 2 Dec 18:14 IST: Nagaraj sends a part for the customer's approval (the day it comes)
  // Sam 4 Dec, the workflow: Nagaraj confirms he arranges it; the counter sends the parts in stock to Saniya, adds an arranged part
  // to stock (the Inventory's form, or by hand), and Saniya puts them on the bill (5 minutes)
  fsan: (me, b) => bw.prfSan(me, b), fcf: (me, b) => bw.prfConfirm(me, b), fstk: (me, b) => bw.prfStkTok(me, b), fstkman: (me, b) => bw.prfStkMan(me, b),
  // Sam 4 Dec (inventory points, 4): a push For checking: Saniya's Part ready, Received back, Given back; the counter's Received back
  // (Use on this job card is fmark with use)
  fready: (me, b) => bw.prfReady(me, b), fback: (me, b) => bw.prfBack(me, b), fgive: (me, b) => bw.prfGiveBack(me, b), fctrback: (me, b) => bw.prfCtrBack(me, b),
};
router.post('/bill/parts/:act', bwRun(async (req, b) => {
  const f = Object.hasOwn(PARTS_ACTS, req.params.act) ? PARTS_ACTS[req.params.act] : null;
  if (!f) throw Object.assign(new Error('Unknown action.'), { status: 404 });
  const r = await f(req.me, b);
  const out = await bw.requests(req.me, String(b.missed || '').slice(0, 10), String(b.q || '').slice(0, 40));
  if (r && typeof r.msg === 'string') out.msg = r.msg;
  if (r && typeof r.tok === 'string') out.tok = r.tok;   // Add to stock: the Inventory form's one-time key
  if (r && r.bill > 0) out.bill = r.bill;                 // Open invoice: the bill that opens
  return out;
}));
// Sam 1 Dec (Saniya): Add to invoice: a request's parts go on its job card's bill (made when it has none), then the bill opens
router.post('/bill/parts-bill', bwRun((req, b) => bw.toBill(req.me, b)));
// Sam 19 Dec 2026: the list Prasad picks a typed part from (Oil, Cotton waste...): Saniya, the manager and the owners keep it
router.get('/bill/pp-items', bwRun(req => bw.ppList(req.me)));
router.post('/bill/pp-items', bwRun((req, b) => bw.ppSave(req.me, b)));
router.get('/bill/:id/tray', bwRun(req => bw.trayHistory(req.me, billId(req.params.id))));
// Sam 14 Dec: the job card's last estimate shows on its bill page
router.get('/bill/:id', bwRun(async req => { const v = await bw.view(billId(req.params.id), req.me); if (v.jc && !v.jc.missing) { v.jc.est = est.last(v.jc.id); v.jc.estWa = est.waState(); } return v; }));
const BILL_ACTS = {
  // update 26 (Sam 3 Dec): the advance on the bill, a pre-order on the bill, the mechanic's wallet on the mechanic's own bill
  advance: (me, id, b) => ctr.takeAdvance(me, id, b), 'advance-remove': (me, id, b) => ctr.removeAdvance(me, id, b), preorder: (me, id, b) => ctr.poLink(me, id, b),
  wallet: (me, id) => ctr.walletUse(me, id), 'wallet-off': (me, id) => ctr.walletRelease(me, id),
  add: (me, id, b) => bw.addItem(me, id, b.product_id, false), scan: (me, id, b) => bw.scan(me, id, String(b.code || '').slice(0, 80)),
  qty: (me, id, b) => bw.setQty(me, id, b.item_id, b.qty), remove: (me, id, b) => bw.removeItem(me, id, b.item_id),
  customer: (me, id, b) => bw.customer(me, id, b), 'bill-to': (me, id, b) => bw.billTo(me, id, b), pay: (me, id, b) => bw.pay(me, id, b),
  lock: (me, id, b) => bw.lock(me, id, b.lock === true || b.lock === 'lock'),
  // Sam 18 Dec: the owner opens a paid, dealer-credit or locked bill again
  reopen: (me, id) => bw.reopen(me, id),
  finalize: (me, id) => bw.finalize(me, id), part: (me, id, b) => bw.itemAct(me, id, b), tray: (me, id, b) => bw.trayPush(me, id, b.notes),
};
router.post('/bill/:id/:act', bwRun(async (req, b) => {
  const id = billId(req.params.id), f = Object.hasOwn(BILL_ACTS, req.params.act) ? BILL_ACTS[req.params.act] : null;
  if (!f) throw Object.assign(new Error('Unknown bill action.'), { status: 404 });
  const r = await f(req.me, id, b);
  return { ...r, bill: await bw.view(id, req.me) };
}));

// ---- update 26 (Sam 3 Dec 2026, server/counter.js): pre-orders, Customer advances, the mechanics and their wallets ----------
const ctrRun = (fn, roles) => async (req, res) => {
  try {
    if (req.me.business === 'ml') return res.status(403).json({ error: 'Your login is for The Moto Lab: its customer orders are in The Moto Lab panel.' });
    if (roles && !roles.includes(req.me.role) && !req.me.rep && !req.me.svc) return res.status(403).json({ error: 'Your login cannot see this.' });
    res.setHeader('Cache-Control', 'no-store');
    res.json(await fn(req, req.body || {}));
  } catch (e) {
    if (!e.status) console.error('counter:', e.message);
    res.status(e.status || 502).json({ error: e.status ? e.message : 'The old panel could not be reached: ' + String(e.message).slice(0, 160) });
  }
};
// the receipt to print: its own small script (the Print button) by a nonce; nothing else runs or loads
const ctrHtml = fn => (req, res) => {
  try {
    if (req.me.business === 'ml') throw Object.assign(new Error('Your login is for The Moto Lab.'), { status: 403 });
    const nonce = crypto.randomBytes(16).toString('base64');
    const h = fn(req, nonce);
    res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'`);
    res.setHeader('Cache-Control', 'no-store'); res.type('html').send(h);
  }
  catch (e) { res.status(e.status || 500).type('text/plain').send(e.message); }
};
const ctrId = v => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw Object.assign(new Error('Not found.'), { status: 404 }); return n; };
router.get('/ctr/counts', ctrRun(req => ctr.counts(req.me)));
router.get('/ctr/tpl', ctrRun(() => ({ tpl: ctr.tplMap() }), ['owner']));
router.post('/ctr/tpl', ctrRun((req, b) => ctr.saveTpl(req.me, b), ['owner']));
router.get('/po', ctrRun(req => ctr.poList(req.me, req.query)));
router.post('/po', ctrRun((req, b) => ctr.poCreate(req.me, b)));
router.get('/po/find', ctrRun(req => ctr.poFor(String(req.query.phone || ''), String(req.query.q || ''))));
router.get('/po/:id/receipt', ctrHtml((req, n) => ctr.poPrint(ctrId(req.params.id), n)));
router.get('/po/:id', ctrRun(req => ctr.poGet(ctrId(req.params.id))));
router.post('/po/:id/:act', ctrRun(async (req, b) => ctr.poAct(req.me, ctrId(req.params.id), String(req.params.act), b)));
router.get('/advances', ctrRun(req => ctr.advances(req.me, req.query), ['owner', 'accountant', 'manager']));
router.get('/mech', ctrRun(req => ctr.mechList(req.me, req.query)));
router.get('/mech/find', ctrRun(req => ctr.mechFind(req.me, String(req.query.q || ''))));
router.get('/mech/onb', ctrRun(req => ctr.mechOnb(req.me, req.query)));   // Mechanic onboarding (Sam 4 Dec): the page
router.get('/mech/ph', ctrRun(req => ctr.mechPh(req.me, String(req.query.phone || ''))));   // the Onboard form: in the list already?
router.get('/mech/slip/:id', ctrHtml((req, n) => ctr.mwPrint(ctrId(req.params.id), n)));
router.post('/mech', ctrRun((req, b) => ctr.mechAdd(req.me, b)));
router.get('/mech/:id', ctrRun(req => ctr.mechOne(req.me, ctrId(req.params.id))));
router.post('/mech/:id', ctrRun((req, b) => ctr.mechSet(req.me, ctrId(req.params.id), b)));

// ---- update 26 (server/reports.js): the Sales report's 9 reports of the old panel (PDF files made here) and
// Export invoices (a ZIP: a PDF of every paid or dealer credit bill of the dates, a folder for each business, an Excel list).
// Who sees the Sales report sees these (the same numbers).
const rep = require('./reports');
const repCan = me => BILL_ROLES.sales.includes(me.role) || !!me.rep || !!me.svc;
const repFail = (res, e, json) => {
  if (!e.status) console.error('reports:', e.message);
  const msg = e.status ? e.message : 'The bills could not be read: ' + String(e.message).slice(0, 160);
  if (json) res.status(e.status || 502).json({ error: msg }); else res.status(e.status || 502).type('text/plain').send(msg);
};
const repGate = req => {
  if (!repCan(req.me)) throw Object.assign(new Error('Your login cannot see this.'), { status: 403 });
  if (!billing.on()) throw Object.assign(new Error('The old panel link is off.'), { status: 409 });
};
const noTg = q => { const o = { ...(q || {}) }; delete o.tg; return o; };   // Mehek's targets come from the Moto Lab panel only
router.get('/reports/:name.pdf', async (req, res) => {
  try {
    repGate(req);
    const f = await rep.report(String(req.params.name), noTg(req.query), req.me);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${f.name}"`);
    res.setHeader('Cache-Control', 'no-store'); res.end(f.body);
  } catch (e) { repFail(res, e, false); }
});
// Mechanics report today / Mechanics reports (Sam 8 Dec 10:41 PM IST): each mechanic's job cards of the dates, for the page
router.get('/reports/mechanics.json', async (req, res) => {
  try { repGate(req); res.setHeader('Cache-Control', 'no-store'); res.json(await rep.mechJson(req.query)); } catch (e) { repFail(res, e, true); }
});
// The Moto Lab's Sales report on the owner's The Moto Lab page (Sam 9 Dec 8:27 AM IST): shown first, the PDF on a button
router.get('/reports/motolab.json', async (req, res) => {
  try { repGate(req); res.setHeader('Cache-Control', 'no-store'); res.json(await rep.mlJson(noTg(req.query), req.me)); } catch (e) { repFail(res, e, true); }
});
router.get('/export/invoices', async (req, res) => {
  try { repGate(req); res.setHeader('Cache-Control', 'no-store'); res.json(await rep.zipCheck(req.query)); } catch (e) { repFail(res, e, true); }
});
router.get('/export/invoices.zip', async (req, res) => {
  try {
    repGate(req);
    const z = await rep.zipBuild(req.query);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${z.name}"`);
    res.setHeader('Cache-Control', 'no-store'); res.end(z.body);
    try { db.run('INSERT INTO audit_log (at, account_id, action, collection, detail) VALUES (?,?,?,?,?)', C.stamp(C.now()), req.me.id || null, 'invoices ZIP', 'reports', `${z.name}: ${z.bills} bills`); } catch { /* the file went */ }
  } catch (e) { repFail(res, e, false); }
});

// ---- Part names import (update 21, server/partinfo.js): the owner uploads the file the catalogue side filled in (proper name,
// make, the vehicles it fits), sees what changes, then applies it; only name, brand, model (and the part number when ticked) --
const pi = require('./partinfo');
const piOwner = req => {
  if (req.me.role !== 'owner') throw Object.assign(new Error('Only the owner can do this.'), { status: 403 });
  if (req.me.business === 'ml') throw Object.assign(new Error('Your login is for The Moto Lab. This is for the Bike Surgeon parts.'), { status: 403 });
};
const piRun = fn => async (req, res) => {
  try {
    piOwner(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json(await fn(req, req.body || {}));
  } catch (e) {
    if (!e.status) console.error('part names:', e.message);
    res.status(e.status || 502).json({ error: e.status ? e.message : 'The database could not be reached: ' + String(e.message).slice(0, 160) });
  }
};
const piId = v => Number(v);
router.get('/partinfo/state', piRun(() => pi.state()));
router.post('/partinfo/upload', piRun(async req => pi.upload(req.me, req.query, await pi.body(req))));
router.get('/partinfo/:run/preview', piRun(req => pi.preview(piId(req.params.run), req.query)));
router.post('/partinfo/:run/apply', piRun((req, b) => pi.apply(req.me, piId(req.params.run), b)));
router.post('/partinfo/:run/undo', piRun(req => pi.undo(req.me, piId(req.params.run))));
router.get('/partinfo/:run/changes.csv', async (req, res) => {
  try {
    piOwner(req);
    const f = await pi.changesCsv(piId(req.params.run), req.query);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${f.name}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.end(f.text);
  } catch (e) {
    if (!e.status) console.error('part names:', e.message);
    res.status(e.status || 502).json({ error: e.status ? e.message : 'The database could not be reached: ' + String(e.message).slice(0, 160) });
  }
});

module.exports = { router, EXPORTS, csv };
