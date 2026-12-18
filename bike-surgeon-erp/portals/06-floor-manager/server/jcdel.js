// server/jcdel.js — Delete job card (Sam, 11 Dec 2026 11:35 AM IST, voice: "डिलीट करने का ऑप्शन भी दे दो सर्विस एडवाइजर को, हर एक जॉब
// कार्ड डिलीट भी कर पाए ... जब जॉब कार्ड बना रहे हैं तो भी वहाँ पे डिलीट ऑप्शन आना है ईच एंड एवरी पेज पे"; plan point 7 and Figma
// "Advisor job card (11 Dec)" A6, A6b and A7; his "haan" 12:01 PM IST).
//   Who     the service advisors, Sultan and the owners (not the mechanic manager's, parts, pickup or follow-up logins).
//   What    the job card goes out of the billing for good, with what hangs on it (the tables the 5 Dec delete of 161 old job
//           cards took): its parts requests, labour, customer's issues, Level checks, trays, feedback calls, next-service
//           reminder, WhatsApp log and the mechanic app's rows; an empty unpaid invoice of it goes too. The photos of New job
//           card and of the bike checks go with it. The mechanic of a job card in work is free again.
//   Copy    every row and photo is kept here 30 days (jc_bin, data/jc-bin/), with who deleted it, when and why.
//   Never   when money was taken (a paid, dealer-credit or final invoice, a payment, an advance) or parts are on its invoice:
//           the popup says why (A6b). Saniya takes the parts off the invoice first, so the stock goes back.
//           The owner (Sam 18 Dec): deletes it anyway; that bill stays as it is, with its money and parts.
//   Needs   the job card login's DELETE right on these tables (bash /root/bs-erp-update.sh mechanic, 11 Dec): JC_DELETE=1.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const C = require('./clock');
const db = require('./db');
const live = require('./billing');
const NJ = require('./newjc');
const { mysql, rows, ready, q, J, sub } = NJ.db;

const env = k => String(process.env[k] || '').trim();
const on = () => env('JC_DELETE') === '1' && NJ.on();
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const num = v => { const n = Number(String(v ?? '').replace(/[₹,\s]/g, '')); return Number.isFinite(n) ? n : 0; };
const line = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const plain = u => !!u && !u.mech && !u.pp && !u.pick && !u.fu;
const canDel = u => plain(u) && ['owner', 'service_manager', 'service_advisor'].includes(u.role);
// Sam 18 Dec 3:47 PM IST ("एडमिन ... जॉब कार्ड डिलीट कर सकता है ... सब कुछ कर सकता है"): the owner deletes any job card. Money is never
// deleted: a paid, dealer-credit or final bill, a payment, an advance or parts on its bill stay as they are (the bill keeps its
// number, money and parts; its job card shows as deleted), only the job card and what hangs on it go.
const isOwner = u => plain(u) && u.role === 'owner';
const KEEP_NOTE = 'Owner: the bill stays as it is, with its money and parts. Only the job card goes.';
const keepOf = why => why.map(w => ({ ...w, n: KEEP_NOTE }));
const rs = v => '₹' + Math.round(num(v)).toLocaleString('en-IN');
const jcNum = id => { const n = Math.floor(Number(id)); if (!(n > 0) || n > 2e9) throw fail(404, 'No such job card.'); return n; };
const KEEP_DAYS = 30;
const REASONS = ['Customer cancelled', 'Made by mistake', 'Same bike twice'];
const ADMIN = () => (env('ADMIN_LOCAL') || 'http://127.0.0.1:3040').replace(/\/+$/, '');

// ---------------- the billing's tables of a job card ----------------------------------------------------------------------------
// children first; job_card goes last. A table this billing does not have (or without the job card's column) is passed by.
const KIDS = ['service_parts_request_items', 'service_parts_request', 'job_labour_items', 'job_card_checklist', 'job_card_qc', 'tray_requests',
  'feedback_calls', 'next_service_reminders', 'whatsapp_send_log', 'np_job_events', 'np_job_state', 'np_push_lines'];
