// server/billwrite.js — bills made inside the ERP, saved in the Bike Surgeon billing database (update 16, 29 Nov 2026).
//
// Sam (29 Nov): Settings switch ON/OFF; with ON a bill made in the ERP is saved "same to same" in the billing's own tables,
// so billing.bikesurgeon.online shows it like one of its own. Default OFF: then nothing here writes anything.
// Part 1 = the Bike Surgeon counter bill: New invoice (Customer / Wholeseller / Mechanic), items, customer, payment.
// Every write is the billing's own PHP (the 29 Nov copy) line by line: the same rows, the same text in each column, the
// same number series and the same stock moves:
//   add-invoice-process.php       a new PENDING bill, number BS<fy>/NNN (the year's last number + 1)
//   ajax/add_to_invoice.php       an item from the search: the customer type's discount, the GST split, stock - 1
//   bill-details.php ?bar=        a scanned barcode / part number: the same, without discount on the brands of 7 Mar 2026
//   ajax/update_invoice_qty.php   a new quantity: stock moves by the difference
//   ajax/delete_invoice_item.php  an item taken out: its stock comes back
//   update-user.php               the customer: user table, mechanic_profiles on a mechanic bill, special discount
//   ajax/save-bill-to.php         Bill To (company / insurance) and the customer's GSTIN
//   pay.php                       payment (cash, UPI, card, split), who collected it, the net payable, the WhatsApp bill
//   ajax/toggle_invoice_lock.php  lock / unlock (the billing's owner or manager)
// Three mistakes of the PHP are not copied (FIXES, told to Sam): a scanned part priced "1,250" is billed 1,250 (the PHP
// read Rs 1), a scanned part keeps who added it and the bill's totals like a searched one, and paying keeps the GSTIN
// (the PHP's payment step cleared it). The bill's header totals are also worked out again after a quantity change or a
// removed item, the same way as after an added item. A paid, dealer-credit or locked bill is never changed.
// Part 2 + 3 (update 17, Sam 29 Nov "OK start"): the Bike Surgeon service bill and the parts requests, the same way:
//   create-invoice.php            the vehicle number search; Create Invoice for a job card (type U, name + phone from it)
//   bill-details.php              a job card bill: its labour (job_labour_items + labour_charges, free service), the last
//                                 parts request with a status per part, Tray Dispatch, Finalize Memo
//   ajax/finalize_job_card.php    Finalize Memo: a service_invoice row and the job card COMPLETED
//   pay.php                       a job card bill: service_payments, the service_invoice row, the WhatsApp service bill
//   ajax/add_to_invoice.php       a part added to a job card bill closes that job card's open parts requests
//   ajax/parts-item-action.php    checking / in stock / arranging (2 h to 3 days) / arranged, the 15 minute clock
//   service-notifications.php     today's requests, missed after 15 minutes, Attend, Mark done, return approved, delete
//                                 (owner), who handles the requests on a date or a weekday (owner / manager)
//   ajax/tray-push.php            the tray of the bike's bay pushed to the floor
// FIX told to Sam: a scanned part closes the open requests like a searched one (the PHP's scan only started the clock).
// .env: BILL_DB_USER + BILL_DB_PASS (a login that may change only the bill tables: bash /root/bs-erp-update.sh billing
// makes it), the billing lines OLD_DB_HOST, OLD_DB_PORT, OLD_DB_BS, OLD_DB_PUBKEY, MYSQL_BIN; for the WhatsApp bill
// SMARTPING_API_KEY (+ BILL_WA_NODE, BILL_WA_RENDER, BILL_WA_DIR, BILL_WA_PUBLIC, BILL_WA_SITE when not the billing's own).
'use strict';
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const db = require('./db');
const C = require('./clock');
const B = require('./billing');

const { fl, iv, rp, pstr, ptrim, empty } = B;
const env = k => String(process.env[k] || '').trim();
const fail = (status, msg) => Object.assign(new Error(msg), { status });

/* ============================== the switch ============================== */
const ready = () => !!(B.on() && env('OLD_DB_BS') && env('BILL_DB_USER') && process.env.BILL_DB_PASS);
const isOn = () => ready() && db.setting('bill_write', 'off') === 'on';
const waOn = () => db.setting('bill_wa', 'on') !== 'off';

/* ============================== PHP behaviour ============================== */
const R = (v, p = 2) => { const r = rp(v, p); return r === 0 && (v < 0 || Object.is(v, -0)) ? -0 : r; };   // round(): -0 stays -0
const ps = v => (Object.is(v, -0) ? '-0' : pstr(v));                                                      // "$float"
const PNUM = /^[ \t\n\r\v\f]*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[ \t\n\r\v\f]*$/;
const le0 = v => (v == null ? true : PNUM.test(String(v)) ? Number(String(v).trim()) <= 0 : String(v) <= '0');  // PHP 8: $v <= 0
const truthy = v => !(v == null || v === '' || v === '0');                                                // $v ?: ...
const upA = v => String(v ?? '').replace(/[a-z]+/g, m => m.toUpperCase());
const lowA = v => String(v ?? '').replace(/[A-Z]+/g, m => m.toLowerCase());
const WS = /[ \t\n\x0B\f\r]+/g;
const mbCut = (s, n) => Array.from(s).slice(0, n).join('');
const pad = n => String(n).padStart(2, '0');
const nk = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');

// includes/gst-calc.php calculate_gst_split()
function gstSplit(price, rate, incl) {
  price = Number(price); rate = Number(rate);
  const included = lowA(ptrim(incl == null ? '' : String(incl))) !== 'no';
  let fin, base, tax;
  if (included) { fin = R(price); base = R(fin / (1 + rate / 100)); tax = R(fin - base); }
  else { base = R(price); tax = R(base * rate / 100); fin = R(base + tax); }
  const cgst = R(tax / 2), sgst = R(tax - cgst);
  return { base, cgst, sgst, tax, fin };
}
// date() of the billing (Asia/Kolkata)
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function now() {
  const d = C.now(), h = d.getHours(), hms = `${pad(h)}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return { dmy: C.dmy(d), ymd: C.ymd(d), dd: pad(d.getDate()), mm: pad(d.getMonth() + 1), yy: String(d.getFullYear()),
    his: `${pad(((h + 11) % 12) + 1)}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${h < 12 ? 'am' : 'pm'}`,   // date('h:i:sa')
    hms, ymdHis: `${C.ymd(d)} ${hms}`, dow: DOW[d.getDay()], month: d.getMonth() + 1, year: d.getFullYear(), unix: Math.floor(d.getTime() / 1000) };   // date('H:i:s'), date('l')
}

/* ============================== the billing, with the bill login ============================== */
// The SQL goes in on stdin; the mysql program stops at the first error, so START TRANSACTION ... COMMIT is all or nothing.
function mysql(sql) {
  const args = ['-h', env('OLD_DB_HOST') || '127.0.0.1', '-P', env('OLD_DB_PORT') || '3306', '-u', env('BILL_DB_USER'),
    '--batch', '--raw', '--skip-column-names', '--default-character-set=utf8mb4',
    ...(env('OLD_DB_PUBKEY') === '0' ? [] : ['--get-server-public-key']), env('OLD_DB_BS')];
  return new Promise((resolve, reject) => {
    const ch = execFile(env('MYSQL_BIN') || 'mysql', args, { env: { ...process.env, MYSQL_PWD: process.env.BILL_DB_PASS || '' }, maxBuffer: 64 * 1024 * 1024, timeout: 30000 },
      (e, out, errOut) => e ? reject(fail(424, 'The billing database answered: ' + String(errOut || e.message).replace(/\s+/g, ' ').trim().slice(0, 220))) : resolve(out));
    ch.stdin.on('error', () => { /* the program ended first: its error comes above */ });
    ch.stdin.end(sql);
  });
}
let MODE = null;
async function sqlMode() { if (MODE === null) MODE = (await mysql('SELECT @@SESSION.sql_mode;')).trim(); return MODE; }
const ESC = { '\0': '\\0', '\n': '\\n', '\r': '\\r', '\x1a': '\\Z', '\\': '\\\\', "'": "\\'", '"': '\\"' };
const esc = v => (/NO_BACKSLASH_ESCAPES/i.test(MODE || '') ? String(v).replace(/\0/g, '').replace(/'/g, "''") : String(v).replace(/[\0\n\r\x1a\\'"]/g, c => ESC[c]));
const q = v => (v == null ? 'NULL' : `'${esc(v)}'`);                                  // '$x' (mysqli_real_escape_string)
const J = (cols, a = '') => `JSON_OBJECT(${cols.map(c => `'${c}', CAST(${a ? a + '.' : ''}\`${c}\` AS CHAR)`).join(', ')})`;
async function rows(sql) {
  const out = await mysql(sql), r = [];
  for (const l of out.split('\n')) if (l.trim()) { try { r.push(JSON.parse(l)); } catch { /* a broken line is skipped */ } }
  return r;
}
const one = async sql => (await rows(sql))[0] || null;
const cells = out => { const l = out.split('\n').filter(x => x !== '').pop() || ''; return l.split('\t').map(x => (x === 'NULL' ? null : x)); };
let COLS = { at: 0, map: null };
const TABLES = ['invoice', 'invoice_items', 'cms_products', 'user', 'mechanic_profiles', 'system_users', 'customers', 'job_card', 'service_invoice',
  'job_labour_items', 'labour_charges', 'service_parts_request', 'service_parts_request_items', 'service_payments', 'bay', 'mechanic', 'tray_requests',
  'notification_assignments', 'notification_weekly', 'daily_order_sheet', 'advance_payments',
  // the service report (wf.js reportData) reads these two: without them it never showed the customer's issues or the Level checks
  'job_card_checklist', 'job_card_qc'];
async function cols(t) {
  if (!COLS.map || Date.now() - COLS.at > 600000) {
    const out = await mysql(`SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${TABLES.map(x => `'${x}'`).join(',')}) ORDER BY TABLE_NAME, ORDINAL_POSITION;`);
    const map = new Map();
    for (const l of out.split('\n')) { const [a, b] = l.replace(/\r$/, '').split('\t'); if (a && b) { if (!map.has(a)) map.set(a, []); map.get(a).push(b); } }
    COLS = { at: Date.now(), map };
  }
  return COLS.map.get(t) || [];
}
// after a write: the panel's own copy of the billing reads it again now (prints, lists), not at its next round
let OB = null;
const ob = () => OB || (OB = require('./oldbill'));
async function settle() {
  for (let i = 0; i < 24; i++) { let r = null; try { r = await ob().pull(); } catch { /* the next round reads it */ } if (r) break; await new Promise(f => setTimeout(f, 250)); }
  if (B.freshen) B.freshen();
}
const soon = () => { settle().catch(() => {}); };

/* ============================== who makes the bill ============================== */
// The billing knows its staff by system_users (login.php: user_id, user_name = full_name, user_email, user_role); its reports
// group by invoice_items.added_by_id. Each ERP login that makes bills is tied to one of them: by the same name on its own,
// or as the owner sets it in Settings (0 = this login makes no bills).
let STAFF = { at: 0, list: [] };
async function billStaff(fresh = false) {
  if (fresh || !STAFF.list.length || Date.now() - STAFF.at > 60000) {
    const r = await rows(`SELECT JSON_OBJECT('id', id, 'n', CAST(full_name AS CHAR), 'e', CAST(email AS CHAR), 'r', CAST(role AS CHAR), 's', CAST(status AS CHAR)) FROM system_users ORDER BY id;`);
    STAFF = { at: Date.now(), list: r.map(x => ({ id: iv(x.id), n: String(x.n ?? ''), e: String(x.e ?? ''), r: String(x.r ?? ''), s: String(x.s ?? '') })) };
  }
  return STAFF.list;
}
const staffMap = () => { try { const m = JSON.parse(db.setting('bill_staff', '{}')); return m && typeof m === 'object' ? m : {}; } catch { return {}; } };
function autoMatch(acc, list) {
  const a = nk(acc.name); if (!a) return null;
  const same = list.filter(s => nk(s.n) === a); if (same.length === 1) return same[0];
  const first = s => nk(String(s || '').trim().split(/\s+/)[0]);
  const f = first(acc.name), byFirst = f.length >= 3 ? list.filter(s => first(s.n) === f) : [];
  if (byFirst.length) return byFirst.length === 1 ? byFirst[0] : null;
  // Sam 18 Dec: the login "Sajiya Banu" is "sajya" in the billing: the billing's first name is the login's with only a, e, i, o or u
  // left out (never a changed letter: "mehek" is not "mehak"), and only when one billing name fits
  const less = (l, t) => { if (t.length < 4 || t.length >= l.length) return false; let i = 0;
    for (const c of l) { if (i < t.length && c === t[i]) i++; else if (!'aeiou'.includes(c)) return false; }
    return i === t.length; };
  const near = list.filter(s => less(f, first(s.n)));
  return near.length === 1 ? near[0] : null;
}
async function staffOf(me) {
  const list = (await billStaff()).filter(s => s.s === 'active'), m = staffMap(), k = String(me.id);
  if (Object.hasOwn(m, k)) return iv(m[k]) > 0 ? list.find(s => s.id === iv(m[k])) || null : null;
  return autoMatch(me, list);
}
async function need(me, what) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off. The owner can switch them on in Settings > Bills in the ERP.');
  await sqlMode();
  const st = await staffOf(me);
  if (!st) throw fail(403, 'Your login is not linked to a billing staff name yet. The owner links it in Settings > Bills in the ERP.');
  // 'create' (a counter bill) has no role rule: create-invoice.php hides its form from inventory staff by $_SESSION['role'],
  // which login.php never sets (it sets user_role), so every login of the billing makes counter bills there, the counter staff
  // too (Sam 8 Dec 10:12 IST: they make the Bike Pharma counter bills)
  if (what === 'lock' && !['owner', 'manager'].includes(st.r)) throw fail(403, 'Only the billing\'s owner or manager can lock or unlock a bill.');
  if (what === 'finalize' && !['reception', 'owner'].includes(st.r)) throw fail(403, `Finalize Memo is for reception or the owner (${st.n} is ${st.r || 'staff'}).`);
  if (what === 'parts' && !['manager', 'owner', 'inventory_staff'].includes(st.r)) throw fail(403, 'Parts requests are handled by inventory staff, the manager or the owner.');
  if (what === 'assign' && !['manager', 'owner'].includes(st.r)) throw fail(403, 'Only the manager or the owner sets who handles the requests.');
  if (what === 'owner' && st.r !== 'owner') throw fail(403, 'Only the owner can delete a request.');
  return st;
}
const can = (st, what) => !!st && ({ finalize: ['reception', 'owner'], parts: ['manager', 'owner', 'inventory_staff'], see: ['manager', 'owner', 'inventory_staff', 'staff'],
  assign: ['manager', 'owner'], owner: ['owner'] })[what].includes(st.r);

/* ============================== reading one bill ============================== */
const idOf = v => { const n = iv(v); if (!(n > 0)) throw fail(400, 'No such bill.'); return n; };
async function invRow(id) {
  const c = await cols('invoice');
  const r = await one(`SELECT ${J(c)} FROM \`invoice\` WHERE id = ${id};`);
  if (!r) throw fail(404, 'Invoice not found.');
  return r;
}
const isCounter = inv => iv(inv.job_card_id ?? 0) <= 0 && (empty(inv.identifier) || !/^\d+$/.test(String(inv.identifier ?? '')));
// bill-details.php / pay.php: the bill's job card = invoice.job_card_id, else intval(invoice.identifier)
const jcOf = inv => { const j = iv(inv.job_card_id ?? 0); return j > 0 ? j : (!empty(inv.identifier) ? Math.max(0, iv(inv.identifier)) : 0); };
const editable = inv => !['PAID', 'CREDIT'].includes(String(inv.payment_status ?? '')) && iv(inv.is_locked ?? 0) === 0;
function guard(inv) {
  const st = String(inv.payment_status ?? '');
  if (st === 'PAID') throw fail(409, 'Invoice already paid');
  if (st === 'CREDIT') throw fail(409, 'This bill is on dealer credit — it cannot be changed');
  if (iv(inv.is_locked ?? 0) !== 0) throw fail(409, 'Invoice Locked: items cannot be added or removed.');
}
// the bill's money, worked out by the billing's own calculation (includes/bs-invoice-calc.php, see billing.js bsEngine)
async function calcOf(id, inv) {
  const T = { invoice: [inv] };
  T.invoice_items = await rows(`SELECT ${J(await cols('invoice_items'))} FROM \`invoice_items\` WHERE invoice_id = ${id} ORDER BY id;`);
  const pids = [...new Set(T.invoice_items.map(r => iv(r.product_id)).filter(n => n > 0))];
  T.cms_products = pids.length ? await rows(`SELECT ${J(['id', 'name', 'serial_no', 'hsn', 'tax_rate', 'brand', 'stock'])} FROM \`cms_products\` WHERE id IN (${pids.join(',')});`) : [];
  T.service_invoice = await rows(`SELECT ${J(['id', 'invoice_id', 'job_card_id', 'date'])} FROM \`service_invoice\` WHERE invoice_id = ${q(String(id))};`);
  T.job_card = []; T.job_labour_items = []; T.labour_charges = [];
  // a service bill: its job card (the calculation takes it from service_invoice first, then job_card_id / identifier), its
  // labour lines, the labour price list, and the job cards flagged as free service (their count gives the free visit number)
  const ids = new Set([...T.service_invoice.map(r => iv(r.job_card_id)), iv(inv.job_card_id ?? 0),
    /^\d+$/.test(String(inv.identifier ?? '')) ? iv(inv.identifier) : 0].filter(n => n > 0));
  if (ids.size) {
    const list = [...ids].join(','), has = async (t, want) => { const c = await cols(t); return want.filter(x => c.includes(x)); };
    const jcs = await rows(`SELECT ${J(await has('job_card', JC_COLS))} FROM \`job_card\` WHERE id IN (${list});`);
    if (jcs.length) {
      const flagged = (await cols('job_card')).includes('is_free_service_claim')
        ? await rows(`SELECT ${J(['id', 'vehicle_number', 'is_free_service_claim'])} FROM \`job_card\` WHERE is_free_service_claim = 1 AND id NOT IN (${list});`) : [];
      T.job_card = [...jcs, ...flagged];
      if ((await cols('job_labour_items')).length) T.job_labour_items = await rows(`SELECT ${J(await has('job_labour_items', ['id', 'job_card_id', 'labour_name', 'labour_price', 'is_custom']))} FROM \`job_labour_items\` WHERE job_card_id IN (${list});`);
      if ((await cols('labour_charges')).length) T.labour_charges = await rows(`SELECT ${J(await has('labour_charges', LC_COLS))} FROM \`labour_charges\`;`);
    }
  }
  const calc = B.bsEngine(T).get(id);
  return { calc, T };
}
const JC_COLS = ['id', 'user_id', 'phone', 'name', 'vehicle_number', 'make', 'model', 'service_type', 'service_package', 'estimated_cost', 'is_free_service_claim',
  'identifier', 'approval', 'status', 'dd', 'mm', 'yy', 'mechanic_id', 'bay_id', 'created_at', 'completed_at'];
const LC_COLS = ['id', 'category', 'job_description', 'price_110cc', 'price_125cc', 'price_150cc', 'price_200cc', 'price_300cc', 'price_650cc', 'is_active'];
const TYPE = { U: 'Customer', W: 'Wholeseller', M: 'Mechanic', C: 'Customer with Mechanic' };
async function view(id, me) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  await sqlMode();
  const inv = await invRow(id);
  const { calc, T } = await calcOf(id, inv);
  const P = new Map(T.cms_products.map(p => [iv(p.id), p]));
  const st = await staffOf(me).catch(() => null);
  const byItem = new Map((calc ? calc.parts : []).map(p => [p.item_id, p]));
  const items = T.invoice_items.map(r => {
    const p = P.get(iv(r.product_id)) || {}, c = byItem.get(iv(r.id));
    const nm = ptrim(r.name ?? '') !== '' ? r.name : (ptrim(p.name ?? '') !== '' ? p.name : '(Unknown Item)');
    return { id: iv(r.id), pid: iv(r.product_id), name: String(nm), part: String(p.serial_no ?? ''), brand: String((ptrim(r.invoice_brand ?? '') !== '' ? r.invoice_brand : p.brand) ?? ''),
      qty: iv(r.qty), mrp: c ? c.mrp : R(fl(r.goods_price)), disc: c ? c.discount : R(fl(r.discount)), pct: c ? c.discount_pct : fl(r.discount_percent), taxable: c ? c.taxable : R(fl(r.item_price)),
      gst: c ? c.gst : R(fl(r.cgst) + fl(r.sgst)), rate: c ? c.gst_rate : 0, total: c ? c.total : R(fl(r.selling_price)), stock: p.stock == null ? null : iv(p.stock), by: String(r.added_by_name ?? '') };
  });
  const status = String(inv.payment_status ?? '');
  const jid = jcOf(inv), jc = jid ? await jcView(id, jid, calc, T, st, me) : null;
  let extra = {};
  try { extra = await ctr().billMech(id, inv); extra.adv = ctr().billAdv(id); } catch (e) { console.error('bill page extras of', id, e.message); }
  const ty = extra.cm ? 'C' : String(inv.type ?? '');
  return {
    jc, id, no: String(inv.invoice_no ?? '') || 'BS2627/' + id, type: ty, typeLabel: TYPE[ty] || String(inv.type ?? ''), ...extra,
    date: String(inv.date ?? ''), time: String(inv.time ?? ''), status, locked: iv(inv.is_locked ?? 0) !== 0, counter: isCounter(inv), by: String(inv.created_by_name ?? ''),
    // bill-details.php: an empty name or phone on a job card bill is the job card's
    customer: { name: String(!empty(inv.customer_name) ? inv.customer_name : jc && !jc.missing ? jc.name : ''), phone: String(!empty(inv.customer_phone) ? inv.customer_phone : jc && !jc.missing ? jc.phone : ''),
      special: fl(inv.special_discount ?? 0), specialRaw: inv.special_discount == null ? '' : String(inv.special_discount) },
    billTo: { name: String(inv.bill_to_name ?? ''), address: String(inv.bill_to_address ?? ''), gstin: upA(ptrim(String(inv.customer_gstin ?? ''))) },
    items,
    money: calc ? { mrp: calc.parts_sum.mrp, discount: calc.parts_sum.discount, taxable: calc.parts_sum.taxable, gst: calc.parts_sum.gst, parts: calc.parts_sum.total, qty: calc.parts_sum.qty,
      labour: calc.labour_sum.total, labourGst: calc.labour_sum.gst, free: calc.free_service ? calc.free_slot : 0, freeSaved: calc.labour_sum.free_saved,
      special: calc.special_discount, coupon: calc.coupon_discount, wallet: calc.wallet_used, gross: calc.gross_total, round: calc.round_off, net: calc.net_payable,
      advance: calc.advance, advMethod: calc.advance_method, advNote: String(inv.advance_note ?? ''), toCollect: calc.balance_due, collected: calc.collected, method: calc.payment_method,
      giveBack: calc.advance > calc.net_payable + 0.004 ? R(calc.advance - calc.net_payable) : 0 } : null,
    paid: status === 'PAID' ? { method: String(inv.payment_method ?? ''), date: String(inv.paid_date ?? ''), by: String(inv.collected_by_name ?? ''), at: String(inv.collected_at ?? ''),
      cash: fl(inv.split_cash ?? 0), upi: fl(inv.split_upi ?? 0), card: fl(inv.split_card ?? 0) } : null,
    can: { edit: editable(inv), pay: editable(inv), lock: !!st && ['owner', 'manager'].includes(st.r), adv: !['PAID', 'CREDIT'].includes(status) && !!st,
      advRemove: !['PAID', 'CREDIT'].includes(status) && (me && me.role === 'owner' || !!st && st.r === 'owner'),
      // Sam 18 Dec: the owner opens a paid, dealer-credit or locked bill again
      reopen: !!me && me.role === 'owner' && !!closedOf(inv) },
    me: st ? { name: st.n, role: st.r } : null, wa: WA.get(id) || null,
  };
}
// the job card part of a bill page (bill-details.php): the bike, the labour, Finalize Memo, the last parts request, the tray
async function jcView(id, jid, calc, T, st, me) {
  let jc = T.job_card.find(r => iv(r.id) === jid);
  if (!jc) jc = await one(`SELECT ${J((await cols('job_card')).filter(c => JC_COLS.includes(c)))} FROM \`job_card\` WHERE id = ${jid};`);
  if (!jc) return { id: jid, missing: true };
  const bay = !empty(jc.bay_id) && (await cols('bay')).length ? await one(`SELECT ${J(['id', 'name'])} FROM \`bay\` WHERE id = ${q(String(jc.bay_id))} LIMIT 1;`) : null;
  const mech = !empty(jc.mechanic_id) && (await cols('mechanic')).includes('name') ? await one(`SELECT JSON_OBJECT('n', CAST(name AS CHAR)) FROM \`mechanic\` WHERE id = ${q(String(jc.mechanic_id))} LIMIT 1;`) : null;
  const si = cells(await mysql(`SELECT id FROM service_invoice WHERE invoice_id=${id} AND job_card_id=${jid} LIMIT 1;`))[0];
  const lab = calc && iv(calc.job_card_id) === jid ? calc.labour : [];
  return {
    id: jid, plate: String(jc.vehicle_number ?? ''), make: String(jc.make ?? ''), model: String(jc.model ?? ''), name: String(jc.name ?? ''), phone: String(jc.phone ?? ''),
    service: String(jc.service_type ?? ''), status: String(jc.status ?? ''), cc: String(jc.service_package ?? ''), est: String(jc.estimated_cost ?? ''),
    bay: bay ? { id: iv(bay.id), name: String(bay.name ?? '') || String(bay.id) } : null, mech: mech ? String(mech.n ?? '') : '',
    free: calc && calc.free_service ? calc.free_slot : 0,
    labour: lab.map(l => ({ name: l.name, price: l.price, free: l.free, original: l.original, custom: l.is_custom })),
    labourTotal: calc ? calc.labour_sum.total : 0, freeSaved: calc ? calc.labour_sum.free_saved : 0,
    finalized: si != null && iv(si) > 0 ? iv(si) : 0,
    // Sam 11 Dec: Complete job card on the Service floor (who, when, its note) shows on the invoice
    done: (() => { try { const w = db.one('SELECT done_at, done_by, note FROM wf_jc WHERE jc = ?', jid); return w && w.done_at ? { at: String(w.done_at), by: String(w.done_by || ''), note: String(w.note || '') } : null; } catch { return null; } })(),
    flow: await prfJc(jid, me, st).catch(e => { console.error('bill: the parts requests of job card', jid, e.message); return null; }),
    request: await lastRequest(jid),
    tray: !empty(jc.bay_id) && iv(jc.bay_id) > 0 ? { no: iv(jc.bay_id), bay: bay ? String(bay.name ?? '') || String(jc.bay_id) : String(jc.bay_id) } : null,
    can: { finalize: can(st, 'finalize'), parts: can(st, 'parts'), tray: !!st },
  };
}
// bill-details.php: the job card's last request (not a return); its parts get a row each the first time it is shown
async function lastRequest(jid) {
  if (!(await cols('service_parts_request')).length) return null;
  const pc = await cols('service_parts_request');
  const r = await one(`SELECT ${J(pc)} FROM \`service_parts_request\` WHERE job_card_id=${jid} AND request_type != 'return' ORDER BY pushed_at DESC LIMIT 1;`);
  if (!r) return null;
  // Sam 10 Dec: a request of the parts request flow (pushed from its start) shows in the flow's own box on top (prfJc)
  if (String(r.pushed_at ?? '').replace('T', ' ').slice(0, 19) >= prfStart()) return null;
  let list; try { list = JSON.parse(String(r.products ?? '')); } catch { list = null; }
  if (!Array.isArray(list)) list = [r.products];
  const ic = await cols('service_parts_request_items');
  let items = [];
  if (ic.length) {
    const n = iv(cells(await mysql(`SELECT COUNT(*) FROM service_parts_request_items WHERE request_id=${iv(r.id)};`))[0]);
    if (n === 0) {
      const w = list.map(p => (p == null ? '' : typeof p === 'object' ? '' : ptrim(String(p)))).filter(p => p !== '')
        .map(p => `INSERT INTO service_parts_request_items (request_id, product_name) VALUES (${iv(r.id)}, ${q(p)});`);
      if (w.length) { try { await mysql(w.join('\n')); } catch (e) { console.error('bill: parts request items of', r.id, e.message); } }
    }
    items = await rows(`SELECT ${J(ic)} FROM \`service_parts_request_items\` WHERE request_id=${iv(r.id)} ORDER BY id ASC;`);
  }
  return { id: iv(r.id), at: String(r.pushed_at ?? ''), status: String(r.status ?? ''), by: String(r.attended_by ?? ''), missed: iv(r.is_missed ?? 0) === 1,
    products: list.map(p => (p == null ? '' : typeof p === 'object' ? JSON.stringify(p) : String(p))),
    items: items.map(x => ({ id: iv(x.id), name: String(x.product_name ?? ''), st: String(x.item_status ?? ''), until: String(x.arranging_until ?? ''), label: String(x.arranging_label ?? ''),
      started: String(x.checking_started_at ?? ''), resolved: String(x.resolved_at ?? '') })) };
}

