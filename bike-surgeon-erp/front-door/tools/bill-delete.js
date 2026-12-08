// Test vendor bills out for good (root word: bash /root/bs-erp-update.sh billdelete [day]; Sam 4 Dec 4:01 PM: "the bills I
// uploaded from Misba's portal for testing, Royal Bikes and Bajaj: delete them from Misba's portal, Nagaraj's portal and
// Ganesh's notifications, everything pushed on 4 December"). Lists the vendor bills sent from Upload vendor bill that day
// (Inventory 2.0), then deletes the chosen ones: the bill, its items, its payments and due date changes, its bell alerts
// (New stock, the price, late, short, discount, totals), its mail that has not gone yet, its bill photos, and a part the bill
// made that nothing else uses (taken off the list). So it goes from Misba's uploads, Nagaraj's New stock, Ganesh's list and
// popups, Dues, the Payment calendar and the vendor's bills. Never a bill whose items went into the stock or the parts list.
// A copy of the database goes to the backup folder first. The next bill number is the one after the highest bill left.
//   node bill-delete.js list   <inventory.db> <day>
//   node bill-delete.js delete <inventory.db> <day> <backup folder> VB-0001 …   (or ALL: every bill of that day that may go)
// <day>: 2026-12-04, 04-12-2026, 4-12 or 4/12 (this year); empty = 4 Dec 2026 (the day Sam named); or a bill number, like
// VB-0003 (Sam 8 Dec 10:23 PM: "Ad Bajaj 2265, uploaded at the start for testing: out from Misba's uploads, its items, the
// requests to the Manager and Nagaraj, the admin panel, everywhere"): that one bill, whatever day it came. BILL_DIR = the bill
// photos' folder when Inventory 2.0's .env moves it (else "bills" next to the database).
'use strict';
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const [mode, file, dayIn, ...rest] = process.argv.slice(2);
if (!file || !fs.existsSync(file)) { console.log('FAILED  the Inventory 2.0 database was not found. Nothing changed.'); process.exit(1); }
const D = new DatabaseSync(file); D.exec('PRAGMA busy_timeout = 8000');
const has = t => !!D.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
const cols = t => (has(t) ? D.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name) : []);
if (!has('vendor_bills') || !has('vendor_bill_lines') || !cols('vendor_bills').includes('flow')) { console.log('FAILED  this database has no vendor bills of Upload vendor bill. Nothing changed.'); process.exit(1); }
const rs = v => '₹' + (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const cut = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const ist = () => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
const stamp = () => { const p = ist(); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`; };

// the day: typed forms, else 4 Dec 2026
function dayOf(s) {
  s = String(s || '').trim();
  if (!s) return '2026-12-04';
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return ok(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-./](\d{1,2})(?:[-./](\d{2}|\d{4}))?$/.exec(s);
  if (m) return ok(m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : +ist().year, +m[2], +m[1]);
  return '';
}
function ok(y, mo, d) { const t = new Date(Date.UTC(y, mo - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` : ''; }
// typed forms: VB-0007, vb-7, VB7 and V8-0007 (an 8 for the B) are all VB-0007
const norm = w => { const m = /^V[B8]-?0*(\d{1,6})$/.exec(w); return m ? `VB-${m[1].padStart(4, '0')}` : w; };
const BYNO = /^V[B8]-?\d{1,6}$/.test(String(dayIn || '').toUpperCase().replace(/[^A-Z0-9-]/g, '')) ? norm(String(dayIn).toUpperCase().replace(/[^A-Z0-9-]/g, '')) : '';
const DAY = BYNO ? '' : dayOf(dayIn);
if (!BYNO && !DAY) { console.log(`FAILED  "${cut(dayIn, 20)}" is not a day (type it like 04-12-2026) or a bill number (like VB-0003). Nothing changed.`); process.exit(1); }
const dmy = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || '')); return m ? `${m[3]}-${m[2]}-${m[1]}` : String(s || ''); };