const MONEY = ['invoice', 'invoice_items', 'service_invoice', 'service_payments', 'advance_payments'];
let SHAPE = { at: 0, map: null };
async function shape() {
  if (SHAPE.map && Date.now() - SHAPE.at < 600000) return SHAPE.map;
  const all = [...KIDS, ...MONEY, 'job_card', 'mechanic'];
  const r = await rows(`SELECT ${J({ t: 'TABLE_NAME', c: 'COLUMN_NAME' })} FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() ` +
    `AND TABLE_NAME IN (${all.map(t => `'${t}'`).join(', ')}) ORDER BY TABLE_NAME, ORDINAL_POSITION;`);
  const map = new Map();
  for (const x of r) { const t = String(x.t || ''), c = String(x.c || ''); if (!t || !c) continue; if (!map.has(t)) map.set(t, []); map.get(t).push(c); }
  if (!map.has('job_card')) throw fail(424, 'The billing\'s job card table was not read. Try again in a moment.');
  SHAPE = { at: Date.now(), map };
  return map;
}
const has = (S, t, c) => (S.get(t) || []).includes(c);
const bq = c => '`' + String(c).replace(/`/g, '``') + '`';
// where a table's rows of job card n are ('' = this table is passed by)
function whereOf(S, t, n) {
  if (t === 'service_parts_request_items') return has(S, t, 'request_id') && has(S, 'service_parts_request', 'job_card_id')
    ? `request_id IN (SELECT id FROM \`service_parts_request\` WHERE job_card_id = ${n})` : '';
  return has(S, t, 'job_card_id') ? `job_card_id = ${n}` : '';
}
async function jcRow(n) {
  const r = (await rows(`SELECT ${J({ id: 'jc.id', p: sub('jc.vehicle_number', 24), mk: sub('jc.make', 40), mo: sub('jc.model', 60), n: sub('jc.name', 80),
    st: sub('jc.status', 24), mech: 'IFNULL(jc.mechanic_id, 0)' })} FROM \`job_card\` jc WHERE jc.id = ${n};`))[0];
  if (!r) throw fail(404, `Job card #${n} is not in the billing any more.`);
  return r;
}

// ---------------- money on the job card: never deleted then (A6b) ---------------------------------------------------------------
const MONEY_NOTE = 'A job card with a payment stays for the records. Ask an owner.';
async function moneyOf(S, n) {
  const out = { why: [], empty: [] };
  const fin = S.has('service_invoice') && has(S, 'service_invoice', 'job_card_id');
  if (fin) {
    const f = await rows(`SELECT ${J({ id: 'id' })} FROM \`service_invoice\` WHERE job_card_id = ${q(String(n))} LIMIT 1;`);
    if (f.length) out.why.push({ ic: 'receipt_long', t: 'Its invoice is final (paid or Finalize memo)', n: MONEY_NOTE });
  }
  if (S.has('service_payments') && has(S, 'service_payments', 'job_card_id')) {
    const p = await rows(`SELECT ${J({ id: 'id' })} FROM \`service_payments\` WHERE job_card_id = ${n} LIMIT 1;`);
    if (p.length) out.why.push({ ic: 'payments', t: 'A payment of this job card is recorded', n: MONEY_NOTE });
  }
  if (!S.has('invoice') || !has(S, 'invoice', 'job_card_id')) return out;
  const cols = { id: 'i.id', no: sub('i.invoice_no', 30), ps: sub('i.payment_status', 16) };
  if (has(S, 'invoice', 'advance_amount')) cols.adv = 'IFNULL(i.advance_amount, 0) * 1e0';
  if (has(S, 'invoice_items', 'invoice_id')) cols.items = '(SELECT COUNT(*) FROM `invoice_items` ii WHERE ii.invoice_id = i.id)';
  if (has(S, 'service_payments', 'invoice_id')) cols.pays = '(SELECT COUNT(*) FROM `service_payments` sp WHERE sp.invoice_id = i.id)';
  if (has(S, 'advance_payments', 'invoice_id')) cols.advs = '(SELECT COUNT(*) FROM `advance_payments` ap WHERE ap.invoice_id = i.id)';
  if (has(S, 'service_invoice', 'invoice_id')) cols.fin = '(SELECT COUNT(*) FROM `service_invoice` s WHERE s.invoice_id = i.id)';
  const also = fin && has(S, 'service_invoice', 'invoice_id') ? ` OR i.id IN (SELECT invoice_id FROM \`service_invoice\` WHERE job_card_id = ${q(String(n))})` : '';
  const inv = await rows(`SELECT ${J(cols)} FROM \`invoice\` i WHERE i.job_card_id = ${n}${also} ORDER BY i.id;`);
  for (const x of inv) {
    const no = line(x.no, 30) || '#' + num(x.id), ps = String(x.ps ?? '').trim().toUpperCase(), items = num(x.items);
    let bad = false;
    if (ps === 'PAID' || ps === 'CREDIT') { bad = true; out.why.push({ ic: 'payments', t: `Its invoice ${no} is ${ps === 'PAID' ? 'paid' : 'on dealer credit'}`, n: MONEY_NOTE }); }
    else if (num(x.adv) > 0 || num(x.advs) > 0) { bad = true; out.why.push({ ic: 'payments', t: `Money was taken on its invoice ${no}${num(x.adv) > 0 ? ` (${rs(x.adv)} advance)` : ''}`, n: MONEY_NOTE }); }
    else if (num(x.pays) > 0 || num(x.fin) > 0) { bad = true; out.why.push({ ic: 'payments', t: `A payment is recorded on its invoice ${no}`, n: MONEY_NOTE }); }
    if (items > 0) { bad = true; out.why.push({ ic: 'inventory_2', t: `Parts are on its invoice ${no} (${items} item${items === 1 ? '' : 's'})`, n: 'Saniya takes them off the invoice first, so the stock goes back. Then delete.' }); }
    if (!bad) out.empty.push(num(x.id));
  }
  return out;
}
// an empty unpaid invoice goes with the job card, checked once more by the billing itself in the same step
function invGuard(S) {
  const g = ["UPPER(TRIM(IFNULL(payment_status, ''))) NOT IN ('PAID', 'CREDIT')"];
  if (has(S, 'invoice', 'advance_amount')) g.push('IFNULL(advance_amount, 0) = 0');
  if (has(S, 'invoice_items', 'invoice_id')) g.push('NOT EXISTS (SELECT 1 FROM `invoice_items` ii WHERE ii.invoice_id = `invoice`.id)');
  if (has(S, 'service_payments', 'invoice_id')) g.push('NOT EXISTS (SELECT 1 FROM `service_payments` sp WHERE sp.invoice_id = `invoice`.id)');
  if (has(S, 'advance_payments', 'invoice_id')) g.push('NOT EXISTS (SELECT 1 FROM `advance_payments` ap WHERE ap.invoice_id = `invoice`.id)');
  if (has(S, 'service_invoice', 'invoice_id')) g.push('NOT EXISTS (SELECT 1 FROM `service_invoice` s WHERE s.invoice_id = `invoice`.id)');
  return g.join(' AND ');
}

// ---------------- this panel's own rows, photos and the copy --------------------------------------------------------------------
let MADE = false;
function local() {
  if (MADE) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS jc_bin (id INTEGER PRIMARY KEY AUTOINCREMENT, jc INTEGER NOT NULL, ms INTEGER NOT NULL, at TEXT NOT NULL,
      by_name TEXT, why TEXT, plate TEXT, cust TEXT, data TEXT NOT NULL, files TEXT, done INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS jc_bin_jc ON jc_bin (jc);
    CREATE TABLE IF NOT EXISTS jc_bin_ph (bin INTEGER NOT NULL, r INTEGER NOT NULL, pt INTEGER NOT NULL, data BLOB NOT NULL, at TEXT, by_name TEXT);`);
  MADE = true;
}
// the job card's rows in this panel (a table not made yet is passed by)
const LOCAL = ['mm_flow', 'mm_iss', 'newjc_cards', 'newjc_addlab', 'insp_pt', 'insp_r'];
function localRows(n) {
  const out = {};
  for (const t of LOCAL) { try { const r = db.all(`SELECT * FROM ${t} WHERE jc = ?`, n); if (r.length) out[t] = r; } catch { /* not made yet */ } }
  return out;
}
function localDrop(n, bin) {
  for (const t of LOCAL) { try { db.run(`DELETE FROM ${t} WHERE jc = ?`, n); } catch { /* not made yet */ } }
  try {
    db.run('INSERT INTO jc_bin_ph (bin, r, pt, data, at, by_name) SELECT ?, r, pt, data, at, "by" FROM insp_ph WHERE jc = ?', bin, n);
    db.run('DELETE FROM insp_ph WHERE jc = ?', n);
  } catch { /* no bike check photos yet */ }
}
const PH_KEYS = (NJ.PHOTOS || []).map(([k]) => k);
function photoFiles(n) {
  const dir = env('JC_PHOTO_DIR');
  if (!dir) return [];
  return PH_KEYS.map(k => path.join(dir, `${n}_${k}.jpg`)).filter(f => { try { return fs.statSync(f).isFile(); } catch { return false; } });
}
const dataDir = () => path.dirname(path.resolve(env('DB_FILE') || path.join(__dirname, '..', 'data', 'portal.db')));
const binDir = id => path.join(dataDir(), 'jc-bin', String(Math.floor(id)));
function movePhotos(n, bin) {
  const list = photoFiles(n), moved = [];
  if (!list.length) return moved;
  const to = binDir(bin);
  try { fs.mkdirSync(to, { recursive: true, mode: 0o700 }); } catch { return moved; }
  for (const f of list) {
    const dst = path.join(to, path.basename(f));
    try { fs.renameSync(f, dst); moved.push({ from: f, to: dst }); continue; } catch { /* another disk: copy, then take out */ }
    try { fs.copyFileSync(f, dst); fs.unlinkSync(f); moved.push({ from: f, to: dst }); } catch (e) { console.error('Delete job card: photo', path.basename(f), 'stays:', e.message); }
  }
  return moved;
}
// copies older than 30 days go for good
let PRUNED = 0;
function prune() {
  if (Date.now() - PRUNED < 3600000) return;
  PRUNED = Date.now(); local();
  for (const r of db.all('SELECT id FROM jc_bin WHERE ms < ?', Date.now() - KEEP_DAYS * 86400000)) {
    try { fs.rmSync(binDir(r.id), { recursive: true, force: true }); } catch { /* tried again next hour */ }
    db.run('DELETE FROM jc_bin_ph WHERE bin = ?', r.id);
    db.run('DELETE FROM jc_bin WHERE id = ?', r.id);
  }
}

// ---------------- the popup (A6 / A6b) -------------------------------------------------------------------------------------------
async function counts(S, n) {
  const sel = {};
  if (S.has('job_labour_items')) sel.lab = `(SELECT COUNT(*) FROM \`job_labour_items\` WHERE job_card_id = ${n})`;
  if (S.has('job_card_checklist')) sel.iss = `(SELECT COUNT(*) FROM \`job_card_checklist\` WHERE job_card_id = ${n})`;
  if (whereOf(S, 'service_parts_request', n)) sel.req = `(SELECT COUNT(*) FROM \`service_parts_request\` WHERE job_card_id = ${n})`;
  if (whereOf(S, 'job_card_qc', n)) sel.qc = `(SELECT COUNT(*) FROM \`job_card_qc\` WHERE job_card_id = ${n})`;
  const r = Object.keys(sel).length ? (await rows(`SELECT ${J(sel)};`))[0] || {} : {};
  let chk = 0, cph = 0;
  try { chk = num((db.one('SELECT COUNT(*) AS n FROM insp_r WHERE jc = ? AND done_at IS NOT NULL', n) || {}).n); } catch { /* none yet */ }
  try { cph = num((db.one('SELECT COUNT(*) AS n FROM insp_ph WHERE jc = ?', n) || {}).n); } catch { /* none yet */ }
  return { lab: num(r.lab), iss: num(r.iss), req: num(r.req), qc: num(r.qc), chk, ph: photoFiles(n).length + cph };
}
async function info(user, id) {
  if (!canDel(user)) throw fail(403, 'Only the advisors, Sultan and the owners delete a job card.');
  const n = jcNum(id);
  await ready(); local();
  const S = await shape(), c = await jcRow(n), m = await moneyOf(S, n);
  const own = isOwner(user) && m.why.length > 0;
  return { id: n, ok: !m.why.length || own, why: own ? [] : m.why, keep: own ? keepOf(m.why) : [], plate: line(c.p, 24), bike: line([c.mk, c.mo].filter(Boolean).join(' '), 80), cust: line(c.n, 80),
    counts: await counts(S, n), inv: m.empty.length, reasons: REASONS, days: KEEP_DAYS };
}

// ---------------- Delete -------------------------------------------------------------------------------------------------------
const BUSY = new Set();
async function del(user, id, b) {
  if (!canDel(user)) throw fail(403, 'Only the advisors, Sultan and the owners delete a job card.');
  const n = jcNum(id);
  let why = line(b.why, 40), note = line(b.note, 160);
  if (!REASONS.includes(why)) { why = note; note = ''; }
  const reason = line(note ? `${why}: ${note}` : why, 200);
  if (reason.length < 3) throw fail(422, 'Pick the reason, or type it under Other.');
  if (BUSY.has(n)) throw fail(409, `Job card #${n} is being deleted.`);
  BUSY.add(n);
  try {
    await ready(); local(); prune();
    const S = await shape(), c = await jcRow(n), m = await moneyOf(S, n);
    if (m.why.length && !isOwner(user)) throw fail(409, `Job card #${n} can't be deleted: ${m.why.map(x => x.t).join('; ')}.`);
    const kept = m.why.length ? m.why.map(x => x.t) : [];
    // 1. the copy of every row, read before anything goes
    const tabs = [...KIDS.map(t => [t, whereOf(S, t, n)]), ['job_card', `id = ${n}`], ['invoice', m.empty.length ? `id IN (${m.empty.join(', ')})` : '']]
      .filter(([t, w]) => w && S.has(t));
    const read = tabs.map(([t, w]) => `SELECT JSON_OBJECT('t', '${t}', 'r', JSON_OBJECT(${S.get(t).map(c => `'${c.replace(/'/g, "''")}', ${bq(c)}`).join(', ')})) FROM ${bq(t)} WHERE ${w};`);
    const data = { jc: n, rows: {}, local: localRows(n) };
    for (const x of await rows(read.join('\n'))) if (x && x.t) (data.rows[x.t] = data.rows[x.t] || []).push(x.r);
    if (!(data.rows.job_card || []).length) throw fail(404, `Job card #${n} is not in the billing any more.`);
    const by = line(user.name, 60);
    const bin = Number(db.run('INSERT INTO jc_bin (jc, ms, at, by_name, why, plate, cust, data, files) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      n, Date.now(), C.stamp(C.now()), by, reason, line(c.p, 24), line(c.n, 80), JSON.stringify(data), '[]').lastInsertRowid);
    // 2. out of the billing, in one step (nothing changes when any line fails)
    const w = ['START TRANSACTION;'], mid = Math.floor(num(c.mech));
    if (mid > 0 && S.has('mechanic') && String(c.st ?? '').trim().toUpperCase() === 'ONGOING')
      w.push(`UPDATE \`mechanic\` SET \`status\`='ACTIVE' WHERE id=${mid} AND \`status\`='BUSY' AND (SELECT COUNT(*) FROM \`job_card\` WHERE mechanic_id=${mid} AND status IN ('ONGOING','STREAM_STOPPED') AND id!=${n}) = 0;`);
    for (const t of KIDS) { const wh = whereOf(S, t, n); if (wh && S.has(t)) w.push(`DELETE FROM ${bq(t)} WHERE ${wh};`); }
    if (m.empty.length) w.push(`DELETE FROM \`invoice\` WHERE id IN (${m.empty.join(', ')}) AND job_card_id = ${n} AND ${invGuard(S)};`);
    w.push(`DELETE FROM \`job_card\` WHERE id = ${n};`, 'COMMIT;');
    try { await mysql(w.join('\n')); }
    catch (e) {
      db.run('DELETE FROM jc_bin WHERE id = ?', bin);
      if (/DELETE command denied/i.test(e.message)) throw fail(409, 'Delete job card is not switched on yet: the owner runs the server step "mechanic" once.');
      throw e;
    }
    // 3. this panel's rows and the photos go into the copy
    localDrop(n, bin);
    const moved = movePhotos(n, bin);
    db.run('UPDATE jc_bin SET files = ?, done = 1 WHERE id = ?', JSON.stringify(moved), bin);
    live.forget(n); live.tick();
    // the admin panel: its Complete note of the job card goes, and the invoice list is read again (an empty invoice went too)
    fetch(`${ADMIN()}/api/pub/jc-gone/${n}`, { method: 'POST', signal: AbortSignal.timeout(8000) })
      .then(r => { if (!r.ok) console.error('Delete job card: the admin panel answered', r.status); }, e => console.error('Delete job card: the admin panel:', e.message));
    console.log(`Delete job card: #${n} by ${by} (${reason}); copy ${bin}${kept.length ? '; kept: ' + kept.join('; ') : ''}`);
    return { ok: true, id: n, msg: `Job card #${n} is deleted.${kept.length ? ' Its bill stays as it is (money and parts not touched).' : ''} A copy is kept for ${KEEP_DAYS} days.` };
  } finally { BUSY.delete(n); }
}

function routes(app, requireUser) {
  const wrap = fn => (req, res) => Promise.resolve().then(() => fn(req)).then(v => res.json(v), e => {
    const status = e.status && e.status < 500 ? e.status : 500;
    if (status === 500) console.error('Delete job card:', e);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : e.message });
  });
  app.get('/api/jcdel/:id', requireUser, wrap(req => info(req.user, req.params.id)));
  app.post('/api/jcdel/:id', requireUser, wrap(req => del(req.user, req.params.id, req.body && typeof req.body === 'object' ? req.body : {})));
}

module.exports = { on, routes, canDel, _: { moneyOf, whereOf, invGuard, KIDS } };
