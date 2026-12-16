// Test bills out for good (root word: bash /root/bs-erp-update.sh invoicedelete; Sam 16 Dec 10:47 AM IST: the test bill
// BS2627/6002, ₹70, made at Counter 3 in Taslim's login): shows the bills typed by their number, then deletes them after YES:
// the bill, its lines (each part's stock goes back), its advance line. A pre-order on the bill goes back to Arrived (its advance
// stays with it; orderdelete can then take the pre-order out); an advance taken on the bill itself and a money-back line of its
// payment go with the bill. Never a job card's bill, a mechanic's bill, a cancelled one, one paid from the customer's wallet,
// or one with a return, a coupon, dealer credit or anything else of the billing pointing at it.
// A copy first: the bill's rows (JSON) and the admin panel's database, in the backup folder.
//   node invoice-delete.js show   <admin.db> BS2627/6002 …
//   node invoice-delete.js delete <admin.db> <backup folder> BS2627/6002 …
// The billing (MySQL) as its root: IDEL_MYSQL = the mysql program, IDEL_ARGS = its login (JSON list), IDEL_DB = the database,
// MYSQL_PWD = the root password when there is one.
'use strict';
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const [mode, adb, ...rest] = process.argv.slice(2);
const BIN = process.env.IDEL_MYSQL || 'mysql', DBN = process.env.IDEL_DB || '';
let ARGS = [];
try { ARGS = JSON.parse(process.env.IDEL_ARGS || '[]'); } catch { ARGS = []; }
const out = m => console.log(m), stop = (m, code = 1) => { out(m); process.exit(code); };
if (!/^[A-Za-z0-9_$-]+$/.test(DBN) || !Array.isArray(ARGS)) stop('FAILED  the billing database is not known. Nothing changed.');
if (!adb || !fs.existsSync(adb)) stop('FAILED  the admin panel database was not found. Nothing changed.');
const A = new DatabaseSync(adb); A.exec('PRAGMA busy_timeout = 8000');
const has = t => !!A.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);

