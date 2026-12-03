// server/mlwrite.js — Moto Lab bills made in this panel, saved in the Moto Lab billing database (update 17, 29 Nov 2026).
//
// Sam (29 Nov, "OK start"): the Moto Lab makes its bills in its own panel, in its own database and its own number series
// (ML<fy>/NNN). The owner's switch on New bill; OFF (the default) = nothing here writes anything.
// Every write is the Moto Lab billing's own PHP (the 2 Nov copy) line by line: the same rows, the same text in each column,
// the same number series and the same stock moves:
//   add-invoice-process.php       a new PENDING bill (Regular User / Mechanic / Wholeseller), number ML<fy>/NNN
//   ajax/search_products.php      the item search and the barcode scan (one match is added, more = pick one)
//   ajax/add_to_invoice.php       an item at its selling price (net_cost_price, else the MRP), stock - 1; the same item again = qty + 1
//   ajax/delete_invoice_item.php  an item taken out: its stock comes back
//   bill-details.php              Save Labour (the bill's labour rows are replaced); fetch_user.php (the name of a known phone)
//   update-user.php               the customer: the user table, name, phone, special discount %, GSTIN
//   pay.php                       cash, UPI, card or split (cash + UPI): today's prices locked on the bill, the net payable,
//                                 paid at, who collected it
//   print_invoice.php             the A4 tax invoice
// Fixes told to Sam: a paid bill is never changed (the PHP still let items, labour and the special discount change after the
// payment; here only its GSTIN can be saved, like the PHP's "Update GST Number Only"); a known customer's saved address is
// kept (the PHP's form wrote the bill's previous address over it); a split is cash + the rest by UPI, so it always adds up to
// the bill; a bill without items or labour is not paid; a scanned item that is out of stock says so (the PHP said "added").
// The bill's tables are never changed in shape (no ALTER, no CREATE): the PHP's pay.php adds missing columns, here a missing
// column is only left out.
// .env: ML_BILL_USER + ML_BILL_PASS (a login that may change only the Moto Lab bill tables: bash /root/bs-erp-update.sh
// billing makes it), and the lines mldb.js reads (OLD_DB_ML, OLD_DB_HOST, OLD_DB_PORT, OLD_DB_PUBKEY, MYSQL_BIN).
'use strict';
const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');
const C = require('./clock');
const mldb = require('./mldb');

const env = k => String(process.env[k] || '').trim();
const fail = (status, msg) => Object.assign(new Error(msg), { status });

/* ============================== the switch ============================== */
const ready = () => !!(mldb.on() && env('ML_BILL_USER') && process.env.ML_BILL_PASS);
const wanted = () => db.setting('bill_write', 'off') === 'on';
const isOn = () => ready() && wanted();

