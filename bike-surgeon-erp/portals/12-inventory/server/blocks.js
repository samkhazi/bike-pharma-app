// Sam 4 Dec 2026 (inventory restructure, point 2, "vendor blocks"): the same part number comes from different vendors at a
// different purchase discount. Every vendor bill line that put pieces into a part is a block of that part (vendor, bill no.
// and date, pieces, purchase discount % off MRP); a counter's Add inventory and a part bought outside for a job card are
// blocks too, and the stock that was there before any block is the part's "Old stock" block.
// The oldest pieces go out first (Sam's yes, 4 Dec 16:04 IST): the stock now is held by the newest blocks, and whatever is
// more than all the blocks is Old stock (out first). Everyone who sees a part sees its blocks (view only); the owner and the
// manager also see the price paid, and the manager's history shows every piece sold from each block with the customer's
// discount (read from the parts list's bills: GET /api/parts/:id/history).
'use strict';
const db = require('./db');
const C = require('./clock');
const billing = require('./billing');

const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const discOf = (mrp, incl) => (mrp > 0 && incl > 0 ? r2((mrp - incl) / mrp * 100) : null);
const goodOf = l => Math.max(0, (l.rcv ?? l.qty) - (l.dmg || 0));
const isLive = s => s === 'BS' || s === 'ML';
const hasTable = t => !!db.one("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", t);
const boss = me => !!me && ['owner', 'manager'].includes(me.role);

// the bill lines whose pieces went into these parts: a live store's line once it is in the parts list (or put in by hand by
// the counter), the Bike Pharma store's once the counter put it into stock, an old Stock in bill at once
function lineBlocks(parts) {
  if (!parts.length) return [];
  const ids = parts.map(p => p.id), olds = parts.filter(p => p.old_id != null).map(p => Number(p.old_id));
  const rows = db.all(`SELECT l.id, l.bill, l.part, l.qty, l.rcv, l.dmg, l.mrp, l.rate, l.gst, l.disc, l.cost, l.bw, l.bw_id, l.bw_at, l.st, l.sk_at, l.pr_at,
      b.no, b.inv_no, b.inv_date, b.store, b.flow, b.kind, b.posted, b.by, b.at, v.name vendor, v.internal
    FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill JOIN vendors v ON v.id = b.vendor
    WHERE b.status != 'CANCELLED' AND (l.part IN (${ids.map(() => '?').join(',')})${olds.length ? ` OR l.bw_id IN (${olds.map(() => '?').join(',')})` : ''})`, ...ids, ...olds);
  const out = [];
  for (const l of rows) {
    let at = null, qty = 0;
    if (l.flow) {
      if (l.bw === 'done') at = l.bw_at || l.pr_at;
      else if (l.st === 'stocked') at = l.sk_at;
      qty = goodOf(l);
    } else if (l.posted) { at = l.at; qty = l.qty; }
    if (!at || !(qty > 0)) continue;
    const cost = l.cost != null ? r2(l.cost) : r2(l.rate * (1 + (l.gst || 0) / 100));
    const counter = l.kind === 'counter' || !!l.internal;
    out.push({ key: `l${l.id}`, line: l.id, bill: l.bill, part: l.part, prod: l.bw_id != null ? Number(l.bw_id) : null, store: l.store, at: String(at).slice(0, 16),
      vendor: counter ? `Counter add · ${l.by}` : l.vendor, kind: counter ? 'counter' : 'bill', vno: l.no, billNo: counter ? '' : l.inv_no, date: counter ? String(l.at).slice(0, 10) : l.inv_date,
      qty, mrp: l.mrp, disc: l.disc != null ? r2(l.disc) : discOf(l.mrp, cost), cost });
  }
  return out;
}
// parts bought outside for a job card (4 Dec, Flow 4: stkadd.js), by the parts list's own id
function outsideBlocks(parts) {
  const live = parts.filter(p => p.old_id != null && isLive(p.store));
  if (!live.length || !hasTable('stk_adds')) return [];
  const olds = live.map(p => Number(p.old_id));
  return db.all(`SELECT * FROM stk_adds WHERE prod IN (${olds.map(() => '?').join(',')}) AND q > 0`, ...olds).map(s => ({
    key: `s${s.id}`, prod: Number(s.prod), store: s.store || 'BS', at: String(s.at).slice(0, 16), vendor: `Bought outside${s.src ? ' · ' + s.src : ''}`, kind: 'outside',
    vno: s.jc ? `Job card #${s.jc}` : '', billNo: '', date: String(s.at).slice(0, 10), qty: Number(s.q) || 0, mrp: s.mrp, disc: discOf(s.mrp, s.paid), cost: s.paid != null ? r2(s.paid) : null }));
}
// oldest first; the same minute: bill lines before outside buys, then by number (l9 before l10)
const byTime = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.key[0] !== b.key[0] ? (a.key[0] < b.key[0] ? -1 : 1) : Number(a.key.slice(1)) - Number(b.key.slice(1)));
function blocksOf(p, lines, outside) {
  const mine = lines.filter(b => b.part === p.id || (b.prod != null && p.old_id != null && b.prod === Number(p.old_id) && b.store === p.store));
  const seen = new Set(), list = [];
  for (const b of [...mine, ...outside.filter(s => p.old_id != null && s.prod === Number(p.old_id) && s.store === p.store)]) if (!seen.has(b.key)) { seen.add(b.key); list.push(b); }
  return list.sort(byTime);
}
// the stock now held by each block: the newest blocks hold it; more than all the blocks = Old stock (goes out first)
function allot(p, list) {
  let rest = Math.max(0, Number(p.stock) || 0);
  const left = new Map();
  for (let i = list.length - 1; i >= 0; i--) { const n = Math.min(list[i].qty, rest); left.set(list[i].key, n); rest -= n; }
  return { old: rest, left };
}
const blockOut = (b, me, left) => ({ key: b.key, vendor: b.vendor, kind: b.kind, billNo: b.billNo, vno: b.vno, date: b.date, at: b.at, qty: b.qty, left, disc: b.disc,
  ...(boss(me) ? { cost: b.cost, bill: b.bill || null } : {}) });
