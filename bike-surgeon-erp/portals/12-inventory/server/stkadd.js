// server/stkadd.js — Add to stock from a parts request (Sam, 4 Dec 2026, Flow 4: "Counter: Add to stock (Inventory form
// prefilled, discounts LOCKED), then Send to Saniya ... stock adds are logged on Ganesh's purchase-bill page").
// Nagaraj arranged a part from outside (where from, the price he paid). On the parts request in the admin panel the counter
// taps Add to stock: the admin panel gives a one-time key (2 hours) and opens this panel at #stock-add-<key>. This file
//   reads the part of the key from the admin panel (127.0.0.1 only: /api/pub/stk/<key>),
//   finds it in the Bike Surgeon parts list by its part number (a part already there only gets the pieces: its prices stay),
//   writes the stock the billing's own way (stockwrite.js: a new part gets the MRP, the price paid, the GST and the brand's
//   Customer / Mechanic / Wholesaler discounts of Admin > Settings > Workflow > Brand discounts, never typed here),
//   tells the admin panel (/api/pub/stk/<key>/done: the counter's Send to Saniya opens), and keeps a line in stk_adds for the
//   manager's Uploaded vendor bills page.
'use strict';
const db = require('./db');
const C = require('./clock');
const billing = require('./billing');
const SW = require('./stockwrite');
const inv = require('./inv');

