// server/counter.js — the money a customer pays before the bill, and the outside mechanic's wallet (update 26, Sam 3 Dec 2026
// 08:41 IST; his plan answer "HAA START ALL PHASE NOW IN ONESHOT", 09:02 IST).
//  1 Advance on a bill (Ongoing invoices > the vehicle > the bill > Take advance): Cash or UPI. A second advance is added to the
//    first (never written over it), the bill shows Advance and Balance, the payment collects only the balance. The billing's own
//    columns are written the way its advance-process.php writes them (invoice.advance_amount, advance_payment_method,
//    advance_paid_at, advance_note, balance_due and one advance_payments row per bill), so its prints and reports show it.
//    Every receipt is also kept here with its own day (Customer advances): the full record, which bill, which item, who took it.
//    FIXES told to Sam: a second advance adds up (the PHP replaced the first), only the owner removes an advance and must say why
//    (the PHP deleted it without a trace), an advance above the bill shows Return ₹X and the money given back is recorded.
//  2 Pre-orders of the Bike Pharma counter: PO-0001…, the customer (name, mobile, GSTIN, vehicle), the parts, the advance, the
//    receipt (print and WhatsApp), the list for Nagaraj and everyone (open > ordered > arrived), the WhatsApp when the part has
//    arrived, then the final bill takes the pre-order: its parts go on the bill and the advance comes off.
//  3 Customer with Mechanic: a Customer bill at MRP (no discount) for a customer an outside mechanic brought. When it is paid
//    the mechanic's discount of each part goes to that mechanic's wallet (slip MW-0001…, a slip, not a second sale), for parts
//    at our counter only, never cash. Ganesh checks each mechanic (Mechanic wallets page); the app shows the wallet.
// Nothing here writes the billing unless the bill switch is ON (Settings > Bills in the ERP) and the login is linked to a
// billing staff name, the same as the bills themselves.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('./db');
const C = require('./clock');
const B = require('./billing');
const BW = require('./billwrite');
const IMG = require('./rcptimg');

const X = BW._;
const { fl, iv } = B;
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const R2 = v => B.rp(Number(v) || 0, 2);
const PH = v => String(v ?? '').replace(/\D/g, '').slice(-10);
const txt = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const rs = v => '₹' + B.nf(R2(v), Number.isInteger(R2(v)) ? 0 : 2);
const MODES = { cash: 'Cash', upi: 'UPI' };
const modeOf = v => { const m = String(v ?? '').toLowerCase().trim(); if (!Object.hasOwn(MODES, m)) throw fail(400, 'Pick Cash or UPI.'); return m; };
const amtOf = (v, what = 'Amount') => {
  const s = String(v ?? '').trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s) || !(Number(s) > 0)) throw fail(400, `${what}: rupees, like 500 or 499.50.`);
  return R2(Number(s));
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nowT = () => X.now();
const envFile = k => {   // a line of the panel's .env read now (update.sh may add it while the panel runs)
  try { const m = new RegExp(`^${k}=(.*)$`, 'm').exec(fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8')); if (m) return m[1].trim().replace(/^(["'])(.*)\1$/, '$2'); } catch { /* not there */ }
  return String(process.env[k] || '').trim();
};
const meName = me => String(me && me.name || '');

