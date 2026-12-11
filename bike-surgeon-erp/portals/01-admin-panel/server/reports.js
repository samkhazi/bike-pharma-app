// server/reports.js — the Sales report's PDF reports and the invoices ZIP (update 26, Sam 3 Dec 2026 08:41 IST: "the old panel's
// 9 PDFs in the sales report" and "Export all invoices: the business and a month or any dates, fast"; one-shot 09:02 IST).
//  - GET /api/reports/<name>.pdf?range=…&from=…&to=…[&staff=…][&month=YYYY-MM]: the report as a PDF file, made here (no browser),
//    one tap, phones too. The names: sales, outgoing, spares-cost, service-spares, reconciliation, monthly, advances, staff, mechanics
//    (the 9 report pages of the old panel), with the same numbers as the Sales report screen.
//  - GET /api/export/invoices?biz=all|bp|bs|ml&from=&to= says how many bills; /api/export/invoices.zip gives every final bill of
//    those dates (paid, or on dealer credit) as its own PDF, a folder for each business, and an Excel list of the bills.
// Read only: everything comes from the same snapshot of the bills as the Sales report (and the advances kept by counter.js).
'use strict';
const zlib = require('node:zlib');
const db = require('./db');
const C = require('./clock');
const B = require('./billing');
const ctr = require('./counter');

const fail = (status, msg) => Object.assign(new Error(msg), { status });
const R2 = v => B.rp(Number(v) || 0, 2);
function ind(v, dec = 2) {                                            // Indian grouping: 1,23,456.50
  const n = R2(v), [i, d] = Math.abs(n).toFixed(dec).split('.');
  const g = i.length > 3 ? i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + i.slice(-3) : i;
  return (n < 0 ? '-' : '') + g + (d ? '.' + d : '');
}
const rs = v => '₹' + ind(v);
const rs0 = v => '₹' + ind(Math.round(Number(v) || 0), 0);                // whole rupees (the target lines)
const low = s => String(s ?? '').trim().toLowerCase();
const okDay = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
const ymd = d => { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})/.exec(String(d || '')); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : okDay(String(d || '').slice(0, 10)); };
const dmy = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? `${m[3]}-${m[2]}-${m[1]}` : String(d || ''); };
const staffOk = (who, staff) => staff === '' || (staff === '__none__' ? String(who || '').trim() === '' : low(who) === low(staff));
const BIZ_NAME = { service: 'Bike Surgeon', pharma: 'Bike Pharma', motolab: 'The Moto Lab' };
const PAY = { cash: 'Cash', upi: 'UPI', card: 'Card', split: 'Split', free: 'Free', credit: 'Dealer credit' };
const memo = (S, k, f) => { if (!S.memo.has(k)) S.memo.set(k, f()); return S.memo.get(k); };
const byYmd = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const pad2 = n => String(n).padStart(2, '0');
const pctOf = (a, b) => (b > 0 ? `${B.nf(a / b * 100, 1)}%` : '-');

/* ============================== a report is a list of blocks (made into a PDF further down) ============================== */
// a cell: text, or { v: text, s: a small second line, b: bold }; a column: [label, 1 for a number (right, never wrapped)]
const tbl = (cols, rows, foot, none = 'Nothing in these dates.', grey) => ({ t: 'tbl', cols, rows, foot: rows.length ? foot || null : null, none, grey });
const kp = list => ({ t: 'kp', list });
const sec = (title, block, note) => [{ t: 'h', text: title }, ...(Array.isArray(block) ? block : [block]), ...(note ? [{ t: 'note', text: note }] : [])];
const sum = (list, f) => R2(list.reduce((a, x) => a + (Number(f(x)) || 0), 0));
const payOf = x => (x.payment_method === 'split'
  ? { v: 'Split', s: ['cash', 'upi', 'card'].filter(k => x['split_' + k] > 0).map(k => PAY[k] + ' ' + ind(x['split_' + k])).join(' · ') } : PAY[x.payment_method] || x.payment_method || '');
const bizOf = x => (x.source === 'motolab' ? 'The Moto Lab' : x.invoice_type === 'service' ? 'Bike Surgeon' : 'Bike Pharma');
const billSort = (a, b) => byYmd(ymd(a.date), ymd(b.date)) || byYmd(a.source || '', b.source || '') || (a.invoice_id - b.invoice_id);
async function advSafe(me, R) { try { return await ctr.advances(me, { from: R.from, to: R.to }); } catch (e) { return { err: e.message }; } }
// Sam 7 Dec: the money of these dates, each rupee once on the day it came (as the Sales report shows it)
async function moneySafe(D, R) { try { return await ctr.moneyIn(D, R.from, R.to, R.staff || ''); } catch (e) { console.error('report money:', e.message); return null; } }
const moneyRows = MI => { const M = MI.money, g = (l, o, neg) => [l, ...['cash', 'upi', 'card', 'bank', 'total'].map(k => (neg && o[k] ? '−' : '') + rs(o[k]))];
  return [g('Paid bills: money taken at the bill', M.bills), g(`Advances taken (${MI.taken})`, M.adv), ...(M.dealer.total ? [g('Received from dealers', M.dealer)] : []),
    ...(M.back.total ? [g(`Given back to customers (${MI.given})`, M.back, 1)] : [])]; };
const MONEY_NOTE = 'Each rupee once, on the day it came: an advance counts on the day it was taken; when its bill is paid, only the rest counts that day. Sales show each paid bill in full.';
const prodMap = S => memo(S, 'rp:prod', () => new Map((S.T.bs.cms_products || []).map(p => [B.iv(p.id), { brand: String(p.brand ?? '').trim(), part: String(p.serial_no ?? '').trim() }])));
const typeRows = T => ['regular', 'mechanic', 'wholesale', 'credit'].map(k => [{ v: T[k].label, s: T[k].note }, T[k].bills, rs(T[k].cash), rs(T[k].upi), rs(T[k].card), rs(T[k].total)]);

