// Test orders out for good (root word: bash /root/bs-erp-update.sh orderdelete; Sam 3 Dec 1:57 PM): lists the Bike Pharma
// pre-orders (PO-…, the admin panel) and The Moto Lab customer orders (MA-…, the Moto Lab panel), then deletes the chosen ones:
// the order, its advance and money-back lines (Customer advances, the day's cash), the admin panel's copy of a Moto Lab order
// and its messages to other panels that have not gone yet. Never an order on a bill: its advance is part of that bill.
// A copy of both databases goes to the backup folder first. The next number is the one after the highest order left.
// Sam 16 Dec 10:47 AM IST: a day typed (15-12-2026, 15-12 or 2026-12-15) = every order made that day; one on a bill stays.
//   node order-delete.js list   <admin.db> <motolab.db>
//   node order-delete.js pick   <admin.db> <motolab.db> <out file> PO-0001 15-12-2026 …   (the numbers to delete go in the file)
//   node order-delete.js delete <admin.db> <motolab.db> <backup folder> PO-0001 MA-0002 …   (or ALL)
'use strict';
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const [mode, adb, mdb, ...rest] = process.argv.slice(2);
const open = f => { if (!f || !fs.existsSync(f)) return null; const d = new DatabaseSync(f); d.exec('PRAGMA busy_timeout = 8000'); return d; };
const A = open(adb), M = open(mdb);
if (!A) { console.log('FAILED  the admin panel database was not found. Nothing changed.'); process.exit(1); }
const has = (d, t) => !!(d && d.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?").get(t));
const rs = v => '₹' + (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const cut = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const dmy = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || '')); return m ? `${m[3]}-${m[2]}-${m[1]}` : String(s || ''); };
const stamp = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`; };
const ST = { open: 'Booked', ordered: 'Ordered', arrived: 'Arrived', billed: 'Billed', cancelled: 'Cancelled' };
const MST = { ordered: 'Ordered', arrived: 'Arrived', given: 'Billed', cancelled: 'Cancelled' };

// the Bike Pharma pre-orders (admin panel)
const PO = has(A, 'preorders') ? A.prepare('SELECT * FROM preorders ORDER BY id').all() : [];
const ADV = has(A, 'cust_adv');
for (const p of PO) {
  const onBill = ADV && A.prepare('SELECT 1 AS x FROM cust_adv WHERE po_id = ? AND bill_id IS NOT NULL').get(p.id);
  p.block = p.status === 'billed' || p.bill_id ? `on bill ${p.bill_no || '#' + p.bill_id}` : onBill ? 'on a bill' : '';
}
// The Moto Lab customer orders: the panel's own list, plus an order only the admin panel's copy still has
const ML = (has(M, 'records') ? M.prepare("SELECT rkey, data FROM records WHERE collection = 'orders' ORDER BY pos").all() : [])
  .map(r => { let o = {}; try { o = JSON.parse(r.data) || {}; } catch { o = {}; } return { own: true, no: String(o.no || r.rkey), o }; });
const COPY = has(A, 'ml_orders') ? A.prepare('SELECT no, j FROM ml_orders').all() : [];
for (const c of COPY) if (!ML.some(x => x.no === c.no)) { let o = {}; try { o = JSON.parse(c.j) || {}; } catch { o = {}; } ML.push({ own: false, no: c.no, o }); }
const mlBlock = o => (o.link || o.linked || o.bill || o.st === 'given' ? `on bill ${(o.link && o.link.no) || o.bill || ''}`.trim() : '');
for (const x of ML) x.block = mlBlock(x.o);

if (mode === 'list') {
  console.log('Bike Pharma pre-orders:');
  if (!PO.length) console.log('  none');
  for (const p of PO) console.log(`  ${p.no.padEnd(8)} ${dmy(p.day).padEnd(10)}  ${cut(p.cust, 20).padEnd(20)}  advance ${rs(p.advance).padEnd(9)} ${(ST[p.status] || p.status).padEnd(9)}${p.block ? `  ${p.block}: stays` : ''}`);
  console.log('');
  console.log('The Moto Lab customer orders:');
  if (!ML.length) console.log('  none');
  for (const x of ML) console.log(`  ${x.no.padEnd(8)} ${String(x.o.date || '').padEnd(10)}  ${cut(x.o.cust, 20).padEnd(20)}  advance ${rs(x.o.adv).padEnd(9)} ${(MST[x.o.st] || x.o.st || '').padEnd(9)}${x.block ? `  ${x.block}: stays` : ''}`);
  process.exit(PO.length || ML.length ? 0 : 3);
}
if (mode !== 'delete' && mode !== 'pick') { console.log('Use: list, pick or delete'); process.exit(1); }

const [bk, ...words] = rest;
const all = words.length === 1 && /^all$/i.test(words[0]);
// typed forms: PO-0001, po-1, PO1, P002, and P0-0001 (a zero for the O) are all PO-0001 (PO-0002); MA the same
const norm = w => { const m = /^(P[O0]?|MA)-?0*(\d{1,6})$/.exec(w); return m ? `${m[1] === 'MA' ? 'MA' : 'PO'}-${m[2].padStart(4, '0')}` : w; };
// a day typed: 15-12-2026, 15/12/26, 15-12 (this year; last year when that day is still to come), 2026-12-15
const p2 = n => String(n).padStart(2, '0');
const todayYmd = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
function dayOf(w) {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(w), y = 0, mo = 0, d = 0;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else if ((m = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2}|\d{4}))?$/.exec(w))) { d = +m[1]; mo = +m[2]; y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : 0; } else return '';
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  const t = todayYmd();
  if (!y) { y = +t.slice(0, 4); if (`${y}-${p2(mo)}-${p2(d)}` > t) y--; }
  return `${y}-${p2(mo)}-${p2(d)}`;
}
const ymdOf = v => { const s = String(v || ''); let m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s); if (m) return m[0]; m = /^(\d\d)-(\d\d)-(\d{4})$/.exec(s); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
if (mode === 'pick') {   // the words -> the order numbers to delete (a day: its orders not on a bill), into the file named first
  if (all) { const L = [...PO, ...ML].filter(x => !x.block); for (const x of [...PO, ...ML].filter(x => x.block)) console.log(`NOTE    ${x.no} is ${x.block}: it stays.`); if (!L.length) { console.log('Nothing to delete.'); process.exit(3); } fs.writeFileSync(bk, L.map(x => x.no).join(' ')); process.exit(0); }
  const L = [], add = x => { if (!L.includes(x)) L.push(x); };
  for (const w0 of words) {
    const w = String(w0).toUpperCase().replace(/[^A-Z0-9/.-]/g, '');
    if (!w) continue;
    const day = /^\d/.test(w) ? dayOf(w) : '';
    if (day) {
      const xs = [...PO.filter(p => ymdOf(p.day) === day), ...ML.filter(x => ymdOf(x.o.date) === day)];
      if (!xs.length) console.log(`NOTE    no order was made on ${dmy(day)}.`);
      for (const x of xs) { if (x.block) console.log(`NOTE    ${x.no} (${dmy(day)}) is ${x.block}: it stays.`); else add(x); }
      continue;
    }
    const n = norm(w), x = PO.find(p => p.no === n) || ML.find(y => y.no === n);
    if (!x) { console.log(`FAILED  ${w} is not in the lists above${/^\d/.test(w) ? ' (a day is typed like 15-12-2026)' : ''}. Nothing changed.`); process.exit(1); }
    if (x.block) { console.log(`FAILED  ${x.no} is ${x.block}: it stays (its advance is part of that bill). Delete that bill first (word invoicedelete). Nothing changed.`); process.exit(1); }
    add(x);
  }
  if (!L.length) { console.log('Nothing to delete.'); process.exit(3); }
  for (const x of L) console.log(`  to delete: ${x.no.padEnd(8)} ${(x.o ? String(x.o.date || '') : dmy(x.day)).padEnd(10)}  ${cut(x.o ? x.o.cust : x.cust, 20).padEnd(20)}  advance ${rs(x.o ? x.o.adv : x.advance)}`);
  fs.writeFileSync(bk, L.map(x => x.no).join(' '));
  process.exit(0);
}
const want = all ? null : [...new Set(words.map(w => norm(String(w).toUpperCase().replace(/[^A-Z0-9-]/g, ''))).filter(Boolean))];
if (!all && !want.length) { console.log('No order number typed. Nothing changed.'); process.exit(3); }
if (want) for (const w of want) if (!PO.some(p => p.no === w) && !ML.some(x => x.no === w)) { console.log(`FAILED  ${w} is not in the lists above. Nothing changed.`); process.exit(1); }
const P = PO.filter(p => (all ? !p.block : want.includes(p.no))), Q = ML.filter(x => (all ? !x.block : want.includes(x.no)));
const stays = [...P, ...Q].filter(x => x.block);
if (stays.length) { for (const x of stays) console.log(`FAILED  ${x.no} is ${x.block}: it stays (its advance is part of that bill).`); console.log('Nothing changed.'); process.exit(1); }
if (!P.length && !Q.length) { console.log('Nothing to delete.'); process.exit(3); }

// 1 a copy of both databases
try {
  A.exec(`VACUUM INTO '${path.join(bk, 'admin.db').replace(/'/g, "''")}'`);
  if (M) M.exec(`VACUUM INTO '${path.join(bk, 'motolab.db').replace(/'/g, "''")}'`);
} catch (e) { console.log(`FAILED  the copy of the databases (${e.message}). Nothing changed.`); process.exit(1); }
console.log(`OK      a copy of the databases first: ${bk}`);

