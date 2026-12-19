// Inventory 2.0 · Bike Pharma restock flow (Sam's meeting note + ERP 2.0 flowchart, 5 Nov 2026).
//   1 Accountant: vendors with credit days, dues, payment calendar, due date changes need a reason (kept in history)
//   2 Cashier: uploads the vendor bill (AI reads the lines), picks the vendor; due date = bill date + credit days
//   3 Supervisor: New stock; checks the purchase discount (% only, never rupees), gives items to the brand
//     counters. Pending → Assigned → Inventory updated. 1 day.
//   4 Manager: selling % + customer / mechanic / wholesaler discount %, Update. 1 day. Email the same day.
//   5 Counter: own items, shelf no., submit into stock. Only after the manager priced it ("Contact your manager").
// Stock only goes up at step 5, so an item that has no selling price cannot be sold.
// Update 26 (Sam 3 Dec 2026, plan point 7, "HAA START ALL PHASE NOW IN ONESHOT"): while the billing link is on, a bill is for
// one billing (Bike Surgeon with the Bike Pharma counters, or The Moto Lab) and its items are that billing's parts. The AI
// read marks the cells it was not sure of (red) and checks the lines against the bill total and its GST. The supervisor
// (Nagaraj) checks each item: our part by part number (or NEW), the MRP, the pieces received and damaged (short or damaged
// tells the accountant). The manager (Ganesh) sets the selling price, the discounts, GST and the low-stock alert and
// approves: stock and prices go straight into the billing's parts list (server/stockwrite.js), every change logged
// (who, when, old → new). The counter then only types the shelf (into the billing's rack too); Moto Lab items are done at
// the approval. The vendor bill and its due date are with the accountant from the upload (Dues, Payment calendar).
// Sam 4 Dec 2026 (inventory restructure, his points 1, 3 and 5, "haan" 16:04 IST): the supervisor (Nagaraj) changes nothing on
// a bill any more (no MRP, discount, pieces received or damaged); he only gives each item its counter (from the brand: the
// counter with that brand's logos; a brand no counter has, he picks) and a remark where something is not right, then sends
// the whole bill to the manager. The manager (Ganesh) checks and changes everything (MRP, pieces, discounts, prices) and sees
// the remarks and the bill photo. Both get a big New stock popup (nag). A counter adds a part and its pieces itself (Add
// inventory: counterAdd); it goes to the manager first, like a vendor bill's item.
'use strict';
const db = require('./db');
const C = require('./clock');
const inv = require('./inv');
const billing = require('./billing');
const SW = require('./stockwrite');
const BF = require('./billfiles');

const { fail, httpError, stamp, today, audit, pkeyOf } = inv;
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const int = n => Math.round(Number(n) || 0);
const txt = (v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s));
const STORE = 'BP';   // the Bike Pharma restock store of 5 Nov: the bills while the billing link is off
const TAT_H = 24;   // hours for the supervisor, and again for the manager
// update 26: the billing a bill is for (BS = Bike Surgeon with the Bike Pharma counters, ML = The Moto Lab) while the link is
// on; BP when it is off
const storeFor = s => (billing.on() ? (['BS', 'ML'].includes(s) && billing.live(s) ? s : billing.live('BS') ? 'BS' : 'ML') : STORE);
const isLive = s => s === 'BS' || s === 'ML';
const STORE_NAME = { BS: 'Bike Surgeon / Bike Pharma', ML: 'The Moto Lab', BP: 'Bike Pharma' };
// Sam 8 Dec 9:37 PM IST: The Moto Lab is its manager's, end to end (Mehek: upload a vendor bill, check it, price it, into its
// parts list, pay it). A login kept to one store (accounts.one_store) sees and does only that store's bills; the other staff
// logins (not the owner) no longer get the work of a store that has its own manager (New stock, price, popups, counts).
const ownStores = () => db.all("SELECT DISTINCT one_store s FROM accounts WHERE active = 1 AND one_store != '' AND role IN ('owner','manager')").map(r => r.s);
const only = (me, a = 'b') => (me && me.only ? { w: ` AND ${a}.store = ?`, x: [me.only] } : { w: '', x: [] });
function work(me, a = 'b') {
  if (!me || me.only) return only(me, a);
  if (me.role === 'owner') return { w: '', x: [] };
  const own = ownStores();
  return own.length ? { w: ` AND ${a}.store NOT IN (${own.map(() => '?').join(',')})`, x: own } : { w: '', x: [] };
}
const own = store => ownStores().includes(store);
const mineOr404 = (me, store, what = 'Vendor bill') => { if (me && me.only && store !== me.only) fail(404, `${what} not found.`); };
const findPart = (store, pno) => { const k = pkeyOf(pno); return k ? db.one('SELECT * FROM parts WHERE store = ? AND pkey = ? AND active = 1 ORDER BY stock DESC, id LIMIT 1', store, k) : null; };
// the billing's part of a line: the one picked (still the billing's), else the same part number now
function matchOf(store, l) {
  if (!isLive(store)) return l.part ? db.one('SELECT * FROM parts WHERE id = ?', l.part) : null;
  const picked = l.part ? db.one('SELECT * FROM parts WHERE id = ? AND store = ? AND active = 1 AND old_id IS NOT NULL', l.part, store) : null;
  if (picked) return picked;
  const k = pkeyOf(l.pno);
  return k ? db.one('SELECT * FROM parts WHERE store = ? AND pkey = ? AND active = 1 AND old_id IS NOT NULL ORDER BY stock DESC, id LIMIT 1', store, k) : null;
}
const matchOut = p => (p ? { id: p.id, name: p.name, pno: p.pno, stock: p.stock, mrp: p.mrp, rack: p.rack, alert: p.alert, gst: p.gst, brand: p.brand } : null);
const goodOf = l => Math.max(0, (l.rcv ?? l.qty) - (l.dmg || 0));

// ---- counters and brands (owner can change them in Settings) --------------------------------------------------------
const CTR_DEFAULT = { C1: ['Hero', 'Honda'], C2: ['Bajaj', 'TVS'], C3: ['Suzuki', 'Royal Enfield'], C4: ['Yamaha', 'KTM'] };
function counters() {
  try { const v = JSON.parse(db.setting('counter_brands', '')); if (v && typeof v === 'object' && Object.keys(v).length) return v; } catch (e) { /* default */ }
  return CTR_DEFAULT;
}
const brandKey = b => String(b || '').toUpperCase().replace(/[^A-Z]/g, '').replace(/^RE$/, 'ROYALENFIELD');
function ctrOf(brand) {
  const k = brandKey(brand);
  if (!k) return '';
  for (const [c, list] of Object.entries(counters())) if (list.some(b => brandKey(b) === k)) return c;
  return '';
}
const brandList = () => [...new Set(Object.values(counters()).flat())];
// Sam 19 Dec 2026 6:36 PM IST ("काउंटर 1, 2, 3, 4 ... उसमें ये भी देना है, टायर सेक्शन, ऑयल सेक्शन, बैटरी सेक्शन ... सानिया के काउंटर
// में दिखेगा ... अपना ऑटोमेटिकली कैटेगरी में ऐड हो जाता है ... खाली वो असाइन नहीं करेगा ... सीधा आ जाता है ... गणेश को खाली
// इन्फॉर्मेशन के लिए"): besides the counters, three sections. A tyre or tube, an oil and a battery get their section by
// themselves (from the bill's HSN: 4011 / 4013, 2710 / 3403, 8507); the Supervisor (or the Manager) picks or changes it like a
// counter. No counter person works a section: at the Manager's price its pieces go straight into the stock, and its items show
// on the Counters page (Saniya, the Supervisor, the Manager, the owner) to see.
const SECTIONS = { TYRE: 'Tyre section', OIL: 'Oil section', BATTERY: 'Battery section' };
const secOf = hsn => { const h = String(hsn || '').replace(/\D/g, ''); return /^40(11|13)/.test(h) ? 'TYRE' : /^(2710|3403)/.test(h) ? 'OIL' : /^8507/.test(h) ? 'BATTERY' : ''; };
const okCtr = (c, ctrs = counters()) => !!(c && (ctrs[c] || SECTIONS[c]));
function setCounters(me, b) {
  const out = {};
  for (const [c, list] of Object.entries(b || {})) {
    if (!/^C[1-9]$/.test(c)) fail(400, `Counter ${c} must be C1 to C9.`);
    out[c] = (Array.isArray(list) ? list : String(list).split(',')).map(x => txt(x, 40)).filter(Boolean);
  }
  if (!Object.keys(out).length) fail(400, 'Give at least one counter.');
  db.setSetting('counter_brands', JSON.stringify(out));
  audit(me, 'counter brands changed', JSON.stringify(out));
  return 'Counters saved.';
}

// ---- money helpers ---------------------------------------------------------------------------------------------------
// Purchase discount % on MRP: (MRP − rate with GST) / MRP (same as the Bike Pharma bill reader)
const discOf = (mrp, rate, gst) => (mrp > 0 ? r2((mrp - rate * (1 + gst / 100)) / mrp * 100) : null);
const costOf = (mrp, disc) => r2(mrp * (1 - disc / 100));                       // purchase price per piece, with GST
// Customer / mechanic / wholesaler % are off the selling price. The parts list keeps % off MRP (what every portal
// already uses), so the same final price is saved as % off MRP.
const offMrp = (mrp, sell, d) => (mrp > 0 ? r2((1 - sell * (1 - d / 100) / mrp) * 100) : 0);
const hoursSince = at => (at ? (C.now() - C.parse(at)) / 3600000 : 0);
const tat = at => { const h = hoursSince(at); return { hours: Math.round(h * 10) / 10, left: Math.round((TAT_H - h) * 10) / 10, late: h > TAT_H }; };

// ---- 1 · accountant ----------------------------------------------------------------------------------------------------
function payStatus(b) {
  if (b.status === 'CANCELLED') return 'Cancelled';
  if (b.status === 'CLEARED') return 'Full paid';
  if (b.paid > 0) return 'Partial paid';
  return 'Not paid';
}
const billRow = b => ({ ...b, balance: b.status === 'PENDING' ? r2(b.amount - b.paid) : 0,   // a cleared bill (vendor gave a discount for the rest) has nothing left
  late: b.status === 'PENDING' && !!b.due && b.due < today(), pay: payStatus(b),
  edits: db.one('SELECT count(*) n FROM due_edits WHERE bill = ?', b.id).n });

