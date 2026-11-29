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
function now() {
  const d = C.now(), h = d.getHours();
  return { dmy: C.dmy(d), dd: pad(d.getDate()), mm: pad(d.getMonth() + 1), yy: String(d.getFullYear()),
    his: `${pad(((h + 11) % 12) + 1)}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${h < 12 ? 'am' : 'pm'}`,   // date('h:i:sa')
    ymdHis: `${C.ymd(d)} ${pad(h)}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`, month: d.getMonth() + 1, year: d.getFullYear(), unix: Math.floor(d.getTime() / 1000) };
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
  'job_labour_items', 'labour_charges', 'service_parts_request', 'service_parts_request_items'];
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
  return byFirst.length === 1 ? byFirst[0] : null;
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
  if (what === 'create' && st.r === 'inventory_staff') throw fail(403, `${st.n} is inventory staff in the billing: inventory staff do not create invoices there.`);
  if (what === 'lock' && !['owner', 'manager'].includes(st.r)) throw fail(403, 'Only the billing\'s owner or manager can lock or unlock a bill.');
  return st;
}

/* ============================== reading one bill ============================== */
const idOf = v => { const n = iv(v); if (!(n > 0)) throw fail(400, 'No such bill.'); return n; };
async function invRow(id) {
  const c = await cols('invoice');
  const r = await one(`SELECT ${J(c)} FROM \`invoice\` WHERE id = ${id};`);
  if (!r) throw fail(404, 'Invoice not found.');
  return r;
}
const isCounter = inv => iv(inv.job_card_id ?? 0) <= 0 && (empty(inv.identifier) || !/^\d+$/.test(String(inv.identifier ?? '')));
const editable = inv => !['PAID', 'CREDIT'].includes(String(inv.payment_status ?? '')) && iv(inv.is_locked ?? 0) === 0;
function guard(inv) {
  if (!isCounter(inv)) throw fail(409, 'This bill belongs to a job card. Service bills come in the next step; open it in the service flow.');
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
  const calc = B.bsEngine(T).get(id);
  return { calc, T };
}
const TYPE = { U: 'Customer', W: 'Wholeseller', M: 'Mechanic' };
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
  return {
    id, no: String(inv.invoice_no ?? '') || 'BS2627/' + id, type: String(inv.type ?? ''), typeLabel: TYPE[inv.type] || String(inv.type ?? ''),
    date: String(inv.date ?? ''), time: String(inv.time ?? ''), status, locked: iv(inv.is_locked ?? 0) !== 0, counter: isCounter(inv), by: String(inv.created_by_name ?? ''),
    customer: { name: String(inv.customer_name ?? ''), phone: String(inv.customer_phone ?? ''), special: fl(inv.special_discount ?? 0), specialRaw: inv.special_discount == null ? '' : String(inv.special_discount) },
    billTo: { name: String(inv.bill_to_name ?? ''), address: String(inv.bill_to_address ?? ''), gstin: upA(ptrim(String(inv.customer_gstin ?? ''))) },
    items,
    money: calc ? { mrp: calc.parts_sum.mrp, discount: calc.parts_sum.discount, taxable: calc.parts_sum.taxable, gst: calc.parts_sum.gst, parts: calc.parts_sum.total, qty: calc.parts_sum.qty,
      special: calc.special_discount, coupon: calc.coupon_discount, wallet: calc.wallet_used, gross: calc.gross_total, round: calc.round_off, net: calc.net_payable,
      advance: calc.advance, toCollect: calc.balance_due, collected: calc.collected, method: calc.payment_method } : null,
    paid: status === 'PAID' ? { method: String(inv.payment_method ?? ''), date: String(inv.paid_date ?? ''), by: String(inv.collected_by_name ?? ''), at: String(inv.collected_at ?? ''),
      cash: fl(inv.split_cash ?? 0), upi: fl(inv.split_upi ?? 0), card: fl(inv.split_card ?? 0) } : null,
    can: { edit: editable(inv) && isCounter(inv), pay: editable(inv) && isCounter(inv), lock: !!st && ['owner', 'manager'].includes(st.r) },
    me: st ? { name: st.n, role: st.r } : null, wa: WA.get(id) || null,
  };
}