const at = stamp(), nos = [...P, ...Q].map(x => x.no);
// 2 the admin panel first: a Moto Lab order whose own panel then fails comes back into the copy by itself
A.exec('BEGIN IMMEDIATE');
try {
  for (const p of P) {
    const now = A.prepare('SELECT status, bill_id FROM preorders WHERE id = ?').get(p.id);
    if (now && (now.status === 'billed' || now.bill_id || (ADV && A.prepare('SELECT 1 AS x FROM cust_adv WHERE po_id = ? AND bill_id IS NOT NULL').get(p.id)))) throw new Error(`${p.no} was just put on a bill`);
    if (ADV) A.prepare('DELETE FROM cust_adv WHERE po_id = ?').run(p.id);
    A.prepare('DELETE FROM preorders WHERE id = ?').run(p.id);
  }
  if (has(A, 'ml_orders')) for (const x of Q) A.prepare('DELETE FROM ml_orders WHERE no = ?').run(x.no);
  if (has(A, 'audit_log')) A.prepare('INSERT INTO audit_log (at, action, detail) VALUES (?,?,?)').run(at, 'test orders deleted (root)', nos.join(', '));
  if (has(A, 'settings')) A.prepare("UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision'").run();
  A.exec('COMMIT');
} catch (e) { try { A.exec('ROLLBACK'); } catch { /* not open */ } console.log(`FAILED  the admin panel (${e.message}). Nothing changed.`); process.exit(1); }
if (P.length) console.log(`OK      Bike Pharma pre-orders deleted with their advance lines: ${P.map(p => p.no).join(', ')}`);