/* ============================== add-invoice-process.php ============================== */
async function create(me, type) {
  const st = await need(me, 'create');
  if (!['U', 'M', 'W'].includes(type)) throw fail(400, 'Pick Customer, Wholeseller or Mechanic.');
  return newBill(me, st, type, 0, '', '');
}
// a new PENDING bill; for a job card (?job_card_id=) its name and phone come from the job card
async function newBill(me, st, type, jid, cname, cphone) {
  const t = now();
  const fy = t.month >= 4 ? pad(t.year % 100) + pad((t.year + 1) % 100) : pad((t.year - 1) % 100) + pad(t.year % 100);
  const prefix = 'BS' + fy + '/';
  const numOf = async () => {
    const last = cells(await mysql(`SELECT invoice_no FROM invoice WHERE invoice_no LIKE ${q(prefix + '%')} ORDER BY id DESC LIMIT 1;`))[0];
    const n = last != null && !empty(last) ? iv(String(last).slice(prefix.length)) + 1 : 1;
    return prefix + String(n).padStart(3, '0');
  };
  const no = await numOf();
  // the PHP's own INSERT (customer name/phone come later, from the bill)
  const out = await mysql(`INSERT INTO \`invoice\`
         (\`id\`, \`customer_name\`, \`customer_phone\`, \`type\`, \`total_amount\`,
          \`discount\`, \`amount_before_discount\`, \`total_tax\`, \`payment_status\`,
          \`date\`, \`time\`, \`dd\`, \`mm\`, \`yy\`, \`wallet_used\`, \`special_discount\`,
          \`created_by_email\`, \`created_by_name\`, \`job_card_id\`, \`invoice_no\`)
         VALUES
         (NULL, ${q(cname)}, ${q(cphone)}, ${q(type)}, '0',
          '0', '0', '0', 'PENDING',
          ${q(t.dmy)}, ${q(t.his)}, ${q(t.dd)}, ${q(t.mm)}, ${q(t.yy)}, '0', NULL,
          ${q(st.e)}, ${q(st.n)},
          ${jid > 0 ? jid : 'NULL'},
          ${q(no)});
SELECT LAST_INSERT_ID();`);
  const id = iv(cells(out)[0]);
  if (!(id > 0)) throw fail(424, 'The billing did not give the new bill its number.');
  // two counters at the same second (the billing and the ERP) could take the same number: the later bill takes the next one
  const dup = cells(await mysql(`SELECT COUNT(*) FROM invoice WHERE invoice_no = ${q(no)} AND id < ${id};`))[0];
  let final = no;
  if (iv(dup) > 0) { final = await numOf(); if (final === no) final = prefix + String(iv(no.slice(prefix.length)) + 1).padStart(3, '0'); await mysql(`UPDATE invoice SET invoice_no = ${q(final)} WHERE id = ${id};`); }
  audit(me, 'bill created', `${final} (${jid > 0 ? 'job card #' + jid : TYPE[type]}) as ${st.n}`);
  soon();
  return { id, no: final };
}
// create-invoice.php: Create Invoice for a job card (type U). The job card's latest bill opens instead when it has one
// (the billing's own rule when a request is attended), so one job card never gets two bills by a double click.
async function createJc(me, jcId) {
  const st = await need(me, 'edit');
  const jid = iv(jcId);
  if (!(jid > 0)) throw fail(400, 'No such job card.');
  const ex = iv(cells(await mysql(`SELECT id FROM invoice WHERE job_card_id=${jid} ORDER BY id DESC LIMIT 1;`))[0]);
  if (ex > 0) return { id: ex, existing: true };
  const jc = await one(`SELECT ${J(['name', 'phone'])} FROM job_card WHERE id=${jid};`);
  if (!jc) throw fail(404, 'Job card not found.');
  return newBill(me, st, 'U', jid, String(jc.name ?? ''), String(jc.phone ?? ''));
}
// Sam 11 Dec 11:35 AM IST: Complete job card (the Service floor) makes the job card's invoice by itself (wf.js jcInvoice), in
// Saniya's name: she makes the service bills (her billing staff row; else reception's, else the owner's)
async function svcStaff() {
  const list = (await billStaff()).filter(s => s.s === 'active');
  return list.find(s => prfKeys(s.n).some(k => PRF_SAN.includes(k))) || list.find(s => s.r === 'reception') || list.find(s => s.r === 'owner') || null;
}
// New invoice and Ongoing invoices (Create invoice of a job card): the counter staff open a job card's bill that is there but
// never make one (Sam 8 Dec 10:12 IST: the counters make counter bills, Saniya makes the service bills)
async function openJc(me, jcId) {
  const st = await need(me, 'edit');
  if (ctrStaff(me, st)) {
    const jid = iv(jcId);
    const ex = jid > 0 ? iv(cells(await mysql(`SELECT id FROM invoice WHERE job_card_id=${jid} ORDER BY id DESC LIMIT 1;`))[0]) : 0;
    if (!(ex > 0)) throw fail(403, 'Counter staff make counter bills: New invoice > Create invoice. The service bill of a job card is made by Saniya.');
  }
  return createJc(me, jcId);
}
// create-invoice.php fetch_by_bike: the number without spaces, - and _; the 20 newest job cards, each with its latest bill
async function jcSearch(me, text) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  await sqlMode();
  const clean = String(text ?? '').trim().replace(/[^A-Za-z0-9]/g, '');
  if (clean === '') return { q: '', list: [] };
  const c = await cols('job_card');
  const use = ['id', 'vehicle_number', 'make', 'model', 'name', 'phone', 'status', 'approval', 'service_type', 'estimated_cost', 'dd', 'mm', 'yy'].filter(x => c.includes(x));
  const jobs = await rows(`SELECT ${J(use)}
            FROM job_card
            WHERE REPLACE(REPLACE(REPLACE(vehicle_number,' ',''),'-',''),'_','')
                  LIKE ${q('%' + clean + '%')}
            ORDER BY id DESC LIMIT 20;`);
  const ids = jobs.map(j => iv(j.id)).filter(n => n > 0);
  const bills = ids.length ? await rows(`SELECT JSON_OBJECT('jc', CAST(job_card_id AS CHAR), 'id', id, 'st', CAST(payment_status AS CHAR), 'no', CAST(invoice_no AS CHAR))
      FROM invoice WHERE id IN (SELECT MAX(id) FROM invoice WHERE job_card_id IN (${ids.join(',')}) GROUP BY job_card_id);`) : [];
  const by = new Map(bills.map(b => [iv(b.jc), b]));
  const str = v => String(v ?? '');
  return { q: clean, list: jobs.map(j => { const b = by.get(iv(j.id));
    return { id: iv(j.id), plate: str(j.vehicle_number), make: str(j.make), model: str(j.model), name: str(j.name), phone: str(j.phone), status: str(j.status),
      service: str(j.service_type), date: [j.dd, j.mm, j.yy].every(x => !empty(x)) ? `${j.dd}-${j.mm}-${j.yy}` : '',
      bill: b ? { id: iv(b.id), st: str(b.st), no: str(b.no) || '#' + iv(b.id) } : null }; }) };
}

/* ============================== items ============================== */
// the counter's own parts of a bill (update 26): a Customer bill tied to a mechanic is priced at MRP
let CTR = null;
const ctr = () => CTR || (CTR = require('./counter'));
const typeOf = (id, inv) => { const t = String(inv.type ?? ''); try { return t === 'U' && ctr().isCm(id) ? 'C' : t; } catch { return t; } };
const PCOLS = ['id', 'name', 'brand', 'model', 'serial_no', 'bar_code', 'stock', 'gross_selling_price', 'net_cost_price', 'tax_rate', 'gst_included', 'discount_to_user', 'discount_to_mechanic', 'discount_to_wholeseller'];
const NO_DISC = ['CEAT', 'APOLLO', 'HONDA', 'SUZUKI', 'SHELL OIL', 'MOTUL'];
// one unit of a product on a bill of this type (ajax/add_to_invoice.php; scan = the barcode block of bill-details.php)
function unitOf(prod, type, scan) {
  const mrp = fl(String(prod.gross_selling_price ?? '').replace(/,/g, ''));
  const netCost = fl(String(prod.net_cost_price ?? '').replace(/,/g, ''));
  const rate = fl(truthy(prod.tax_rate) ? prod.tax_rate : 18);
  const incl = prod.gst_included ?? 'yes';
  // C = a Customer with Mechanic bill (Sam 3 Dec): the customer pays MRP, the mechanic's discount goes to the wallet (counter.js)
  let pct = type === 'C' ? 0 : type === 'M' ? fl(prod.discount_to_mechanic) : type === 'W' ? fl(prod.discount_to_wholeseller) : fl(prod.discount_to_user);
  if (scan && type !== 'M' && type !== 'W' && NO_DISC.includes(upA(ptrim(prod.brand ?? '')))) pct = 0;   // since 2026-03-07
  const disc = R((mrp * pct) / 100), after = R(mrp - disc);
  const g = gstSplit(after, rate, incl);
  return { mrp, pct, disc, base: g.base, cgst: g.cgst, sgst: g.sgst, sell: g.fin, profit: R(g.fin - netCost) };
}
// the bill's header totals (add_to_invoice.php)
const TOTALS = id => `SELECT SUM(selling_price), SUM(discount), SUM(item_price), SUM(cgst+sgst) FROM invoice_items WHERE invoice_id=${id};`;
async function totals(id) {
  const [a, b, c, d] = cells(await mysql(TOTALS(id)));
  await mysql(`UPDATE invoice SET
    total_amount=${q(ps(fl(a)))}, discount=${q(ps(fl(b)))},
    amount_before_discount=${q(ps(fl(c)))}, total_tax=${q(ps(fl(d)))}
    WHERE id=${id};`);
}
async function addItem(me, id, productId, scan) {
  const st = await need(me, 'edit');
  const inv = await invRow(id); guard(inv);
  const pid = iv(productId);
  if (pid <= 0) throw fail(400, 'Invalid product');
  const prod = await one(`SELECT ${J(PCOLS)} FROM cms_products WHERE id=${pid};`);
  if (!prod || le0(prod.stock)) throw fail(409, 'Out of stock');
  const type = typeOf(id, inv), u = unitOf(prod, type, scan), t = now();
  const ex = await one(`SELECT ${J(['id', 'qty'])} FROM invoice_items WHERE ${scan ? `invoice_id=${id} AND product_id=${pid}` : `product_id=${pid} AND invoice_id=${id}`} ORDER BY id LIMIT 1;`);
  const by = `${q(String(st.id))}`, byName = q(st.n);
  let w;
  if (ex) {
    const n = iv(ex.qty) + 1;
    const set = `qty=${q(String(n))}, selling_price=${q(ps(R(n * u.sell)))}, profit=${q(ps(R(n * u.profit)))},
        item_price=${q(ps(R(n * u.base)))}, cgst=${q(ps(R(n * u.cgst)))}, sgst=${q(ps(R(n * u.sgst)))},
        discount=${q(ps(R(n * u.disc)))}, discount_percent=${q(ps(u.pct))},
        added_by_id=${by}, added_by_name=${byName}`;
    w = scan ? `UPDATE invoice_items SET ${set} WHERE id=${iv(ex.id)};` : `UPDATE invoice_items SET\n        ${set}\n        WHERE product_id=${pid} AND invoice_id=${id};`;
  } else if (scan) {
    w = `INSERT INTO invoice_items (invoice_id,product_id,name,goods_price,item_price,qty,discount,discount_percent,cgst,sgst,selling_price,profit,dd,mm,yy,added_by_id,added_by_name) VALUES (${id},${pid},${q(prod.name ?? '')},${q(ps(u.mrp))},${q(ps(u.base))},1,${q(ps(u.disc))},${q(ps(u.pct))},${q(ps(u.cgst))},${q(ps(u.sgst))},${q(ps(u.sell))},${q(ps(u.profit))},${q(t.dd)},${q(t.mm)},${q(t.yy)},${by},${byName});`;
  } else {
    w = `INSERT INTO invoice_items
        (product_id, goods_price, qty, profit, discount, discount_percent,
         item_price, cgst, sgst, selling_price, invoice_id, dd, mm, yy,
         added_by_id, added_by_name)
        VALUES
        (${q(String(pid))},${q(ps(u.mrp))},1,${q(ps(u.profit))},${q(ps(u.disc))},${q(ps(u.pct))},
         ${q(ps(u.base))},${q(ps(u.cgst))},${q(ps(u.sgst))},${q(ps(u.sell))},${q(String(id))},${q(t.dd)},${q(t.mm)},${q(t.yy)},
         ${by},${byName});`;
  }
  await mysql(`START TRANSACTION;\n${w}\nUPDATE cms_products SET stock=stock-1 WHERE id=${pid};\nCOMMIT;`);
  await totals(id);
  await afterAdd(inv);
  soon();
  return { added: String(prod.name ?? '') };
}
// A part added to a job card bill: that job card's open parts requests are done (ajax/add_to_invoice.php: the bill's
// job_card_id; FIX: a scanned part too; Sam 2 Dec: only the requests from before the parts request flow, a request of the flow is
// done when each of its parts is on the bill), and its parts marked Checking start their 15 minute clock (bill-details.php and
// parts-item-action.php start_pending_checking_timers: the bill's job card). Never stops the added part.
async function afterAdd(inv) {
  const jc = iv(inv.job_card_id ?? 0), jb = jcOf(inv);
  if (!(jb > 0)) return;
  try {
    if (jc > 0 && (await cols('service_parts_request')).length) await mysql(`UPDATE service_parts_request
        SET status='done'
        WHERE job_card_id=${jc} AND status IN ('pending','seen') AND request_type='request' AND pushed_at < ${q(prfStart())};`);
  } catch (e) { console.error('bill: parts requests of job card', jc, e.message); }
  try { await startTimers(jb); } catch (e) { console.error('bill: checking clock of job card', jb, e.message); }
}
async function startTimers(jb) {
  if (!(await cols('service_parts_request_items')).length) return [];
  const ids = (await mysql(`SELECT spri.id
        FROM service_parts_request_items spri
        JOIN service_parts_request spr ON spr.id = spri.request_id
        WHERE spr.job_card_id = ${jb}
          AND spri.item_status = 'checking'
          AND spri.checking_started_at IS NULL;`)).split('\n').map(x => iv(x)).filter(n => n > 0);
  if (ids.length) await mysql(`UPDATE service_parts_request_items SET checking_started_at=${q(now().ymdHis)} WHERE id IN (${ids.join(',')});`);
  return ids;
}
// bill-details.php ?bar=: one exact barcode / part number with stock is added at once; else the list to pick from
async function scan(me, id, code) {
  await need(me, 'edit');
  const inv = await invRow(id); guard(inv);
  const bar = ptrim(code);
  if (bar === '') throw fail(400, 'Scan a barcode or type a part number.');
  const exact = await rows(`SELECT ${J(PCOLS)} FROM cms_products WHERE LOWER(TRIM(bar_code))=LOWER(TRIM(${q(bar)})) OR LOWER(TRIM(serial_no))=LOWER(TRIM(${q(bar)})) ORDER BY stock DESC LIMIT 10;`);
  if (exact.length === 1 && !le0(exact[0].stock)) { const r = await addItem(me, id, exact[0].id, true); return { ...r, list: [] }; }
  const list = exact.length ? exact
    : await rows(`SELECT ${J(['id', 'name', 'brand', 'model', 'serial_no', 'bar_code', 'stock', 'gross_selling_price'])} FROM cms_products WHERE name LIKE ${q('%' + bar + '%')} OR serial_no LIKE ${q('%' + bar + '%')} ORDER BY stock DESC LIMIT 30;`);
  return { added: null, list: list.map(shortProd) };
}
const shortProd = r => ({ id: iv(r.id), name: String(r.name ?? ''), brand: String(r.brand ?? ''), model: String(r.model ?? ''), part: String(r.serial_no ?? ''),
  stock: iv(r.stock), price: fl(String(r.gross_selling_price ?? '').replace(/,/g, '')) });
// ajax/search_products.php (for_invoice): name / part number / barcode, part number without dashes; most stock first.
// Update 21 (Sam 30 Nov): also by the vehicle and the make: every word typed (up to 6) in the name, brand, model (the
// vehicles it fits), description or part number, so "brake shoe splendor" finds the Splendor's brake shoe
async function search(me, text) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  await sqlMode();
  const s = ptrim(text);
  if (s === '') return { list: [] };
  const words = s.split(/\s+/).filter(Boolean).slice(0, 6);
  const all = words.map(w => `CONCAT_WS(' ', name, brand, model, description, serial_no) LIKE ${q('%' + w + '%')}`).join(' AND ');
  const list = await rows(`SELECT ${J(['id', 'name', 'brand', 'model', 'serial_no', 'bar_code', 'stock', 'gross_selling_price'])}
        FROM cms_products
        WHERE (name LIKE ${q('%' + s + '%')} OR serial_no LIKE ${q('%' + s + '%')} OR bar_code LIKE ${q('%' + s + '%')} OR REPLACE(serial_no,'-','') LIKE ${q('%' + s.replace(/-/g, '') + '%')}
          OR (${all}))
        ORDER BY stock DESC, name ASC
        LIMIT 50;`);
  // Sam 4 Dec 2026 (inventory, point 2): each part's vendor blocks, view only
  const bl = await invBlocks(list.map(r => iv(r.id)));
  return { list: list.map(r => { const b = bl[iv(r.id)]; return b ? { ...shortProd(r), bl: { old: Number(b.old) || 0, blocks: (Array.isArray(b.blocks) ? b.blocks : []).slice(0, 12) } } : shortProd(r); }), more: list.length === 50 };
}
// ajax/update_invoice_qty.php
async function setQty(me, id, itemId, qty) {
  await need(me, 'edit');
  const inv = await invRow(id); guard(inv);
  const item = iv(itemId), nq = iv(qty);
  if (!item || nq < 1) throw fail(400, 'Invalid input');
  const it = await one(`SELECT JSON_OBJECT('id', ii.id, 'product_id', CAST(ii.product_id AS CHAR), 'qty', CAST(ii.qty AS CHAR), 'goods_price', CAST(ii.goods_price AS CHAR),
     'discount', CAST(ii.discount AS CHAR), 'invoice_id', CAST(ii.invoice_id AS CHAR), 'tax_rate', CAST(p.tax_rate AS CHAR), 'gst_included', CAST(p.gst_included AS CHAR))
     FROM invoice_items ii
     LEFT JOIN cms_products p ON p.id = ii.product_id
     WHERE ii.id = ${item} LIMIT 1;`);
  if (!it || iv(it.invoice_id) !== id) throw fail(404, 'Item not found');
  const raw = String(it.product_id ?? '');
  if (!/^\s*\d+\s*$/.test(raw)) throw fail(409, 'This line has no product, its quantity cannot be changed.');
  const stockRow = await one(`SELECT JSON_OBJECT('stock', CAST(stock AS CHAR)) FROM cms_products WHERE id = ${raw.trim()} LIMIT 1;`);
  const avail = iv(stockRow ? stockRow.stock : 0), old = iv(it.qty), needed = nq - old;
  if (needed > 0 && avail < needed) throw fail(409, `Only ${avail} more in stock`);
  const goods = fl(it.goods_price), rate = fl(it.tax_rate ?? 18), incl = it.gst_included ?? 'yes';
  const itemPrice = R(goods * nq), unitDisc = old > 0 ? fl(it.discount) / old : 0, newDisc = R(unitDisc * nq);
  const g = gstSplit(R(itemPrice - newDisc), rate, incl);
  const w = [`UPDATE invoice_items SET
    qty          = ${nq},
    item_price   = ${ps(R(g.base, 2))},
    discount     = ${ps(newDisc)},
    cgst         = ${ps(g.cgst)},
    sgst         = ${ps(g.sgst)},
    selling_price = ${ps(g.fin)}
    WHERE id = ${item};`];
  if (needed !== 0) w.push(`UPDATE cms_products SET stock = stock - ${needed} WHERE id = ${raw.trim()};`);
  await mysql(`START TRANSACTION;\n${w.join('\n')}\nCOMMIT;`);
  await totals(id);
  soon();
  return {};
}
// ajax/delete_invoice_item.php
async function removeItem(me, id, itemId) {
  await need(me, 'edit');
  const inv = await invRow(id); guard(inv);
  const item = iv(itemId);
  const r = item > 0 ? await one(`SELECT ${J(['id', 'qty', 'product_id', 'invoice_id'])} FROM \`invoice_items\` where id=${item};`) : null;
  if (!r || iv(r.invoice_id) !== id) throw fail(404, 'Item not found');
  const qtxt = String(r.qty ?? ''), ptxt = String(r.product_id ?? '');
  const w = [];
  // the PHP puts the line's own text into the SQL (stock+<qty> WHERE id = <product_id>); a line without them only goes
  if (/^-?\d+(\.\d+)?$/.test(qtxt) && /^\d+$/.test(ptxt)) w.push(`UPDATE \`cms_products\` SET \`stock\` = stock+${qtxt} WHERE \`cms_products\`.\`id\` = ${ptxt};`);
  w.push(`DELETE FROM invoice_items WHERE id = ${q(String(item))};`);
  await mysql(`START TRANSACTION;\n${w.join('\n')}\nCOMMIT;`);
  await totals(id);
  soon();
  return {};
}

// Sam 4 Dec (Flow 9, Return orders): a damaged part written off goes off the bill, its stock not back
async function writeOff(me, id, itemId) {
  await need(me, 'edit');
  const inv = await invRow(id); guard(inv);
  const item = iv(itemId);
  const r = item > 0 ? await one(`SELECT ${J(['id', 'invoice_id'])} FROM \`invoice_items\` where id=${item};`) : null;
  if (!r || iv(r.invoice_id) !== id) throw fail(404, 'Item not found');
  await mysql(`DELETE FROM invoice_items WHERE id = ${q(String(item))};`);
  await totals(id);
  soon();
  return {};
}

/* ============================== the customer ============================== */
// fetch_user.php: the name of a known mobile number (customers first, then the user table)
async function nameOf(me, phone) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  await sqlMode();
  const p = String(phone ?? '');
  if (!/^[0-9]{10}$/.test(p)) return { name: '' };
  const c = (await cols('customers')).length ? await one(`SELECT JSON_OBJECT('n', CAST(name AS CHAR)) FROM customers WHERE phone=${q(p)} LIMIT 1;`) : null;
  if (c) return { name: String(c.n ?? '') };
  const u = await one(`SELECT JSON_OBJECT('n', CAST(username AS CHAR)) FROM user WHERE userphone=${q(p)} LIMIT 1;`);
  return { name: u ? String(u.n ?? '') : '' };
}
// update-user.php, as the bill page's staff form sends it (phone, name, the special discount: an empty box = 0; the GSTIN
// as it is). A new mobile number gets a user row without an address (the reception form copied the bill's previous address).
async function customerSql(id, inv, phone, name, disc) {
  const w = [];
  if (!empty(phone)) {
    const n = cells(await mysql(`SELECT COUNT(*) FROM \`user\` WHERE userphone=${q(phone)};`))[0];
    if (iv(n) === 0) w.push(`INSERT INTO \`user\` (userphone, username, useraddress, type)
                             VALUES (${q(phone)},${q(name)},'','');`);
    else w.push(`UPDATE \`user\` SET username=${q(name)} WHERE userphone=${q(phone)};`);
  }
  const sent = disc != null && disc !== '';
  const d = sent ? (le0(disc) ? '0' : String(disc)) : null;
  w.push(`UPDATE \`invoice\` SET
    \`customer_name\`    = ${q(name)},
    \`customer_phone\`   = ${q(phone)}
    ${sent ? `, \`special_discount\` = ${q(d)}` : ''},
    \`customer_gstin\`   = ${q(upA(ptrim(String(inv.customer_gstin ?? ''))))}
    WHERE \`id\` = ${id};`);
  if (!empty(phone) && String(inv.type ?? '') === 'M' && (await cols('mechanic_profiles')).length) w.push(`INSERT INTO \`mechanic_profiles\` (phone, name) VALUES (${q(phone)},${q(name)})
                              ON DUPLICATE KEY UPDATE name=${q(name)};`);
  return w;
}
const PHONE = p => String(p ?? '').replace(/\s+/g, '');
async function customer(me, id, b) {
  await need(me, 'edit');
  const inv = await invRow(id);
  const phone = PHONE(b.phone), name = ptrim(b.name ?? '');
  if (!/^[0-9]{10}$/.test(phone)) throw fail(400, 'Enter a valid 10-digit phone number.');
  if (!name) throw fail(400, 'Enter the customer name.');
  const paidNow = ['PAID', 'CREDIT'].includes(String(inv.payment_status ?? ''));
  if (paidNow || iv(inv.is_locked ?? 0) !== 0) throw fail(409, paidNow ? 'Invoice already paid' : 'Invoice Locked');
  const raw = b.disc == null ? '' : String(b.disc).trim();
  if (raw !== '' && !/^\d+(\.\d{1,2})?$/.test(raw)) throw fail(400, 'Special discount: rupees, like 50 or 12.50.');
  const disc = String(parseFloat(raw) || 0);                         // the staff form: parseFloat(box) || 0
  await mysql(`START TRANSACTION;\n${(await customerSql(id, inv, phone, name, disc)).join('\n')}\nCOMMIT;`);
  soon();
  return {};
}
// ajax/save-bill-to.php: Bill To name, address and the customer's GSTIN (also after the payment, like the billing)
async function billTo(me, id, b) {
  await need(me, 'edit');
  const inv = await invRow(id);
  const have = await cols('invoice');
  if (!have.includes('bill_to_name') || !have.includes('bill_to_address')) throw fail(409, 'The billing has no Bill To yet: open one bill in the billing once, then try again.');
  const name = mbCut(ptrim(String(b.name ?? '').replace(WS, ' ')), 200), addr = mbCut(ptrim(String(b.address ?? '').replace(/\r/g, '')), 500);
  const gst = upA(String(b.gstin ?? '').replace(WS, ''));
  if (gst !== '' && !/^[0-9A-Z]{15}$/.test(gst)) throw fail(400, 'GSTIN must be 15 letters/digits');
  const e = s => (s === '' ? 'NULL' : q(s));
  await mysql(`UPDATE invoice SET bill_to_name=${e(name)}, bill_to_address=${e(addr)}, customer_gstin=${e(gst)} WHERE id=${id};`);
  soon();
  return {};
}