const STAGE = { nagaraj: 'with the Supervisor (New stock)', ganesh: 'with the Manager (price)', counters: 'with the counters', done: 'in stock' };
const SW = has('stock_writes'), MV = has('stock_moves'), PAY = has('vendor_payments'), DE = has('due_edits'), BF = has('bill_files');
const LC = cols('vendor_bill_lines'), hasBw = LC.includes('bw'), hasSt = LC.includes('st');
// why a bill must stay: its pieces are in the stock or the parts list already
function blockOf(b) {
  const one = (sql, ...a) => D.prepare(sql).get(...a);
  if (hasSt && one("SELECT 1 AS x FROM vendor_bill_lines WHERE bill = ? AND st = 'stocked'", b.id)) return 'its items are in the stock already';
  if (hasBw && one("SELECT 1 AS x FROM vendor_bill_lines WHERE bill = ? AND bw IN ('done','sending','unsure')", b.id)) return 'its items went into the parts list already';
  if (SW && one('SELECT 1 AS x FROM stock_writes WHERE bill = ?', b.id)) return 'it changed the parts list already';
  if (MV && one("SELECT 1 AS x FROM stock_moves WHERE ref = ? OR ref LIKE ? ESCAPE '\\'", b.no, b.no.replace(/[\\%_]/g, '\\$&') + ' /%')) return 'its stock went in already';
  if (b.status === 'CLEARED') return 'it is fully paid';
  return '';
}
const BILLS = D.prepare(`SELECT b.*, v.name vname, (SELECT count(*) FROM vendor_bill_lines l WHERE l.bill = b.id) items FROM vendor_bills b LEFT JOIN vendors v ON v.id = b.vendor
  WHERE b.flow = 1 AND ${BYNO ? 'b.no = ?' : 'substr(b.at, 1, 10) = ?'} ORDER BY b.id`).all(BYNO || DAY);
const OF = BYNO ? `${BYNO}` : `bills of ${dmy(DAY)}`;
for (const b of BILLS) b.block = blockOf(b);

if (mode === 'list') {
  console.log(BYNO ? `Vendor bill ${BYNO} (sent from Upload vendor bill):` : `Vendor bills sent from Upload vendor bill on ${dmy(DAY)}:`);
  if (!BILLS.length) { console.log(BYNO ? `  none: ${BYNO} is not a bill sent from Upload vendor bill, or it is gone already` : '  none'); process.exit(3); }
  for (const b of BILLS) {
    console.log(`  ${b.no.padEnd(8)} ${BYNO ? dmy(b.at) + ' ' : ''}${String(b.at).slice(11, 16)}  ${cut(b.vname || '?', 22).padEnd(22)}  bill ${cut(b.inv_no, 14).padEnd(14)} ${rs(b.amount).padEnd(11)} ${String(b.items).padStart(3)} item${b.items === 1 ? ' ' : 's'}  by ${cut(b.by, 14).padEnd(14)} ${b.status === 'CANCELLED' ? 'cancelled' : STAGE[b.stage] || b.stage}${b.block ? `  STAYS: ${b.block}` : ''}`);
  }
  process.exit(0);
}
if (mode !== 'delete') { console.log('Use: list or delete'); process.exit(1); }

const [bk, ...words] = rest;
const all = words.length === 1 && /^all$/i.test(words[0]);
const want = all ? null : [...new Set(words.map(w => norm(String(w).toUpperCase().replace(/[^A-Z0-9-]/g, ''))).filter(Boolean))];
if (!all && !want.length) { console.log('No bill number typed. Nothing changed.'); process.exit(3); }
if (want) for (const w of want) if (!BILLS.some(b => b.no === w)) { console.log(`FAILED  ${w} is not in the list above (${OF}). Nothing changed.`); process.exit(1); }
const P = BILLS.filter(b => (all ? !b.block : want.includes(b.no)));
const stays = P.filter(b => b.block);
if (stays.length) { for (const b of stays) console.log(`FAILED  ${b.no} stays: ${b.block}.`); console.log('Nothing changed.'); process.exit(1); }
if (!P.length) { console.log('Nothing to delete.'); process.exit(3); }

// 1 a copy of the database
if (!bk || !fs.existsSync(bk)) { console.log('FAILED  the backup folder is missing. Nothing changed.'); process.exit(1); }
try { D.exec(`VACUUM INTO '${path.join(bk, 'inventory.db').replace(/'/g, "''")}'`); }
catch (e) { console.log(`FAILED  the copy of the database (${e.message}). Nothing changed.`); process.exit(1); }
console.log(`OK      a copy of the database first: ${bk}`);