/* ---- 1 Sales report ---- */
// Sam 8 Dec 10:41 PM IST: the PDF shows everything the screen does: which advance (bill or order, mode, who took it), the split bills
// with each mode's amount, parts and labour of every business (The Moto Lab's fitting is its labour) and the labour done.
// The payment methods of a list of paid bills: the bills by the bill's way of paying; Cash / UPI / Card = the money in each mode
// (a split bill in its parts, an advance in its own mode)
function payTbl(L, note) {
  const M = new Map();
  for (const x of L) {
    const k = String(x.payment_method || 'cash');
    if (!M.has(k)) M.set(k, { n: 0, amt: 0, cash: 0, upi: 0, card: 0 });
    const o = M.get(k); o.n++; o.amt += x.amount; o.cash += x.split_cash || 0; o.upi += x.split_upi || 0; o.card += x.split_card || 0;
  }
  const keys = [...['cash', 'upi', 'card', 'split'].filter(k => M.has(k)), ...[...M.keys()].filter(k => !['cash', 'upi', 'card', 'split'].includes(k))], tot = sum(L, x => x.amount);
  return sec(note[0], tbl([['Paid by'], ['Bills', 1], ['Amount', 1], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Share', 1]],
    keys.map(k => { const o = M.get(k); return [PAY[k] || k, o.n, rs(o.amt), rs(o.cash), rs(o.upi), rs(o.card), pctOf(o.amt, tot)]; }),
    ['Total', L.length, rs(tot), rs(sum(L, x => x.split_cash)), rs(sum(L, x => x.split_upi)), rs(sum(L, x => x.split_card)), ''], 'No paid bill in these dates.'), note[1]);
}
// the split bills, each with its amount in every mode
function splitTbl(L, biz) {
  const sp = L.filter(x => x.payment_method === 'split');
  return sec(`Split payments (${sp.length} bill${sp.length === 1 ? '' : 's'})`, tbl([['Invoice'], ['Date'], ['Customer'], ...(biz ? [['Business']] : []), ['Cash', 1], ['UPI', 1], ['Card', 1], ['Bill', 1]],
    sp.map(x => [x.invoice_no, x.date, x.customer_name, ...(biz ? [bizOf(x)] : []), rs(x.split_cash), rs(x.split_upi), rs(x.split_card),
      { v: rs(x.amount), s: x.advance_amount > 0 ? `incl. advance ${ind(x.advance_amount)} ${PAY[String(x.advance_method).toLowerCase()] || x.advance_method || ''}` : '' }]),
    ['Total', '', '', ...(biz ? [''] : []), rs(sum(sp, x => x.split_cash)), rs(sum(sp, x => x.split_upi)), rs(sum(sp, x => x.split_card)), rs(sum(sp, x => x.amount))], 'No split bill in these dates.'),
  'Cash + UPI + Card of each bill = the bill. An advance counts in the mode it was paid in.');
}
// every advance receipt of these dates (the Advance register's rows): which bill or order, the mode, who took it
function advTbl(L, biz) {
  const net = R2(L.filter(r => !r.void).reduce((a, r) => a + (r.kind === 'ret' ? -1 : 1) * (Number(r.amount) || 0), 0));
  return tbl([['Date'], ...(biz ? [['Business']] : []), ['Kind'], ['Bill / order'], ['Customer'], ['Item / note'], ['Mode'], ['Amount', 1], ['Taken by']],
    L.map(r => [{ v: dmy(r.day), s: String(r.at || '').slice(11, 16) }, ...(biz ? [ADV_BIZ[r.biz] || r.biz] : []), ADV_KIND[r.kind] || r.kind, r.ref, r.cust,
      r.void ? `Removed by ${r.void.by}: ${r.void.why}` : r.item || r.note || '', PAY[r.mode] || r.mode, (r.kind === 'ret' ? '−' : '') + rs(r.amount), r.by]),
    ['Net', ...(biz ? [''] : []), '', '', '', '', '', rs(net), ''], 'No advance in these dates.', L.map(r => !!r.void));
}
// the labour lines of these paid bills by the work: how many times, how many free, the amount (the line prices on the bill)
function labTbl(S, L, calcOf, title, none) {
  const by = new Map();
  for (const x of L) {
    const c = calcOf(x.invoice_id); if (!c) continue;
    for (const l of c.labour || []) {
      const name = String(l.name ?? '').trim() || '(no name)', k = low(name);
      if (!by.has(k)) by.set(k, { name, n: 0, free: 0, amt: 0, bills: new Set() });
      const o = by.get(k); o.n++; o.amt += Number(l.price) || 0; if (l.free) o.free++; o.bills.add(x.invoice_id);
    }
  }
  const W = [...by.values()].sort((a, b) => b.amt - a.amt || b.n - a.n);
  return tbl([['#', 1], ['Work'], ['Bills', 1], ['Times', 1], ['Free', 1], ['Amount', 1]], W.map((o, i) => [i + 1, o.name, o.bills.size, o.n, o.free || '', rs(o.amt)]),
    ['Total', '', '', sum(W, o => o.n), sum(W, o => o.free) || '', rs(sum(W, o => o.amt))], none);
}
const plRow = (name, L, disc) => [name, L.length, rs(sum(L, x => x.parts_amount)), rs(sum(L, x => x.labour_amount)), rs(sum(L, disc)), rs(sum(L, x => x.round_off || 0)), rs(sum(L, x => x.amount))];
const PL_COLS = [['Business'], ['Bills', 1], ['Parts', 1], ['Labour', 1], ['Discount', 1], ['Round-off', 1], ['Total', 1]];
const PL_NOTE = 'Parts and Labour are after the bill’s discount (special discount, coupon, old credits); Total = the bill amount after round-off. The Moto Lab’s fitting charges are its labour.';
const billCell = x => ({ v: x.invoice_no, s: x.job_card_id ? `JC #${x.job_card_id}${x.vehicle_number ? ' · ' + x.vehicle_number : ''}` : '' });
async function rSales(S, q, me, R) {
  const D = B.sales(S, R.from, R.to, R.staff), Cm = D.combined, ml = D.motolab && D.motolab.success ? D.motolab : null, A = await advSafe(me, R), MI = await moneySafe(D, R), out = [];
  const bsB = D.daily_breakdown, mlB = ml ? ml.invoices : [], all = [...bsB, ...mlB].sort(billSort);
  const svcB = bsB.filter(x => x.invoice_type === 'service'), bpB = bsB.filter(x => x.invoice_type !== 'service');
  out.push(kp([['Total sales', rs(Cm.total), `${Cm.bills} bills paid`], ['Cash', rs(Cm.cash)], ['UPI', rs(Cm.upi)], ['Card', rs(Cm.card)],
    ['Parts', rs(sum(all, x => x.parts_amount)), 'after discounts, all businesses'], ['Labour', rs(sum(all, x => x.labour_amount)), 'service labour + Moto Lab fitting'],
    MI ? ['Money received', rs(MI.money.total.total), `Bills, advances taken, dealers · cash ${ind(MI.money.total.cash)}`] : ['Money in', rs(Cm.money_in), 'Paid bills + advances on open bills + dealer credit received'],
    ['Not paid yet', rs(Cm.pending_value), `${Cm.pending_count} bills`]]));
  if (MI) out.push(...sec('Money received (on the day it came)', tbl([['From'], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Bank', 1], ['Total', 1]], moneyRows(MI),
    ['Total money received', ...['cash', 'upi', 'card', 'bank', 'total'].map(k => rs(MI.money.total[k]))]), MONEY_NOTE));
  out.push(...sec('By business', tbl([['Business'], ['Bills', 1], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Total', 1]],
    Cm.businesses.map(b => [{ v: b.name, s: b.note + (b.ok ? '' : ' (not read)') }, b.bills, rs(b.cash), rs(b.upi), rs(b.card), rs(b.total)]),
    ['Total', Cm.bills, rs(Cm.cash), rs(Cm.upi), rs(Cm.card), rs(Cm.total)])));
  const plL = [svcB, bpB, ...(ml ? [mlB] : [])], dOf = x => (x.source === 'motolab' ? x.special_discount : x.discount_amount);
  out.push(...sec('Parts and labour (paid bills)', tbl(PL_COLS, [plRow('Bike Surgeon (service)', svcB, dOf), plRow('Bike Pharma (counter)', bpB, dOf), ...(ml ? [plRow('The Moto Lab', mlB, dOf)] : [])],
    ['Total', sum(plL, L => L.length), rs(sum(all, x => x.parts_amount)), rs(sum(all, x => x.labour_amount)), rs(sum(all, dOf)), rs(sum(all, x => x.round_off || 0)), rs(sum(all, x => x.amount))]),
  PL_NOTE + (D.summary && D.summary.free_service_count ? ` Free services: ${D.summary.free_service_count} (labour saved ${rs(D.summary.free_service_saved)}).` : '')));
  out.push(...sec('Bike Pharma by customer type', tbl([['Customer type'], ['Bills', 1], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Total', 1]], typeRows(D.pharma.types),
    ['Total', D.pharma.total_bills, '', '', '', rs(D.pharma.total_sales)]), 'Dealer credit bills are sales on the bill day; their money comes later (dealer credit received).'));
  out.push(...payTbl(all, ['Payment methods (all businesses)', 'Bills: by the way the bill was paid. Cash / UPI / Card: the money in each mode (a split bill in its parts, an advance in the mode it was paid in).']));
  out.push(...splitTbl(all, true));
  const SW = D.staff_wise_combined || D.staff_wise;
  out.push(...sec('Staff-wise collection', tbl([['Staff'], ['Where'], ['Bills', 1], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Total', 1]],
    SW.map(w => [w.name, w.where || 'Bike Surgeon', w.bills, rs(w.cash), rs(w.upi), rs(w.card), rs(w.total)]))));
  out.push(...sec('Top brands (Bike Surgeon + Bike Pharma parts)', tbl([['Brand'], ['Bills', 1], ['Sales', 1], ['Share', 1]],
    D.brands.details.map(b => [b.brand, b.invoices, rs(b.sales), `${b.percentage}%`]))));
  const pa = Cm.pending_advance_by_mode || {}, paTxt = (Cm.pending_advance || 0) > 0 ? ` Advance on bills of these dates not paid yet: ${rs(Cm.pending_advance)} (Cash ${ind(pa.cash)} · UPI ${ind(pa.upi)} · Card ${ind(pa.card)}); it counts in sales when the bill is paid.` : '';
  if (A && A.totals) {
    out.push(...sec('Customer advances (on the day the money came)', kp([['Advance received', rs(A.totals.in.total), `Cash ${ind(A.totals.in.cash)} · UPI ${ind(A.totals.in.upi)}`],
      ['Given back', rs(A.totals.out.total), `Cash ${ind(A.totals.out.cash)} · UPI ${ind(A.totals.out.upi)}`],
      ['Net advance', rs(A.totals.net), `Bike Pharma ${ind(A.totals.biz.bp || 0)} · Bike Surgeon ${ind(A.totals.biz.bs || 0)} · Moto Lab ${ind(A.totals.biz.ml || 0)}`],
      ['Held for open orders', rs(A.held.amount), `${A.held.count} waiting`]]),
    'Bill advances, Bike Pharma pre-orders and The Moto Lab customer orders. A paid bill shows in sales with its advance, as before.' + paTxt));
    out.push(...sec(`Every advance in these dates (${A.rows.length})`, advTbl(A.rows, true), 'On the day the money came, by its mode. A removed advance is grey and not counted.' + (A.note ? ' ' + A.note : '')));
  } else if (paTxt) out.push({ t: 'note', text: paTxt.trim() });
  const adv = bsB.filter(x => x.advance_amount > 0).sort(billSort);
  out.push(...sec('Advances on the paid bills', tbl([['Invoice'], ['Date'], ['Customer'], ['Advance', 1], ['Mode'], ['Bill', 1], ['Paid at the bill', 1]],
    adv.map(x => [x.invoice_no, x.date, x.customer_name, rs(x.advance_amount), PAY[String(x.advance_method).toLowerCase()] || x.advance_method, rs(x.amount), rs(Math.max(0, x.amount - x.advance_amount))]),
    ['Total', '', '', rs(sum(adv, x => x.advance_amount)), '', rs(sum(adv, x => x.amount)), ''], 'No paid bill in these dates had an advance.')));
  const cpl = R2(sum(svcB, x => Math.max(0, (x.labour_gross || 0) - x.labour_amount)));
  out.push(...sec('Labour done (Bike Surgeon service bills)', labTbl(S, svcB, id => S.bs.get(id), '', 'No paid service bill in these dates.'),
    'The labour lines of the paid service bills, at their price on the bill (free service = 0).' + (cpl > 0 ? ` A coupon took ${rs(cpl)} off the labour of these bills (Labour above is after it).` : '')));
  if (ml) out.push(...sec('Fitting charges (The Moto Lab)', labTbl(S, mlB, id => S.ml.get(id), '', 'No fitting charge in these dates.')));
  out.push(...sec(`Invoice-wise (${all.length} bills)`, tbl([['#', 1], ['Invoice'], ['Date'], ['Customer'], ['Business'], ['Payment'], ['Collected by'], ['Parts', 1], ['Labour', 1], ['Amount', 1]],
    all.map((x, i) => [i + 1, billCell(x), x.date, x.customer_name, bizOf(x), payOf(x), x.collected_by_name, rs(x.parts_amount), rs(x.labour_amount), rs(x.amount)]),
    ['', 'Total', '', '', '', '', '', rs(sum(all, x => x.parts_amount)), rs(sum(all, x => x.labour_amount)), rs(sum(all, x => x.amount))])));
  return { blocks: out };
}

/* ---- 2 Bike Pharma outgoing parts ---- */
function rOutgoing(S, q, me, R) {
  const D = B.sales(S, R.from, R.to, R.staff), T = D.pharma.types, out = [];
  const rows = B.billRows(S, R.from, R.to, false).filter(x => x.biz === 'pharma' && staffOk(x.staff, R.staff)).sort((a, b) => byYmd(ymd(a.date), ymd(b.date)) || a.id - b.id);
  const paid = rows.filter(x => x.paid), cr = rows.filter(x => x.credit);
  const tl = x => { const t = String(x.calc.invoice.type ?? '').trim().toUpperCase(); return t === 'M' || t === 'W' ? t : 'U'; };
  out.push(kp([['Parts sold', rs(D.pharma.total_sales), `${D.pharma.total_bills} bills`], ['Paid at the counter', rs(D.pharma.collected.total), `${D.pharma.collected.bills} bills`],
    ['On dealer credit', rs(T.credit.total), `${T.credit.bills} bills`], ['Credit received on these bills', rs(D.pharma.credit_received_on_these_bills)]]));
  out.push(...sec('By customer type', tbl([['Customer type'], ['Bills', 1], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Total', 1]], typeRows(T),
    ['Total', D.pharma.total_bills, '', '', '', rs(D.pharma.total_sales)])));
  out.push(...sec(`Paid bills (${paid.length})`, tbl([['#', 1], ['Invoice'], ['Type'], ['Date'], ['Customer'], ['Mobile'], ['Payment'], ['Collected by'], ['Amount', 1]],
    paid.map((x, i) => [i + 1, x.invoice_no, tl(x), x.date, x.customer || 'Walk-in Customer', x.phone, PAY[x.mode] || x.mode, x.staff, rs(x.net)]),
    ['', 'Total', '', '', '', '', '', '', rs(sum(paid, x => x.net))]), 'Type: U regular customer, M mechanic, W wholesale.'));
  out.push(...sec(`Dealer credit bills (${cr.length})`, tbl([['Invoice'], ['Date'], ['Dealer'], ['Pay by'], ['Amount', 1], ['Received', 1], ['Balance', 1]],
    cr.map(x => [x.invoice_no, x.date, x.dealer ? x.dealer.shop_name : x.customer, dmy(x.credit_due), rs(x.net), rs(x.credit_paid), rs(x.credit_balance)]),
    ['Total', '', '', '', rs(sum(cr, x => x.net)), rs(sum(cr, x => x.credit_paid)), rs(sum(cr, x => x.credit_balance))], 'No dealer credit bill in these dates.')));
  return { blocks: out };
}

/* ---- 3 Manager spares (the parts of the bills: who made the bill, which brand) ---- */
function rSpares(S, q, me, R) {
  const P = prodMap(S), out = [];
  const bills = B.billRows(S, R.from, R.to, false).filter(x => x.paid && x.calc.parts.length && staffOk(x.staff, R.staff)).sort((a, b) => byYmd(ymd(a.date), ymd(b.date)) || a.id - b.id);
  const by = new Map(), br = new Map(); let qty = 0, amt = 0, lines = 0;
  for (const x of bills) {
    const c = x.calc, who = String(c.invoice.created_by_name ?? '').trim() || '(not recorded)';
    if (!by.has(low(who))) by.set(low(who), { name: who, bills: 0, lines: 0, qty: 0, amt: 0 });
    const w = by.get(low(who)); w.bills++; w.lines += c.parts.length; w.qty += c.parts_sum.qty; w.amt += c.parts_sum.total;
    for (const p of c.parts) {
      const b = (P.get(p.product_id) || {}).brand || '(no brand)';
      if (!br.has(low(b))) br.set(low(b), { brand: b, lines: 0, qty: 0, amt: 0 });
      const o = br.get(low(b)); o.lines++; o.qty += p.qty; o.amt += p.total;
    }
    qty += c.parts_sum.qty; amt += c.parts_sum.total; lines += c.parts.length;
  }
  const W = [...by.values()].sort((a, b) => b.amt - a.amt), BR = [...br.values()].sort((a, b) => b.amt - a.amt);
  out.push(kp([['Parts amount', rs(amt), `${bills.length} paid bills with parts`], ['Parts sold', ind(qty, 0), `${lines} lines`]]));
  out.push(...sec('By who made the bill', tbl([['Made by'], ['Bills', 1], ['Lines', 1], ['Qty', 1], ['Parts amount', 1]], W.map(w => [w.name, w.bills, w.lines, w.qty, rs(w.amt)]),
    ['Total', bills.length, lines, qty, rs(amt)])));
  out.push(...sec('By brand', tbl([['Brand'], ['Lines', 1], ['Qty', 1], ['Amount', 1], ['Share', 1]], BR.map(b => [b.brand, b.lines, b.qty, rs(b.amt), pctOf(b.amt, amt)]), ['Total', lines, qty, rs(amt), ''])));
  out.push(...sec(`Bills (${bills.length})`, tbl([['Invoice'], ['Date'], ['Customer'], ['Made by'], ['Type'], ['Parts sold', 1], ['Parts amount', 1]],
    bills.map(x => [x.invoice_no, x.date, x.customer || (x.calc.kind === 'service' ? 'Customer' : 'Walk-in Customer'), String(x.calc.invoice.created_by_name ?? '').trim(),
      x.calc.kind === 'service' ? 'Service' : 'Counter', x.calc.parts_sum.qty, rs(x.calc.parts_sum.total)]), ['Total', '', '', '', '', qty, rs(amt)]),
  'Parts amount: the parts lines after their discounts (before a bill discount). Bike Surgeon and Bike Pharma bills.'));
  return { blocks: out };
}

/* ---- 4 Service spares (job card bills: parts and labour) ---- */
function rServiceSpares(S, q, me, R) {
  const D = B.sales(S, R.from, R.to, R.staff), L = D.daily_breakdown.filter(x => x.invoice_type === 'service').sort(billSort);
  return { blocks: [kp([['Service bills', String(L.length)], ['Parts', rs(sum(L, x => x.parts_amount))], ['Labour', rs(sum(L, x => x.labour_amount))], ['Total', rs(sum(L, x => x.amount))]]),
    ...sec(`Bills (${L.length})`, tbl([['#', 1], ['Invoice'], ['Job card'], ['Date'], ['Customer'], ['Vehicle'], ['Payment'], ['Collected by'], ['Parts', 1], ['Labour', 1], ['Total', 1]],
      L.map((x, i) => [i + 1, x.invoice_no, x.job_card_id || '', x.date, x.customer_name, String(x.vehicle_number || '').toUpperCase(), payOf(x), x.collected_by_name,
        rs(x.parts_amount), rs(x.labour_amount), rs(x.amount)]),
      ['', 'Total', '', '', '', '', '', '', rs(sum(L, x => x.parts_amount)), rs(sum(L, x => x.labour_amount)), rs(sum(L, x => x.amount))]),
    'Parts and Labour are after the bill discounts and the round off, like the Sales report.')] };
}

/* ---- 5 Reconciliation statement ---- */
const tm = at => { const m = /(\d{1,2}:\d{2}\s*[AP]M)/i.exec(String(at || '')); return m ? m[1].toUpperCase() : ''; };
async function rRecon(S, q, me, R) {
  const D = B.sales(S, R.from, R.to, R.staff), Cm = D.combined, ml = D.motolab && D.motolab.success ? D.motolab.invoices : [], out = [];
  const all = [...D.daily_breakdown, ...ml].sort((a, b) => byYmd(ymd(a.date), ymd(b.date)) || byYmd(tm(a.collected_at), tm(b.collected_at)) || billSort(a, b));
  const per = new Map();
  for (const x of all) { const k = bizOf(x); if (!per.has(k)) per.set(k, { n: 0, cash: 0, upi: 0, card: 0, total: 0 }); const o = per.get(k); o.n++; o.cash += x.split_cash; o.upi += x.split_upi; o.card += x.split_card; o.total += x.amount; }
  out.push(kp([['Bills paid', String(all.length)], ['Cash', rs(Cm.cash)], ['UPI', rs(Cm.upi)], ['Card', rs(Cm.card)], ['Total', rs(Cm.total)]]));
  out.push(...sec('By business', tbl([['Business'], ['Bills', 1], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Total', 1]],
    [...per.entries()].map(([k, o]) => [k, o.n, rs(o.cash), rs(o.upi), rs(o.card), rs(o.total)]), ['Total', all.length, rs(Cm.cash), rs(Cm.upi), rs(Cm.card), rs(Cm.total)])));
  const MI = await moneySafe(D, R);
  if (MI) out.push(...sec('Money in (on the day it came)', tbl([['From'], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Bank', 1], ['Total', 1]], moneyRows(MI),
    ['Total money received', ...['cash', 'upi', 'card', 'bank', 'total'].map(k => rs(MI.money.total[k]))]), 'The same money received as the Sales report. ' + MONEY_NOTE));
  else {
    const PA = D.reconcile.pending_advance_by_mode, DC = D.dealer_credit.received;
    const mi = [['Paid bills', Cm.cash, Cm.upi, Cm.card, 0, Cm.total], ['Advances on bills not paid yet', PA.cash, PA.upi, PA.card, 0, D.reconcile.pending_advance],
      ['Dealer credit received', DC.cash, DC.upi, DC.card, DC.bank, DC.total]];
    out.push(...sec('Money in', tbl([['From'], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Bank', 1], ['Total', 1]], mi.map(([l, ...v]) => [l, ...v.map(rs)]),
      ['Total', ...[1, 2, 3, 4, 5].map(i => rs(sum(mi, r => r[i])))]), 'The advances could not be read: paid bills and the advance on open bills of these dates.'));
  }
  const A = await advSafe(me, R);
  if (A && A.rows) {
    const po = A.rows.filter(r => !r.void && (r.kind === 'po' || (r.kind === 'ret' && /^(PO|MA)-/.test(r.ref))));
    const by = m => sum(po.filter(r => r.mode === m), r => r.amount);
    out.push(...sec('Pre-order advances (Bike Pharma and The Moto Lab)', tbl([['Mode'], ['Amount', 1]], [['Cash', rs(by('cash'))], ['UPI', rs(by('upi'))]], ['Net', rs(sum(po, r => r.amount))]),
      'Already inside Advances taken above (shown alone for the tally). When the order is billed, only the rest of its bill counts that day.'));
  }
  out.push(...sec(`Bills (${all.length})`, tbl([['Invoice'], ['Date'], ['Time'], ['Customer'], ['Business'], ['Method'], ['Advance', 1], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Total', 1]],
    all.map(x => [x.invoice_no, x.date, tm(x.collected_at), x.customer_name, bizOf(x), PAY[x.payment_method] || x.payment_method, x.advance_amount > 0 ? rs(x.advance_amount) : '',
      rs(x.split_cash), rs(x.split_upi), rs(x.split_card), rs(x.amount)]),
    ['Total', '', '', '', '', '', rs(sum(all, x => x.advance_amount)), rs(sum(all, x => x.split_cash)), rs(sum(all, x => x.split_upi)), rs(sum(all, x => x.split_card)), rs(sum(all, x => x.amount))]),
  'Advance: the part of the bill that came before, already inside its Cash / UPI / Card.'));
  return { blocks: out };
}

/* ---- 6 Monthly business report ---- */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const jcDay = j => { const s = String(j.created_at ?? ''); if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10); const d = B.iv(j.dd), m = B.iv(j.mm); let y = B.iv(j.yy); if (y > 0 && y < 100) y += 2000; return d && m && y ? `${y}-${pad2(m)}-${pad2(d)}` : ''; };
const jcDone = j => /^(COMPLETED|DELIVERED|CLOSED)/.test(String(j.status ?? '').trim().toUpperCase());
const jcGone = j => /^CANCEL/.test(String(j.status ?? '').trim().toUpperCase());
function jcHours(j) {                                                 // hours from the mechanic's start to completed, else null
  const st = [j.mechanic_assigned_at, j.initiated_at, j.created_at].map(x => (String(x ?? '').trim() ? B.strtotime(x) : null)).find(x => x != null), en = String(j.completed_at ?? '').trim() ? B.strtotime(j.completed_at) : null;
  if (st == null || en == null || en <= st) return null;
  const h = (en - st) / 3600; return h > 24 * 14 ? null : h;
}
const hrs = h => (h == null ? '-' : `${Math.floor(h)}h ${pad2(Math.round((h - Math.floor(h)) * 60) % 60)}m`);
const avgOf = l => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
const mechNames = S => memo(S, 'rp:mech', () => new Map((S.T.bs.mechanic || []).map(m => [B.iv(m.id), String(m.name ?? '').trim() || String(m.mechanic_name ?? '').trim()])));
function rMonthly(S, q, me, R) {
  const ym = /^\d{4}-\d{2}$/.test(String(q.month || '')) ? String(q.month) : R.to.slice(0, 7), [y, m] = ym.split('-').map(Number);
  const from = `${ym}-01`, to = `${ym}-${pad2(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
  const P = B.pnlApi(S, { range: 'custom', from, to }), D = B.sales(S, from, to, ''), Cm = D.combined, BR = B.brSales(S, from, to), MN = mechNames(S), out = [];
  out.push(kp([['Sales', rs(P.kpi.sales), `${P.kpi.bills} bills`], ['Profit', rs(P.kpi.profit), `Margin ${P.kpi.margin}`], ['Cash', rs(Cm.cash)], ['UPI', rs(Cm.upi)], ['Card', rs(Cm.card)],
    ['Not paid yet', rs(Cm.pending_value), `${Cm.pending_count} bills`]]));
  out.push(...sec('By business', tbl([['Business'], ['Bills', 1], ['Sales', 1], ['Cost', 1], ['Profit', 1], ['Margin', 1]],
    P.business.map(b => [{ v: b.label, b: !!b.total }, b.bills, rs(b.sales), rs(b.cost), rs(b.profit), b.margin])), 'Cost is the purchase price of the parts sold (labour has no cost). Sales include dealer credit bills.'));
  // job cards opened this month, and the service bills paid this month by their job card
  const J = (S.T.bs.job_card || []).filter(j => { const d = jcDay(j); return d >= from && d <= to; }), byJc = new Map((S.T.bs.job_card || []).map(j => [B.iv(j.id), j]));
  const adv = new Map(), mech = new Map(), one = (M, k, name) => { if (!M.has(k)) M.set(k, { name, opened: 0, done: 0, bills: 0, amount: 0, labour: 0, hrs: [] }); return M.get(k); };
  const advOf = j => one(adv, low(j.created_by_name) || '-', String(j.created_by_name ?? '').trim() || '(not recorded)');
  const mechOf = j => { const mid = B.iv(j.mechanic_id); return one(mech, mid, mid > 0 ? MN.get(mid) || `Mechanic #${mid}` : 'Not assigned'); };
  for (const j of J) {
    if (jcGone(j)) continue;
    const a = advOf(j), mo = mechOf(j); a.opened++; mo.opened++;
    if (jcDone(j)) { a.done++; mo.done++; const t = jcHours(j); if (t != null) mo.hrs.push(t); }
  }
  for (const x of D.daily_breakdown.filter(z => z.invoice_type === 'service' && z.job_card_id)) {
    const j = byJc.get(B.iv(x.job_card_id)); if (!j) continue;
    const a = advOf(j), mo = mechOf(j); a.bills++; a.amount += x.amount; mo.bills++; mo.labour += x.labour_amount; mo.amount += x.amount;
  }
  const AV = [...adv.values()].sort((a, b) => b.amount - a.amount || b.opened - a.opened), MC = [...mech.values()].sort((a, b) => b.done - a.done || b.labour - a.labour);
  const topA = AV.find(a => a.name !== '(not recorded)'), topM = MC.find(x => x.name !== 'Not assigned');
  out.push(kp([['Top advisor', topA ? topA.name : '-', topA ? `${rs(topA.amount)} billed · ${topA.opened} job cards` : ''],
    ['Top mechanic', topM ? topM.name : '-', topM ? `${topM.done} jobs done · labour ${ind(topM.labour)}` : ''], ['Job cards opened', String(J.filter(j => !jcGone(j)).length), `${J.filter(jcDone).length} completed`]]));
  out.push(...sec('Advisor performance', tbl([['Advisor'], ['Job cards', 1], ['Completed', 1], ['Bills paid', 1], ['Billed', 1], ['Average bill', 1]],
    AV.map(a => [a.name, a.opened, a.done, a.bills, rs(a.amount), a.bills ? rs(a.amount / a.bills) : '-'])), 'Job cards opened this month; bills: the service bills paid this month, by who opened the job card.'));
  out.push(...sec('Mechanic performance', tbl([['Mechanic'], ['Jobs', 1], ['Completed', 1], ['Bills paid', 1], ['Labour', 1], ['Average time', 1]],
    MC.map(x => [x.name, x.opened, x.done, x.bills, rs(x.labour), hrs(avgOf(x.hrs))])), 'Average time: from the mechanic’s start to completed, of the completed jobs.'));
  const top = [...BR.items].sort((a, b) => b.total - a.total).slice(0, 50);
  out.push(...sec('Top 50 parts by sales (Bike Surgeon + Bike Pharma)', tbl([['#', 1], ['Part no'], ['Part'], ['Brand'], ['Qty', 1], ['Bills', 1], ['Sales', 1]],
    top.map((p, i) => [i + 1, p.part, p.name, p.brand, p.qty, p.bills, rs(p.total / 100)]))));
  return { blocks: out, period: `${MONTHS[m - 1]} ${y}`, sub: '', file: `${MONTHS[m - 1]}-${y}` };
}

/* ---- 7 Advance register ---- */
const ADV_KIND = { bill: 'Bill advance', po: 'Pre-order', ret: 'Given back' }, ADV_BIZ = { bp: 'Bike Pharma', bs: 'Bike Surgeon', ml: 'The Moto Lab' };
async function rAdvances(S, q, me, R) {
  if (me.business === 'ml') throw fail(403, 'Your login is for The Moto Lab: its customer orders are in The Moto Lab panel.');
  const A = await ctr.advances(me, { from: R.from, to: R.to }), T = A.totals, L = A.rows;
  return { blocks: [kp([['Advance received', rs(T.in.total), `Cash ${ind(T.in.cash)} · UPI ${ind(T.in.upi)}`], ['Given back', rs(T.out.total), `Cash ${ind(T.out.cash)} · UPI ${ind(T.out.upi)}`],
    ['Net advance', rs(T.net)], ['Held for open orders', rs(A.held.amount), `${A.held.count} waiting today`]]),
  ...sec('By business', tbl([['Business'], ['Net advance', 1]], ['bp', 'bs', 'ml'].map(k => [ADV_BIZ[k], rs(T.biz[k] || 0)]), ['Total', rs(T.net)])),
  ...sec(`Every receipt (${L.length})`, tbl([['Date'], ['Time'], ['Business'], ['Kind'], ['Bill / order'], ['Customer'], ['Mobile'], ['Item'], ['Mode'], ['Amount', 1], ['Taken by'], ['Note']],
    L.map(r => [dmy(r.day), String(r.at || '').slice(11, 16), ADV_BIZ[r.biz] || r.biz, ADV_KIND[r.kind] || r.kind, r.ref, r.cust, r.phone, r.item, PAY[r.mode] || r.mode,
      rs(r.amount), r.by, r.void ? `Removed by ${r.void.by} (${r.void.at}): ${r.void.why}` : r.note]),
    ['Net', '', '', '', '', '', '', '', '', rs(T.net), '', ''], 'No advance in these dates.', L.map(r => !!r.void)),
  `On the day the money came, by its mode. A removed advance is grey and not counted.${A.note ? ' ' + A.note : ''}`)] };
}

/* ---- 8 Staff report ---- */
function rStaff(S, q, me, R) {
  const D = B.sales(S, R.from, R.to, R.staff), SW = D.staff_wise_combined || D.staff_wise, P = prodMap(S), out = [];
  const addBy = memo(S, 'rp:addby', () => new Map((S.T.bs.invoice_items || []).map(r => [B.iv(r.id), String(r.added_by_name ?? '').trim()])));
  const by = new Map(), brands = new Map(), list = [];
  for (const x of B.billRows(S, R.from, R.to, false).filter(z => z.paid)) for (const p of x.calc.parts) {
    const who = addBy.get(p.item_id) || '(not recorded)';
    if (R.staff && !staffOk(who === '(not recorded)' ? '' : who, R.staff)) continue;
    if (!by.has(low(who))) by.set(low(who), { name: who, lines: 0, qty: 0, amt: 0, bills: new Set() });
    const w = by.get(low(who)); w.lines++; w.qty += p.qty; w.amt += p.total; w.bills.add(x.id);
    const pr = P.get(p.product_id) || {}, b = pr.brand || '(no brand)';
    if (!brands.has(low(b))) brands.set(low(b), { brand: b, qty: 0, amt: 0 });
    const o = brands.get(low(b)); o.qty += p.qty; o.amt += p.total;
    if (R.staff) list.push({ no: x.invoice_no, date: x.date, part: p.part_no || pr.part || '', name: p.name, brand: pr.brand || '', qty: p.qty, amt: p.total });
  }
  const W = [...by.values()].sort((a, b) => b.amt - a.amt), BR = [...brands.values()].sort((a, b) => b.amt - a.amt), tot = sum(W, w => w.amt);
  out.push(...sec('Bills collected', tbl([['Staff'], ['Where'], ['Bills', 1], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Total', 1]],
    SW.map(w => [w.name, w.where || 'Bike Surgeon', w.bills, rs(w.cash), rs(w.upi), rs(w.card), rs(w.total)]), null, 'No paid bill in these dates.'),
  'The paid bills by who collected them (all three businesses).'));
  out.push(...sec('Parts added to the bills', tbl([['Added by'], ['Bills', 1], ['Lines', 1], ['Qty', 1], ['Amount', 1]], W.map(w => [w.name, w.bills.size, w.lines, w.qty, rs(w.amt)]),
    ['Total', '', sum(W, w => w.lines), sum(W, w => w.qty), rs(tot)]), 'Bike Surgeon and Bike Pharma paid bills: who put each part on the bill, the part’s amount after its discount.'));
  out.push(...sec(R.staff ? 'Brands of these parts' : 'Brands of all these parts (top 30)', tbl([['Brand'], ['Qty', 1], ['Amount', 1], ['Share', 1]],
    BR.slice(0, R.staff ? 1000 : 30).map(b => [b.brand, b.qty, rs(b.amt), pctOf(b.amt, tot)]))));
  if (R.staff) {
    list.sort((a, b) => byYmd(ymd(a.date), ymd(b.date)) || byYmd(a.no, b.no));
    out.push(...sec(`Every part (${list.length})`, tbl([['Invoice'], ['Date'], ['Part no'], ['Part'], ['Brand'], ['Qty', 1], ['Amount', 1]],
      list.map(l => [l.no, l.date, l.part, l.name, l.brand, l.qty, rs(l.amt)]), ['Total', '', '', '', '', sum(list, l => l.qty), rs(sum(list, l => l.amt))])));
  } else out.push({ t: 'note', text: 'Pick one staff name on the Sales report (Staff) to list every part that staff added.' });
  return { blocks: out };
}

/* ---- 9 Mechanic report ---- */
// Sam 8 Dec 10:41 PM IST: the old Mechanics page's report (each mechanic's job cards: who did what) for the owner, the accountant and
// Sameer's portal, as "Mechanics report today" and "Mechanics reports" (any dates). A job counts on the day the mechanic was put on it
// (the job card's day when that time was not saved); cancelled job cards are left out.
const jST = j => { const u = String(j.status ?? '').trim().toUpperCase().replace(/\s+/g, '_');
  return /^(COMPLETED|DELIVERED|CLOSED)/.test(u) ? 'Completed' : u === 'ONGOING' || u === 'WORK_IN_PROGRESS' ? 'Ongoing' : u === 'STREAM_STOPPED' ? 'Paused' : u === 'NOT_APPROVED' ? 'Not approved' : 'Pending'; };
const istOf = s => { const t = String(s ?? '').trim() ? B.strtotime(s) : null; return t == null ? null : new Date((t + 19800) * 1000); };
function when(s, day) {
  const d = istOf(s); if (!d) return '';
  const H = d.getUTCHours(), hm = `${pad2(((H + 11) % 12) + 1)}:${pad2(d.getUTCMinutes())} ${H < 12 ? 'AM' : 'PM'}`;
  return day ? `${pad2(d.getUTCDate())}-${pad2(d.getUTCMonth() + 1)} ${hm}` : hm;
}
const asgDay = j => { const d = istOf(j.mechanic_assigned_at); return d ? `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}` : jcDay(j); };
// a job card's bill (its paid one first, else the newest)
const jcBill = S => memo(S, 'rp:jcbill', () => {
  const M = new Map();
  for (const c of S.bs.values()) { const k = B.iv(c.job_card_id); if (!(k > 0)) continue; const o = M.get(k); if (!o || (c.paid && !o.paid) || (c.paid === o.paid && c.id > o.id)) M.set(k, c); }
  return M;
});
const bayNames = S => memo(S, 'rp:bay', () => new Map((S.T.bs.bay || []).map(b => [B.iv(b.id), String(b.name ?? '').trim()])));
// the bill's labour lines under the service type: each work once, not the service type again
function workOf(c, svc) {
  if (!c) return '';
  const seen = new Set([svc.toLowerCase()]), out = [];
  for (const l of c.labour || []) { const n = String(l.name ?? '').trim(), k = n.toLowerCase(); if (n && !seen.has(k)) { seen.add(k); out.push(n); } }
  return out.join(', ');
}
function mechData(S, R) {
  const MN = mechNames(S), BN = bayNames(S), JB = jcBill(S), many = R.from !== R.to, by = new Map();
  const t0 = B.strtotime(R.to + ' 23:59:59'), wk = t0 == null ? null : t0 - 7 * 86400;
  let na = 0;
  for (const j of S.T.bs.job_card || []) {
    if (jcGone(j)) continue;
    const mid = B.iv(j.mechanic_id);
    if (!(mid > 0)) { const d = jcDay(j); if (d >= R.from && d <= R.to && !jcDone(j)) na++; continue; }
    const d = asgDay(j); if (!(d >= R.from && d <= R.to)) continue;
    if (!by.has(mid)) by.set(mid, { id: mid, name: MN.get(mid) || `Mechanic #${mid}`, jobs: [], done: 0, ongoing: 0, paused: 0, pending: 0, h: [], wk: 0 });
    const o = by.get(mid), st = jST(j), c = JB.get(B.iv(j.id)), h = st === 'Completed' ? jcHours(j) : null, svc = String(j.service_type ?? '').trim();
    o.jobs.push({ jc: B.iv(j.id), veh: String(j.vehicle_number ?? '').trim().toUpperCase(), model: [j.make, j.model].map(x => String(x ?? '').trim()).filter(Boolean).join(' '),
      cust: String(j.name ?? '').trim(), svc, work: workOf(c, svc),
      bill: c ? c.invoice_no : '', bay: BN.get(B.iv(j.bay_id)) || '', asg: when(j.mechanic_assigned_at || j.initiated_at, many), st,
      done: st === 'Completed' ? when(j.completed_at, many) : '', time: h == null ? '' : hrs(h), at: B.strtotime(j.mechanic_assigned_at) || B.strtotime(j.created_at) || 0 });
    if (st === 'Completed') { o.done++; if (h != null) { o.h.push(h); const en = B.strtotime(j.completed_at); if (wk != null && en != null && en > wk && en <= t0) o.wk += h; } }
    else if (st === 'Ongoing') o.ongoing++; else if (st === 'Paused') o.paused++; else o.pending++;
  }
  const L = [...by.values()].sort((a, b) => b.done - a.done || b.jobs.length - a.jobs.length || a.name.localeCompare(b.name));
  for (const o of L) o.jobs.sort((a, b) => a.at - b.at || a.jc - b.jc);
  const tot = k => L.reduce((a, o) => a + o[k], 0);
  return { from: R.from, to: R.to, text: R.text, mechs: L.map(({ h, wk, ...o }) => ({ ...o, avg: hrs(avgOf(h)), wkh: wk ? hrs(wk) : '-' })),
    jobs: L.reduce((a, o) => a + o.jobs.length, 0), done: tot('done'), ongoing: tot('ongoing'), paused: tot('paused'), pending: tot('pending'), na, built: S.builtAt || '' };
}
const MECH_NOTE = 'A job counts on the day the mechanic was put on it. Last 7 days: the hours of the jobs completed in the 7 days up to the end date. Average time: from the mechanic’s start to completed.';
function rMechanics(S, q, me, R) {
  const M = mechData(S, R), out = [];
  out.push(kp([['Mechanics with jobs', String(M.mechs.length)], ['Jobs', String(M.jobs), M.na ? `${M.na} job card${M.na === 1 ? '' : 's'} not assigned yet` : ''],
    ['Completed', String(M.done), M.jobs ? pctOf(M.done, M.jobs) + ' of the jobs' : ''], ['Ongoing', String(M.ongoing)], ['Paused / pending', String(M.paused + M.pending)]]));
  out.push(...sec('Ranking', tbl([['#', 1], ['Mechanic'], ['Jobs', 1], ['Completed', 1], ['Ongoing', 1], ['Paused / pending', 1], ['Done', 1], ['Last 7 days', 1], ['Average time', 1]],
    M.mechs.map((o, i) => [i + 1, o.name, o.jobs.length, o.done, o.ongoing, o.paused + o.pending, pctOf(o.done, o.jobs.length), o.wkh, o.avg]), null, 'No job was given to a mechanic in these dates.'), MECH_NOTE));
  for (const o of M.mechs) {
    const rest = o.paused + o.pending;
    out.push(...sec(`${o.name} · ${o.jobs.length} job${o.jobs.length === 1 ? '' : 's'} · ${o.done} completed · ${o.ongoing} ongoing${rest ? ` · ${rest} paused / pending` : ''}`,
      tbl([['#', 1], ['Job card'], ['Vehicle'], ['Customer'], ['Service / work done'], ['Bay'], ['Assigned'], ['Status'], ['Time', 1]],
        o.jobs.map((x, i) => [i + 1, { v: '#' + x.jc, s: x.bill }, { v: x.veh || '-', s: x.model }, x.cust || '-', { v: x.svc || '-', s: x.work }, x.bay || '-', x.asg || '-',
          { v: x.st, s: x.done ? 'at ' + x.done : '' }, x.time || '-']))));
  }
  return { blocks: out };
}
// the same for the pages (the owner's and the accountant's Reports, Sameer's portal through the Service floor)
async function mechJson(q) {
  q = q || {};
  const S = await B.snapshot(), r = B.dateRange(q, S.today);
  return { range: { key: r.key, label: r.label, from: r.from, to: r.to, text: r.text }, ...mechData(S, { from: r.from, to: r.to, text: r.text }) };
}

/* ---- 10 The Moto Lab sales (Sam 8 Dec 10:35 PM IST: the Moto Lab panel's Reports and the owner's The Moto Lab page as a PDF) ---- */
// Sam 9 Dec 8:27 AM IST ("the target for Mehek is 6 lakh: in the system, the dashboard and the sales report"; the money split like
// Bike Surgeon's; Yesterday shows the data on the page first): Mehek's monthly target, the money received and the same report as
// JSON for the pages (mlJson). The owner sets the target in The Moto Lab panel (Reports > Set target): from that month on, until
// changed. Sold = The Moto Lab's paid bills of the month (the bill amount with GST), as this report; working days Monday to Saturday.
const ymOf = k => { const m = /^(\d{2})-(\d{4})$/.exec(String(k ?? '')); return m ? `${m[2]}-${m[1]}` : ''; };   // 'mm-yyyy' → 'yyyy-mm'
// the targets [['mm-yyyy', amount], ...]: from the Moto Lab panel when it asks (tg=, the pub routes only), else its last summary here
function mlTgList(q) {
  const t = typeof q.tg === 'string' ? q.tg : '';
  if (/^\d{2}-\d{4}:\d{1,9}(,\d{2}-\d{4}:\d{1,9}){0,119}$/.test(t)) return t.split(',').map(x => x.split(':')).filter(([k]) => ymOf(k)).map(([k, a]) => [k, Number(a)]);
  let M = null; try { M = require('./store').readCollection('motolab'); } catch { /* no summary yet */ }
  if (M && Array.isArray(M.targets)) return M.targets.filter(x => Array.isArray(x) && ymOf(x[0]) && Number(x[1]) >= 0).map(x => [String(x[0]), Number(x[1])]);
  const mo = M && M.month;
  return mo && ymOf(mo.key) && Number(mo.target) > 0 ? [[String(mo.key), Number(mo.target)]] : [];
}
// a month's target (ym = 'yyyy-mm'): the last one set in that month or before it
const tgOf = (L, ym) => L.filter(x => ymOf(x[0]) <= ym).sort((a, b) => byYmd(ymOf(a[0]), ymOf(b[0]))).reduce((a, x) => x[1], 0);
const workDays = (y, m, upto) => { let n = 0; for (let d = 1; d <= upto; d++) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() !== 0) n++; return n; };
// the target of the month of the report's last day (today at the latest), as on that day
function mlTarget(S, R, q) {
  const end = R.to < S.today ? R.to : S.today, [y, m, d] = end.split('-').map(Number), ym = end.slice(0, 7), dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const LT = mlTgList(q), amt = tgOf(LT, ym), over = d === dim && end < S.today, M = B.mlSummary(S, `${ym}-01`, end, '');
  const later = !amt && LT.some(x => ymOf(x[0]) > ym && Number(x[1]) > 0);     // a target set in a later month (none for this one)
  const sold = M.success ? M.summary.total_sales : 0, bills = M.success ? M.reconcile.paid_count : 0, wdT = workDays(y, m, dim), wdD = workDays(y, m, d);
  const exp = Math.round(amt * wdD / wdT), left = Math.max(0, wdT - wdD), need = Math.max(0, Math.round((amt - sold) / Math.max(1, left))), proj = wdD ? Math.round(sold / wdD * wdT) : 0;
  const status = !amt ? 'No target' : sold >= amt ? 'Reached' : over ? 'Short' : sold >= exp ? 'On track' : sold >= exp * 0.9 ? 'Slightly behind' : 'Behind';
  return { ok: !!M.success, key: `${pad2(m)}-${y}`, month: `${MONTHS[m - 1]} ${y}`, upto: end, amt, sold, bills, pct: amt ? R2(sold / amt * 100) : 0, wdT, wdD, left, exp, need, proj, status, over, later };
}
function tgBlocks(T) {
  const h = { t: 'h', k: 'tgt', text: `Mehek's monthly target · ${T.month}${T.amt ? ' · ' + T.status : ''}` };
  if (!T.amt) return [h, { t: 'note', k: 'tgt', text: T.later ? `No target for ${T.month}: a target counts from the month it is set.`
    : 'No monthly target set yet. The owner sets it in The Moto Lab panel: Reports > Set target (it stays every month until changed).' }];
  const dd = dmy(T.upto), short = Math.max(0, R2(T.amt - T.sold));
  const list = T.over ? [['Monthly target', rs0(T.amt)], ['Sold in the month', rs(T.sold), `${T.bills} bills paid`], ['Result', `${B.nf(T.pct, 1)}%`, short ? `Short by ${rs(short)}` : `Reached, ${rs(T.sold - T.amt)} above`]]
    : [['Monthly target', rs0(T.amt), `${T.wdT} working days (Sundays closed)`], ['Sold this month', rs(T.sold), `${B.nf(T.pct, 1)}% · ${T.bills} bills paid up to ${dd}`],
      [`Should be by ${dd}`, rs0(T.exp), `working day ${T.wdD} of ${T.wdT}`],
      T.left ? ['Needed per working day', rs0(T.need), `for the ${T.left} working day${T.left === 1 ? '' : 's'} left`] : ['Still needed', rs(short), 'by the month end'],
      ['Month end at this pace', rs0(T.proj), `${pctOf(T.proj, T.amt)} of the target`]];
  return [h, { ...kp(list), k: 'tgt' }, { t: 'note', k: 'tgt', text: 'Sold = The Moto Lab’s paid bills of the month (the bill amount with GST), as in this report. Working days: Monday to Saturday.' }];
}
// the money of these dates, each rupee once on the day it came: the paid bills less the customer order advance used on them (that
// came on the order day), the advances taken, less what was given back
const mlMoneyRows = MI => { const M = MI.money, g = (l, o, neg) => [l, ...['cash', 'upi', 'card', 'total'].map(k => (neg && o[k] ? '−' : '') + rs(o[k]))];
  return [g('Paid bills (the bill amounts)', M.paid), ...(M.used.total ? [g(`Less: order advance used on ${M.used_bills} of these bill${M.used_bills === 1 ? '' : 's'} (came on the order day)`, M.used, 1)] : []),
    g(`Customer order advances taken (${MI.taken})`, M.adv), ...(M.back.total ? [g(`Given back to customers (${MI.given})`, M.back, 1)] : [])]; };
async function rMotolab(S, q, me, R) {
  const D = B.sales(S, R.from, R.to, R.staff), ml = D.motolab && D.motolab.success ? D.motolab : null;
  if (!ml) throw fail(409, 'The Moto Lab bills could not be read just now. Try again in a minute.');
  const L = [...ml.invoices].sort(billSort), Sm = ml.summary, Cm = ml.collected, RC = ml.reconcile, A = await advSafe(me, R), T = mlTarget(S, R, q), out = [];
  let MI = null;
  if (!R.staff) try { MI = await ctr.mlMoneyIn(D, R.from, R.to); } catch (e) { console.error('report money (Moto Lab):', e.message); }
  out.push(kp([['Total sales', rs(Sm.total_sales), `${RC.paid_count} bills paid · GST ${ind(Sm.gst_total)}`],
    MI ? ['Money received', rs(MI.money.total.total), `Bills ${ind(MI.money.bills.total)} · advances ${ind(R2(MI.money.adv.total - MI.money.back.total))}`] : ['Paid at the bills', rs(Cm.total)],
    ['Cash', rs(Cm.cash)], ['UPI', rs(Cm.upi)], ['Card', rs(Cm.card)],
    ['Parts', rs(Sm.parts_total), Sm.special_discount ? `after discount ${ind(Sm.special_discount)}` : 'after discounts'], ['Fitting charges', rs(Sm.labour_total), 'labour on the bills'],
    ['Not paid yet', rs(RC.pending_value), `${RC.pending_count} bills`]]));
  out.push(...tgBlocks(T));
  if (MI) out.push(...sec('Money received (on the day it came)', tbl([['From'], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Total', 1]], mlMoneyRows(MI),
    ['Total money received', ...['cash', 'upi', 'card', 'total'].map(k => rs(MI.money.total[k]))]), MONEY_NOTE));
  out.push(...payTbl(L, ['Payment methods', 'Bills: by the way the bill was paid. Cash / UPI / Card: the money in each mode (a split bill in its parts).']));
  out.push(...splitTbl(L, false));
  out.push(...sec('Staff-wise collection', tbl([['Staff'], ['Bills', 1], ['Cash', 1], ['UPI', 1], ['Card', 1], ['Total', 1]],
    (ml.staff_wise || []).map(w => [w.name, w.bills, rs(w.cash), rs(w.upi), rs(w.card), rs(w.total)]), null, 'No paid bill in these dates.')));
  if (A && A.rows) {
    const AL = A.rows.filter(r => r.biz === 'ml');
    out.push(...sec(`Customer orders: advances (${AL.length})`, advTbl(AL, false), 'On the day the money came, by its mode. A removed advance is grey and not counted.'));
  }
  out.push(...sec('Fitting charges', labTbl(S, L, id => S.ml.get(id), '', 'No fitting charge in these dates.')));
  out.push(...sec(`Invoice-wise (${L.length} bills)`, tbl([['#', 1], ['Invoice'], ['Date'], ['Customer'], ['Payment'], ['Collected by'], ['Parts', 1], ['Fitting', 1], ['Discount', 1], ['Amount', 1]],
    L.map((x, i) => [i + 1, x.invoice_no, x.date, x.customer_name, payOf(x), x.collected_by_name, rs(x.parts_amount), rs(x.labour_amount), rs(x.special_discount), rs(x.amount)]),
    ['', 'Total', '', '', '', '', rs(sum(L, x => x.parts_amount)), rs(sum(L, x => x.labour_amount)), rs(sum(L, x => x.special_discount)), rs(sum(L, x => x.amount))], 'No paid bill in these dates.'),
  'Parts are after the bill’s discount; Amount = the bill.'));
  return { blocks: out, target: T };
}
// the same report for the pages (The Moto Lab panel's Reports through its server, the owner's The Moto Lab page): shown first, the PDF on a button
async function mlJson(q, me) {
  q = q || {};
  const S = await B.snapshot(), r = B.dateRange(q, S.today), o = await rMotolab(S, q, me || {}, { from: r.from, to: r.to, text: r.text, staff: '' });
  return { range: { key: r.key, label: r.label, from: r.from, to: r.to, text: r.text }, title: REPORTS.motolab[0], blocks: o.blocks, target: o.target, built: S.builtAt || '' };
}

const REPORTS = {
  sales: ['Sales report', rSales], outgoing: ['Bike Pharma outgoing parts', rOutgoing], 'spares-cost': ['Manager spares (parts cost)', rSpares],
  'service-spares': ['Service spares', rServiceSpares], reconciliation: ['Reconciliation statement', rRecon], monthly: ['Monthly business report', rMonthly],
  advances: ['Advance register', rAdvances], staff: ['Staff report', rStaff], mechanics: ['Mechanic report', rMechanics],
  motolab: ['The Moto Lab sales report', rMotolab],
};
// the report as a PDF file: { name, body }
async function report(name, q, me) {
  if (!Object.hasOwn(REPORTS, name)) throw fail(404, 'No such report.');
  q = q || {}; me = me || {};
  const S = await B.snapshot(2500, true), r = B.dateRange(q, S.today);
  const R = { from: r.from, to: r.to, text: r.text, staff: typeof q.staff === 'string' ? q.staff.trim().slice(0, 80) : '' };
  const [title, fn] = REPORTS[name], o = await fn(S, q, me, R);
  const sub = o.sub !== undefined ? o.sub : R.staff ? 'Staff: ' + (R.staff === '__none__' ? '(not recorded)' : R.staff) : '';
  const t = C.now(), made = `${pad2(t.getDate())}-${pad2(t.getMonth() + 1)}-${t.getFullYear()} ${pad2(t.getHours())}:${pad2(t.getMinutes())}`;
  const body = reportPdf({ title, period: o.period || r.text, sub, blocks: o.blocks, foot: `Made ${made}${me.name ? ' by ' + me.name : ''}${S.builtAt ? ' · bills as read at ' + S.builtAt : ''}` });
  const span = o.file || (r.from === r.to ? dmy(r.from) : `${dmy(r.from)}-to-${dmy(r.to)}`);
  return { name: `${title.replace(/[^A-Za-z0-9]+/g, '-').replace(/-+$/, '')}-${span}.pdf`, body };
}

/* ============================== a small PDF writer (A4, the standard Helvetica fonts: nothing to embed) ============================== */
const HV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const HB = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
const HI = { 0x85: [1000, 1000], 0x91: [222, 278], 0x92: [222, 278], 0x93: [333, 500], 0x94: [333, 500], 0x95: [350, 350], 0x96: [556, 556], 0x97: [1000, 1000], 0xA0: [278, 278], 0xB7: [278, 278], 0xD7: [584, 584] };
const W1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C,
  0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
function enc(s) {                                                    // text → WinAnsi codes (₹ as "Rs.", anything else outside it as ?)
  const out = [];
  for (const ch of String(s ?? '').replace(/₹\s?/g, 'Rs. ')) {
    const c = ch.codePointAt(0);
    if ((c >= 0x20 && c < 0x7F) || (c >= 0xA0 && c <= 0xFF)) out.push(c); else if (W1252[c]) out.push(W1252[c]); else if (c === 9 || c === 10 || c === 13) out.push(32); else out.push(63);
  }
  return out;
}
const cw = (c, b) => (c >= 32 && c <= 126 ? (b ? HB : HV)[c - 32] : HI[c] ? HI[c][b ? 1 : 0] : b ? 611 : 556);
const tw = (s, size, bold) => enc(s).reduce((a, c) => a + cw(c, bold), 0) * size / 1000;
const lit = codes => codes.map(c => (c === 0x28 || c === 0x29 || c === 0x5C ? '\\' + String.fromCharCode(c) : c < 0x20 || c > 0x7E ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c))).join('');
const fx = v => String(Math.round(v * 100) / 100);
const rgb = c => c.map(fx).join(' ');
function fit(s, w, size, bold) {
  s = String(s ?? '');
  if (tw(s, size, bold) <= w + 0.01) return s;                      // + 0.01: a width measured as text + 8 and given back as width - 8 can come back a hair short ("6,000.…")
  let t = s; while (t.length > 1 && tw(t + '…', size, bold) > w) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}
function wrap(s, w, size, bold, max = 2) {
  const words = String(s ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean), out = []; let cur = '';
  for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (!cur || tw(t, size, bold) <= w + 0.01) cur = t; else { out.push(cur); cur = wd; } }
  if (cur) out.push(cur);
  if (out.length > max) { out.length = max; out[max - 1] += ' …'; }
  return (out.length ? out : ['']).map(l => fit(l, w, size, bold));
}
class Pdf {
  constructor(title, land) { this.title = title; this.pages = []; this.cur = null; this.W = land ? 841.89 : 595.28; this.H = land ? 595.28 : 841.89; }
  add() { this.cur = []; this.pages.push(this.cur); }
  text(x, y, s, o = {}) {                                             // y: the baseline, from the top of the page
    const size = o.size || 9, bold = !!o.bold, codes = enc(s), w = codes.reduce((a, c) => a + cw(c, bold), 0) * size / 1000;
    const tx = o.align === 'r' ? x - w : o.align === 'c' ? x - w / 2 : x;
    this.cur.push(`BT /${bold ? 'F2' : 'F1'} ${fx(size)} Tf ${rgb(o.color || [0, 0, 0])} rg ${fx(tx)} ${fx(this.H - y)} Td (${lit(codes)}) Tj ET`);
    return w;
  }
  rect(x, y, w, h, fill) { this.cur.push(`${rgb(fill)} rg ${fx(x)} ${fx(this.H - y - h)} ${fx(w)} ${fx(h)} re f`); }
  line(x1, y1, x2, y2, o = {}) { this.cur.push(`${fx(o.w || 0.5)} w ${rgb(o.color || [0, 0, 0])} RG ${fx(x1)} ${fx(this.H - y1)} m ${fx(x2)} ${fx(this.H - y2)} l S`); }
  build() {
    const objs = [null, null, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>', `<< /Producer (Bike Surgeon ERP) /Title (${lit(enc(this.title))}) >>`], kids = [];
    for (const p of this.pages) {
      const z = zlib.deflateSync(Buffer.from(p.join('\n'), 'latin1'));
      objs.push({ dict: `<< /Length ${z.length} /Filter /FlateDecode >>`, z });
      objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.W} ${this.H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${objs.length} 0 R >>`);
      kids.push(objs.length);
    }
    objs[0] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    const parts = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')], xref = [];
    let off = parts[0].length;
    objs.forEach((o, i) => {
      xref.push(off);
      const b = typeof o === 'string' ? Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1')
        : Buffer.concat([Buffer.from(`${i + 1} 0 obj\n${o.dict}\nstream\n`, 'latin1'), o.z, Buffer.from('\nendstream\nendobj\n', 'latin1')]);
      parts.push(b); off += b.length;
    });
    parts.push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${xref.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${off}\n%%EOF\n`, 'latin1'));
    return Buffer.concat(parts);
  }
}

/* ============================== one bill as a PDF (the ZIP) ============================== */
const YEL = [0.945, 0.761, 0.196], LYEL = [1, 0.949, 0.8], GREY = [0.36, 0.36, 0.36], LINE = [0.82, 0.82, 0.82];
const BIZ_PDF = { service: ['BIKE SURGEON', 'Service invoice'], pharma: ['BIKE PHARMA', 'Parts counter of Bike Surgeon'], motolab: ['THE MOTO LAB', 'Invoice'] };
const IC = [['#', 16, 'l'], ['Item', 165, 'l'], ['HSN', 42, 'l'], ['Qty', 26, 'r'], ['MRP', 52, 'r'], ['Disc.', 44, 'r'], ['Taxable', 54, 'r'], ['GST %', 30, 'r'], ['GST', 42, 'r'], ['Amount', 52, 'r']];
const LC = [['#', 16, 'l'], ['Labour', 309, 'l'], ['Taxable', 54, 'r'], ['GST %', 30, 'r'], ['GST', 42, 'r'], ['Amount', 72, 'r']];
const pct = v => B.nf(Number(v) || 0, 2).replace(/\.?0+$/, '');
function payText(r) {
  const c = r.calc;
  if (r.credit) return 'Dealer credit';
  if (r.mode === 'free') return 'Free (nothing to pay)';
  if (r.mode === 'split') return 'Split: ' + ['cash', 'upi', 'card'].filter(k => c.collected[k] > 0).map(k => `${PAY[k]} ${ind(c.collected[k])}`).join(' + ');
  return PAY[r.mode] || r.mode || 'Cash';
}
function invoicePdf(r, ctx) {
  const c = r.calc, inv = c.invoice || {}, ml = r.src === 'ml', P = new Pdf('Invoice ' + c.invoice_no), M = 36, W = P.W - 2 * M, RX = M + W, BOT = P.H - 52, biz = BIZ_PDF[r.biz];
  let y = 0;
  const top = more => {
    P.add(); P.rect(0, 0, P.W, 5, YEL);
    P.text(M, 40, biz[0], { size: 17, bold: true }); P.text(M, 52, biz[1], { size: 8.5, color: GREY });
    P.text(M, 66, 'SDRM AUTOMOTIVE PRIVATE LIMITED', { size: 8.5, bold: true });
    P.text(M, 77, '432 1st Main Road, PB Road, Davanagere - 577006, Karnataka', { size: 8, color: GREY }); P.text(M, 88, 'GSTIN 29ABPCS9793M1ZW', { size: 8, color: GREY });
    P.text(RX, 40, r.credit ? 'TAX INVOICE - DEALER CREDIT' : 'TAX INVOICE', { size: 12, bold: true, align: 'r' });
    P.text(RX, 54, 'Invoice no  ' + c.invoice_no, { size: 9, bold: true, align: 'r' }); P.text(RX, 66, 'Date  ' + c.date_dmy, { size: 9, align: 'r' });
    if (c.job_card_id) P.text(RX, 78, 'Job card  ' + c.job_card_id, { size: 9, align: 'r' });
    if (more) P.text(RX, 90, '(continued)', { size: 8, color: GREY, align: 'r' });
    P.line(M, 96, RX, 96, { w: 1.2 }); y = 110;
  };
  const room = h => { if (y + h <= BOT) return false; top(true); return true; };
  top(false);
  // who and how
  const Lf = [], Rt = [], jc = c.job_card;
  Lf.push(['Bill to', String(inv.customer_name ?? '').trim() || (r.biz === 'service' ? 'Customer' : 'Walk-in Customer')]);
  if (String(inv.customer_phone ?? '').trim()) Lf.push(['Mobile', String(inv.customer_phone).trim()]);
  const gst = String(inv.customer_gstin ?? '').trim().toUpperCase(); if (gst) Lf.push(['GSTIN', gst]);
  const btn = String(inv.bill_to_name ?? '').trim(), bta = String(inv.bill_to_address ?? '').trim();
  if (btn) Lf.push(['Company', btn.toUpperCase()]); if (bta) Lf.push(['Address', bta.replace(/\s+/g, ' ')]);
  if (r.dealer) Lf.push(['Dealer', String(r.dealer.shop_name ?? '')]);
  if (jc) {
    const v = String(jc.vehicle_number ?? '').trim().toUpperCase(), mm = [jc.make, jc.model].map(x => String(x ?? '').trim()).filter(Boolean).join(' ');
    if (v) Rt.push(['Vehicle', v]); if (mm) Rt.push(['Model', mm]);
  } else if (ml && String(inv.vehicle_number ?? '').trim()) Rt.push(['Vehicle', String(inv.vehicle_number).trim().toUpperCase()]);
  Rt.push(['Status', r.credit ? 'Dealer credit' + (r.credit_due ? ', pay by ' + dmy(r.credit_due) : '') : 'Paid']);
  Rt.push(['Payment', payText(r)]);
  if (r.staff) Rt.push(['Billed by', r.staff]);
  const pos = ctx.po.get(c.id); if (!ml && pos) Rt.push(['Pre-order', pos.join(', ')]);
  const col = (list, x, w) => { let yy = y; for (const [k, v] of list) { P.text(x, yy + 9, k, { size: 8, bold: true }); for (const l of wrap(v, w - 58, 8.5, k === 'Bill to', 2)) { P.text(x + 58, yy + 9, l, { size: 8.5, bold: k === 'Bill to' }); yy += 11; } } return yy; };
  y = Math.max(col(Lf, M, 268), col(Rt, M + 280, W - 280)) + 10;
  // the table heads and rows
  const head = cols => { P.rect(M, y, W, 16, LYEL); let x = M; for (const [l, w, a] of cols) { P.text(a === 'r' ? x + w - 3 : x + 3, y + 11, l, { size: 8, bold: true, align: a }); x += w; } P.line(M, y + 16, RX, y + 16, { w: 0.8 }); y += 16; };
  const row = (cols, vals, name, sub, bold) => {
    const nl = wrap(name, cols[1][1] - 6, 8, bold, 2), h = Math.max(15, 5 + nl.length * 10 + (sub ? 8 : 0));
    if (room(h + 2)) head(cols);
    let x = M;
    cols.forEach(([, w, a], k) => {
      if (k === 1) { nl.forEach((t, j) => P.text(x + 3, y + 11 + j * 10, t, { size: 8, bold })); if (sub) P.text(x + 3, y + 10 + nl.length * 10, fit(sub, w - 6, 7), { size: 7, color: GREY }); }
      else if (vals[k] !== '') P.text(a === 'r' ? x + w - 3 : x + 3, y + 11, fit(vals[k], w - 6, 8, bold), { size: 8, bold, align: a });
      x += w;
    });
    y += h; P.line(M, y, RX, y, { w: bold ? 0.8 : 0.3, color: bold ? [0, 0, 0] : LINE });
  };
  if (c.parts.length) {
    if (room(40)) { /* new page */ }
    head(IC);
    c.parts.forEach((p, i) => row(IC, [String(i + 1), '', String(p.hsn || ''), String(p.qty), ind(p.mrp), p.discount > 0 ? ind(p.discount) : '-', ind(p.taxable), pct(p.gst_rate), ind(p.gst), ind(p.total)],
      ml && p.desc ? `${p.name} - ${p.desc}` : p.name, String(p.part_no || '').trim() ? 'Part no ' + String(p.part_no).trim() : ''));
    const s = c.parts_sum;
    row(IC, ['', '', '', String(s.qty), '', s.discount > 0 ? ind(s.discount) : '-', ind(s.taxable), '', ind(s.gst), ind(s.total)], 'Items total', '', true);
    y += 8;
  }
  if (c.labour.length) {
    if (room(40)) { /* new page */ }
    head(LC);
    c.labour.forEach((l, i) => row(LC, [String(i + 1), '', ind(l.taxable), pct(l.gst_rate || 18), ind(l.gst), l.free ? 'Free' : ind(l.price)], l.name, l.free ? `Free service (saved Rs. ${ind(l.original)})` : '', false));
    const s = c.labour_sum;
    row(LC, ['', '', ind(s.taxable), '', ind(s.gst), ind(s.total)], 'Labour total', '', true);
    y += 8;
  }
  // the money
  const T = [];
  if (c.parts.length) T.push(['Items', ind(c.parts_sum.total)]);
  if (c.labour.length) T.push(['Labour', ind(c.labour_sum.total)]);
  if (c.special_discount > 0) T.push([ml && c.special_pct ? `Special discount (${pct(c.special_pct)}%)` : 'Special discount', '-' + ind(c.special_discount)]);
  if (c.coupon_discount > 0) T.push([`Coupon${c.coupon_code ? ' ' + c.coupon_code : ''}`, '-' + ind(c.coupon_discount)]);
  if (c.wallet_used > 0) T.push(['Wallet', '-' + ind(c.wallet_used)]);
  if (!ml && c.round_off) T.push(['Round off', ind(c.round_off)]);
  T.push(['Net payable', 'Rs. ' + ind(c.net_payable), true]);
  const net = c.net_payable;
  if (!ml && c.advance > 0) {
    T.push([`Advance (${PAY[c.advance_method] || 'Cash'})`, ind(Math.min(c.advance, net))]);
    if (r.paid) T.push(['Balance paid', ind(Math.max(0, net - c.advance))]); else if (r.credit) T.push(['Balance due', ind(Math.max(0, net - c.advance))]);
    if (c.advance > net + 0.004) T.push(['Advance given back', ind(c.advance - net)]);
  }
  const ma = ml ? ctx.mlAdv.get(c.invoice_no) : null;
  if (ma && ma.used > 0) { T.push([`Advance (order ${ma.no})`, ind(Math.min(ma.used, net))]); T.push(['Balance paid', ind(Math.max(0, net - ma.used))]); if (ma.back > 0) T.push(['Advance given back', ind(ma.back)]); }
  const cg = R2(c.gst_total / 2), Lt = [['Amount in words', B.amountWords(net)], ['GST in the bill', `CGST ${ind(cg)} + SGST ${ind(R2(c.gst_total - cg))} = ${ind(c.gst_total)}`]];
  if (!ml && c.savings > 0) Lt.push(['You saved', 'Rs. ' + ind(c.savings)]);
  room(Math.max(T.length * 14, Lt.length * 22) + 16);
  let ty = y + 4;
  for (const [k, v, b] of T) { if (b) { P.rect(RX - 220, ty - 1, 220, 18, LYEL); } P.text(RX - 214, ty + 11, k, { size: b ? 10 : 8.5, bold: !!b }); P.text(RX - 4, ty + 11, v, { size: b ? 10.5 : 8.5, bold: !!b, align: 'r' }); ty += b ? 20 : 14; }
  let ly = y + 4;
  for (const [k, v] of Lt) { P.text(M, ly + 9, k, { size: 7.5, bold: true, color: GREY }); for (const l of wrap(v, 255, 8, false, 3)) { ly += 11; P.text(M, ly + 9, l, { size: 8 }); } ly += 15; }
  y = Math.max(ty, ly) + 6;
  // the foot of every page
  const n = P.pages.length;
  P.pages.forEach((pg, i) => { P.cur = pg; P.line(M, P.H - 40, RX, P.H - 40, { w: 0.5, color: LINE }); P.text(M, P.H - 28, 'A computer-made invoice of SDRM Automotive Private Limited. Thank you!', { size: 7.5, color: GREY }); P.text(RX, P.H - 28, `Page ${i + 1} of ${n}`, { size: 7.5, color: GREY, align: 'r' }); });
  return P.build();
}

/* ============================== a report as a PDF (A4, landscape when a table has more than 8 columns) ============================== */
const BLACK = [0.07, 0.07, 0.07], FS = 7.5, FSS = 6.3;
const cellV = c => (c && typeof c === 'object' ? String(c.v ?? '') : String(c ?? '')).replace(/^(-?)₹/, '$1');   // the column says it is rupees
const cellS = c => (c && typeof c === 'object' && c.s ? String(c.s) : '');
const cellB = c => !!(c && typeof c === 'object' && c.b);
function colWidths(cols, rows, foot, W) {                            // the text each column needs, then fitted to the page
  const n = cols.length, num = cols.map(c => !!c[1]), nat = cols.map(([l]) => tw(l, FS, true) + 8);
  for (const r of foot ? [...rows, foot] : rows) for (let i = 0; i < n; i++) {
    const c = r[i], w = Math.max(tw(cellV(c), FS, cellB(c) || r === foot), cellS(c) ? tw(cellS(c), FSS, false) : 0) + 8;
    if (w > nat[i]) nat[i] = w;
  }
  for (let i = 0; i < n; i++) if (!num[i]) nat[i] = Math.min(nat[i], 230);
  const total = nat.reduce((a, b) => a + b, 0), fixed = nat.filter((_, i) => num[i]).reduce((a, b) => a + b, 0), tx = total - fixed;
  let out;
  if (total <= W) out = nat.map((w, i) => (tx > 0 ? (num[i] ? w : w + (W - total) * w / tx) : w * W / total));
  else if (W - fixed < 34 * (n - num.filter(Boolean).length)) out = nat.map(w => w * W / total);
  else out = nat.map((w, i) => (num[i] ? w : Math.max(30, w * (W - fixed) / tx)));
  const s2 = out.reduce((a, b) => a + b, 0);
  return s2 > W ? out.map(w => w * W / s2) : out;
}
function reportPdf(o) {
  const land = o.blocks.some(b => b.t === 'tbl' && b.cols.length > 8);
  const P = new Pdf(`${o.title} ${o.period}`, land), M = 28, W = P.W - 2 * M, RX = M + W, BOT = P.H - 34;
  let y = 0;
  const top = () => {
    P.add(); P.rect(0, 0, P.W, 4, YEL);
    P.text(M, 24, 'SDRM AUTOMOTIVE PRIVATE LIMITED', { size: 10, bold: true });
    P.text(M, 35, 'Bike Surgeon · Bike Pharma · The Moto Lab · 432 1st Main Road, PB Road, Davanagere - 577006 · GSTIN 29ABPCS9793M1ZW', { size: 6.8, color: GREY });
    P.text(RX, 24, o.title, { size: 13, bold: true, align: 'r' });
    P.text(RX, 35, fit(o.period + (o.sub ? '  ·  ' + o.sub : ''), W / 2, 8, true), { size: 8, bold: true, align: 'r' });
    P.line(M, 42, RX, 42, { w: 1.6, color: YEL }); y = 54;
  };
  const room = h => { if (y + h <= BOT) return false; top(); return true; };
  top();
  for (const b of o.blocks) {
    if (b.t === 'h') { room(19 + 44); P.rect(M, y, W, 15, BLACK); P.text(M + 6, y + 10.6, b.text, { size: 8.5, bold: true, color: YEL }); y += 19; }
    else if (b.t === 'note') { const L = wrap(b.text, W, 7, false, 6); room(L.length * 9 + 4); for (const l of L) { P.text(M, y + 7, l, { size: 7, color: GREY }); y += 9; } y += 6; }
    else if (b.t === 'kp') {
      const per = Math.max(1, Math.min(b.list.length, Math.floor((W + 8) / 128))), bw = (W - 8 * (per - 1)) / per;
      for (let i = 0; i < b.list.length; i += per) {
        const row = b.list.slice(i, i + per), notes = row.map(x => (x[2] ? wrap(x[2], bw - 14, FSS, false, 2) : [])), h = 33 + Math.max(0, ...notes.map(l => l.length)) * 8;
        room(h + 8);
        row.forEach(([l, v], k) => {
          const x = M + k * (bw + 8);
          P.rect(x, y, bw, h, [0.975, 0.975, 0.975]); P.rect(x, y, 3, h, YEL);
          P.text(x + 9, y + 11, fit(l, bw - 14, 7), { size: 7, color: GREY });
          P.text(x + 9, y + 26, fit(String(v), bw - 14, 11.5, true), { size: 11.5, bold: true });
          notes[k].forEach((t, j) => P.text(x + 9, y + 36 + j * 8, t, { size: FSS, color: GREY }));
        });
        y += h + 8;
      }
    } else if (b.t === 'tbl') {
      const ws = colWidths(b.cols, b.rows, b.foot, W), num = b.cols.map(c => !!c[1]), at = (i, x) => (num[i] ? x + ws[i] - 4 : x + 4), al = i => (num[i] ? 'r' : 'l');
      const head = () => { P.rect(M, y, W, 15, LYEL); let x = M; b.cols.forEach(([l], i) => { P.text(at(i, x), y + 10.4, fit(l, ws[i] - 8, FS, true), { size: FS, bold: true, align: al(i) }); x += ws[i]; }); P.line(M, y + 15, RX, y + 15, { w: 0.9, color: BLACK }); y += 15; };
      room(15 + 15); head();
      if (!b.rows.length) { P.text(M + W / 2, y + 11, b.none, { size: 7.5, color: GREY, align: 'c' }); y += 16; }
      const draw = (r, foot, grey) => {
        const L = r.map((c, i) => (num[i] ? [fit(cellV(c), ws[i] - 8, FS, foot || cellB(c))] : wrap(cellV(c), ws[i] - 8, FS, foot || cellB(c), 2)));
        const hasS = r.some(c => cellS(c)), h = 5 + Math.max(1, ...L.map(l => l.length)) * 9 + (hasS ? 7 : 0);
        if (room(h + 1)) head();
        if (foot) P.line(M, y, RX, y, { w: 0.9, color: BLACK });
        let x = M;
        r.forEach((c, i) => {
          const bold = foot || cellB(c), s = cellS(c);
          L[i].forEach((t, j) => P.text(at(i, x), y + 10 + j * 9, t, { size: FS, bold, color: grey ? [0.55, 0.55, 0.55] : [0, 0, 0], align: al(i) }));
          if (s) P.text(at(i, x), y + 9 + L[i].length * 9, fit(s, ws[i] - 8, FSS), { size: FSS, color: GREY, align: al(i) });
          x += ws[i];
        });
        if (grey) P.line(M + 2, y + h / 2, RX - 2, y + h / 2, { w: 0.4, color: [0.6, 0.6, 0.6] });
        y += h; if (!foot) P.line(M, y, RX, y, { w: 0.25, color: LINE });
      };
      b.rows.forEach((r, j) => draw(r, false, !!(b.grey && b.grey[j])));
      if (b.foot) draw(b.foot, true, false);
      y += 8;
    }
  }
  const n = P.pages.length;
  P.pages.forEach((pg, i) => { P.cur = pg; P.line(M, P.H - 24, RX, P.H - 24, { w: 0.4, color: LINE }); P.text(M, P.H - 14, fit(o.foot, W - 80, 6.8), { size: 6.8, color: GREY }); P.text(RX, P.H - 14, `Page ${i + 1} of ${n}`, { size: 6.8, color: GREY, align: 'r' }); });
  return P.build();
}

/* ============================== the invoices ZIP ============================== */
const ZIP_MAX = 6000;
const ZBIZ = { all: ['All businesses', null], bp: ['Bike Pharma', 'pharma'], bs: ['Bike Surgeon', 'service'], ml: ['The Moto Lab', 'motolab'] };
function zipPick(S, q) {
  let from = okDay(q.from) || S.today, to = okDay(q.to) || from; if (to < from) [from, to] = [to, from];
  const biz = Object.hasOwn(ZBIZ, String(q.biz || '')) ? String(q.biz) : 'all', want = ZBIZ[biz][1];
  const rows = B.billRows(S, from, to, biz === 'all' || biz === 'ml').filter(r => r.calc && (r.paid || r.credit) && (!want || r.biz === want));
  const order = { pharma: 0, service: 1, motolab: 2 };
  rows.sort((a, b) => byYmd(ymd(a.date), ymd(b.date)) || order[a.biz] - order[b.biz] || a.id - b.id);
  return { from, to, biz, rows };
}
const zipMsg = (n) => (!n ? 'No paid or dealer credit bill in these dates.' : n > ZIP_MAX ? `${n} bills: pick shorter dates (up to ${ZIP_MAX} bills in one ZIP).` : '');
async function zipCheck(q) {
  const S = await B.snapshot(), z = zipPick(S, q || {}), n = z.rows.length;
  return { biz: z.biz, from: z.from, to: z.to, bills: n, max: ZIP_MAX, ok: n > 0 && n <= ZIP_MAX, error: zipMsg(n) };
}
const safeName = s => String(s ?? '').trim().replace(/[\\/]+/g, '-').replace(/[^A-Za-z0-9._ -]+/g, '').replace(/\s+/g, ' ').slice(0, 60);
function mlAdvMap() {                                                // a Moto Lab bill → the customer order whose advance came off it
  const m = new Map();
  try { ctr.tables(); for (const r of db.all('SELECT j FROM ml_orders')) { try { const o = JSON.parse(r.j); if (o && o.bill && o.st === 'given') m.set(String(o.bill), { no: o.no, used: Number(o.used ?? o.adv) || 0, back: o.back && Number(o.back.amt) > 0 ? Number(o.back.amt) : 0 }); } catch { /* skipped */ } } } catch { /* none */ }
  return m;
}
function poMap() {                                                    // a bill → the Bike Pharma pre-orders it took
  const m = new Map();
  try { ctr.tables(); for (const p of db.all("SELECT bill_id, no FROM preorders WHERE status = 'billed' AND bill_id IS NOT NULL ORDER BY id")) { if (!m.has(p.bill_id)) m.set(p.bill_id, []); m.get(p.bill_id).push(p.no); } } catch { /* none */ }
  return m;
}
async function zipBuild(q) {
  q = q || {};
  const S = await B.snapshot(2500, true), z = zipPick(S, q), n = z.rows.length;
  if (!n || n > ZIP_MAX) throw fail(n ? 413 : 404, zipMsg(n));
  const ctx = { mlAdv: mlAdvMap(), po: poMap() }, files = [], used = new Set();
  const reg = [['Business', 'Bill no', 'Date', 'Customer', 'Mobile', 'Vehicle', 'GSTIN', 'Status', 'Payment', 'Cash', 'UPI', 'Card', 'Items total', 'Labour', 'Discounts', 'Taxable', 'GST', 'Round off', 'Net payable', 'Advance', 'Billed by', 'File']];
  let i = 0;
  for (const r of z.rows) {
    const c = r.calc, inv = c.invoice || {}, dir = BIZ_NAME[r.biz], base = safeName(c.invoice_no) || `bill-${r.id}`;
    let name = `${dir}/${base}.pdf`; if (used.has(name.toLowerCase())) name = `${dir}/${base} (${r.id}).pdf`; used.add(name.toLowerCase());
    files.push([name, invoicePdf(r, ctx)]);
    const ma = r.src === 'ml' ? ctx.mlAdv.get(c.invoice_no) : null;
    reg.push([dir, c.invoice_no, c.date_dmy, String(inv.customer_name ?? '').trim(), String(inv.customer_phone ?? '').trim(), r.vehicle || String(inv.vehicle_number ?? '').trim().toUpperCase(),
      String(inv.customer_gstin ?? '').trim().toUpperCase(), r.credit ? 'Dealer credit' : 'Paid', payText(r), c.collected.cash, c.collected.upi, c.collected.card,
      c.parts_sum.total, c.labour_sum.total, R2((c.special_discount || 0) + (c.coupon_discount || 0) + (c.wallet_used || 0)), R2(c.parts_sum.taxable + c.labour_sum.taxable), c.gst_total, r.src === 'ml' ? 0 : c.round_off || 0, c.net_payable,
      r.src === 'ml' ? (ma ? Math.min(ma.used, c.net_payable) : 0) : Math.min(c.advance || 0, c.net_payable), r.staff, name]);
    if (++i % 250 === 0) await new Promise(res => setImmediate(res));   // let the panel answer others meanwhile
  }
  files.push([`Invoices list ${dmy(z.from)} to ${dmy(z.to)}.xlsx`, B.xlsxBuild(reg, 'Invoices', [14, 16, 11, 26, 13, 13, 17, 13, 26, 11, 11, 11, 12, 11, 11, 12, 11, 9, 12, 11, 18, 34])]);
  const label = ZBIZ[z.biz][0].replace(/\s+/g, '-');
  return { name: `Invoices-${label}-${dmy(z.from)}-to-${dmy(z.to)}.zip`, body: B.zipFiles(files, C.now()), bills: n };
}

module.exports = { report, zipCheck, zipBuild, mechJson, mlJson, REPORTS: Object.keys(REPORTS),
  // for the tests
  _: { Pdf, invoicePdf, reportPdf, colWidths, enc, tw, wrap, fit, ind, zipPick, HV, HB } };