/* ============================== pay.php ============================== */
// Sam 4 Dec (workflow plan, Flow 8): a job card made after the flow started is paid and its memo finalized only after its
// advisor (or Sultan, or the owner) taps Complete job card on the Service floor (06-floor-manager writes wf_jc.done_at here);
// the job cards made before keep going as they did
async function wfLock(inv) {
  const jid = jcOf(inv), from = String(db.setting('wf_lock_from', '') || '');
  if (!(jid > 0) || !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(from)) return;
  let done = null;
  try { done = db.one('SELECT done_at FROM wf_jc WHERE jc = ?', jid); } catch { return; }   // no table yet: the floor's update is not in
  if (done && done.done_at) return;
  const jc = await one(`SELECT ${J(['created_at', 'created_by_name'])} FROM job_card WHERE id=${jid};`);
  if (!jc || String(jc.created_at ?? '') < from) return;
  const adv = ptrim(String(jc.created_by_name ?? ''));
  throw fail(409, `Complete the job card first. Ask the advisor${adv ? ` (${adv})` : ''} to complete it.`);
}
async function pay(me, id, b) {
  const st = await need(me, 'pay');
  const type = String(b.type ?? '');
  if (!['cash', 'upi', 'card', 'split'].includes(type)) throw fail(400, 'Invalid payment request.');
  let inv = await invRow(id); guard(inv);
  await wfLock(inv);
  // the bill page saves the customer first (update-user.php), then pays
  const phone = PHONE(b.phone ?? inv.customer_phone), name = ptrim(b.name ?? inv.customer_name ?? '');
  if (!/^[0-9]{10}$/.test(phone)) throw fail(400, 'Enter a valid 10-digit phone number and save the customer first.');
  if (!name) throw fail(400, 'Enter the customer name first.');
  const isSplit = type === 'split';
  const amt = k => { const v = b[k]; if (v == null || v === '') return 0; if (!/^\d+(\.\d{1,2})?$/.test(String(v).trim())) throw fail(400, 'Split: amounts in rupees, like 500 or 499.50.'); return fl(v); };
  const cash = isSplit ? amt('cash') : 0, upi = isSplit ? amt('upi') : 0, card = isSplit ? amt('card') : 0;
  if (isSplit && cash <= 0 && upi <= 0 && card <= 0) throw fail(400, 'Enter at least one amount');
  if (phone !== String(inv.customer_phone ?? '') || name !== String(inv.customer_name ?? '')) {
    await mysql(`START TRANSACTION;\n${(await customerSql(id, inv, phone, name, null)).join('\n')}\nCOMMIT;`);
    inv = await invRow(id);
  }
  if (isSplit) {
    const { calc } = await calcOf(id, inv);
    const due = calc ? calc.balance_due : 0;
    if (Math.abs(R(cash + upi + card) - due) > 0.004) throw fail(400, `Split: the parts add up to ${R(cash + upi + card)}, the amount to collect is ${due}.`);
  }
  const t = now();
  // a bill the owner opened again (Reopen bill, Sam 18 Dec) keeps its first paid date: the money stays on its day
  const paidDay = paidBefore(id) || t.dmy;
  const have = new Set(await cols('invoice'));
  const opt = (c, v) => (have.has(c) ? `,\n        \`${c}\` = ${q(v)}` : '');
  const sc = isSplit ? ps(cash) : '0', su = isSplit ? ps(upi) : '0', sk = isSplit ? ps(card) : '0';
  const createdEmail = !empty(inv.created_by_email) ? inv.created_by_email : st.e, createdName = !empty(inv.created_by_name) ? inv.created_by_name : st.n;
  const scSql = !have.has('split_card') && isSplit && card > 0 ? ps(cash + card) : sc;
  const upd = `UPDATE invoice SET
        payment_status     = 'PAID',
        payment_method     = ${q(isSplit ? 'split' : type)},
        paid_date          = ${q(paidDay)},
        balance_due        = 0,
        customer_phone     = ${q(String(inv.customer_phone ?? ''))},
        customer_name      = ${q(String(inv.customer_name ?? ''))},
        created_by_email   = ${q(createdEmail)},
        created_by_name    = ${q(createdName)},
        special_discount   = ${q(ps(fl(inv.special_discount ?? 0)))},
        coupon_code        = ${q(String(inv.coupon_code ?? ''))},
        coupon_discount    = ${q(ps(fl(inv.coupon_discount ?? 0)))}`
    + opt('split_cash', scSql) + opt('split_upi', su) + opt('split_card', sk)
    + opt('collected_by_name', st.n) + opt('collected_by_role', st.r) + opt('collected_at', t.ymdHis) + `
        WHERE id = ${q(String(id))} AND payment_status NOT IN ('PAID', 'CREDIT');`;
  await mysql(upd);
  const paidNow = await invRow(id);
  if (String(paidNow.payment_status ?? '') !== 'PAID' || String(paidNow.collected_at ?? '') !== t.ymdHis && have.has('collected_at')) throw fail(409, 'This bill was paid in the billing a moment ago.');
  const w = [];
  let paidCalc = null;
  try {
    paidCalc = (await calcOf(id, paidNow)).calc;
    if (paidCalc && have.has('net_payable') && have.has('round_off')) w.push(`UPDATE invoice SET net_payable = ${ps(fl(paidCalc.net_payable))},
                                 round_off = ${ps(fl(paidCalc.round_off))} WHERE id = ${id};`);
  } catch (e) { console.error('bill pay: net payable snapshot of', id, e.message); }
  const cu = cells(await mysql(`SELECT COUNT(*) FROM user WHERE userphone=${q(String(paidNow.customer_phone ?? ''))};`))[0];
  w.push(iv(cu) === 0 ? `INSERT INTO user (userphone, username) VALUES (${q(String(paidNow.customer_phone ?? ''))},${q(String(paidNow.customer_name ?? ''))});`
    : `UPDATE user SET username=${q(String(paidNow.customer_name ?? ''))} WHERE userphone=${q(String(paidNow.customer_phone ?? ''))};`);
  await mysql(w.join('\n'));
  // a job card bill: the service payment row (when the job card is already finalized) and its service invoice
  let si = 0;
  const jid = jcOf(inv);
  if (jid > 0) {
    try { await servicePay(id, jid, paidNow, paidCalc, { split: isSplit, type, cash, upi, card, date: t.dmy, st }); } catch (e) { console.error('bill pay: service payment of', id, e.message); }
    try { si = await ensureSi(id, jid); } catch (e) { console.error('bill pay: service invoice of', id, e.message); }
  }
  audit(me, 'bill paid', `${paidNow.invoice_no || id} ${isSplit ? 'split' : type} as ${st.n}${paidDay !== t.dmy ? ` (opened again: kept its paid date ${paidDay})` : ''}`);
  if (paidDay !== t.dmy) { try { db.run('UPDATE bill_reopen SET paid_again = ? WHERE inv = ? AND paid_again IS NULL', t.ymdHis, id); } catch { /* the copy stays */ } }
  try { await ctr().afterPay(me, st, id, paidNow, paidCalc); } catch (e) { console.error('bill pay: advance / mechanic wallet of', id, e.message); }
  await settle();
  if (waOn()) waBill(id, si).catch(e => { WA.set(id, { ok: false, why: String(e.message).slice(0, 160), at: C.stamp(C.now()) }); console.error('bill WhatsApp', id, e.message); });
  return {};
}
// pay.php: a job card bill whose job card has a service invoice gets one service_payments row (labour, parts, total)
async function servicePay(id, jid, inv, calc, p) {
  const spc = await cols('service_payments');
  if (!spc.length) return;
  const si = await one(`SELECT JSON_OBJECT('id', si.id, 'v', CAST(jc.vehicle_number AS CHAR))
             FROM service_invoice si
             JOIN job_card jc ON jc.id = si.job_card_id
             WHERE si.invoice_id = ${id} OR si.job_card_id = ${jid}
             ORDER BY si.id DESC LIMIT 1;`);
  if (!si) return;
  if (iv(cells(await mysql(`SELECT id FROM service_payments WHERE invoice_id=${id} LIMIT 1;`))[0]) > 0) return;
  const parts = calc ? calc.parts_sum.total : 0, labour = calc ? calc.labour_sum.total : 0, amount = calc ? calc.net_payable : 0;
  const card = spc.includes('split_card');
  const sc = p.split ? (!card && p.card > 0 ? p.cash + p.card : p.cash) : 0, su = p.split ? p.upi : 0, sk = p.split ? p.card : 0;
  await mysql(`INSERT INTO service_payments
                        (service_invoice_id, job_card_id, invoice_id, customer_name, customer_phone,
                         vehicle_number, payment_method, split_cash, split_upi${card ? ', split_card' : ''}, labour_amount,
                         parts_amount, total_amount, date, time, collected_by_name, collected_by_role)
                        VALUES (${iv(si.id)}, ${jid}, ${id}, ${q(String(inv.customer_name ?? ''))}, ${q(String(inv.customer_phone ?? ''))},
                        ${q(String(si.v ?? ''))}, ${q(p.split ? 'split' : p.type)}, ${ps(sc)}, ${ps(su)}${card ? ', ' + ps(sk) : ''}, ${ps(labour)}, ${ps(parts)},
                        ${ps(amount)}, ${q(p.date)}, ${q(now().hms)}, ${q(p.st.n)}, ${q(p.st.r)});`);
}
// pay.php bikesurgeon_ensure_service_invoice: the job card bill's service invoice (made here when it is missing), whose
// print (with the labour) is the bill sent on WhatsApp
async function ensureSi(id, jid) {
  const ex = iv(cells(await mysql(`SELECT id FROM service_invoice WHERE invoice_id=${q(String(id))} OR job_card_id=${q(String(jid))} ORDER BY id DESC LIMIT 1;`))[0]);
  if (ex > 0) return ex;
  const out = await mysql(`INSERT INTO service_invoice
        (invoice_id, job_card_id, date)
        VALUES (${q(String(id))}, ${q(String(jid))}, ${q(now().dmy)});
SELECT LAST_INSERT_ID();`);
  return iv(cells(out)[0]);
}

/* ============================== Reopen bill (Sam 18 Dec 2026, 3:47 PM IST) ============================== */
// "एडमिन के पास तो पूरा कंट्रोल होना चाहिए ... इनवॉइस ओपन कर सकता है, क्लोज हुई है तो": the owner opens a paid, dealer-credit or
// locked bill again. It becomes unpaid and unlocked, so its lines change, and the payment is taken again (the Service floor's
// Reopen job card asks here too: POST /api/pub/bill-reopen/:jc, this machine only). A copy of the bill's row is kept here
// (bill_reopen); the next Pay keeps the first paid date, so the money stays on its day. The old billing's payment row
// (service_payments) and the mechanic's wallet keep their first amount: the bill login may only add those, never change them.
let RO_OK = false;
function roTable() {
  if (RO_OK) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS bill_reopen (id INTEGER PRIMARY KEY, inv INTEGER NOT NULL, no TEXT, at TEXT NOT NULL, by_name TEXT,
    was TEXT, paid_date TEXT, row TEXT, paid_again TEXT)`);
  db.get().exec('CREATE INDEX IF NOT EXISTS bill_reopen_inv ON bill_reopen (inv)');
  RO_OK = true;
}
// PAID, CREDIT or LOCKED ('' = open)
const closedOf = inv => { const ps = String(inv.payment_status ?? '').trim().toUpperCase(); return ['PAID', 'CREDIT'].includes(ps) ? ps : iv(inv.is_locked ?? 0) !== 0 ? 'LOCKED' : ''; };
// the first paid date of a bill opened again ('' = never opened, or it was not paid then)
function paidBefore(id) {
  try { roTable(); const r = db.one("SELECT paid_date FROM bill_reopen WHERE inv = ? AND IFNULL(paid_date, '') != '' ORDER BY id LIMIT 1", id); return r ? String(r.paid_date) : ''; }
  catch { return ''; }
}
async function reopenRow(inv, by) {
  const id = iv(inv.id), was = closedOf(inv);
  if (!(id > 0) || !was) return null;
  roTable();
  const have = new Set(await cols('invoice')), set = ["payment_status = 'PENDING'"];
  if (have.has('is_locked')) set.push('is_locked = 0');
  if (was !== 'LOCKED') {   // the payment's own fields, as an unpaid bill has them
    for (const c of ['payment_method', 'paid_date', 'collected_by_name', 'collected_by_role', 'collected_at']) if (have.has(c)) set.push(`\`${c}\` = NULL`);
    for (const c of ['split_cash', 'split_upi', 'split_card']) if (have.has(c)) set.push(`\`${c}\` = 0`);
  }
  const no = String(inv.invoice_no ?? '') || 'BS2627/' + id;
  const rid = Number(db.run('INSERT INTO bill_reopen (inv, no, at, by_name, was, paid_date, row) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id, no, now().ymdHis, String(by || '').slice(0, 60), was, was === 'PAID' ? String(inv.paid_date ?? '') : '', JSON.stringify(inv)).lastInsertRowid);
  try {
    await mysql(`UPDATE invoice SET ${set.join(', ')} WHERE id = ${id} AND payment_status = ${q(String(inv.payment_status ?? ''))};`);
    const after = await invRow(id);
    if (closedOf(after)) throw fail(409, `${no} changed in the billing just now. Open it again and look.`);
    // an advance on it: the balance to collect again, as taking an advance leaves it (server/counter.js)
    if (fl(after.advance_amount ?? 0) > 0 && have.has('balance_due')) {
      const { calc } = await calcOf(id, after);
      if (calc) await mysql(`UPDATE invoice SET balance_due = ${ps(fl(calc.balance_due))} WHERE id = ${id} AND payment_status = 'PENDING';`);
    }
  } catch (e) { db.run('DELETE FROM bill_reopen WHERE id = ?', rid); throw e; }
  return { id, no, was };
}
const WAS = { PAID: 'paid', CREDIT: 'on dealer credit', LOCKED: 'locked' };
async function reopen(me, id) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  if (!me || me.role !== 'owner') throw fail(403, 'Only the owner opens a closed bill again.');
  await sqlMode();
  const r = await reopenRow(await invRow(id), me.name || 'Owner');
  if (!r) throw fail(409, 'This bill is open already.');
  audit(me, 'bill reopened', `${r.no} (was ${WAS[r.was]})`);
  await settle();
  return { msg: `${r.no} is open again: change it, then take the payment again (it keeps its first paid date).` };
}
// the Service floor's Reopen job card (the owner): every closed bill of the job card opens
async function jcReopen(jc, by) {
  const n = iv(jc);
  if (!(n > 0)) throw fail(400, 'No such job card.');
  if (!isOn()) return { list: [] };
  await sqlMode();
  const ids = (await rows(`SELECT ${J(['id'])} FROM \`invoice\` WHERE job_card_id = ${n} OR id IN (SELECT invoice_id FROM \`service_invoice\` WHERE job_card_id = ${q(String(n))}) ORDER BY id;`))
    .map(r => iv(r.id)).filter(x => x > 0);
  const list = [];
  for (const id of ids) {
    const r = await reopenRow(await invRow(id), by);
    if (r) { list.push({ id: r.id, no: r.no, was: WAS[r.was] }); audit(null, 'bill reopened', `${r.no} (was ${WAS[r.was]}): job card #${n} opened again by ${String(by || 'the owner').slice(0, 60)}`); }
  }
  if (list.length) await settle();
  return { list };
}

/* ============================== Finalize Memo (ajax/finalize_job_card.php) ============================== */
// the job card's service invoice (the columns the table has) and the job card COMPLETED; a second time only COMPLETED again
async function finalize(me, id) {
  const st = await need(me, 'finalize');
  const inv = await invRow(id), jid = jcOf(inv);
  if (!(jid > 0)) throw fail(409, 'This bill has no job card.');
  await wfLock(inv);
  const jc = await one(`SELECT ${J(['name', 'phone'])} FROM job_card WHERE id=${jid};`) || {};
  const ex = iv(cells(await mysql(`SELECT id FROM service_invoice WHERE invoice_id=${id} AND job_card_id=${jid} LIMIT 1;`))[0]);
  if (ex > 0) {
    await mysql(`UPDATE job_card SET status='COMPLETED' WHERE id=${jid};`);
    audit(me, 'job card finalized again', `#${jid} bill ${inv.invoice_no || id} as ${st.n}`);
    soon();
    return { si: ex, already: true };
  }
  const t = now(), c = await cols('service_invoice');
  const f = ['invoice_id', 'job_card_id'], v = [q(String(id)), q(String(jid))];
  if (c.includes('date')) { f.push('date'); v.push(q(t.dmy)); }
  if (c.includes('time')) { f.push('time'); v.push(q(t.his)); }
  if (c.includes('customer_name')) { f.push('customer_name'); v.push(q(String(jc.name ?? ''))); }
  if (c.includes('customer_phone')) { f.push('customer_phone'); v.push(q(String(jc.phone ?? ''))); }
  const si = iv(cells(await mysql(`INSERT INTO service_invoice (${f.join(',')}) VALUES (${v.join(',')});\nSELECT LAST_INSERT_ID();`))[0]);
  if (!(si > 0)) throw fail(424, 'The billing did not give the service invoice its number.');
  await mysql(`UPDATE job_card SET status='COMPLETED' WHERE id=${jid};`);
  audit(me, 'job card finalized', `#${jid} bill ${inv.invoice_no || id} memo ${si} as ${st.n}`);
  soon();
  return { si };
}

/* ============================== parts requests (service-notifications.php, ajax/parts-item-action.php) ============================== */
// The mechanic panel pushes a request (service_parts_request: products, job card, bike, pushed_at). Who sees it: the owner,
// the manager, inventory staff and staff (staff only look); who acts: the owner, the manager and inventory staff. The red
// count: the owner and the manager always, inventory staff on a date or a weekday they are given.
const PR_ROLE_NO = 'Parts requests are for inventory staff, staff, the manager and the owner in the billing.';
async function prReady() {
  if (!(await cols('service_parts_request')).length) throw fail(409, 'The billing has no parts requests yet.');
  await prMark();
}
// service-notifications.php, first thing on every open and every action: 15 minutes after the push an open request is overdue
// the requests of the parts request flow (pushed from prf_start, Sam 2 Dec) are not marked missed: the flow has its own 15 and 30
// minutes for each part, and the Service floor shows them Pending until each part is on the bill or not found
async function prMark() { try { prfTables(); await mysql(MISSED.replace(';', ` AND pushed_at < ${q(prfStart())};`)); } catch (e) { console.error('bill: parts requests overdue mark', e.message); } }
async function seeing(me) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  await sqlMode();
  const st = await staffOf(me), flow = prfFlow(prfMe(me, st));   // the counters, Nagaraj and the owner (Sam 2 Dec) see them always
  if (!st && !flow) throw fail(403, 'Your login is not linked to a billing staff name yet. The owner links it in Settings > Bills in the ERP.');
  if (!flow && !can(st, 'see')) throw fail(403, PR_ROLE_NO);
  await prReady();
  return st || { id: 0, n: String(me.name || 'Staff'), e: '', r: '', s: 'active' };
}
async function assignedToday(st, t) {
  if (st.r !== 'inventory_staff') return false;
  const a = (await cols('notification_assignments')).length
    ? iv(cells(await mysql(`SELECT id FROM notification_assignments WHERE staff_id=${st.id} AND assign_date=${q(t.ymd)} LIMIT 1;`))[0]) : 0;
  if (a > 0) return true;
  return (await cols('notification_weekly')).length
    ? iv(cells(await mysql(`SELECT id FROM notification_weekly WHERE staff_id=${st.id} AND day_of_week=${q(t.dow)} LIMIT 1;`))[0]) > 0 : false;
}
// sidebar.php: the number of pending requests, for the owner / manager and for inventory staff given today
// Sam 2 Dec: the requests of the flow count for everyone who sees them (a counter: its own), the parts with Nagaraj for him;
// the newest push pops up on every counter
async function partsCount(me) {
  if (!isOn()) return { on: false, n: 0 };
  await sqlMode();
  const st = await staffOf(me), w = prfMe(me, st), flow = prfFlow(w);
  if ((!st && !flow) || !(await cols('service_parts_request')).length) return { on: true, n: 0 };
  prfTables();
  const start = prfStart();
  try { await prfSync(false); prfObserve(false); } catch (e) { console.error('bill: parts request flow', e.message); }
  const show = !!st && (['manager', 'owner'].includes(st.r) || await assignedToday(st, now()));
  const fc = flow || can(st, 'see') ? prfCounts(w) : { n: 0, nag: 0, ap: null, san: 0, stk: 0 };
  const r = await rows(`SELECT JSON_OBJECT('id', id, 'bike', CAST(bike_number AS CHAR), 'p', CAST(SUBSTRING(products, 1, 300) AS CHAR),
      'old', IF(pushed_at < ${q(start)} OR request_type = 'return', 1, 0)) FROM service_parts_request WHERE status='pending' ORDER BY id DESC;`);
  const n = (show ? r.filter(x => iv(x.old) === 1).length : 0) + fc.n, nag = w.sup || w.owner ? fc.nag : 0;
  const last = r.find(x => iv(x.old) !== 1 || show);
  // the newest request's counter (null: an older request, not of the flow), so its own counter gets the big alert
  const lr = last && iv(last.old) !== 1 ? db.one('SELECT ctr FROM prf_req WHERE id = ?', iv(last.id)) : null;
  // Sam 4 Dec: Saniya's parts to put on the bill (her 5 minutes), a counter's arranged parts to add to stock and send to her
  return { on: true, n, nag, ap: w.sup || w.owner ? fc.ap : null, san: w.san || w.owner ? fc.san || 0 : 0, stk: w.ctr || w.owner ? fc.stk || 0 : 0,
    today: now().ymd, me: { ctr: w.ctr, sup: w.sup, san: w.san, owner: w.owner },
    last: last ? { id: iv(last.id), bike: String(last.bike ?? ''), parts: prodList(last.p).slice(0, 4), ctr: lr ? lr.ctr : iv(last.old) === 1 ? null : 0 } : null };
}
const prodList = raw => { let l; try { l = JSON.parse(String(raw ?? '')); } catch { l = null; } if (!Array.isArray(l)) l = [raw];
  return l.map(p => (p == null ? '' : typeof p === 'object' ? JSON.stringify(p) : ptrim(String(p)))).filter(p => p !== ''); };

/* ---- the stock of a requested part, and Order: the billing's Daily Order Sheet, brand-wise (Sam 1 Dec, Saniya) ---- */
// A part of a push as the Service floor writes it (06-floor-manager/server/mech.js partLine): "NAME · PART NO", "× qty" at
// the end when more than one; a typed part as typed.
function prPart(raw) {
  let s = ptrim(String(raw ?? '')).replace(WS, ' '), qn = 1;
  const m = /\s×\s*(\d{1,3})$/.exec(s);
  if (m) { qn = Math.max(1, iv(m[1])); s = s.slice(0, m.index).trim(); }
  const i = s.lastIndexOf(' · ');
  return { t: s, name: i > 0 ? s.slice(0, i).trim() : s, pn: i > 0 ? s.slice(i + 3).trim() : '', q: qn };
}
// a part number as the part push matches our stock (front-door/server/catalogue.js pk + stockOf): capitals and digits only;
// Yamaha numbers with or without the last 00, Hero's with or without its S
const prKey = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const prTwins = k => [k, ...(k.length === 10 ? [k + '00'] : []), ...(k.length === 12 && k.endsWith('00') ? [k.slice(0, 10)] : []),
  ...(/^[0-9A-Z]{6,}S$/.test(k) ? [k.slice(0, -1)] : [])];