/* ============================== PHP behaviour (as the admin panel's billing.js) ============================== */
const PHP_WS = ' \t\n\r\0\x0B';
const ptrim = (v, ch = PHP_WS) => {                                  // trim()
  const s = v == null ? '' : String(v); let a = 0, b = s.length;
  while (a < b && ch.includes(s[a])) a++;
  while (b > a && ch.includes(s[b - 1])) b--;
  return s.slice(a, b);
};
const NUMRE = /^[ \t\n\r\v\f]*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/;
function fl(v) {                                                     // (float) / floatval()
  if (v == null || v === false) return 0;
  if (v === true) return 1;
  if (typeof v === 'number') return v;
  const m = NUMRE.exec(String(v)); if (!m) return 0;
  const n = Number(m[1]); return Number.isFinite(n) ? n : 0;
}
const iv = v => { const n = Math.trunc(fl(v)); return Object.is(n, -0) ? 0 : n; };   // intval()
const pow10 = p => (p >= 0 && p <= 22 ? Number('1e' + p) : Math.pow(10, p));
const rhelp = x => (x >= 0 ? Math.floor(x + 0.5) : Math.ceil(x - 0.5));
function rp(value, places = 2) {                                     // round() of PHP 8.3
  value = Number(value);
  if (!Number.isFinite(value) || value === 0) return value || 0;
  const precPlaces = 14 - Math.floor(Math.log10(Math.abs(value)));
  const f1 = pow10(Math.abs(places));
  let t;
  if (precPlaces > places && precPlaces - 15 < places) {
    let use = precPlaces < -60 ? -60 : precPlaces;
    t = rhelp(use >= 0 ? value * pow10(use) : value / pow10(-use));
    use = Math.max(-60, places - use);
    t = t / pow10(Math.abs(use));
  } else {
    t = places >= 0 ? value * f1 : value / f1;
    if (Math.abs(t) >= 1e15) return value;
  }
  t = rhelp(t);
  t = places > 0 ? t / f1 : t * f1;
  return Object.is(t, -0) ? 0 : t;
}
const empty = v => v == null || v === false || v === '' || v === '0' || v === 0;
const upA = v => String(v ?? '').replace(/[a-z]+/g, m => m.toUpperCase());       // strtoupper()
const lowA = v => String(v ?? '').replace(/[A-Z]+/g, m => m.toLowerCase());      // strtolower()
const pstr = v => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(14)))) : v == null ? '' : String(v));   // "$float"
const PNUM = /^[ \t\n\r\v\f]*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[ \t\n\r\v\f]*$/;
const le0 = v => (v == null ? true : PNUM.test(String(v)) ? Number(String(v).trim()) <= 0 : String(v) <= '0');   // PHP 8: $v <= 0
function nf(v, dec = 0, dp = '.', ts = ',') {                       // number_format()
  let x = rp(fl(v), dec); const neg = x < 0 && rp(Math.abs(x), dec) !== 0; x = Math.abs(x);
  const [i, f] = x.toFixed(dec).split('.');
  return (neg ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, ts) + (dec > 0 ? dp + f : '');
}
const mbCut = (s, n) => Array.from(s).slice(0, n).join('');
const pad = n => String(n).padStart(2, '0');
const nk = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
function now() {                                                     // date() of the billing (Asia/Kolkata)
  const d = C.now(), h = d.getHours(), hms = `${pad(h)}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return { dmy: C.dmy(d), dd: pad(d.getDate()), mm: pad(d.getMonth() + 1), yy: String(d.getFullYear()), month: d.getMonth() + 1, year: d.getFullYear(),
    his: `${pad(((h + 11) % 12) + 1)}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${h < 12 ? 'am' : 'pm'}`,      // date('h:i:sa')
    ymdHis: `${C.ymd(d)} ${hms}` };                                                                                // date('Y-m-d H:i:s')
}

/* ============================== the Moto Lab database, with the bill login ============================== */
// The SQL goes in on stdin; the mysql program stops at the first error, so START TRANSACTION ... COMMIT is all or nothing.
function mysql(sql) {
  const args = ['-h', env('OLD_DB_HOST') || '127.0.0.1', '-P', env('OLD_DB_PORT') || '3306', '-u', env('ML_BILL_USER'),
    '--batch', '--raw', '--skip-column-names', '--default-character-set=utf8mb4',
    ...(env('OLD_DB_PUBKEY') === '0' ? [] : ['--get-server-public-key']), env('OLD_DB_ML')];
  return new Promise((resolve, reject) => {
    const ch = execFile(env('MYSQL_BIN') || 'mysql', args, { env: { ...process.env, MYSQL_PWD: process.env.ML_BILL_PASS || '' }, maxBuffer: 64 * 1024 * 1024, timeout: 30000 },
      (e, out, errOut) => e ? reject(fail(424, 'The Moto Lab database answered: ' + String(errOut || e.message).replace(/\s+/g, ' ').trim().slice(0, 220))) : resolve(out));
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
const TABLES = ['invoice', 'invoice_items', 'cms_products', 'user', 'customers', 'system_users', 'ml_invoice_labour'];
async function cols(t) {
  if (!COLS.map || Date.now() - COLS.at > 600000) {
    const out = await mysql(`SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${TABLES.map(x => `'${x}'`).join(',')}) ORDER BY TABLE_NAME, ORDINAL_POSITION;`);
    const map = new Map();
    for (const l of out.split('\n')) { const [a, b] = l.replace(/\r$/, '').split('\t'); if (a && b) { if (!map.has(a)) map.set(a, []); map.get(a).push(b); } }
    COLS = { at: Date.now(), map };
  }
  return COLS.map.get(t) || [];
}
// after a write: this panel reads the Moto Lab database again now (its lists, Today), not at its next round
function soon() { try { require('./oldlink').pull(true).catch(() => {}); } catch { /* the next round reads it */ } }
const audit = (me, action, detail) => {
  try { db.run('INSERT INTO audit_log (at, account_id, who, action, detail) VALUES (?,?,?,?,?)', C.stamp(C.now()), me.id, me.name, action, detail || null); }
  catch (e) { console.error('Moto Lab bill log:', e.message); }
};

/* ============================== who makes the bill ============================== */
// The Moto Lab billing knows its staff by system_users (login.php: user_name = full_name, user_email = email, user_role =
// role). Each login of this panel that makes bills is tied to one of them: by the same name on its own, or as the owner
// sets it on New bill (0 = this login makes no bills). The password column is never read.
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
  return byFirst.length === 1 ? byFirst[0] : null;
}
async function staffOf(me) {
  const list = (await billStaff()).filter(s => s.s === 'active'), m = staffMap(), k = String(me.id);
  if (Object.hasOwn(m, k)) return iv(m[k]) > 0 ? list.find(s => s.id === iv(m[k])) || null : null;
  return autoMatch(me, list);
}
// bill-details.php: the customer and the payment are for reception, the owner and the manager ($is_reception)
const RECEPTION = ['reception', 'owner', 'manager'];
async function need(me, what) {
  if (!isOn()) throw fail(409, 'Making Moto Lab bills here is switched off. The owner switches it on in New bill > Bill settings.');
  await sqlMode();
  const st = await staffOf(me);
  if (what === 'see') return st;
  if (!st) throw fail(403, 'Your login is not linked to a Moto Lab staff name yet. The owner links it in New bill > Bill settings.');
  if (what === 'pay' && !RECEPTION.includes(st.r)) throw fail(403, `${st.n} is ${st.r || 'staff'}: the customer and the payment are for reception, the manager or the owner.`);
  return st;
}
const link = st => (st ? { n: st.n, r: st.r, pay: RECEPTION.includes(st.r) } : null);

/* ============================== customer orders (MA-…) used on a bill (update 26, Sam 3 Dec) ============================== */
// Sam (3 Dec): the advance of a customer order comes off its final bill by itself. The bill page lists the open orders of the
// bill's mobile (or one found by name, mobile or MA number); "Use on this bill" links one, the advance comes off and only the
// balance is collected. The billing's tables know no advance, so the bill is saved paid in full with its real cash and UPI
// parts (advance + balance); this panel counts the advance on the day it was taken and only the balance on the bill's day.
let STORE = null, MOTO = null;
const store = () => STORE || (STORE = require('./store'));
const moto = () => MOTO || (MOTO = require('./motolab'));
const ordersOf = () => { try { return store().read('orders') || []; } catch { return []; } };
const openOrder = o => !!o && (o.st === 'ordered' || o.st === 'arrived');
const linkedOf = (id, L = ordersOf()) => L.find(o => o.link && o.link.id === id && openOrder(o)) || null;
const usedOn = (no, L = ordersOf()) => L.find(o => o.linked && o.bill === no) || null;
const ordOut = o => ({ no: o.no, date: o.date, at: o.at || '', cust: o.cust, ph4: String(o.ph || '').slice(-4), what: o.what, qty: o.qty, total: o.total, adv: o.adv, mode: o.mode,
  cash: o.cash || 0, st: o.st, eta: o.eta || '', bill: o.link ? o.link.no : o.bill || '' });
// one change of the orders list, sent on like the portal's own changes (links.js: the accountant and the admin panel)
function saveOrders(me, L, before, after) {
  const S = store();
  db.tx(() => { S.write('orders', L, me.name || ''); S.bump(); try { require('./links').queue({ orders: before }, { orders: after }); } catch (e) { console.error('orders link', e.message); } });
  try { require('./links').flush().catch(() => {}); } catch { /* sent with the next round */ }
}
async function findOrders(me, text) {
  await need(me, 'see');
  const t = String(text ?? '').trim().toLowerCase(), d = t.replace(/\D/g, '');
  if (t.length < 2) return { list: [] };
  const list = ordersOf().filter(openOrder).filter(o => o.no.toLowerCase() === t || o.no.toLowerCase().endsWith('-' + t.replace(/^ma-?/, '').padStart(4, '0'))
    || (d.length >= 4 && String(o.ph || '').includes(d)) || String(o.cust || '').toLowerCase().includes(t));
  return { list: list.slice(0, 12).map(ordOut) };
}
async function useOrder(me, id, b) {
  const st = await need(me, 'pay');
  const inv = await invRow(id); guard(inv);
  const no = String(b.no ?? '').trim().toUpperCase();
  const L = ordersOf(), o = L.find(x => x.no === no);
  if (!o) throw fail(404, 'No such customer order.');
  if (!openOrder(o)) throw fail(409, `${o.no} is ${o.st}: only an open order can be used on a bill.`);
  if (o.link && o.link.id !== id) throw fail(409, `${o.no} is already on bill ${o.link.no}. Remove it there first.`);
  const other = linkedOf(id, L); if (other && other.no !== o.no) throw fail(409, `This bill already has ${other.no}. Remove it first.`);
  const ph = String(inv.customer_phone ?? '').trim();
  if (/^\d{10}$/.test(ph) && o.ph && ph !== o.ph && !b.force) throw fail(409, `${o.no} is for mobile ending ${o.ph.slice(-4)}, this bill is for ${ph.slice(-4)}. Use it anyway?`);
  const notes = [];
  // a bill without its customer yet takes the order's customer
  if (!/^\d{10}$/.test(ph) && /^\d{10}$/.test(String(o.ph || ''))) {
    try { await customer(me, id, { name: o.cust, phone: o.ph, gst: String(inv.customer_gst ?? ''), disc: inv.special_discount == null ? '' : String(inv.special_discount) }); notes.push('customer filled'); }
    catch (e) { notes.push('save the customer yourself (' + e.message + ')'); }
  }
  // the ordered item, when it is a billing item and not on the bill yet
  if (o.item != null && iv(o.item) > 0) {
    const have = await one(`SELECT JSON_OBJECT('q', CAST(COALESCE(SUM(quantity), 0) AS CHAR)) FROM invoice_items WHERE invoice_id = ${id} AND product_id = ${iv(o.item)};`);
    if (!(iv(have && have.q) > 0)) {
      let n = 0;
      try { for (let i = 0; i < Math.min(20, Math.max(1, iv(o.qty))); i++) { await addItem(me, id, iv(o.item)); n++; } }
      catch (e) { notes.push(`add the item yourself (${e.message === 'Out of stock' ? 'its stock is 0: add its stock first' : e.message})`); }
      if (n) notes.push(`${n} × item added`);
    }
  }
  // read again (the steps above took a moment): the order may have changed meanwhile
  const L2 = ordersOf(), o2 = L2.find(x => x.no === no);
  if (!openOrder(o2)) throw fail(409, `${no} changed meanwhile: open the bill again.`);
  if (o2.link && o2.link.id !== id) throw fail(409, `${no} is already on bill ${o2.link.no}.`);
  const before = [JSON.parse(JSON.stringify(o2))];
  o2.link = { id, no: mlNo(inv), at: C.stamp(C.now()), by: st.n };
  saveOrders(me, L2, before, [o2]);
  audit(me, 'Moto Lab order on a bill', `${o.no} on ${mlNo(inv)} as ${st.n}`);
  soon();
  return { msg: `${o.no}: the advance ₹${nf(o.adv, 0)} comes off this bill${notes.length ? ' · ' + notes.join(' · ') : ''}.` };
}
async function dropOrder(me, id) {
  const st = await need(me, 'pay');
  const inv = await invRow(id); guard(inv);
  const L = ordersOf(), o = linkedOf(id, L);
  if (!o) return { msg: 'No order on this bill.' };
  const before = [JSON.parse(JSON.stringify(o))];
  delete o.link;
  saveOrders(me, L, before, [o]);
  audit(me, 'Moto Lab order off a bill', `${o.no} off ${mlNo(inv)} as ${st.n}`);
  return { msg: `${o.no} removed from this bill. The order stays open.` };
}
// the advance used on a bill and what is left: A (comes off), due (collected now), back (an advance above the bill, given back)
const advOn = (o, net) => { const A = rp(Math.min(fl(o.adv), Math.max(0, net)), 2); return { A, due: rp(Math.max(0, net - A), 2), back: rp(Math.max(0, fl(o.adv) - net), 2) }; };

/* ============================== one bill (includes/ml-invoice-calc.php) ============================== */
const TYPE = { U: 'Regular User', M: 'Mechanic', W: 'Wholeseller' };
const IT_COLS = ['id', 'invoice_id', 'product_id', 'product_name', 'description', 'quantity', 'rate', 'amount'];
const PR_COLS = ['id', 'name', 'hsn', 'serial_no', 'gross_selling_price', 'net_cost_price', 'tax_rate'];
const LB_COLS = ['id', 'invoice_id', 'labour_name', 'labour_amount'];
const idOf = v => { const n = iv(v); if (!(n > 0) || !/^\d+$/.test(String(v))) throw fail(400, 'No such bill.'); return n; };
async function invRow(id) {
  const r = await one(`SELECT ${J(await cols('invoice'))} FROM \`invoice\` WHERE id = ${id};`);
  if (!r) throw fail(404, 'Bill not found.');
  return r;
}
const isPaid = inv => upA(ptrim(inv.payment_status ?? '')) === 'PAID';
function guard(inv) { if (isPaid(inv)) throw fail(409, 'This bill is paid: it cannot be changed.'); }
// the number as the billing shows it (getMLInvoiceNum)
function mlNo(inv) {
  const raw = ptrim(inv.invoice_no ?? '');
  if (raw !== '') return raw.replace(/^BS/, 'ML');
  const m = /^\s*(\d{1,2})-(\d{1,2})-(\d{4})/.exec(String(inv.date ?? '')), d = C.now();
  const mo = m ? Number(m[2]) : d.getMonth() + 1, y = m ? Number(m[3]) : d.getFullYear(), yy = n => String(n).slice(2, 4);
  return 'ML' + (mo >= 4 ? yy(y) + yy(y + 1) : yy(y - 1) + yy(y)) + '/' + String(inv.id).padStart(3, '0');
}
// ml_invoice_build(): the parts at today's price (the saved price once paid, or when the item was deleted), MRP, margin,
// GST inside the price, the labour (GST 18% inside), the special discount % of the parts, the net payable
function build(inv, itemRows, prods, labourRows) {
  const P = new Map(prods.map(p => [iv(p.id), p]));
  const paid = isPaid(inv), frozen = paid && inv.net_payable != null && inv.net_payable !== '';
  const parts = [], ps = { mrp: 0, discount: 0, taxable: 0, gst: 0, total: 0, qty: 0 };
  for (const r of itemRows) {
    const qty = iv(r.quantity); if (qty <= 0) continue;
    const p = P.get(iv(r.product_id)) || null;
    const saved = rp(fl(r.rate), 2), cur = rp(fl(p ? p.net_cost_price : 0), 2), ok = !!p && cur > 0;
    let unit, total;
    if (frozen || !ok) { unit = saved; total = rp(fl(r.amount), 2) || rp(saved * qty, 2); } else { unit = cur; total = rp(cur * qty, 2); }
    let mrpUnit = rp(fl(p ? p.gross_selling_price : 0), 2); if (mrpUnit < unit) mrpUnit = unit;
    const gross = rp(mrpUnit * qty, 2), disc = Math.max(0, rp(gross - total, 2));
    let tr = fl(p && p.tax_rate != null ? p.tax_rate : 18); if (tr > 0 && tr < 1) tr *= 100;
    if (![5, 12, 18, 28].includes(rp(tr, 0)) || Math.abs(tr - rp(tr, 0)) > 0.01) tr = 18;
    const taxable = rp(total / (1 + tr / 100), 2), gst = rp(total - taxable, 2), cgst = rp(gst / 2, 2), sgst = rp(gst - cgst, 2);
    parts.push({ rid: iv(r.id), pid: iv(r.product_id), name: p && !empty(p.name) ? String(p.name) : String(r.product_name ?? ''), desc: String(r.description ?? ''),
      hsn: p && !empty(p.hsn) ? String(p.hsn) : '', partNo: p && !empty(p.serial_no) ? String(p.serial_no) : '', qty, unit, mrp: mrpUnit, gross, disc, taxable, gstRate: tr, gst, cgst, sgst, total });
    ps.mrp += gross; ps.discount += disc; ps.taxable += taxable; ps.gst += gst; ps.total += total; ps.qty += qty;
  }
  for (const k of ['mrp', 'discount', 'taxable', 'gst', 'total']) ps[k] = rp(ps[k], 2);
  const labour = [], ls = { taxable: 0, gst: 0, total: 0 };
  for (const r of labourRows) {
    const price = rp(fl(r.labour_amount), 2), taxable = rp(price / 1.18, 2);
    labour.push({ id: iv(r.id), name: String(r.labour_name ?? ''), price });
    ls.taxable += taxable; ls.gst += rp(price - taxable, 2); ls.total += price;
  }
  for (const k of Object.keys(ls)) ls[k] = rp(ls[k], 2);
  const sdPct = fl(inv.special_discount ?? 0), sd = sdPct > 0 ? rp(ps.total * sdPct / 100, 2) : 0, wallet = rp(fl(inv.wallet_used ?? 0), 2);
  const net = frozen ? rp(fl(inv.net_payable), 2) : rp(ps.total - sd - wallet + ls.total, 2);
  return { parts, ps, labour, ls, sdPct, sd, wallet, net, paid, frozen };
}
async function calcOf(ids, invs) {
  const list = ids.join(',');
  const items = await rows(`SELECT ${J(IT_COLS)} FROM \`invoice_items\` WHERE invoice_id IN (${list}) ORDER BY invoice_id, id;`);
  const pids = [...new Set(items.map(r => iv(r.product_id)).filter(n => n > 0))];
  const prods = pids.length ? await rows(`SELECT ${J(PR_COLS)} FROM \`cms_products\` WHERE id IN (${pids.join(',')});`) : [];
  const lab = await rows(`SELECT ${J(LB_COLS)} FROM \`ml_invoice_labour\` WHERE invoice_id IN (${list}) ORDER BY invoice_id, id;`);
  const by = (a, id) => a.filter(r => iv(r.invoice_id) === id);
  return new Map(invs.map(v => [iv(v.id), build(v, by(items, iv(v.id)), prods, by(lab, iv(v.id)))]));
}
const calcOne = async (id, inv) => (await calcOf([id], [inv])).get(id);