function dues(me, o = {}) {
  const where = ["b.status != 'CANCELLED'", "b.kind != 'counter'"], args = [];
  if (o.vendor) { where.push('b.vendor = ?'); args.push(int(o.vendor)); }
  if (o.show === 'open' || !o.show) where.push("b.status = 'PENDING'");
  if (o.show === 'paid') where.push("b.status = 'CLEARED'");
  if (me && me.only) { where.push('b.store = ?'); args.push(me.only); }
  const bills = db.all(`SELECT b.*, v.name vendor_name, v.days vendor_days, v.acc_name, v.acc_no, v.ifsc, v.bank_name, v.branch, v.bank vendor_upi FROM vendor_bills b JOIN vendors v ON v.id = b.vendor WHERE ${where.join(' AND ')} ORDER BY b.due, b.id LIMIT 1000`, ...args).map(billRow);
  const t = today(), wk = C.ymd(C.addDays(C.now(), 7));
  const open = bills.filter(b => b.status === 'PENDING');
  return { bills, kpi: { due: r2(open.reduce((s, b) => s + b.balance, 0)), week: r2(open.filter(b => b.due >= t && b.due <= wk).reduce((s, b) => s + b.balance, 0)),
    late: r2(open.filter(b => b.late).reduce((s, b) => s + b.balance, 0)), lateBills: open.filter(b => b.late).length } };
}

function editDue(me, id, b) {
  const bill = db.one('SELECT * FROM vendor_bills WHERE id = ?', int(id)) || fail(404, 'Vendor bill not found.');
  mineOr404(me, bill.store);
  if (bill.status !== 'PENDING') fail(400, `This bill is ${bill.status === 'CLEARED' ? 'fully paid' : 'cancelled'}. Its due date cannot change.`);
  const nd = isDay(b.due) ? b.due : fail(400, 'Pick the new due date.');
  const why = txt(b.why, 300);
  if (why.length < 5) fail(400, 'Write the reason for the change (at least a few words).');
  if (nd === bill.due) fail(400, 'This is the same due date.');
  if (nd < bill.inv_date) fail(400, 'The due date cannot be before the bill date.');
  return db.tx(() => {
    db.run('INSERT INTO due_edits (bill, old, new, why, by, at) VALUES (?,?,?,?,?,?)', bill.id, bill.due, nd, why, me.name, stamp());
    db.run('UPDATE vendor_bills SET due = ? WHERE id = ?', nd, bill.id);
    audit(me, 'due date changed', `${bill.no} ${bill.due} → ${nd}: ${why}`);
    return { msg: `Due date of ${bill.inv_no} changed to ${C.dmy(C.parse(nd))}. Saved in the edit history.` };
  });
}
const dueHistory = (o = {}, me = null) => db.all(`SELECT e.*, b.no, b.inv_no, v.name vendor_name FROM due_edits e JOIN vendor_bills b ON b.id = e.bill JOIN vendors v ON v.id = b.vendor
  WHERE 1 = 1${o.vendor ? ' AND b.vendor = ?' : o.bill ? ' AND e.bill = ?' : ''}${only(me).w} ORDER BY e.id DESC LIMIT 300`, ...(o.vendor ? [int(o.vendor)] : o.bill ? [int(o.bill)] : []), ...only(me).x);

// Payment calendar: every open bill on its due day, plus what was paid each day of that month
function calendar(me, month) {
  const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? month : today().slice(0, 7);
  const from = `${m}-01`, to = `${m}-31`;
  const bills = db.all(`SELECT b.*, v.name vendor_name, v.acc_name, v.acc_no, v.ifsc, v.bank_name, v.branch, v.bank vendor_upi FROM vendor_bills b JOIN vendors v ON v.id = b.vendor
    WHERE b.status = 'PENDING' AND b.due >= ? AND b.due <= ?${only(me).w} ORDER BY b.due, v.name`, from, to, ...only(me).x).map(billRow);
  const late = db.all(`SELECT b.*, v.name vendor_name, v.acc_name, v.acc_no, v.ifsc, v.bank_name, v.branch, v.bank vendor_upi FROM vendor_bills b JOIN vendors v ON v.id = b.vendor WHERE b.status = 'PENDING' AND b.due < ?${only(me).w} ORDER BY b.due`, today(), ...only(me).x).map(billRow);
  const paid = db.all(`SELECT p.day, sum(p.amount) amount, count(*) n FROM vendor_payments p JOIN vendor_bills b ON b.id = p.bill WHERE p.day >= ? AND p.day <= ?${only(me).w} GROUP BY p.day`, from, to, ...only(me).x);
  return { month: m, bills, late, paid };
}

// ---- 2 · cashier: upload a vendor bill -----------------------------------------------------------------------------
// The AI read result is kept here for 3 hours (never on disk), so the MRP the cashier sends back can be checked against it.
const READS = new Map();
function keepRead(lines, meta) {
  const id = require('node:crypto').randomBytes(9).toString('base64url');
  READS.set(id, { at: Date.now(), lines, meta });
  for (const [k, v] of READS) if (Date.now() - v.at > 3 * 3600000) READS.delete(k);
  return id;
}
// What the cashier sees after reading: each line with the list's part (if any), MRP locked. Update 26: the parts of the
// bill's billing; the line amount as printed and the cells the reader was not sure of come back too (red on the screen).
const UNSURE = ['pno', 'name', 'hsn', 'qty', 'rate', 'mrp', 'gst'];
function lookLines(lines, storeIn) {
  const store = storeFor(storeIn);
  return (lines || []).slice(0, 300).map(l => {
    const p = findPart(store, l.pno);
    return { pno: txt(l.pno, 40), name: txt(l.name || (p && p.name), 120), brand: txt(l.brand || (p && p.brand), 40), qty: int(l.qty) || 1, rate: r2(l.rate), gst: l.gst != null ? r2(l.gst) : (p ? p.gst : 18),
      // MRP: printed on the bill, else the parts list's, else the bill's rate + GST (Sam 18 Dec 5:29 PM IST), else typed later
      hsn: txt(l.hsn || (p && p.hsn), 12), mrp: l.mrp > 0 ? r2(l.mrp) : p && p.mrp > 0 ? p.mrp : l.mrpRate > 0 ? r2(l.mrpRate) : 0,
      mrpFrom: l.mrp > 0 ? 'bill' : p && p.mrp > 0 ? 'list' : l.mrpRate > 0 ? 'rate' : '', mrpRate: l.mrpRate > 0 ? r2(l.mrpRate) : null, part: p ? p.id : null, inList: !!p,
      amt: Number(l.amt) > 0 ? r2(l.amt) : null, unsure: (Array.isArray(l.unsure) ? l.unsure : []).filter(k => UNSURE.includes(k)), stock: p ? p.stock : null, listMrp: p ? p.mrp : null };
  });
}