const PR_NORM = c => `UPPER(REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(${c}, ''), '-', ''), ' ', ''), '.', ''), '/', ''))`;
// The parts of the page's pushes: our stock (cms_products by part number or barcode with its twins; a part without a number
// by its exact name, only when one part has that name) and what is still to come on the Daily Order Sheet (pending rows; a
// part received in part has its rest in a carried-forward pending row).
async function prStock(texts) {
  const byT = new Map();   // one entry per part (its text without the quantity); q = the most asked on the page
  for (const x of texts) { const p = prPart(x); if (p.t && (!byT.has(p.t) || byT.get(p.t).q < p.q)) byT.set(p.t, p); }
  const parts = [...byT.values()], keys = new Set(), names = new Set();
  for (const p of parts) { const k = prKey(p.pn); if (k.length >= 4) prTwins(k).forEach(x => keys.add(x)); else if (p.name) names.add(p.name.toUpperCase()); }
  const where = [], kl = [...keys].map(q).join(',');
  if (keys.size) where.push(`${PR_NORM('serial_no')} IN (${kl})`, `${PR_NORM('bar_code')} IN (${kl})`);
  if (names.size) where.push(`UPPER(TRIM(name)) IN (${[...names].map(q).join(',')})`);
  const found = where.length ? await rows(`SELECT JSON_OBJECT('id', id, 'n', CAST(name AS CHAR), 'sn', CAST(serial_no AS CHAR), 'bc', CAST(bar_code AS CHAR),
      'b', CAST(brand AS CHAR), 'st', CAST(stock AS CHAR), 'rk', CAST(rack AS CHAR)) FROM \`cms_products\` WHERE ${where.join(' OR ')} LIMIT 3000;`) : [];
  const byKey = new Map(), byName = new Map(), add = (m, k, x) => { if (!m.has(k)) m.set(k, []); m.get(k).push(x); };
  for (const x of found) {
    for (const k of new Set([prKey(x.sn), prKey(x.bc)])) if (k.length >= 4) add(byKey, k, x);
    add(byName, ptrim(String(x.n ?? '')).replace(WS, ' ').toUpperCase(), x);
  }
  let open = [];
  if ((await cols('daily_order_sheet')).length && parts.length) {
    open = await rows(`SELECT JSON_OBJECT('p', CAST(part_name AS CHAR), 'q', CAST(quantity_ordered AS CHAR), 'r', CAST(COALESCE(quantity_received, 0) AS CHAR),
        'd', CAST(order_date AS CHAR), 'b', CAST(brand AS CHAR)) FROM \`daily_order_sheet\` WHERE status = 'pending' AND part_name IN (${parts.map(p => q(p.t)).join(',')}) ORDER BY id ASC;`);
  }
  const out = {};
  for (const p of parts) {
    const k = prKey(p.pn), seen = new Set(), hit = [];
    const cand = k.length >= 4 ? prTwins(k).flatMap(x => byKey.get(x) || []) : (byName.get(p.name.toUpperCase()) || []);
    for (const x of cand) if (!seen.has(iv(x.id))) { seen.add(iv(x.id)); hit.push(x); }
    const one1 = k.length >= 4 || hit.length === 1, racks = [...new Set(hit.map(x => ptrim(String(x.rk ?? ''))).filter(Boolean))];
    const ord = open.filter(o => String(o.p ?? '') === p.t), left = ord.reduce((s, o) => s + Math.max(0, fl(o.q) - fl(o.r)), 0);
    out[p.t] = { name: p.name, pn: p.pn, q: p.q, typed: !p.pn,
      st: hit.length && one1 ? { n: hit.reduce((s, x) => s + iv(x.st), 0), rack: racks.slice(0, 2).join(', '), brand: ptrim(String(hit[0].b ?? '')), ids: hit.map(x => iv(x.id)) } : null,
      many: !one1 && hit.length > 1 ? hit.length : 0,
      ord: ord.length ? { q: left, d: String(ord[ord.length - 1].d ?? ''), b: String(ord[ord.length - 1].b ?? '') } : null };
  }
  // Sam 4 Dec 2026 (inventory, point 2): each part's vendor blocks from the Inventory, view only (vendor, pieces left, purchase
  // discount; no price). Old stock goes out first, then the oldest block.
  const bl = await invBlocks(Object.values(out).flatMap(x => (x.st ? x.st.ids : [])));
  for (const x of Object.values(out)) {
    if (!x.st) continue;
    const got = x.st.ids.map(id => bl[id]).filter(Boolean);
    delete x.st.ids;
    if (got.length) x.st.bl = { old: got.reduce((s, b) => s + (Number(b.old) || 0), 0), blocks: got.flatMap(b => (Array.isArray(b.blocks) ? b.blocks : [])).slice(0, 12) };
  }
  return out;
}
// the Inventory on this server answers only this panel (127.0.0.1); no answer in 2.5 s = the stock without blocks. The same
// parts again within 15 s are not asked again (the page refreshes itself).
const BLK = new Map();
async function invBlocks(ids) {
  const list = [...new Set(ids.filter(n => n > 0))].sort((a, b) => a - b).slice(0, 300);
  if (!list.length) return {};
  const key = list.join(','), hit = BLK.get(key);
  if (hit && Date.now() - hit.at < 15000) return hit.v;
  let v = {};
  try {
    const r = await fetch(`${(env('INV_LOCAL_URL') || 'http://127.0.0.1:3021').replace(/\/+$/, '')}/api/pub/blocks?store=BS&ids=${key}`, { signal: AbortSignal.timeout(2500) });
    if (r.ok) { const j = await r.json(); if (j && j.blocks && typeof j.blocks === 'object') v = j.blocks; }
  } catch (e) { /* the Inventory is not answering now: the stock without blocks */ }
  if (BLK.size > 60) BLK.clear();
  BLK.set(key, { at: Date.now(), v });
  return v;
}
// daily-order-sheet.php: the 8 brands of the order list; daily-order-sheet-access.php: these billing logins add only their own
// brands (Nagaraja, Radhika, Manjula, Showkhath, Thaslim, Yaseen, Nazeen), everyone else every brand
const DOS_BRANDS = ['Hero', 'Honda', 'Bajaj', 'TVS', 'Suzuki', 'Royal Enfield', 'Yamaha', 'KTM'];
const DOS_ONLY = { 9: ['Hero', 'Honda', 'Suzuki', 'Royal Enfield'], 29: ['Hero', 'Honda'], 23: ['Bajaj', 'TVS'], 7: ['Bajaj', 'TVS'], 26: ['Suzuki', 'Royal Enfield'],
  11: ['Suzuki', 'Royal Enfield'], 25: ['Yamaha', 'KTM'] };
const dosBrands = st => (st && Object.hasOwn(DOS_ONLY, String(st.id)) ? DOS_BRANDS.filter(b => DOS_ONLY[st.id].includes(b)) : DOS_BRANDS);
// the order list's brand of the vehicle ("HONDA", "Hero Honda", "ROYAL ENFIELD", "Bajaj Auto", "TVS Motor"), else of the part
function dosBrand(...txt) {
  for (const t of txt) {
    const s = String(t ?? '').toLowerCase().replace(/[^a-z]/g, '');
    if (!s) continue;
    const b = DOS_BRANDS.find(x => s.startsWith(x.toLowerCase().replace(/[^a-z]/g, '')));
    if (b) return b;
    if (s === 're' || s.startsWith('enfield')) return 'Royal Enfield';
    if (s.startsWith('husqvarna')) return 'KTM';
  }
  return '';
}
// Order: the part goes on today's Daily Order Sheet of the billing under its brand (next serial no. of that brand and day, by
// the staff's billing name), as the billing's own + Add does (ajax/add-order-item.php); a part still to come is not added twice
async function orderPart(me, b) {
  const st = await seeing(me);
  if (!(await cols('daily_order_sheet')).length) throw fail(409, 'The billing has no Daily Order Sheet yet: open Daily Order Sheet in the billing once, then try again.');
  const rid = iv(b.id), want = prPart(b.part), qn = Number(b.qty), brand = String(b.brand ?? '');
  if (!(rid > 0) || !want.t) throw fail(400, 'Pick the part.');
  if (!(Number.isInteger(qn) && qn >= 1 && qn <= 999)) throw fail(400, 'Quantity: 1 to 999.');
  if (!DOS_BRANDS.includes(brand)) throw fail(400, 'Pick the brand.');
  if (!dosBrands(st).includes(brand)) throw fail(403, 'You do not have access to this brand');
  const r = await one(`SELECT JSON_OBJECT('products', CAST(products AS CHAR), 'type', CAST(request_type AS CHAR)) FROM \`service_parts_request\` WHERE id = ${rid} LIMIT 1;`);
  if (!r) throw fail(404, 'Request not found.');
  if (String(r.type ?? '') === 'return') throw fail(409, 'A part given back is not ordered.');
  const its = (await cols('service_parts_request_items')).length
    ? (await rows(`SELECT JSON_OBJECT('n', CAST(product_name AS CHAR)) FROM service_parts_request_items WHERE request_id = ${rid};`)).map(x => x.n) : [];
  if (![...prodList(r.products), ...its].some(x => prPart(x).t === want.t)) throw fail(404, 'This part is not in the request.');
  const name = mbCut(want.t, 255), t = now();
  const open = await one(`SELECT JSON_OBJECT('d', CAST(order_date AS CHAR), 'b', CAST(brand AS CHAR)) FROM \`daily_order_sheet\`
      WHERE part_name = ${q(name)} AND status IN ('pending','partial') ORDER BY id DESC LIMIT 1;`);
  if (open) { const d = String(open.d ?? ''); throw fail(409, `${want.name} is already on the ${open.b} order list of ${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}.`); }
  try {
    await mysql(`INSERT INTO \`daily_order_sheet\` (order_date, brand, serial_no, order_placed_by, part_name, quantity_ordered, vendor_name, promise_date, status, created_by)
      SELECT ${q(t.ymd)}, ${q(brand)}, COALESCE(MAX(serial_no), 0) + 1, ${q(st.n)}, ${q(name)}, ${qn}, '', '', 'pending', ${q(st.n)}
      FROM \`daily_order_sheet\` WHERE order_date = ${q(t.ymd)} AND brand = ${q(brand)};`);
  } catch (e) {
    if (/denied/i.test(e.message)) throw fail(409, 'Order is not switched on for the ERP yet: the owner types  bash /root/bs-erp-update.sh order  on the server once.');
    throw e;
  }
  audit(me, 'part ordered', `${name} ×${qn} ${brand} as ${st.n}`);
  return { msg: `${want.name} ×${qn} added to today's ${brand} order list` };
}
/* ---- Add to invoice (Sam 1 Dec 21:26 IST, Saniya: "जैसे ही पुश के नोटिफिकेशन आते हैं वो सारे पार्ट ... इन्वॉइस में ऐड करते जाती है ...
   वहाँ से ओपन इन्वॉइस करके आएगा क्योंकि सेम पार्ट नंबर है तो सेम ऐड होना है इन्वॉइस में भी, तो वहाँ से ट्रैक होना है पूरा") ---- */
// The parts of our stock that a requested part is: by its part number (the twins of the number too), a typed part by its one
// exact name; the one with enough stock first, then the most stock.
async function prProducts(parts) {
  const keys = new Set(), names = new Set();
  for (const p of parts) { const k = prKey(p.pn); if (k.length >= 4) prTwins(k).forEach(x => keys.add(x)); else if (p.name) names.add(p.name.toUpperCase()); }
  const where = [], kl = [...keys].map(q).join(',');
  if (keys.size) where.push(`${PR_NORM('serial_no')} IN (${kl})`, `${PR_NORM('bar_code')} IN (${kl})`);
  if (names.size) where.push(`UPPER(TRIM(name)) IN (${[...names].map(q).join(',')})`);
  const found = where.length ? await rows(`SELECT JSON_OBJECT('id', id, 'n', CAST(name AS CHAR), 'sn', CAST(serial_no AS CHAR), 'bc', CAST(bar_code AS CHAR), 'st', CAST(stock AS CHAR))
      FROM \`cms_products\` WHERE ${where.join(' OR ')} LIMIT 3000;`) : [];
  const out = new Map();
  for (const p of parts) {
    const k = prKey(p.pn), hit = [], seen = new Set();
    for (const x of found) {
      const ok = k.length >= 4 ? prTwins(k).some(t => t === prKey(x.sn) || t === prKey(x.bc)) : ptrim(String(x.n ?? '')).replace(WS, ' ').toUpperCase() === p.name.toUpperCase();
      if (ok && !seen.has(iv(x.id))) { seen.add(iv(x.id)); hit.push({ id: iv(x.id), name: String(x.n ?? ''), st: iv(x.st) }); }
    }
    hit.sort((a, b) => (b.st >= p.q) - (a.st >= p.q) || b.st - a.st || a.id - b.id);
    out.set(p.t, { hit, one: k.length >= 4 || hit.length === 1 });
  }
  return out;
}
// Add to invoice: the request's job card bill opens (made when it has none, as Create Invoice does) and each requested part of
// our stock goes on it with the quantity asked, as the bill's own search adds it (ajax/add_to_invoice.php: the customer type's
// discount, GST, stock down). A part already on that bill is not added again; one out of stock or not in our stock list is told
// back (Order is on the request). The request is attended by this staff; a part added closes the job card's open requests, as
// in the billing. A paid, dealer-credit or locked bill is never changed.
const TO_BILL = new Set();
async function toBill(me, b) {
  const st = await need(me, 'parts'); await prReady();
  const rid = iv(b.id);
  if (!(rid > 0)) throw fail(400, 'Pick the request.');
  const r = await one(`SELECT JSON_OBJECT('jc', job_card_id, 'products', CAST(products AS CHAR), 'type', CAST(request_type AS CHAR), 'st', CAST(status AS CHAR)) FROM \`service_parts_request\` WHERE id = ${rid} LIMIT 1;`);
  if (!r) throw fail(404, 'Request not found.');
  if (String(r.type ?? '') === 'return') throw fail(409, 'A part given back does not go on the bill.');
  prfTables();
  if (db.one('SELECT id FROM prf_req WHERE id = ?', rid)) throw fail(409, 'This request goes part by part: Saniya taps Open invoice, adds each part, then Added.');
  const jid = iv(r.jc);
  if (!(jid > 0)) throw fail(409, 'This request has no job card.');
  if (TO_BILL.has(jid)) throw fail(409, 'The parts of this job card are going on its bill just now. Wait a second.');
  TO_BILL.add(jid);
  try {
    const its = (await cols('service_parts_request_items')).length
      ? (await rows(`SELECT JSON_OBJECT('n', CAST(product_name AS CHAR)) FROM service_parts_request_items WHERE request_id = ${rid} ORDER BY id;`)).map(x => x.n) : [];
    const parts = [], seen = new Set();
    for (const x of [...prodList(r.products), ...its]) { const p = prPart(x); if (p.t && !seen.has(p.t)) { seen.add(p.t); parts.push(p); } }
    if (!parts.length) throw fail(409, 'This request has no parts.');
    // the job card's bill: its latest, else a new one
    const c = await createJc(me, jid);
    const inv = await invRow(c.id), no = String(inv.invoice_no ?? '') || '#' + c.id;
    if (String(inv.payment_status ?? '') === 'PAID') throw fail(409, `The bill of job card #${jid} (${no}) is paid: a part cannot go on it now.`);
    if (String(inv.payment_status ?? '') === 'CREDIT') throw fail(409, `The bill of job card #${jid} (${no}) is on dealer credit: it cannot be changed.`);
    if (iv(inv.is_locked ?? 0) !== 0) throw fail(409, `The bill of job card #${jid} (${no}) is locked: the owner or the manager unlocks it first.`);
    // attended by this staff (as Attend does), when nobody did yet
    if (['pending', 'missed'].includes(String(r.st ?? ''))) {
      await mysql(`UPDATE \`service_parts_request\` SET status='seen', attended_at=${q(now().ymdHis)}, attended_by=${q(st.n)} WHERE id=${rid} AND status IN ('pending','missed');`);
    }
    const P = await prProducts(parts);
    const onBill = new Map((await rows(`SELECT JSON_OBJECT('id', id, 'p', CAST(product_id AS CHAR), 'q', CAST(qty AS CHAR)) FROM invoice_items WHERE invoice_id = ${c.id};`))
      .filter(x => /^\s*\d+\s*$/.test(String(x.p ?? ''))).map(x => [iv(x.p), { item: iv(x.id), q: iv(x.q) }]));
    const res = [];
    for (const p of parts) {
      const m = P.get(p.t) || { hit: [], one: false }, base = { part: p.t, name: p.name, pn: p.pn, asked: p.q };
      const there = m.hit.find(x => onBill.has(x.id));
      if (there) { res.push({ ...base, st: 'on', n: onBill.get(there.id).q }); continue; }
      if (!m.hit.length) { res.push({ ...base, st: p.pn ? 'none' : 'typed', n: 0 }); continue; }
      if (!m.one) { res.push({ ...base, st: 'many', n: 0 }); continue; }
      const x = m.hit[0];
      if (x.st <= 0) { res.push({ ...base, st: 'out', n: 0 }); continue; }
      try {
        await addItem(me, c.id, x.id, false);
        let n = 1;
        const want = Math.min(p.q, x.st);
        if (want > 1) {
          const item = iv(cells(await mysql(`SELECT id FROM invoice_items WHERE invoice_id=${c.id} AND product_id=${x.id} ORDER BY id LIMIT 1;`))[0]);
          if (item > 0) { try { await setQty(me, c.id, item, want); n = want; } catch (e) { console.error('bill: quantity of', p.t, e.message); } }
        }
        onBill.set(x.id, { item: 0, q: n });
        res.push({ ...base, st: n < p.q ? 'short' : 'added', n, stock: x.st });
      } catch (e) { res.push({ ...base, st: 'fail', n: 0, msg: String(e.message).slice(0, 160) }); }
    }
    const added = res.filter(x => x.st === 'added' || x.st === 'short');
    audit(me, 'parts request to bill', `request ${rid} -> ${no}: ${added.map(x => `${x.name} x${x.n}`).join(', ') || 'nothing added'} as ${st.n}`);
    soon();
    return { bill: { id: c.id, no, made: !c.existing }, parts: res, added: added.length };
  } finally { TO_BILL.delete(jid); }
}
// Which requested parts are on their job card's bill (the bill's items, by the same part number or the typed name), for the
// page: { request id: { part text: qty on the bill } }
async function prOnBill(list) {
  const want = list.filter(r => r.bill && r.type !== 'return');
  if (!want.length) return {};
  const ids = [...new Set(want.map(r => r.bill.id))];
  const items = await rows(`SELECT JSON_OBJECT('b', CAST(ii.invoice_id AS CHAR), 'q', CAST(ii.qty AS CHAR), 'n', CAST(COALESCE(NULLIF(TRIM(ii.name), ''), p.name) AS CHAR),
      'sn', CAST(p.serial_no AS CHAR), 'bc', CAST(p.bar_code AS CHAR)) FROM invoice_items ii LEFT JOIN cms_products p ON p.id = ii.product_id WHERE ii.invoice_id IN (${ids.join(',')});`);
  const out = {};
  for (const r of want) {
    const mine = items.filter(x => iv(x.b) === r.bill.id), o = {};
    for (const t of [...r.pk, ...r.items.map(x => x.k)]) {
      const p = prPart(t), k = prKey(p.pn);
      const hit = mine.filter(x => (k.length >= 4 ? prTwins(k).some(y => y === prKey(x.sn) || y === prKey(x.bc))
        : ptrim(String(x.n ?? '')).replace(WS, ' ').toUpperCase() === p.name.toUpperCase()));
      if (hit.length) o[p.t] = hit.reduce((s, x) => s + iv(x.q), 0);
    }
    out[r.id] = o;
  }
  return out;
}
const MISSED = `UPDATE \`service_parts_request\`
    SET is_missed=1, missed_at=NOW(), status='missed'
    WHERE status IN ('pending','seen') AND is_missed=0
    AND TIMESTAMPDIFF(MINUTE, pushed_at, NOW()) >= 15;`;