const env = k => String(process.env[k] || '').trim();
const fail = (status, msg) => { throw Object.assign(new Error(msg), { status }); };
const S = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const cut = (v, n) => Array.from(S(v)).slice(0, n).join('');
const num = v => { const n = Number(String(v ?? '').replace(/[₹,\s]/g, '')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0; };
const TOK = /^[0-9a-f]{24}$/;
const STORE = 'BS';   // the parts requests are the Bike Surgeon job cards'
const GST = [0, 5, 12, 18, 28];
const ADMIN = () => (env('ADMIN_URL') || 'http://127.0.0.1:3040').replace(/\/+$/, '');
const OLD = 'This Add to stock link is old: open it again from the parts request.';

async function admin(method, tail, body) {
  let r;
  try {
    r = await fetch(`${ADMIN()}/api/pub/stk/${tail}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000) });
  } catch { fail(502, 'The admin panel did not answer. Try again in a minute.'); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) fail(404, (j && j.error) || OLD);
  if (!r.ok) fail(502, (j && j.error) || `The admin panel answered ${r.status}.`);
  return j;
}
let MADE = false;
function table() {
  if (MADE) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS stk_adds (id INTEGER PRIMARY KEY, at TEXT NOT NULL, who TEXT NOT NULL DEFAULT '', rid INTEGER, k TEXT, jc INTEGER, plate TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '', store TEXT NOT NULL DEFAULT 'BS', prod INTEGER, pno TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', brand TEXT NOT NULL DEFAULT '', q INTEGER NOT NULL DEFAULT 1,
    mrp REAL, cost REAL, gst REAL, du REAL, dm REAL, dw REAL, src TEXT NOT NULL DEFAULT '', paid REAL, ctr INTEGER, isnew INTEGER NOT NULL DEFAULT 0, told INTEGER NOT NULL DEFAULT 1);
    CREATE INDEX IF NOT EXISTS stk_adds_at ON stk_adds (at);`);
  MADE = true;
}
// the part in the parts list (Inventory's copy of the billing, with the billing's id)
const matchOf = pno => { const k = inv.pkeyOf(pno); return k ? db.one('SELECT * FROM parts WHERE store = ? AND pkey = ? AND active = 1 AND old_id IS NOT NULL ORDER BY stock DESC, id LIMIT 1', STORE, k) : null; };
const partOut = p => (p ? { id: p.id, prod: Number(p.old_id), name: p.name, pno: p.pno, brand: p.brand, stock: p.stock, mrp: p.mrp, gst: p.gst, rack: p.rack, du: p.d_user, dm: p.d_mech, dw: p.d_whole } : null);

async function info(me, tok) {
  if (!TOK.test(String(tok))) fail(404, OLD);
  const x = await admin('GET', tok);
  return { tok, jc: x.jc, plate: x.plate || '', model: x.model || '', brand: x.brand || '', ctr: x.ctr || 0, lab: x.lab || '', by: x.by || '', name: x.name || '', pno: x.pn || '', q: x.q || 1,
    from: x.from || '', paid: x.paid ?? null, st: x.st || '', disc: x.disc || { du: 0, dm: 0, dw: 0 }, store: STORE, storeName: SW.NAMES[STORE], on: SW.isOn(STORE),
    part: partOut(matchOf(x.pn)), gsts: GST };
}

const BUSY = new Set();
async function save(me, tok, b) {
  if (!TOK.test(String(tok))) fail(404, OLD);
  if (!SW.isOn(STORE)) fail(409, `Writing into the ${SW.NAMES[STORE]} is off. Add the part there by hand, then tap "Added by hand" on the parts request.`);
  if (BUSY.has(tok)) fail(409, 'It is being saved just now.');
  BUSY.add(tok);
  try {
    const x = await admin('GET', tok);
    if (x.st !== 'arr') fail(409, x.st === 'stk' ? `${x.name} is added to stock already: send it to Saniya.` : `${x.name} does not wait to be added to stock.`);
    const q = Math.floor(Number(b.q));
    if (!(q >= 1 && q <= 9999)) fail(400, 'How many pieces go into stock?');
    const pno = cut(b.pno || x.pn, 60), name = cut(b.name || x.name, 160);
    if (!pno) fail(400, 'The part number is needed.');
    if (!name) fail(400, 'The part name is needed.');
    await billing.pull(true).catch(() => null);   // the parts list as it is now
    const p = matchOf(pno), d = x.disc || {};
    let item;
    if (p) {
      // a part the list has: only the pieces (its prices and discounts stay as they are)
      item = { line: 1, bill: null, prod: Number(p.old_id), pno: p.pno, name: p.name, brand: p.brand, hsn: '', gst: null, mrp: null, cost: null, sell: null, du: null, dm: null, dw: null, alert: null, qty: q };
    } else {
      const mrp = num(b.mrp), gst = num(b.gst), cost = num(b.cost) || num(x.paid);
      if (!(mrp > 0)) fail(400, 'Write the MRP of one piece.');
      if (!GST.includes(gst)) fail(400, 'Pick the GST %.');
      if (!(cost > 0)) fail(400, 'Write the price paid for one piece.');
      // the discounts are the brand's (Admin > Settings > Workflow > Brand discounts): whatever the page sends is not used
      item = { line: 1, bill: null, prod: null, pno, name, brand: cut(x.brand, 60), hsn: cut(b.hsn, 12).replace(/\s/g, ''), gst, mrp, cost, sell: mrp,
        du: num(d.du), dm: num(d.dm), dw: num(d.dw), alert: null, qty: q };
    }
    let res;
    try { res = await SW.write(me, STORE, [item]); }
    catch (e) {
      if (e.killed || e.unsure) fail(502, `The ${SW.NAMES[STORE]} did not answer in time: look at the part there before you try again (or tap "Added by hand" on the parts request).`);
      throw e;
    }
    const prod = res.ids.get(1) || (p ? Number(p.old_id) : null), at = inv.stamp();
    table();
    db.tx(() => {
      for (const g of res.logs) db.run('INSERT INTO stock_writes (at, who, bill, line, store, prod, pno, name, what, old, new) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        at, me.name, null, null, STORE, g.prod, g.pno, g.name, g.what, g.old == null ? null : String(g.old), g.new == null ? null : String(g.new));
      db.run(`INSERT INTO stk_adds (at, who, rid, k, jc, plate, model, store, prod, pno, name, brand, q, mrp, cost, gst, du, dm, dw, src, paid, ctr, isnew)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, at, me.name, x.rid || null, null, x.jc || null, cut(x.plate, 24), cut(x.model, 80), STORE, prod, item.pno, item.name, cut(x.brand, 60), q,
        p ? p.mrp : item.mrp, p ? null : item.cost, p ? p.gst : item.gst, p ? p.d_user : item.du, p ? p.d_mech : item.dm, p ? p.d_whole : item.dw, cut(x.from, 120), x.paid ?? null, x.ctr || null, p ? 0 : 1);
    });
    inv.audit(me, 'parts request: added to stock', `${SW.NAMES[STORE]}: ${item.name} (${item.pno}) +${q}${p ? '' : ', new part'} · job card #${x.jc || '—'}`);
    let warn = '';
    try { await admin('POST', `${tok}/done`, { q, prod, by: me.name }); }
    catch { warn = 'The stock is in, but the admin panel did not hear it: tap "Added by hand" on the parts request.'; db.run('UPDATE stk_adds SET told = 0 WHERE at = ? AND pno = ? AND who = ?', at, item.pno, me.name); }
    await billing.pull(true).catch(() => null);
    return { msg: `${item.name}: ${q} ${q === 1 ? 'piece' : 'pieces'} in the ${SW.NAMES[STORE]} now${p ? '' : ' (a new part)'}. Now send it to Saniya on the parts request.`, warn, prod };
  } finally { BUSY.delete(tok); }
}

// the manager's Uploaded vendor bills page: the parts bought outside for job cards and added to stock (last 60 days)
function log(q) {
  table();
  const days = Math.max(1, Math.min(365, Math.floor(Number(q && q.days) || 60)));
  const from = C.ymd(new Date(C.now().getTime() - days * 864e5));
  return { days, rows: db.all('SELECT * FROM stk_adds WHERE at >= ? ORDER BY id DESC LIMIT 300', from).map(r => ({ at: r.at, who: r.who, jc: r.jc, plate: r.plate, model: r.model, pno: r.pno,
    name: r.name, brand: r.brand, q: r.q, mrp: r.mrp, cost: r.cost, gst: r.gst, src: r.src, paid: r.paid, isNew: !!r.isnew, told: !!r.told, ctr: r.ctr })) };
}

module.exports = { info, save, log };
