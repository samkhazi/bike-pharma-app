// Parts from outside, the customer's OK (Sam, 2 Dec 2026 18:14 IST): Nagaraj sends a part he has to get from outside "for
// customer approval" in the admin panel (To arrange, with the day it comes); the job card then shows on top of this Service
// floor with an alert, and its advisor:
//   send     sends it to the customer's app (the app's job card of this bike, through the app's integration API: the
//            customer gets "A part needs your OK" and answers Approve / Not now in the app), with the price the customer pays
//   yes/no   the customer's answer on a call (when the customer is not on the app, or answered the advisor on the phone)
// Every 30 s the customer's answers in the app are read and kept; when Nagaraj marks the part Arranged the customer's app is told
// "your part has come", when he marks it Not found the app's request is closed and the customer is told the advisor will call.
// The part's states live in the admin panel's database (prf_item, server/billwrite.js of 01-admin-panel; the same Linux user,
// ADMIN_DB_FILE): this panel writes only its own columns there (cs_*: sent, ok*: the customer's answer, told_at), never a table.
// The app's address and key: APP_API_URL and APP_API_KEY (bash /root/bs-erp-update.sh sets them); without them the advisor
// calls the customer and taps the answer here.
'use strict';
const fs = require('node:fs');
const live = require('./billing');

const env = k => String(process.env[k] || '').trim();
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const pad = n => String(n).padStart(2, '0');
// this machine's clock (the process runs in IST), not a demo clock: the admin panel writes real times too
const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const ymd = (d = new Date()) => stamp(d).slice(0, 10);
const first = s => String(s || '').trim().split(/\s+/)[0] || '';
const isAdv = u => !!u && !u.mech && !u.pp && !u.pick && ['owner', 'service_manager', 'service_advisor'].includes(u.role);
const on = () => live.on() && !!env('ADMIN_DB_FILE');
const appOn = () => /^https?:\/\/[^\s]+$/.test(env('APP_API_URL')) && env('APP_API_KEY').length >= 24;
const NOT_APP = 'Call the customer, then tap Customer said yes or Customer said no.';

// ---------------- the admin panel's database ---------------------------------------------------------------------------------
let ADB = null, TRIED = 0;
function adb() {
  if (ADB) return ADB;
  const f = env('ADMIN_DB_FILE');
  if (!f || Date.now() - TRIED < 30000) return null;
  TRIED = Date.now();
  if (!fs.existsSync(f)) { console.error('Part approvals: no admin database at ADMIN_DB_FILE'); return null; }
  try {
    const { DatabaseSync } = require('node:sqlite');
    const d = new DatabaseSync(f);
    d.exec('PRAGMA busy_timeout = 5000;');
    ADB = d;
  } catch (e) { console.error('Part approvals: the admin database did not open:', e.message); }
  return ADB;
}
// the flow's tables with the customer's OK columns (the admin panel makes them; an older admin panel: nothing to show)
let READY = false;
function ready() {
  const d = adb();
  if (!d) return null;
  if (!READY) {
    try {
      const have = new Set(d.prepare('PRAGMA table_info(prf_item)').all().map(c => c.name));
      READY = ['ap_at', 'ap_eta', 'ap_amt', 'cs_at', 'cs_x', 'ok', 'told_at'].every(c => have.has(c));
    } catch { READY = false; }
    if (!READY) return null;
  }
  return d;
}
// the admin panel adds ok_note with its update (looked at again each minute until it is there)
let NOTE = false, NOTE_AT = 0;
const hasNote = () => { if (!NOTE && Date.now() - NOTE_AT > 60000) { NOTE_AT = Date.now(); try { NOTE = ready().prepare('PRAGMA table_info(prf_item)').all().some(c => c.name === 'ok_note'); } catch { NOTE = false; } } return NOTE; };
const q = (sql, ...a) => ready().prepare(sql).all(...a);
const q1 = (sql, ...a) => ready().prepare(sql).get(...a);
const run = (sql, ...a) => ready().prepare(sql).run(...a);

// a part: send (asked, the advisor has not sent it), wait (with the customer), yes, no, arr (arranged), bill (on the bill), nf
const stOf = it => (it.nf_at ? 'nf' : it.add_at ? 'bill' : it.arr_at ? 'arr' : it.ok === 'no' ? 'no' : it.ok === 'yes' ? 'yes' : it.cs_at ? 'wait' : 'send');
const COLS = () => `i.rid, i.k, i.name, i.pn, i.q, i.ap_at, i.ap_by, i.ap_eta, i.ap_amt, i.cs_at, i.cs_by, i.cs_j, i.cs_c, i.cs_x, i.ok, i.ok_at, i.ok_via, i.ok_by,
  i.told_at, i.arr_at, i.nf_at, i.nf_why, i.add_at, ${hasNote() ? 'i.ok_note,' : ''} r.jc, r.plate, r.model, r.brand, r.ctr, r.done_at`;