// the page: today's requests (pending, in progress, done) and the overdue ones of a date, the overdue dates, who handles them
async function requests(me, missedDate, hq) {
  const st = await seeing(me), t = now(), w = prfMe(me, st.id ? st : null);
  const md = /^\d{4}-\d{2}-\d{2}$/.test(String(missedDate ?? '')) ? String(missedDate) : t.ymd;
  // the parts request flow (Sam 2 Dec): its open requests and today's; the older requests as before
  prfTables();
  const start = prfStart();
  let F = { reqs: new Map(), items: new Map() };
  try { await prfSync(false); await prfObserve(false); F = prfLoad(t.ymd); } catch (e) { console.error('bill: parts request flow', e.message); }
  const fids = [...F.reqs.keys()], T = prfMs(t.ymdHis), OLDQ = `(spr.pushed_at < ${q(start)} OR spr.request_type = 'return')`;
  const list = await rows(`SELECT JSON_OBJECT('id', spr.id, 'jc', spr.job_card_id, 'bike', CAST(spr.bike_number AS CHAR), 'products', CAST(spr.products AS CHAR), 'st', CAST(spr.status AS CHAR),
        'at', CAST(spr.pushed_at AS CHAR), 'type', CAST(spr.request_type AS CHAR), 'missed', spr.is_missed, 'missedAt', CAST(spr.missed_at AS CHAR),
        'by', CAST(spr.attended_by AS CHAR), 'atd', CAST(spr.attended_at AS CHAR), 'make', CAST(jc.make AS CHAR), 'model', CAST(jc.model AS CHAR),
        'plate', CAST(jc.vehicle_number AS CHAR), 'cust', CAST(jc.name AS CHAR), 'ph', CAST(jc.phone AS CHAR), 'bay', CAST(jc.bay_id AS CHAR), 'bayName', CAST(b.name AS CHAR))
        FROM \`service_parts_request\` spr
        LEFT JOIN \`job_card\` jc ON jc.id = spr.job_card_id
        LEFT JOIN \`bay\` b ON b.id = jc.bay_id
        WHERE (${OLDQ} AND (
            (spr.status IN ('pending','seen','done') AND DATE(spr.pushed_at) = ${q(t.ymd)})
            OR
            (spr.status = 'missed' AND DATE(spr.missed_at) = ${q(md)})
        ))${fids.length ? ` OR spr.id IN (${fids.join(',')})` : ''}
        ORDER BY CASE spr.status WHEN 'pending' THEN 1 WHEN 'seen' THEN 2 WHEN 'missed' THEN 3 ELSE 4 END, spr.pushed_at DESC;`);
  const ids = list.map(r => iv(r.id)).filter(n => n > 0), jcs = [...new Set(list.map(r => iv(r.jc)).filter(n => n > 0))];
  const items = ids.length && (await cols('service_parts_request_items')).length
    ? await rows(`SELECT ${J(['id', 'request_id', 'product_name', 'item_status', 'arranging_label', 'arranging_until'])} FROM service_parts_request_items WHERE request_id IN (${ids.join(',')}) ORDER BY id ASC;`) : [];
  const bills = jcs.length ? await rows(`SELECT JSON_OBJECT('jc', CAST(job_card_id AS CHAR), 'id', id, 'no', CAST(invoice_no AS CHAR), 'st', CAST(payment_status AS CHAR))
      FROM invoice WHERE id IN (SELECT MAX(id) FROM invoice WHERE job_card_id IN (${jcs.join(',')}) GROUP BY job_card_id);`) : [];
  const billOf = new Map(bills.map(b => [iv(b.jc), b]));
  // the overdue dates: grouped in an inner select exactly as the billing's PHP does it (the live MySQL refuses a CAST of the
  // grouped DATE() in the same select: ONLY_FULL_GROUP_BY, ERROR 1055, 29 Nov)
  const md2 = await rows(`SELECT JSON_OBJECT('d', CAST(md.missed_date AS CHAR), 'n', md.cnt) FROM (SELECT DATE(missed_at) as missed_date, COUNT(*) as cnt FROM service_parts_request WHERE status='missed' AND missed_at IS NOT NULL AND ${OLDQ.replace(/spr\./g, '')} GROUP BY DATE(missed_at)) AS md ORDER BY md.missed_date DESC LIMIT 30;`);
  const str = v => String(v ?? '');
  // History (Sam 7 Dec): every request pushed on the day asked, in any state (also the old ones marked done), only when a day is asked.
  // Sam 18 Dec 3:58 PM IST: also a search by the vehicle (number, job card, customer, mobile or a part), over every day, and each
  // request's job card bill with its parts on it, so Saniya or Sajiya open the bill again and add or take a part off.
  let hist = null, hs = String(hq ?? '').replace(WS, ' ').trim().slice(0, 40);
  const hk = hs.toUpperCase().replace(/[^A-Z0-9]/g, ''), hn = hs.toUpperCase().replace(/[^A-Z ]/g, '').trim();
  if (hk.length < 2) hs = '';
  if (hs || /^\d{4}-\d{2}-\d{2}$/.test(String(missedDate ?? ''))) {
    const PL = "REPLACE(REPLACE(REPLACE(UPPER(COALESCE(NULLIF(jc.vehicle_number, ''), spr.bike_number, '')), ' ', ''), '-', ''), '_', '')";
    const W = hs ? '(' + [`${PL} LIKE ${q('%' + hk + '%')}`, ...(/^\d{1,9}$/.test(hk) ? [`spr.job_card_id = ${iv(hk)}`] : []),
        ...(/^\d{4,}$/.test(hk) ? [`jc.phone LIKE ${q('%' + hk + '%')}`] : []), ...(hn.length >= 3 ? [`UPPER(jc.name) LIKE ${q('%' + hn + '%')}`, `UPPER(spr.products) LIKE ${q('%' + hn + '%')}`] : [])].join(' OR ') + ')'
      : `spr.pushed_at >= ${q(md + ' 00:00:00')} AND spr.pushed_at <= ${q(md + ' 23:59:59')}`;
    const H = await rows(`SELECT JSON_OBJECT('id', spr.id, 'jc', spr.job_card_id, 'bike', CAST(spr.bike_number AS CHAR), 'products', CAST(spr.products AS CHAR), 'st', CAST(spr.status AS CHAR),
        'at', CAST(spr.pushed_at AS CHAR), 'type', CAST(spr.request_type AS CHAR), 'missed', spr.is_missed, 'by', CAST(spr.attended_by AS CHAR), 'atd', CAST(spr.attended_at AS CHAR),
        'make', CAST(jc.make AS CHAR), 'model', CAST(jc.model AS CHAR), 'plate', CAST(jc.vehicle_number AS CHAR), 'cust', CAST(jc.name AS CHAR))
        FROM \`service_parts_request\` spr LEFT JOIN \`job_card\` jc ON jc.id = spr.job_card_id
        WHERE ${W} ORDER BY spr.pushed_at DESC LIMIT ${hs ? 150 : 500};`);
    const cl = new Map(), fr = new Map(), hid = H.map(r => iv(r.id)).filter(n => n > 0);
    if (hid.length) {
      for (const c of db.all(`SELECT * FROM spr_closed WHERE id IN (${hid.join(',')})`)) cl.set(c.id, c);
      for (const r of db.all(`SELECT id, done_at, cl_at, cl_by FROM prf_req WHERE id IN (${hid.join(',')})`)) fr.set(r.id, r);
    }
    const hj = [...new Set(H.map(r => iv(r.jc)).filter(n => n > 0))];
    const hb = new Map((hj.length ? await rows(`SELECT JSON_OBJECT('jc', CAST(job_card_id AS CHAR), 'id', id, 'no', CAST(invoice_no AS CHAR), 'st', CAST(payment_status AS CHAR))
      FROM invoice WHERE id IN (SELECT MAX(id) FROM invoice WHERE job_card_id IN (${hj.join(',')}) GROUP BY job_card_id);`) : []).map(b => [iv(b.jc), b]));
    const hi = hid.length && (await cols('service_parts_request_items')).length
      ? await rows(`SELECT ${J(['id', 'request_id', 'product_name', 'item_status'])} FROM service_parts_request_items WHERE request_id IN (${hid.join(',')}) ORDER BY id ASC;`) : [];
    hist = H.map(r => {
      const id = iv(r.id), c = cl.get(id), f = fr.get(id), b = hb.get(iv(r.jc)), parts = prodList(r.products);
      const its = hi.filter(x => iv(x.request_id) === id).map(x => ({ name: str(x.product_name), k: prPart(x.product_name).t, st: str(x.item_status) }));
      return { id, jc: iv(r.jc), plate: str(r.plate) || str(r.bike), make: str(r.make), model: str(r.model), cust: str(r.cust), parts, pk: parts.map(x => prPart(x).t), items: its,
        type: str(r.type) || 'request', st: str(r.st), at: str(r.at), missed: iv(r.missed) === 1, by: str(r.by), atd: str(r.atd), done: f && f.done_at && !f.cl_at ? String(f.done_at) : '',
        bill: b ? { id: iv(b.id), no: str(b.no) || '#' + iv(b.id), st: str(b.st) } : null,
        closed: c ? { at: c.at, by: c.by, was: c.was } : f && f.cl_at && str(r.st) !== 'done' ? { at: String(f.cl_at), by: String(f.cl_by || ''), was: '' } : null };   // already Done in the old panel: stays Done
    });
    try { const ob = await prOnBill(hist); for (const r of hist) r.onBill = ob[r.id] || {}; } catch (e) { console.error('bill: history parts on the bill', e.message); }
  }
  // the owner: how many requests of the days before are still open (Mark old requests done)
  let old = null;
  if (w.owner) {
    const d0 = q(t.ymd + ' 00:00:00');
    old = { billing: iv(cells(await mysql(`SELECT COUNT(*) FROM \`service_parts_request\` WHERE status IN ('pending','seen','missed') AND pushed_at < ${d0};`))[0]),
      flow: Number((db.one('SELECT COUNT(*) AS n FROM prf_req WHERE done_at IS NULL AND gone = 0 AND pushed < ?', t.ymd + ' 00:00:00') || {}).n) || 0 };
  }
  // each requested part's stock and what is on order (a problem there leaves the requests as they are)
  const asks = list.filter(r => str(r.type) !== 'return'), askIds = new Set(asks.map(r => iv(r.id)));
  let ps = {}, psErr = '';
  try { ps = await prStock([...asks.flatMap(r => prodList(r.products)), ...items.filter(x => askIds.has(iv(x.request_id))).map(x => str(x.product_name))]); }
  catch (e) { psErr = e.message; console.error('bill: stock of the requested parts', e.message); }
  const out = {
    now: t.ymdHis, today: t.ymd, dow: t.dow, md, hist, hq: hs, old, me: { name: st.n, role: st.r }, act: can(st, 'parts'), manager: can(st, 'assign'), owner: st.r === 'owner',
    assigned: await assignedToday(st, t), ps, psErr, order: { on: (await cols('daily_order_sheet')).length > 0, brands: dosBrands(st) },
    list: list.map(r => {
      const its = items.filter(x => iv(x.request_id) === iv(r.id)), done = its.filter(x => ['in_stock', 'arranged'].includes(String(x.item_status ?? ''))).length;
      const b = billOf.get(iv(r.jc));
      const fr = F.reqs.get(iv(r.id));
      return { id: iv(r.id), jc: iv(r.jc), bike: str(r.bike), plate: str(r.plate) || str(r.bike), make: str(r.make), model: str(r.model), cust: str(r.cust), ph: str(r.ph), brand: dosBrand(r.make),
        f: fr ? prfView(fr, F.items.get(fr.id) || [], T) : null,
        bay: str(r.bayName) || str(r.bay), st: str(r.st), type: str(r.type) || 'request', at: str(r.at), missed: iv(r.missed) === 1, missedAt: str(r.missedAt), by: str(r.by), atd: str(r.atd),
        parts: prodList(r.products), pk: prodList(r.products).map(x => prPart(x).t),
        items: its.map(x => ({ id: iv(x.id), name: str(x.product_name), k: prPart(x.product_name).t, st: str(x.item_status), label: str(x.arranging_label), until: str(x.arranging_until) })),
        total: its.length, resolved: done, allDone: its.length > 0 && done === its.length, bill: b ? { id: iv(b.id), no: str(b.no) || '#' + iv(b.id), st: str(b.st) } : null };
    }),
    missedDates: md2.map(x => ({ d: str(x.d), n: iv(x.n) })),
    flow: { start, me: { name: w.name, ctr: w.ctr, sup: w.sup, san: w.san, owner: w.owner, mgr: w.mgr }, ctrs: PRF_CTR.map(c => ({ n: c.n, lab: c.lab, who: c.who })), nf: PRF_NF },
  };
  // each requested part on its job card's bill, so the page tracks it (a problem there leaves the requests as they are)
  try { const ob = await prOnBill(out.list); for (const r of out.list) r.onBill = ob[r.id] || {}; }
  catch (e) { console.error('bill: requested parts on the bill', e.message); }
  if (out.manager) {
    out.staff = (await rows(`SELECT JSON_OBJECT('id', id, 'n', CAST(full_name AS CHAR)) FROM system_users WHERE status='active' AND role='inventory_staff' ORDER BY full_name ASC;`)).map(x => ({ id: iv(x.id), name: str(x.n) }));
    out.upcoming = (await cols('notification_assignments')).length ? (await rows(`SELECT JSON_OBJECT('id', na.id, 'sid', na.staff_id, 'd', CAST(na.assign_date AS CHAR), 'n', CAST(su.full_name AS CHAR))
        FROM notification_assignments na JOIN system_users su ON su.id=na.staff_id WHERE na.assign_date>=CURDATE() ORDER BY na.assign_date ASC;`)).map(x => ({ id: iv(x.id), sid: iv(x.sid), date: str(x.d), name: str(x.n) })) : [];
    const wk = (await cols('notification_weekly')).length ? await rows(`SELECT JSON_OBJECT('day', CAST(nw.day_of_week AS CHAR), 'sid', nw.staff_id, 'n', CAST(su.full_name AS CHAR))
        FROM notification_weekly nw JOIN system_users su ON su.id=nw.staff_id;`) : [];
    out.weekly = Object.fromEntries(WEEK.map(d => { const x = wk.find(w => String(w.day) === d); return [d, x ? { sid: iv(x.sid), name: str(x.n) } : null]; }));
  }
  return out;
}
const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const idList = v => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(',')).map(x => iv(x)).filter(n => n > 0))].slice(0, 100);
// Attend: one push or several (seen, by whom, when); being overdue never stops it
async function attend(me, ids) {
  const st = await need(me, 'parts'); await prReady();
  const L = idList(ids);
  if (!L.length) throw fail(400, 'No items selected');
  const t = now();
  await mysql(`UPDATE \`service_parts_request\` SET status='seen', attended_at=${q(t.ymdHis)}, attended_by=${q(st.n)} WHERE id IN (${L.join(',')});`);
  audit(me, 'parts request attended', L.join(',') + ' as ' + st.n);
  return {};
}
// Mark done: only when every part of the push is In stock or Arranged
// Sam 7 Dec 23:27 IST: the old requests (pushed before today) still open are marked done, not deleted, so they stop showing and
// reminding; the history stays (History, by day). Each billing row's earlier status is kept in spr_closed (to put back by hand).
async function closeOld(d0, by, me) {
  prfTables();
  const t = now();
  const L = await rows(`SELECT JSON_OBJECT('id', id, 'st', CAST(status AS CHAR)) FROM \`service_parts_request\` WHERE status IN ('pending','seen','missed') AND pushed_at < ${q(d0)} LIMIT 20000;`);
  const ids = L.map(r => iv(r.id)).filter(n => n > 0);
  db.tx(() => { for (const r of L) if (iv(r.id) > 0) db.run('INSERT OR IGNORE INTO spr_closed (id, was, at, by) VALUES (?,?,?,?)', iv(r.id), String(r.st ?? ''), t.ymdHis, by); });
  for (let i = 0; i < ids.length; i += 500)
    await mysql(`UPDATE \`service_parts_request\` SET status='done' WHERE id IN (${ids.slice(i, i + 500).join(',')}) AND status IN ('pending','seen','missed');`);
  const f = db.run('UPDATE prf_req SET done_at = ?, cl_at = ?, cl_by = ? WHERE done_at IS NULL AND gone = 0 AND pushed < ?', t.ymdHis, t.ymdHis, by, d0).changes;
  if (me || ids.length || f) audit(me, 'old parts requests marked done', `${ids.length} in the old panel, ${f} in the parts flow (pushed before ${d0.slice(0, 16)}) as ${by}`);
  return { n: ids.length, f };
}
async function oldDone(me) {
  const st = await seeing(me);
  if (!prfMe(me, st.id ? st : null).owner) throw fail(403, 'Only the owner can mark the old requests done.');
  const { n: k, f } = await closeOld(now().ymd + ' 00:00:00', st.n, me), n = k + f;
  return { msg: n ? `Done: ${k} old request${k === 1 ? '' : 's'} in the old panel and ${f} in the parts flow. Nothing deleted: History shows them.` : 'No old request was open.' };
}
// Sam 8 Dec 9:37 PM IST: the new system starts on 9 Dec, so every Service notification (parts request) that came before it is
// marked done once, by itself (nothing deleted: History keeps them; each billing row's earlier status is kept in spr_closed).
// Until midnight it runs every 10 minutes (a late push is closed too); the first run after midnight is the last.
const NEW_FROM = '2026-12-09 00:00:00';
// Sam 16 Dec 10:47 AM IST: everyone works in the new flow now (Saniya adds any part on the invoice and taps Done), so every request
// still open when this update first runs is marked done once, by itself, and the red alerts go (nothing deleted: History keeps them).
// The time of that first run is kept, so a restart later closes no new push.
const OLD16 = 'spr_old_16dec', OLD16_BY = 'All old requests (16 Dec)';
let OLD_RUN = false;
async function oldDoneAuto() {
  const a = db.setting('spr_old_9dec', '') === 'done', b = db.setting(OLD16, '') === 'done';
  if (OLD_RUN || !isOn() || (a && b)) return;
  OLD_RUN = true;
  try {
    if (!(await cols('service_parts_request')).length) return;
    await sqlMode();
    const t = now();
    if (!a) {
      await closeOld(NEW_FROM, 'Before the new system (9 Dec)', null);
      if (t.ymdHis >= NEW_FROM) db.setSetting('spr_old_9dec', 'done');
    }
    if (!b) {
      let cut = db.setting(OLD16, '');
      if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(cut)) { cut = t.ymdHis; db.setSetting(OLD16, cut); }
      const { n, f } = await closeOld(cut, OLD16_BY, null);
      db.setSetting(OLD16, 'done');
      console.log(`bill: every parts request open before ${cut} marked done (${n} in the old panel, ${f} in the flow)`);
    }
  } catch (e) { console.error('bill: old parts requests close', e.message); } finally { OLD_RUN = false; }
}
async function markDone(me, id) {
  await need(me, 'parts'); await prReady();
  const rid = iv(id);
  const [total, resolved] = cells(await mysql(`SELECT
            COUNT(*),
            SUM(CASE WHEN item_status IN ('in_stock','arranged') THEN 1 ELSE 0 END)
            FROM service_parts_request_items WHERE request_id=${rid};`)).map(x => iv(x));
  if (total === 0 || resolved < total) throw fail(409, `Not all parts are resolved yet (${resolved}/${total})`);
  await mysql(`UPDATE \`service_parts_request\` SET status='done' WHERE id=${rid};`);
  return {};
}
// a returned part (request_type return): approved = done, by whom, when
async function approveReturn(me, id) {
  const st = await need(me, 'parts'); await prReady();
  await mysql(`UPDATE \`service_parts_request\` SET status='done', attended_at=${q(now().ymdHis)}, attended_by=${q(st.n)} WHERE id=${iv(id)};`);
  audit(me, 'parts return approved', String(iv(id)) + ' as ' + st.n);
  return {};
}
// the owner only: a request and its part rows go
async function delRequest(me, id) {
  const st = await need(me, 'owner'); await prReady();
  const rid = iv(id);
  if (!(rid > 0)) throw fail(400, 'Missing id');
  const w = [];
  if ((await cols('service_parts_request_items')).length) w.push(`DELETE FROM service_parts_request_items WHERE request_id=${rid};`);
  w.push(`DELETE FROM service_parts_request WHERE id=${rid};`);
  await mysql(w.join('\n'));
  audit(me, 'parts request deleted', String(rid) + ' as ' + st.n);
  return {};
}
// a job card's every push (get_history)
async function prHistory(me, jcId) {
  await seeing(me);
  const jid = iv(jcId);
  if (!jid) throw fail(400, 'Missing job_card_id');
  const h = await rows(`SELECT ${J(['id', 'products', 'status', 'request_type', 'pushed_at', 'attended_by', 'attended_at', 'is_missed', 'missed_at'])}
                                      FROM service_parts_request WHERE job_card_id=${jid} ORDER BY pushed_at DESC;`);
  return { list: h.map(x => ({ id: iv(x.id), parts: prodList(x.products), st: String(x.status ?? ''), type: String(x.request_type ?? '') || 'request', at: String(x.pushed_at ?? ''),
    by: String(x.attended_by ?? ''), atd: String(x.attended_at ?? ''), missed: iv(x.is_missed) === 1, missedAt: String(x.missed_at ?? '') })) };
}
// the owner / manager: who handles the requests on a date, or on every week's day
async function assign(me, b) {
  const st = await need(me, 'assign'); await prReady();
  if (!(await cols('notification_assignments')).length) throw fail(409, 'The billing has no request schedule yet: open Service Notifications in the billing once.');
  const sid = iv(b.staff_id), d = String(b.date ?? '');
  if (!(sid > 0)) throw fail(400, 'Pick the staff.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw fail(400, 'Pick the date.');
  await mysql(`INSERT INTO notification_assignments (staff_id, assign_date, assigned_by) VALUES (${sid}, ${q(d)}, ${st.id}) ON DUPLICATE KEY UPDATE assigned_by=${st.id}, created_at=NOW();`);
  audit(me, 'parts requests: staff for a date', `${sid} ${d}`);
  return {};
}
async function unassign(me, id) {
  await need(me, 'assign'); await prReady();
  await mysql(`DELETE FROM notification_assignments WHERE id=${iv(id)};`);
  return {};
}
async function weekly(me, b) {
  const st = await need(me, 'assign'); await prReady();
  if (!(await cols('notification_weekly')).length) throw fail(409, 'The billing has no request schedule yet: open Service Notifications in the billing once.');
  const w = [];
  for (const day of WEEK) {
    const key = 'week_' + day.toLowerCase();
    if (!Object.hasOwn(b, key)) continue;
    const sid = iv(b[key]);
    w.push(sid > 0 ? `INSERT INTO notification_weekly (staff_id, day_of_week, assigned_by) VALUES (${sid}, '${day}', ${st.id}) ON DUPLICATE KEY UPDATE staff_id=${sid}, assigned_by=${st.id}, updated_at=NOW();`
      : `DELETE FROM notification_weekly WHERE day_of_week='${day}';`);
  }
  if (w.length) await mysql(w.join('\n'));
  audit(me, 'parts requests: weekly staff', '');
  return {};
}
// a part of the request on the bill page: Checking (the clock waits for a part added to the bill), In stock, Arranging
// (2 hours to 3 days), Arranged. The part must belong to this bill's job card.
const ARRANGING = { 2: '2 hours', 3: '3 hours', 8: '8 hours', 24: '1 day', 48: '2 days', 72: '3 days' };
async function itemAct(me, id, b) {
  await need(me, 'parts');
  if (!(await cols('service_parts_request')).length) throw fail(409, 'The billing has no parts requests yet.');
  const inv = await invRow(id), jb = jcOf(inv), item = iv(b.item_id);
  if (!(jb > 0)) throw fail(409, 'This bill has no job card.');
  const ic = await cols('service_parts_request_items');
  if (!ic.includes('resolved_at')) throw fail(409, 'The billing\'s parts list is older: open a job card bill in the billing once, then try again.');
  const owner = iv(cells(await mysql(`SELECT spr.job_card_id FROM service_parts_request_items spri JOIN service_parts_request spr ON spr.id = spri.request_id WHERE spri.id=${item} LIMIT 1;`))[0]);
  if (!(item > 0) || owner !== jb) throw fail(404, 'Item not found');
  const t = now(), what = String(b.what ?? '');
  if (what === 'check') await mysql(`UPDATE service_parts_request_items SET item_status='checking', checking_started_at=NULL WHERE id=${item};`);
  else if (what === 'in_stock') await mysql(`UPDATE service_parts_request_items SET item_status='in_stock', resolved_at=${q(t.ymdHis)} WHERE id=${item};`);
  else if (what === 'arranged') await mysql(`UPDATE service_parts_request_items SET item_status='arranged', resolved_at=${q(t.ymdHis)} WHERE id=${item};`);
  else if (what === 'arranging') {
    const h = iv(b.hours);
    if (!Object.hasOwn(ARRANGING, h)) throw fail(400, 'Invalid duration');
    await mysql(`UPDATE service_parts_request_items
        SET item_status='arranging', arranging_until=DATE_ADD(NOW(), INTERVAL ${h} HOUR), arranging_label='${ARRANGING[h]}'
        WHERE id=${item};`);
  } else throw fail(400, 'Unknown action');
  return {};
}

/* ============================== the parts request flow (Sam 2 Dec 12:40 IST; Figma "Parts request flow (2 Dec)" OK 13:36 IST) ============================== */
// Prasad and Sameer push a job card's parts from Find Part. Every counter and Saniya see the push; only the counter of the
// bike's brand works on it (and the owner). From the push the counter has 15 minutes (Attend does not stop them) to put each
// part in stock to Saniya, who puts it on the job card's bill, and to send the rest to Nagaraj (the supervisor).
// Nagaraj has 30 minutes for a part: Arranged (brought to the counter, whose 15 minutes to add it start then) or Not found (it
// goes on the Daily Order Sheet and closes). The request stays Pending until every part is on the bill or not found. The owner
// sees it all, on time and late, person-wise (Parts overview). The flow keeps its own record in the ERP (prf_req, prf_item):
// the billing's own pages change a request's status by themselves (any part added marks the job card's open requests done, 15
// minutes marks them missed). Only the requests pushed after this update follow the flow; older ones stay as they were.
// Sam 10 Dec 11:33 IST (the old system: the bill page's "Parts Requested" box, the billing person added the real part): the pushed
// part never goes on the bill by itself. Saniya opens the job card's invoice (Open invoice), adds the real part there (the same OEM
// part or a suitable one of our stock: the bill's own search), then taps Added and picks the bill's line that is it; Not in stock
// (no OEM and no suitable part) sends it to Nagaraj from her. The invoice shows the job card's requests on top (prfJc).
const PRF_CTR = [
  { n: 1, brands: ['Hero', 'Honda'], lab: 'Hero/Honda', who: ['Raghu', 'Anand'], keys: ['raghu', 'anand'] },
  { n: 2, brands: ['Bajaj', 'TVS'], lab: 'Bajaj/TVS', who: ['Shoukat Ali', 'Manjula'], keys: ['shoukat', 'shoukatali', 'showkhath', 'manjula', 'majula'] },
  { n: 3, brands: ['Suzuki', 'Royal Enfield'], lab: 'Suzuki/RE', who: ['Taslim', 'Yaseen Khatib'], keys: ['taslim', 'thaslim', 'yaseenkhatib', 'khatib'] },
  { n: 4, brands: ['Yamaha', 'KTM'], lab: 'Yamaha/KTM', who: ['Nazneen', 'Nagaraj'], keys: ['nazneen', 'nazeen', 'nagaraj', 'nagaraja'] }];
const PRF_SUP = ['nagaraj', 'nagaraja'];
// Sam 4 Dec (workflow plan, Flow 4): only Saniya puts the parts on the bill (5 minutes from the counter's Send to Saniya)
const PRF_SAN = ['saniya', 'sania', 'saniyabanu'];
// the counter staff (the front door's COUNTER_STAFF and their billing names, and the shared Counter logins): their New invoice
// is only the counter bill (Sam 8 Dec 10:12 IST); Saniya, the owners and the managers are never counter staff
const CTR_STAFF = ['shoukat', 'shoukatali', 'showkhath', 'radhika', 'manjula', 'majula', 'taslim', 'thaslim', 'yaseenkhatib', 'khatib', 'nazneen', 'nazeen', 'raghu', 'anand'];
function ctrStaff(me, st) {
  if (!me || ['owner', 'accountant', 'manager', 'service'].includes(me.role) || (!!st && ['owner', 'manager'].includes(st.r))) return false;
  const ks = [...prfKeys(me.name), ...prfKeys(st && st.n)];
  if (ks.some(k => PRF_SAN.includes(k))) return false;
  return ks.some(k => CTR_STAFF.includes(k)) || /^counter\s*\d/i.test(String(me.name || '').trim());
}
const PRF_NF = ['Supplier does not have it', 'Wrong part number', 'Discontinued', 'Other'];
const PRF_M = 60000;
const prfCtrOf = brand => (PRF_CTR.find(c => c.brands.includes(brand)) || { n: 0 }).n;
const prfCtr = n => PRF_CTR.find(c => c.n === n) || null;
const prfKeys = s => { const w = String(s || '').trim(); return [nk(w), nk(w.split(/\s+/)[0])].filter(k => k.length >= 3); };
// who a login is in the flow: its counter (by the ERP name or the billing name), Nagaraj (the supervisor), the owner
function prfMe(me, st) {
  const ks = [...prfKeys(me && me.name), ...prfKeys(st && st.n)], c = PRF_CTR.find(x => x.keys.some(k => ks.includes(k)));
  return { name: String((me && me.name) || (st && st.n) || 'Staff').slice(0, 60), ctr: c ? c.n : 0, sup: ks.some(k => PRF_SUP.includes(k)),
    san: ks.some(k => PRF_SAN.includes(k)), owner: (!!me && me.role === 'owner') || (!!st && st.r === 'owner'),
    mgr: !!me && me.role === 'service' };   // Sultan (Sam 4 Dec): sees the requests and their timers, does none of the steps
}
const prfFlow = w => !!(w.ctr || w.sup || w.san || w.owner || w.mgr);
// Sam 19 Dec 2026 1:44 PM IST ("प्रसाद का ... मैन्युअली टाइप करने का, वो ऑप्शन ड्रॉप डाउन में बनाना है ... सानिया न्यू कैटेगरी क्रिएट कर
// सकती है, जैसे कि ऑयल, वेस्ट"): Prasad's typed part is picked from a list (Oil, Cotton waste...) that Saniya keeps, with the manager
// and the owners: the setting pp_items, on the Parts requests page. The Service floor reads it from this panel's database
// (06-floor-manager server/wf.js ppItems).
const PP_MAX = 200;
const ppClean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 60);
function ppItems() {
  try { const v = JSON.parse(String(db.setting('pp_items', '[]') || '[]')); return Array.isArray(v) ? v.map(ppClean).filter(Boolean).slice(0, PP_MAX) : []; } catch { return []; }
}
const ppCan = (me, st) => !!me && (me.role === 'owner' || me.role === 'manager' || !!me.bills || prfMe(me, st).san);
async function ppList(me) { const st = await staffOf(me); return { items: ppItems(), edit: ppCan(me, st) }; }
async function ppSave(me, b) {
  const st = await staffOf(me);
  if (!ppCan(me, st)) throw fail(403, 'Saniya, the manager and the owners keep this list.');
  let items = ppItems();
  const add = ppClean(b && b.add), del = ppClean(b && b.del), same = x => y => y.toLowerCase() === x.toLowerCase();
  if (add) {
    if (add.length < 2) throw fail(400, 'Type the name, 2 letters or more.');
    if (items.some(same(add))) throw fail(409, `${add} is in the list already.`);
    if (items.length >= PP_MAX) throw fail(400, `The list has ${PP_MAX} names: take one out first.`);
    items = [...items, add].sort((x, y) => x.localeCompare(y));
  } else if (del) {
    if (!items.some(same(del))) throw fail(404, `${del} is not in the list.`);
    items = items.filter(y => !same(del)(y));
  } else throw fail(400, 'Type a name to add.');
  db.setSetting('pp_items', JSON.stringify(items));
  audit(me, add ? 'Prasad list: added' : 'Prasad list: taken out', add || del);
  return { items, edit: true, msg: add ? `${add} added to Prasad's list.` : `${del} taken out of Prasad's list.` };
}
// the shop's clock (IST) as text "YYYY-MM-DD HH:MM:SS" <-> a moment
const prfMs = s => { const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/.exec(String(s || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - 19800000 : NaN; };
const prfStr = ms => (Number.isFinite(ms) ? new Date(ms + 19800000).toISOString().slice(0, 19).replace('T', ' ') : '');
let PRF_T = false;
function prfTables() {
  if (PRF_T) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS prf_req (id INTEGER PRIMARY KEY, jc INTEGER NOT NULL DEFAULT 0, plate TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '',
      brand TEXT NOT NULL DEFAULT '', ctr INTEGER NOT NULL DEFAULT 0, pushed TEXT NOT NULL, att_at TEXT, att_by TEXT, done_at TEXT, gone INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS prf_req_done ON prf_req (done_at);
    CREATE INDEX IF NOT EXISTS prf_req_pushed ON prf_req (pushed);
    CREATE TABLE IF NOT EXISTS prf_item (rid INTEGER NOT NULL, k TEXT NOT NULL, i INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL DEFAULT '', pn TEXT NOT NULL DEFAULT '',
      q INTEGER NOT NULL DEFAULT 1, add_at TEXT, add_by TEXT, add_n INTEGER NOT NULL DEFAULT 0, add_man INTEGER NOT NULL DEFAULT 0, sent_at TEXT, sent_by TEXT,
      arr_at TEXT, arr_by TEXT, nf_at TEXT, nf_by TEXT, nf_why TEXT, nf_note TEXT, nf_ord TEXT, PRIMARY KEY (rid, k));`);
  const have = new Set(db.all('PRAGMA table_info(prf_item)').map(c => c.name));
  for (const [c, t] of [...PRF_AP_COLS, ...PRF_WF_COLS, ...PRF_CHK_COLS, ...PRF_INV_COLS]) if (!have.has(c)) db.get().exec(`ALTER TABLE prf_item ADD COLUMN ${c} ${t}`);
  const hr = new Set(db.all('PRAGMA table_info(prf_req)').map(c => c.name));
  for (const [c, t] of PRF_REQ_COLS) if (!hr.has(c)) db.get().exec(`ALTER TABLE prf_req ADD COLUMN ${c} ${t}`);
  db.get().exec(`CREATE TABLE IF NOT EXISTS prf_tok (tok TEXT PRIMARY KEY, rid INTEGER NOT NULL, k TEXT NOT NULL, by TEXT, exp INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS prf_chk (spr INTEGER PRIMARY KEY, by TEXT, at TEXT);
    CREATE TABLE IF NOT EXISTS spr_closed (id INTEGER PRIMARY KEY, was TEXT NOT NULL, at TEXT NOT NULL, by TEXT NOT NULL)`);
  PRF_T = true;
}
// Sam 2 Dec 18:14 IST, the customer's OK for a part Nagaraj has to get from outside: Nagaraj asks it with the day it comes
// (Send for customer approval), the job card's advisor sends it to the customer's app from the Service floor (or writes what
// the customer said on the phone), the app's answer comes back, Nagaraj arranges it (the app then says the part has come):
//   ap_at, ap_by, ap_eta, ap_amt   asked: when, by Nagaraj, the day it comes (YYYY-MM-DD), the price for the customer (₹)
//   cs_at, cs_by                    the advisor sent it to the customer (06-floor-manager/server/partask.js writes cs_ and ok_)
//   cs_j, cs_c, cs_x                the job card, the customer and the part's approval in the customer app ('' = not on the app)
//   ok, ok_at, ok_via, ok_by        the customer's answer: 'yes' / 'no', when, 'app' or 'advisor' (on the phone), who wrote it
//   told_at                         the app was told the end (the part came, or could not be found)
const PRF_AP_COLS = [['ap_at', 'TEXT'], ['ap_by', 'TEXT'], ['ap_eta', 'TEXT'], ['ap_amt', 'REAL'], ['cs_at', 'TEXT'], ['cs_by', 'TEXT'], ['cs_j', 'TEXT'],
  ['cs_c', 'TEXT'], ['cs_x', 'TEXT'], ['ok', 'TEXT'], ['ok_at', 'TEXT'], ['ok_via', 'TEXT'], ['ok_by', 'TEXT'], ['told_at', 'TEXT']];
// Sam 4 Dec, the workflow plan (Flow 4 and 5, Figma "Workflow (4 Dec)" B and A, his OK 10:19 IST):
//   ok_note                    the advisor's note with Approved / Not approved (the advisor calls; nothing goes to the customer's phone)
//   cf_at, cf_by               Nagaraj confirmed the part (his 30 minutes still run from the counter's send)
//   arr_from, arr_paid         where Nagaraj got it and the price he paid (with Arranged, send to <the counter person>)
//   stk_at, stk_by, stk_q,     the counter added it to the parts list's stock (the Inventory form, discounts locked), how many,
//   stk_prod, stk_man          the part's id there, 1 = written by hand (the Inventory link was off)
//   san_at, san_by             the counter sent it to Saniya: her 5 minutes to put it on the bill start
const PRF_WF_COLS = [['ok_note', 'TEXT'], ['cf_at', 'TEXT'], ['cf_by', 'TEXT'], ['arr_from', 'TEXT'], ['arr_paid', 'REAL'], ['stk_at', 'TEXT'], ['stk_by', 'TEXT'],
  ['stk_q', 'INTEGER'], ['stk_prod', 'INTEGER'], ['stk_man', 'INTEGER'], ['san_at', 'TEXT'], ['san_by', 'TEXT']];
//   pick_at, pick_by           every part on the bill: the parts login (Prasad) collected them at the counter (06-floor-manager)
//   chk                        1 = pushed For checking (Sam 4 Dec, inventory points, 4): the part goes out and must come back
// cl_at, cl_by: an old request the owner marked done (Sam 7 Dec: not deleted, kept as history; History shows it)
const PRF_REQ_COLS = [['pick_at', 'TEXT'], ['pick_by', 'TEXT'], ['chk', 'INTEGER NOT NULL DEFAULT 0'], ['cl_at', 'TEXT'], ['cl_by', 'TEXT']];
// A push For checking (Sam 4 Dec): the mechanic only tries the part; nothing goes on the invoice unless it fits ("Use on this job
// card"). The Service floor writes its billing row's id in prf_chk (06-floor-manager/server/mech.js). After Send to Saniya:
//   rd_at, rd_by               Saniya: Part ready (she gives it to Prasad: it is out for checking, a return is due)
//   rb_at, rb_by               Saniya: Received back (Prasad brought it back)
//   gv_at, gv_by               Prasad: Given to the counter (only after Received back; the Service floor writes it)
//   gb_at, gb_by               Saniya: Given back to the counter person who sent it to her
//   cr_at, cr_by               the counter: Received back (the end: no part goes missing)
const PRF_CHK_COLS = [['rd_at', 'TEXT'], ['rd_by', 'TEXT'], ['rb_at', 'TEXT'], ['rb_by', 'TEXT'], ['gv_at', 'TEXT'], ['gv_by', 'TEXT'], ['gb_at', 'TEXT'], ['gb_by', 'TEXT'],
  ['cr_at', 'TEXT'], ['cr_by', 'TEXT']];
// Sam 10 Dec 11:33 IST, the real part on the invoice (the same OEM part or a suitable one):
//   add_line, add_nm, add_pid  the bill's line that is the part (invoice_items id), its name and its product (Saniya's Added, or the
//                              same part number seen on the bill; Sam 16 Dec: not any more, Done keeps no line)
//   san1_at, san1_by           the counter's Send to Saniya before her Not in stock (the counter's 15 minutes ended there)
//   nis_at, nis_by             Saniya: Not in stock (no OEM and no suitable part): the part went to Nagaraj from her
const PRF_INV_COLS = [['add_line', 'INTEGER'], ['add_nm', 'TEXT'], ['add_pid', 'INTEGER'], ['san1_at', 'TEXT'], ['san1_by', 'TEXT'], ['nis_at', 'TEXT'], ['nis_by', 'TEXT']];
// the flow's start: the requests pushed from then on follow it (set once, when this update first runs)
function prfStart() {
  let s = String(db.setting('prf_start', '') || '');
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s)) { s = now().ymdHis; db.setSetting('prf_start', s); }
  return s;
}
// the new pushes of the billing into the flow: the bike, its brand's counter, one row per part (as the push wrote it)
let PRF_SYNC = 0;
async function prfSync(force) {
  if (!force && Date.now() - PRF_SYNC < 3000) return;
  PRF_SYNC = Date.now();
  prfTables();
  const start = prfStart(), max = Number((db.one('SELECT MAX(id) AS m FROM prf_req') || {}).m) || 0;
  const L = await rows(`SELECT JSON_OBJECT('id', spr.id, 'jc', spr.job_card_id, 'p', CAST(spr.products AS CHAR), 'at', CAST(spr.pushed_at AS CHAR),
      'plate', CAST(COALESCE(NULLIF(jc.vehicle_number, ''), spr.bike_number) AS CHAR), 'mk', CAST(jc.make AS CHAR), 'mo', CAST(jc.model AS CHAR))
    FROM \`service_parts_request\` spr LEFT JOIN \`job_card\` jc ON jc.id = spr.job_card_id
    WHERE spr.id > ${max} AND spr.pushed_at >= ${q(start)} AND (spr.request_type IS NULL OR spr.request_type <> 'return')
    ORDER BY spr.id LIMIT 300;`);
  // a push For checking whose row came here a moment before the Service floor wrote prf_chk (it marks prf_req itself too)
  db.run('UPDATE prf_req SET chk = 1 WHERE chk = 0 AND id IN (SELECT spr FROM prf_chk)');
  if (!L.length) return;
  const str = v => String(v ?? '');
  const chk = new Set(db.all(`SELECT spr FROM prf_chk WHERE spr IN (${L.map(r => iv(r.id)).filter(n => n > 0).join(',') || 0})`).map(x => x.spr));
  db.tx(() => {
    for (const r of L) {
      const id = iv(r.id);
      if (!(id > 0)) continue;
      const mk = ptrim(str(r.mk)), mo = ptrim(str(r.mo)), brand = dosBrand(mk, mo);
      const model = (mo && nk(mo).startsWith(nk(mk)) ? mo : [mk, mo].filter(Boolean).join(' ')).slice(0, 80);
      const parts = [], seen = new Set();
      for (const x of prodList(r.p)) { const p = prPart(x); if (p.t && !seen.has(p.t)) { seen.add(p.t); parts.push(p); } }
      db.run('INSERT OR IGNORE INTO prf_req (id, jc, plate, model, brand, ctr, pushed, gone, chk) VALUES (?,?,?,?,?,?,?,?,?)', id, Math.max(0, iv(r.jc)),
        str(r.plate).toUpperCase().slice(0, 24), model, brand, prfCtrOf(brand), str(r.at).slice(0, 19), parts.length ? 0 : 1, chk.has(id) ? 1 : 0);
      parts.slice(0, 60).forEach((p, i) => db.run('INSERT OR IGNORE INTO prf_item (rid, k, i, name, pn, q) VALUES (?,?,?,?,?,?)', id, p.t, i, p.name.slice(0, 200),
        p.pn.slice(0, 60), Math.min(99, Math.max(1, p.q))));
    }
  });
}
// a look at the billing (every 15 s at most, one at a time): the new pushes and the deleted requests
const PRF_OBS = { at: 0, run: null, again: false };
function prfObserve(force) {
  if (PRF_OBS.run) { if (force) PRF_OBS.again = true; return PRF_OBS.run; }
  if (!force && Date.now() - PRF_OBS.at < 15000) return Promise.resolve();
  PRF_OBS.at = Date.now();
  const run = (async () => { try { await prfObserve1(); } catch (e) { console.error('bill: parts request flow', e.message); } })();
  PRF_OBS.run = run.finally(() => { PRF_OBS.run = null; if (PRF_OBS.again) { PRF_OBS.again = false; prfObserve(true); } });
  return PRF_OBS.run;
}
async function prfObserve1() {
  if (!isOn()) return;
  await sqlMode();
  if (!(await cols('service_parts_request')).length) return;
  prfTables();
  await prfSync(true);
  // today's requests done here whose billing row missed it (the billing busy just then): told again
  const dn = db.all('SELECT id FROM prf_req WHERE done_at >= ? AND gone = 0 LIMIT 300', now().ymd + ' 00:00:00').map(r => r.id);
  if (dn.length) await mysql(`UPDATE \`service_parts_request\` SET status='done' WHERE id IN (${dn.join(',')}) AND status <> 'done';`).catch(e => console.error('bill: parts requests done', e.message));
  const open = db.all('SELECT * FROM prf_req WHERE done_at IS NULL AND gone = 0 ORDER BY id LIMIT 300');
  if (!open.length) return;
  const there = new Set((await mysql(`SELECT id FROM \`service_parts_request\` WHERE id IN (${open.map(r => r.id).join(',')});`)).split('\n').map(x => iv(x)).filter(n => n > 0));
  for (const r of open) if (!there.has(r.id)) db.run('UPDATE prf_req SET gone = 1 WHERE id = ?', r.id);
  const live = open.filter(r => there.has(r.id));
  if (!live.length) return;
  // Sam 16 Dec 10:47 AM IST: no part number is traced on the bill any more: a part is done only by Saniya's Done (she adds any
  // part on the invoice: the same OEM part, a suitable or an aftermarket one)
  for (const r of live) prfDoneCheck(r.id);
}
// every part on the bill, not found or said no to by the customer (a part For checking: or back at its counter): the request is
// done (at its last part), also in the billing
function prfDoneCheck(rid) {
  const its = db.all('SELECT add_at, nf_at, ok, ok_at, cr_at FROM prf_item WHERE rid = ?', rid), no = x => x.ok === 'no' && !x.add_at;
  if (!its.length || its.some(x => !x.add_at && !x.nf_at && !x.cr_at && !no(x))) return false;
  const at = its.map(x => x.add_at || x.nf_at || x.cr_at || x.ok_at || '').sort().pop();
  if (db.run('UPDATE prf_req SET done_at = ? WHERE id = ? AND done_at IS NULL', at, rid).changes) {
    mysql(`UPDATE \`service_parts_request\` SET status='done' WHERE id=${iv(rid)} AND status <> 'done';`).catch(e => console.error('bill: parts request done', rid, e.message));
  }
  return true;
}
// a part: new, with Nagaraj (nag; confirmed: cf), with the advisor for the customer's OK (ask) or approved (yes), not approved
// (no), arranged (arr), added to stock (stk), with Saniya (san), on the bill, not found; For checking after Saniya: out for
// checking (crd), back with Saniya (crb), given back to the counter (cgb), back at the counter (cback)
const prfSt = it => (it.nf_at ? 'nf' : it.add_at ? 'bill' : it.cr_at ? 'cback' : it.gb_at ? 'cgb' : it.rb_at ? 'crb' : it.rd_at ? 'crd' : it.san_at ? 'san' : it.arr_at ? (it.stk_at ? 'stk' : 'arr') : it.ok === 'no' ? 'no'
  : it.ap_at ? (it.ok === 'yes' ? 'yes' : 'ask') : it.sent_at ? (it.cf_at ? 'cf' : 'nag') : 'new');
// a part's clocks: the counter's 15 minutes from the push (done = on the bill or sent to Nagaraj), Nagaraj's 30 minutes from the
// send (done = Arranged, Not found or the customer's OK asked; a part the counter put on the bill meanwhile is not his), the day
// Nagaraj said the part comes when he asked the customer (done = Arranged or Not found; the customer's no ends it, not counted),
// the counter's 15 minutes again from Arranged (done = on the bill)
// Sam 4 Dec: the counter's first 15 minutes end at Send to Saniya too, the counter's again 15 minutes (from Arranged) at Send to
// Saniya after Add to stock, and Saniya has 5 minutes from the send to put it on the bill
// Sam 10 Dec: after Saniya's Not in stock the counter's 15 minutes ended at its Send to Saniya (san1), her first 5 minutes at Not in
// stock, and Nagaraj's 30 minutes run from there
function prfSteps(r, it) {
  const P = prfMs(r.pushed), out = [], first = it.san1_at ? 'san' : it.sent_at ? 'sent' : it.san_at ? 'san' : 'bill';
  out.push({ s: 'ctr', from: P, due: P + 15 * PRF_M, at: prfMs(it.san1_at || it.sent_at || it.san_at || it.add_at),
    by: (it.san1_at ? it.san1_by : it.sent_at ? it.sent_by : it.san_at ? it.san_by : it.add_by) || '', what: first });
  if (it.san1_at) { const N = prfMs(it.san1_at); out.push({ s: 'san', from: N, due: N + 5 * PRF_M, at: prfMs(it.nis_at), by: it.nis_by || '', what: 'nis' }); }
  if (it.sent_at) {
    const S = prfMs(it.sent_at);
    out.push({ s: 'nag', from: S, due: S + 30 * PRF_M, at: prfMs(it.ap_at || it.arr_at || it.nf_at || it.add_at), by: (it.ap_at ? it.ap_by : it.arr_at ? it.arr_by : it.nf_at ? it.nf_by : it.add_by) || '',
      what: it.ap_at ? 'ask' : it.arr_at ? 'arr' : it.nf_at ? 'nf' : 'bill', skip: !it.ap_at && !it.arr_at && !it.nf_at && !!it.add_at });
  }
  if (it.ap_at) {
    const A = prfMs(it.ap_at), no = it.ok === 'no' && !it.arr_at && !it.nf_at && !it.add_at;
    out.push({ s: 'eta', from: A, due: prfMs(`${it.ap_eta || String(it.ap_at).slice(0, 10)} 23:59:59`), at: prfMs(it.arr_at || it.nf_at || (no ? it.ok_at || it.ap_at : '') || it.add_at),
      by: (it.arr_at ? it.arr_by : it.nf_at ? it.nf_by : no ? it.ok_by : it.add_by) || '', what: it.arr_at ? 'arr' : it.nf_at ? 'nf' : no ? 'no' : 'bill',
      skip: no || (!it.arr_at && !it.nf_at && !!it.add_at) });
  }
  if (it.arr_at) { const A = prfMs(it.arr_at); out.push({ s: 'again', from: A, due: A + 15 * PRF_M, at: prfMs(it.san_at || it.add_at), by: (it.san_at ? it.san_by : it.add_by) || '', what: it.san_at ? 'san' : 'bill' }); }
  // For checking: Saniya's 5 minutes end at Part ready (she gives it to Prasad)
  if (it.san_at) { const N = prfMs(it.san_at); out.push({ s: 'san', from: N, due: N + 5 * PRF_M, at: prfMs(it.rd_at || it.add_at), by: (it.rd_at ? it.rd_by : it.add_by) || '', what: it.rd_at ? 'rd' : 'bill' }); }
  return out;
}
// a part For checking after Saniya: each step's when and who
const prfAt = (at, by) => (at ? { at, by: by || '' } : null);
const prfChkOf = it => ({ rd: prfAt(it.rd_at, it.rd_by), rb: prfAt(it.rb_at, it.rb_by), gv: prfAt(it.gv_at, it.gv_by), gb: prfAt(it.gb_at, it.gb_by), cr: prfAt(it.cr_at, it.cr_by) });
function prfView(r, its, T) {
  const c = prfCtr(r.ctr);
  const items = its.slice().sort((a, b) => a.i - b.i).map(it => {
    const steps = prfSteps(r, it).map(s => {
      const done = Number.isFinite(s.at);
      return { s: s.s, from: prfStr(s.from), due: prfStr(s.due), at: done ? prfStr(s.at) : '', by: s.by, what: s.what, skip: !!s.skip,
        late: done ? s.at > s.due : T > s.due, min: done ? Math.max(0, Math.round((s.at - s.from) / PRF_M)) : null };
    });
    return { k: it.k, name: it.name, pn: it.pn, q: it.q, st: prfSt(it), n: it.add_n,
      add: it.add_at ? { at: it.add_at, by: it.add_by || '', man: !!it.add_man, line: it.add_line || 0, nm: it.add_nm || '' } : null, sent: it.sent_at ? { at: it.sent_at, by: it.sent_by || '' } : null,
      nis: it.nis_at ? { at: it.nis_at, by: it.nis_by || '', san: it.san1_at || '', from: it.san1_by || '' } : null,
      arr: it.arr_at ? { at: it.arr_at, by: it.arr_by || '', from: it.arr_from || '', paid: it.arr_paid ?? null } : null,
      cf: it.cf_at ? { at: it.cf_at, by: it.cf_by || '' } : null, stk: it.stk_at ? { at: it.stk_at, by: it.stk_by || '', q: it.stk_q || 0, man: !!it.stk_man } : null,
      san: it.san_at ? { at: it.san_at, by: it.san_by || '' } : null, ...prfChkOf(it),
      nf: it.nf_at ? { at: it.nf_at, by: it.nf_by || '', why: it.nf_why || '', note: it.nf_note || '', ord: it.nf_ord || '' } : null,
      ap: it.ap_at ? { at: it.ap_at, by: it.ap_by || '', eta: it.ap_eta || '', amt: it.ap_amt ?? null, told: it.told_at || '',
        cs: it.cs_at ? { at: it.cs_at, by: it.cs_by || '', app: !!it.cs_x } : null, ok: it.ok ? { v: it.ok, at: it.ok_at || '', via: it.ok_via || '', by: it.ok_by || '', note: it.ok_note || '' } : null } : null, steps };
  });
  const box = s => {
    const L = items.flatMap(x => x.steps.filter(y => y.s === s && !y.skip));
    if (!L.length) return null;
    const open = L.filter(y => !y.at), use = open.length ? open : L, dues = use.map(y => y.due).sort();
    return { n: L.length, open: open.length, from: L.map(y => y.from).sort()[0], due: open.length ? dues[0] : dues[dues.length - 1],
      at: open.length ? '' : L.map(y => y.at).sort().pop(), late: L.filter(y => y.late).length };
  };
  return { ctr: r.ctr, lab: c ? c.lab : '', who: c ? c.who : [], brand: r.brand, pushed: r.pushed, att: r.att_at ? { at: r.att_at, by: r.att_by || '' } : null, chk: !!r.chk,
    done: r.done_at || '', on: items.filter(x => x.st === 'bill').length, nf: items.filter(x => x.st === 'nf').length, items, t1: box('ctr'), t2: box('nag'), t3: box('again'), t4: box('eta'),
    t5: box('san'), pick: r.pick_at ? { at: r.pick_at, by: r.pick_by || '' } : null };
}
// the flow's requests for a page: every open one, and the ones pushed or done today
function prfLoad(ymd) {
  const d0 = ymd + ' 00:00:00';
  const reqs = db.all('SELECT * FROM prf_req WHERE gone = 0 AND (done_at IS NULL OR pushed >= ? OR (done_at >= ? AND cl_at IS NULL)) ORDER BY id DESC LIMIT 400', d0, d0);
  const items = new Map(reqs.map(r => [r.id, []]));
  if (reqs.length) for (const it of db.all(`SELECT * FROM prf_item WHERE rid IN (${reqs.map(r => r.id).join(',')})`)) items.get(it.rid).push(it);
  return { reqs: new Map(reqs.map(r => [r.id, r])), items };
}
// Sam 10 Dec 11:33 IST, the old bill page's "Parts Requested" box (bill-details.php): the job card's requests of the flow on its
// invoice (open ones, and the ones pushed or done today): each part's step and stock; Saniya and the owner act there (Find, Added,
// Not in stock)
async function prfJc(jid, me, st) {
  if (!(jid > 0)) return null;
  prfTables();
  await prfSync(false);
  prfObserve(false);   // new pushes and deleted requests (at most every 15 s; the next look shows them)
  const t = now(), d0 = t.ymd + ' 00:00:00';
  const reqs = db.all('SELECT * FROM prf_req WHERE jc = ? AND gone = 0 AND (done_at IS NULL OR pushed >= ? OR done_at >= ?) ORDER BY id DESC LIMIT 8', jid, d0, d0);
  if (!reqs.length) return null;
  const its = db.all(`SELECT * FROM prf_item WHERE rid IN (${reqs.map(r => r.id).join(',')})`), T = prfMs(t.ymdHis), w = prfMe(me, st);
  let ps = {};
  try { ps = await prStock(its.map(x => x.k)); } catch (e) { console.error('bill: stock of the requested parts of job card', jid, e.message); }
  return { san: !!(w.san || w.owner), ps,
    reqs: reqs.map(r => ({ id: r.id, ...prfView(r, its.filter(x => x.rid === r.id), T) })) };
}
// the red number: the open requests (a counter: its own and the ones of no counter), the parts with Nagaraj, and the parts of the
// customer's OK (Nagaraj's Customer approvals: asked, said yes and not arranged yet, past the day they were to come, asked
// before today: the daily reminder)
function prfCounts(w) {
  const open = db.all('SELECT id, ctr FROM prf_req WHERE done_at IS NULL AND gone = 0');
  const mine = w.owner || !w.ctr ? open : open.filter(r => r.ctr === w.ctr || r.ctr === 0);
  const ids = open.map(r => r.id).join(','), wait = 'arr_at IS NULL AND nf_at IS NULL AND add_at IS NULL';
  const nag = open.length ? Number(db.one(`SELECT COUNT(*) AS n FROM prf_item WHERE rid IN (${ids}) AND sent_at IS NOT NULL AND ap_at IS NULL AND ${wait}`).n) || 0 : 0;
  const ap = { ask: 0, yes: 0, late: 0, old: 0 }, today = now().ymd;
  if (open.length) for (const x of db.all(`SELECT ap_at, ap_eta, ok FROM prf_item WHERE rid IN (${ids}) AND ap_at IS NOT NULL AND ${wait} AND (ok IS NULL OR ok = 'yes')`)) {
    if (x.ok === 'yes') { ap.yes++; if (String(x.ap_eta || '') < today) ap.late++; } else ap.ask++;
    if (String(x.ap_at) < today) ap.old++;
  }
  // Sam 4 Dec: the parts with Saniya (her 5 minutes), the arranged parts my counter adds to stock and sends to her
  // For checking: Part ready, and Given back once Prasad brought it back (out with him it is not hers)
  const san = open.length ? Number(db.one(`SELECT COUNT(*) AS n FROM prf_item WHERE rid IN (${ids}) AND san_at IS NOT NULL AND add_at IS NULL AND nf_at IS NULL
    AND (rd_at IS NULL OR (rb_at IS NOT NULL AND gb_at IS NULL))`).n) || 0 : 0;
  const mids = mine.map(r => r.id).join(',');
  const stk = mine.length ? Number(db.one(`SELECT COUNT(*) AS n FROM prf_item WHERE rid IN (${mids}) AND arr_at IS NOT NULL AND san_at IS NULL AND add_at IS NULL AND nf_at IS NULL`).n) || 0 : 0;
  return { n: mine.length, nag, ap, san, stk };
}
async function prfGet(me, rid, kind) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  await sqlMode();
  prfTables();
  const st = await staffOf(me), w = prfMe(me, st);
  const r = db.one('SELECT * FROM prf_req WHERE id = ? AND gone = 0', iv(rid));
  if (!r) throw fail(404, 'Request not found.');
  if (kind === 'ctr' && !w.owner && !(r.ctr === 0 ? w.ctr > 0 : w.ctr === r.ctr)) {
    const c = prfCtr(r.ctr);
    throw fail(403, c ? `Only Counter ${c.n} (${c.who.join(', ')}) works on this request.` : 'Only a counter works on this request.');
  }
  if (kind === 'nag' && !w.owner && !w.sup) throw fail(403, 'Only Nagaraj (the supervisor) confirms a part, marks it Arranged or Not found, or sends it to the advisor.');
  if (kind === 'san' && !w.owner && !w.san) throw fail(403, 'Only Saniya puts the parts on the bill. The counter sends them to her.');
  return { st, w, r };
}
function prfItemOf(r, k) {
  const it = db.one('SELECT * FROM prf_item WHERE rid = ? AND k = ?', r.id, String(k ?? ''));
  if (!it) throw fail(404, 'This part is not in the request.');
  return it;
}
const prfNo = it => (it.add_at ? `${it.name} is done already.` : it.nf_at ? `${it.name} was not found: it is on the order sheet.` : '');
// a part For checking after Saniya's Part ready: where it is
const prfChkNo = it => ({ crd: `${it.name} is out for checking with Prasad.`, crb: `${it.name} is back with Saniya after checking.`,
  cgb: `${it.name} is given back to the counter.`, cback: `${it.name} is back at the counter.` })[prfSt(it)] || '';
// a part waiting for the customer's OK, or said no to, does not go on the bill
const prfWait = it => { const s = prfSt(it); return s === 'ask' ? `${it.name} waits for the customer's OK.` : s === 'no' ? `The customer said no to ${it.name}.` : ''; };
// attended (once): by whom and when; in the billing too (seen), as its Attend does
async function prfAttend1(r, w, st, t) {
  const ch = db.run('UPDATE prf_req SET att_at = ?, att_by = ? WHERE id = ? AND att_at IS NULL', t, w.name, r.id).changes;
  if (ch) {
    try { await mysql(`UPDATE \`service_parts_request\` SET status='seen', attended_at=${q(t)}, attended_by=${q(st ? st.n : w.name)} WHERE id=${iv(r.id)} AND status IN ('pending','missed');`); }
    catch (e) { console.error('bill: parts request attended', r.id, e.message); }
  }
  return ch > 0;
}
async function prfAttend(me, b) {
  const { st, w, r } = await prfGet(me, b.id, 'ctr');
  if (r.done_at) throw fail(409, 'This request is done.');
  if (!(await prfAttend1(r, w, st, now().ymdHis))) return { msg: `Attended already by ${db.one('SELECT att_by FROM prf_req WHERE id = ?', r.id).att_by}.` };
  audit(me, 'parts request attended', `${r.id} as ${w.name}`);
  return { msg: 'Attended. The 15 minutes still run from the push.' };
}
// Open invoice (Saniya, Sam 10 Dec 11:33 IST; before: Add to invoice put the pushed part itself on the bill): the job card's bill
// opens (made when it has none). She adds the real part there (any part: the same OEM part, a suitable or an aftermarket one), then
// comes back and taps Done (Sam 16 Dec).
async function prfOpen(me, b) {
  const { st, r } = await prfGet(me, b.id, 'san');
  if (!st) throw fail(403, 'Your login is not linked to a staff name of the bills yet. The owner links it in Settings > Bills.');
  if (!(r.jc > 0)) throw fail(409, 'This request has no job card.');
  const c = await createJc(me, r.jc);
  return { msg: c.existing ? `The invoice of job card #${r.jc}: add the part, then tap Done.` : `${c.no || 'The invoice'} made for job card #${r.jc}: add the part, then tap Done.`, bill: c.id };
}
// the parts not in stock go to Nagaraj: his 30 minutes start (the counter's 15 for them stop here)
async function prfSend(me, b) {
  const { st, w, r } = await prfGet(me, b.id, 'ctr');
  const ks = [...new Set((Array.isArray(b.ks) ? b.ks : []).map(x => String(x ?? '')))].slice(0, 60);
  if (!ks.length) throw fail(400, 'Pick the parts for Nagaraj.');
  const its = ks.map(k => prfItemOf(r, k));
  const bad = its.find(it => prfNo(it) || it.sent_at || it.san_at);
  if (bad) throw fail(409, prfNo(bad) || prfChkNo(bad) || (bad.san_at ? `${bad.name} is with Saniya already.` : `${bad.name} is with Nagaraj already.`));
  const t = now().ymdHis;
  db.tx(() => { for (const it of its) db.run('UPDATE prf_item SET sent_at = ?, sent_by = ? WHERE rid = ? AND k = ? AND sent_at IS NULL AND san_at IS NULL AND add_at IS NULL AND nf_at IS NULL', t, w.name, r.id, it.k); });
  await prfAttend1(r, w, st, t);
  audit(me, 'parts request: to Nagaraj', `${r.id}: ${its.map(x => x.name).join(', ')} as ${w.name}`);
  return { msg: `${its.length === 1 ? its[0].name : its.length + ' parts'} sent to Nagaraj: the 30 minutes start now.` };
}
// why a part is not Nagaraj's to arrange (or to mark not found) now; '' = it is
function prfNotNag(it, arr) {
  const s = prfSt(it);
  if (s === 'nag' || s === 'cf' || s === 'yes' || (!arr && s === 'ask')) return '';
  if (s === 'ask') return `Wait for the customer's OK for ${it.name}: the advisor of the job card calls the customer.`;
  if (s === 'no') return `The customer did not approve ${it.name}.`;
  return prfNo(it) || (it.arr_at ? `${it.name} is arranged already.` : `${it.name} is not with Nagaraj.`);
}
// Arranged, send to <the counter person who sent it> (Sam 4 Dec): where Nagaraj got it and the price he paid; his 30 minutes stop,
// the counter's 15 minutes to add it to stock and send it to Saniya start
async function prfArranged(me, b) {
  const { w, r } = await prfGet(me, b.id, 'nag');
  const it = prfItemOf(r, b.k), bad = prfNotNag(it, true);
  if (bad) throw fail(409, bad);
  const from = mbCut(ptrim(String(b.from ?? '').replace(WS, ' ')), 120), raw = String(b.paid ?? '').replace(/[₹,\s]/g, ''), paid = Number(raw);
  if (!from) throw fail(400, 'Write where you got the part (the shop or vendor).');
  if (raw === '' || !(Number.isFinite(paid) && paid > 0 && paid <= 500000)) throw fail(400, 'Write the price you paid for the part (₹).');
  db.run('UPDATE prf_item SET arr_at = ?, arr_by = ?, arr_from = ?, arr_paid = ? WHERE rid = ? AND k = ? AND arr_at IS NULL', now().ymdHis, w.name, from, Math.round(paid * 100) / 100, r.id, it.k);
  audit(me, 'parts request: arranged', `${r.id}: ${it.name} from ${from} ₹${paid} as ${w.name}`);
  const c = prfCtr(r.ctr), to = String(it.sent_by || '').trim() || (c ? 'Counter ' + c.n : 'the counter');
  return { msg: `Arranged: give ${it.name} to ${to}. Their 15 minutes to add it to stock and send it to Saniya start now.` };
}
// Confirm (Nagaraj): he has seen the part and is getting it; his 30 minutes still run
async function prfConfirm(me, b) {
  const { w, r } = await prfGet(me, b.id, 'nag');
  const it = prfItemOf(r, b.k), s = prfSt(it);
  if (s !== 'nag' && s !== 'yes') throw fail(409, s === 'cf' ? `${it.name} is confirmed already.` : prfNotNag(it, true) || `${it.name} is not with Nagaraj.`);
  db.run('UPDATE prf_item SET cf_at = ?, cf_by = ? WHERE rid = ? AND k = ? AND cf_at IS NULL', now().ymdHis, w.name, r.id, it.k);
  audit(me, 'parts request: confirmed', `${r.id}: ${it.name} as ${w.name}`);
  return { msg: `${it.name} confirmed. Arrange it and tap Arranged with where you got it and the price.` };
}
// Send to Saniya (the counter): a part in stock, or an arranged part after Add to stock; her 5 minutes start
async function prfSan(me, b) {
  const { st, w, r } = await prfGet(me, b.id, 'ctr');
  const ks = [...new Set((Array.isArray(b.ks) ? b.ks : [b.k]).map(x => String(x ?? '')).filter(Boolean))].slice(0, 60);
  if (!ks.length) throw fail(400, 'Which part?');
  const its = ks.map(k => prfItemOf(r, k));
  for (const it of its) {
    const s = prfSt(it);
    if (s === 'arr') throw fail(409, `Add ${it.name} to stock first (Add to stock), then send it to Saniya.`);
    if (s !== 'new' && s !== 'stk') throw fail(409, prfNo(it) || prfChkNo(it) || (s === 'san' ? `${it.name} is with Saniya already.` : `${it.name} is with Nagaraj or the advisor now.`));
  }
  const t = now().ymdHis;
  db.tx(() => { for (const it of its) db.run('UPDATE prf_item SET san_at = ?, san_by = ? WHERE rid = ? AND k = ? AND san_at IS NULL AND add_at IS NULL AND nf_at IS NULL', t, w.name, r.id, it.k); });
  await prfAttend1(r, w, st, t);
  audit(me, 'parts request: to Saniya', `${r.id}: ${its.map(x => x.name).join(', ')} as ${w.name}`);
  return { msg: `${its.length === 1 ? its[0].name : its.length + ' parts'} sent to Saniya: her 5 minutes to put ${its.length === 1 ? 'it' : 'them'} on the bill start now.` };
}
// Add to stock (the counter, an arranged part): a one-time key for the Inventory's form (prefilled: part no., name, brand, quantity,
// the price Nagaraj paid; the discounts locked). The Inventory saves it in the parts list and tells this panel (prfStkDone).
async function prfStkTok(me, b) {
  const { w, r } = await prfGet(me, b.id, 'ctr');
  const it = prfItemOf(r, b.k);
  if (prfSt(it) !== 'arr') throw fail(409, it.stk_at ? `${it.name} is added to stock already: send it to Saniya.` : prfNo(it) || `${it.name} is not arranged yet.`);
  const tok = require('node:crypto').randomBytes(12).toString('hex');
  db.run('DELETE FROM prf_tok WHERE exp < ?', Date.now());
  db.run('INSERT INTO prf_tok (tok, rid, k, by, exp) VALUES (?,?,?,?,?)', tok, r.id, it.k, w.name, Date.now() + 2 * 3600e3);
  return { tok };
}
// the Inventory asks the part of a key (local only: 127.0.0.1, routes.js), and says when the stock is in
function prfStkInfo(tok) {
  prfTables();
  const t = db.one('SELECT * FROM prf_tok WHERE tok = ? AND exp >= ?', String(tok || ''), Date.now());
  if (!t) return null;
  const r = db.one('SELECT * FROM prf_req WHERE id = ?', t.rid), it = r && db.one('SELECT * FROM prf_item WHERE rid = ? AND k = ?', t.rid, t.k);
  if (!r || !it) return null;
  const c = prfCtr(r.ctr);
  return { tok: t.tok, by: t.by || '', rid: r.id, jc: r.jc, plate: r.plate, model: r.model, brand: r.brand, ctr: r.ctr, lab: c ? c.lab : '',
    name: it.name, pn: it.pn || '', q: it.q || 1, from: it.arr_from || '', paid: it.arr_paid ?? null, st: prfSt(it), disc: brandDisc(r.brand) };
}
function prfStkDone(tok, b) {
  prfTables();
  const t = db.one('SELECT * FROM prf_tok WHERE tok = ? AND exp >= ?', String(tok || ''), Date.now());
  if (!t) throw fail(404, 'This Add to stock link is old: open it again from the parts request.');
  const qn = Math.max(1, Math.min(9999, iv(b.q))), prod = iv(b.prod), by = mbCut(ptrim(String(b.by ?? t.by ?? '')), 60) || t.by || 'Counter';
  const ch = db.run('UPDATE prf_item SET stk_at = ?, stk_by = ?, stk_q = ?, stk_prod = ?, stk_man = 0 WHERE rid = ? AND k = ? AND arr_at IS NOT NULL AND stk_at IS NULL AND add_at IS NULL',
    now().ymdHis, by, qn, prod > 0 ? prod : null, t.rid, t.k).changes;
  db.run('DELETE FROM prf_tok WHERE tok = ?', t.tok);
  soon();
  return { ok: true, changed: ch > 0 };
}
// the Inventory's link is off: the counter wrote the stock in the parts list by hand and says so here
async function prfStkMan(me, b) {
  const { w, r } = await prfGet(me, b.id, 'ctr');
  const it = prfItemOf(r, b.k);
  if (prfSt(it) !== 'arr') throw fail(409, it.stk_at ? `${it.name} is added to stock already.` : prfNo(it) || `${it.name} is not arranged yet.`);
  db.run('UPDATE prf_item SET stk_at = ?, stk_by = ?, stk_q = ?, stk_man = 1 WHERE rid = ? AND k = ? AND stk_at IS NULL', now().ymdHis, w.name, it.q || 1, r.id, it.k);
  audit(me, 'parts request: added to stock by hand', `${r.id}: ${it.name} as ${w.name}`);
  return { msg: `${it.name}: marked as added to stock. Now send it to Saniya.` };
}
// Admin > Settings > Brand discounts (Sam 4 Dec): the Customer / Mechanic / Wholesaler % off MRP of a new part of the brand,
// locked in the Inventory's Add to stock form (a part already in the list keeps its own)
const BRAND_DISC_DEF = {};
function brandDiscAll() { try { const m = JSON.parse(db.setting('brand_disc', '{}') || '{}'); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; } catch { return {}; } }
function brandDisc(brand) {
  const m = brandDiscAll(), k = Object.keys(m).find(x => x.toLowerCase() === String(brand || '').toLowerCase());
  const d = (k && m[k]) || BRAND_DISC_DEF[brand] || null;
  return d ? { du: +d.du || 0, dm: +d.dm || 0, dw: +d.dw || 0 } : { du: 0, dm: 0, dw: 0 };
}
// Send for customer approval (Nagaraj, Sam 2 Dec 18:14 IST): a part he has to get from outside, with the day it comes (in 1, 2
// or 3 days, or a date) and the price for the customer if he knows it; the job card's advisor then sends it to the customer from
// the Service floor. Again on a part asked already: a new day (and a new price until the advisor sent it).
async function prfAsk(me, b) {
  const { w, r } = await prfGet(me, b.id, 'nag');
  const it = prfItemOf(r, b.k), s = prfSt(it);
  if (!['nag', 'cf', 'ask', 'yes'].includes(s)) throw fail(409, prfNotNag(it, false) || prfNotNag(it, true));
  const t = now(), days = iv(b.days), d0 = prfMs(t.ymd + ' 12:00:00');
  const eta = days >= 1 && days <= 3 ? prfStr(d0 + days * 864e5).slice(0, 10) : String(b.eta ?? '').trim();
  if (!/^\d{4}-\d\d-\d\d$/.test(eta) || !Number.isFinite(prfMs(eta + ' 12:00:00'))) throw fail(400, 'Pick when the part comes: in 1, 2 or 3 days, or a date.');
  if (eta < t.ymd) throw fail(400, 'The day the part comes cannot be before today.');
  if (eta > prfStr(d0 + 90 * 864e5).slice(0, 10)) throw fail(400, 'Pick a day within 90 days.');
  const raw = String(b.amt ?? '').replace(/[₹,\s]/g, ''), amt = raw === '' ? null : Number(raw);
  if (amt !== null && !(Number.isFinite(amt) && amt > 0 && amt <= 500000)) throw fail(400, 'Write the price for the customer in rupees.');
  // Sam 4 Dec (Flow 5, Send to the advisor): the advisor tells the customer the price, so a new ask needs it
  if (amt === null && (s === 'nag' || s === 'cf')) throw fail(400, 'Write the price for the customer (₹): the advisor tells it to the customer.');
  const dd = `${eta.slice(8, 10)}-${eta.slice(5, 7)}-${eta.slice(0, 4)}`;
  if (s === 'nag' || s === 'cf') {
    const ch = db.run(`UPDATE prf_item SET ap_at = ?, ap_by = ?, ap_eta = ?, ap_amt = ? WHERE rid = ? AND k = ? AND ap_at IS NULL AND arr_at IS NULL AND nf_at IS NULL
        AND add_at IS NULL`, t.ymdHis, w.name, eta, amt === null ? null : Math.round(amt * 100) / 100, r.id, it.k).changes;
    if (!ch) throw fail(409, `${it.name} changed just now. Look again.`);
    audit(me, 'parts request: customer approval asked', `${r.id}: ${it.name} comes ${eta}${amt === null ? '' : ' ₹' + amt} as ${w.name}`);
    return { msg: `${it.name} sent to the advisor of job card #${r.jc}: the advisor calls the customer (comes by ${dd}).` };
  }
  db.run('UPDATE prf_item SET ap_eta = ? WHERE rid = ? AND k = ?', eta, r.id, it.k);
  if (!it.cs_at && amt !== null) db.run('UPDATE prf_item SET ap_amt = ? WHERE rid = ? AND k = ? AND cs_at IS NULL', Math.round(amt * 100) / 100, r.id, it.k);
  audit(me, 'parts request: new day for a part', `${r.id}: ${it.name} comes ${eta} as ${w.name}`);
  return { msg: `${it.name}: comes by ${dd} now.` };
}
// Not found: the part goes on today's Daily Order Sheet under the bike's brand (as Order does) and closes in the request
async function prfOrder(st, w, r, it) {
  if (!(await cols('daily_order_sheet')).length) throw fail(409, 'The billing has no Daily Order Sheet yet: open Daily Order Sheet in the billing once, then try again.');
  if (!DOS_BRANDS.includes(r.brand)) return 'not ordered: the order sheet has no brand for this bike';
  const name = mbCut(it.k, 255), t = now(), by = st ? st.n : w.name;
  const open = await one(`SELECT JSON_OBJECT('d', CAST(order_date AS CHAR), 'b', CAST(brand AS CHAR)) FROM \`daily_order_sheet\`
      WHERE part_name = ${q(name)} AND status IN ('pending','partial') ORDER BY id DESC LIMIT 1;`);
  if (open) { const d = String(open.d ?? ''); return `already on the ${open.b} order list of ${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`; }
  try {
    await mysql(`INSERT INTO \`daily_order_sheet\` (order_date, brand, serial_no, order_placed_by, part_name, quantity_ordered, vendor_name, promise_date, status, created_by)
      SELECT ${q(t.ymd)}, ${q(r.brand)}, COALESCE(MAX(serial_no), 0) + 1, ${q(by)}, ${q(name)}, ${Math.max(1, iv(it.q))}, '', '', 'pending', ${q(by)}
      FROM \`daily_order_sheet\` WHERE order_date = ${q(t.ymd)} AND brand = ${q(r.brand)};`);
  } catch (e) {
    if (/denied/i.test(e.message)) throw fail(409, 'Order is not switched on for the ERP yet: the owner types  bash /root/bs-erp-update.sh order  on the server once.');
    throw e;
  }
  return `on today's ${r.brand} order list`;
}
async function prfNotFound(me, b) {
  const { st, w, r } = await prfGet(me, b.id, 'nag');
  const it = prfItemOf(r, b.k), bad = prfNotNag(it, false);
  if (bad) throw fail(409, bad);
  const why = String(b.why ?? ''), note = mbCut(ptrim(String(b.note ?? '').replace(WS, ' ')), 200);
  if (!PRF_NF.includes(why)) throw fail(400, 'Pick why it is not found.');
  if (why === 'Other' && !note) throw fail(400, 'Write why it is not found.');
  const ord = await prfOrder(st, w, r, it);
  db.run('UPDATE prf_item SET nf_at = ?, nf_by = ?, nf_why = ?, nf_note = ?, nf_ord = ? WHERE rid = ? AND k = ? AND nf_at IS NULL', now().ymdHis, w.name, why, note, ord, r.id, it.k);
  audit(me, 'parts request: not found', `${r.id}: ${it.name} (${why}${note ? ': ' + note : ''}) ${ord} as ${w.name}`);
  prfDoneCheck(r.id);
  return { msg: `${it.name}: not found, ${ord}.${it.cs_c ? ' The customer\'s app is told; the advisor calls the customer.' : ''}` };
}
// Done (Saniya, Sam 16 Dec 10:47 AM IST; before: Added with the bill's line picked, and the same part number on the bill marked it
// by itself): she opens the invoice, adds the real part there (the same OEM part, a suitable or an aftermarket one: any part, the
// pushed part number is not traced), comes back and taps Done: the part is done and her 5 minutes stop. A typed part the same.
async function prfMark(me, b) {
  const { w, r } = await prfGet(me, b.id, 'san');
  const it = prfItemOf(r, b.k);
  prfUseOk(r, it, b);
  if (prfNo(it) || prfWait(it)) throw fail(409, prfNo(it) || prfWait(it));
  if (!it.san_at && !w.owner) throw fail(409, `${it.name} is not sent to you yet: the counter sends it.`);
  const t = now().ymdHis, n = Math.max(1, iv(it.q));
  if (!db.run('UPDATE prf_item SET add_at = ?, add_by = ?, add_n = ?, add_man = 1, add_line = NULL, add_nm = NULL, add_pid = NULL WHERE rid = ? AND k = ? AND add_at IS NULL AND nf_at IS NULL',
    t, w.name, n, r.id, it.k).changes) throw fail(409, `${it.name} changed just now. Look again.`);
  audit(me, 'parts request: done', `${r.id}: ${it.name} x${n} as ${w.name}`);
  const all = prfDoneCheck(r.id);
  return { msg: `${it.name}: done.${all ? ' Every part of this request is done.' : ''}` };
}
// Not in stock (Saniya, Sam 10 Dec): no OEM part and no suitable one in our stock: the part goes to Nagaraj from her (his 30
// minutes start), as if the counter had sent it (Arranged tells him to give it to that counter person); her 5 minutes stop. After
// Arranged the counter adds it to stock and sends it to her again.
async function prfNis(me, b) {
  const { w, r } = await prfGet(me, b.id, 'san');
  const it = prfItemOf(r, b.k), s = prfSt(it);
  if (r.chk) throw fail(409, `${it.name} is For checking: the counter gives the part itself.`);
  if (s !== 'san') throw fail(409, prfNo(it) || prfWait(it) || `${it.name} is not with you now.`);
  if (it.arr_at) throw fail(409, `${it.name} was arranged by Nagaraj${it.stk_by ? ' and added to stock by ' + it.stk_by : ''}: ask the counter for it.`);
  const t = now().ymdHis, to = String(it.san_by || '').trim() || w.name;
  if (!db.run('UPDATE prf_item SET san1_at = san_at, san1_by = san_by, nis_at = ?, nis_by = ?, sent_at = ?, sent_by = ?, san_at = NULL, san_by = NULL WHERE rid = ? AND k = ? AND san_at IS NOT NULL AND sent_at IS NULL AND add_at IS NULL AND nf_at IS NULL',
    t, w.name, t, to, r.id, it.k).changes) throw fail(409, `${it.name} changed just now. Look again.`);
  audit(me, 'parts request: not in stock (Saniya)', `${r.id}: ${it.name} to Nagaraj as ${w.name}`);
  return { msg: `${it.name} sent to Nagaraj: his 30 minutes start now. After Arranged the counter sends it to you again.` };
}
// ---- a push For checking (Sam 4 Dec, inventory points, 4): the part goes out and must come back; nothing goes on the invoice
// unless it fits. The counter sends it to Saniya as always; Saniya: Part ready (to Prasad), Received back (from Prasad), Given back
// to the counter person; Prasad: Given to the counter (after her Received back, on the Service floor); the counter: Received back.
// Added of a part For checking: only "Use on this job card" (b.use), while the part is out for checking
function prfUseOk(r, it, b) {
  if (!r.chk) return;
  const s = prfSt(it);
  if (!b.use) throw fail(409, `${it.name} is For checking: nothing goes on the invoice. If it fits, tap Use on this job card.`);
  if (s !== 'crd') throw fail(409, s === 'san' ? `${it.name} is not out for checking yet: tap Part ready and give it to Prasad.` : prfNo(it) || prfChkNo(it) || `${it.name} is not out for checking.`);
}
const prfTo = (r, it) => { const c = prfCtr(r.ctr); return String(it.san_by || '').trim() || (c ? 'Counter ' + c.n : 'the counter'); };
async function prfChkStep(me, b, kind, want, col, msg) {
  const { w, r } = await prfGet(me, b.id, kind);
  const it = prfItemOf(r, b.k);
  if (!r.chk) throw fail(409, `${it.name} is not For checking.`);
  const s = prfSt(it);
  if (s !== want) throw fail(409, prfNo(it) || (s === 'san' ? `${it.name} is with Saniya: she taps Part ready first.` : prfChkNo(it)) || `${it.name} is not sent to Saniya yet.`);
  const t = now().ymdHis;
  if (!db.run(`UPDATE prf_item SET ${col}_at = ?, ${col}_by = ? WHERE rid = ? AND k = ? AND ${col}_at IS NULL AND add_at IS NULL AND nf_at IS NULL`, t, w.name, r.id, it.k).changes) throw fail(409, `${it.name} changed just now. Look again.`);
  audit(me, 'parts request: for checking', `${r.id}: ${it.name} ${col} as ${w.name}`);
  if (col === 'cr') prfDoneCheck(r.id);
  return { msg: msg(it, prfTo(r, it)) };
}
const prfReady = (me, b) => prfChkStep(me, b, 'san', 'san', 'rd', it => `${it.name} is out for checking: give it to Prasad. It comes back to you (Received back) unless it goes on the job card.`);
const prfBack = (me, b) => prfChkStep(me, b, 'san', 'crd', 'rb', (it, to) => `${it.name} received back. Prasad can tap Given to the counter now. Give it back to ${to}.`);
const prfGiveBack = (me, b) => prfChkStep(me, b, 'san', 'crb', 'gb', (it, to) => `${it.name} given back to ${to}: they tap Received back.`);
const prfCtrBack = (me, b) => prfChkStep(me, b, 'ctr', 'cgb', 'cr', it => `${it.name} is back at the counter.`);
// a request's story for the owner: what happened when, the same kind of step one after another taken together
function prfTimeline(v) {
  const ev = [];
  for (const it of v.items) {
    for (const s of it.steps) {
      if (!s.at) continue;
      if (s.what === 'no') { ev.push({ kind: 'no', at: s.at, min: s.min, late: false, by: s.by, nf: 0 }); continue; }
      if (s.skip) { ev.push({ kind: 'bill', at: s.at, min: s.min, late: false, by: s.by, nf: 0 }); continue; }
      const kind = s.s === 'ctr' || s.s === 'again' ? (s.what === 'sent' ? 'send' : s.what === 'san' ? 'san' : 'bill') : s.s === 'nag' ? (s.what === 'ask' ? 'ask' : 'nag') : s.s === 'eta' ? 'nag'
        : s.what === 'rd' ? 'rd' : s.what === 'nis' ? 'nis' : 'bill';
      ev.push({ kind, at: s.at, min: s.s === 'eta' ? 0 : s.min, late: s.late, by: s.by, nf: (s.s === 'nag' || s.s === 'eta') && s.what === 'nf' ? 1 : 0 });
    }
    // the advisor sent it to the customer, the customer said yes (no is the end of its step above)
    const ap = it.ap;
    if (ap && ap.cs) ev.push({ kind: 'cs', at: ap.cs.at, min: 0, late: false, by: ap.cs.by, nf: 0 });
    if (ap && ap.ok && ap.ok.v === 'yes') ev.push({ kind: 'yes', at: ap.ok.at, min: 0, late: false, by: ap.ok.by, nf: 0 });
    // For checking: back with Saniya, Prasad's Given to the counter, given back to the counter, back at the counter; or it fits and
    // went on the bill (Use on this job card)
    for (const x of ['rb', 'gv', 'gb', 'cr']) if (it[x]) ev.push({ kind: x, at: it[x].at, min: 0, late: false, by: it[x].by, nf: 0 });
    if (it.rd && it.add) ev.push({ kind: 'bill', at: it.add.at, min: 0, late: false, by: it.add.by, nf: 0 });
  }
  ev.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const out = [];
  for (const e of ev) {
    const last = out[out.length - 1];
    if (last && last.kind === e.kind) { last.n++; last.nf += e.nf; last.at = e.at; last.min = Math.max(last.min, e.min); last.late = last.late || e.late; if (e.by && !last.by.includes(e.by)) last.by.push(e.by); }
    else out.push({ kind: e.kind, n: 1, nf: e.nf, at: e.at, min: e.min, late: e.late, by: e.by ? [e.by] : [] });
  }
  return out;
}
// Parts overview (the owner): today or this month; the numbers, each person's steps on time and late, today's requests
async function prfOverview(me, p) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  await sqlMode();
  prfTables();
  const st = await staffOf(me), w = prfMe(me, st);
  if (!w.owner) throw fail(403, 'The parts overview is for the owner.');
  try { await prfSync(true); await prfObserve(false); } catch (e) { console.error('bill: parts overview', e.message); }
  const t = now(), T = prfMs(t.ymdHis), month = p === 'month', d0 = t.ymd + ' 00:00:00', from = month ? t.ymd.slice(0, 8) + '01 00:00:00' : d0;
  const reqs = db.all('SELECT * FROM prf_req WHERE gone = 0 AND (pushed >= ? OR done_at IS NULL OR done_at >= ?) ORDER BY id DESC LIMIT 3000', from, from);
  const its = new Map(reqs.map(r => [r.id, []]));
  if (reqs.length) for (const it of db.all(`SELECT * FROM prf_item WHERE rid IN (${reqs.map(r => r.id).join(',')})`)) its.get(it.rid).push(it);
  const V = reqs.map(r => ({ r, v: prfView(r, its.get(r.id), T) }));
  const inP = V.filter(x => x.r.pushed >= from), open = V.filter(x => !x.r.done_at);
  const tiles = { reqs: inP.length, parts: 0, bill: 0, nf: 0, steps: 0, on: 0, late: 0, open: open.length, withNag: 0, withAsk: 0 };
  for (const { v } of inP) for (const it of v.items) {
    tiles.parts++; if (it.st === 'bill') tiles.bill++; if (it.st === 'nf') tiles.nf++;
    for (const s of it.steps) { if (s.skip || (!s.at && !s.late)) continue; tiles.steps++; if (s.late) tiles.late++; else tiles.on++; }
  }
  for (const { v } of open) { tiles.withNag += v.items.filter(x => x.st === 'nag').length; tiles.withAsk += v.items.filter(x => x.st === 'ask' || x.st === 'yes').length; }
  // each person: the steps they finished in the time (counter: on the bill / sent; Nagaraj: arranged / not found)
  const P = new Map(), person = (role, name, ctr) => {
    const key = role + '|' + name;
    if (!P.has(key)) P.set(key, { role, name, ctr: role === 'nag' ? 0 : ctr, reqs: new Set(), bill: 0, on: 0, late: 0, mins: [] });
    return P.get(key);
  };
  const waiting = new Map();
  for (const { r, v } of V) {
    if (r.att_by && r.att_at >= from) person('ctr', r.att_by, prfMe({ name: r.att_by }, null).ctr || r.ctr).reqs.add(r.id);
    for (const it of v.items) for (const s of it.steps) {
      if (s.at && s.at >= from && s.by && s.what !== 'no') {
        const x = person((s.s === 'nag' || s.s === 'eta') && !s.skip ? 'nag' : 'ctr', s.by, prfMe({ name: s.by }, null).ctr || r.ctr);
        x.reqs.add(r.id);
        if (s.what === 'bill') x.bill++;
        // the day a part comes from outside counts on time or late, its days not in the minutes
        if (!s.skip) { if (s.late) x.late++; else x.on++; if (s.s !== 'eta') x.mins.push(s.min); }
      } else if (!s.at && s.late && !r.done_at) {
        const who = s.s === 'nag' || s.s === 'eta' ? 'Nagaraj' : r.ctr ? `Counter ${r.ctr} · ${prfCtr(r.ctr).lab}` : 'A counter';
        waiting.set(who, (waiting.get(who) || 0) + 1);
      }
    }
  }
  const people = [...P.values()].map(x => ({ role: x.role, name: x.name, ctr: x.ctr, lab: x.ctr ? prfCtr(x.ctr).lab : '', reqs: x.reqs.size, bill: x.bill, on: x.on, late: x.late,
    avg: x.mins.length ? Math.round(x.mins.reduce((s, m) => s + m, 0) / x.mins.length) : null }))
    .sort((a, b) => (a.role === 'nag') - (b.role === 'nag') || (a.ctr || 9) - (b.ctr || 9) || a.name.localeCompare(b.name));
  // the month, day by day
  const days = [];
  if (month) {
    const by = new Map();
    for (const { r, v } of inP) {
      const d = r.pushed.slice(0, 10), x = by.get(d) || { d, reqs: 0, parts: 0, bill: 0, nf: 0, on: 0, late: 0 };
      x.reqs++;
      for (const it of v.items) { x.parts++; if (it.st === 'bill') x.bill++; if (it.st === 'nf') x.nf++; for (const s of it.steps) { if (s.skip || (!s.at && !s.late)) continue; if (s.late) x.late++; else x.on++; } }
      by.set(d, x);
    }
    days.push(...[...by.values()].sort((a, b) => (a.d < b.d ? 1 : -1)));
  }
  const list = V.filter(x => x.r.pushed >= d0 || !x.r.done_at).slice(0, 200)
    .map(({ r, v }) => ({ id: r.id, jc: r.jc, plate: r.plate, model: r.model, ...v, tl: prfTimeline(v) }));
  return { p: month ? 'month' : 'today', now: t.ymdHis, today: t.ymd, from, tiles, people, waiting: [...waiting].map(([who, n]) => ({ who, n })), days, list,
    ctrs: PRF_CTR.map(c => ({ n: c.n, lab: c.lab, who: c.who })) };
}
// the flow's tables and start as soon as the bills are on; a look at the billing every minute (parts put on a bill in the
// billing's own pages are seen even when no page here is open)
setTimeout(() => { try { if (isOn()) { prfTables(); prfStart(); } } catch (e) { console.error('bill: parts request flow start', e.message); } }, 8000).unref();
setInterval(() => { try { if (isOn()) prfObserve(false); } catch { /* the next minute */ } }, 60000).unref();
setTimeout(() => { oldDoneAuto(); }, 20000).unref();
setInterval(() => { oldDoneAuto(); }, 600000).unref();

/* ============================== Tray Dispatch (ajax/tray-push.php) ============================== */
// the tray of the bike's bay (auto: tray number = bay) pushed to the floor, with a note
async function trayPush(me, id, notes) {
  const st = await need(me, 'tray');
  if (!(await cols('tray_requests')).length) throw fail(409, 'The billing has no tray dispatch yet.');
  const inv = await invRow(id), jb = jcOf(inv);
  const jc = jb > 0 ? await one(`SELECT ${J(['vehicle_number', 'bay_id'])} FROM job_card WHERE id=${jb} LIMIT 1;`) : null;
  if (!jc) throw fail(404, 'Job card not found');
  const tray = iv(jc.bay_id ?? 0);
  if (!(tray > 0)) throw fail(400, 'Invalid job card or tray number');
  const veh = String(jc.vehicle_number ?? '');
  await mysql(`INSERT INTO tray_requests 
        (job_card_id, vehicle_number, bay_id, tray_number, pushed_by, pushed_by_name, pushed_at, status, notes)
        VALUES (${jb}, ${q(veh)}, ${q(String(jc.bay_id ?? ''))}, ${tray}, ${q(st.e)}, ${q(st.n)}, ${q(now().ymdHis)}, 'PENDING', ${q(String(notes ?? '').slice(0, 500))});`);
  audit(me, 'tray pushed', `Tray ${tray} ${veh} as ${st.n}`);
  return { msg: `Tray ${tray} pushed for ${veh}` };
}
async function trayHistory(me, id) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  await sqlMode();
  if (!(await cols('tray_requests')).length) return { list: [] };
  const inv = await invRow(id), jb = jcOf(inv);
  const r = jb > 0 ? await rows(`SELECT ${J(['id', 'tray_number', 'notes', 'pushed_by_name', 'pushed_at', 'status'])} FROM tray_requests WHERE job_card_id=${jb} ORDER BY id DESC LIMIT 20;`) : [];
  return { list: r.map(x => ({ id: iv(x.id), tray: iv(x.tray_number), notes: String(x.notes ?? ''), by: String(x.pushed_by_name ?? ''), at: String(x.pushed_at ?? ''), st: String(x.status ?? '') })) };
}

