// server/stockwrite.js — approved purchase bills into the billing's parts list (update 26, Sam 3 Dec 2026, plan point 7; his
// answer "HAA START ALL PHASE NOW IN ONESHOT", 09:02 IST).
// When the manager approves the price of a vendor bill's items (New stock · selling price · Approve), they go into their
// billing at once, in ONE MySQL transaction per approval: all the items go in, or none.
//   a part the billing has   stock + the good pieces (received − damaged), MRP, purchase price, GST %, the low-stock alert,
//                            the HSN when it has none, and on the Bike Surgeon billing the Customer / Mechanic / Wholesaler
//                            discounts (% off MRP, the way its bill reads them). The Moto Lab bills at net_cost_price, so
//                            there that column gets the selling price (and purchase_price the purchase price).
//                            Only the values that really change are written.
//   a new part               a new row with the columns the billing's own Add product fills (product/insert-product.php)
// The shelf the counter types later goes into the billing's rack too. Every changed column is logged here (who, when,
// old → new; table stock_writes) and shown on the bill. Inventory reads the billing every few seconds, so it shows there too.
// Stock is added the billing's own way (stock + n on its text column), only when the billing's stock is a whole number; a
// part that went away or changed in the moment between the read and the write stops the whole approval (nothing is saved).
// .env: STOCK_DB_USER + STOCK_DB_PASS (a login that may only read the parts, add a part and change these columns of a part:
// bash /root/bs-erp-update.sh stock makes it) with the billing lines the link already has (OLD_DB_HOST, OLD_DB_PORT,
// OLD_DB_BS, OLD_DB_ML, OLD_DB_PUBKEY, MYSQL_BIN). The owner can switch it off in Settings (then the counter adds the pieces
// in the billing by hand, as before).
'use strict';
const { spawn } = require('node:child_process');
const db = require('./db');
const C = require('./clock');
const billing = require('./billing');

const env = k => String(process.env[k] || '').trim();
const fail = (status, msg) => { throw Object.assign(new Error(msg), { status }); };
const DBS = { BS: 'OLD_DB_BS', ML: 'OLD_DB_ML' };
const NAMES = { BS: 'Bike Surgeon parts list', ML: 'The Moto Lab parts list' };   // words on screen (Sam 29 Nov: no "billing" in the ERP)
const login = () => !!(env('STOCK_DB_USER') && process.env.STOCK_DB_PASS);
// STOCK_STORES (set by the root word): the parts lists the login may write (BS,ML); unset = both
const stores = () => (env('STOCK_STORES') || 'BS,ML').toUpperCase().split(/[\s,]+/);
const ready = store => !!DBS[store] && billing.live(store) && login() && stores().includes(store);
const switchOn = () => db.setting('stock_write', 'on') !== 'off';
const isOn = store => ready(store) && switchOn();
const status = () => ({ login: login(), on: switchOn(), stores: Object.fromEntries(['BS', 'ML'].map(s => [s, { live: billing.live(s), ready: ready(s), on: isOn(s) }])) });

// ---------------- MySQL (the SQL goes in on stdin: a big bill is more than one command-line word may hold) ----------------
function run(store, sql) {
  const args = ['-h', env('OLD_DB_HOST') || '127.0.0.1', '-P', env('OLD_DB_PORT') || '3306', '-u', env('STOCK_DB_USER'), '--batch', '--raw',
    '--skip-column-names', '--default-character-set=utf8mb4', ...(env('OLD_DB_PUBKEY') === '0' ? [] : ['--get-server-public-key']), env(DBS[store])];
  return new Promise((resolve, reject) => {
    let ch;
    try { ch = spawn(env('MYSQL_BIN') || 'mysql', args, { env: { ...process.env, MYSQL_PWD: process.env.STOCK_DB_PASS || '' } }); }
    catch (e) { reject(Object.assign(new Error(e.message), { killed: false })); return; }
    const out = [], err = [];
    let killed = false, done = false;
    const end = f => { if (!done) { done = true; clearTimeout(timer); f(); } };
    const timer = setTimeout(() => { killed = true; try { ch.kill('SIGKILL'); } catch { /* gone */ } }, Number(env('STOCK_DB_TIMEOUT')) || 30000);
    ch.stdout.on('data', d => out.push(d));
    ch.stderr.on('data', d => err.push(d));
    ch.on('error', e => end(() => reject(Object.assign(new Error(String(e.message).slice(0, 200)), { killed: false }))));
    ch.on('close', code => end(() => {
      if (code === 0 && !killed) return resolve(Buffer.concat(out).toString('utf8'));
      const msg = Buffer.concat(err).toString('utf8').replace(/\s+/g, ' ').trim().slice(0, 200) || (killed ? 'no answer in time' : `mysql stopped (${code})`);
      // killed = the answer is unknown (no answer in time, the program stopped by a signal, the connection lost mid-way):
      // the items may or may not be in, so they wait for a person's check
      reject(Object.assign(new Error(msg), { killed: killed || code === null || /\b(2013|2006)\b|Lost connection|gone away/i.test(msg) }));
    }));
    ch.stdin.on('error', () => { /* the program stopped early: its answer says why */ });
    ch.stdin.end(sql);
  });
}