// for each part: the blocks still holding pieces, in the order they go out (Old stock first, then the oldest block)
function forParts(me, parts) {
  const res = new Map();
  if (!parts.length) return res;
  const lines = lineBlocks(parts), outside = outsideBlocks(parts);
  for (const p of parts) {
    const list = blocksOf(p, lines, outside);
    if (!list.length) { res.set(p.id, null); continue; }
    const { old, left } = allot(p, list);
    const now = list.filter(b => left.get(b.key) > 0).map(b => blockOut(b, me, left.get(b.key)));
    res.set(p.id, { old, now, all: list.length });
  }
  return res;
}
// a part's page: every block (also the ones sold out), what each holds now, which one goes out next
function forPart(me, p) {
  const list = blocksOf(p, lineBlocks([p]), outsideBlocks([p]));
  const { old, left } = allot(p, list);
  const blocks = list.map(b => blockOut(b, me, left.get(b.key) || 0));
  const next = old > 0 ? 'old' : (blocks.find(b => b.left > 0) || {}).key || null;
  return { old, blocks, next, stock: p.stock };
}
// the admin panel's parts requests (127.0.0.1 only): the blocks of the billing's products, view only, no prices
function byProd(store, prods) {
  const st = isLive(store) ? store : 'BS';
  const ids = [...new Set((prods || []).map(Number).filter(n => n > 0))].slice(0, 300);
  if (!ids.length) return {};
  const parts = db.all(`SELECT * FROM parts WHERE store = ? AND active = 1 AND old_id IN (${ids.map(() => '?').join(',')})`, st, ...ids);
  const map = forParts(null, parts), out = {};
  for (const p of parts) {
    const x = map.get(p.id);
    if (!x) continue;
    out[p.old_id] = { old: x.old, blocks: x.now.map(b => ({ v: b.vendor, q: b.left, d: b.disc, no: b.billNo || b.vno, date: b.date })) };
  }
  return out;
}