/* ============================== tables (the admin panel's own database) ============================== */
let T0 = false;
function tables() {
  if (T0) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS cust_adv (id INTEGER PRIMARY KEY, at TEXT NOT NULL, day TEXT NOT NULL, biz TEXT NOT NULL, kind TEXT NOT NULL,
      ref TEXT NOT NULL DEFAULT '', bill_id INTEGER, po_id INTEGER, cust TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', vehicle TEXT NOT NULL DEFAULT '',
      item TEXT NOT NULL DEFAULT '', amount REAL NOT NULL, mode TEXT NOT NULL, by_name TEXT NOT NULL DEFAULT '', by_id INTEGER, note TEXT NOT NULL DEFAULT '',
      void_at TEXT, void_by TEXT, void_why TEXT);
    CREATE INDEX IF NOT EXISTS cust_adv_day ON cust_adv (day);
    CREATE INDEX IF NOT EXISTS cust_adv_bill ON cust_adv (bill_id);
    CREATE TABLE IF NOT EXISTS preorders (id INTEGER PRIMARY KEY, no TEXT NOT NULL UNIQUE, at TEXT NOT NULL, day TEXT NOT NULL, cust TEXT NOT NULL, phone TEXT NOT NULL,
      gstin TEXT NOT NULL DEFAULT '', vehicle TEXT NOT NULL DEFAULT '', items TEXT NOT NULL, total REAL NOT NULL, advance REAL NOT NULL, mode TEXT NOT NULL,
      days INTEGER NOT NULL DEFAULT 2, due TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open', by_name TEXT NOT NULL DEFAULT '', by_id INTEGER,
      ord_at TEXT, ord_by TEXT, arr_at TEXT, arr_by TEXT, bill_id INTEGER, bill_no TEXT, billed_at TEXT, billed_by TEXT,
      cancel_at TEXT, cancel_by TEXT, cancel_why TEXT, refund REAL, refund_mode TEXT, token TEXT NOT NULL, wa TEXT NOT NULL DEFAULT '[]');
    CREATE INDEX IF NOT EXISTS preorders_st ON preorders (status);
    CREATE INDEX IF NOT EXISTS preorders_ph ON preorders (phone);
    CREATE TABLE IF NOT EXISTS ml_orders (no TEXT PRIMARY KEY, j TEXT NOT NULL, at TEXT NOT NULL, token TEXT NOT NULL DEFAULT '', wa TEXT NOT NULL DEFAULT '[]');
    CREATE TABLE IF NOT EXISTS mechanics (id INTEGER PRIMARY KEY, phone TEXT NOT NULL UNIQUE, name TEXT NOT NULL, shop TEXT NOT NULL DEFAULT '', gstin TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'waiting', added_at TEXT NOT NULL, added_by TEXT NOT NULL DEFAULT '', checked_at TEXT, checked_by TEXT,
      note TEXT NOT NULL DEFAULT '', app_at TEXT, app_err TEXT NOT NULL DEFAULT '', app_dirty INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS mech_bills (bill_id INTEGER PRIMARY KEY, mech_id INTEGER NOT NULL, at TEXT NOT NULL, by_name TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS mech_wallet (id INTEGER PRIMARY KEY, mech_id INTEGER NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, bill_id INTEGER, bill_no TEXT NOT NULL DEFAULT '',
      slip TEXT NOT NULL DEFAULT '', amount REAL NOT NULL, lines TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
      token TEXT NOT NULL DEFAULT '', wa TEXT NOT NULL DEFAULT '');
    CREATE INDEX IF NOT EXISTS mech_wallet_m ON mech_wallet (mech_id);
    CREATE INDEX IF NOT EXISTS mech_wallet_b ON mech_wallet (bill_id);`);
  // Mechanic onboarding (Sam 4 Dec 2026 18:52 IST, Figma P1-P4): where each mechanic came from (app = the Bike Pharma app,
  // panel = added here, bill = with a Customer with Mechanic bill), the app's onboarding id (BPMO-n), the full address, the map point
  const have = new Set(db.all('PRAGMA table_info(mechanics)').map(c => c.name));
  for (const [c, ty] of [['src', "TEXT NOT NULL DEFAULT ''"], ['ext_id', 'TEXT'], ['address', "TEXT NOT NULL DEFAULT ''"], ['lat', 'REAL'], ['lng', 'REAL']]) {
    if (!have.has(c)) db.get().exec(`ALTER TABLE mechanics ADD COLUMN ${c} ${ty}`);
  }
  db.get().exec('CREATE UNIQUE INDEX IF NOT EXISTS mechanics_ext ON mechanics (ext_id) WHERE ext_id IS NOT NULL');
  // the mechanics added before: with a bill when a Customer with Mechanic bill was made within 5 minutes of the add
  db.run(`UPDATE mechanics SET src = CASE WHEN EXISTS (SELECT 1 FROM mech_bills b WHERE b.mech_id = mechanics.id
    AND ABS(strftime('%s', b.at) - strftime('%s', mechanics.added_at)) <= 300) THEN 'bill' ELSE 'panel' END WHERE src = ''`);
  T0 = true;
}
const tok = () => crypto.randomBytes(16).toString('hex');
function ledger(o) {
  tables();
  const t = nowT();
  return db.run(`INSERT INTO cust_adv (at, day, biz, kind, ref, bill_id, po_id, cust, phone, vehicle, item, amount, mode, by_name, by_id, note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    o.at || t.ymdHis, o.day || t.ymd, o.biz, o.kind, o.ref || '', o.bill || null, o.po || null, o.cust || '', o.phone || '', o.vehicle || '', o.item || '',
    R2(o.amount), o.mode, o.by || '', o.byId || null, o.note || '');
}

/* ============================== 1. the advance on a bill ============================== */
function advGuard(inv) {
  const st = String(inv.payment_status ?? '');
  if (st === 'PAID') throw fail(409, 'This bill is paid already.');
  if (st === 'CREDIT') throw fail(409, 'This bill is on dealer credit: no advance on it.');
}
async function vehicleOf(inv) {
  const jid = X.jcOf(inv);
  if (!(jid > 0)) return '';
  try { const r = await X.one(`SELECT JSON_OBJECT('v', CAST(vehicle_number AS CHAR)) FROM job_card WHERE id = ${jid};`); return r ? String(r.v ?? '').toUpperCase() : ''; } catch { return ''; }
}
// The billing's columns, as advance-process.php save_advance writes them, with the new total (the old one + this one)
async function writeAdv(st, id, inv, add, mode, line) {
  const have = new Set(await X.cols('invoice'));
  if (!have.has('advance_amount') || !have.has('advance_payment_method')) throw fail(409, 'This shop has no advance columns yet: take one advance in the old panel once, then try again here.');
  const old = R2(fl(inv.advance_amount ?? 0)), oldMode = String(inv.advance_payment_method ?? '').toLowerCase().trim();
  if (old > 0 && oldMode && oldMode !== mode) throw fail(409, `This bill already has a ${MODES[oldMode] || oldMode.toUpperCase()} advance of ${rs(old)}. A bill keeps one mode: take this one by ${MODES[oldMode] || oldMode.toUpperCase()} too.`);
  const total = R2(old + add), t = nowT();
  const { calc } = await X.calcOf(id, inv); const net = calc ? R2(calc.net_payable) : 0;
  const bal = net > 0 ? R2(Math.max(0, net - total)) : 0;
  const prev = String(inv.advance_note ?? '').trim();
  let note = prev ? `${prev}; ${line}` : line;
  if (note.length > 300) note = note.slice(note.length - 300);
  const paidAt = old > 0 && String(inv.advance_paid_at ?? '').trim() ? String(inv.advance_paid_at) : t.ymdHis;
  const w = [`UPDATE invoice SET advance_amount = ${X.ps(total)}, advance_payment_method = ${X.q(mode)}`
    + (have.has('advance_paid_at') ? `, advance_paid_at = ${X.q(paidAt)}` : '') + (have.has('advance_note') ? `, advance_note = ${X.q(note)}` : '')
    + (have.has('balance_due') ? `, balance_due = ${X.ps(bal)}` : '') + ` WHERE id = ${id} AND payment_status NOT IN ('PAID', 'CREDIT');`];
  const ac = await X.cols('advance_payments');
  if (ac.length) {
    const mc = ac.includes('advance_payment_method') ? 'advance_payment_method' : ac.includes('advance_method') ? 'advance_method' : '';
    const ex = iv(X.cells(await X.mysql(`SELECT id FROM advance_payments WHERE invoice_id = ${id} ORDER BY id LIMIT 1;`))[0]);
    const vals = { advance_amount: X.ps(total), advance_note: X.q(note), net_payable: X.ps(net), balance_due: X.ps(bal), created_by: X.q(st.n) };
    if (mc) vals[mc] = X.q(mode);
    if (ex > 0) {
      const set = Object.entries(vals).filter(([k]) => ac.includes(k)).map(([k, v]) => `\`${k}\` = ${v}`);
      if (set.length) w.push(`UPDATE advance_payments SET ${set.join(', ')} WHERE id = ${ex};`);   // paid_at stays the first receipt
    } else {
      Object.assign(vals, { invoice_id: String(id), customer_name: X.q(String(inv.customer_name ?? '')), customer_phone: X.q(String(inv.customer_phone ?? '')),
        vehicle_number: X.q(await vehicleOf(inv)), paid_at: X.q(t.ymdHis) });
      const k = Object.keys(vals).filter(c => ac.includes(c));
      w.push(`INSERT INTO advance_payments (${k.map(c => `\`${c}\``).join(', ')}) VALUES (${k.map(c => vals[c]).join(', ')});`);
    }
  }
  await X.mysql(`START TRANSACTION;\n${w.join('\n')}\nCOMMIT;`);
  const after = await X.invRow(id);
  if (Math.abs(R2(fl(after.advance_amount ?? 0)) - total) > 0.004) throw fail(409, 'This bill was paid or changed a moment ago: the advance was not saved.');
  return { total, net, bal };
}
async function takeAdvance(me, id, b) {
  tables();
  const st = await X.need(me, 'pay');
  const amount = amtOf(b.amount, 'Advance'), mode = modeOf(b.mode), note = txt(b.note, 120);
  const inv = await X.invRow(id); advGuard(inv);
  const no = String(inv.invoice_no || '') || '#' + id, t = nowT();
  const r = await writeAdv(st, id, inv, amount, mode, `${rs(amount)} ${MODES[mode]} ${t.dmy.slice(0, 5)} ${st.n}${note ? ' (' + note + ')' : ''}`);
  ledger({ biz: X.isCounter(inv) ? 'bp' : 'bs', kind: 'bill', ref: no, bill: id, cust: String(inv.customer_name ?? ''), phone: PH(inv.customer_phone),
    vehicle: await vehicleOf(inv), item: note, amount, mode, by: st.n, byId: me.id, note });
  X.audit(me, 'advance taken', `${no}: ${rs(amount)} ${MODES[mode]} (total ${rs(r.total)}) as ${st.n}`);
  X.soon();
  return { msg: r.net > 0 ? `${rs(amount)} advance saved. Balance to collect: ${rs(r.bal)}.` : `${rs(amount)} advance saved. The balance shows once the parts are on the bill.` };
}
// The owner only, with the reason: the whole advance of the bill goes (the billing's clear_advance), its receipts here are kept
// and marked (entered by mistake) or a return is recorded (given back to the customer). A pre-order on the bill goes back to Arrived.
async function removeAdvance(me, id, b) {
  tables();
  const st = await X.need(me, 'pay');
  if (me.role !== 'owner' && st.r !== 'owner') throw fail(403, 'Only the owner can remove an advance.');
  const why = txt(b.why, 160); if (why.length < 3) throw fail(400, 'Write why the advance is removed.');
  const back = b.how === 'returned';
  const inv = await X.invRow(id); advGuard(inv);
  const old = R2(fl(inv.advance_amount ?? 0)); if (!(old > 0)) throw fail(409, 'This bill has no advance.');
  const mode = String(inv.advance_payment_method ?? 'cash').toLowerCase().trim() || 'cash';
  const have = new Set(await X.cols('invoice'));
  const set = ['advance_amount = 0', "advance_payment_method = ''"];
  if (have.has('advance_paid_at')) set.push('advance_paid_at = NULL');
  if (have.has('advance_note')) set.push("advance_note = ''");
  if (have.has('balance_due')) set.push('balance_due = 0');
  const w = [`UPDATE invoice SET ${set.join(', ')} WHERE id = ${id} AND payment_status NOT IN ('PAID', 'CREDIT');`];
  if ((await X.cols('advance_payments')).length) w.push(`DELETE FROM advance_payments WHERE invoice_id = ${id};`);
  await X.mysql(`START TRANSACTION;\n${w.join('\n')}\nCOMMIT;`);
  const t = nowT(), no = String(inv.invoice_no || '') || '#' + id;
  const pos = db.all("SELECT * FROM preorders WHERE bill_id = ? AND status = 'billed'", id);
  for (const p of pos) db.run("UPDATE preorders SET status = 'arrived', bill_id = NULL, bill_no = NULL, billed_at = NULL, billed_by = NULL WHERE id = ?", p.id);
  if (back) ledger({ biz: X.isCounter(inv) ? 'bp' : 'bs', kind: 'ret', ref: no, bill: id, cust: String(inv.customer_name ?? ''), phone: PH(inv.customer_phone),
    vehicle: await vehicleOf(inv), amount: -R2(old - pos.reduce((s, p) => s + p.advance, 0)), mode: MODES[mode] ? mode : 'cash', by: st.n, byId: me.id, note: 'Advance given back: ' + why });
  else db.run("UPDATE cust_adv SET void_at = ?, void_by = ?, void_why = ? WHERE bill_id = ? AND kind = 'bill' AND void_at IS NULL", t.ymdHis, st.n, why, id);
  X.audit(me, 'advance removed', `${no}: ${rs(old)} ${back ? 'given back' : 'entered by mistake'} — ${why}`);
  X.soon();
  return { msg: `Advance removed from ${no}.${pos.length ? ` Pre-order ${pos.map(p => p.no).join(', ')} is back in the list (Arrived).` : ''}` };
}
// for the bill page: the receipts of this bill's advance (and its pre-orders)
function billAdv(id) {
  tables();
  const L = db.all("SELECT at, kind, ref, amount, mode, by_name, note, void_at FROM cust_adv WHERE bill_id = ? ORDER BY id", id).map(r => ({ at: r.at, kind: r.kind, ref: r.ref, amount: r.amount,
    mode: r.mode, by: r.by_name, note: r.note, void: !!r.void_at }));
  // pids: the parts each pre-order put on the bill (the bill page marks them "from PO-0012", Sam 8 Dec)
  const pos = db.all("SELECT no, advance, mode, at, items FROM preorders WHERE bill_id = ? AND status = 'billed'", id).map(p => ({ no: p.no, amount: p.advance, mode: p.mode, at: p.at,
    pids: (() => { try { return JSON.parse(p.items).map(x => iv(x && x.pid)).filter(n => n > 0); } catch { return []; } })() }));
  return { list: L, po: pos };
}
// after pay(): an advance above the bill was given back (recorded), a Customer with Mechanic bill credits the wallet
async function afterPay(me, st, id, inv, calc) {
  tables();
  try {
    // a bill the owner opened again (Sam 18 Dec) is paid a second time: only what was not returned at its first payment is added
    const RET = 'Returned at the payment: the advance was more than the bill';
    const before = calc && calc.advance > calc.net_payable + 0.004 ? -R2((db.one('SELECT SUM(amount) AS s FROM cust_adv WHERE bill_id = ? AND kind = ? AND note = ?', id, 'ret', RET) || {}).s || 0) : 0;
    if (calc && calc.advance > calc.net_payable + 0.004 && R2(calc.advance - calc.net_payable - before) > 0.004) {
      const back = R2(calc.advance - calc.net_payable - before), no = String(inv.invoice_no || '') || '#' + id;
      ledger({ biz: X.isCounter(inv) ? 'bp' : 'bs', kind: 'ret', ref: no, bill: id, cust: String(inv.customer_name ?? ''), phone: PH(inv.customer_phone),
        vehicle: await vehicleOf(inv), amount: -back, mode: MODES[calc.advance_method] ? calc.advance_method : 'cash', by: st.n, byId: me.id, note: RET });
    }
  } catch (e) { console.error('advance return of', id, e.message); }
  try { await cmPaid(me, st, id, inv); } catch (e) { console.error('mechanic wallet of', id, e.message); }
}

/* ============================== 2. pre-orders (Bike Pharma counter) ============================== */
const PO_ST = ['open', 'ordered', 'arrived', 'billed', 'cancelled'];
const poNext = () => { const r = db.one("SELECT MAX(CAST(SUBSTR(no, 4) AS INTEGER)) AS n FROM preorders"); return 'PO-' + String((r && r.n ? r.n : 0) + 1).padStart(4, '0'); };
const addDays = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1, d + n)); return x.toISOString().slice(0, 10); };
const dmyOf = ymd => /^\d{4}-\d\d-\d\d/.test(String(ymd || '')) ? `${ymd.slice(8, 10)}-${ymd.slice(5, 7)}-${ymd.slice(0, 4)}` : String(ymd || '');
function poOut(p, full) {
  const items = (() => { try { return JSON.parse(p.items); } catch { return []; } })();
  const today = nowT().ymd, late = ['open', 'ordered'].includes(p.status) && p.due < today;
  const o = { id: p.id, no: p.no, at: p.at, day: p.day, cust: p.cust, phone: p.phone, gstin: p.gstin, vehicle: p.vehicle, items, total: p.total, advance: p.advance,
    mode: p.mode, balance: R2(Math.max(0, p.total - p.advance)), days: p.days, due: p.due, note: p.note, status: p.status, late, by: p.by_name,
    ord: p.ord_at ? { at: p.ord_at, by: p.ord_by } : null, arr: p.arr_at ? { at: p.arr_at, by: p.arr_by } : null,
    bill: p.bill_id ? { id: p.bill_id, no: p.bill_no, at: p.billed_at, by: p.billed_by } : null,
    cancel: p.cancel_at ? { at: p.cancel_at, by: p.cancel_by, why: p.cancel_why, refund: p.refund, mode: p.refund_mode } : null };
  if (full) { try { o.wa = JSON.parse(p.wa || '[]'); } catch { o.wa = []; } }
  return o;
}
function poList(me, qy) {
  tables();
  const st = String(qy.st || 'open'), s = txt(qy.q, 40).toLowerCase(), dig = s.replace(/\D/g, '');
  let L = db.all('SELECT * FROM preorders ORDER BY id DESC LIMIT 2000');
  const count = { open: 0, ordered: 0, arrived: 0, billed: 0, cancelled: 0, late: 0, todo: 0 };
  const today = nowT().ymd;
  for (const p of L) { count[p.status] = (count[p.status] || 0) + 1; if (['open', 'ordered'].includes(p.status) && p.due < today) count.late++; }
  count.todo = count.open + count.late;
  if (st === 'open') L = L.filter(p => ['open', 'ordered', 'arrived'].includes(p.status));
  else if (PO_ST.includes(st)) L = L.filter(p => p.status === st);
  if (s) L = L.filter(p => p.no.toLowerCase().includes(s) || p.cust.toLowerCase().includes(s) || (dig.length >= 3 && p.phone.includes(dig)) || p.vehicle.toLowerCase().replace(/\s/g, '').includes(s.replace(/\s/g, '')));
  return { list: L.slice(0, 300).map(p => poOut(p)), count, wa: { ...waOk(), on: X.waOn(), tpl: tplMap() } };
}
function poGet(id) { tables(); const p = db.one('SELECT * FROM preorders WHERE id = ?', iv(id)); if (!p) throw fail(404, 'No such pre-order.'); return p; }
const canCreate = me => !!me && me.business !== 'ml' && me.role !== 'accountant';
function cleanItems(list) {
  if (!Array.isArray(list) || !list.length) throw fail(400, 'Add the part (or parts) the customer wants.');
  if (list.length > 30) throw fail(400, 'At most 30 parts on one pre-order.');
  return list.map(x => {
    const name = txt(x && x.name, 120); if (!name) throw fail(400, 'Each part needs its name.');
    const qty = iv(x.qty || 1); if (!(qty >= 1 && qty <= 99)) throw fail(400, `${name}: quantity 1 to 99.`);
    const mrp = x.mrp === '' || x.mrp == null ? 0 : amtOf(x.mrp, `${name}: price`);
    return { pid: iv(x.pid) > 0 ? iv(x.pid) : 0, name, part: txt(x.part, 60), brand: txt(x.brand, 40), qty, mrp };
  });
}
async function poCreate(me, b) {
  tables();
  if (!canCreate(me)) throw fail(403, 'Your login cannot make pre-orders.');
  const phone = PH(b.phone); if (!/^[6-9]\d{9}$/.test(phone)) throw fail(400, "Type the customer's 10-digit mobile.");
  const cust = txt(b.name, 80); if (!cust) throw fail(400, "Type the customer's name.");
  const gstin = txt(b.gstin, 15).toUpperCase().replace(/\s/g, ''); if (gstin && !/^[0-9A-Z]{15}$/.test(gstin)) throw fail(400, 'GSTIN must be 15 letters/digits.');
  const vehicle = txt(b.vehicle, 20).toUpperCase().replace(/\s+/g, '');
  const items = cleanItems(b.items);
  const total = R2(items.reduce((s, x) => s + x.mrp * x.qty, 0));
  const advance = amtOf(b.advance, 'Advance'), mode = modeOf(b.mode);
  if (total > 0 && advance > total) throw fail(400, `The advance (${rs(advance)}) is more than the parts (${rs(total)}).`);
  const days = Math.max(1, Math.min(30, iv(b.days || 2) || 2)), note = txt(b.note, 160);
  const t = nowT(), token = tok();
  let no = poNext();
  const ins = () => db.run(`INSERT INTO preorders (no, at, day, cust, phone, gstin, vehicle, items, total, advance, mode, days, due, note, status, by_name, by_id, token)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'open', ?,?,?)`, no, t.ymdHis, t.ymd, cust, phone, gstin, vehicle, JSON.stringify(items), total, advance, mode, days, addDays(t.ymd, days), note, meName(me), me.id, token);
  let r;
  try { r = db.tx(ins); } catch (e) { if (!/UNIQUE/i.test(e.message)) throw e; no = poNext(); r = db.tx(ins); }
  const id = Number(r.lastInsertRowid);
  ledger({ biz: 'bp', kind: 'po', ref: no, po: id, cust, phone, vehicle, item: items.map(x => x.name + (x.qty > 1 ? ' x' + x.qty : '')).join(', ').slice(0, 200), amount: advance, mode, by: meName(me), byId: me.id, note });
  X.audit(me, 'pre-order made', `${no}: ${cust}, advance ${rs(advance)} ${MODES[mode]}`);
  bump();
  const p = poGet(id);
  waPo(p, 'booked').catch(e => console.error('pre-order WhatsApp', no, e.message));
  return { id, no, msg: `${no} saved. Advance ${rs(advance)} by ${MODES[mode]}.${X.waOn() && waOk().ok ? ' The receipt goes on WhatsApp.' : ''}` };
}
async function poAct(me, id, act, b) {
  tables();
  if (!canCreate(me)) throw fail(403, 'Your login cannot change pre-orders.');
  const p = poGet(id), t = nowT();
  if (act === 'ordered') {
    if (p.status !== 'open') throw fail(409, `${p.no} is ${p.status}.`);
    db.run("UPDATE preorders SET status = 'ordered', ord_at = ?, ord_by = ? WHERE id = ?", t.ymdHis, meName(me), p.id);
    X.audit(me, 'pre-order ordered', p.no); bump();
    return { msg: `${p.no}: ordered from the supplier.` };
  }
  if (act === 'arrived') {
    if (!['open', 'ordered'].includes(p.status)) throw fail(409, `${p.no} is ${p.status}.`);
    db.run("UPDATE preorders SET status = 'arrived', arr_at = ?, arr_by = ? WHERE id = ?", t.ymdHis, meName(me), p.id);
    X.audit(me, 'pre-order arrived', p.no); bump();
    waPo(poGet(p.id), 'ready').catch(e => console.error('pre-order WhatsApp', p.no, e.message));
    return { msg: `${p.no}: arrived.${X.waOn() && waOk().ok ? ` ${p.cust} gets a WhatsApp.` : ` Tell ${p.cust} it is here.`}` };
  }
  if (act === 'cancel') {
    if (!['owner', 'manager'].includes(me.role)) throw fail(403, 'Only the owner or a manager cancels a pre-order.');
    if (!['open', 'ordered', 'arrived'].includes(p.status)) throw fail(409, `${p.no} is ${p.status}.`);
    const why = txt(b.why, 160); if (why.length < 3) throw fail(400, 'Write why it is cancelled.');
    const how = String(b.refund || '');
    if (!['cash', 'upi', 'keep'].includes(how)) throw fail(400, 'Pick how the advance goes back: Cash, UPI, or kept (no money back).');
    db.run("UPDATE preorders SET status = 'cancelled', cancel_at = ?, cancel_by = ?, cancel_why = ?, refund = ?, refund_mode = ? WHERE id = ?",
      t.ymdHis, meName(me), why, how === 'keep' ? 0 : p.advance, how === 'keep' ? '' : how, p.id);
    if (how !== 'keep') ledger({ biz: 'bp', kind: 'ret', ref: p.no, po: p.id, cust: p.cust, phone: p.phone, vehicle: p.vehicle, amount: -p.advance, mode: how, by: meName(me), byId: me.id, note: 'Pre-order cancelled: ' + why });
    X.audit(me, 'pre-order cancelled', `${p.no}: ${why}${how === 'keep' ? ' (advance kept)' : ` (${rs(p.advance)} back by ${MODES[how]})`}`); bump();
    return { msg: `${p.no} cancelled.${how === 'keep' ? '' : ` Give ${rs(p.advance)} back by ${MODES[how]}.`}` };
  }
  if (act === 'wa') {
    const kind = b.kind === 'ready' ? 'ready' : 'booked';
    const r = await waPo(p, kind);
    if (!r.ok) throw fail(409, 'WhatsApp not sent: ' + (r.why || 'unknown'));
    return { msg: 'WhatsApp sent.' };
  }
  if (act === 'bill') return poNewBill(me, p);
  throw fail(404, 'Unknown action.');
}
// The final bill takes the pre-order: an empty bill gets its customer, its parts with a billing product go on the bill
// (stock - 1 each, the bill's own price), the advance comes off (the billing's advance columns), the pre-order is Billed.
async function poLink(me, id, b) {
  tables();
  const st = await X.need(me, 'pay');
  const p = poGet(b.po);
  if (!['open', 'ordered', 'arrived'].includes(p.status)) throw fail(409, `${p.no} is ${p.status === 'billed' ? 'already on bill ' + (p.bill_no || '') : p.status}.`);
  let inv = await X.invRow(id); X.guard(inv);
  const oldAdv = R2(fl(inv.advance_amount ?? 0)), oldMode = String(inv.advance_payment_method ?? '').toLowerCase().trim();
  if (oldAdv > 0 && oldMode && oldMode !== p.mode) throw fail(409, `This bill already has a ${MODES[oldMode] || oldMode.toUpperCase()} advance; ${p.no} was paid by ${MODES[p.mode] || p.mode}. A bill keeps one mode: bill ${p.no} on its own bill.`);
  const ph = PH(inv.customer_phone);
  if (ph && ph !== p.phone && !b.force) throw fail(409, `This bill is for another mobile (${ph.slice(-4).padStart(10, '•')}). Open the pre-order customer's bill, or press Use it anyway.`);
  if (!ph || !String(inv.customer_name ?? '').trim()) {
    await X.mysql(`START TRANSACTION;\n${(await X.customerSql(id, inv, p.phone, p.cust, null)).join('\n')}\nCOMMIT;`);
    inv = await X.invRow(id);
  }
  if (p.gstin && (await X.cols('invoice')).includes('customer_gstin') && !String(inv.customer_gstin ?? '').trim()) await X.mysql(`UPDATE invoice SET customer_gstin = ${X.q(p.gstin)} WHERE id = ${id};`);
  const t = nowT(), no = String(inv.invoice_no || '') || '#' + id;
  await writeAdv(st, id, inv, p.advance, p.mode, `${rs(p.advance)} ${MODES[p.mode] || p.mode} ${dmyOf(p.day).slice(0, 5)} pre-order ${p.no}`);
  db.run("UPDATE preorders SET status = 'billed', bill_id = ?, bill_no = ?, billed_at = ?, billed_by = ? WHERE id = ?", id, no, t.ymdHis, st.n, p.id);
  db.run('UPDATE cust_adv SET bill_id = ? WHERE po_id = ? AND bill_id IS NULL', id, p.id);
  const items = (() => { try { return JSON.parse(p.items); } catch { return []; } })(), miss = [];
  for (const x of items) {
    if (!(x.pid > 0)) { miss.push(x.name); continue; }
    for (let k = 0; k < x.qty; k++) { try { await BW.addItem(me, id, x.pid, false); } catch (e) { miss.push(`${x.name} (${e.message})`); break; } }
  }
  X.audit(me, 'pre-order on bill', `${p.no} on ${no}: advance ${rs(p.advance)}`);
  bump();
  return { msg: `${p.no} is on ${no}: advance ${rs(p.advance)} comes off.${miss.length ? ' Add by hand: ' + miss.join(', ') + '.' : ''}` };
}
async function poNewBill(me, p) {
  if (!['open', 'ordered', 'arrived'].includes(p.status)) throw fail(409, `${p.no} is ${p.status}.`);
  const r = await BW.create(me, 'U');
  try { const out = await poLink(me, r.id, { po: p.id }); return { id: r.id, no: r.no, msg: out.msg }; }
  catch (e) { return { id: r.id, no: r.no, msg: `${r.no} made, but the pre-order is not on it yet: ${e.message}` }; }
}
// the open pre-orders of a customer, for the bill page
function poFor(phone, text) {
  tables();
  const ph = PH(phone), s = txt(text, 40).toLowerCase();
  let L = db.all("SELECT * FROM preorders WHERE status IN ('open', 'ordered', 'arrived') ORDER BY id DESC LIMIT 500");
  if (s) { const d = s.replace(/\D/g, ''); L = L.filter(p => p.no.toLowerCase().includes(s) || p.cust.toLowerCase().includes(s) || (d.length >= 4 && p.phone.includes(d))); }
  else if (ph) L = L.filter(p => p.phone === ph);
  else L = [];
  return { list: L.slice(0, 20).map(p => poOut(p)) };
}
// Sam 8 Dec 10:40 IST (Figma 640:2, his OK 11:07 IST): New invoice takes the customer's pre-orders. The mobile (optional) finds
// the open ones, the arrived ones come ticked; Create invoice makes the bill and puts each ticked one on it (its parts, its advance
// off), the same as Pre-order on the bill page. A mobile with none ticked is saved on the bill with the name the billing knows.
async function billNew(me, b) {
  tables();
  const type = String(b.type || ''), raw = String(b.cphone ?? '').trim(), ph = PH(raw);
  if (raw && !/^[6-9]\d{9}$/.test(ph)) throw fail(400, 'Customer mobile: the 10-digit number, or leave it empty.');
  const ids = [...new Set((Array.isArray(b.pos) ? b.pos : []).map(iv).filter(n => n > 0))];
  if (ids.length > 10) throw fail(400, 'At most 10 pre-orders on one bill.');
  const P = ids.map(poGet);
  for (const p of P) {
    if (!['open', 'ordered', 'arrived'].includes(p.status)) throw fail(409, `${p.no} is ${p.status === 'billed' ? 'already on bill ' + (p.bill_no || '') : p.status}.`);
    if (ph && p.phone !== ph) throw fail(409, `${p.no} is for another mobile.`);
  }
  if (new Set(P.map(p => p.phone)).size > 1) throw fail(409, 'The ticked pre-orders are of different mobiles: one customer on a bill.');
  if (new Set(P.map(p => p.mode)).size > 1) throw fail(409, `A bill keeps one advance mode (${P.map(p => `${p.no} ${MODES[p.mode] || p.mode}`).join(', ')}): tick the ones of one mode, bill the other on its own bill.`);
  const r = type === 'C' ? await cmCreate(me, b) : await BW.create(me, type);
  const msg = [r.msg || `${r.no} created.`];
  let on = 0, cust = null;
  for (const p of P) {
    try { msg.push((await poLink(me, r.id, { po: p.id })).msg); on++; }
    catch (e) { msg.push(`${p.no} is not on it: ${e.message}`); }
  }
  if (!P.length && ph) {
    cust = { ph, nm: '', saved: false };
    try {
      const po = db.one("SELECT cust FROM preorders WHERE phone = ? ORDER BY id DESC LIMIT 1", ph);
      const nm = String((await BW.nameOf(me, ph)).name || '').trim() || (po ? po.cust : '');
      if (nm) { const inv = await X.invRow(r.id); await X.mysql(`START TRANSACTION;\n${(await X.customerSql(r.id, inv, ph, nm, null)).join('\n')}\nCOMMIT;`); cust = { ph, nm, saved: true }; }
    } catch (e) { console.error('new bill: the customer of', r.no, e.message); }
  }
  return { id: r.id, no: r.no, msg: msg.join(' '), pmsg: msg.slice(1).join(' '), po: on, cust };
}

/* ============================== receipts (print, and the WhatsApp picture) ============================== */
const RCSS = `*{box-sizing:border-box}body{margin:0;background:#fff;color:#111;font:13px/1.45 Arial,Helvetica,sans-serif}.r{width:340px;margin:0 auto;padding:16px 14px}
.c{text-align:center}.shop{font-size:22px;font-weight:800;letter-spacing:.5px}.sub{font-size:11px;color:#333}.hr{border-top:1px dashed #111;margin:9px 0}
.t{font-size:15px;font-weight:800;text-align:center;margin:2px 0}.row{display:flex;justify-content:space-between;gap:10px}.row span:last-child{text-align:right;font-weight:700}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:4px 2px;text-align:left;vertical-align:top}th{border-bottom:1px solid #111;font-size:11px}td.n,th.n{text-align:right}
.big{font-size:17px;font-weight:800}.stamp{margin:8px auto;display:inline-block;padding:4px 12px;border:2px solid #111;border-radius:6px;font-weight:800;letter-spacing:1px}
.note{font-size:11px;color:#333}.yel{background:#FFD400;border-radius:8px;padding:6px 8px}@media print{.noprint{display:none}}`;
const HEAD = `<div class="c"><div class="shop">BIKE PHARMA</div><div class="sub">Parts counter of BikeSurgeon · SDRM AUTOMOTIVE PRIVATE LIMITED</div>
  <div class="sub">432 1ST MAIN RD, PB ROAD, DAVANAGERE-577006</div><div class="sub">GSTIN: 29ABPCS9793M1ZW</div></div>`;
// print = the page's script nonce (the print pages of the panel): a Print button and the printer opens by itself
const page = (title, body, print) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${RCSS}</style></head><body>${body}${print ? `<div class="c noprint" style="margin:6px 0 18px"><button id="pp" style="font:700 14px Arial,sans-serif;padding:9px 22px;border-radius:9px;border:0;background:#FFD400;color:#111;cursor:pointer">Print</button></div><script nonce="${esc(print)}">document.getElementById('pp').addEventListener('click',function(){window.print()});window.addEventListener('load',function(){setTimeout(function(){window.print()},250)})</script>` : ''}</body></html>`;
const ST_LABEL = { open: 'BOOKED', ordered: 'ORDERED', arrived: 'READY TO COLLECT', billed: 'BILLED', cancelled: 'CANCELLED' };
function poHtml(p, print) {
  const o = poOut(p);
  const rows = o.items.map(x => `<tr><td>${esc(x.name)}${x.part ? `<div class="note">${esc(x.part)}</div>` : ''}</td><td class="n">${x.qty}</td><td class="n">${x.mrp ? rs(x.mrp * x.qty) : '—'}</td></tr>`).join('');
  const body = `<div class="r">${HEAD}<div class="hr"></div><div class="t">PRE-ORDER RECEIPT</div>
  <div class="row"><span>Pre-order</span><span>${esc(o.no)}</span></div><div class="row"><span>Date</span><span>${esc(dmyOf(o.day))} ${esc(o.at.slice(11, 16))}</span></div>
  <div class="row"><span>Customer</span><span>${esc(o.cust)}</span></div><div class="row"><span>Mobile</span><span>${esc(o.phone)}</span></div>
  ${o.gstin ? `<div class="row"><span>GSTIN</span><span>${esc(o.gstin)}</span></div>` : ''}${o.vehicle ? `<div class="row"><span>Vehicle</span><span>${esc(o.vehicle)}</span></div>` : ''}
  <div class="hr"></div><table><thead><tr><th>Part</th><th class="n">Qty</th><th class="n">MRP</th></tr></thead><tbody>${rows}</tbody></table><div class="hr"></div>
  ${o.total ? `<div class="row"><span>Parts (MRP)</span><span>${rs(o.total)}</span></div>` : ''}
  <div class="row"><span>Advance paid (${MODES[o.mode] || o.mode})</span><span>${rs(o.advance)}</span></div>
  ${o.total ? `<div class="row big"><span>Balance at pickup</span><span>${rs(o.balance)}</span></div>` : ''}
  <div class="hr"></div><div class="c"><span class="stamp">${ST_LABEL[o.status] || o.status.toUpperCase()}</span></div>
  ${o.status === 'cancelled' && o.cancel ? `<div class="c note">Cancelled ${esc(dmyOf(o.cancel.at.slice(0, 10)))}${o.cancel.refund ? ` · ${rs(o.cancel.refund)} given back by ${MODES[o.cancel.mode] || o.cancel.mode}` : ''}</div>`
    : o.status === 'billed' && o.bill ? `<div class="c note">Billed on ${esc(o.bill.no)}: the advance came off the bill.</div>`
    : o.status === 'arrived' ? '<div class="c yel"><b>Your part has arrived.</b> Please come with this receipt.</div>'
    : `<div class="c yel"><b>Expected within ${o.days} day${o.days === 1 ? '' : 's'}</b> (by ${esc(dmyOf(o.due))}). We will message you when it arrives.</div>`}
  <p class="c note">Show this receipt (or its WhatsApp) at pickup. The advance comes off the final bill.${o.note ? '<br>Note: ' + esc(o.note) : ''}</p>
  <p class="c note">Made by ${esc(o.by)}</p></div>`;
  return page(`Pre-order ${o.no}`, body, print);
}
function mwHtml(w, m, print) {
  const lines = (() => { try { return JSON.parse(w.lines || '[]'); } catch { return []; } })();
  const bal = R2((db.one('SELECT SUM(amount) AS s FROM mech_wallet WHERE mech_id = ? AND id <= ?', w.mech_id, w.id) || {}).s || 0);
  const rows = lines.map(x => `<tr><td>${esc(x.name)}</td><td class="n">${x.qty}</td><td class="n">${rs(x.mrp)}</td><td class="n">${x.pct ? x.pct + '%' : '—'}</td><td class="n">${rs(x.credit)}</td></tr>`).join('');
  const body = `<div class="r">${HEAD}<div class="hr"></div><div class="t">MECHANIC WALLET SLIP</div><div class="c note">Mechanic copy · not a tax invoice, not a second sale</div><div class="hr"></div>
  <div class="row"><span>Slip</span><span>${esc(w.slip)}</span></div><div class="row"><span>Date</span><span>${esc(dmyOf(w.at.slice(0, 10)))} ${esc(w.at.slice(11, 16))}</span></div>
  <div class="row"><span>Mechanic</span><span>${esc(m.name)}</span></div>${m.shop ? `<div class="row"><span>Shop</span><span>${esc(m.shop)}</span></div>` : ''}
  <div class="row"><span>Customer bill</span><span>${esc(w.bill_no)}</span></div>
  <div class="hr"></div><table><thead><tr><th>Part</th><th class="n">Qty</th><th class="n">MRP</th><th class="n">Disc.</th><th class="n">Wallet</th></tr></thead><tbody>${rows}</tbody></table><div class="hr"></div>
  <div class="row big"><span>Added to the wallet</span><span>${rs(w.amount)}</span></div><div class="row"><span>Wallet balance</span><span>${rs(bal)}</span></div>
  <p class="c note">The customer paid MRP. Your discount on these parts is in your wallet, to buy parts at our counter. It cannot be taken as cash.</p></div>`;
  return page(`Mechanic wallet ${w.slip}`, body, print);
}
function pubPo(token) {
  tables();
  if (!/^[0-9a-f]{32}$/.test(String(token || ''))) return null;
  const p = db.one('SELECT * FROM preorders WHERE token = ?', token);
  return p ? poHtml(p, false) : null;
}
function pubMw(token) {
  tables();
  if (!/^[0-9a-f]{32}$/.test(String(token || ''))) return null;
  const w = db.one("SELECT * FROM mech_wallet WHERE token = ? AND token <> ''", token);
  const m = w && db.one('SELECT * FROM mechanics WHERE id = ?', w.mech_id);
  return w && m ? mwHtml(w, m, false) : null;
}
// The Moto Lab customer order (MA-…) as its panel sent it: the WhatsApp picture (the panel prints its own copy)
const ML_HEAD = `<div class="c"><div class="shop">THE MOTO LAB</div><div class="sub">SDRM AUTOMOTIVE PRIVATE LIMITED</div>
  <div class="sub">432 1ST MAIN RD, PB ROAD, DAVANAGERE-577006</div><div class="sub">GSTIN: 29ABPCS9793M1ZW</div></div>`;
const ML_ST = { ordered: 'ORDERED', arrived: 'READY TO COLLECT', given: 'BILLED', cancelled: 'CANCELLED' };
function mlHtml(o) {
  const bal = R2(Math.max(0, (o.total || 0) - (o.adv || 0))), adv = o.mode === 'Split' ? `cash ${rs(o.cash)} + UPI ${rs(R2(o.adv - o.cash))}` : o.mode;
  const body = `<div class="r">${ML_HEAD}<div class="hr"></div><div class="t">CUSTOMER ORDER RECEIPT</div>
  <div class="row"><span>Order</span><span>${esc(o.no)}</span></div><div class="row"><span>Date</span><span>${esc(o.date)} ${esc(o.at)}</span></div>
  <div class="row"><span>Customer</span><span>${esc(o.cust)}</span></div><div class="row"><span>Mobile</span><span>${esc(o.ph)}</span></div><div class="hr"></div>
  <div class="row"><span>Item</span><span>${esc(o.what)}${o.qty > 1 ? ' × ' + o.qty : ''}</span></div><div class="row"><span>Price</span><span>${rs(o.total)}</span></div>
  <div class="row"><span>Advance paid (${esc(adv)})</span><span>${rs(o.adv)}</span></div><div class="row big"><span>Balance at pickup</span><span>${rs(bal)}</span></div>
  <div class="hr"></div><div class="c"><span class="stamp">${ML_ST[o.st] || esc(String(o.st || '').toUpperCase())}</span></div>
  ${o.st === 'arrived' ? '<div class="c yel"><b>Your item has arrived.</b> Please come with this receipt.</div>' : o.st === 'ordered' ? `<div class="c yel"><b>Expected by ${esc(o.eta || '')}</b>. We will message you when it arrives.</div>` : ''}
  <p class="c note">Show this receipt at pickup. The advance comes off the final bill.</p><p class="c note">Made by ${esc(o.by)}</p></div>`;
  return page(`Order ${o.no}`, body, false);
}
function pubMl(token) {
  tables();
  if (!/^[0-9a-f]{32}$/.test(String(token || ''))) return null;
  const r = db.one("SELECT j FROM ml_orders WHERE token = ? AND token <> ''", token);
  try { return r ? mlHtml(JSON.parse(r.j)) : null; } catch { return null; }
}
// the same receipts as WhatsApp pictures (rcptimg.js draws them; the billing's picture maker does not run for this panel)
const SHOP_BP = ['BIKE PHARMA', 'Parts counter of BikeSurgeon · SDRM AUTOMOTIVE PRIVATE LIMITED'], SHOP_ML = ['THE MOTO LAB', 'SDRM AUTOMOTIVE PRIVATE LIMITED'];
const headImg = s => [{ k: 'c', t: s[0], v: 'shop', ls: 1 }, ...[s[1], '432 1ST MAIN RD, PB ROAD, DAVANAGERE-577006', 'GSTIN: 29ABPCS9793M1ZW'].map(t => ({ k: 'c', t, v: 'sub', c: '#333333' }))];
const noteImg = t => ({ k: 'p', runs: [{ t }] });
function poImg(p) {
  const o = poOut(p);
  return [...headImg(SHOP_BP), { k: 'hr' }, { k: 'c', t: 'PRE-ORDER RECEIPT', v: 't' },
    { k: 'row', l: 'Pre-order', r: o.no }, { k: 'row', l: 'Date', r: `${dmyOf(o.day)} ${o.at.slice(11, 16)}` }, { k: 'row', l: 'Customer', r: o.cust }, { k: 'row', l: 'Mobile', r: o.phone },
    ...(o.gstin ? [{ k: 'row', l: 'GSTIN', r: o.gstin }] : []), ...(o.vehicle ? [{ k: 'row', l: 'Vehicle', r: o.vehicle }] : []),
    { k: 'hr' }, { k: 'table', cols: [{ h: 'Part' }, { h: 'Qty', w: 70, r: 1 }, { h: 'MRP', w: 150, r: 1 }], rows: o.items.map(x => [[x.name, x.part || ''], String(x.qty), x.mrp ? rs(x.mrp * x.qty) : '—']) }, { k: 'hr' },
    ...(o.total ? [{ k: 'row', l: 'Parts (MRP)', r: rs(o.total) }] : []), { k: 'row', l: `Advance paid (${MODES[o.mode] || o.mode})`, r: rs(o.advance) },
    ...(o.total ? [{ k: 'row', l: 'Balance at pickup', r: rs(o.balance), big: 1 }] : []),
    { k: 'hr' }, { k: 'stamp', t: ST_LABEL[o.status] || o.status.toUpperCase() },
    ...(o.status === 'cancelled' && o.cancel ? [noteImg(`Cancelled ${dmyOf(o.cancel.at.slice(0, 10))}${o.cancel.refund ? ` · ${rs(o.cancel.refund)} given back by ${MODES[o.cancel.mode] || o.cancel.mode}` : ''}`)]
      : o.status === 'billed' && o.bill ? [noteImg(`Billed on ${o.bill.no}: the advance came off the bill.`)]
      : o.status === 'arrived' ? [{ k: 'yel', runs: [{ t: 'Your part has arrived.', b: 1 }, { t: ' Please come with this receipt.' }] }]
      : [{ k: 'yel', runs: [{ t: `Expected within ${o.days} day${o.days === 1 ? '' : 's'}`, b: 1 }, { t: ` (by ${dmyOf(o.due)}). We will message you when it arrives.` }] }]),
    noteImg('Show this receipt (or its WhatsApp) at pickup. The advance comes off the final bill.' + (o.note ? ' Note: ' + o.note : '')), noteImg(`Made by ${o.by}`)];
}
function mwImg(w, m) {
  const lines = (() => { try { return JSON.parse(w.lines || '[]'); } catch { return []; } })();
  const bal = R2((db.one('SELECT SUM(amount) AS s FROM mech_wallet WHERE mech_id = ? AND id <= ?', w.mech_id, w.id) || {}).s || 0);
  return [...headImg(SHOP_BP), { k: 'hr' }, { k: 'c', t: 'MECHANIC WALLET SLIP', v: 't' }, { k: 'c', t: 'Mechanic copy · not a tax invoice, not a second sale', v: 'sub', c: '#333333' }, { k: 'hr' },
    { k: 'row', l: 'Slip', r: w.slip }, { k: 'row', l: 'Date', r: `${dmyOf(w.at.slice(0, 10))} ${w.at.slice(11, 16)}` }, { k: 'row', l: 'Mechanic', r: m.name },
    ...(m.shop ? [{ k: 'row', l: 'Shop', r: m.shop }] : []), { k: 'row', l: 'Customer bill', r: w.bill_no }, { k: 'hr' },
    { k: 'table', cols: [{ h: 'Part' }, { h: 'Qty', w: 56, r: 1 }, { h: 'MRP', w: 118, r: 1 }, { h: 'Disc.', w: 74, r: 1 }, { h: 'Wallet', w: 118, r: 1 }],
      rows: lines.map(x => [x.name, String(x.qty), rs(x.mrp), x.pct ? x.pct + '%' : '—', rs(x.credit)]) }, { k: 'hr' },
    { k: 'row', l: 'Added to the wallet', r: rs(w.amount), big: 1 }, { k: 'row', l: 'Wallet balance', r: rs(bal) },
    noteImg('The customer paid MRP. Your discount on these parts is in your wallet, to buy parts at our counter. It cannot be taken as cash.')];
}
function mlImg(o) {
  const bal = R2(Math.max(0, (o.total || 0) - (o.adv || 0))), adv = o.mode === 'Split' ? `cash ${rs(o.cash)} + UPI ${rs(R2(o.adv - o.cash))}` : o.mode;
  return [...headImg(SHOP_ML), { k: 'hr' }, { k: 'c', t: 'CUSTOMER ORDER RECEIPT', v: 't' },
    { k: 'row', l: 'Order', r: o.no }, { k: 'row', l: 'Date', r: `${o.date || ''} ${o.at || ''}` }, { k: 'row', l: 'Customer', r: o.cust }, { k: 'row', l: 'Mobile', r: o.ph }, { k: 'hr' },
    { k: 'row', l: 'Item', r: `${o.what || ''}${o.qty > 1 ? ' × ' + o.qty : ''}` }, { k: 'row', l: 'Price', r: rs(o.total) }, { k: 'row', l: `Advance paid (${adv || ''})`, r: rs(o.adv) },
    { k: 'row', l: 'Balance at pickup', r: rs(bal), big: 1 }, { k: 'hr' }, { k: 'stamp', t: ML_ST[o.st] || String(o.st || '').toUpperCase() },
    ...(o.st === 'arrived' ? [{ k: 'yel', runs: [{ t: 'Your item has arrived.', b: 1 }, { t: ' Please come with this receipt.' }] }]
      : o.st === 'ordered' ? [{ k: 'yel', runs: [{ t: `Expected by ${o.eta || ''}`, b: 1 }, { t: '. We will message you when it arrives.' }] }] : []),
    noteImg('Show this receipt at pickup. The advance comes off the final bill.'), noteImg(`Made by ${o.by || ''}`)];
}
const poPrint = (id, nonce) => poHtml(poGet(id), nonce || 'x');
function mwPrint(id, nonce) {
  tables();
  const w = db.one('SELECT * FROM mech_wallet WHERE id = ?', iv(id)); if (!w || !w.slip) throw fail(404, 'No such slip.');
  const m = db.one('SELECT * FROM mechanics WHERE id = ?', w.mech_id);
  return mwHtml(w, m || { name: '', shop: '' }, nonce || 'x');
}

/* ============================== WhatsApp (SmartPing, the same key and picture maker as the WhatsApp bill) ============================== */
// The template names Sam makes in SmartPing (Settings > Bills in the ERP). Until a name is set there, the approved bill
// template (bill_receipt_live: the picture + name, amount, number) carries the receipt.
const TPL_KEYS = ['booked', 'ready', 'wallet'];
function tplMap() { let m = {}; try { m = JSON.parse(db.setting('wa_tpl', '{}')) || {}; } catch { m = {}; } return Object.fromEntries(TPL_KEYS.map(k => [k, String(m[k] || '')])); }
function saveTpl(me, b) {
  if (me.role !== 'owner') throw fail(403, 'Only the owner can change this.');
  const m = tplMap();
  for (const k of TPL_KEYS) if (b && typeof b[k] === 'string') { const v = b[k].trim(); if (v && !/^[A-Za-z0-9_ .-]{2,60}$/.test(v)) throw fail(400, 'A template name: letters, numbers and _ only.'); m[k] = v; }
  db.setSetting('wa_tpl', JSON.stringify(m)); X.audit(me, 'WhatsApp templates', JSON.stringify(m));
  return { tpl: m };
}
// the receipt picture: drawn here (rcptimg.js) and kept in the billing's public bills folder, where SmartPing fetches it;
// the name has a random part, so one customer's receipt cannot be guessed from another's
function picture(blocks, base) {
  const c = X.WAC(), file = `${base}_${nowT().unix}_${crypto.randomBytes(5).toString('hex')}.png`, out = path.join(c.dir, file);
  let png;
  try { png = IMG.render(blocks); } catch (e) { throw new Error('the receipt picture was not made: ' + String(e.message).slice(0, 80)); }
  try { fs.writeFileSync(out, png, { mode: 0o644 }); fs.chmodSync(out, 0o644); }
  catch (e) { throw new Error(`the receipt picture could not be saved in the bills folder (${e.code || e.message})`); }
  return { url: `${c.pub}/${file}`, filename: file };
}
// ready to send: the SmartPing key and the bills folder (the billing's picture maker is not needed for these)
function waOk() {
  const c = X.WAC(), why = [];
  if (X.waKey().length < 16) why.push('no SmartPing key in the panel .env');
  try { fs.accessSync(c.dir, fs.constants.W_OK); } catch { why.push('the bills folder cannot be written'); }
  return { ok: !why.length, why: why.join('; ') };
}
// SmartPing's own words when it says no (long codes hidden), so the owner sees why
const spWhy = r => { const t = String(r.text || '').replace(/[A-Za-z0-9_-]{24,}/g, '…').replace(/\s+/g, ' ').trim().slice(0, 140); return `SmartPing answered ${r.code}${t ? ': ' + t : ''}`; };
async function waSend(o) {
  if (!X.waOn()) return { ok: false, why: 'WhatsApp is switched off in Settings > Bills in the ERP' };
  const ok = waOk(); if (!ok.ok) return { ok: false, why: ok.why };
  const tpl = tplMap()[o.kind], c = X.WAC();
  const media = !tpl || o.kind === 'booked' ? picture(o.img(), o.base) : null;
  const body = { apiKey: X.waKey(), campaignName: tpl || 'bill_receipt_live', destination: '+91' + PH(o.phone), userName: o.name, source: 'erp-' + o.kind,
    templateParams: (tpl ? o.params : o.fallback).map(String), ...(media ? { media } : {}) };
  const r = await X.postJson(c.url, body);
  const good = r.code >= 200 && r.code < 300;
  return { ok: good, why: good ? '' : spWhy(r), tpl: tpl || 'bill_receipt_live' };
}
async function waPo(p, kind) {
  const o = poOut(p);
  const params = kind === 'ready' ? [o.cust, o.no, 'Bike Pharma', B.nf(o.balance, 2)] : [o.cust, o.no, 'Bike Pharma', B.nf(o.advance, 2), B.nf(o.balance, 2), String(o.days)];
  let r;
  try { r = await waSend({ kind, phone: o.phone, name: o.cust, img: () => poImg(poGet(p.id)), base: `po_${p.id}_${kind}`, params, fallback: [o.cust, B.nf(kind === 'ready' ? o.balance : o.advance, 2), o.no] }); }
  catch (e) { r = { ok: false, why: String(e.message).slice(0, 160) }; }
  const log = (() => { try { return JSON.parse(poGet(p.id).wa || '[]'); } catch { return []; } })();
  log.push({ at: nowT().ymdHis, kind, ok: !!r.ok, why: r.why || '' });
  db.run('UPDATE preorders SET wa = ? WHERE id = ?', JSON.stringify(log.slice(-10)), p.id);
  db.run('INSERT INTO audit_log (at, action, detail) VALUES (?,?,?)', C.stamp(C.now()), r.ok ? 'WhatsApp pre-order sent' : 'WhatsApp pre-order not sent', `${o.no} ${kind}${r.ok ? '' : ': ' + (r.why || '')}`);
  return r;
}

// the Moto Lab order's WhatsApp: booked (its receipt picture) and ready (arrived), sent here because the admin panel holds the
// SmartPing key; the days = from the order day to the vendor date (at least 1)
const dDays = (a, b) => { const x = ymdOf(a), y = ymdOf(b); if (!x || !y) return 2; return Math.max(1, Math.round((Date.parse(y + 'T00:00:00Z') - Date.parse(x + 'T00:00:00Z')) / 86400000)); };
async function waMl(no, kind) {
  const row = db.one('SELECT j, token, wa FROM ml_orders WHERE no = ?', no); if (!row) return null;
  const o = JSON.parse(row.j), bal = R2(Math.max(0, (o.total || 0) - (o.adv || 0)));
  const params = kind === 'ready' ? [o.cust, o.no, 'The Moto Lab', B.nf(bal, 2)] : [o.cust, o.no, 'The Moto Lab', B.nf(o.adv, 2), B.nf(bal, 2), String(dDays(o.date, o.eta))];
  let r;
  try { r = await waSend({ kind, phone: o.ph, name: o.cust, img: () => mlImg(o), base: `ml_${o.no}_${kind}`, params, fallback: [o.cust, B.nf(kind === 'ready' ? bal : o.adv, 2), o.no] }); }
  catch (e) { r = { ok: false, why: String(e.message).slice(0, 160) }; }
  const log = (() => { try { return JSON.parse(row.wa || '[]'); } catch { return []; } })();
  log.push({ at: nowT().ymdHis, kind, ok: !!r.ok, why: r.why || '' });
  db.run('UPDATE ml_orders SET wa = ? WHERE no = ?', JSON.stringify(log.slice(-10)), no);
  db.run('INSERT INTO audit_log (at, action, detail) VALUES (?,?,?)', C.stamp(C.now()), r.ok ? 'WhatsApp Moto Lab order sent' : 'WhatsApp Moto Lab order not sent', `${no} ${kind}${r.ok ? '' : ': ' + (r.why || '')}`);
  return r;
}

/* ============================== Customer advances (the full record, by the day the money came) ============================== */
const okDay = v => (/^\d{4}-\d\d-\d\d$/.test(String(v || '')) ? String(v) : null);
// the old panel's advance on a bill: its first receipt time (advance-process.php writes advance_paid_at, Indian time)
const advAt = inv => { const s = String(inv.advance_paid_at ?? '').trim(); return /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d/.test(s) ? s.replace('T', ' ').slice(0, 19) : ''; };
const modeKey = m => (m === 'upi' || m === 'card' || m === 'bank' ? m : 'cash');
// Every advance receipt of these days, on the day the money came: the ERP's own (bill advances, Bike Pharma pre-orders, what
// went back), the old panel's bill advances (from the bill itself: the old panel seldom writes advance_payments; a bill with
// receipts here is not counted twice) and The Moto Lab customer orders (booked, cancelled, an advance above its bill given back).
async function advRows(from, to) {
  tables();
  const out = [];
  for (const r of db.all('SELECT * FROM cust_adv WHERE day >= ? AND day <= ? ORDER BY at, id', from, to))
    out.push({ at: r.at, day: r.day, biz: r.biz, kind: r.kind, ref: r.ref, bill: r.bill_id, cust: r.cust, phone: r.phone, vehicle: r.vehicle, item: r.item, amount: r.amount, mode: r.mode, by: r.by_name, note: r.note,
      void: r.void_at ? { at: r.void_at, by: r.void_by, why: r.void_why } : null, src: 'erp' });
  const mine = new Set(db.all('SELECT DISTINCT bill_id FROM cust_adv WHERE bill_id IS NOT NULL').map(r => r.bill_id));
  let note = '', S = null;
  try { if (B.on()) S = await B.snapshot(); } catch (e) { note = 'The old panel’s advances could not be read: ' + String(e.message).slice(0, 120); }
  if (S) for (const c of S.bs.values()) {
    if (!(c.advance > 0) || mine.has(c.id)) continue;
    const inv = c.invoice, at = advAt(inv), day = at.slice(0, 10);
    if (!day || day < from || day > to) continue;
    out.push({ at, day, biz: c.job_card_id > 0 ? 'bs' : 'bp', kind: 'bill', ref: c.invoice_no, bill: c.id, cust: String(inv.customer_name ?? ''), phone: PH(inv.customer_phone),
      vehicle: String((c.job_card || {}).vehicle_number ?? '').toUpperCase(), item: '', amount: c.advance, mode: B.bsPayBucket(c.advance_method), by: '', note: String(inv.advance_note ?? ''), void: null, src: 'billing' });
  }
  // The Moto Lab customer orders (MA-…), as its panel sends them
  for (const r of db.all('SELECT j FROM ml_orders')) {
    let o; try { o = JSON.parse(r.j); } catch { continue; }
    const day = ymdOf(o.date);
    const item = `${o.what || ''}${o.qty > 1 ? ' x' + o.qty : ''}`;
    if (day && day >= from && day <= to) {
      const parts = o.mode === 'Split' ? [['cash', o.cash || 0], ['upi', R2((o.adv || 0) - (o.cash || 0))]] : [[o.mode === 'UPI' ? 'upi' : 'cash', o.adv || 0]];
      for (const [m, a] of parts) if (a > 0) out.push({ at: `${day} ${hm(o.at)}`, day, biz: 'ml', kind: 'po', ref: o.no, bill: null, cust: o.cust || '', phone: PH(o.ph), vehicle: '', item, amount: R2(a), mode: m, by: o.by || '', note: o.st === 'given' && o.bill ? 'Billed on ' + o.bill : '', void: null, src: 'ml' });
    }
    const rd = o.ret && ymdOf(o.ret.date);
    if (rd && rd >= from && rd <= to && o.ret.amt > 0) out.push({ at: `${rd} ${hm(o.ret.at)}`, day: rd, biz: 'ml', kind: 'ret', ref: o.no, bill: null, cust: o.cust || '', phone: PH(o.ph), vehicle: '', item,
      amount: -R2(o.ret.amt), mode: o.ret.mode === 'UPI' ? 'upi' : 'cash', by: o.ret.by || '', note: 'Order cancelled: ' + (o.ret.why || ''), void: null, src: 'ml' });
    const bd = o.back && ymdOf(o.back.date);   // an advance above its bill, given back at the bill
    if (bd && bd >= from && bd <= to && o.back.amt > 0) out.push({ at: `${bd} ${hm(o.back.at)}`, day: bd, biz: 'ml', kind: 'ret', ref: o.no, bill: null, cust: o.cust || '', phone: PH(o.ph), vehicle: '', item,
      amount: -R2(o.back.amt), mode: o.back.mode === 'UPI' ? 'upi' : 'cash', by: o.back.by || '', note: `Advance above bill ${o.bill || ''} given back`, void: null, src: 'ml' });
  }
  out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  return { out, note, S, mine };
}
function advTotals(rows) {
  const tot = { in: { cash: 0, upi: 0, card: 0, total: 0 }, out: { cash: 0, upi: 0, card: 0, total: 0 }, net: 0, biz: { bs: 0, bp: 0, ml: 0 } };
  for (const r of rows) {
    if (r.void) continue;
    const k = r.amount >= 0 ? 'in' : 'out', m = r.mode === 'upi' || r.mode === 'card' ? r.mode : 'cash';
    tot[k][m] = R2(tot[k][m] + Math.abs(r.amount)); tot[k].total = R2(tot[k].total + Math.abs(r.amount));
    tot.net = R2(tot.net + r.amount); tot.biz[r.biz] = R2((tot.biz[r.biz] || 0) + r.amount);
  }
  return tot;
}
// pre-orders waiting (open, ordered, arrived): the advance held for them
function advHeld() {
  const held = db.one("SELECT COUNT(*) AS n, COALESCE(SUM(advance), 0) AS s FROM preorders WHERE status IN ('open', 'ordered', 'arrived')") || { n: 0, s: 0 };
  for (const r of db.all('SELECT j FROM ml_orders')) { try { const o = JSON.parse(r.j); if (o.st === 'ordered' || o.st === 'arrived') { held.n++; held.s += fl(o.adv); } } catch { /* skipped */ } }
  return { count: held.n, amount: R2(held.s) };
}
const advOut = r => ({ ...r, phone: r.phone ? '••••••' + r.phone.slice(-4) : '' });
async function advances(me, qy) {
  tables();
  const t = nowT();
  let from, to, label = '';
  // the Sales report's presets (Today … Last month, or From/To), worked out like its own range; or plain from/to days
  if (qy.range) { const r = B.dateRange(qy, t.ymd); from = r.from; to = r.to; label = r.text; }
  else { to = okDay(qy.to) || t.ymd; from = okDay(qy.from) || to; }
  if (from > to) throw fail(400, 'From is after To.');
  const { out, note } = await advRows(from, to);
  return { from, to, label, rows: out.map(advOut), totals: advTotals(out), held: advHeld(), note };
}
// The Sales report's money of these dates, each rupee once, on the day it came (Sam 7 Dec: an advance taken today shows today):
// the paid bills' money without the advance inside them that has its own receipt day (that advance counts on its day, with the
// advances taken), the advances taken (bills, pre-orders, Moto Lab orders), the dealers' payments, minus what went back.
// D = the Sales report of these dates (billing.js sales()); an employee picked: that employee's bills and receipts.
async function moneyIn(D, from, to, staff = '') {
  const { out, note, S, mine } = await advRows(from, to);
  staff = String(staff || '').trim();
  const lw = v => String(v || '').trim().toLowerCase();
  const rows = !staff ? out : out.filter(r => (staff === '__none__' ? lw(r.by) === '' : lw(r.by) === lw(staff)));
  const Z = () => ({ cash: 0, upi: 0, card: 0, bank: 0, total: 0 });
  const add = (o, m, a) => { const k = modeKey(m); o[k] = R2(o[k] + a); o.total = R2(o.total + a); };
  const paid = Z(), used = Z(), adv = Z(), back = Z(), dealer = Z(), bills = Z(), total = Z();
  const CB = D.combined || {};
  for (const k of ['cash', 'upi', 'card']) add(paid, k, fl(CB[k]));
  // Bike Surgeon and Bike Pharma bills: the advance on the bill with a receipt day (the ERP's or the old panel's)
  let usedN = 0;
  for (const [id, part, mode] of (D.reconcile && D.reconcile.paid_adv) || []) {
    const c = S && S.bs.get(id);
    if (mine.has(id) || (c && advAt(c.invoice))) { add(used, mode, part); usedN++; }
  }
  // The Moto Lab bills paid with a customer order's advance (saved paid in full there): that advance came on the order day
  usedN += mlUsed(S, D, from, to, staff, (m, a) => add(used, m, a));
  for (const r of rows) { if (r.void) continue; if (r.amount >= 0) add(adv, r.mode, r.amount); else add(back, r.mode, -r.amount); }
  const DR = (D.dealer_credit && D.dealer_credit.received) || {};
  for (const k of ['cash', 'upi', 'card', 'bank']) add(dealer, k, fl(DR[k]));
  for (const k of ['cash', 'upi', 'card', 'bank', 'total']) { bills[k] = R2(paid[k] - used[k]); total[k] = R2(bills[k] + adv[k] + dealer[k] - back[k]); }
  const live = rows.filter(r => !r.void);
  return { from, to, note, money: { paid, used, used_bills: usedN, bills, adv, dealer, back, total },
    taken: live.filter(r => r.amount >= 0).length, given: live.filter(r => r.amount < 0).length, rows: rows.slice(-300).map(advOut), count: rows.length, held: advHeld() };
}
// the Moto Lab bills of these dates paid with a customer order's advance (saved paid in full in the billing): each one's advance,
// cash first, the rest UPI (as the panel uses it), to add(mode, amount); how many bills
function mlUsed(S, D, from, to, staff, add) {
  if (!(S && S.mlOk && D.motolab && D.motolab.success)) return 0;
  const lw = v => String(v || '').trim().toLowerCase();
  const day = new Map(S.mlDay), byNo = new Map();
  for (const c of S.ml.values()) byNo.set(String(c.invoice_no || '').toUpperCase(), c);
  let n = 0;
  for (const r of db.all('SELECT j FROM ml_orders')) {
    let o; try { o = JSON.parse(r.j); } catch { continue; }
    const A = R2(fl(o.used));
    if (o.st !== 'given' || !o.linked || !(A > 0) || !o.bill) continue;
    const c = byNo.get(String(o.bill).toUpperCase()), d = c ? day.get(c.id) : null;
    if (!c || !c.paid || !d || d < from || d > to) continue;
    if (staff && (staff === '__none__' ? lw(c.staff) !== '' : lw(c.staff) !== lw(staff))) continue;
    const ca = R2(Math.min(o.mode === 'Cash' ? A : o.mode === 'Split' ? fl(o.cash) : 0, A));
    add('cash', ca); add('upi', R2(A - ca)); n++;
  }
  return n;
}
// The Moto Lab alone (its Sales report, Sam 9 Dec 8:27 AM IST: "divided like cash, how much paid ... as Bike Surgeon's"): the money
// of these dates, each rupee once on the day it came, as moneyIn: its paid bills' money without the customer order advance in them
// (it came on the order day), the order advances taken, minus what went back (a cancelled order, an advance above its bill).
// D = the Sales report of these dates (billing.js sales()). null when The Moto Lab bills could not be read.
async function mlMoneyIn(D, from, to) {
  const ML = D && D.motolab && D.motolab.success ? D.motolab : null;
  if (!ML) return null;
  const { out, note, S } = await advRows(from, to);
  const Z = () => ({ cash: 0, upi: 0, card: 0, bank: 0, total: 0 });
  const add = (o, m, a) => { const k = modeKey(m); o[k] = R2(o[k] + a); o.total = R2(o.total + a); };
  const paid = Z(), used = Z(), adv = Z(), back = Z(), bills = Z(), total = Z(), C0 = ML.collected || {};
  for (const k of ['cash', 'upi', 'card']) add(paid, k, fl(C0[k]));
  const usedN = mlUsed(S, D, from, to, '', (m, a) => add(used, m, a));
  const rows = out.filter(r => r.biz === 'ml');
  for (const r of rows) { if (r.void) continue; if (r.amount >= 0) add(adv, r.mode, r.amount); else add(back, r.mode, -r.amount); }
  for (const k of ['cash', 'upi', 'card', 'bank', 'total']) { bills[k] = R2(paid[k] - used[k]); total[k] = R2(bills[k] + adv[k] - back[k]); }
  const live = rows.filter(r => !r.void);
  let hn = 0, hs = 0;
  for (const r of db.all('SELECT j FROM ml_orders')) { try { const o = JSON.parse(r.j); if (o.st === 'ordered' || o.st === 'arrived') { hn++; hs += fl(o.adv); } } catch { /* skipped */ } }
  return { from, to, note, money: { paid, used, used_bills: usedN, bills, adv, back, total },
    taken: live.filter(r => r.amount >= 0).length, given: live.filter(r => r.amount < 0).length, rows: rows.slice(-300).map(advOut), count: rows.length, held: { count: hn, amount: R2(hs) } };
}
const ymdOf = v => { const s = String(v || ''); const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s); return m ? `${m[3]}-${m[2]}-${m[1]}` : /^\d{4}-\d\d-\d\d$/.test(s) ? s : ''; };
const hm = v => { const m = /(\d{1,2}):(\d{2})\s*([ap]m)?/i.exec(String(v || '')); if (!m) return '00:00:00'; let h = +m[1]; const ap = (m[3] || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; return `${String(h).padStart(2, '0')}:${m[2]}:00`; };
// The Moto Lab panel sends each customer order when it changes (and all once when it starts): kept as sent. A new order of
// today sends its "booked" WhatsApp, an order that arrived its "ready" one (not on the very first batch: no old messages).
function mlOrders(list) {
  tables();
  if (!Array.isArray(list)) throw fail(400, 'orders must be a list.');
  const t = nowT(), first = !db.one('SELECT 1 AS x FROM ml_orders LIMIT 1'), send = [];
  const back = b => (b && typeof b === 'object' && fl(b.amt) > 0 ? { amt: fl(b.amt), mode: b.mode === 'UPI' ? 'UPI' : 'Cash', why: txt(b.why, 160), date: txt(b.date, 10), at: txt(b.at, 12), by: txt(b.by, 60) } : null);
  db.tx(() => {
    for (const o of list.slice(0, 5000)) {
      if (!o || typeof o.no !== 'string' || !/^MA-\d{1,6}$/.test(o.no)) continue;
      const keep = { no: o.no, date: txt(o.date, 10), at: txt(o.at, 12), cust: txt(o.cust, 80), ph: PH(o.ph), what: txt(o.what, 160), qty: iv(o.qty) || 1, total: fl(o.total), adv: fl(o.adv),
        mode: ['Cash', 'UPI', 'Split'].includes(o.mode) ? o.mode : 'Cash', cash: fl(o.cash), eta: txt(o.eta, 10), st: txt(o.st, 12), by: txt(o.by, 60), bill: txt(o.bill, 30),
        linked: !!o.linked, used: o.used == null ? null : fl(o.used), ret: back(o.ret), back: back(o.back) };
      const had = db.one('SELECT j FROM ml_orders WHERE no = ?', o.no);
      let prev = null; try { prev = had ? JSON.parse(had.j) : null; } catch { prev = null; }
      if (had) db.run('UPDATE ml_orders SET j = ?, at = ? WHERE no = ?', JSON.stringify(keep), t.ymdHis, o.no);
      else db.run('INSERT INTO ml_orders (no, j, at, token) VALUES (?,?,?,?)', o.no, JSON.stringify(keep), t.ymdHis, tok());
      if (first || !/^[6-9]\d{9}$/.test(keep.ph)) continue;
      if (!had && keep.st === 'ordered' && ymdOf(keep.date) === t.ymd) send.push([o.no, 'booked']);
      else if (prev && prev.st === 'ordered' && keep.st === 'arrived') send.push([o.no, 'ready']);
    }
  });
  for (const [no, kind] of send) waMl(no, kind).catch(e => console.error('Moto Lab order WhatsApp', e.message));
  bump();
  return { ok: true };
}

/* ============================== 3. Customer with Mechanic and the mechanic's wallet ============================== */
const M_ST = { waiting: 'Waiting for Ganesh', verified: 'Verified', blocked: 'Blocked' };
const mechOut = (m, bal) => ({ id: m.id, phone: m.phone, name: m.name, shop: m.shop, gstin: m.gstin, city: m.city, status: m.status, label: M_ST[m.status] || m.status,
  added: { at: m.added_at, by: m.added_by }, checked: m.checked_at ? { at: m.checked_at, by: m.checked_by } : null, note: m.note, balance: bal == null ? balance(m.id) : bal,
  app: { at: m.app_at || '', err: m.app_err || '' }, src: SRC_L[m.src] ? m.src : 'panel', address: m.address || '' });
const SRC_L = { app: 'Bike Pharma app', panel: 'Added here', bill: 'First bill' };
const balance = mid => R2((db.one('SELECT COALESCE(SUM(amount), 0) AS s FROM mech_wallet WHERE mech_id = ?', mid) || {}).s || 0);
const mechById = id => db.one('SELECT * FROM mechanics WHERE id = ?', iv(id));
const mechByPhone = ph => db.one('SELECT * FROM mechanics WHERE phone = ?', PH(ph));
function cleanMech(b, need) {
  const phone = PH(b.phone); if (!/^[6-9]\d{9}$/.test(phone)) throw fail(400, "Type the mechanic's 10-digit mobile.");
  const name = txt(b.name, 80); if (need && !name) throw fail(400, "Type the mechanic's name.");
  const shop = txt(b.shop, 100), city = txt(b.city, 60);
  const gstin = txt(b.gstin, 15).toUpperCase().replace(/\s/g, ''); if (gstin && !/^[0-9A-Z]{15}$/.test(gstin)) throw fail(400, 'GSTIN must be 15 letters/digits.');
  return { phone, name, shop, city, gstin };
}
// add (the Onboard mechanic form, the Mechanic wallets page or the bill): a number already in the list is not added again, only
// its empty details are filled in (Sam 4 Dec, Figma P2). Added by Ganesh or the owner (canCheck) = verified at once; added by
// anyone else = waits for Ganesh's check.
const fillEmpty = (id, x) => db.run(`UPDATE mechanics SET shop = CASE WHEN shop = '' THEN ? ELSE shop END, gstin = CASE WHEN gstin = '' THEN ? ELSE gstin END,
  city = CASE WHEN city = '' THEN ? ELSE city END, address = CASE WHEN address = '' THEN ? ELSE address END, note = CASE WHEN note = '' THEN ? ELSE note END,
  lat = COALESCE(lat, ?), lng = COALESCE(lng, ?), app_dirty = 1 WHERE id = ?`, x.shop || '', x.gstin || '', x.city || '', x.address || '', x.note || '',
  x.lat ?? null, x.lng ?? null, id);
function mechAdd(me, b) {
  tables();
  if (me.business === 'ml') throw fail(403, 'Your login is for The Moto Lab.');
  const x = { ...cleanMech(b, true), address: txt(b.address, 200), note: txt(b.note, 160) }, t = nowT();
  if (b.from === 'onb' && !x.shop) throw fail(400, "Type the mechanic's garage name.");
  if (b.from === 'onb' && !x.city) throw fail(400, 'Type the area or town.');
  const ex = mechByPhone(x.phone);
  if (ex) {
    fillEmpty(ex.id, x);
    bump(); pushSoon();
    return { mech: mechOut(mechById(ex.id)), status: 'exists', msg: `${ex.name} is already in the list (${M_ST[ex.status] || ex.status}): not added again, empty details filled in.` };
  }
  const ok = canCheck(me), src = b.from === 'bill' ? 'bill' : 'panel';
  const r = db.run(`INSERT INTO mechanics (phone, name, shop, gstin, city, address, note, src, status, added_at, added_by, checked_at, checked_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, x.phone, x.name, x.shop, x.gstin, x.city, x.address, x.note, src, ok ? 'verified' : 'waiting', t.ymdHis, meName(me),
    ok ? t.ymdHis : null, ok ? meName(me) : null);
  X.audit(me, 'mechanic added', `${x.name} (${x.shop || 'no shop'})${ok ? ', verified' : ' waits for Ganesh'}`);
  bump(); if (ok) pushSoon();
  return { mech: mechOut(mechById(Number(r.lastInsertRowid))), status: 'added', msg: ok ? `${x.name} added and verified.` : `${x.name} added. It waits for Ganesh's check.` };
}
// the Onboard mechanic form: is this mobile in the list already?
function mechPh(me, phone) {
  tables();
  const ph = PH(phone);
  if (!/^[6-9]\d{9}$/.test(ph)) return { found: null };
  const m = mechByPhone(ph);
  return { found: m ? { id: m.id, name: m.name, shop: m.shop, status: m.status, label: M_ST[m.status] || m.status } : null };
}
const canCheck = me => me.role === 'owner' || /^ganesh\b/i.test(String(me.name || '')) || (me.role === 'manager' && !!me.rep);
function mechSet(me, id, b) {
  tables();
  const m = mechById(id); if (!m) throw fail(404, 'No such mechanic.');
  const t = nowT(), act = String(b.act || '');
  if (act === 'edit') {
    const x = cleanMech({ ...b, phone: m.phone }, true);
    db.run('UPDATE mechanics SET name = ?, shop = ?, gstin = ?, city = ?, note = ?, app_dirty = 1 WHERE id = ?', x.name, x.shop, x.gstin, x.city, txt(b.note, 160), m.id);
    X.audit(me, 'mechanic details', `${x.name}`);
  } else if (act === 'verify' || act === 'block' || act === 'waiting') {
    if (!canCheck(me)) throw fail(403, 'Ganesh or the owner checks the mechanics.');
    const st = act === 'verify' ? 'verified' : act === 'block' ? 'blocked' : 'waiting';
    db.run('UPDATE mechanics SET status = ?, checked_at = ?, checked_by = ?, note = CASE WHEN ? <> \'\' THEN ? ELSE note END, app_dirty = 1 WHERE id = ?', st, t.ymdHis, meName(me), txt(b.note, 160), txt(b.note, 160), m.id);
    X.audit(me, 'mechanic ' + st, `${m.name}${b.note ? ': ' + txt(b.note, 160) : ''}`);
  } else if (act === 'adjust') {
    if (me.role !== 'owner') throw fail(403, 'Only the owner corrects a wallet.');
    const raw = String(b.amount ?? '').trim(); if (!/^-?\d{1,6}(\.\d{1,2})?$/.test(raw) || Number(raw) === 0) throw fail(400, 'Amount: rupees, + to add, - to take off.');
    const why = txt(b.note, 160); if (why.length < 3) throw fail(400, 'Write why.');
    const a = R2(Number(raw)); if (a < 0 && balance(m.id) + a < -0.004) throw fail(409, `The wallet has ${rs(balance(m.id))} only.`);
    db.run("INSERT INTO mech_wallet (mech_id, at, kind, amount, by_name, note) VALUES (?,?, 'owner', ?,?,?)", m.id, t.ymdHis, a, meName(me), why);
    db.run('UPDATE mechanics SET app_dirty = 1 WHERE id = ?', m.id);
    X.audit(me, 'mechanic wallet corrected', `${m.name}: ${a > 0 ? '+' : ''}${a} — ${why}`);
  } else throw fail(404, 'Unknown action.');
  bump(); pushSoon();
  return { mech: mechOut(mechById(m.id)), msg: 'Saved.' };
}
// the mechanics for the bill's picker: ours, and the billing's mechanic_profiles (numbers that bought as a mechanic)
async function mechFind(me, text) {
  tables();
  const s = txt(text, 40).toLowerCase(), d = s.replace(/\D/g, '');
  if (s.length < 2) return { list: [] };
  const ours = db.all('SELECT * FROM mechanics ORDER BY name').filter(m => m.name.toLowerCase().includes(s) || m.shop.toLowerCase().includes(s) || (d.length >= 3 && m.phone.includes(d)));
  const out = ours.slice(0, 20).map(m => mechOut(m));
  try {
    if (BW.isOn() && (await X.cols('mechanic_profiles')).length && out.length < 20) {
      await X.sqlMode();
      const mc = await X.cols('mechanic_profiles'), shop = mc.includes('shop_name') ? "CAST(shop_name AS CHAR)" : "''";
      const L = await X.rows(`SELECT JSON_OBJECT('p', CAST(phone AS CHAR), 'n', CAST(name AS CHAR), 's', ${shop}) FROM mechanic_profiles
        WHERE name LIKE ${X.q('%' + s + '%')}${d.length >= 3 ? ` OR phone LIKE ${X.q('%' + d + '%')}` : ''} ORDER BY name LIMIT 20;`);
      const have = new Set(out.map(m => m.phone));
      for (const r of L) { const p = PH(r.p); if (p.length === 10 && !have.has(p)) { have.add(p); out.push({ id: 0, phone: p, name: String(r.n || ''), shop: String(r.s || ''), status: 'new', label: 'Not on the list yet', balance: 0 }); } }
    }
  } catch (e) { console.error('mechanic search', e.message); }
  return { list: out.slice(0, 20).map(m => ({ ...m, phone: m.phone, ph4: m.phone.slice(-4) })) };
}
// the Mechanic wallets page
async function mechList(me, qy) {
  tables();
  await reconcile().catch(e => console.error('mechanic wallets check', e.message));
  const s = txt(qy.q, 40).toLowerCase(), d = s.replace(/\D/g, ''), st = String(qy.st || '');
  const bal = new Map(db.all('SELECT mech_id, SUM(amount) AS s FROM mech_wallet GROUP BY mech_id').map(r => [r.mech_id, R2(r.s)]));
  let L = db.all('SELECT * FROM mechanics ORDER BY CASE status WHEN \'waiting\' THEN 0 WHEN \'verified\' THEN 1 ELSE 2 END, name');
  const count = { waiting: 0, verified: 0, blocked: 0, all: L.length };
  for (const m of L) count[m.status] = (count[m.status] || 0) + 1;
  if (M_ST[st]) L = L.filter(m => m.status === st);
  if (s) L = L.filter(m => m.name.toLowerCase().includes(s) || m.shop.toLowerCase().includes(s) || (d.length >= 3 && m.phone.includes(d)));
  const total = R2([...bal.values()].reduce((a, b) => a + b, 0));
  return { list: L.slice(0, 500).map(m => mechOut(m, bal.get(m.id) || 0)), count, total, canCheck: canCheck(me), app: appOn() };
}
function mechOne(me, id) {
  tables();
  const m = mechById(id); if (!m) throw fail(404, 'No such mechanic.');
  const w = db.all('SELECT * FROM mech_wallet WHERE mech_id = ? ORDER BY id DESC LIMIT 300', m.id).map(r => ({ id: r.id, at: r.at, kind: r.kind, bill: r.bill_id, billNo: r.bill_no, slip: r.slip, amount: r.amount, by: r.by_name, note: r.note, wa: r.wa }));
  const bills = db.all('SELECT bill_id, at FROM mech_bills WHERE mech_id = ? ORDER BY at DESC LIMIT 100', m.id);
  return { mech: mechOut(m), wallet: w, bills, canCheck: canCheck(me) };
}
// ---- Mechanic onboarding (Sam 4 Dec 2026 18:52 IST, Figma P1): today / this month / the list, who added each one and from where,
// their bills and what they bought (paid bills: their own Mechanic bills on their mobile + the Customer with Mechanic bills they
// brought), Verify for Ganesh or the owner
const srcOf = m => (SRC_L[m.src] ? m.src : 'panel');
async function mechMoney(L) {
  if (!L.length) return new Map();
  try {
    const S = await B.snapshot(60000);   // a copy up to a minute old is fine for these numbers (the page opens at once)
    if (!S || !S.bs || !S.bs.size) return null;   // the billing is not read on this server: no numbers rather than wrong ones
    const byPh = new Map(L.map(m => [m.phone, m.id])), out = new Map(L.map(m => [m.id, { n: 0, amt: 0 }]));
    const cm = new Map(db.all('SELECT bill_id, mech_id FROM mech_bills').map(r => [Number(r.bill_id), r.mech_id]));
    for (const c of S.bs.values()) {
      if (!c.paid && !c.credit) continue;
      const mid = cm.get(c.id) || (c.kind === 'mechanic' ? byPh.get(PH(c.invoice && c.invoice.customer_phone)) : 0);
      const o = mid && out.get(mid);
      if (o) { o.n++; o.amt = R2(o.amt + (Number(c.net_payable) || 0)); }
    }
    return out;
  } catch (e) { console.error('Mechanic onboarding, the bills:', e.message); return null; }
}
async function mechOnb(me, qy) {
  tables();
  const t = nowT(), today = t.ymd, month = today.slice(0, 7);
  const all = db.all('SELECT * FROM mechanics ORDER BY added_at DESC, id DESC');
  const count = { all: all.length, waiting: 0, verified: 0, blocked: 0 }, td = { n: 0, app: 0, panel: 0, bill: 0 }, by = new Map();
  let mo = 0;
  for (const m of all) {
    count[m.status] = (count[m.status] || 0) + 1;
    const day = String(m.added_at || '').slice(0, 10), src = srcOf(m);
    if (day === today) { td.n++; td[src]++; }
    if (day.slice(0, 7) === month) { mo++; const k = src === 'app' ? 'Bike Pharma app' : m.added_by || 'Not known'; by.set(k, (by.get(k) || 0) + 1); }
  }
  const st = String(qy.st || ''), from = String(qy.from || ''), q = txt(qy.q, 40).toLowerCase(), d = q.replace(/\D/g, '');
  let L = all;
  if (M_ST[st]) L = L.filter(m => m.status === st);
  if (SRC_L[from]) L = L.filter(m => srcOf(m) === from);
  if (q) L = L.filter(m => m.name.toLowerCase().includes(q) || m.shop.toLowerCase().includes(q) || m.city.toLowerCase().includes(q) || (d.length >= 3 && m.phone.includes(d)));
  const page = L.slice(0, 300), money = await mechMoney(page);
  return {
    canCheck: canCheck(me), day: today, today: td, month: { n: mo, by: [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8) }, count,
    list: page.map(m => { const x = money && money.get(m.id); return { id: m.id, name: m.name, phone: m.phone, shop: m.shop, city: m.city, address: m.address || '',
      gstin: m.gstin, note: m.note, src: srcOf(m), by: m.added_by, at: m.added_at, status: m.status, label: M_ST[m.status] || m.status,
      checked: m.checked_at ? { at: m.checked_at, by: m.checked_by } : null, bills: x ? x.n : null, bought: x ? x.amt : null }; }),
    shown: page.length, total: L.length, money: money !== null,
  };
}
// From the Bike Pharma app (front-door/server/mechob.js checks Bike Pharma's signature, then hands it to this panel on this
// server only): a mechanic Ganesh or other Bike Pharma staff onboarded for the Bike Surgeon branch. The same id again = the same
// answer (the app retries until it has one); a mobile already in the list = "exists" with its empty details filled in. by.mobile
// of Ganesh's or the owner's login here = verified at once (the same rule as the Onboard form); anyone else = waits for Ganesh.
const repPhones = () => { try { const l = JSON.parse(db.setting('report_view', '[]') || '[]'); return new Set(Array.isArray(l) ? l.map(String) : []); } catch { return new Set(); } };
function checkerOf(phone) {
  const ph = PH(phone);
  if (!/^[6-9]\d{9}$/.test(ph)) return null;
  const a = db.one('SELECT id, name, role, phone FROM accounts WHERE phone = ? AND active = 1', ph);
  return a && canCheck({ role: a.role, name: a.name, rep: a.role === 'manager' && repPhones().has(ph) }) ? a : null;
}
const pad2 = n => String(n).padStart(2, '0');
function appAt(v) {
  const ms = Date.parse(String(v || '')), d = new Date(ms);
  if (!Number.isFinite(ms) || ms > Date.now() + 5 * 60000 || ms < Date.now() - 4 * 864e5) return nowT().ymdHis;   // queued up to 3 days in the app
  return `${C.ymd(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}
const coord = (v, max) => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) && Math.abs(n) <= max && n !== 0 ? Math.round(n * 1e6) / 1e6 : null; };
function mechFromApp(b) {
  tables();
  const id = String(b && b.id || '').trim();
  if (!/^BPMO-\d{1,12}$/.test(id)) throw fail(400, 'The onboarding id must look like BPMO-12.');
  const had = db.one('SELECT * FROM mechanics WHERE ext_id = ?', id);
  if (had) return { ok: true, status: 'exists', panel_id: had.id, name: had.name, verified: had.status === 'verified' };
  const m = b.mech && typeof b.mech === 'object' ? b.mech : {}, by = b.by && typeof b.by === 'object' ? b.by : {};
  const x = { ...cleanMech({ phone: m.mobile, name: m.name, shop: m.garage, city: m.area, gstin: m.gstin }, true), address: txt(m.address, 200), note: txt(m.note, 160),
    lat: coord(m.lat, 90), lng: coord(m.lng, 180) };
  const who = checkerOf(by.mobile), byName = who ? who.name : txt(by.name, 60) || 'Bike Pharma app';
  const ex = mechByPhone(x.phone);
  if (ex) {
    fillEmpty(ex.id, x);
    if (!ex.ext_id) db.run('UPDATE mechanics SET ext_id = ? WHERE id = ?', id, ex.id);
    X.audit(null, 'mechanic onboarding (Bike Pharma app)', `${id}: ${ex.name} is already in the list; empty details filled in (by ${byName})`);
    bump(); pushSoon();
    return { ok: true, status: 'exists', panel_id: ex.id, name: ex.name, verified: ex.status === 'verified' };
  }
  const t = nowT(), at = appAt(b.at), st = who ? 'verified' : 'waiting';
  const r = db.run(`INSERT INTO mechanics (phone, name, shop, gstin, city, address, note, lat, lng, src, ext_id, status, added_at, added_by, checked_at, checked_by)
    VALUES (?,?,?,?,?,?,?,?,?,'app',?,?,?,?,?,?)`, x.phone, x.name, x.shop, x.gstin, x.city, x.address, x.note, x.lat, x.lng, id, st, at, byName,
    who ? t.ymdHis : null, who ? who.name : null);
  X.audit(null, 'mechanic onboarding (Bike Pharma app)', `${id}: ${x.name} (${x.shop || 'no garage'}) by ${byName}${who ? ', verified' : ', waits for Ganesh'}`);
  bump(); if (who) pushSoon();
  return { ok: true, status: 'added', panel_id: Number(r.lastInsertRowid), name: x.name, verified: !!who };
}
// a Customer with Mechanic bill: its mechanic (made with the bill, or set on it while it is open)
const cmOf = id => { tables(); const r = db.one('SELECT mech_id FROM mech_bills WHERE bill_id = ?', iv(id)); return r ? mechById(r.mech_id) : null; };
const isCm = id => { tables(); return !!db.one('SELECT 1 AS x FROM mech_bills WHERE bill_id = ?', iv(id)); };
async function cmCreate(me, b) {
  tables();
  let m = iv(b.mech) > 0 ? mechById(b.mech) : null;
  if (!m && b.phone) { const r = mechAdd(me, { ...b, from: 'bill' }); m = mechById(r.mech.id); }
  if (!m) throw fail(400, 'Pick the mechanic who brought the customer (or add the mechanic).');
  if (m.status === 'blocked') throw fail(409, `${m.name} is blocked: make a Customer bill instead.`);
  const r = await BW.create(me, 'U');
  db.run('INSERT OR REPLACE INTO mech_bills (bill_id, mech_id, at, by_name) VALUES (?,?,?,?)', r.id, m.id, nowT().ymdHis, meName(me));
  X.audit(me, 'customer with mechanic bill', `${r.no} for ${m.name}`);
  return { ...r, msg: `${r.no}: Customer with Mechanic (${m.name}). The customer pays MRP.` };
}
// what the bill would put in the wallet: per part, the price at MRP less the mechanic's price (both with GST, the billing's own way)
async function cmLines(id) {
  const ic = await X.cols('invoice_items');
  const nm = ic.includes('name') ? "COALESCE(NULLIF(ii.name, ''), p.name, '')" : "COALESCE(p.name, '')";
  const items = await X.rows(`SELECT JSON_OBJECT('pid', CAST(ii.product_id AS CHAR), 'qty', CAST(ii.qty AS CHAR), 'name', CAST(${nm} AS CHAR))
    FROM invoice_items ii LEFT JOIN cms_products p ON p.id = ii.product_id WHERE ii.invoice_id = ${id} ORDER BY ii.id;`);
  const pids = [...new Set(items.map(r => iv(r.pid)).filter(n => n > 0))];
  const P = new Map(pids.length ? (await X.rows(`SELECT ${X.J(X.PCOLS)} FROM cms_products WHERE id IN (${pids.join(',')});`)).map(p => [iv(p.id), p]) : []);
  const lines = [];
  for (const it of items) {
    const p = P.get(iv(it.pid)), qty = iv(it.qty);
    if (!p || !(qty > 0)) { lines.push({ pid: iv(it.pid), name: String(it.name || ''), qty, mrp: 0, pct: 0, per: 0, credit: 0 }); continue; }
    const at = X.unitOf(p, 'C', false), mech = X.unitOf(p, 'M', false), per = R2(Math.max(0, at.sell - mech.sell));
    lines.push({ pid: iv(it.pid), name: String(it.name || p.name || ''), qty, mrp: at.mrp, pct: mech.pct, per, credit: R2(per * qty) });
  }
  return { lines, total: R2(lines.reduce((s, x) => s + x.credit, 0)) };
}
async function cmPaid(me, st, id, inv) {
  const m = cmOf(id); if (!m) return;
  if (db.one("SELECT 1 AS x FROM mech_wallet WHERE bill_id = ? AND kind = 'credit'", id)) return;
  const { lines, total } = await cmLines(id);
  const no = String(inv.invoice_no || '') || '#' + id;
  if (m.status === 'blocked' || !(total > 0)) { X.audit(me, 'mechanic wallet', `${no}: nothing for ${m.name}${m.status === 'blocked' ? ' (blocked)' : ''}`); return; }
  const n = (db.one("SELECT COUNT(*) AS n FROM mech_wallet WHERE slip <> ''") || { n: 0 }).n + 1, slip = 'MW-' + String(n).padStart(4, '0'), token = tok();
  const r = db.run("INSERT INTO mech_wallet (mech_id, at, kind, bill_id, bill_no, slip, amount, lines, by_name, note, token) VALUES (?,?, 'credit', ?,?,?,?,?,?,?,?)",
    m.id, nowT().ymdHis, id, no, slip, total, JSON.stringify(lines), st.n, `Customer ${String(inv.customer_name ?? '')}`.trim(), token);
  db.run('UPDATE mechanics SET app_dirty = 1 WHERE id = ?', m.id);
  X.audit(me, 'mechanic wallet credit', `${slip} ${m.name}: ${rs(total)} from ${no}`);
  bump(); pushSoon();
  const w = db.one('SELECT * FROM mech_wallet WHERE id = ?', Number(r.lastInsertRowid));
  waWallet(w, m).catch(e => console.error('wallet WhatsApp', slip, e.message));
}
async function waWallet(w, m) {
  const bal = balance(m.id);
  let r;
  try { r = await waSend({ kind: 'wallet', phone: m.phone, name: m.name, img: () => mwImg(w, m), base: `mw_${w.id}`,
    params: [m.name, B.nf(w.amount, 2), w.bill_no, B.nf(bal, 2)], fallback: [m.name, B.nf(w.amount, 2), w.slip] }); }
  catch (e) { r = { ok: false, why: String(e.message).slice(0, 160) }; }
  db.run('UPDATE mech_wallet SET wa = ? WHERE id = ?', r.ok ? 'sent ' + nowT().ymdHis.slice(11, 16) : 'not sent: ' + (r.why || ''), w.id);
  return r;
}
// the wallet on the mechanic's own bill (a Mechanic bill of the mechanic's number): parts only, never cash
async function walletUse(me, id) {
  tables();
  const st = await X.need(me, 'pay');
  const inv = await X.invRow(id); X.guard(inv);
  if (String(inv.type ?? '') !== 'M') throw fail(409, 'The wallet is used on a Mechanic bill made for the mechanic’s own mobile.');
  const m = mechByPhone(inv.customer_phone);
  if (!m) throw fail(409, 'This mobile is not on Mechanic wallets.');
  if (m.status !== 'verified') throw fail(409, `${m.name} is ${M_ST[m.status] || m.status}: Ganesh verifies the mechanic first.`);
  if (fl(inv.wallet_used ?? 0) > 0) throw fail(409, 'The wallet is already used on this bill.');
  const bal = balance(m.id); if (!(bal > 0)) throw fail(409, `${m.name} has no wallet money.`);
  const { calc } = await X.calcOf(id, inv);
  const parts = calc ? R2(calc.parts_sum.total - calc.special_discount - calc.coupon_discount) : 0;
  const use = R2(Math.min(bal, Math.max(0, parts)));
  if (!(use > 0)) throw fail(409, 'Add the parts first: the wallet pays for parts only.');
  await X.mysql(`UPDATE invoice SET wallet_used = ${X.q(X.ps(use))} WHERE id = ${id} AND payment_status NOT IN ('PAID', 'CREDIT');`);
  const no = String(inv.invoice_no || '') || '#' + id;
  db.run("INSERT INTO mech_wallet (mech_id, at, kind, bill_id, bill_no, amount, by_name, note) VALUES (?,?, 'use', ?,?,?,?,?)", m.id, nowT().ymdHis, id, no, -use, st.n, 'Parts bought');
  db.run('UPDATE mechanics SET app_dirty = 1 WHERE id = ?', m.id);
  X.audit(me, 'mechanic wallet used', `${m.name}: ${rs(use)} on ${no}`);
  X.soon(); bump(); pushSoon();
  return { msg: `${rs(use)} from ${m.name}'s wallet is on ${no}.` };
}
async function walletRelease(me, id) {
  tables();
  const st = await X.need(me, 'pay');
  const inv = await X.invRow(id); X.guard(inv);
  const used = db.all("SELECT * FROM mech_wallet WHERE bill_id = ? AND kind IN ('use', 'release')", id);
  const sum = R2(used.reduce((s, r) => s + r.amount, 0));
  await X.mysql(`UPDATE invoice SET wallet_used = '0' WHERE id = ${id} AND payment_status NOT IN ('PAID', 'CREDIT');`);
  if (sum < 0 && used.length) {
    db.run("INSERT INTO mech_wallet (mech_id, at, kind, bill_id, bill_no, amount, by_name, note) VALUES (?,?, 'release', ?,?,?,?,?)", used[0].mech_id, nowT().ymdHis, id, used[0].bill_no, -sum, st.n, 'Taken off the bill');
    db.run('UPDATE mechanics SET app_dirty = 1 WHERE id = ?', used[0].mech_id);
  }
  X.audit(me, 'mechanic wallet taken off', `${inv.invoice_no || id}`);
  X.soon(); bump(); pushSoon();
  return { msg: 'The wallet is off this bill.' };
}
// for the bill page
async function billMech(id, inv) {
  tables();
  const out = {};
  const m = cmOf(id);
  if (m) {
    let credit = null;
    const w = db.one("SELECT * FROM mech_wallet WHERE bill_id = ? AND kind = 'credit'", id);
    if (w) credit = { slip: w.slip, id: w.id, amount: w.amount, wa: w.wa };
    let preview = 0; if (!w) { try { preview = (await cmLines(id)).total; } catch { preview = 0; } }
    out.cm = { mech: { id: m.id, name: m.name, shop: m.shop, ph4: m.phone.slice(-4), status: m.status, label: M_ST[m.status] || m.status }, credit, preview };
  }
  if (String(inv.type ?? '') === 'M') {
    const mm = mechByPhone(inv.customer_phone);
    if (mm) {
      const used = R2(-db.all("SELECT amount FROM mech_wallet WHERE bill_id = ? AND kind IN ('use', 'release')", id).reduce((s, r) => s + r.amount, 0));
      out.wallet = { mech: { id: mm.id, name: mm.name, status: mm.status, label: M_ST[mm.status] || mm.status }, balance: balance(mm.id), used };
    }
  }
  return out;
}
// Checked on the Mechanic wallets page and every 10 minutes: a credited bill that is no longer paid (cancelled or deleted in
// the billing) or whose parts changed (a return) gets its wallet set right; wallet used on a bill that went or changed comes back.
let REC = 0;
async function reconcile(force) {
  tables();
  if (!BW.isOn() || (!force && Date.now() - REC < 60000)) return;
  REC = Date.now();
  await X.sqlMode();
  const ids = [...new Set(db.all('SELECT DISTINCT bill_id FROM mech_wallet WHERE bill_id IS NOT NULL').map(r => r.bill_id))];
  if (!ids.length) return;
  const inv = new Map();
  for (let k = 0; k < ids.length; k += 400) {
    for (const r of await X.rows(`SELECT JSON_OBJECT('id', id, 'st', CAST(payment_status AS CHAR), 'w', CAST(wallet_used AS CHAR), 'no', CAST(invoice_no AS CHAR)) FROM invoice WHERE id IN (${ids.slice(k, k + 400).join(',')});`))
      inv.set(iv(r.id), { st: String(r.st || ''), w: fl(r.w), no: String(r.no || '') });
  }
  const items = new Map();
  const credIds = db.all("SELECT DISTINCT bill_id FROM mech_wallet WHERE kind = 'credit'").map(r => r.bill_id);
  for (let k = 0; k < credIds.length; k += 400) {
    const part = credIds.slice(k, k + 400); if (!part.length) continue;
    for (const r of await X.rows(`SELECT JSON_OBJECT('b', invoice_id, 'pid', CAST(product_id AS CHAR), 'q', CAST(qty AS CHAR)) FROM invoice_items WHERE invoice_id IN (${part.join(',')});`)) {
      const b = iv(r.b); if (!items.has(b)) items.set(b, new Map()); const m = items.get(b); m.set(iv(r.pid), (m.get(iv(r.pid)) || 0) + iv(r.q));
    }
  }
  const t = nowT().ymdHis, touched = new Set();
  for (const b of ids) {
    const rows = db.all('SELECT * FROM mech_wallet WHERE bill_id = ? ORDER BY id', b), i = inv.get(b);
    const cred = rows.filter(r => ['credit', 'adjust'].includes(r.kind)), cr = rows.find(r => r.kind === 'credit');
    if (cr) {
      let want = 0;
      if (i && i.st === 'PAID') {
        let per = []; try { per = JSON.parse(cr.lines || '[]'); } catch { per = []; }
        const now = items.get(b) || new Map(), byPid = new Map();
        for (const l of per) if (l.pid > 0 && !byPid.has(l.pid)) byPid.set(l.pid, l.per);
        for (const [pid, q] of now) want += (byPid.get(pid) || 0) * q;
        want = R2(Math.min(want, cr.amount));
      }
      const have = R2(cred.reduce((s, r) => s + r.amount, 0));
      if (Math.abs(want - have) > 0.004) {
        db.run("INSERT INTO mech_wallet (mech_id, at, kind, bill_id, bill_no, amount, by_name, note) VALUES (?,?, 'adjust', ?,?,?, 'ERP', ?)", cr.mech_id, t, b, cr.bill_no, R2(want - have),
          !i ? 'The bill was deleted in the old panel' : i.st !== 'PAID' ? `The bill is ${i.st || 'not paid'} now` : 'The bill’s parts changed (return)');
        touched.add(cr.mech_id);
      }
    }
    const use = rows.filter(r => ['use', 'release'].includes(r.kind));
    if (use.length) {
      const held = R2(-use.reduce((s, r) => s + r.amount, 0)), onBill = i ? R2(i.w) : 0;
      if (Math.abs(held - onBill) > 0.004 && (!i || i.st !== 'PAID' || onBill < held)) {
        db.run("INSERT INTO mech_wallet (mech_id, at, kind, bill_id, bill_no, amount, by_name, note) VALUES (?,?, 'release', ?,?,?, 'ERP', ?)", use[0].mech_id, t, b, use[0].bill_no, R2(held - onBill),
          !i ? 'The bill was deleted in the old panel' : 'The wallet on the bill was changed in the old panel');
        touched.add(use[0].mech_id);
      }
    }
  }
  for (const m of touched) db.run('UPDATE mechanics SET app_dirty = 1 WHERE id = ?', m);
  if (touched.size) { bump(); pushSoon(); }
}