// 2 everything of each bill, in one go
const at = stamp(), nos = P.map(b => b.no), files = [];
const PC = cols('parts'), REFS = ['vendor_bill_lines', 'stock_moves', 'sales', 'photos', 'transfers', 'order_sheet', 'counts', 'vendor_returns'].filter(t => cols(t).includes('part'));
let partsOff = 0;
D.exec('BEGIN IMMEDIATE');
try {
  for (const b0 of P) {
    const b = D.prepare('SELECT * FROM vendor_bills WHERE id = ?').get(b0.id);
    if (!b) continue;   // gone already
    const why = blockOf(b); if (why) throw new Error(`${b.no}: ${why} (just now)`);
    const lines = D.prepare('SELECT * FROM vendor_bill_lines WHERE bill = ?').all(b.id);
    // the bell: every alert of the bill has the bill's number (New stock, price, late, short, discount, totals)
    if (has('alerts')) D.prepare('DELETE FROM alerts WHERE ref = ?').run(b.no);
    if (has('outbox')) D.prepare('DELETE FROM outbox WHERE ext_id = ? AND sent_at IS NULL').run(`MAIL-price-${b.id}`);
    if (PAY) D.prepare('DELETE FROM vendor_payments WHERE bill = ?').run(b.id);
    if (DE) D.prepare('DELETE FROM due_edits WHERE bill = ?').run(b.id);
    if (BF) { for (const f of D.prepare('SELECT file FROM bill_files WHERE bill = ?').all(b.id)) files.push(f.file); D.prepare('DELETE FROM bill_files WHERE bill = ?').run(b.id); }
    D.prepare('DELETE FROM vendor_bill_lines WHERE bill = ?').run(b.id);
    D.prepare('DELETE FROM vendor_bills WHERE id = ?').run(b.id);
    // a part this bill made (Bike Pharma store, while the billing link was off) that nothing else uses: off the list
    if (PC.includes('added_at') && PC.includes('active')) for (const id of new Set(lines.map(l => l.part).filter(Boolean))) {
      const p = D.prepare("SELECT * FROM parts WHERE id = ? AND store = 'BP' AND active = 1 AND stock = 0 AND added_by = ? AND added_at >= ?").get(id, b.by, String(b.at).slice(0, 16));
      if (!p || REFS.some(t => D.prepare(`SELECT 1 AS x FROM ${t} WHERE part = ?`).get(id))) continue;
      D.prepare('UPDATE parts SET active = 0, upd = ?, v = v + 1 WHERE id = ?').run(Date.now(), id); partsOff++;
    }
  }
  // the next number: one after the highest bill left (never lower than a number that is still used)
  const left = D.prepare("SELECT no FROM vendor_bills WHERE no LIKE 'VB-%'").all().map(r => Number((/^VB-(\d+)$/.exec(r.no) || [])[1]) || 0);
  const top = left.length ? Math.max(0, ...left) : 0;
  if (has('settings')) {
    const s = D.prepare("SELECT value FROM settings WHERE key = 'seq_VB'").get();
    if (s && Number(s.value) > top) D.prepare("UPDATE settings SET value = ? WHERE key = 'seq_VB'").run(String(top));
  }
  if (has('audit_log')) D.prepare('INSERT INTO audit_log (at, account_id, who, action, detail) VALUES (?,?,?,?,?)').run(at, null, 'root', 'test vendor bills deleted (root)', P.map(b => `${b.no} ${b.vname || ''} ${b.inv_no} ${rs(b.amount)}`).join('; ').slice(0, 900));
  D.exec('COMMIT');
} catch (e) { try { D.exec('ROLLBACK'); } catch { /* not open */ } console.log(`FAILED  ${e.message}. Nothing changed.`); process.exit(1); }

// 3 the bill photos' files (the rows are gone already)
const dir = process.env.BILL_DIR || path.join(path.dirname(file), 'bills');
let gone = 0;
for (const f of files) { if (!/^[A-Za-z0-9._-]+$/.test(f)) continue; try { fs.unlinkSync(path.join(dir, f)); gone++; } catch { /* already gone */ } }
console.log(`OK      deleted: ${P.map(b => `${b.no} (${cut(b.vname || '?', 18)} ${cut(b.inv_no, 12)})`).join(', ')}`);
if (files.length) console.log(`OK      ${gone} bill photo${gone === 1 ? '' : 's'} deleted`);
if (partsOff) console.log(`OK      ${partsOff} part${partsOff === 1 ? '' : 's'} these bills had made (nothing else uses them) taken off the parts list`);
console.log(`Done: ${nos.length} bill${nos.length === 1 ? '' : 's'} deleted. Open the pages again (reload) to see them gone.`);