/* ============================== add-invoice-process.php ============================== */
async function create(me, type) {
  const st = await need(me, 'create');
  if (!['U', 'M', 'W'].includes(type)) throw fail(400, 'Pick Customer, Wholeseller or Mechanic.');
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
         (NULL, '', '', ${q(type)}, '0',
          '0', '0', '0', 'PENDING',
          ${q(t.dmy)}, ${q(t.his)}, ${q(t.dd)}, ${q(t.mm)}, ${q(t.yy)}, '0', NULL,
          ${q(st.e)}, ${q(st.n)},
          NULL,
          ${q(no)});
SELECT LAST_INSERT_ID();`);
  const id = iv(cells(out)[0]);
  if (!(id > 0)) throw fail(424, 'The billing did not give the new bill its number.');
  // two counters at the same second (the billing and the ERP) could take the same number: the later bill takes the next one
  const dup = cells(await mysql(`SELECT COUNT(*) FROM invoice WHERE invoice_no = ${q(no)} AND id < ${id};`))[0];
  let final = no;
  if (iv(dup) > 0) { final = await numOf(); if (final === no) final = prefix + String(iv(no.slice(prefix.length)) + 1).padStart(3, '0'); await mysql(`UPDATE invoice SET invoice_no = ${q(final)} WHERE id = ${id};`); }
  audit(me, 'bill created', `${final} (${TYPE[type]}) as ${st.n}`);
  soon();
  return { id, no: final };
}

/* ============================== items ============================== */
const PCOLS = ['id', 'name', 'brand', 'model', 'serial_no', 'bar_code', 'stock', 'gross_selling_price', 'net_cost_price', 'tax_rate', 'gst_included', 'discount_to_user', 'discount_to_mechanic', 'discount_to_wholeseller'];
const NO_DISC = ['CEAT', 'APOLLO', 'HONDA', 'SUZUKI', 'SHELL OIL', 'MOTUL'];
// one unit of a product on a bill of this type (ajax/add_to_invoice.php; scan = the barcode block of bill-details.php)
function unitOf(prod, type, scan) {
  const mrp = fl(String(prod.gross_selling_price ?? '').replace(/,/g, ''));
  const netCost = fl(String(prod.net_cost_price ?? '').replace(/,/g, ''));
  const rate = fl(truthy(prod.tax_rate) ? prod.tax_rate : 18);
  const incl = prod.gst_included ?? 'yes';
  let pct = type === 'M' ? fl(prod.discount_to_mechanic) : type === 'W' ? fl(prod.discount_to_wholeseller) : fl(prod.discount_to_user);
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
  const type = String(inv.type ?? ''), u = unitOf(prod, type, scan), t = now();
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
  soon();
  return { added: String(prod.name ?? '') };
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
// ajax/search_products.php (for_invoice): name / part number / barcode, part number without dashes; most stock first
async function search(me, text) {
  if (!isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  await sqlMode();
  const s = ptrim(text);
  if (s === '') return { list: [] };
  const list = await rows(`SELECT ${J(['id', 'name', 'brand', 'model', 'serial_no', 'bar_code', 'stock', 'gross_selling_price'])}
        FROM cms_products
        WHERE (name LIKE ${q('%' + s + '%')} OR serial_no LIKE ${q('%' + s + '%')} OR bar_code LIKE ${q('%' + s + '%')} OR REPLACE(serial_no,'-','') LIKE ${q('%' + s.replace(/-/g, '') + '%')})
        ORDER BY stock DESC, name ASC
        LIMIT 50;`);
  return { list: list.map(shortProd), more: list.length === 50 };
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
  if (!isCounter(inv)) throw fail(409, 'This bill belongs to a job card. Service bills come in the next step.');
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
  if (!isCounter(inv)) throw fail(409, 'This bill belongs to a job card. Service bills come in the next step.');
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
async function pay(me, id, b) {
  const st = await need(me, 'pay');
  const type = String(b.type ?? '');
  if (!['cash', 'upi', 'card', 'split'].includes(type)) throw fail(400, 'Invalid payment request.');
  let inv = await invRow(id); guard(inv);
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
  const have = new Set(await cols('invoice'));
  const opt = (c, v) => (have.has(c) ? `,\n        \`${c}\` = ${q(v)}` : '');
  const sc = isSplit ? ps(cash) : '0', su = isSplit ? ps(upi) : '0', sk = isSplit ? ps(card) : '0';
  const createdEmail = !empty(inv.created_by_email) ? inv.created_by_email : st.e, createdName = !empty(inv.created_by_name) ? inv.created_by_name : st.n;
  const scSql = !have.has('split_card') && isSplit && card > 0 ? ps(cash + card) : sc;
  const upd = `UPDATE invoice SET
        payment_status     = 'PAID',
        payment_method     = ${q(isSplit ? 'split' : type)},
        paid_date          = ${q(t.dmy)},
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
  try {
    const { calc } = await calcOf(id, paidNow);
    if (calc && have.has('net_payable') && have.has('round_off')) w.push(`UPDATE invoice SET net_payable = ${ps(fl(calc.net_payable))},
                                 round_off = ${ps(fl(calc.round_off))} WHERE id = ${id};`);
  } catch (e) { console.error('bill pay: net payable snapshot of', id, e.message); }
  const cu = cells(await mysql(`SELECT COUNT(*) FROM user WHERE userphone=${q(String(paidNow.customer_phone ?? ''))};`))[0];
  w.push(iv(cu) === 0 ? `INSERT INTO user (userphone, username) VALUES (${q(String(paidNow.customer_phone ?? ''))},${q(String(paidNow.customer_name ?? ''))});`
    : `UPDATE user SET username=${q(String(paidNow.customer_name ?? ''))} WHERE userphone=${q(String(paidNow.customer_phone ?? ''))};`);
  await mysql(w.join('\n'));
  audit(me, 'bill paid', `${paidNow.invoice_no || id} ${isSplit ? 'split' : type} as ${st.n}`);
  await settle();
  if (waOn()) waBill(id).catch(e => { WA.set(id, { ok: false, why: String(e.message).slice(0, 160), at: C.stamp(C.now()) }); console.error('bill WhatsApp', id, e.message); });
  return {};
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
  const t = now();
  const list = await rows(`SELECT JSON_OBJECT('id', i.id, 'no', CAST(i.invoice_no AS CHAR), 'time', CAST(i.time AS CHAR), 'cust', CAST(i.customer_name AS CHAR), 'ph', CAST(i.customer_phone AS CHAR),
      'type', CAST(i.type AS CHAR), 'st', CAST(i.payment_status AS CHAR), 'total', CAST(i.total_amount AS CHAR), 'jc', CAST(i.job_card_id AS CHAR), 'by', CAST(i.created_by_name AS CHAR),
      'items', CAST(COALESCE((SELECT SUM(CAST(ii.selling_price AS DECIMAL(12,2))) FROM invoice_items ii WHERE ii.invoice_id = i.id), 0) AS CHAR),
      'n', (SELECT COUNT(*) FROM invoice_items ii WHERE ii.invoice_id = i.id))
    FROM invoice i WHERE i.date = ${q(t.dmy)} ORDER BY i.id DESC;`);
  return { on: true, date: t.dmy, list: list.map(r => ({ id: iv(r.id), no: String(r.no ?? '') || '#' + r.id, time: String(r.time ?? ''), cust: String(r.cust ?? ''), ph: String(r.ph ?? ''),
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
async function waBill(id) {
  const ok = waReady();
  if (!ok.ok) { WA.set(id, { ok: false, why: ok.why, at: C.stamp(C.now()) }); return; }
  const c = WAC(), inv = await invRow(id), { calc } = await calcOf(id, inv);
  const no = !empty(inv.invoice_no) ? String(inv.invoice_no) : 'BS2627/' + id;
  const file = `bill_${id}_${now().unix}.jpg`, out = path.join(c.dir, file);
  await new Promise(resolve => execFile(c.node, [c.script, `${c.site}/print-thermal.php?id=${id}`, out], { timeout: 90000 }, () => resolve()));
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

module.exports = { isOn, ready, state, settings, saveSettings, create, view, addItem, scan, search, setQty, removeItem, nameOf, customer, billTo, pay, lock, today,
  // for the tests
  gstSplit, unitOf, le0, R, ps };