// the billing: SQL on stdin, rows of one JSON_OBJECT each
function my(sql) {
  const r = spawnSync(BIN, [...ARGS, '--batch', '--raw', '--skip-column-names', DBN], { input: sql, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.error) throw new Error(r.error.message);
  if (r.status !== 0) throw new Error((String(r.stderr || '').split('\n').find(l => l.trim() && !/warning/i.test(l)) || 'the billing did not answer').slice(0, 200));
  return r.stdout;
}
const rows = sql => my(sql).split('\n').filter(l => l.trim()).map(l => JSON.parse(l));
const iv = v => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
const fl = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const rs = v => '₹' + fl(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const cut = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const stamp = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`; };

// the tables that may point at a bill (invoice_id), and their columns; the billing's own list when it answers it
const KNOWN = ['invoice', 'invoice_items', 'cms_products', 'advance_payments', 'service_invoice', 'service_payments', 'cancel', 'coupon_usage', 'dealer_credit_alloc',
  'dealer_credit_notes', 'a_orders', 'a_sold', 'stock_decrease_log', 'returns', 'return_items', 'invoice_returns'];
let COLS = new Map();
try {
  for (const l of my(`SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${KNOWN.map(t => `'${t}'`).join(',')}) ORDER BY TABLE_NAME, ORDINAL_POSITION;`).split('\n')) {
    const [t, c] = l.split('\t'); if (!t || !c) continue;
    if (!COLS.has(t)) COLS.set(t, new Set()); COLS.get(t).add(c);
  }
} catch (e) { stop(`FAILED  the billing could not be read (${e.message}). Nothing changed.`); }
for (const t of ['invoice', 'invoice_items']) if (!COLS.has(t)) stop(`FAILED  the billing has no table ${t}. Nothing changed.`);
let LINKED = [...COLS].filter(([t, c]) => c.has('invoice_id') && !['invoice_items', 'advance_payments'].includes(t)).map(([t]) => t);
try {   // every other table of the billing with an invoice_id too (the real server answers this; a short list is enough else)
  const more = my("SELECT DISTINCT TABLE_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'invoice_id';").split('\n').map(x => x.trim()).filter(Boolean);
  LINKED = [...new Set([...LINKED, ...more.filter(t => /^[A-Za-z0-9_]+$/.test(t) && !['invoice_items', 'advance_payments'].includes(t))])];
} catch { /* the short list */ }
const ic = c => COLS.get('invoice').has(c);
const col = (c, as = c) => (ic(c) ? `'${as}', CAST(\`${c}\` AS CHAR)` : `'${as}', ''`);

// the bill numbers typed: BS2627/6002 (or bs2627/6002); a bare number (6002) when exactly one bill ends with /6002
const words = mode === 'delete' ? rest.slice(1) : rest;
const want = [...new Set(words.map(w => String(w).toUpperCase().replace(/[^A-Z0-9/-]/g, '')).filter(Boolean))];
if (!want.length) stop('No bill number typed. Nothing changed.', 3);
if (want.length > 20) stop('FAILED  at most 20 bills at a time. Nothing changed.');
function billOf(w) {
  if (!/^[A-Z0-9][A-Z0-9/-]{0,39}$/.test(w)) return { err: `${w} is not a bill number` };
  const sel = `SELECT JSON_OBJECT('id', id, 'no', CAST(invoice_no AS CHAR), ${col('customer_name', 'cust')}, ${col('customer_phone', 'ph')}, ${col('type')}, ${col('total_amount', 'total')},
    ${col('payment_status', 'st')}, ${col('date')}, ${col('time')}, ${col('job_card_id', 'jc')}, ${col('created_by_name', 'by')}, ${col('advance_amount', 'adv')},
    ${col('wallet_used', 'wal')}, ${col('dealer_id', 'dealer')}, ${col('coupon_code', 'cpn')}) FROM invoice`;
  let L = rows(`${sel} WHERE invoice_no = '${w}' ORDER BY id;`);
  if (!L.length && /^\d{1,7}$/.test(w)) L = rows(`${sel} WHERE invoice_no LIKE '%/${w}' ORDER BY id DESC LIMIT 3;`);
  if (!L.length) return { err: `${w}: no such bill in the billing` };
  if (L.length > 1) return { err: `${w}: ${L.length} bills have this number (${L.map(x => x.no).join(', ')}): type the full number` };
  return { b: L[0] };
}
// why a bill stays (nothing is deleted then)
function why(b) {
  const id = iv(b.id), st = String(b.st || '').toUpperCase(), r = [];
  if (iv(b.jc) > 0) r.push(`it is the bill of job card #${iv(b.jc)}`);
  if (st === 'CANCELLED') r.push('it is cancelled already');
  if (st === 'CREDIT' || iv(b.dealer) > 0) r.push('it is on dealer credit');
  if (fl(b.wal) > 0) r.push(`${rs(b.wal)} of it was paid from the customer's wallet`);
  if (String(b.cpn || '').trim()) r.push(`coupon ${String(b.cpn).trim()} was used on it`);
  if (String(b.type || '').toUpperCase() === 'M' || (has('mech_bills') && A.prepare('SELECT 1 AS x FROM mech_bills WHERE bill_id = ?').get(id))) r.push("it is a mechanic's bill (wallet)");
  if (has('mech_wallet') && A.prepare('SELECT 1 AS x FROM mech_wallet WHERE bill_id = ?').get(id)) r.push("a mechanic's wallet points at it");
  for (const t of LINKED) {
    let n = 0;
    try { n = iv(my(`SELECT COUNT(*) FROM \`${t}\` WHERE invoice_id = ${id};`).trim()); } catch (e) { r.push(`${t} could not be read (${e.message.slice(0, 60)})`); continue; }
    if (n > 0) r.push(`${n} row${n === 1 ? '' : 's'} of ${t} point at it`);
  }
  return r;
}
const itemsOf = id => rows(`SELECT JSON_OBJECT('id', ii.id, 'pid', CAST(ii.product_id AS CHAR), 'q', CAST(ii.qty AS CHAR), 'n', CAST(COALESCE(NULLIF(TRIM(ii.name), ''), p.name, '') AS CHAR))
  FROM invoice_items ii LEFT JOIN cms_products p ON p.id = ii.product_id WHERE ii.invoice_id = ${id} ORDER BY ii.id;`);
const posOf = id => (has('preorders') ? A.prepare('SELECT id, no, cust, advance, status FROM preorders WHERE bill_id = ?').all(id) : []);
const advOf = id => (has('cust_adv') ? A.prepare('SELECT id, kind, amount, mode, po_id, ref FROM cust_adv WHERE bill_id = ?').all(id) : []);

let found;
try { found = want.map(w => ({ w, ...billOf(w) })); } catch (e) { stop(`FAILED  the billing could not be read (${e.message}). Nothing changed.`); }
const bad = found.filter(x => x.err);
if (bad.length) { for (const x of bad) out(`FAILED  ${x.err}.`); stop('Nothing changed.'); }
const B = found.map(x => x.b), seen = new Set();
for (const b of B) { if (seen.has(iv(b.id))) stop(`FAILED  ${b.no} is typed twice. Nothing changed.`); seen.add(iv(b.id)); }
let stays = 0;
for (const b of B) {
  const id = iv(b.id), its = itemsOf(id), pos = posOf(id), adv = advOf(id), w = why(b);
  out(`  ${String(b.no).padEnd(14)} ${`${b.date || ''} ${String(b.time || '').slice(0, 5)}`.trim().padEnd(16)}  ${cut(b.cust || '(no name)', 22).padEnd(22)}  ${rs(b.total).padEnd(9)} ${cut(b.st || '', 10).padEnd(10)} made by ${cut(b.by || '—', 20)}`);
  for (const x of its) out(`      ${cut(x.n || 'part #' + x.pid, 40)} ×${iv(x.q)}${iv(x.pid) > 0 ? '  (stock goes back)' : ''}`);
  if (!its.length) out('      no parts on it');
  if (fl(b.adv) > 0) out(`      advance ${rs(b.adv)}`);
  for (const p of pos) out(`      pre-order ${p.no} (${cut(p.cust, 20)}, advance ${rs(p.advance)}) goes back to Arrived`);
  for (const a of adv.filter(a => a.kind !== 'po')) out(`      ${a.kind === 'ret' ? 'money-back line' : 'advance taken on this bill'} ${rs(Math.abs(a.amount))} ${String(a.mode || '').toUpperCase()} goes with the bill`);
  for (const r of w) out(`      STAYS: ${r}`);
  if (w.length) stays++;
}
if (stays) stop(`FAILED  ${stays === 1 && B.length === 1 ? 'this bill stays' : `${stays} of these bills stay`}: nothing is deleted.`);
if (mode === 'show') process.exit(0);
if (mode !== 'delete') stop('Use: show or delete');

// 1 the copy: the bills' rows and the admin panel's database
const bk = rest[0];
if (!bk || !fs.existsSync(bk)) stop('FAILED  the backup folder was not found. Nothing changed.');
try {
  const dump = {};
  for (const b of B) {
    const id = iv(b.id);
    dump[b.no] = { invoice: rows(`SELECT JSON_OBJECT(${[...COLS.get('invoice')].map(c => `'${c}', \`${c}\``).join(', ')}) FROM invoice WHERE id = ${id};`),
      invoice_items: rows(`SELECT JSON_OBJECT(${[...COLS.get('invoice_items')].map(c => `'${c}', \`${c}\``).join(', ')}) FROM invoice_items WHERE invoice_id = ${id};`),
      advance_payments: COLS.has('advance_payments') ? rows(`SELECT JSON_OBJECT(${[...COLS.get('advance_payments')].map(c => `'${c}', \`${c}\``).join(', ')}) FROM advance_payments WHERE invoice_id = ${id};`) : [],
      preorders: posOf(id), cust_adv: advOf(id) };
  }
  fs.writeFileSync(path.join(bk, 'bills.json'), JSON.stringify(dump, null, 1), { mode: 0o600 });
  A.exec(`VACUUM INTO '${path.join(bk, 'admin.db').replace(/'/g, "''")}'`);
} catch (e) { stop(`FAILED  the copy (${e.message}). Nothing changed.`); }
out(`OK      a copy first: ${bk}`);