async function view(id, me) {
  const st = await need(me, 'see');
  const inv = await invRow(id), c = await calcOne(id, inv);
  const paid = c.paid, can = !!st && !paid;
  // the PHP's item list: CP (MRP), CD (selling), margin % = (CP - CD) / CP
  const pct = p => { let cp = p.mrp, cd = p.unit; if (cd <= 0) cd = cp; if (cp <= 0) cp = cd; const x = cp > 0 ? rp((cp - cd) / cp * 100, 1) : 0; return x < 0 ? 0 : x; };
  return {
    id, no: mlNo(inv), date: String(inv.date ?? ''), time: String(inv.time ?? ''), type: String(inv.type ?? ''), typeLabel: TYPE[String(inv.type ?? '')] || String(inv.type ?? ''),
    st: ptrim(inv.payment_status ?? '') || 'PENDING', paid,
    cust: { name: String(inv.customer_name ?? ''), phone: String(inv.customer_phone ?? ''), gst: String(inv.customer_gst ?? ''), disc: inv.special_discount == null ? '' : String(inv.special_discount) },
    items: c.parts.map(p => ({ id: p.rid, pid: p.pid, name: p.name, desc: p.desc, qty: p.qty, mrp: p.mrp, unit: p.unit, pct: pct(p), amount: p.total })),
    labour: c.labour.map(l => ({ id: l.id, name: l.name, amt: l.price })),
    m: { parts: c.ps.total, mrp: c.ps.mrp, disc: c.ps.discount, sdPct: c.sdPct, sd: c.sd, wallet: c.wallet, labour: c.ls.total, net: c.net, qty: c.ps.qty },
    pay: paid ? { method: lowA(ptrim(inv.payment_method ?? '')) || 'cash', cash: rp(fl(inv.split_cash ?? 0), 2), upi: rp(fl(inv.split_upi ?? 0), 2),
      at: String(inv.paid_at ?? ''), by: String(inv.collected_by_name ?? '') || String(inv.created_by_name ?? '') } : null,
    by: String(inv.created_by_name ?? ''),
    can: { edit: can, pay: can && RECEPTION.includes(st.r), gst: !!st && paid && RECEPTION.includes(st.r) },
    me: link(st),
    ...orderPart(id, inv, c),
  };
}
// the customer order on this bill (and the customer's other open orders), with the money after its advance
function orderPart(id, inv, c) {
  const L = ordersOf(), no = mlNo(inv);
  if (c.paid) {
    const u = usedOn(no, L); if (!u) return {};
    const A = u.used != null ? fl(u.used) : Math.min(fl(u.adv), c.net);
    return { order: ordOut(u), adv: { amt: A, due: rp(Math.max(0, c.net - A), 2), back: u.back ? fl(u.back.amt) : 0, backMode: u.back ? u.back.mode : '' } };
  }
  const o = linkedOf(id, L), ph = String(inv.customer_phone ?? '').trim();
  const orders = /^\d{10}$/.test(ph) ? L.filter(x => openOrder(x) && x.ph === ph && !(x.link && x.link.id !== id) && (!o || x.no !== o.no)).slice(0, 8).map(ordOut) : [];
  if (!o) return { orders };
  const a = advOn(o, c.net);
  return { orders, order: ordOut(o), adv: { amt: a.A, due: a.due, back: a.back, backMode: '' } };
}