// ---------------- values the billing's way ----------------------------------------------------------------------------
// text: quotes doubled (the same with or without NO_BACKSLASH_ESCAPES); a backslash or control character is left out
const q = v => `'${String(v ?? '').replace(/[\\\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/'/g, "''")}'`;
// a number as PHP writes a float into the billing's text columns ("1250", "12.5")
const n2 = v => String(Math.round((Number(v) || 0) * 100) / 100);
const pad = n => String(n).padStart(2, '0');
const ymdHis = () => { const d = C.now(); return `${C.ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const WHOLE = /^ *-?[0-9]+ *$/;
const rs = v => (v == null || v === '' ? '—' : `₹${n2(v)}`);

// the columns of the billing's parts table (only those are written), kept 10 minutes
const colCache = { BS: null, ML: null }, colAt = { BS: 0, ML: 0 };
async function cols(store) {
  if (colCache[store] && Date.now() - colAt[store] < 600000) return colCache[store];
  const out = await run(store, "SELECT 'E', ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cms_products';\n"
    + "SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('cms_products');\n"
    // the columns a new row must fill (no default, not NULL): a new part gets 0 / '' / now in those it does not set itself
    + "SELECT 'R', COLUMN_NAME, DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cms_products' AND IS_NULLABLE = 'NO' AND COLUMN_DEFAULT IS NULL AND EXTRA NOT LIKE '%auto_increment%';");
  const rows = out.split('\n').map(l => l.split('\t'));
  const set = new Set(rows.filter(x => x[0] === 'cms_products' && x[1]).map(x => x[1].trim()));
  set.req = new Map(rows.filter(x => x[0] === 'R' && x[1]).map(x => [x[1].trim(), String(x[2] || '').trim().toLowerCase()]));
  if (!set.has('id') || !set.has('stock')) fail(502, `The ${NAMES[store]} could not be read.`);
  // one approval is one transaction: only a table that can undo a half-done approval (InnoDB) is written
  const eng = String((rows.find(x => x[0] === 'E') || [])[1] || '').trim();
  if (eng.toLowerCase() !== 'innodb') fail(409, `The ${NAMES[store]} cannot take a safe write (its table is ${eng || 'unknown'}, not InnoDB). Nothing was written: add the pieces by hand.`);
  colCache[store] = set; colAt[store] = Date.now();
  return set;
}
const RD = { id: 'id', st: 'stock', mrp: 'gross_selling_price', cp: 'net_cost_price', pp: 'purchase_price', tax: 'tax_rate', gi: 'gst_included', du: 'discount_to_user',
  dw: 'discount_to_wholeseller', dm: 'discount_to_mechanic', al: 'stock_alert_on', hsn: 'hsn', rack: 'rack', n: 'name', sn: 'serial_no' };
async function rows(store, ids, have) {
  const m = new Map();
  if (!ids.length) return m;
  const c = Object.entries(RD).filter(([, col]) => have.has(col));
  const out = await run(store, `SELECT JSON_OBJECT(${c.map(([k, col]) => `'${k}', \`${col}\``).join(', ')}) FROM \`cms_products\` WHERE id IN (${ids.map(Number).join(',')});`);
  for (const line of out.split('\n')) if (line.trim()) { try { const r = JSON.parse(line); m.set(Number(r.id), r); } catch { /* a broken row is skipped */ } }
  return m;
}