/* ============================== the customer app: the mechanic sees the wallet in Profile ============================== */
const appBase = () => envFile('APP_API_URL').replace(/\/+$/, '');
const appOn = () => /^https?:\/\/\S+$/.test(appBase()) && envFile('APP_API_KEY').length >= 24;
const KIND_TITLE = { credit: 'Discount from a customer bill', adjust: 'Correction of a customer bill', use: 'Parts bought', release: 'Given back to the wallet', owner: 'Correction by the shop' };
let PUSHING = false, PUSH_T = null;
function pushSoon() { if (PUSH_T) return; PUSH_T = setTimeout(() => { PUSH_T = null; pushAll().catch(e => console.error('wallet to the app', e.message)); }, 1500); if (PUSH_T.unref) PUSH_T.unref(); }
async function pushAll() {
  tables();
  if (!appOn() || PUSHING) return;
  PUSHING = true;
  try {
    for (const m of db.all('SELECT * FROM mechanics WHERE app_dirty = 1 LIMIT 50')) {
      const w = db.all('SELECT * FROM mech_wallet WHERE mech_id = ? ORDER BY id DESC LIMIT 100', m.id);
      const body = { name: m.name, shop: m.shop, status: m.status, balance: balance(m.id),
        entries: w.map(r => ({ at: r.at.replace(' ', 'T') + '+05:30', kind: r.kind, title: KIND_TITLE[r.kind] || r.kind, amount: R2(r.amount), slip: r.slip || '', bill: r.bill_no || '' })) };
      let err = '';
      try {
        const res = await fetch(`${appBase()}/integration/v1/mechanic-wallets/${m.phone}`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-api-key': envFile('APP_API_KEY') },
          body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
        if (!res.ok) err = `the app answered ${res.status}`;
      } catch (e) { err = String(e.message).slice(0, 120); }
      db.run('UPDATE mechanics SET app_at = ?, app_err = ?, app_dirty = ? WHERE id = ?', nowT().ymdHis, err, err ? 1 : 0, m.id);
      if (err) break;
    }
  } finally { PUSHING = false; }
}
setInterval(() => { reconcile().catch(() => {}); pushAll().catch(() => {}); }, 600000).unref();

/* ============================== counts for the menu ============================== */
function counts(me) {
  tables();
  const today = nowT().ymd;
  const po = db.one("SELECT SUM(status = 'open') AS o, SUM(status = 'arrived') AS a, SUM(status IN ('open', 'ordered') AND due < ?) AS l FROM preorders", today) || {};
  const mw = db.one("SELECT COUNT(*) AS n FROM mechanics WHERE status = 'waiting'") || {};
  const mo = db.one('SELECT COUNT(*) AS n, SUM(substr(added_at, 1, 10) = ?) AS d, SUM(substr(added_at, 1, 7) = ?) AS m FROM mechanics', today, today.slice(0, 7)) || {};
  // Sam 18 Dec: returns waiting for Saniya's Accept (Return orders)
  let ret = 0; try { ret = require('./wf').retNew(); } catch { /* the workflow tables come with the admin panel's update */ }
  return { po: { open: po.o || 0, arrived: po.a || 0, late: po.l || 0 }, mech: { waiting: mw.n || 0 }, mob: { today: mo.d || 0, month: mo.m || 0, total: mo.n || 0 },
    ret, canCheck: canCheck(me) };
}
const bump = () => { try { db.setSetting('revision', Number(db.setting('revision', '0')) + 1); } catch { /* the pages ask again later */ } };

module.exports = { pubMl, tables, takeAdvance, removeAdvance, billAdv, afterPay, poList, poCreate, poAct, poLink, poFor, billNew, poGet: id => poOut(poGet(id), true), poPrint, pubPo, pubMw, mwPrint,
  advances, moneyIn, mlMoneyIn, mlOrders, mechAdd, mechSet, mechFind, mechList, mechOne, mechOnb, mechPh, mechFromApp, cmCreate, isCm, cmOf, billMech, walletUse, walletRelease, reconcile, pushAll, counts, tplMap, saveTpl,
  // for the tests
  cmLines, poOut, ymdOf, hm };