/* ============================== create-invoice.php + add-invoice-process.php ============================== */
async function create(me, type) {
  const st = await need(me, 'create');
  if (!Object.hasOwn(TYPE, type)) throw fail(400, 'Please select customer type!');
  const t = now();
  const fy = t.month >= 4 ? pad(t.year % 100) + pad((t.year + 1) % 100) : pad((t.year - 1) % 100) + pad(t.year % 100);
  const prefix = 'ML' + fy + '/';
  const numOf = async () => {
    const last = cells(await mysql(`SELECT invoice_no FROM invoice WHERE invoice_no LIKE ${q(prefix + '%')} ORDER BY id DESC LIMIT 1;`))[0];
    const n = last != null && !empty(last) ? iv(String(last).slice(prefix.length)) + 1 : 1;
    return prefix + String(n).padStart(3, '0');
  };
  const no = await numOf();
  // the PHP's own INSERT (the customer comes later, from the bill); its number is the year's last + 1
  const out = await mysql(`INSERT INTO \`invoice\`
    (\`id\`,\`customer_name\`,\`customer_phone\`,\`type\`,\`total_amount\`,\`discount\`,
     \`amount_before_discount\`,\`total_tax\`,\`payment_status\`,\`date\`,\`time\`,
     \`dd\`,\`mm\`,\`yy\`,\`wallet_used\`,\`special_discount\`,\`created_by_email\`,\`created_by_name\`,\`invoice_no\`)
    VALUES
    (NULL,'','',${q(type)},'0','0','0','0','PENDING',${q(t.dmy)},${q(t.his)},
     ${q(t.dd)},${q(t.mm)},${q(t.yy)},'0',NULL,${q(st.e)},${q(st.n)},${q(no)});
SELECT LAST_INSERT_ID();`);
  const id = iv(cells(out)[0]);
  if (!(id > 0)) throw fail(424, 'The Moto Lab database did not give the new bill its number.');
  // two counters at the same second (the old site and this panel) could take the same number: the later bill takes the next one
  const dup = cells(await mysql(`SELECT COUNT(*) FROM invoice WHERE invoice_no = ${q(no)} AND id < ${id};`))[0];
  let final = no;
  if (iv(dup) > 0) { final = await numOf(); if (final === no) final = prefix + String(iv(no.slice(prefix.length)) + 1).padStart(3, '0'); await mysql(`UPDATE invoice SET invoice_no = ${q(final)} WHERE id = ${id};`); }
  audit(me, 'Moto Lab bill created', `${final} (${TYPE[type]}) as ${st.n}`);
  soon();
  return { id, no: final };
}
// the bills not paid yet (create-invoice.php "Ongoing Pending Invoices": the latest 15), with their amount
async function pending(me) {
  const st = await need(me, 'see');
  const invs = await rows(`SELECT ${J(await cols('invoice'))} FROM \`invoice\` WHERE payment_status='PENDING' ORDER BY id DESC LIMIT 15;`);
  const ids = invs.map(v => iv(v.id)).filter(n => n > 0), calc = ids.length ? await calcOf(ids, invs) : new Map();
  return { me: link(st), list: invs.map(v => { const c = calc.get(iv(v.id)); return { id: iv(v.id), no: mlNo(v), date: String(v.date ?? ''), time: String(v.time ?? ''),
    cust: String(v.customer_name ?? ''), ph: String(v.customer_phone ?? ''), type: TYPE[String(v.type ?? '')] || String(v.type ?? ''), n: c ? c.parts.length : 0, net: c ? c.net : 0, by: String(v.created_by_name ?? '') }; }) };
}