/* ============================== ongoing job card bills (pending-invoices.php) ============================== */
async function ongoing(me) {
  if (!isOn()) return { on: false, list: [] };
  await sqlMode();
  const st = await staffOf(me), t = now();
  const onlyToday = st && st.r === 'inventory_staff';
  const list = await rows(`SELECT JSON_OBJECT('id', i.id, 'no', CAST(i.invoice_no AS CHAR), 'date', CAST(i.date AS CHAR), 'time', CAST(i.time AS CHAR), 'cust', CAST(i.customer_name AS CHAR),
      'ph', CAST(i.customer_phone AS CHAR), 'jc', i.job_card_id, 'plate', CAST(jc.vehicle_number AS CHAR), 'make', CAST(jc.make AS CHAR), 'model', CAST(jc.model AS CHAR), 'jst', CAST(jc.status AS CHAR),
      'si', (SELECT MAX(si.id) FROM service_invoice si WHERE si.invoice_id = i.id),
      'items', CAST(COALESCE((SELECT SUM(CAST(ii.selling_price AS DECIMAL(12,2))) FROM invoice_items ii WHERE ii.invoice_id = i.id), 0) AS CHAR),
      'n', (SELECT COUNT(*) FROM invoice_items ii WHERE ii.invoice_id = i.id))
    FROM invoice i LEFT JOIN job_card jc ON jc.id = i.job_card_id
    WHERE i.payment_status = 'PENDING' AND i.job_card_id > 0${onlyToday ? ` AND i.date = ${q(t.dmy)}` : ''} ORDER BY i.id DESC LIMIT 300;`);
  const str = v => String(v ?? '');
  return { on: true, list: list.map(r => ({ id: iv(r.id), no: str(r.no) || '#' + r.id, date: str(r.date), time: str(r.time), cust: str(r.cust), ph: str(r.ph), jc: iv(r.jc),
    plate: str(r.plate), model: [str(r.make), str(r.model)].filter(Boolean).join(' '), jst: str(r.jst), si: iv(r.si), parts: fl(r.items), n: iv(r.n) })) };
}