const view = it => ({ rid: it.rid, k: it.k, name: it.name, pn: it.pn || '', q: it.q || 1, jc: it.jc, plate: it.plate || '', model: it.model || '', ctr: it.ctr || 0,
  st: stOf(it), at: it.ap_at, by: it.ap_by || '', eta: it.ap_eta || '', amt: it.ap_amt ?? null,
  cs: it.cs_at ? { at: it.cs_at, by: it.cs_by || '', app: !!it.cs_x } : null, ok: it.ok ? { v: it.ok, at: it.ok_at || '', via: it.ok_via || '', by: it.ok_by || '', note: it.ok_note || '' } : null,
  arr: it.arr_at || '', nf: it.nf_at ? it.nf_why || 'Not found' : '', told: it.told_at || '' });

// the parts asked: the open ones and the ones of the last 3 days
function list(user) {
  if (!on()) return { on: false, list: [] };
  if (!ready()) return { on: true, ready: false, app: appOn(), adv: isAdv(user), list: [], today: ymd(), now: stamp() };
  const since = stamp(new Date(Date.now() - 3 * 864e5));
  // a part still open on a request that is done = an old request the owner marked done (Sam 7 Dec): history, not shown here
  const L = q(`SELECT ${COLS()} FROM prf_item i JOIN prf_req r ON r.id = i.rid WHERE i.ap_at IS NOT NULL AND r.gone = 0
    AND NOT (r.done_at IS NOT NULL AND i.arr_at IS NULL AND i.nf_at IS NULL AND i.add_at IS NULL AND (i.ok IS NULL OR i.ok = 'yes'))
    AND ((i.arr_at IS NULL AND i.nf_at IS NULL AND i.add_at IS NULL AND (i.ok IS NULL OR i.ok = 'yes')) OR i.ap_at >= ? OR i.ok_at >= ? OR i.arr_at >= ? OR i.nf_at >= ?)
    ORDER BY i.ap_at DESC LIMIT 300`, since, since, since, since);
  return { on: true, ready: true, app: appOn(), adv: isAdv(user), list: L.map(view), today: ymd(), now: stamp() };
}
function itemOf(b) {
  const rid = Math.floor(Number(b && b.rid)), k = String((b && b.k) ?? '');
  if (!(rid > 0) || !k) throw fail(400, 'Which part?');
  if (!ready()) throw fail(409, 'The admin panel does not have the customer approvals yet: the owner runs the update first.');
  const it = q1(`SELECT ${COLS()} FROM prf_item i JOIN prf_req r ON r.id = i.rid WHERE i.rid = ? AND i.k = ? AND i.ap_at IS NOT NULL`, rid, k);
  if (!it) throw fail(404, 'This part is not waiting for a customer\'s OK.');
  return it;
}