/* ============================== items: search_products.php, add_to_invoice.php, delete_invoice_item.php ============================== */
async function find(text) {
  const s = ptrim(String(text ?? '')); if (s === '') return [];
  const e = esc(s);
  const r = await rows(`SELECT JSON_OBJECT('id', id, 'name', CAST(name AS CHAR), 'brand', CAST(brand AS CHAR), 'model', CAST(model AS CHAR), 'serial', CAST(serial_no AS CHAR),
      'bar', CAST(bar_code AS CHAR), 'batch', CAST(batch_no AS CHAR), 'stock', CAST(stock AS CHAR), 'mrp', CAST(gross_selling_price AS CHAR), 'price', CAST(net_cost_price AS CHAR))
    FROM cms_products
    WHERE (name LIKE '%${e}%' OR brand LIKE '%${e}%' OR model LIKE '%${e}%' OR serial_no LIKE '%${e}%' OR bar_code LIKE '%${e}%' OR batch_no LIKE '%${e}%' OR hsn LIKE '%${e}%')
    ORDER BY CASE WHEN bar_code = '${e}' THEN 0 WHEN serial_no = '${e}' THEN 1 WHEN bar_code LIKE '${e}%' THEN 2 ELSE 3 END, name ASC
    LIMIT 30;`);
  return r.map(x => { const price = fl(x.price) > 0 ? fl(x.price) : fl(x.mrp);
    return { id: iv(x.id), name: String(x.name ?? ''), brand: String(x.brand ?? ''), model: String(x.model ?? ''), serial: String(x.serial ?? ''), bar: String(x.bar ?? ''),
      batch: String(x.batch ?? ''), stock: iv(x.stock), mrp: rp(fl(x.mrp), 2), price: rp(price, 2) }; });
}
async function search(me, text) { await need(me, 'see'); return { list: await find(text) }; }
// the bar scan: one match is added, more are shown to pick from, none = "Not found"
async function scan(me, id, code) {
  await need(me, 'edit');
  const s = ptrim(String(code ?? ''));
  if (s === '') throw fail(400, 'Scan or type a barcode.');
  const list = await find(s);
  if (!list.length) return { none: true, msg: `Not found: ${s}` };
  if (list.length > 1) return { pick: list };
  const r = await addItem(me, id, list[0].id);
  return { ...r, msg: `${r.added} added` };
}
async function addItem(me, id, productId) {
  const st = await need(me, 'edit');
  const inv = await invRow(id); guard(inv);
  const pid = iv(productId);
  if (pid <= 0) throw fail(400, 'Invalid product ID');
  const prod = await one(`SELECT ${J(['id', 'name', 'description', 'gross_selling_price', 'net_cost_price', 'stock'])} FROM cms_products WHERE id = ${pid};`);
  if (!prod) throw fail(404, 'Product not found');
  if (le0(prod.stock)) throw fail(409, 'Out of stock');
  let rate = fl(prod.net_cost_price);                 // selling price = net_cost
  if (rate <= 0) rate = fl(prod.gross_selling_price);  // safety fallback (the MRP)
  const ex = await one(`SELECT ${J(['id', 'quantity'])} FROM invoice_items WHERE product_id=${pid} AND invoice_id=${id} ORDER BY id LIMIT 1;`);
  let w;
  if (ex) { const n = iv(ex.quantity) + 1; w = `UPDATE invoice_items SET quantity=${n}, amount=${pstr(rp(rate * n, 2))} WHERE product_id=${pid} AND invoice_id=${id};`; }
  else w = `INSERT INTO invoice_items (invoice_id, product_id, product_name, description, quantity, rate, amount)
                   VALUES (${id}, ${pid}, ${q(prod.name ?? '')}, ${q(prod.description ?? '')}, 1, ${pstr(rate)}, ${pstr(rp(rate * 1, 2))});`;
  await mysql(`START TRANSACTION;\n${w}\nUPDATE cms_products SET stock=stock-1 WHERE id=${pid};\nCOMMIT;`);
  audit(me, 'Moto Lab bill item', `${mlNo(inv)}: ${String(prod.name ?? '').slice(0, 80)} as ${st.n}`);
  soon();
  return { added: String(prod.name ?? '') };
}
async function removeItem(me, id, itemId) {
  const st = await need(me, 'edit');
  const inv = await invRow(id); guard(inv);
  const iid = iv(itemId);
  const it = iid > 0 ? await one(`SELECT ${J(['id', 'invoice_id', 'product_id', 'product_name', 'quantity'])} FROM invoice_items WHERE id=${iid};`) : null;
  if (!it || iv(it.invoice_id) !== id) throw fail(404, 'Item not found');
  await mysql(`START TRANSACTION;
UPDATE cms_products SET stock = stock + ${iv(it.quantity)} WHERE id = ${iv(it.product_id)};
DELETE FROM invoice_items WHERE id = ${iid};
COMMIT;`);
  audit(me, 'Moto Lab bill item removed', `${mlNo(inv)}: ${String(it.product_name ?? '').slice(0, 80)} as ${st.n}`);
  soon();
  return {};
}

/* ============================== labour: bill-details.php save_labour ============================== */
async function labour(me, id, list) {
  const st = await need(me, 'edit');
  const inv = await invRow(id); guard(inv);
  if (!Array.isArray(list) || list.length > 50) throw fail(400, 'Send the labour rows (at most 50).');
  const w = [`DELETE FROM ml_invoice_labour WHERE invoice_id=${id};`];
  let saved = 0;
  for (const [i, x] of list.entries()) {
    const name = ptrim(String((x && x.name) ?? '')), raw = String((x && x.amt) ?? '').trim();
    if (raw !== '' && !/^\d{1,7}(\.\d{1,2})?$/.test(raw)) throw fail(400, `Labour row ${i + 1}: the amount must be rupees, like 150 or 99.50.`);
    if (Array.from(name).length > 300) throw fail(400, `Labour row ${i + 1}: the name is too long.`);
    const amt = fl(raw);
    if (!empty(name) && amt > 0) { w.push(`INSERT INTO ml_invoice_labour (invoice_id, labour_name, labour_amount) VALUES (${id}, ${q(name)}, ${pstr(amt)});`); saved++; }
  }
  await mysql(`START TRANSACTION;\n${w.join('\n')}\nCOMMIT;`);
  audit(me, 'Moto Lab bill labour', `${mlNo(inv)}: ${saved} row(s) as ${st.n}`);
  soon();
  return { saved, msg: `${saved} labour item(s) saved!` };
}

/* ============================== the customer: fetch_user.php, update-user.php ============================== */
async function nameOf(me, phone) {
  await need(me, 'see');
  const p = String(phone ?? '');
  if (!/^[0-9]{10}$/.test(p)) return { name: '' };
  const c = (await cols('customers')).length ? await one(`SELECT JSON_OBJECT('n', CAST(name AS CHAR)) FROM customers WHERE phone=${q(p)} LIMIT 1;`) : null;
  if (c) return { name: String(c.n ?? '') };
  const u = await one(`SELECT JSON_OBJECT('n', CAST(username AS CHAR)) FROM \`user\` WHERE userphone=${q(p)} LIMIT 1;`);
  return { name: u ? String(u.n ?? '') : '' };
}
async function customer(me, id, b) {
  const st = await need(me, 'pay');
  const inv = await invRow(id);
  const gst = upA(ptrim(String(b.gst ?? '')));
  if (gst !== '' && !/^[0-9A-Z]{15}$/.test(gst)) throw fail(400, 'GST number must be exactly 15 characters.');
  if (isPaid(inv)) {                                   // "Update GST Number Only": the rest of a paid bill stays as it was paid
    await mysql(`UPDATE \`invoice\` SET customer_gst = ${q(gst)} WHERE id = ${id};`);
    audit(me, 'Moto Lab bill GSTIN', `${mlNo(inv)} as ${st.n}`);
    soon();
    return { msg: gst ? `Customer GST ${gst} saved!` : 'GST number removed.' };
  }
  const phone = String(b.phone ?? '').replace(/\s+/g, ''), name = ptrim(String(b.name ?? ''));
  if (!/^[0-9]{10}$/.test(phone)) throw fail(400, 'Phone must be exactly 10 digits!');
  if (name === '') throw fail(400, 'Please enter customer name!');
  if (Array.from(name).length > 200) throw fail(400, 'The name is too long.');
  const raw = String(b.disc ?? '').trim();
  if (raw !== '' && !/^\d{1,3}(\.\d{1,2})?$/.test(raw)) throw fail(400, 'Special discount: a percentage from 0 to 100, like 5 or 2.5.');
  let disc = fl(raw); if (disc < 0 || disc > 100) throw fail(400, 'Special discount: a percentage from 0 to 100.');
  const has = iv(cells(await mysql(`SELECT COUNT(*) FROM \`user\` WHERE userphone=${q(phone)};`))[0]) > 0;
  const w = [has ? `UPDATE \`user\` SET username=${q(name)} WHERE userphone=${q(phone)};`
    : `INSERT INTO \`user\`
        (userphone, username, useraddress, type, shop_name, shop_address, GST, referal_code, business_approval_status)
        VALUES (${q(phone)}, ${q(name)}, '', '', '', '', '', '', '');`];
  w.push(`UPDATE \`invoice\` SET
    customer_name    = ${q(name)},
    customer_phone   = ${q(phone)},
    special_discount = ${q(pstr(disc))},
    customer_gst     = ${q(gst)}
    WHERE id = ${id};`);
  await mysql(`START TRANSACTION;\n${w.join('\n')}\nCOMMIT;`);
  audit(me, 'Moto Lab bill customer', `${mlNo(inv)} as ${st.n}`);
  soon();
  return { msg: 'Customer details saved.' };
}