/* ============================== Ongoing Invoice (pending-invoices.php, Sam 30 Nov) ============================== */
// every bill not paid yet (counter and service), the newest first, with its job card (finalized or not, in / out / time
// taken) and the value of its parts; inventory staff see only today's and have no search, as in the billing
const JCX = ['vehicle_number', 'make', 'model', 'status', 'created_at', 'completed_at', 'mechanic_assigned_at'];
const jcPick = (c, a) => c.map(x => `'${x}', CAST(${a}.\`${x}\` AS CHAR)`).join(', ');
async function pending(me) {
  if (!isOn()) return { on: false, list: [] };
  await sqlMode();
  const st = await staffOf(me), t = now(), onlyToday = !!st && st.r === 'inventory_staff';
  const jx = (await cols('job_card')).filter(x => JCX.includes(x));
  const L = await rows(`SELECT JSON_OBJECT('id', i.id, 'no', CAST(i.invoice_no AS CHAR), 'date', CAST(i.date AS CHAR), 'cust', CAST(i.customer_name AS CHAR),
      'ph', CAST(i.customer_phone AS CHAR), 'jc', jc.id, ${jx.length ? jcPick(jx, 'jc') + ', ' : ''}'si', (SELECT MAX(si.id) FROM service_invoice si WHERE si.invoice_id = i.id))
    FROM invoice i LEFT JOIN job_card jc ON jc.id = i.job_card_id
    WHERE i.payment_status = 'PENDING'${onlyToday ? ` AND i.date = ${q(t.dmy)}` : ''} ORDER BY i.id DESC;`);
  // the parts of these bills, added up here (the billing: SUM, COUNT and who added them, per bill)
  const ids = L.map(r => iv(r.id)).filter(n => n > 0), by = new Map();
  for (let k = 0; k < ids.length; k += 500) {
    const part = ids.slice(k, k + 500);
    for (const r of await rows(`SELECT JSON_OBJECT('b', ii.invoice_id, 'sp', CAST(ii.selling_price AS CHAR), 'by', CAST(ii.added_by_name AS CHAR))
        FROM invoice_items ii WHERE ii.invoice_id IN (${part.join(',')}) ORDER BY ii.id ASC;`)) {
      const b = iv(r.b), x = by.get(b) || { total: 0, n: 0, by: [] };
      x.total += fl(r.sp); x.n++; const who = String(r.by ?? ''); if (who !== '' && !x.by.includes(who)) x.by.push(who); by.set(b, x);
    }
  }
  const str = v => String(v ?? '');
  return { on: true, today: onlyToday ? t.dmy : '', search: !onlyToday, list: L.map(r => { const x = by.get(iv(r.id)) || { total: 0, n: 0, by: [] };
    return { id: iv(r.id), no: str(r.no) || '#' + iv(r.id), date: str(r.date), cust: str(r.cust), ph: str(r.ph), jc: iv(r.jc), plate: str(r.vehicle_number).toUpperCase(),
      model: [str(r.make), str(r.model)].filter(Boolean).join(' '), jst: str(r.status), si: iv(r.si), in: str(r.created_at), out: str(r.completed_at), start: str(r.mechanic_assigned_at),
      parts: R(x.total), n: x.n, by: x.by.join(', ') }; }) };
}
// View Parts of one bill (pending-invoices.php get_parts)
async function pendingParts(me, id) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  await sqlMode();
  const ic = await cols('invoice_items');
  const nm = ic.includes('name') ? "COALESCE(NULLIF(ii.name,''), p.name, '(Unknown)')" : "COALESCE(p.name, '(Unknown)')";
  const L = await rows(`SELECT JSON_OBJECT('qty', CAST(ii.qty AS CHAR), 'sp', CAST(ii.selling_price AS CHAR), 'mrp', CAST(ii.goods_price AS CHAR), 'by', CAST(ii.added_by_name AS CHAR),
      'name', CAST(${nm} AS CHAR), 'brand', CAST(COALESCE(p.brand, '') AS CHAR), 'serial', CAST(COALESCE(p.serial_no, '') AS CHAR))
    FROM invoice_items ii LEFT JOIN cms_products p ON p.id = ii.product_id WHERE ii.invoice_id = ${idOf(id)} ORDER BY ii.id ASC;`);
  const str = v => String(v ?? '');
  return { list: L.map(r => ({ name: str(r.name), brand: str(r.brand), serial: str(r.serial), qty: iv(r.qty), mrp: fl(r.mrp), sp: fl(r.sp), by: str(r.by) })) };
}
// its search (search_service): job cards by bike number (spaces, - and _ taken out) or by phone, the 15 newest, with their bill
async function svcSearch(me, text) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  await sqlMode();
  const raw = String(text ?? '').trim(), clean = raw.replace(/[^A-Za-z0-9]/g, '');
  if (raw === '') return { q: '', list: [] };
  const want = ['vehicle_number', 'name', 'phone', 'make', 'model', 'service_type', 'status', 'created_at', 'completed_at', 'mechanic_assigned_at'];
  const jx = (await cols('job_card')).filter(x => want.includes(x));
  const L = await rows(`SELECT JSON_OBJECT('jc', jc.id, ${jx.length ? jcPick(jx, 'jc') + ', ' : ''}'inv', i.id, 'st', CAST(i.payment_status AS CHAR), 'no', CAST(i.invoice_no AS CHAR),
      'amt', CAST(COALESCE((SELECT SUM(CAST(ii.selling_price AS DECIMAL(12,2))) FROM invoice_items ii WHERE ii.invoice_id = i.id), 0) AS CHAR))
    FROM job_card jc LEFT JOIN invoice i ON i.job_card_id = jc.id
    WHERE REPLACE(REPLACE(REPLACE(jc.vehicle_number,' ',''),'-',''),'_','') LIKE ${q('%' + clean + '%')}
       OR jc.phone LIKE ${q('%' + raw + '%')}
    ORDER BY jc.id DESC LIMIT 15;`);
  const str = v => String(v ?? '');
  return { q: raw, list: L.map(r => ({ jc: iv(r.jc), plate: str(r.vehicle_number).toUpperCase(), name: str(r.name), phone: str(r.phone), model: [str(r.make), str(r.model)].filter(Boolean).join(' '),
    service: str(r.service_type), status: str(r.status), in: str(r.created_at), out: str(r.completed_at),
    bill: iv(r.inv) > 0 ? { id: iv(r.inv), st: str(r.st), no: str(r.no) || '#' + iv(r.inv), amt: fl(r.amt) } : null })) };
}