// ---------------- the customer's app (its integration API) ---------------------------------------------------------------------
async function call(method, url, body) {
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
// the app's job card of an old job card (made by the app's bridge for the app's customers), else null
async function appJob(jc) {
  const refs = await call('GET', `/integration/v1/external-refs?entityType=job_card&system=old_bs&externalId=${encodeURIComponent(String(jc))}`);
  const id = Array.isArray(refs) && refs[0] && refs[0].entityId;
  return id ? call('GET', `/integration/v1/job-cards/${encodeURIComponent(id)}`) : null;
}
const istOf = iso => { const t = Date.parse(String(iso || '')); return Number.isFinite(t) ? stamp(new Date(t)) : stamp(); };

// ---------------- the advisor's buttons ---------------------------------------------------------------------------------------
const SENDING = new Set();
async function send(user, b) {
  if (!isAdv(user)) throw fail(403, 'Only a service advisor, the service manager or the owner sends a part to the customer.');
  // Sam 4 Dec (Flow 5, his OK 10:19 IST): nothing goes to the customer's phone; the advisor calls and taps the answer
  if (process.env.PA_APP_SEND !== '1') throw fail(410, 'Nothing goes to the customer\'s phone now: call the customer, then tap Approved or Not approved.');
  const it = itemOf(b), s = stOf(it), key = it.rid + '|' + it.k;
  if (s !== 'send') throw fail(409, s === 'wait' ? `${it.name} is with the customer already.` : `${it.name} does not wait for the customer's OK any more.`);
  const amt = Math.round(Number(String(b.amt ?? '').replace(/[₹,\s]/g, '')) * 100) / 100;
  if (!(Number.isFinite(amt) && amt > 0 && amt <= 500000)) throw fail(400, 'Write the price the customer pays for the part (₹).');
  const note = String(b.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
  if (!appOn()) throw fail(409, `The customer's app is not linked to this panel yet. ${NOT_APP}`);
  if (SENDING.has(key)) throw fail(409, 'It is being sent just now.');
  SENDING.add(key);
  try {
    let job;
    try { job = await appJob(it.jc); } catch (e) { throw fail(502, `${e.message} Try again, or ${NOT_APP.toLowerCase()}`); }
    if (!job) throw fail(409, `This customer is not on the Bike Surgeon app. ${NOT_APP}`);
    if (!['at_workshop', 'in_service'].includes(job.status)) throw fail(409, `The customer's app does not show this bike in the workshop now. ${NOT_APP}`);
    const before = new Set((job.extras || []).map(x => x.id)), name = `${it.name}${it.q > 1 ? ' × ' + it.q : ''}`.slice(0, 120);
    let after;
    try {
      after = await call('POST', `/integration/v1/job-cards/${encodeURIComponent(job.id)}/extras`, { partName: name, note, amount: amt, raisedByLabel: `${first(user.name) || 'Advisor'} · Bike Surgeon`.slice(0, 80) });
    } catch (e) { throw fail(e.code === 'not_in_workshop' ? 409 : 502, e.code === 'not_in_workshop' ? `The customer's app does not show this bike in the workshop now. ${NOT_APP}` : `${e.message} Try again.`); }
    const fresh = (after.extras || []).filter(x => !before.has(x.id)), x = fresh.find(e => e.partName === name) || fresh[fresh.length - 1];
    const ch = run(`UPDATE prf_item SET cs_at = ?, cs_by = ?, cs_j = ?, cs_c = ?, cs_x = ?, ap_amt = ? WHERE rid = ? AND k = ? AND cs_at IS NULL AND ok IS NULL`,
      stamp(), String(user.name || 'Advisor').slice(0, 60), job.id, (after.customer && after.customer.id) || job.customer.id, x ? x.id : '', amt, it.rid, it.k).changes;
    if (!ch) throw fail(409, 'Someone else did this just now. Look again.');
    return { msg: `${it.name} is in the customer's app now: Approve or Not now. Call the customer too.` };
  } finally { SENDING.delete(key); }
}
async function decide(user, b) {
  if (!isAdv(user)) throw fail(403, 'Only a service advisor, the service manager or the owner marks the customer\'s answer.');
  const v = b && b.v === 'yes' ? 'yes' : b && b.v === 'no' ? 'no' : '';
  if (!v) throw fail(400, 'Yes or no?');
  const it = itemOf(b), s = stOf(it);
  if (s !== 'send' && s !== 'wait') throw fail(409, s === 'yes' || s === 'no' ? `The customer said ${s} already.` : `${it.name} does not wait for the customer's OK any more.`);
  // the advisor's note (Sam 4 Dec, Flow 5): why not approved (needed), or anything for Nagaraj; the admin panel's column ok_note
  const note = String(b.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (v === 'no' && !note) throw fail(400, 'Write why the customer did not approve.');
  if (it.cs_x && appOn()) {
    try { await call('PUT', `/integration/v1/job-cards/${encodeURIComponent(it.cs_j)}/extras/${encodeURIComponent(it.cs_x)}`, { status: v === 'yes' ? 'approved' : 'declined', via: 'advisor' }); }
    catch (e) {
      if (e.code === 'already_decided') { await sync().catch(() => {}); throw fail(409, 'The customer answered in the app just now. Look again.'); }
      if (e.code !== 'job_closed' && e.http !== 404) throw fail(502, `${e.message} Try again.`);
    }
  }
  const t = stamp(), by = String(user.name || 'Advisor').slice(0, 60);
  const ch = run(`UPDATE prf_item SET cs_at = COALESCE(cs_at, ?), cs_by = COALESCE(cs_by, ?), cs_j = COALESCE(cs_j, ''), cs_c = COALESCE(cs_c, ''), cs_x = COALESCE(cs_x, ''),
      ok = ?, ok_at = ?, ok_via = 'advisor', ok_by = ? WHERE rid = ? AND k = ? AND ok IS NULL AND arr_at IS NULL AND nf_at IS NULL AND add_at IS NULL`, t, by, v, t, by, it.rid, it.k).changes;
  if (!ch) throw fail(409, 'Someone else did this just now. Look again.');
  if (note && hasNote()) run('UPDATE prf_item SET ok_note = ? WHERE rid = ? AND k = ?', note, it.rid, it.k);
  return { msg: v === 'yes' ? `${it.name}: approved. Nagaraj sees it and arranges the part.` : `${it.name}: not approved. Nothing is fitted; it shows on the bike's next job card.` };
}

// ---------------- every 30 s: the answers in the app, "your part has come", "not found" ------------------------------------
let SYNCING = null;
function sync() {
  if (SYNCING) return SYNCING;
  SYNCING = sync1().catch(e => console.error('Part approvals, the app:', e.message)).finally(() => { SYNCING = null; });
  return SYNCING;
}
async function sync1() {
  if (!on() || !appOn() || !ready()) return;
  const since = stamp(new Date(Date.now() - 30 * 864e5));
  const L = q(`SELECT ${COLS()} FROM prf_item i JOIN prf_req r ON r.id = i.rid WHERE i.cs_x IS NOT NULL AND i.cs_x <> '' AND r.gone = 0 AND i.ap_at >= ?
    AND ((i.ok IS NULL AND i.arr_at IS NULL AND i.nf_at IS NULL AND i.add_at IS NULL) OR (i.told_at IS NULL AND (i.arr_at IS NOT NULL OR i.nf_at IS NOT NULL)))
    ORDER BY i.ap_at LIMIT 100`, since);
  const jobs = new Map();
  for (const it of L) {
    try {
      if (!jobs.has(it.cs_j)) jobs.set(it.cs_j, await call('GET', `/integration/v1/job-cards/${encodeURIComponent(it.cs_j)}`).catch(e => (e.http === 404 ? null : Promise.reject(e))));
      const job = jobs.get(it.cs_j), x = job && (job.extras || []).find(e => e.id === it.cs_x), s = stOf(it);
      if (s === 'wait' || s === 'send') {
        if (x && x.status !== 'pending') {
          const app = x.decidedVia === 'app';
          run(`UPDATE prf_item SET ok = ?, ok_at = ?, ok_via = ?, ok_by = ? WHERE rid = ? AND k = ? AND ok IS NULL AND arr_at IS NULL AND nf_at IS NULL AND add_at IS NULL`,
            x.status === 'approved' ? 'yes' : 'no', istOf(x.decidedAt), app ? 'app' : 'advisor', app ? 'Customer (app)' : 'Advisor', it.rid, it.k);
        }
        continue;
      }
      if (!it.cs_c) { run('UPDATE prf_item SET told_at = ? WHERE rid = ? AND k = ? AND told_at IS NULL', stamp(), it.rid, it.k); continue; }
      if (it.arr_at && !it.nf_at) {
        await call('POST', '/integration/v1/notifications', { customerId: it.cs_c, kind: 'update', title: 'Your part has come',
          body: `${it.name} has come to the workshop. It is fitted on your bike now.`.slice(0, 500), jobCardId: it.cs_j, targetScreen: 'Track + live view' });
      } else if (it.nf_at) {
        if (x && x.status === 'pending') await call('PUT', `/integration/v1/job-cards/${encodeURIComponent(it.cs_j)}/extras/${encodeURIComponent(it.cs_x)}`, { status: 'declined', via: 'integration' }).catch(() => {});
        await call('POST', '/integration/v1/notifications', { customerId: it.cs_c, kind: 'update', title: 'A part could not be found',
          body: `${it.name} is not available now. Your advisor calls you about it.`.slice(0, 500), jobCardId: it.cs_j, targetScreen: 'Track + live view' });
      }
      run('UPDATE prf_item SET told_at = ? WHERE rid = ? AND k = ? AND told_at IS NULL', stamp(), it.rid, it.k);
    } catch (e) { console.error('Part approvals, the app:', it.rid, e.message); }
  }
}
function start() {
  if (!on()) return [];
  const t = setInterval(() => { sync(); }, 30000);
  setTimeout(() => { sync(); }, 5000).unref();
  return [t];
}

function routes(app, requireUser) {
  const wrap = fn => (req, res) => Promise.resolve().then(() => fn(req)).then(v => res.json(v), e => {
    const status = e.status && e.status < 600 ? e.status : 500;
    if (status === 500) console.error('Part approvals:', e);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : String(e.message) });
  });
  const body = req => (req.body && typeof req.body === 'object' ? req.body : {});
  app.get('/api/pa', requireUser, wrap(req => list(req.user)));
  app.post('/api/pa/send', requireUser, wrap(async req => ({ ...(await send(req.user, body(req))), ...list(req.user) })));
  app.post('/api/pa/decide', requireUser, wrap(async req => ({ ...(await decide(req.user, body(req))), ...list(req.user) })));
}

module.exports = { on, appOn, routes, start, list, sync };