function uploadBill(me, b) {
  const v = db.one('SELECT * FROM vendors WHERE id = ?', int(b.vendor)) || fail(400, 'Pick the vendor from the list.');
  if (!v.active) fail(400, `${v.name} is switched off. Ask the accountant.`);
  if (v.internal) fail(400, 'Pick the vendor from the list.');
  if (me.only && !inv.vendorSeen(me, v)) fail(400, 'Pick the vendor from the list.');
  const invNo = txt(b.invNo, 40) || fail(400, "Type the vendor's bill number.");
  const invDate = isDay(b.invDate) ? b.invDate : fail(400, 'Pick the bill date.');
  if (invDate > today()) fail(400, 'Bill date is in the future.');
  const lines = Array.isArray(b.lines) ? b.lines : [];
  if (!lines.length || lines.length > 300) fail(400, 'The bill needs 1 to 300 lines.');
  const read = b.readId ? READS.get(String(b.readId)) : null;
  const locked = me.role === 'cashier';
  const store = storeFor(b.store), live = isLive(store);
  const gstBill = Number(b.tax) > 0 ? r2(b.tax) : null;
  // Sam 8 Dec 9:37 PM IST: the store's own manager (Mehek, The Moto Lab) does the whole bill: no supervisor's check, straight
  // to New stock · price
  const self = !!me.only && me.role === 'manager' && store === me.only;
  return db.tx(() => {
    const dup = db.one("SELECT no FROM vendor_bills WHERE vendor = ? AND upper(inv_no) = upper(?) AND status != 'CANCELLED'", v.id, invNo);
    if (dup && !b.dupOk) throw httpError(409, `Bill ${invNo} of ${v.name} is already entered (${dup.no}).`, { dup: dup.no });
    const no = inv_nextNo();
    const due = C.ymd(C.addDays(C.parse(invDate), v.days));
    const r = db.run(`INSERT INTO vendor_bills (no, store, vendor, inv_no, inv_date, due, amount, notes, by, at, posted, flow, stage, sent_at, asg_at, read_note, gst_bill)
      VALUES (?,?,?,?,?,?,?,?,?,?,0,1,?,?,?,?,?)`, no, store, v.id, invNo, invDate, due, 0, txt(b.notes, 300), me.name, stamp(), self ? 'ganesh' : 'nagaraj', stamp(), self ? stamp() : null,
      read ? 'AI read' : txt(b.readNote, 120) || 'Typed by hand', gstBill);
    const billId = Number(r.lastInsertRowid);
    let total = 0, gstLines = 0, noPno = 0, noMrp = 0, lowMrp = 0;
    lines.forEach((l, i) => {
      const bad = m => fail(400, `Line ${i + 1}: ${m}`);
      const qty = int(l.qty), rate = r2(l.rate), gst = r2(l.gst ?? 18);
      if (!(qty > 0)) bad('quantity must be above 0.');
      if (!(rate > 0)) bad('rate must be above 0.');
      if (!inv.gstSlabs().includes(gst)) bad(`GST must be one of: ${inv.gstSlabs().join(', ')} %.`);
      let p = l.part ? db.one('SELECT * FROM parts WHERE id = ? AND store = ? AND active = 1', int(l.part), store) : findPart(store, l.pno);
      // MRP: from the AI read, else from the parts list. The cashier cannot change it; only a new part without either gets a typed MRP.
      const sameLine = x => (pkeyOf(x.pno) ? pkeyOf(x.pno) === pkeyOf(l.pno) : !pkeyOf(l.pno) && pkeyOf(x.name) && pkeyOf(x.name) === pkeyOf(l.name));
      const fromRead = read && read.lines.find(x => x.mrp > 0 && sameLine(x)), rateRead = read && read.lines.find(x => x.mrpRate > 0 && sameLine(x));
      let mrp = Number(l.mrp) > 0 ? r2(l.mrp) : 0, mrpBy = 'bill';
      if (locked && fromRead) mrp = r2(fromRead.mrp);
      else if (locked && p && p.mrp > 0) { mrp = p.mrp; mrpBy = 'list'; }
      else if (rateRead && mrp > 0 && Math.abs(mrp - rateRead.mrpRate) < 0.51) mrpBy = 'rate';   // the bill's rate + GST (no MRP printed)
      else if (locked) mrpBy = 'typed';
      // Sam 18 Dec 5:29 PM IST: the bill always goes to the Supervisor. A line without an MRP (or one below the rate with GST) is
      // sent as it is; the Manager types or checks the MRP at New stock · price (price() asks for it there)
      if (!(mrp > 0)) { mrp = 0; mrpBy = 'none'; noMrp++; }
      else if (rate * (1 + gst / 100) > mrp + 0.5) lowMrp++;
      // Sam 18 Dec 2026: a bill line without a part number is taken as it is; the Manager types the number on Waiting for price
      const pno = txt(l.pno, 40) || (p && p.pno) || '';
      if (!pno) noPno++;
      const name = txt(l.name, 120) || (p && p.name) || bad('part name is needed.');
      const brand = txt(l.brand, 40) || (p && p.brand) || '';
      // a new part: the billing gets it when the manager approves (live); without the link it is made here at once (5 Nov)
      if (!p && !live && pno && mrp > 0) {
        const { id } = inv.addPart(me.role === 'cashier' ? { ...me, role: 'manager' } : me, { store: STORE, pno, name, brand, mrp, gst, hsn: txt(l.hsn, 12), stock: 0, sameNoOk: true });
        p = db.one('SELECT * FROM parts WHERE id = ?', id);
        db.run('UPDATE parts SET added_by = ? WHERE id = ?', me.name, id);
      }
      const amount = r2(qty * rate * (1 + gst / 100));
      total += amount; gstLines += qty * rate * gst / 100;
      const disc = discOf(mrp, rate, gst);
      db.run(`INSERT INTO vendor_bill_lines (bill, part, pno, name, hsn, gst, qty, rate, mrp, amount, brand, cost, disc, disc_bill, mrp_by, ctr, st, mrp_bill, rcv, asg_by, asg_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, billId, p ? p.id : null, pno, name, txt(l.hsn, 12) || (p ? p.hsn : ''), gst, qty, rate, mrp, amount, brand, r2(rate * (1 + gst / 100)), disc, disc, mrpBy,
        store === 'ML' ? 'ML' : secOf(txt(l.hsn, 12) || (p ? p.hsn : '')) || ctrOf(brand), self ? 'assigned' : 'pending', mrp, qty, self ? me.name : null, self ? stamp() : null);
    });
    const amount = Number(b.amount) > 0 ? r2(b.amount) : r2(Math.round(total));
    db.run('UPDATE vendor_bills SET amount = ? WHERE id = ?', amount, billId);
    if (Math.abs(amount - total) > Math.max(5, total * 0.02)) inv.addAlert('bill', no, `${no} (${v.name} ${invNo}): bill total ₹${amount} but lines add up to ₹${r2(total)}. Check it.`, { key: `billdiff:${billId}`, roles: 'owner,manager,accountant', store });
    if (gstBill && Math.abs(gstBill - gstLines) > Math.max(2, gstLines * 0.01)) inv.addAlert('bill', no, `${no} (${v.name} ${invNo}): the bill's GST is ₹${gstBill} but the lines' GST adds up to ₹${r2(gstLines)}. Check it.`, { key: `gstdiff:${billId}`, roles: 'owner,manager,accountant', store });
    if (self) {
      audit(me, 'vendor bill uploaded', `${no} ${v.name} ${invNo} ₹${amount}, ${lines.length} lines, for ${STORE_NAME[store] || store} (straight to the price)`);
      return { id: billId, no, msg: `${invNo} is in ${store === 'ML' ? 'New stock · price' : 'Set price'}: set the selling prices${noPno ? ` and type the part no. of ${noPno} item${noPno > 1 ? 's' : ''}` : ''}${noMrp ? `, type the MRP of ${noMrp} item${noMrp > 1 ? 's' : ''}` : ''}, then it goes into ${SW.NAMES[store] || 'the parts list'}. Pay ₹${amount.toLocaleString('en-IN')} by ${C.dmy(C.parse(due))}.` };
    }
    inv.addAlert('newstock', no, `${store === 'ML' ? 'New stock' : 'Uploaded bill'}${live ? ` (${STORE_NAME[store]})` : ''}: ${v.name} bill ${invNo}, ${lines.length} items. ${store === 'ML' ? 'Write a remark where something is not right' : 'Give each item its counter or section (and a remark where something is not right)'}, then send it to the Manager.`, { roles: own(store) ? 'owner,manager' : 'owner,supervisor,manager', push: true, key: `ns:${billId}`, store });
    audit(me, 'vendor bill uploaded', `${no} ${v.name} ${invNo} ₹${amount}, ${lines.length} lines${live ? `, for ${STORE_NAME[store]}` : ''}`);
    const left = [noPno && `${noPno} item${noPno > 1 ? 's have' : ' has'} no part no.`, noMrp && `${noMrp} item${noMrp > 1 ? 's have' : ' has'} no MRP`,
      lowMrp && `${lowMrp} item${lowMrp > 1 ? 's have an MRP' : ' has an MRP'} below the rate with GST`].filter(Boolean);
    return { id: billId, no, msg: `${invNo} sent to the Supervisor (${store === 'ML' ? 'New stock' : 'Uploaded bills'}).${left.length ? ` ${left.join(', ')}: the Manager ${noPno || noMrp ? 'types it' : 'checks it'} at ${store === 'ML' ? 'New stock · price' : 'Set price'}.` : ''} Pay ₹${amount.toLocaleString('en-IN')} by ${C.dmy(C.parse(due))}.` };
  });
}
function inv_nextNo() {
  let n = Number(db.setting('seq_VB', 0)) + 1;
  while (db.one('SELECT 1 FROM vendor_bills WHERE no = ?', `VB-${String(n).padStart(4, '0')}`)) n++;
  db.setSetting('seq_VB', n);
  return `VB-${String(n).padStart(4, '0')}`;
}
function myUploads(me) {
  const rows = db.all(`SELECT b.id, b.no, b.inv_no, b.inv_date, b.amount, b.stage, b.at, b.store, v.name vendor_name, (SELECT count(*) FROM vendor_bill_lines WHERE bill = b.id) items
    FROM vendor_bills b JOIN vendors v ON v.id = b.vendor WHERE b.flow = 1 AND b.kind != 'counter' ${me.role === 'cashier' ? 'AND b.by = ?' : ''}${only(me).w} ORDER BY b.id DESC LIMIT 100`, ...(me.role === 'cashier' ? [me.name] : []), ...only(me).x);
  const fc = BF.counts(rows.map(r => r.id));
  return rows.map(r => ({ ...r, files: fc.get(r.id) || 0 }));
}

// ---- 3 · supervisor: New stock -------------------------------------------------------------------------------------
// What each role may see of a line: the counter never sees cost or discount; the supervisor sees discount % only.
function lineOut(l, me) {
  const o = { id: l.id, bill: l.bill, part: l.part, pno: l.pno, name: l.name, brand: l.brand, qty: l.qty, mrp: l.mrp, gst: l.gst, hsn: l.hsn, ctr: l.ctr, st: l.st, shelf: l.shelf,
    sell: l.sell, dUser: l.d_user, dMech: l.d_mech, dWhole: l.d_whole, asgBy: l.asg_by, asgAt: l.asg_at, prBy: l.pr_by, prAt: l.pr_at, skBy: l.sk_by, skAt: l.sk_at, mrpBy: l.mrp_by,
    // update 26: the supervisor's check and the write into the billing
    mrpBill: l.mrp_bill ?? l.mrp, rcv: l.rcv ?? l.qty, dmg: l.dmg || 0, good: goodOf(l), alert: l.alert, bw: l.bw === 'sending' && hoursSince(l.bw_at) > 0.05 ? 'unsure' : l.bw,
    bwErr: l.bw_err, bwAt: l.bw === 'sending' ? null : l.bw_at, bwBy: l.bw_by, bwId: l.bw_id };
  if (me.role !== 'counter') Object.assign(o, { remark: l.remark || '', remBy: l.rem_by || '', remAt: l.rem_at || '' });   // 4 Dec: the supervisor's remark
  if (['owner', 'manager', 'supervisor'].includes(me.role)) Object.assign(o, { disc: l.disc, discBill: l.disc_bill });
  if (['owner', 'manager'].includes(me.role)) Object.assign(o, { rate: l.rate, cost: l.cost, sellPct: l.sell_pct, amount: l.amount });
  if (me.role === 'cashier' || me.role === 'accountant') Object.assign(o, { rate: l.rate, amount: l.amount });
  return o;
}
const vname = b => (b.kind === 'counter' ? `Counter add · ${b.by}` : b.vendor_name);   // 4 Dec: a counter's Add inventory has no vendor
const billHead = b => ({ id: b.id, no: b.no, invNo: b.inv_no, invDate: b.inv_date, vendor: vname(b), vendorId: b.vendor, stage: b.stage, by: b.by, at: b.at, sentAt: b.sent_at,
  asgAt: b.asg_at, pricedAt: b.priced_at, doneAt: b.done_at, readNote: b.read_note, store: b.store, storeName: STORE_NAME[b.store] || b.store, gstBill: b.gst_bill, kind: b.kind || '' });

function newStock(me, o = {}) {
  const wk = work(me);
  const bills = db.all(`SELECT b.*, v.name vendor_name FROM vendor_bills b JOIN vendors v ON v.id = b.vendor WHERE b.flow = 1 AND b.kind != 'counter' AND b.status != 'CANCELLED'${wk.w} ORDER BY b.id DESC LIMIT 400`, ...wk.x);
  const lines = db.all(`SELECT bill, st, brand, count(*) n, sum(remark != '') rem FROM vendor_bill_lines WHERE bill IN (SELECT id FROM vendor_bills WHERE flow = 1 AND kind != 'counter') GROUP BY bill, st, brand`);
  const rows = bills.map(b => {
    const ls = lines.filter(x => x.bill === b.id), cnt = st => ls.filter(x => x.st === st).reduce((s, x) => s + x.n, 0);
    const items = ls.reduce((s, x) => s + x.n, 0);
    const st = b.stage === 'nagaraj' ? 'Pending' : b.stage === 'done' ? 'Inventory updated' : 'Assigned';
    return { ...billHead(b), items, brands: [...new Set(ls.map(x => x.brand).filter(Boolean))], status: st, pending: cnt('pending'), assigned: cnt('assigned'), priced: cnt('priced'), stocked: cnt('stocked'),
      remarks: ls.reduce((s, x) => s + (x.rem || 0), 0),
      tat: b.stage === 'nagaraj' ? tat(b.sent_at) : b.stage === 'ganesh' ? tat(b.asg_at) : null };
  });
  const tab = ['Pending', 'Assigned', 'Inventory updated'].includes(o.tab) ? o.tab : 'Pending';
  const n = s => rows.filter(r => r.status === s).length;
  return { tab, counts: { Pending: n('Pending'), Assigned: n('Assigned'), 'Inventory updated': n('Inventory updated') }, rows: rows.filter(r => r.status === tab).slice(0, 200) };
}
function flowBill(me, id) {
  const b = db.one('SELECT b.*, v.name vendor_name FROM vendor_bills b JOIN vendors v ON v.id = b.vendor WHERE b.id = ? AND b.flow = 1', int(id)) || fail(404, 'This bill is not in New stock.');
  mineOr404(me, b.store, 'This bill is not in New stock. It');
  let lines = db.all('SELECT * FROM vendor_bill_lines WHERE bill = ? ORDER BY id', b.id);
  if (me.role === 'counter') lines = lines.filter(l => l.ctr === me.ctr);
  const head = billHead(b);
  if (['owner', 'manager', 'accountant', 'cashier'].includes(me.role)) Object.assign(head, { amount: b.amount, due: b.due });
  // update 26: each line's part in the billing (or NEW), and every change the approval made in the billing (old → new)
  const writes = me.role === 'counter' ? [] : db.all('SELECT at, who, store, prod, pno, name, what, old, new FROM stock_writes WHERE bill = ? ORDER BY id', b.id);
  const seesFiles = BF.VIEW.includes(me.role) && b.kind !== 'counter';
  return { bill: head, lines: lines.map(l => ({ ...lineOut(l, me), match: me.role === 'counter' ? null : matchOut(matchOf(b.store, l)) })), counters: counters(), sections: SECTIONS, brands: brandList(),
    tat: b.stage === 'nagaraj' ? tat(b.sent_at) : b.stage === 'ganesh' ? tat(b.asg_at) : null, writes, write: isLive(b.store) ? SW.isOn(b.store) : false,
    // 4 Dec: the supervisor's step (counter + remark, then Send to the Manager) and the bill photo
    send: b.stage === 'nagaraj' && b.status !== 'CANCELLED' && ['owner', 'manager', 'supervisor'].includes(me.role),
    files: seesFiles ? (BF.counts([b.id]).get(b.id) || 0) : null, addFile: seesFiles && BF.canAdd(me, b) };
}

// Sam 4 Dec 2026 (point 1): the supervisor changes NOTHING on the bill (no MRP, discount, pieces received or damaged). He gives
// each item its counter (it comes from the brand: the counter with that brand's 2 logos; a brand no counter has, like Jawa or
// Suprajit, he picks) and writes a remark where something is not right (box MRP differs, damaged, a piece missing, quantity
// different). Save keeps them; Send to the Manager sends the whole bill to the manager, who changes what is needed.
function assign(me, id, b) {
  const bill = db.one('SELECT b.*, v.name vendor_name FROM vendor_bills b JOIN vendors v ON v.id = b.vendor WHERE b.id = ? AND b.flow = 1', int(id)) || fail(404, 'This bill is not in New stock.');
  mineOr404(me, bill.store, 'This bill is not in New stock. It');
  if (bill.status === 'CANCELLED') fail(400, 'This bill is cancelled.');
  if (bill.stage !== 'nagaraj') fail(409, bill.stage === 'done' ? 'This bill is in stock already.' : 'This bill is with the Manager already.');
  const list = Array.isArray(b.lines) ? b.lines : [];
  const send = !!b.send, ctrs = counters(), ml = bill.store === 'ML';
  return db.tx(() => {
    const at = stamp();
    for (const x of list) {
      const l = db.one('SELECT * FROM vendor_bill_lines WHERE id = ? AND bill = ?', int(x.id), bill.id) || fail(404, 'Item not found on this bill.');
      if (l.st !== 'pending') continue;   // with the manager already
      const upd = {};
      if (!ml && x.ctr !== undefined) {
        const c = String(x.ctr || '').toUpperCase();
        if (c && !okCtr(c, ctrs)) fail(400, `${l.name}: pick one of the counters or sections.`);
        if (c !== l.ctr) upd.ctr = c;
      }
      if (x.remark !== undefined) {
        const r = txt(x.remark, 200);
        if (r !== (l.remark || '')) Object.assign(upd, { remark: r, rem_by: r ? me.name : null, rem_at: r ? at : null });
      }
      if (Object.keys(upd).length) db.run(`UPDATE vendor_bill_lines SET ${Object.keys(upd).map(k => `${k} = ?`).join(', ')} WHERE id = ?`, ...Object.values(upd), l.id);
    }
    if (!send) { audit(me, 'new stock counters saved', `${bill.no}: ${list.length} items`); return { msg: `Saved. Press Send to the Manager when every item has its counter${ml ? '' : ' or section'}.` }; }
    const lines = db.all("SELECT * FROM vendor_bill_lines WHERE bill = ? AND st = 'pending' ORDER BY id", bill.id);
    if (!ml) {
      const no = lines.filter(l => !okCtr(l.ctr, ctrs));
      if (no.length) fail(400, `Give a counter or a section to every item: ${no.slice(0, 3).map(l => l.name).join(', ')}${no.length > 3 ? ` and ${no.length - 3} more` : ''}.`);
    }
    for (const l of lines) db.run("UPDATE vendor_bill_lines SET st = 'assigned', asg_by = ?, asg_at = ? WHERE id = ?", me.name, at, l.id);
    const rem = db.one("SELECT count(*) n FROM vendor_bill_lines WHERE bill = ? AND remark != ''", bill.id).n;
    db.run("UPDATE vendor_bills SET stage = 'ganesh', asg_at = ? WHERE id = ?", at, bill.id);
    // no email to the manager (Sam, 5 Nov): the big New stock popup in the panel and in the menu instead (nag)
    inv.addAlert('price', bill.no, `${ml ? 'New stock' : 'Set price'}: ${bill.vendor_name} bill ${bill.inv_no}, ${lines.length} item${lines.length === 1 ? '' : 's'} from the Supervisor${rem ? `, ${rem} with a remark` : ''}. Check them and set the selling price today.`,
      { roles: 'owner,manager', push: true, key: `pr:${bill.id}` });
    audit(me, 'new stock sent to the manager', `${bill.no}: ${lines.length} items${rem ? `, ${rem} remarks` : ''}`);
    // Sam 18 Dec 5:29 PM IST: the Manager may do the Supervisor's step himself; his page goes on to the selling price
    if (['owner', 'manager'].includes(me.role)) return { msg: `${bill.inv_no}: counters done. Now the selling price.` };
    return { msg: `${bill.inv_no} sent to the Manager${rem ? ` with ${rem} remark${rem > 1 ? 's' : ''}` : ''}.` };
  });
}

// ---- 4 · manager: pricing ------------------------------------------------------------------------------------------
function pricing(me, o = {}) {
  const done = o.tab === 'done', wk = work(me);
  const rows = db.all(`SELECT l.*, b.no bill_no, b.inv_no, b.asg_at bill_asg, b.store bstore, b.kind bkind, b.by bby, v.name vendor_name FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill JOIN vendors v ON v.id = b.vendor
    WHERE b.flow = 1 AND b.status != 'CANCELLED' AND ${done ? "l.st IN ('priced','stocked') AND (l.pr_at >= ? OR l.bw IN ('err','unsure','sending'))" : "l.st = 'assigned'"}${wk.w} ORDER BY l.asg_at, l.id LIMIT 500`, ...(done ? [today()] : []), ...wk.x);
  return { tab: done ? 'done' : 'waiting', waiting: db.one(`SELECT count(*) n FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill WHERE b.flow = 1 AND b.status != 'CANCELLED' AND l.st = 'assigned'${wk.w}`, ...wk.x).n,
    doneToday: db.one(`SELECT count(*) n FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill WHERE l.pr_at >= ?${wk.w}`, today(), ...wk.x).n,
    // update 26: approvals that did not reach the billing yet (shown first, with Try again)
    notIn: db.one(`SELECT count(*) n FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill WHERE b.flow = 1 AND b.status != 'CANCELLED' AND l.st = 'priced' AND l.bw IN ('err','unsure','sending')${wk.w}`, ...wk.x).n,
    write: SW.status(),
    counters: counters(), sections: SECTIONS, files: Object.fromEntries(BF.counts(rows.filter(l => l.bkind !== 'counter').map(l => l.bill))),
    rows: rows.map(l => { const m = matchOf(l.bstore, l);
      return { ...lineOut(l, me), billNo: l.bill_no, invNo: l.inv_no, vendor: l.bkind === 'counter' ? `Counter add · ${l.bby}` : l.vendor_name, kind: l.bkind || '', tat: tat(l.asg_at), store: l.bstore, storeName: STORE_NAME[l.bstore] || l.bstore,
        match: matchOut(m), alertNow: l.alert ?? (m && m.alert > 0 ? m.alert : 2), write: isLive(l.bstore) ? SW.isOn(l.bstore) : false, ...draftOut(l, me) }; }) };
}
// Sam 16 Dec 3:59 PM IST: what the Manager saved on an item (not approved yet)
function draftOut(l, me) {
  if (!l.draft || !['owner', 'manager'].includes(me.role)) return {};
  try { const d = JSON.parse(l.draft); return d && typeof d === 'object' ? { draft: d, drBy: l.dr_by || '', drAt: l.dr_at || '' } : {}; } catch (e) { return {}; }
}
// Sam 16 Dec 3:59 PM IST: Ganesh sets a vendor bill's purchase discount, then the customer, mechanic and wholesaler discounts on all
// its items at once (bulk tools on Waiting for price) and presses Save: what is typed is kept on each item and the bill stays in
// Waiting for price. Done approves the whole bill (price() below), which puts it into the parts list. Empty boxes are not kept.
function priceSave(me, b) {
  const list = Array.isArray(b.lines) ? b.lines.slice(0, 500) : [];
  if (!list.length) fail(400, 'Nothing to save.');
  const ctrs = counters(), at = stamp();
  return db.tx(() => {
    let n = 0;
    for (const x of list) {
      const l = db.one(`SELECT l.*, b.store bstore FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill WHERE l.id = ? AND b.status != 'CANCELLED'`, int(x.id)) || fail(404, 'Item not found.');
      mineOr404(me, l.bstore, 'Item');
      if (l.st !== 'assigned') continue;   // already priced, or not sent by the supervisor: nothing to keep
      const ml = l.bstore === 'ML', d = {};
      const keep = (k, v, label, lo, hi, whole) => {
        if (v == null || v === '') return;
        const n2 = Number(v);
        if (!Number.isFinite(n2) || n2 < lo || n2 > hi || (whole && !Number.isInteger(n2))) fail(400, `${l.name}: ${label} must be ${whole ? 'a whole number, ' : ''}${lo} to ${hi}.`);
        d[k] = whole ? n2 : r2(n2);
      };
      if (!l.pno && txt(x.pno, 40)) d.pno = txt(x.pno, 40);   // Sam 18 Dec: typed for a bill line without one
      keep('mrp', x.mrp, 'the MRP', 0.01, 10000000);
      keep('rcv', x.rcv, 'pieces received', 0, l.qty, true);
      keep('dmg', x.dmg, 'damaged pieces', 0, l.qty, true);
      keep('disc', x.disc, 'purchase discount %', 0, 99.99);
      if (ml) keep('sellPct', x.sellPct, 'selling %', 0, 500);   // Sam 19 Dec 2026: a Bike Surgeon item sells at the MRP
      if (!ml) { keep('dUser', x.dUser, 'customer discount %', 0, 99.99); keep('dMech', x.dMech, 'mechanic discount %', 0, 99.99); keep('dWhole', x.dWhole, 'wholesaler discount %', 0, 99.99); }
      keep('gst', x.gst, 'GST %', 0, 100);
      if (d.gst != null && !inv.gstSlabs().includes(d.gst)) fail(400, `${l.name}: GST must be one of: ${inv.gstSlabs().join(', ')} %.`);
      keep('alert', x.alert, 'alert at', 0, 9999, true);
      if (!ml && x.ctr != null && x.ctr !== '') { const c = String(x.ctr).toUpperCase(); if (!okCtr(c, ctrs)) fail(400, `${l.name}: pick one of the counters or sections.`); d.ctr = c; }
      if (x.lossOk === true || x.lossOk === 1 || x.lossOk === '1') d.lossOk = 1;
      db.run('UPDATE vendor_bill_lines SET draft = ?, dr_by = ?, dr_at = ? WHERE id = ?', JSON.stringify(d), me.name, at, l.id);
      n++;
    }
    if (!n) fail(409, 'These items are not waiting for a price any more. Open the list again.');
    audit(me, 'prices saved, not done yet', `${n} item${n > 1 ? 's' : ''}`);
    return { msg: `Saved ${n} item${n > 1 ? 's' : ''}. The bill stays here until you press Done.` };
  });
}
// Sam 4 Dec 2026 (point 1): the manager checks and changes everything here: the MRP, the pieces received and damaged, the
// purchase discount (% off MRP, never rupees), the counter and the part in the list, then the selling price, the discounts,
// GST and the alert. A changed discount or short / damaged pieces tell the accountant (vendor bills only).
function price(me, b) {
  const list = Array.isArray(b.lines) ? b.lines : [];
  if (!list.length) fail(400, 'Pick the items to update.');
  const ctrs = counters();
  const pctOf = (m, incl) => (m > 0 && incl != null ? r2((m - incl) / m * 100) : null);   // % off MRP of a price with GST
  return db.tx(() => {
    const bills = new Set(), ids = [];
    let here = 0;
    for (const x of list) {
      const l = db.one(`SELECT l.*, b.store bstore, b.kind bkind, b.no bill_no, b.inv_no, v.name vendor_name FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill
        JOIN vendors v ON v.id = b.vendor WHERE l.id = ? AND b.status != 'CANCELLED'`, int(x.id)) || fail(404, 'Item not found.');
      mineOr404(me, l.bstore, 'Item');
      if (!['assigned', 'priced'].includes(l.st)) fail(409, l.st === 'pending' ? `${l.name} is not sent by the supervisor yet.` : `${l.name} is already in stock. Change its price on the part.`);
      if (['done', 'sending'].includes(l.bw)) fail(409, `${l.name} is already in the parts list. Change its price on the part.`);
      if (l.bw === 'unsure') fail(409, `${l.name}: it is not known whether the last approval reached the parts list. Check the part, then press Write again or Already in.`);
      const ml = l.bstore === 'ML', live = isLive(l.bstore), add = l.bkind === 'counter';
      // the checks that were the supervisor's until 4 Dec
      const mrp = x.mrp != null && x.mrp !== '' ? r2(x.mrp) : l.mrp;
      if (!(mrp > 0)) fail(400, `${l.name}: the MRP is needed.`);
      const rcv = x.rcv != null && x.rcv !== '' ? Number(x.rcv) : (l.rcv ?? l.qty);
      const dmg = x.dmg != null && x.dmg !== '' ? Number(x.dmg) : (l.dmg || 0);
      if (!(Number.isInteger(rcv) && rcv >= 0 && rcv <= l.qty)) fail(400, `${l.name}: pieces received must be 0 to ${l.qty} (${add ? 'the pieces the counter added' : "the bill's quantity"}).`);
      if (!(Number.isInteger(dmg) && dmg >= 0 && dmg <= rcv)) fail(400, `${l.name}: damaged pieces must be 0 to ${rcv} (the pieces received).`);
      let ctr = l.ctr;
      if (!ml && x.ctr != null && x.ctr !== '') { const c = String(x.ctr).toUpperCase(); if (!okCtr(c, ctrs)) fail(400, `${l.name}: pick one of the counters or sections.`); ctr = c; }
      if (!ml && !okCtr(ctr, ctrs)) fail(400, `${l.name}: pick the counter or the section.`);
      let part = l.part;
      if (x.part !== undefined && live) {
        if (x.part === null || x.part === '' || x.part === 0) part = null;
        else part = (db.one('SELECT * FROM parts WHERE id = ? AND store = ? AND active = 1 AND old_id IS NOT NULL', int(x.part), l.bstore) || fail(400, `${l.name}: that part is not in the ${SW.NAMES[l.bstore]}.`)).id;
      }
      // update 26: GST % of the part and its low-stock alert level (they go into the billing with the price)
      const gst = x.gst != null && x.gst !== '' ? r2(x.gst) : l.gst;
      if (!inv.gstSlabs().includes(gst)) fail(400, `${l.name}: GST must be one of: ${inv.gstSlabs().join(', ')} %.`);
      const alert = x.alert != null && x.alert !== '' ? Number(x.alert) : (l.alert ?? null);
      if (alert != null && !(Number.isInteger(alert) && alert >= 0 && alert <= 9999)) fail(400, `${l.name}: alert at must be a whole number, 0 to 9999.`);
      // Sam 18 Dec 2026: a bill line without a part number gets it here: typed by the manager, else the picked part's
      let pno = l.pno;
      if (!pno) {
        const picked = part ? db.one('SELECT pno FROM parts WHERE id = ?', part) : null;
        pno = txt(x.pno, 40) || (picked && picked.pno) || fail(400, `${l.name}: the bill has no part number. Type it${live ? ' or pick the same part in the list' : ''}.`);
        audit(me, 'part number added', `${l.bill_no}: ${l.name} → ${pno}`);
      }
      // the Bike Pharma store (link off) keeps its own parts: a line that came without one (no part no. or no MRP on the bill,
      // Sam 18 Dec) gets the part with the same number, else a new part, now that the number and the MRP are known
      if (!live && !part) {
        const p = findPart(l.bstore, pno);
        part = p ? p.id : inv.addPart({ ...me, role: 'manager' }, { store: l.bstore, pno, name: l.name, brand: l.brand, mrp, gst, hsn: l.hsn, stock: 0, sameNoOk: true }).id;
        if (!p) db.run('UPDATE parts SET added_by = ? WHERE id = ?', me.name, part);
      }
      // the purchase discount: typed, else what the bill's price is off this MRP (a counter's add has no bill price: typed)
      const typed = x.disc != null && x.disc !== '';
      const now = l.cost != null && l.cost > 0 ? pctOf(mrp, l.cost) : null;
      if (!typed && now == null) fail(400, `${l.name}: type the purchase discount % (a counter's add has no bill price).`);
      const disc = typed ? r2(x.disc) : now;
      if (!(disc >= 0 && disc < 100)) fail(400, typed ? `${l.name}: purchase discount must be 0 to 99 %.` : `${l.name}: the purchase price ₹${l.cost} is more than the MRP ₹${mrp}. Check the MRP.`);
      const newCost = typed && (now == null || Math.abs(disc - now) > 0.004);
      const cost = newCost ? costOf(mrp, disc) : l.cost, rate = newCost ? r2(cost / (1 + gst / 100)) : l.rate;
      const rateIncl = l.qty > 0 && l.amount > 0 ? r2(l.amount / l.qty) : null;   // the bill's price of one piece with GST
      const discBill = add ? null : pctOf(mrp, rateIncl ?? l.cost);
      // the selling price
      // Sam 19 Dec 2026: a Bike Surgeon item always sells at the MRP and its Customer / Mechanic / Wholesaler % are off the MRP
      // (no selling % or margin on the page); a Moto Lab item (no discounts) keeps its selling %, empty = the MRP
      const atMrp = !ml || x.sellPct == null || String(x.sellPct).trim() === '';
      const pct = atMrp ? r2((mrp / cost - 1) * 100) : r2(x.sellPct);
      const du = ml ? 0 : r2(x.dUser), dm = ml ? 0 : r2(x.dMech), dw = ml ? 0 : r2(x.dWhole);
      if (!atMrp && !(pct >= 0 && pct <= 500)) fail(400, `${l.name}: selling % must be 0 to 500.`);
      for (const [n, v] of [['Customer', du], ['Mechanic', dm], ['Wholesaler', dw]]) if (!(v >= 0 && v < 100)) fail(400, `${l.name}: ${n} discount must be 0 to 99 %.`);
      const sell = atMrp ? mrp : r2(cost * (1 + pct / 100));
      if (sell > mrp + 0.005) fail(400, `${l.name}: selling price ₹${sell} is above the MRP ₹${mrp}. Lower the selling %.`);
      const lowest = Math.min(sell * (1 - du / 100), sell * (1 - dm / 100), sell * (1 - dw / 100));
      if (lowest < cost - 0.005 && !x.lossOk) fail(400, `${l.name}: after the biggest discount the price ₹${r2(lowest)} is below the purchase price ₹${cost}. Tick "Sell below cost" if this is right.`);
      db.run(`UPDATE vendor_bill_lines SET pno = ?, mrp = ?, rcv = ?, dmg = ?, ctr = ?, part = ?, disc = ?, disc_bill = ?, cost = ?, rate = ?, sell_pct = ?, sell = ?, d_user = ?, d_mech = ?, d_whole = ?, gst = ?, alert = ?, draft = NULL,
        st = CASE WHEN st = 'assigned' THEN 'priced' ELSE st END, pr_by = ?, pr_at = ? WHERE id = ?`,
        pno, mrp, rcv, dmg, ml ? l.ctr : ctr, part, disc, discBill, cost, rate, pct, sell, du, dm, dw, gst, alert, me.name, stamp(), l.id);
      l.pno = pno;   // the alerts below name it
      if (gst !== l.gst) audit(me, 'GST changed', `${l.pno}: ${l.gst} % → ${gst} %`);
      if (Math.abs(mrp - l.mrp) > 0.004) audit(me, 'MRP checked', `${l.bill_no} ${l.pno}: ₹${l.mrp} → ₹${mrp}`);
      if (!add && newCost && discBill != null && Math.abs(discBill - disc) > 0.004) {
        const diff = r2((discBill - disc) / 100 * mrp * l.qty);
        audit(me, 'purchase discount changed', `${l.bill_no} ${l.pno}: bill ${discBill} % → ${disc} %`);
        if (diff) inv.addAlert('disc', l.bill_no, `${l.vendor_name} bill ${l.inv_no}: ${l.name} discount should be ${disc} % (bill says ${discBill} %). ${diff > 0 ? `Ask the vendor for ₹${Math.abs(diff)} back` : `Vendor billed ₹${Math.abs(diff)} less`}.`,
          { roles: 'owner,manager,accountant', key: `disc:${l.id}:${disc}`, store: l.bstore });
      }
      // short or damaged pieces: the accountant asks the vendor for a credit note (the bill amount stays as billed)
      if (!add && (rcv < l.qty || dmg > 0)) {
        const miss = l.qty - rcv, value = r2((miss + dmg) * cost);
        inv.addAlert('short', l.bill_no, `${l.vendor_name} bill ${l.inv_no}: ${l.name} (${l.pno}) ${[miss && `${miss} short`, dmg && `${dmg} damaged`].filter(Boolean).join(', ')} of ${l.qty}, worth ₹${value}. Ask the vendor for a credit note.`,
          { roles: 'owner,manager,accountant', key: `short:${l.id}:${miss}:${dmg}`, store: l.bstore });
        if (miss !== l.qty - (l.rcv ?? l.qty) || dmg !== (l.dmg || 0)) audit(me, 'pieces short or damaged', `${l.bill_no} ${l.pno}: ${miss} short, ${dmg} damaged of ${l.qty}`);
      }
      // the Bike Pharma restock store (link off) keeps its prices here; a billing's part gets them in the billing (approval)
      if (part && !live) {
        db.run('UPDATE parts SET mrp = ?, cost = ?, gst = ?, sell = ?, sell_pct = ?, d_user = ?, d_mech = ?, d_whole = ?, alert = coalesce(?, alert), upd = ?, v = v + 1 WHERE id = ?',
          mrp, rate, gst, sell, pct, offMrp(mrp, sell, du), offMrp(mrp, sell, dm), offMrp(mrp, sell, dw), alert, Date.now(), part);
        if (l.brand) db.run("UPDATE parts SET brand = ?, upd = ?, v = v + 1 WHERE id = ? AND brand = ''", l.brand, Date.now(), part);
      }
      bills.add(l.bill); ids.push(l.id); if (!live) here++;
    }
    for (const id of bills) {
      const left = db.one("SELECT count(*) n FROM vendor_bill_lines WHERE bill = ? AND st IN ('pending','assigned')", id).n;
      if (!left) db.run("UPDATE vendor_bills SET stage = CASE WHEN stage = 'ganesh' THEN 'counters' ELSE stage END, priced_at = coalesce(priced_at, ?) WHERE id = ?", stamp(), id);
    }
    audit(me, 'selling price set', `${list.length} items`);
    return { ids, msg: `${list.length} item${list.length > 1 ? 's' : ''} priced.${here ? ' Counters can put them into stock now.' : ''}` };
  });
}

// ---- 4b · update 26: the approved items into the billing ---------------------------------------------------------------
// After the manager's approval (and Try again): the priced items of a billing whose write is on, not yet in it. Each call
// first claims its items (two clicks never write the same item twice); a timeout leaves them "unsure" (the owner or manager
// checks the billing, then Write again or Already in the billing).
async function toBilling(me, ids, { again = false } = {}) {
  const want = [...new Set((ids || []).map(int).filter(n => n > 0))].slice(0, 500);
  const out = { written: 0, failed: 0, unsure: 0, off: 0, msgs: [] };
  if (!want.length) return out;
  for (const store of ['BS', 'ML'].filter(x => !me.only || x === me.only)) {
    const token = `c${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
    const okSt = again ? "('', 'err', 'unsure', 'sending')" : "('', 'err')";
    const claimed = db.tx(() => {
      const rows = db.all(`SELECT l.* FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill WHERE l.id IN (${want.map(() => '?').join(',')}) AND b.store = ? AND b.status != 'CANCELLED'
        AND l.st = 'priced' AND l.bw IN ${okSt}`, ...want, store);
      if (!rows.length) return [];
      if (!SW.isOn(store)) { out.off += rows.length; return []; }
      for (const l of rows) db.run("UPDATE vendor_bill_lines SET bw = 'sending', bw_at = ?, bw_err = ? WHERE id = ?", stamp(), token, l.id);
      return rows;
    });
    if (!claimed.length) continue;
    await billing.pull(true).catch(() => null);   // the billing's parts as they are now
    const items = claimed.map(l => {
      const p = matchOf(store, l);
      return { line: l.id, bill: l.bill, prod: p && p.old_id != null ? Number(p.old_id) : null, pno: l.pno, name: l.name, brand: l.brand, hsn: l.hsn, gst: l.gst, mrp: l.mrp,
        cost: l.cost, sell: l.sell, du: offMrp(l.mrp, l.sell, l.d_user), dm: offMrp(l.mrp, l.sell, l.d_mech), dw: offMrp(l.mrp, l.sell, l.d_whole), alert: l.alert, qty: goodOf(l) };
    });
    let res = null, err = null;
    try { res = await SW.write(me, store, items); } catch (e) { err = e; }
    const at = stamp();
    db.tx(() => {
      const mine = id => db.one("SELECT 1 FROM vendor_bill_lines WHERE id = ? AND bw = 'sending' AND bw_err = ?", id, token);
      if (err) {
        const unsure = !!(err.killed || err.unsure);
        const msg = err.killed ? 'The parts list did not answer in time: check these parts, then press Write again or Already in.'
          : err.status ? err.message : `The parts list did not take it: ${err.message}`;
        for (const l of claimed) if (mine(l.id)) db.run('UPDATE vendor_bill_lines SET bw = ?, bw_err = ?, bw_at = ?, bw_by = ? WHERE id = ?', unsure ? 'unsure' : 'err', msg, at, me.name, l.id);
        if (unsure) out.unsure += claimed.length; else out.failed += claimed.length;
        out.msgs.push(`${SW.NAMES[store]}: ${msg}`);
        audit(me, 'parts list stock write failed', `${claimed.length} items: ${msg}`.slice(0, 900));
        inv.addAlert('link', 'stock', `${claimed.length} approved item${claimed.length > 1 ? 's' : ''} did not go into the ${SW.NAMES[store]}: ${msg}`, { roles: 'owner,manager', key: `sw:${token}`, store });
        return;
      }
      const ins = db.get().prepare('INSERT INTO stock_writes (at, who, bill, line, store, prod, pno, name, what, old, new) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
      for (const g of res.logs) ins.run(at, me.name, g.bill, g.line, store, g.prod, g.pno, g.name, g.what, g.old == null ? null : String(g.old), g.new == null ? null : String(g.new));
      for (const l of claimed) {
        if (!mine(l.id)) continue;
        const prod = res.ids.get(l.id) || null;
        // The Moto Lab has no counter step, nor a section (Sam 19 Dec): its item is done at the approval (its rack stays as the
        // billing has it)
        if (store === 'ML' || SECTIONS[l.ctr]) db.run("UPDATE vendor_bill_lines SET bw = 'done', bw_id = ?, bw_at = ?, bw_by = ?, bw_err = NULL, st = 'stocked', sk_by = ?, sk_at = ? WHERE id = ?", prod, at, me.name, me.name, at, l.id);
        else db.run("UPDATE vendor_bill_lines SET bw = 'done', bw_id = ?, bw_at = ?, bw_by = ?, bw_err = NULL WHERE id = ?", prod, at, me.name, l.id);
      }
      for (const bid of new Set(claimed.map(l => l.bill))) {
        const left = db.one("SELECT count(*) n FROM vendor_bill_lines WHERE bill = ? AND st != 'stocked'", bid).n;
        if (!left) db.run("UPDATE vendor_bills SET stage = 'done', posted = 1, done_at = coalesce(done_at, ?) WHERE id = ?", at, bid);
      }
      out.written += claimed.length;
      audit(me, 'stock into the parts list', `${SW.NAMES[store]}: ${claimed.length} items, ${res.logs.length} changes`);
    });
    if (!err) {
      // Inventory reads the billing again now: the new stock and the new parts show at once; a new part's line points to it
      await billing.pull(true).catch(() => null);
      db.tx(() => {
        for (const l of claimed) {
          const prod = res.ids.get(l.id);
          const p = prod ? db.one('SELECT id FROM parts WHERE store = ? AND old_id = ? AND active = 1', store, prod) : null;
          if (p && p.id !== l.part) db.run('UPDATE vendor_bill_lines SET part = ? WHERE id = ?', p.id, l.id);
        }
      });
    }
  }
  if (out.written) out.msgs.unshift(`${out.written} item${out.written > 1 ? 's' : ''} in the parts list now (stock and prices).`);
  if (out.off) out.msgs.push(`${out.off} item${out.off > 1 ? 's' : ''}: writing into the parts list is off, so the pieces are added to the stock by hand.`);
  out.msg = out.msgs.join(' ');
  return out;
}
// an "unsure" item the owner or manager found in the billing: marked done without writing again (logged)
function markWritten(me, ids) {
  const want = [...new Set((ids || []).map(int).filter(n => n > 0))];
  if (!want.length) fail(400, 'Pick the items.');
  return db.tx(() => {
    let n = 0;
    for (const id of want) {
      const l = db.one("SELECT l.*, b.store bstore FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill WHERE l.id = ? AND l.st = 'priced' AND l.bw IN ('unsure','sending','err')", id);
      if (!l || (me.only && l.bstore !== me.only)) continue;
      const p = matchOf(l.bstore, l);
      if (l.bstore === 'ML' || SECTIONS[l.ctr]) db.run("UPDATE vendor_bill_lines SET bw = 'done', bw_id = ?, bw_at = ?, bw_by = ?, bw_err = NULL, st = 'stocked', sk_by = ?, sk_at = ? WHERE id = ?", p && p.old_id, stamp(), me.name, me.name, stamp(), l.id);
      else db.run("UPDATE vendor_bill_lines SET bw = 'done', bw_id = ?, bw_at = ?, bw_by = ?, bw_err = NULL WHERE id = ?", p && p.old_id, stamp(), me.name, l.id);
      db.run('INSERT INTO stock_writes (at, who, bill, line, store, prod, pno, name, what, old, new) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        stamp(), me.name, l.bill, l.id, l.bstore, p && p.old_id, l.pno, l.name, 'Marked as already in', null, `${goodOf(l)} pieces (checked by hand)`);
      const left = db.one("SELECT count(*) n FROM vendor_bill_lines WHERE bill = ? AND st != 'stocked'", l.bill).n;
      if (!left) db.run("UPDATE vendor_bills SET stage = 'done', posted = 1, done_at = coalesce(done_at, ?) WHERE id = ?", stamp(), l.bill);
      n++;
    }
    if (!n) fail(409, 'Nothing to mark: these items are not waiting for a check.');
    audit(me, 'marked as already in the parts list', `${n} items`);
    return { msg: `${n} item${n > 1 ? 's' : ''} marked as already in the parts list.` };
  });
}

// ---- 5 · counter -----------------------------------------------------------------------------------------------------
function counterList(me, o = {}) {
  // Sam 19 Dec: Saniya (a cashier login) sees the counters and the sections; another cashier login does not
  if (me.role === 'cashier' && !require('./mladd').may(me, 'BS')) fail(403, 'This is not for your login.');
  const ctr = me.role === 'counter' ? me.ctr : String(o.ctr || 'C1').toUpperCase();
  const brand = txt(o.brand, 40), wk = work(me);
  const rows = db.all(`SELECT l.*, b.no bill_no, b.inv_no, b.store bstore, b.kind bkind, b.by bby, v.name vendor_name, p.rack FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill JOIN vendors v ON v.id = b.vendor LEFT JOIN parts p ON p.id = l.part
    WHERE b.flow = 1 AND b.status != 'CANCELLED' AND l.ctr = ? AND (l.st IN ('assigned','priced') OR (l.st = 'stocked' AND l.sk_at >= ?)) ${brand ? 'AND l.brand = ?' : ''}${wk.w}
    ORDER BY CASE l.st WHEN 'priced' THEN 0 WHEN 'assigned' THEN 1 ELSE 2 END, l.id LIMIT 500`, ctr, today(), ...(brand ? [brand] : []), ...wk.x);
  return { ctr, section: SECTIONS[ctr] || '', brands: counters()[ctr] || [], rows: rows.map(l => ({ ...lineOut(l, me), billNo: l.bill_no, invNo: l.bkind === 'counter' ? '' : l.inv_no, vendor: l.bkind === 'counter' ? `Counter add · ${l.bby}` : l.vendor_name, rack: l.rack,
    // update 26: an approved item waits for its write into the billing before the counter can submit it
    wait: isLive(l.bstore) && SW.isOn(l.bstore) && l.st === 'priced' && l.bw !== 'done' })) };
}
async function stockLine(me, id, b) {
  const l = db.one('SELECT l.*, b.no bill_no, b.inv_no, b.status bst, b.store bstore FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill WHERE l.id = ? AND b.flow = 1', int(id)) || fail(404, 'Item not found.');
  mineOr404(me, l.bstore, 'Item');
  if (me.role === 'counter' && l.ctr !== me.ctr) fail(403, `This item is for counter ${l.ctr}.`);
  if (l.bst === 'CANCELLED') fail(400, 'This bill is cancelled.');
  if (l.st === 'stocked') fail(409, `${l.name} is already in stock.`);
  if (l.st !== 'priced') throw httpError(409, 'Contact your manager. This item has no selling price yet, so it cannot go into stock or be sold.', { contactManager: true });
  // a Tyre / Oil / Battery section's item has no shelf step (Sam 19 Dec): its section stands for the shelf, the part's rack stays
  const sec = !!SECTIONS[l.ctr];
  const shelf = sec ? l.ctr : txt(b.shelf, 20).toUpperCase() || fail(400, 'Type the shelf number.');
  const live = isLive(l.bstore), writes = live && SW.isOn(l.bstore);
  // update 26: with the write on, the approval put the pieces into the billing; until then the counter waits for the manager
  if (writes && l.bw !== 'done') throw httpError(409, `Contact your manager. ${l.name} is approved but not in the parts list yet (${l.bw === 'err' || l.bw === 'unsure' ? 'it did not go in' : 'it is being written'}).`, { contactManager: true });
  const r = db.tx(() => {
    db.run("UPDATE vendor_bill_lines SET shelf = ?, st = 'stocked', sk_by = ?, sk_at = ? WHERE id = ?", shelf, me.name, stamp(), l.id);
    if (!live && !sec) db.run('UPDATE parts SET rack = ?, upd = ?, v = v + 1 WHERE id = ?', shelf, Date.now(), l.part);
    // while the billing link is on, the billing holds the one stock: without the write the counter puts the pieces in there
    // (they show in Inventory within seconds); here the item is marked done with its shelf
    const inBilling = require('./billing').locked(STORE) || live;
    if (!inBilling && goodOf(l) > 0) inv.move(me, l.part, goodOf(l), 'stock-in', { ref: `${l.bill_no} / ${l.inv_no}`, note: `${sec ? SECTIONS[l.ctr] : `Counter ${l.ctr}, shelf ${shelf}`}${l.dmg ? `, ${l.dmg} damaged` : ''}` });
    const left = db.one("SELECT count(*) n FROM vendor_bill_lines WHERE bill = ? AND st != 'stocked'", l.bill).n;
    if (!left) db.run("UPDATE vendor_bills SET stage = 'done', posted = 1, done_at = ? WHERE id = ?", stamp(), l.bill);
    return { inBilling };
  });
  if (writes && l.bw_id) {   // the shelf into the billing's rack too
    try {
      const x = await SW.setRack(l.bstore, l.bw_id, shelf);
      if (x && !x.same) db.run('INSERT INTO stock_writes (at, who, bill, line, store, prod, pno, name, what, old, new) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        stamp(), me.name, l.bill, l.id, l.bstore, l.bw_id, l.pno, l.name, 'Rack', x.old || '—', shelf);
      billing.pull(true).catch(() => null);
      return { msg: `${l.name}: shelf ${shelf} saved, in the parts list too. Its ${goodOf(l)} pieces are already in the stock.` };
    } catch (e) {
      return { msg: `${l.name}: shelf ${shelf} saved here, but not on the part (${String(e.message).slice(0, 120)}): type the rack on the part. Its ${goodOf(l)} pieces are already in the stock.` };
    }
  }
  if (writes) return { msg: `${l.name}: shelf ${shelf} saved. Its pieces are already in the stock.` };
  return { msg: r.inBilling ? `${l.name}: shelf ${shelf} saved. Now add its ${goodOf(l)} pieces to the stock (purchase entry).` : `${l.name}: ${goodOf(l)} into stock on shelf ${shelf}.` };
}

// ---- admin: flow tracker, late alerts, email to the manager -------------------------------------------------------------
function tracker(me) {
  const wk = work(me);
  const bills = db.all(`SELECT b.*, v.name vendor_name FROM vendor_bills b JOIN vendors v ON v.id = b.vendor WHERE b.flow = 1 AND b.status != 'CANCELLED'
    AND (b.stage != 'done' OR b.done_at >= ?)${wk.w} ORDER BY b.id DESC LIMIT 300`, C.ymd(C.addDays(C.now(), -7)), ...wk.x);
  const rows = bills.map(b => ({ ...billHead(b), nagaraj: b.asg_at ? { done: true, hours: r2((C.parse(b.asg_at) - C.parse(b.sent_at)) / 3600000) } : tat(b.sent_at),
    ganesh: b.priced_at ? { done: true, hours: r2((C.parse(b.priced_at) - C.parse(b.asg_at)) / 3600000) } : b.asg_at ? tat(b.asg_at) : null,
    counters: b.done_at ? { done: true } : db.one("SELECT count(*) n, sum(st = 'stocked') s FROM vendor_bill_lines WHERE bill = ?", b.id),
    total: r2(((b.done_at ? C.parse(b.done_at) : C.now()) - C.parse(b.sent_at)) / 3600000) }));
  const k = s => rows.filter(r => r.stage === s).length;
  return { rows, kpi: { nagaraj: k('nagaraj'), ganesh: k('ganesh'), counters: k('counters'), late: rows.filter(r => (r.stage === 'nagaraj' && r.nagaraj.late) || (r.stage === 'ganesh' && r.ganesh && r.ganesh.late)).length } };
}
// Every hour: bills over the 1-day time get one bell alert (and push) for the person and the owner
function lateCheck() {
  for (const b of db.all("SELECT b.*, v.name vname FROM vendor_bills b JOIN vendors v ON v.id = b.vendor WHERE b.flow = 1 AND b.status != 'CANCELLED' AND b.stage IN ('nagaraj','ganesh')")) {
    if (b.stage === 'nagaraj' && tat(b.sent_at).late) inv.addAlert('tat', b.no, `Late: ${b.vname} bill ${b.inv_no} waiting for the supervisor more than 1 day.`, { roles: own(b.store) ? 'owner,manager' : 'owner,supervisor', store: b.store, push: true, key: `tat1:${b.id}` });
    if (b.stage === 'ganesh' && tat(b.asg_at).late) inv.addAlert('tat', b.no, `Late: ${b.vname} bill ${b.inv_no} waiting for selling price more than 1 day.`, { roles: 'owner,manager', store: b.store, push: true, key: `tat2:${b.id}` });
  }
}
// Mail to the manager the same day the supervisor assigns (MAIL_* in .env; see server/mail.js). One mail per bill.
function queueMail(billId) {
  const to = String(db.setting('price_mail', process.env.PRICE_MAIL_TO || '')).trim();
  if (!to) return;
  const b = db.one('SELECT b.*, v.name vname FROM vendor_bills b JOIN vendors v ON v.id = b.vendor WHERE b.id = ?', billId);
  const lines = db.all("SELECT pno, name, brand, qty, ctr FROM vendor_bill_lines WHERE bill = ? AND st = 'assigned'", billId);
  const rows = lines.map(l => `<tr><td>${esc(l.pno)}</td><td>${esc(l.name)}</td><td>${esc(l.brand)}</td><td align="right">${l.qty}</td><td>${esc(l.ctr)}</td></tr>`).join('');
  inv.queue('mail', '/', { to, subject: `${lines.length} new items waiting for your selling price (${b.vname} ${b.inv_no})`,
    text: `The Supervisor assigned these items today. Counters cannot put them into stock until you price them (1 day).\n\n${lines.map(l => `${l.pno}  ${l.name}  ${l.brand}  qty ${l.qty}  ${l.ctr}`).join('\n')}\n\nOpen New stock in the Inventory panel.`,
    html: `<p>The Supervisor assigned these items today. Counters cannot put them into stock until you price them (1 day).</p><table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-family:Arial;font-size:13px"><tr><th>Part no.</th><th>Description</th><th>Brand</th><th>Qty</th><th>Counter</th></tr>${rows}</table><p>Open <b>New stock</b> in the Inventory panel.</p>` }, `MAIL-price-${billId}`);
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Counts for the menu (the New stock count blinks while a bill waits for the supervisor)
function badges(me) {
  const one = (sql, ...a) => db.one(sql, ...a).n, wk = work(me), on = only(me);
  return {
    newStock: one(`SELECT count(*) n FROM vendor_bills b WHERE b.flow = 1 AND b.kind != 'counter' AND b.stage = 'nagaraj' AND b.status != 'CANCELLED'${wk.w}`, ...wk.x),
    pricing: one(`SELECT count(*) n FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill WHERE b.flow = 1 AND b.status != 'CANCELLED' AND l.st = 'assigned'${wk.w}`, ...wk.x),
    counter: me.role === 'counter' ? one(`SELECT count(*) n FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill WHERE b.flow = 1 AND b.status != 'CANCELLED' AND l.ctr = ? AND l.st = 'priced'${wk.w}`, me.ctr, ...wk.x) : 0,
    dues: one(`SELECT count(*) n FROM vendor_bills b WHERE b.status = 'PENDING' AND b.due < ?${on.w}`, today(), ...on.x),
  };
}

// ---- Sam 4 Dec 2026 (point 1): the big New stock popup --------------------------------------------------------------------
// The supervisor's: the bills waiting for him (the moment the cashier sends one); the manager's: the bills waiting for the
// selling price, with the remarks and the bill photos. The panel asks every 30 seconds, the menu (front door) too, so it
// shows on whatever page the person is.
function nag(me) {
  if (!['supervisor', 'manager'].includes(me.role)) return { who: '', n: 0, bills: [] };
  const sup = me.role === 'supervisor', wk = work(me);
  const rows = db.all(`SELECT b.id, b.no, b.inv_no, b.inv_date, b.store, b.kind, b.by, b.sent_at, b.asg_at, v.name vendor_name,
      (SELECT count(*) FROM vendor_bill_lines WHERE bill = b.id) items,
      (SELECT count(*) FROM vendor_bill_lines WHERE bill = b.id AND st = 'assigned') waiting,
      (SELECT count(*) FROM vendor_bill_lines WHERE bill = b.id AND remark != '') remarks
    FROM vendor_bills b JOIN vendors v ON v.id = b.vendor WHERE b.flow = 1 AND b.status != 'CANCELLED' AND b.stage = ? ${sup ? "AND b.kind != 'counter'" : ''}${wk.w} ORDER BY b.id LIMIT 60`, sup ? 'nagaraj' : 'ganesh', ...wk.x);
  const list = sup ? rows : rows.filter(r => r.waiting > 0);
  const fc = BF.counts(list.map(r => r.id));
  return { who: sup ? 'supervisor' : 'manager', n: list.length, items: list.reduce((s, r) => s + (sup ? r.items : r.waiting), 0),
    bills: list.map(r => ({ id: r.id, no: r.no, invNo: r.kind === 'counter' ? '' : r.inv_no, vendor: vname(r), kind: r.kind || '', items: r.items, waiting: r.waiting, remarks: r.remarks,
      files: r.kind === 'counter' ? 0 : fc.get(r.id) || 0, by: r.by, at: (sup ? r.sent_at : r.asg_at) || '', storeName: STORE_NAME[r.store] || r.store })) };
}

// ---- Sam 4 Dec 2026 (point 3): a counter's Add inventory -------------------------------------------------------------------
// A counter adds a part and its pieces the old Inventory's way. It goes to the manager first (purchase discount, selling
// price, discounts), then to the counter's own list for the shelf, like a vendor bill's item (the oldest pieces still go out
// first: it is a block of its own, "Counter add · <name>"). Its bill is a counter add: kind 'counter', nothing to pay, the
// hidden vendor "Counter add" (vendors.internal = 1, never in the vendor lists).
function internalVendor() {
  const v = db.one('SELECT id FROM vendors WHERE internal = 1 ORDER BY id LIMIT 1');
  if (v) return v.id;
  return Number(db.run("INSERT INTO vendors (name, days, active, internal, created_at) VALUES ('Counter add (no vendor bill)', 0, 1, 1, ?)", stamp()).lastInsertRowid);
}
function counterAdd(me, b) {
  const ctrs = counters();
  // Sam 8 Dec 9:37 PM IST: Add inventory for The Moto Lab by its manager (Mehek): no counter there, its own price step
  const ml = !!me.only;
  const ctr = ml ? me.only : me.role === 'counter' ? String(me.ctr || '').toUpperCase() : String(b.ctr || '').toUpperCase();
  if (!ml && !ctrs[ctr]) fail(400, me.role === 'counter' ? 'Your login has no counter. Ask the owner.' : 'Pick the counter.');
  const store = ml ? storeFor(me.only) : storeFor('BS'), live = isLive(store);
  if (ml && store !== me.only) fail(409, `${STORE_NAME[me.only] || me.only} is not linked yet. Ask the owner.`);
  const pno = txt(b.pno, 40) || fail(400, 'Type the part number.');
  const qty = Number(b.qty);
  if (!(Number.isInteger(qty) && qty >= 1 && qty <= 999)) fail(400, 'Pieces must be a whole number, 1 to 999.');
  let p = b.part ? db.one('SELECT * FROM parts WHERE id = ? AND store = ? AND active = 1', int(b.part), store) : findPart(store, pno);
  if (p && live && p.old_id == null) p = null;
  if (p && pkeyOf(p.pno) !== pkeyOf(pno)) p = findPart(store, pno);
  const name = txt(b.name, 120) || (p && p.name) || fail(400, 'Type the part name.');
  const brand = txt(b.brand, 40) || (p && p.brand) || '';
  const mrp = b.mrp != null && b.mrp !== '' ? r2(b.mrp) : (p ? p.mrp : 0);
  if (!(mrp > 0)) fail(400, 'Type the MRP of one piece.');
  const gst = b.gst != null && b.gst !== '' ? r2(b.gst) : (p ? p.gst : 18);
  if (!inv.gstSlabs().includes(gst)) fail(400, `GST must be one of: ${inv.gstSlabs().join(', ')} %.`);
  const from = txt(b.from, 120), note = txt(b.note, 200), hsn = txt(b.hsn, 12) || (p ? p.hsn : '');
  return db.tx(() => {
    if (!p && !live) {   // the Bike Pharma store (link off) makes the part at once with stock 0, as a vendor bill does
      const { id } = inv.addPart({ ...me, role: 'manager' }, { store: STORE, pno, name, brand, mrp, gst, hsn, stock: 0, sameNoOk: true });
      p = db.one('SELECT * FROM parts WHERE id = ?', id);
      db.run('UPDATE parts SET added_by = ? WHERE id = ?', me.name, id);
    }
    const no = inv_nextNo(), at = stamp(), day = today();
    const r = db.run(`INSERT INTO vendor_bills (no, store, vendor, inv_no, inv_date, due, amount, paid, status, notes, by, at, posted, flow, stage, sent_at, asg_at, read_note, kind, cleared_at)
      VALUES (?,?,?,?,?,?,0,0,'CLEARED',?,?,?,0,1,'ganesh',?,?,'Counter add','counter',?)`, no, store, internalVendor(), no, day, day, [from && `From: ${from}`, note].filter(Boolean).join(' · '), me.name, at, at, at, at);
    const billId = Number(r.lastInsertRowid);
    const remark = [`Added by ${me.name}${ml ? '' : ` (${ctr})`}`, from && `from ${from}`, note].filter(Boolean).join(' · ').slice(0, 200);
    db.run(`INSERT INTO vendor_bill_lines (bill, part, pno, name, hsn, gst, qty, rate, mrp, amount, brand, cost, disc, disc_bill, mrp_by, ctr, st, mrp_bill, rcv, asg_by, asg_at, remark, rem_by, rem_at)
      VALUES (?,?,?,?,?,?,?,0,?,0,?,NULL,NULL,NULL,'typed',?,'assigned',?,?,?,?,?,?,?)`, billId, p ? p.id : null, pno, name, hsn, gst, qty, mrp, brand, ctr, mrp, qty, me.name, at, remark, me.name, at);
    inv.addAlert('price', no, `${ml ? 'Add inventory' : 'Counter add'} (${ml ? '' : `${ctr} · `}${me.name}): ${name} (${pno}), ${qty} piece${qty > 1 ? 's' : ''}${from ? `, from ${from}` : ''}. Set the purchase discount and the selling price.`,
      { roles: 'owner,manager', push: true, key: `pr:${billId}`, store });
    audit(me, 'counter add', `${no} ${pno} × ${qty}${from ? ` from ${from}` : ''}`);
    return { id: billId, no, msg: ml ? `${name} × ${qty} is in New stock · price: set its selling price, then it goes into ${SW.NAMES[store] || 'the parts list'}.` : `${name} × ${qty} sent to the Manager. After the price it comes to your counter list for the shelf.` };
  });
}

module.exports = { SECTIONS, ownStores, nag, counterAdd, counters, setCounters, ctrOf, brandList, dues, editDue, dueHistory, calendar, keepRead, lookLines, uploadBill, myUploads, newStock, flowBill, assign, pricing, price, priceSave,
  toBilling, markWritten, counterList, stockLine, tracker, lateCheck, badges, payStatus, discOf, offMrp, storeFor, TAT_H, STORE_NAME };