/* ============================== lock ============================== */
async function lock(me, id, on) {
  await need(me, 'lock');
  await invRow(id);
  await mysql(`UPDATE invoice SET is_locked=${on ? 1 : 0} WHERE id=${id};`);
  audit(me, on ? 'bill locked' : 'bill unlocked', String(id));
  soon();
  return {};
}

/* ============================== today's bills (create-invoice.php) ============================== */
async function today(me) {
  if (!isOn()) return { on: false, list: [] };
  await sqlMode();
  const t = now(), st = await staffOf(me).catch(() => null);
  const list = await rows(`SELECT JSON_OBJECT('id', i.id, 'no', CAST(i.invoice_no AS CHAR), 'time', CAST(i.time AS CHAR), 'cust', CAST(i.customer_name AS CHAR), 'ph', CAST(i.customer_phone AS CHAR),
      'type', CAST(i.type AS CHAR), 'st', CAST(i.payment_status AS CHAR), 'total', CAST(i.total_amount AS CHAR), 'jc', CAST(i.job_card_id AS CHAR), 'by', CAST(i.created_by_name AS CHAR),
      'items', CAST(COALESCE((SELECT SUM(CAST(ii.selling_price AS DECIMAL(12,2))) FROM invoice_items ii WHERE ii.invoice_id = i.id), 0) AS CHAR),
      'n', (SELECT COUNT(*) FROM invoice_items ii WHERE ii.invoice_id = i.id))
    FROM invoice i WHERE i.date = ${q(t.dmy)} ORDER BY i.id DESC;`);
  return { on: true, date: t.dmy, me: st ? { name: st.n, role: st.r } : null, ctr: ctrStaff(me, st), list: list.map(r => ({ id: iv(r.id), no: String(r.no ?? '') || '#' + r.id, time: String(r.time ?? ''), cust: String(r.cust ?? ''), ph: String(r.ph ?? ''),
    type: TYPE[r.type] || String(r.type ?? ''), st: String(r.st ?? ''), amt: fl(r.items) > 0 ? fl(r.items) : fl(r.total), jc: iv(r.jc), by: String(r.by ?? ''), n: iv(r.n) })) };
}

/* ============================== the WhatsApp bill (pay.php bikesurgeon_send_whatsapp_bill) ============================== */
const WA = new Map();
const waKey = () => env('SMARTPING_API_KEY').replace(/^["'\s]+|["'\s]+$/g, '');
const WAC = () => ({ node: env('BILL_WA_NODE') || '/usr/bin/node', script: env('BILL_WA_RENDER') || '/home/bill-renderer/render-bill.js',
  dir: env('BILL_WA_DIR') || '/home/bikesurgeon-billing/htdocs/billing.bikesurgeon.online/bills', pub: (env('BILL_WA_PUBLIC') || 'https://billing.bikesurgeon.online/bills').replace(/\/+$/, ''),
  site: (env('BILL_WA_SITE') || 'https://billing.bikesurgeon.online').replace(/\/+$/, ''), url: env('SMARTPING_API_URL') || 'https://backend.api-wa.co/campaign/smartping/api/v2' });
function waReady() {
  const c = WAC(), why = [];
  if (waKey().length < 16) why.push('no SmartPing key in the panel .env');
  try { fs.accessSync(c.script, fs.constants.R_OK); } catch { why.push('the bill picture maker is not at ' + c.script); }
  try { fs.accessSync(c.node, fs.constants.X_OK); } catch { why.push('node is not at ' + c.node); }
  try { fs.accessSync(c.dir, fs.constants.W_OK); } catch { why.push('the bills folder cannot be written'); }
  return { ok: !why.length, why: why.join('; ') };
}
function postJson(url, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url), data = Buffer.from(JSON.stringify(body));
    const r = https.request({ method: 'POST', hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, headers: { 'Content-Type': 'application/json', 'Content-Length': data.length }, timeout: 15000 }, res => {
      let t = ''; res.setEncoding('utf8'); res.on('data', c => { if (t.length < 4000) t += c; }); res.on('end', () => resolve({ code: res.statusCode, text: t }));
    });
    r.on('timeout', () => r.destroy(new Error('SmartPing did not answer in 15 s')));
    r.on('error', reject); r.end(data);
  });
}
async function waBill(id, si = 0) {
  const ok = waReady();
  if (!ok.ok) { WA.set(id, { ok: false, why: ok.why, at: C.stamp(C.now()) }); return; }
  const c = WAC(), inv = await invRow(id), { calc } = await calcOf(id, inv);
  const no = !empty(inv.invoice_no) ? String(inv.invoice_no) : 'BS2627/' + id;
  const file = `bill_${id}_${now().unix}.jpg`, out = path.join(c.dir, file);
  const page = si > 0 ? `${c.site}/print-invoice-service.php?id=${si}` : `${c.site}/print-thermal.php?id=${id}`;   // a job card bill: the service bill with its labour
  await new Promise(resolve => execFile(c.node, [c.script, page, out], { timeout: 90000 }, () => resolve()));
  if (!fs.existsSync(out)) throw new Error('the bill picture was not made');
  const phone = '+91' + String(inv.customer_phone ?? '').replace(/[^0-9]/g, ''), cname = String(inv.customer_name ?? '');
  const r = await postJson(c.url, { apiKey: waKey(), campaignName: 'bill_receipt_live', destination: phone, userName: cname, source: 'post-payment',
    media: { url: `${c.pub}/${file}`, filename: file }, templateParams: [cname, B.nf(calc ? calc.net_payable : 0, 2), no] });
  const good = r.code >= 200 && r.code < 300;
  WA.set(id, { ok: good, why: good ? '' : `SmartPing answered ${r.code}`, at: C.stamp(C.now()) });
  db.run('INSERT INTO audit_log (at, action, detail) VALUES (?,?,?)', C.stamp(C.now()), good ? 'WhatsApp bill sent' : 'WhatsApp bill failed', `${no}${good ? '' : ': ' + r.code}`);
}

/* ============================== Settings (owner) ============================== */
function audit(me, action, detail) {
  try { db.run('INSERT INTO audit_log (at, account_id, action, collection, detail) VALUES (?,?,?,?,?)', C.stamp(C.now()), me && me.id || null, action, 'bills', String(detail).slice(0, 300)); } catch { /* the bill is saved anyway */ }
}
async function settings() {
  const out = { ready: ready(), on: isOn(), wa: { on: waOn(), ...waReady() }, backup: env('BILL_BACKUP') || '', login: env('BILL_DB_USER') || '', staff: [], accounts: [], err: '' };
  const accs = db.all("SELECT id, name, role FROM accounts WHERE active = 1 ORDER BY CASE role WHEN 'owner' THEN 0 ELSE 1 END, name");
  let list = [];
  if (out.ready) { try { await sqlMode(); list = await billStaff(true); } catch (e) { out.err = e.message; } }
  const m = staffMap(), act = list.filter(s => s.s === 'active');
  out.staff = act.map(s => ({ id: s.id, name: s.n, role: s.r }));
  out.accounts = accs.map(a => {
    const k = String(a.id), set = Object.hasOwn(m, k), auto = set ? null : autoMatch(a, act), id = set ? iv(m[k]) : auto ? auto.id : 0;
    return { id: a.id, name: a.name, role: a.role, staff: id, auto: !set && !!auto, set };
  });
  return out;
}
async function saveSettings(me, b) {
  if (b.map && typeof b.map === 'object') {
    const m = staffMap();
    for (const [k, v] of Object.entries(b.map)) { if (!/^\d+$/.test(k)) continue; if (v === null || v === 'auto') delete m[k]; else m[k] = Math.max(0, iv(v)); }
    db.setSetting('bill_staff', JSON.stringify(m));
    audit(me, 'billing staff names', JSON.stringify(b.map).slice(0, 200));
  }
  if (b.wa === 'on' || b.wa === 'off') { db.setSetting('bill_wa', b.wa); audit(me, 'WhatsApp bill ' + b.wa, ''); }
  if (b.on === 'on') {
    if (!ready()) throw fail(409, 'First run on the server: bash /root/bs-erp-update.sh billing (it makes the bill login and takes a database backup).');
    MODE = null; await sqlMode();
    await mysql('SELECT COUNT(*) FROM invoice;');
    db.setSetting('bill_write', 'on'); audit(me, 'bills in the ERP ON', '');
  } else if (b.on === 'off') { db.setSetting('bill_write', 'off'); audit(me, 'bills in the ERP OFF', ''); }
  // every open page asks again (its New invoice button and bill pages follow the switch at once)
  if (b.on === 'on' || b.on === 'off') db.setSetting('revision', Number(db.setting('revision', '0')) + 1);
  return settings();
}
const state = () => ({ on: isOn(), ready: ready() });

module.exports = { isOn, ready, state, settings, saveSettings, create, view, addItem, scan, search, setQty, removeItem, nameOf, customer, billTo, pay, lock, reopen, jcReopen, today,
  createJc, openJc, ctrStaff, jcSearch, finalize, ongoing, pending, pendingParts, svcSearch, partsCount, requests, orderPart, toBill, attend, markDone, oldDone, approveReturn, delRequest, prHistory, assign, unassign, weekly, itemAct, trayPush, trayHistory,
  prfAttend, prfOpen, prfNis, prfSend, prfArranged, prfAsk, prfNotFound, prfMark, prfOverview, prfConfirm, prfSan, prfStkTok, prfStkInfo, prfStkDone, prfStkMan,
  prfReady, prfBack, prfGiveBack, prfCtrBack,
  brandDiscAll, brandDisc, ppList, ppSave, ppItems,
  // for the tests
  gstSplit, unitOf, le0, R, ps, prPart, prTwins, dosBrand, prOnBill, prfMe, prfSteps, prfMs, prfStr,
  // for counter.js and reports.js (update 26)
  _: { mysql, rows, one, cells, q, J, sqlMode, invRow, calcOf, need, staffOf, newBill, svcStaff, now, audit, cols, unitOf, PCOLS, R, ps, guard, editable, waReady, WAC, postJson, waKey, waOn,
    customerSql, isCounter, jcOf, soon, settle, TYPE, totals, removeItem, writeOff, approveReturn, prfTables, prfMe, prfCtr, prfSt, prfDoneCheck, PRF_CTR, fail, iv, ptrim, mbCut, WS } };