// The columns an approved item sets, with how each is compared (a price "1,250.00" in the billing is 1250, as its bill reads it)
const money = v => billing.money(v), pct = v => billing.fl(v), whole = v => Math.trunc(billing.fl(v));
function wants(store, it, have) {
  const w = [['gross_selling_price', 'MRP', it.mrp, money, rs]];
  if (store === 'ML') {
    w.push(['net_cost_price', 'Selling price', it.sell, money, rs]);
    if (have.has('purchase_price')) w.push(['purchase_price', 'Purchase price', it.cost, money, rs]);
  } else {
    w.push(['net_cost_price', 'Purchase price', it.cost, money, rs],
      ['discount_to_user', 'Customer discount %', it.du, pct, n2], ['discount_to_mechanic', 'Mechanic discount %', it.dm, pct, n2],
      ['discount_to_wholeseller', 'Wholesaler discount %', it.dw, pct, n2]);
  }
  w.push(['tax_rate', 'GST %', it.gst, pct, n2]);
  if (it.alert != null) w.push(['stock_alert_on', 'Alert at', it.alert, whole, v => String(whole(v))]);
  return w.filter(([c, , v]) => have.has(c) && v != null && Number.isFinite(Number(v)));
}

// One approval of a store's items. items: [{ line, bill, prod (the billing's id, or null for a new part), pno, name, brand,
// hsn, gst, mrp, cost (one piece with GST), sell, du, dm, dw (% off MRP), alert, qty (good pieces) }]
// Answers { ids: Map line → billing id, logs: [{ line, bill, prod, pno, name, what, old, new }] }; throws when nothing was saved
// (killed = true: the billing did not answer in time, so it is not known whether it was saved).
async function write(me, store, items) {
  if (!isOn(store)) fail(409, `Writing into the ${NAMES[store]} is off.`);
  const have = await cols(store);
  const cur = await rows(store, [...new Set(items.filter(i => i.prod).map(i => i.prod))], have);
  for (const it of items) if (it.prod) {
    const o = cur.get(it.prod);
    if (!o) fail(409, `${it.name} (${it.pno}) is not in the ${NAMES[store]} any more. The supervisor checks this item again.`);
    if (o.st != null && String(o.st).trim() !== '' && !WHOLE.test(String(o.st))) fail(409, `The ${NAMES[store]} has "${String(o.st).slice(0, 20)}" as the stock of ${it.name} (${it.pno}): not a number. Correct it there, then approve again.`);
  }
  const sql = ['START TRANSACTION;'], logs = [], newLines = new Map(), plan = [];
  // the same new part twice in one approval is one new row with both quantities
  const newBy = new Map();
  for (const it of items) {
    if (it.prod) { plan.push(it); continue; }
    const k = String(it.pno || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || `L${it.line}`;
    const first = newBy.get(k);
    if (first) { first.qty += it.qty; first.also.push(it); } else { const x = { ...it, also: [] }; newBy.set(k, x); plan.push(x); }
  }
  // after an earlier line of the same part in this approval, the next one starts from its new values
  const now = new Map();
  const add = (it, prod, what, oldV, newV) => logs.push({ line: it.line, bill: it.bill, prod, pno: it.pno, name: it.name, what, old: oldV, new: newV });
  for (const it of plan) {
    if (it.prod) {
      const o = { ...cur.get(it.prod), ...(now.get(it.prod) || {}) };
      const set = [];
      // a part whose prices the billing keeps without GST (gst_included = no) gets all of them again, with GST, and the flag
      const exGst = have.has('gst_included') && String(o.gi ?? '').trim().toLowerCase() === 'no';
      for (const [c, label, v, read, show] of wants(store, it, have)) {
        const k = Object.keys(RD).find(x => RD[x] === c);
        const oldRaw = k ? o[k] : null;
        if (!exGst && oldRaw != null && String(oldRaw).trim() !== '' && Math.abs(read(oldRaw) - Number(v)) < 0.005) continue;
        set.push(`\`${c}\` = ${q(c === 'stock_alert_on' ? String(whole(v)) : n2(v))}`);
        add(it, it.prod, label, oldRaw == null || String(oldRaw).trim() === '' ? '—' : show(oldRaw), show(v));
        if (k) o[k] = c === 'stock_alert_on' ? String(whole(v)) : n2(v);
      }
      if (exGst) { set.push("`gst_included` = 'yes'"); add(it, it.prod, 'Prices with GST', 'no', 'yes'); o.gi = 'yes'; }
      if (have.has('hsn') && it.hsn && !String(o.hsn ?? '').trim()) { set.push(`\`hsn\` = ${q(it.hsn)}`); add(it, it.prod, 'HSN', '—', it.hsn); o.hsn = it.hsn; }
      const empty = o.st == null || String(o.st).trim() === '';
      if (it.qty > 0) {
        const before = empty ? 0 : Number(String(o.st).trim());
        set.unshift(`\`stock\` = ${empty ? q(String(it.qty)) : `CAST(TRIM(\`stock\`) AS SIGNED) + ${Math.trunc(it.qty)}`}`);
        add(it, it.prod, 'Stock', String(before), `${before + it.qty} (+${it.qty})`);
        o.st = String(before + it.qty);
      }
      now.set(it.prod, o);
      if (!set.length) continue;
      const where = it.qty > 0 ? (empty ? " AND (`stock` IS NULL OR TRIM(`stock`) = '')" : " AND TRIM(`stock`) REGEXP '^-?[0-9]+$'") : '';
      sql.push(`UPDATE \`cms_products\` SET ${set.join(', ')} WHERE id = ${Number(it.prod)}${where};`);
      // the row must have changed (not gone, its stock still a whole number): else the whole approval stops here, nothing saved
      sql.push('INSERT INTO `cms_products` (`id`) SELECT MIN(`id`) FROM `cms_products` HAVING ROW_COUNT() <> 1;');
    } else {
      const v = Object.fromEntries(wants(store, it, have).map(([c, , x]) => [c, c === 'stock_alert_on' ? String(whole(x)) : n2(x)]));
      const row = { name: it.name, description: it.name, brand: String(it.brand || '').toUpperCase(), model: '', gst_included: 'yes',
        discount_to_user: '0', discount_to_mechanic: '0', discount_to_wholeseller: '0', ...v, stock: String(Math.trunc(it.qty)),
        batch_no: '', serial_no: it.pno, bar_code: '', image: '', image1: '', image2: '', rack: '', hsn: it.hsn || '', added_by_id: '0', added_by_name: me.name || 'Inventory', added_at: ymdHis() };
      for (const [c, t] of have.req || []) if (!(c in row) && c !== 'id') row[c] = /int|dec|float|double|num|bit|real/.test(t) ? '0' : t === 'date' ? ymdHis().slice(0, 10) : /date|time/.test(t) ? ymdHis() : t === 'year' ? ymdHis().slice(0, 4) : '';
      const cs = Object.keys(row).filter(c => have.has(c));
      sql.push(`INSERT INTO \`cms_products\` (${cs.map(c => `\`${c}\``).join(', ')}) VALUES (${cs.map(c => q(row[c])).join(', ')});`);
      sql.push(`SELECT 'N' AS t, ${Number(it.line)} AS l, LAST_INSERT_ID() AS i;`);
      newLines.set(Number(it.line), it);
    }
  }
  sql.push('COMMIT;');
  const ids = new Map();
  for (const it of items) if (it.prod) ids.set(Number(it.line), Number(it.prod));
  if (sql.length === 2) return { ids, logs };   // nothing changes in the billing (all pieces damaged, prices the same)
  const out = await run(store, sql.join('\n'));
  for (const line of out.split('\n')) {
    const [tag, l, id] = line.split('\t');
    if (tag !== 'N' || !(Number(id) > 0)) continue;
    const it = newLines.get(Number(l));
    if (!it) continue;
    for (const x of [it, ...it.also]) ids.set(Number(x.line), Number(id));
    add(it, Number(id), 'New part', '—', `${it.name} (${it.pno}), stock ${it.qty}, MRP ${rs(it.mrp)}`);
    for (const x of it.also) add(x, Number(id), 'Stock', '(same new part)', `+${x.qty}`);
  }
  // saved, but a new part's number is not known: the items wait for a person's check (Already in), never written twice
  for (const it of newLines.values()) if (!ids.has(Number(it.line))) throw Object.assign(new Error(`The ${NAMES[store]} saved this approval but did not give the number of the new part ${it.name}: check the parts, then press Already in.`), { status: 502, unsure: true });
  return { ids, logs };
}

// the shelf the counter typed, into the billing's rack (answers the old rack)
async function setRack(store, prod, rack) {
  if (!isOn(store)) fail(409, `Writing into the ${NAMES[store]} is off.`);
  const have = await cols(store);
  if (!have.has('rack')) return null;
  const o = (await rows(store, [Number(prod)], have)).get(Number(prod));
  if (!o) fail(409, `This part is not in the ${NAMES[store]} any more.`);
  if (String(o.rack ?? '').trim() === rack) return { old: rack, same: true };
  await run(store, `UPDATE \`cms_products\` SET \`rack\` = ${q(rack)} WHERE id = ${Number(prod)};`);
  return { old: String(o.rack ?? '').trim() };
}

module.exports = { ready, isOn, status, write, setRack, NAMES, _: { q, n2, run, cols, rows, wants } };