// 2 the billing, one bill at a time in one transaction each: the stock back, the advance line, the lines, the bill
const at = stamp(), done = [];
for (const b of B) {
  const id = iv(b.id), its = itemsOf(id), w = why(b);
  if (w.length) { out(`FAILED  ${b.no} changed just now: ${w.join('; ')}. It stays.`); continue; }
  const back = new Map();
  for (const x of its) if (iv(x.pid) > 0 && iv(x.q) > 0) back.set(iv(x.pid), (back.get(iv(x.pid)) || 0) + iv(x.q));
  const sql = ['START TRANSACTION;'];
  if (COLS.has('cms_products') && COLS.get('cms_products').has('stock')) for (const [pid, q] of back) sql.push(`UPDATE cms_products SET stock = stock + ${q} WHERE id = ${pid};`);
  if (COLS.has('advance_payments') && COLS.get('advance_payments').has('invoice_id')) sql.push(`DELETE FROM advance_payments WHERE invoice_id = ${id};`);
  sql.push(`DELETE FROM invoice_items WHERE invoice_id = ${id};`, `DELETE FROM invoice WHERE id = ${id};`, 'COMMIT;');
  try { my(sql.join('\n')); } catch (e) { out(`FAILED  ${b.no} (${e.message}): it stays as it was.`); continue; }
  try {   // the admin panel: its pre-orders back to Arrived, its own advance lines out
    A.exec('BEGIN IMMEDIATE');
    if (has('preorders')) A.prepare("UPDATE preorders SET status = 'arrived', bill_id = NULL, bill_no = NULL, billed_at = NULL, billed_by = NULL WHERE bill_id = ?").run(id);
    if (has('cust_adv')) {
      A.prepare("UPDATE cust_adv SET bill_id = NULL WHERE bill_id = ? AND kind = 'po'").run(id);
      A.prepare("DELETE FROM cust_adv WHERE bill_id = ? AND kind <> 'po'").run(id);
    }
    if (has('audit_log')) A.prepare('INSERT INTO audit_log (at, action, detail) VALUES (?,?,?)').run(at, 'test bill deleted (root)', `${b.no} (${rs(b.total)}, ${cut(b.cust, 40)}): ${its.length} line${its.length === 1 ? '' : 's'}, stock back`);
    if (has('settings')) A.prepare("UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision'").run();
    A.exec('COMMIT');
  } catch (e) {
    try { A.exec('ROLLBACK'); } catch { /* not open */ }
    out(`NOTE    ${b.no} is out of the billing, but the admin panel's pre-order or advance lines were not changed (${e.message}). Send me a screenshot of this.`);
  }
  done.push(b.no);
  out(`OK      ${b.no} deleted${back.size ? `; the stock of ${back.size} part${back.size === 1 ? '' : 's'} went back` : ''}`);
}
if (!done.length) stop('Nothing deleted.', 1);
out(`Done: ${done.length} bill${done.length === 1 ? '' : 's'} deleted. Open the pages again (reload) to see ${done.length === 1 ? 'it' : 'them'} gone.`);
process.exit(done.length === B.length ? 0 : 1);