/* ============================== pay.php ============================== */
async function pay(me, id, b) {
  const st = await need(me, 'pay');
  const type = String(b.type ?? '');
  if (!['cash', 'upi', 'card', 'split'].includes(type)) throw fail(400, 'Pick cash, UPI, card or split.');
  const inv = await invRow(id);
  if (isPaid(inv)) return { msg: 'This bill is already paid.' };   // already paid: never re-priced or recorded twice
  const phone = String(inv.customer_phone ?? ''), name = String(inv.customer_name ?? '');
  if (!/^[0-9]{10}$/.test(phone)) throw fail(400, 'Save the customer\'s 10-digit phone number first.');
  if (ptrim(name) === '') throw fail(400, 'Save the customer name first.');
  const before = await calcOne(id, inv);
  if (!before.parts.length && !(before.ls.total > 0)) throw fail(400, 'Add an item or labour first.');
  // a customer order on this bill (update 26): its advance comes off, only the rest is collected now
  const o = linkedOf(id), a0 = o ? advOn(o, before.net) : null, due0 = o ? a0.due : before.net;
  const raw = String(b.cash ?? '').trim();             // split: the cash typed on the bill page, the rest by UPI
  if (type === 'split' && due0 > 0 && (!/^\d{1,7}(\.\d{1,2})?$/.test(raw) || !(fl(raw) > 0))) throw fail(400, 'Please enter the cash amount.');
  if (type === 'split' && due0 > 0 && rp(fl(raw), 2) > due0) throw fail(400, `The cash part cannot be more than ${o ? 'the balance' : 'the bill'} (₹${nf(due0, 2)}).`);
  if (o && type === 'card' && due0 > 0) throw fail(400, `With the advance of ${o.no}, take the balance by cash, UPI or split (the bill cannot show an advance and a card together).`);
  let backMode = String(b.back ?? '').toLowerCase() === 'upi' ? 'UPI' : String(b.back ?? '').toLowerCase() === 'cash' ? 'Cash' : '';
  if (o && a0.back > 0) {
    if (!backMode) throw fail(400, `The advance of ${o.no} is ₹${nf(a0.back, 2)} more than the bill: pick how that is given back (cash or UPI).`);
    if (backMode === 'Cash' && moto().dayLocked()) throw fail(403, 'The day is handed over: give the extra advance back by UPI.');
  }
  // today's prices are locked on the bill (what the customer was just shown), then the amount is worked out
  await mysql(`UPDATE invoice_items ii JOIN cms_products p ON p.id = ii.product_id
    SET ii.rate = ROUND(p.net_cost_price, 2), ii.amount = ROUND(p.net_cost_price * ii.quantity, 2)
    WHERE ii.invoice_id = ${id} AND p.net_cost_price + 0 > 0;`);
  const net = (await calcOne(id, inv)).net;
  let sc = 0, su = 0, method = type, ox = null;
  if (o) {
    // the bill is saved paid in full: the advance's cash and UPI parts + the balance's, so the billing's own reports add up
    const a = advOn(o, net), u = moto().advUsed(o, a.A);
    let bc = 0, bu = 0;
    if (a.due > 0) { if (type === 'cash') bc = a.due; else if (type === 'upi') bu = a.due; else { bc = Math.min(rp(fl(raw), 2), a.due); bu = rp(a.due - bc, 2); } }
    const tc = rp(u.cash + bc, 2), tu = rp(u.upi + bu, 2);
    method = tc > 0 && tu > 0 ? 'split' : tu > 0 ? 'upi' : 'cash';
    if (method === 'split') { sc = tc; su = tu; }
    ox = { ...a, bc, bu, backMode: a.back > 0 ? backMode || (o.mode === 'UPI' ? 'UPI' : 'Cash') : '' };
  } else if (type === 'split') { sc = Math.min(rp(fl(raw), 2), net); su = rp(net - sc, 2); }
  const have = await cols('invoice');
  const ce = !empty(inv.created_by_email) ? String(inv.created_by_email) : st.e, cn = !empty(inv.created_by_name) ? String(inv.created_by_name) : st.n;
  const set = [`payment_status='PAID'`, `payment_method=${q(method)}`, method === 'split' ? `split_cash=${q(pstr(sc))}` : 'split_cash=0', method === 'split' ? `split_upi=${q(pstr(su))}` : 'split_upi=0',
    `customer_phone=${q(phone)}`, `customer_name=${q(name)}`, `created_by_email=${q(ce)}`, `created_by_name=${q(cn)}`];
  if (have.includes('net_payable')) set.push(`net_payable=${q(nf(net, 2, '.', ''))}`);
  if (have.includes('paid_at')) set.push(`paid_at=${q(now().ymdHis)}`);
  if (have.includes('collected_by_name')) { set.push(`collected_by_name=${q(st.n)}`); if (have.includes('collected_by_role')) set.push(`collected_by_role=${q(st.r)}`); }
  const has = iv(cells(await mysql(`SELECT COUNT(*) FROM \`user\` WHERE userphone=${q(phone)};`))[0]) > 0;
  const out = await mysql(`START TRANSACTION;
UPDATE \`invoice\` SET
        ${set.join(',\n        ')}
        WHERE id=${q(String(id))} AND UPPER(payment_status) <> 'PAID';
SELECT ROW_COUNT();
${has ? `UPDATE \`user\` SET username=${q(name)} WHERE userphone=${q(phone)};`
    : `INSERT INTO \`user\` (userphone, username, useraddress, type, shop_name, shop_address, GST, referal_code, business_approval_status) VALUES (${q(phone)}, ${q(name)}, '', '', '', '', '', '', '');`}
COMMIT;`);
  const changed = iv(cells(out.split('\n').filter(x => x !== '').slice(0, 1).join('\n'))[0]);
  if (changed < 1) return { msg: 'This bill is already paid.' };
  const how = m => (m === 'upi' ? 'UPI' : m);
  if (!o) {
    audit(me, 'Moto Lab bill paid', `${mlNo(inv)}: ${type} ₹${nf(net, 2)} as ${st.n}`);
    soon();
    return { msg: `Paid by ${how(type)}: ₹${nf(net, 2)}.` };
  }
  orderGiven(me, st, o.no, inv, ox);
  const took = ox.due > 0 ? (type === 'split' ? `₹${nf(ox.bc, 2)} cash + ₹${nf(ox.bu, 2)} UPI` : `₹${nf(ox.due, 2)} by ${how(type)}`) : 'nothing more';
  audit(me, 'Moto Lab bill paid', `${mlNo(inv)}: ₹${nf(net, 2)} = advance ${o.no} ₹${nf(ox.A, 2)} + ${took} as ${st.n}${ox.back > 0 ? `; ₹${nf(ox.back, 2)} given back by ${ox.backMode}` : ''}`);
  soon();
  return { msg: `Paid: advance ${o.no} ₹${nf(ox.A, 2)} + ${took} collected now.${ox.back > 0 ? ` Give back ₹${nf(ox.back, 2)} by ${ox.backMode}.` : ''}` };
}
// the order is given with this bill: its advance came off (used), an advance above the bill was given back (back)
function orderGiven(me, st, no, inv, x) {
  try {
    const L = ordersOf(), o = L.find(y => y.no === no); if (!o) return;
    const before = [JSON.parse(JSON.stringify(o))], M = moto();
    o.st = 'given'; o.bill = mlNo(inv); o.adj = M.today(); o.billedBy = st.n; o.linked = true; o.used = x.A; delete o.link;
    if (x.back > 0) o.back = { amt: x.back, mode: x.backMode, date: M.today(), at: M.nowT(), by: st.n };
    saveOrders(me, L, before, [o]);
  } catch (e) { console.error('Moto Lab order given', no, e.message); }
}

/* ============================== print_invoice.php ============================== */
const E = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
let LOGO = null;
const logo = () => { if (LOGO === null) { try { LOGO = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', 'public', 'logo.png')).toString('base64'); } catch { LOGO = ''; } } return LOGO; };
const TERMS = ['Fitment suitability is the customer\'s responsibility unless installed by our team.',
  'Warranty (if applicable) is provided only by the manufacturer/supplier, not by the store.',
  'Electrical accessories once fitted will not be eligible for return or exchange.',
  'Accessories once sold will not be taken back or exchanged.',
  'Helmets, riding gear, and safety equipment are non-returnable due to hygiene reasons.',
  'Customized or specially ordered products cannot be cancelled or returned.',
  'If accessories are installed outside our premises, we are not responsible for Wiring issues, Battery drain, ECU errors, Mechanical failure.',
  'Installation of certain aftermarket accessories may void the bike manufacturer warranty.',
  'Full payment must be made before delivery.',
  'Advance payment is required for special orders.'];
const CSS = `*{margin:0;padding:0;box-sizing:border-box}html,body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Arial,Helvetica,sans-serif;background:#e5e5e5;color:#000;font-size:12px}
.sheet{width:210mm;min-height:297mm;margin:10mm auto;background:#fff;padding:0 0 10mm;display:flex;flex-direction:column}
@media print{body{background:#fff}.sheet{width:100%;margin:0;padding-bottom:6mm}.no-print{display:none!important}@page{size:A4;margin:0}}
.top-banner{background:#E31E24;color:#fff;text-align:center;padding:10px 10mm}.company-name{font-size:19px;font-weight:800;letter-spacing:.5px}
.company-addr{font-size:11px;margin-top:3px;font-weight:600}.company-gst{font-size:12px;font-weight:800;margin-top:4px}
.body-wrap{padding:0 10mm;display:flex;flex-direction:column;flex:1}.invoice-title{text-align:center;font-size:26px;font-weight:800;margin:18px 0 16px;letter-spacing:1px}
.header-row{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:14px}.logo-box{background:#141414;border-radius:8px;padding:6px 10px}.logo-box img{max-height:64px;display:block}
.logo-txt{font-size:22px;font-weight:800;color:#E31E24}.invno-box{text-align:right}.invno-box .lbl{font-weight:700}.invno-box .val{color:#E31E24;font-weight:800;font-size:15px;margin:2px 0}
.bill-to-box{border:1.5px solid #000;padding:8px 10px;margin-bottom:12px;font-weight:600}.bill-to-box .lbl{font-weight:800}
table{width:100%;border-collapse:collapse}.doc-table{margin-bottom:12px}.doc-table th,.doc-table td{border:1.5px solid #000;padding:5px 6px;font-size:10.5px;font-weight:600}
.doc-table th{background:#f5f5f5;text-align:center;font-weight:800}td.num{text-align:right}td.center{text-align:center}tr.total-row td{font-weight:800;background:#f5f5f5}
.labour-table{margin-bottom:16px}.labour-table th,.labour-table td{border:1.5px solid #000;padding:5px 8px;font-size:11px;font-weight:600}.labour-table th{background:#f5f5f5;text-align:left;font-weight:800}
.labour-table th:last-child,.labour-table td:last-child{text-align:right}.summary-wrap{display:flex;justify-content:flex-end;margin:auto 0 18px;page-break-inside:avoid}
.summary-table{width:320px}.summary-table td{border:1.5px solid #000;padding:6px 10px;font-size:12px;font-weight:600}.summary-table td.amt{text-align:right;width:130px}
.summary-table tr.positive td{color:#1a7a1a;font-weight:800}.summary-table tr.net-row td{font-weight:800;font-size:14px;background:#f5f5f5}
.terms-box{border:2px solid #E31E24;padding:10px 14px;font-size:10.5px;page-break-inside:avoid;margin-top:18px}.terms-title{font-weight:800;margin-bottom:6px}.terms-box ul{padding-left:16px}.terms-box li{margin-bottom:3px;font-weight:600}
.print-btn{position:fixed;bottom:20px;right:20px;padding:10px 22px;background:#E31E24;color:#fff;border:none;border-radius:6px;font-size:14px;font-weight:bold;cursor:pointer}`;
async function print(idRaw, auto) {
  if (!ready()) throw fail(409, 'Moto Lab bills are not set up on this server yet.');
  await sqlMode();
  const id = idOf(idRaw), inv = await invRow(id), c = await calcOne(id, inv), no = mlNo(inv), n2 = v => nf(v, 2);
  const half = (c.parts.length ? c.parts[0].gstRate : 18) / 2, halfTxt = nf(half, 1).replace(/0+$/, '').replace(/\.$/, '');
  const t = { qty: 0, mrp: 0, disc: 0, excl: 0, cgst: 0, sgst: 0, total: 0 };
  const items = c.parts.map((p, i) => {
    t.qty += p.qty; t.mrp += p.gross; t.disc += p.disc; t.excl += p.taxable; t.cgst += p.cgst; t.sgst += p.sgst; t.total += p.total;
    return `<tr><td class="center">${i + 1}</td><td>${E(p.name)}</td><td class="center">${E(p.hsn || '87141090')}</td><td class="num">${n2(p.mrp)}</td><td class="center">${p.qty}</td><td class="num">${n2(p.mrp)}</td><td class="num">${n2(p.disc)}</td><td class="num">${n2(p.taxable)}</td><td class="num">${n2(p.cgst)}</td><td class="num">${n2(p.sgst)}</td><td class="num"><strong>${n2(p.total)}</strong></td></tr>`;
  }).join('');
  const gstTxt = ptrim(inv.customer_gst ?? ''), method = inv.payment_method == null ? 'CASH' : upA(String(inv.payment_method));
  // a customer order's advance on this bill (update 26): shown under the net payable
  const op = orderPart(id, inv, c);
  const advRows = op.order && op.adv ? `<tr><td>Advance paid (${E(op.order.no)}, ${E(op.order.date)}):</td><td class="amt">- ₹${n2(op.adv.amt)}</td></tr><tr class="net-row"><td>${c.paid ? 'BALANCE PAID:' : 'BALANCE TO PAY:'}</td><td class="amt">₹${n2(op.adv.due)}</td></tr>${op.adv.back > 0 ? `<tr><td>Advance given back${op.adv.backMode ? ' (' + E(op.adv.backMode) + ')' : ''}:</td><td class="amt">₹${n2(op.adv.back)}</td></tr>` : ''}` : '';
  const nonce = crypto.randomBytes(12).toString('base64');
  const lg = logo();
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Tax Invoice - MotoLab #${E(no)}</title><style>${CSS}</style></head><body>
<div class="sheet"><div class="top-banner"><div class="company-name">SDRM AUTOMOTIVE PRIVATE LIMITED</div><div class="company-addr">432 1ST MAIN ROAD PB ROAD, DAVANAGERE &ndash; 577006</div><div class="company-gst">GSTIN: 29ABPCS9793M1ZW</div></div>
<div class="body-wrap"><div class="invoice-title">TAX INVOICE</div>
<div class="header-row"><div class="logo-box">${lg ? `<img src="${lg}" alt="The Moto Lab">` : '<span class="logo-txt">THE MOTO LAB</span>'}</div>
<div class="invno-box"><div class="lbl">Invoice No:</div><div class="val">${E(no)}</div><div><strong>Date:</strong> ${E(inv.date ?? '')}</div><div><strong>Time:</strong> ${E(inv.time ?? '')}</div></div></div>
<div class="bill-to-box"><div class="lbl">BILL TO:</div><div><span class="lbl">Customer:</span> ${E(!empty(inv.customer_name) ? inv.customer_name : 'Walk-in Customer')}</div>${!empty(inv.customer_phone) ? `<div><span class="lbl">Phone:</span> ${E(inv.customer_phone)}</div>` : ''}${gstTxt !== '' ? `<div><span class="lbl">GSTIN:</span> ${E(gstTxt)}</div>` : ''}</div>
<table class="doc-table"><thead><tr><th>NO.</th><th>PRODUCT NAME</th><th>HSN</th><th>MRP</th><th>QTY</th><th>RATE</th><th>DISC</th><th>T.AMT<br>(Excl.)</th><th>CGST<br>${halfTxt}%</th><th>SGST<br>${halfTxt}%</th><th>TOTAL<br>(Incl.)</th></tr></thead><tbody>
${items}<tr class="total-row"><td class="center" colspan="4">TOTAL</td><td class="center">${t.qty}</td><td class="num">${n2(t.mrp)}</td><td class="num">${n2(t.disc)}</td><td class="num">${n2(t.excl)}</td><td class="num">${n2(t.cgst)}</td><td class="num">${n2(t.sgst)}</td><td class="num">${n2(t.total)}</td></tr></tbody></table>
${c.labour.length ? `<table class="labour-table"><thead><tr><th>LABOUR DESCRIPTION</th><th>AMOUNT</th></tr></thead><tbody>${c.labour.map(l => `<tr><td>${E(l.name)}</td><td>₹${n2(l.price)}</td></tr>`).join('')}<tr class="total-row"><td>TOTAL LABOUR</td><td>₹${n2(c.ls.total)}</td></tr></tbody></table>` : ''}
<div class="summary-wrap"><table class="summary-table">
<tr><td>Total MRP:</td><td class="amt">₹${n2(t.mrp)}</td></tr>
${t.disc > 0 ? `<tr><td>Margin Discount:</td><td class="amt">- ₹${n2(t.disc)}</td></tr>` : ''}
<tr><td>Tax (CGST+SGST):</td><td class="amt">₹${n2(t.cgst + t.sgst)}</td></tr>
${c.sd > 0 ? `<tr><td>Special Discount (${nf(c.sdPct, 1)}%):</td><td class="amt">- ₹${n2(c.sd)}</td></tr>` : ''}
${c.wallet > 0 ? `<tr><td>Old Credits Used:</td><td class="amt">- ₹${n2(c.wallet)}</td></tr>` : ''}
${c.ls.total > 0 ? `<tr class="positive"><td>Labour Charges:</td><td class="amt">+ ₹${n2(c.ls.total)}</td></tr>` : ''}
<tr class="net-row"><td>NET PAYABLE:</td><td class="amt">₹${n2(c.net)}</td></tr>
<tr><td>Paid via:</td><td class="amt">${E(method)}</td></tr>${advRows}</table></div>
<div class="terms-box"><div class="terms-title">TERMS AND CONDITIONS:</div><ul>${TERMS.map(x => `<li>${E(x)}</li>`).join('')}</ul></div>
</div></div>
<button class="print-btn no-print" id="pb">🖨️ Print</button>
<script nonce="${nonce}">document.getElementById('pb').addEventListener('click',function(){window.print();});${auto ? 'window.addEventListener(\'load\',function(){window.print();});' : ''}</script>
</body></html>`;
  return { html, nonce };
}

/* ============================== the switch and the staff links (the owner, on New bill) ============================== */
async function state(me) {
  const out = { ready: ready(), on: isOn(), me: null, error: '' };
  if (out.on) { try { await sqlMode(); out.me = link(await staffOf(me)); } catch (e) { out.error = e.message; } }
  return out;
}
async function settings() {
  const accounts = db.all(`SELECT id, name, role FROM accounts WHERE active = 1 AND role IN ('manager', 'owner') ORDER BY id`);
  const out = { ready: ready(), on: wanted(), map: staffMap(), accounts, staff: [], auto: {}, error: '' };
  if (ready()) {
    try {
      await sqlMode();
      const list = await billStaff(true);
      out.staff = list.map(s => ({ id: s.id, n: s.n, r: s.r, s: s.s }));
      for (const a of accounts) { const m = autoMatch(a, list.filter(s => s.s === 'active')); out.auto[a.id] = m ? m.id : 0; }
    } catch (e) { out.error = e.message; }
  }
  return out;
}
async function saveSettings(me, b) {
  if (b.on !== undefined) {
    if (b.on && !ready()) throw fail(409, 'Moto Lab bills are not set up on this server yet: the server update makes their login first.');
    db.setSetting('bill_write', b.on ? 'on' : 'off');
    audit(me, b.on ? 'Moto Lab bills switched ON' : 'Moto Lab bills switched OFF');
  }
  if (b.map !== undefined) {
    if (!b.map || typeof b.map !== 'object' || Array.isArray(b.map)) throw fail(400, 'Bad staff links.');
    const ids = new Set(db.all('SELECT id FROM accounts').map(a => String(a.id)));
    const staff = ready() ? await billStaff(true) : [];
    const m = {};
    for (const [k, v] of Object.entries(b.map)) {
      if (!ids.has(String(k))) continue;
      if (v === '' || v == null) continue;                       // "same name" (automatic)
      const n = iv(v);
      if (n !== 0 && !staff.some(s => s.id === n)) throw fail(400, 'That staff name is not in the Moto Lab staff list.');
      m[String(k)] = n;
    }
    db.setSetting('bill_staff', JSON.stringify(m));
    audit(me, 'Moto Lab bill staff links saved');
  }
  return settings();
}

async function act(me, id, what, b) {
  if (what === 'item') return addItem(me, id, b.product);
  if (what === 'scan') return scan(me, id, b.code);
  if (what === 'remove') return removeItem(me, id, b.item);
  if (what === 'labour') return labour(me, id, b.rows);
  if (what === 'customer') return customer(me, id, b);
  if (what === 'pay') return pay(me, id, b);
  if (what === 'order') return useOrder(me, id, b);
  if (what === 'unorder') return dropOrder(me, id);
  throw fail(404, 'No such action.');
}

module.exports = { ready, isOn, state, settings, saveSettings, create, pending, view, search, scan, addItem, removeItem, labour, nameOf, customer, pay, print, act, idOf, build, findOrders };