// ---- the manager's history of a part: every piece sold from each block, with the customer's discount -------------------
const TYPE = { U: 'Customer', M: 'Mechanic', W: 'Wholesaler' };
const jrows = out => String(out || '').split('\n').map(s => s.trim()).filter(Boolean).map(s => { try { return JSON.parse(s); } catch (e) { return null; } }).filter(Boolean);
const hhmm = t => { const m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)?$/i); if (!m) return ''; let h = Number(m[1]) % 24; if (m[3]) h = h % 12 + (/p/i.test(m[3]) ? 12 : 0); return `${String(h).padStart(2, '0')}:${m[2]}`; };
function dayOf(x) {
  const s = String(x.dt || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (x.yy && x.mm && x.dd) { const y = String(x.yy).length === 2 ? `20${x.yy}` : String(x.yy); return `${y}-${String(x.mm).padStart(2, '0')}-${String(x.dd).padStart(2, '0')}`; }
  return '';
}
// the bills of the parts list that sold this product (the Bike Surgeon billing: invoice_items + invoice; The Moto Lab's has
// quantity and rate). The read only asks; nothing is written.
async function billingSales(store, prod) {
  let items = [];
  const tries = [
    `SELECT JSON_OBJECT('i', invoice_id, 'p', product_id, 'q', qty, 'mrp', goods_price, 'd', discount_percent, 'sp', selling_price, 'dd', dd, 'mm', mm, 'yy', yy) FROM \`invoice_items\` WHERE product_id = ${prod} ORDER BY id`,
    `SELECT JSON_OBJECT('i', invoice_id, 'p', product_id, 'q', qty, 'mrp', goods_price, 'd', discount_percent, 'sp', selling_price) FROM \`invoice_items\` WHERE product_id = ${prod} ORDER BY id`,
    `SELECT JSON_OBJECT('i', invoice_id, 'p', product_id, 'q', quantity, 'r', rate, 'amt', amount) FROM \`invoice_items\` WHERE product_id = ${prod} ORDER BY id`];
  let err = null;
  for (const sql of tries) { try { items = jrows(await billing.run(store, sql)); err = null; break; } catch (e) { err = e; } }
  if (err) throw err;
  items = items.filter(x => Number(x.p) === prod && Number(x.q) > 0);
  const inv = [...new Set(items.map(x => Number(x.i)).filter(n => n > 0))];
  let bills = [];
  if (inv.length) {
    for (const sql of [`SELECT JSON_OBJECT('id', id, 'no', invoice_no, 'dt', date, 'tm', time, 'ty', type) FROM \`invoice\` WHERE id IN (${inv.join(',')})`,
      `SELECT JSON_OBJECT('id', id, 'no', invoice_no, 'dt', date) FROM \`invoice\` WHERE id IN (${inv.join(',')})`,
      `SELECT JSON_OBJECT('id', id, 'no', invoice_no) FROM \`invoice\` WHERE id IN (${inv.join(',')})`]) {
      try { bills = jrows(await billing.run(store, sql)); break; } catch (e) { bills = []; }
    }
  }
  const byId = new Map(bills.filter(b => inv.includes(Number(b.id))).map(b => [Number(b.id), b]));
  return items.map(x => {
    const b = byId.get(Number(x.i)) || {};
    const day = dayOf(b) || dayOf(x), q = Number(x.q) || 0, mrp = Number(x.mrp) || 0;
    const d = x.d != null && x.d !== '' ? r2(x.d) : (mrp > 0 && Number(x.r) > 0 ? r2((1 - Number(x.r) / mrp) * 100) : null);
    const each = Number(x.sp) > 0 ? r2(Number(x.sp) / q) : Number(x.r) > 0 ? r2(x.r) : mrp > 0 && d != null ? r2(mrp * (1 - d / 100)) : null;
    return { bill: String(b.no || `#${x.i}`), day, at: day ? `${day} ${hhmm(b.tm) || '23:59'}` : '', qty: q, mrp: mrp || null, disc: d, each, type: TYPE[String(b.ty || '').toUpperCase()] || '' };
  }).filter(s => s.at);
}
// the Bike Pharma store (link off): the sales this panel saw
const localSales = p => db.all('SELECT bill, day, qty, rate FROM sales WHERE part = ? AND cancelled = 0 AND qty > 0 ORDER BY day, id', p.id)
  .map(s => ({ bill: s.bill, day: s.day, at: `${s.day} 23:59`, qty: s.qty, mrp: p.mrp || null, disc: p.mrp > 0 && s.rate > 0 ? r2((1 - s.rate / p.mrp) * 100) : null, each: s.rate || null, type: '' }));

async function history(me, p) {
  const list = blocksOf(p, lineBlocks([p]), outsideBlocks([p]));
  let sales = [], salesErr = '';
  try { sales = isLive(p.store) ? (p.old_id != null && billing.live(p.store) ? await billingSales(p.store, Number(p.old_id)) : []) : localSales(p); }
  catch (e) { salesErr = 'The bills could not be read from the parts list now. Try again in a minute.'; }
  sales.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const first = list.length ? list[0].at : null;
  const after = first ? sales.filter(s => s.at >= first) : [];
  const before = first ? sales.filter(s => s.at < first) : sales;
  // the oldest pieces go out first: Old stock (what was there before the first block), then each block in turn
  const inQty = list.reduce((s, b) => s + b.qty, 0), soldQty = after.reduce((s, x) => s + x.qty, 0);
  const old0 = Math.max(0, (Number(p.stock) || 0) - inQty + soldQty);
  const q = [{ key: 'old', left: old0, sold: [] }];
  const rows = new Map([['old', q[0]]]);
  for (const b of list) rows.set(b.key, { key: b.key, left: 0, sold: [] });
  // in time order; the same minute: a block comes in before a sale, blocks keep their order, sales keep theirs
  const ev = [...list.map((b, i) => ({ t: b.at, b, o: i })), ...after.map((s, i) => ({ t: s.at, s, o: list.length + i }))].sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : a.o - b.o));
  const none = [];
  for (const e of ev) {
    if (e.b) { const r = rows.get(e.b.key); r.left = e.b.qty; q.push(r); continue; }
    let need = e.s.qty;
    while (need > 0 && q.length) {
      const r = q[0], take = Math.min(r.left, need);
      if (take > 0) { r.sold.push({ ...e.s, qty: take }); r.left -= take; need -= take; }
      if (r.left <= 0) q.shift();
    }
    if (need > 0) none.push({ ...e.s, qty: need });
  }
  const blocks = list.map(b => ({ ...blockOut(b, me, rows.get(b.key).left), sold: rows.get(b.key).sold }));
  const leftSum = blocks.reduce((s, b) => s + b.left, 0) + rows.get('old').left;
  return { part: { id: p.id, name: p.name, pno: p.pno, stock: p.stock, mrp: p.mrp, store: p.store }, old: { start: old0, left: rows.get('old').left, sold: rows.get('old').sold },
    blocks, notFrom: none, before: { bills: before.length, qty: before.reduce((s, x) => s + x.qty, 0) }, leftSum, salesErr,
    note: leftSum !== Math.max(0, Number(p.stock) || 0) ? `Stock now ${p.stock}; the blocks show ${leftSum} left. The difference is from stock counts, returns or changes made by hand.` : '' };
}

module.exports = { forParts, forPart, byProd, history };