// 3 The Moto Lab panel: the orders, their waiting messages, the next MA number
const Qm = Q.filter(x => x.own);
if (Qm.length && M) {
  const sent = [];
  M.exec('BEGIN IMMEDIATE');
  try {
    for (const x of Qm) {
      const r = M.prepare("SELECT data FROM records WHERE collection = 'orders' AND rkey = ?").get(x.no);
      let o = {}; try { o = r ? JSON.parse(r.data) || {} : {}; } catch { o = {}; }
      if (mlBlock(o)) throw new Error(`${x.no} was just put on a bill`);
      M.prepare("DELETE FROM records WHERE collection = 'orders' AND rkey = ?").run(x.no);
      if (has(M, 'links_out')) {
        if (M.prepare('SELECT 1 AS x FROM links_out WHERE ext_id = ? AND sent_at IS NOT NULL').get('ACC-A-' + x.no)) sent.push(x.no);
        M.prepare('DELETE FROM links_out WHERE ext_id IN (?, ?) AND sent_at IS NULL').run('ACC-A-' + x.no, 'ADM-O-' + x.no);
      }
    }
    const left = M.prepare("SELECT rkey, data FROM records WHERE collection = 'orders'").all()
      .map(r => { try { return Number(/^MA-(\d+)$/.exec(String(JSON.parse(r.data).no || r.rkey))[1]); } catch { return 0; } });
    const top = left.length ? Math.max(0, ...left) : 0;
    const sq = M.prepare("SELECT rowid AS rid, data FROM records WHERE collection = 'seq'").get();
    if (sq) { let s = {}; try { s = JSON.parse(sq.data) || {}; } catch { s = {}; } if (Number(s.order || 1) > top + 1) { s.order = top + 1; M.prepare('UPDATE records SET data = ? WHERE rowid = ?').run(JSON.stringify(s), sq.rid); } }
    if (has(M, 'collections')) M.prepare("UPDATE collections SET version = version + 1, updated_at = ?, updated_by = 'test orders deleted (root)' WHERE name IN ('orders', 'seq')").run(at);
    if (has(M, 'settings')) M.prepare("UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision'").run();
    M.exec('COMMIT');
  } catch (e) {
    try { M.exec('ROLLBACK'); } catch { /* not open */ }
    console.log(`FAILED  the Moto Lab panel (${e.message}): its orders ${Qm.map(x => x.no).join(', ')} are still there. Send me a screenshot of this.`); process.exit(1);
  }
  for (const no of sent) console.log(`NOTE    the accountant panel already has the advance of ${no}; it stays there.`);
}
if (Q.length) console.log(`OK      The Moto Lab orders deleted: ${Q.map(x => x.no).join(', ')}`);
console.log(`Done: ${nos.length} deleted. Open the pages again (reload) to see them gone.`);
