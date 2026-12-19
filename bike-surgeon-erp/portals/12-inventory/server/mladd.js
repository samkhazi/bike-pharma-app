// server/mladd.js — Add inventory the old way, straight into a parts list, one page:
//   The Moto Lab: the old Moto Lab app's way (Sam 8 Dec 2026, 10:35 + 10:39 PM IST: "जो पुराना ... मोटो लैब ऐप में, वैसा ही ऐड
//   इन्वेंटरी स्टेप चाहिए"; his card "Haan, dono banao"), for The Moto Lab's manager (and the owner).
//   Bike Surgeon: the old inventory's way (Sam 19 Dec 2026, 1:44 + 1:46 PM IST: "सानिया के पोर्टल में ऐड इन्वेंटरी का ऑप्शन चाहिए ...
//   पूरा का पूरा फुल पार्ट वही ऐड कर सकती है ... अगर कोई ब्रांड है तो ऑटोमेटिकली उसका डिस्काउंट आ जाएगा ... वो गणेश को दिखेगा कि सानिया ने
//   ऐड किया है ये पार्ट ... गणेश के पास भी ऑप्शन रहने हैं सारे ... डुप्लीकेट नहीं होने, मेक श्योर"), for Saniya (an Inventory cashier
//   login), the manager (Ganesh) and the owner. An empty Customer / Mechanic / Wholesaler % takes the brand's (Admin > Settings >
//   Workflow > Brand discounts); the Part No. is a must, so a vendor bill of the same part later finds it (flow.js matchOf: stock
//   added to it, no second part); a part no. on a vendor bill that still waits for the manager is told before its pieces go in
//   (they would be counted twice); a part Saniya adds is an alert for the manager and stays in the page's Added here list.
// First the part / serial number is checked, so a part is not added twice. Then the old form (its add-inventory.php +
// product/insert-product.php): Product Name, Description, Brand, Model, MRP, Net Cost Price (The Moto Lab bills at it; Bike
// Surgeon keeps the purchase price there), Tax Rate, Rack Number, Discount % for User / Wholeseller / Mechanic, Stock, Stock
// Alert, Batch Number, Serial Number, Bar Code, HSN Code (the photo is kept in Inventory). Add Product writes one new row into the
// parts list with the columns its own form writes. A part the list has gets Add stock instead: the new pieces (stock + n, the
// billing's own way) and the prices, discounts, alert, rack or HSN that changed.
// Every change is in the stock log (stock_writes) with the name of who did it. The login is the stock login of stockwrite.js
// (it may read the parts, add a part and change only these columns of a part).
'use strict';
const db = require('./db');
const C = require('./clock');
const billing = require('./billing');
const SW = require('./stockwrite');
const inv = require('./inv');

const STORES = ['BS', 'ML'];
const env = k => String(process.env[k] || '').trim();
const fail = (status, msg) => { throw Object.assign(new Error(msg), { status }); };
const S = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const cut = (v, n) => Array.from(S(v)).slice(0, n).join('');
const NAME = store => SW.NAMES[store];
const keyOf = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// a number box: '' = not typed (null), else the number (NaN when it is not one)
const nb = v => { const s = String(v ?? '').replace(/[₹,\s]/g, ''); return s === '' ? null : Number(s); };
const { q, n2 } = SW._;
const rs = v => `₹${n2(v)}`;
const pad = n => String(n).padStart(2, '0');
const ymdHis = () => { const d = C.now(); return `${C.ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const WHOLE = /^-?[0-9]+$/;
const ADMIN = () => (env('ADMIN_URL') || 'http://127.0.0.1:3040').replace(/\/+$/, '');

// ---------------- who adds where
const boss = me => me.role === 'owner' || me.role === 'manager';
const nameKey = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
const saniya = me => !!me && me.role === 'cashier' && /^(saniya|sania)/.test(nameKey(me.name));
function may(me, store) {
  if (!me || (me.only && me.only !== store)) return false;
  // The Moto Lab: its manager (a login kept to The Moto Lab) and the owner
  if (store === 'ML') return me.role === 'owner' || (me.role === 'manager' && me.only === 'ML');
  return store === 'BS' && (boss(me) || saniya(me));
}
const storesOf = me => STORES.filter(s => may(me, s));
function who(me, store = 'ML') {
  if (!may(me, store)) fail(403, store === 'ML' ? "Only The Moto Lab's manager or the owner can do this." : 'Only Saniya, the manager or the owner can add Bike Surgeon parts.');
}
function storeOf(me, s) {
  const mine = storesOf(me), want = String(s || '').toUpperCase();
  if (!mine.length) fail(403, 'Only Saniya, the manager or the owner can add inventory here.');
  return mine.includes(want) ? want : mine[0];
}
// the words of a store's boxes (The Moto Lab keeps the old app's words; Bike Surgeon the words of its bills)
const LBL = store => (store === 'BS'
  ? { mrp: 'MRP', cp: 'Net Cost Price (purchase)', tax: 'GST %', du: 'Customer discount %', dw: 'Wholesaler discount %', dm: 'Mechanic discount %', alert: 'Alert at', rack: 'Rack Number', hsn: 'HSN Code' }
  : { mrp: 'MRP', cp: 'Net Cost Price', tax: 'Tax Rate %', du: 'Discount % for User', dw: 'Discount % for Wholeseller', dm: 'Discount % for Mechanic', alert: 'Stock Alert', rack: 'Rack Number', hsn: 'HSN Code' });

// ---------------- the brands' Customer / Mechanic / Wholesaler % (the admin panel's Brand discounts), kept a minute
let BD = { at: 0, v: null };
async function brandDisc() {
  if (BD.v && Date.now() - BD.at < 60000) return BD.v;
  try {
    const r = await fetch(`${ADMIN()}/api/pub/brand-disc`, { signal: AbortSignal.timeout(4000) });
    const j = r.ok ? await r.json().catch(() => null) : null;
    if (j && j.disc && typeof j.disc === 'object' && !Array.isArray(j.disc)) BD = { at: Date.now(), v: j.disc };
  } catch { /* the admin panel did not answer: no brand discounts this time */ }
  return BD.v || {};
}
const bkey = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
function discOf(m, brand) {
  const k = Object.keys(m || {}).find(x => bkey(x) && bkey(x) === bkey(brand)), d = k && m[k];
  return d && typeof d === 'object' ? { du: Number(d.du) || 0, dm: Number(d.dm) || 0, dw: Number(d.dw) || 0 } : null;
}

// ---------------- the page's list: parts added or stocked here lately (who and when; the manager sees Saniya's)
let MADE = false;
function table() {
  if (MADE) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS inv_adds (id INTEGER PRIMARY KEY, at TEXT NOT NULL, store TEXT NOT NULL, who TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'new', prod INTEGER, pno TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', brand TEXT NOT NULL DEFAULT '', q INTEGER NOT NULL DEFAULT 0,
    mrp REAL, rack TEXT NOT NULL DEFAULT '');
    CREATE INDEX IF NOT EXISTS inv_adds_at ON inv_adds (store, at);`);
  MADE = true;
}
const note = (me, store, kind, prod, pno, name, brand, qty, mrp, rack) => { table(); db.run('INSERT INTO inv_adds (at, store, who, role, kind, prod, pno, name, brand, q, mrp, rack) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
  inv.stamp ? inv.stamp() : C.stamp(C.now()), store, me.name || '', me.role || '', kind, prod, pno || '', name || '', brand || '', Number(qty) || 0, mrp == null ? null : Number(mrp), rack || ''); };
function recent(store) {
  table();
  const from = C.ymd(new Date(C.now().getTime() - 30 * 864e5));
  return db.all(`SELECT a.*, (SELECT p.id FROM parts p WHERE p.store = a.store AND p.old_id = a.prod ORDER BY p.active DESC, p.id DESC LIMIT 1) part
    FROM inv_adds a WHERE a.store = ? AND a.at >= ? ORDER BY a.id DESC LIMIT 40`, store, from)
    .map(r => ({ at: r.at, who: r.who, kind: r.kind, pno: r.pno, name: r.name, brand: r.brand, q: r.q, mrp: r.mrp, rack: r.rack, part: r.part || null }));
}
// the items of vendor bills that still wait (not in the parts list yet) with this part number: their pieces go into stock when
// the manager says Done on the bill
function pending(store, k) {
  if (!k || k.length < 3) return [];
  return db.all(`SELECT l.pno, l.qty, l.rcv, l.dmg, b.no, b.inv_no, v.name vendor FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill LEFT JOIN vendors v ON v.id = b.vendor
    WHERE b.flow = 1 AND b.status != 'CANCELLED' AND b.store = ? AND l.bw != 'done' AND l.pno != '' ORDER BY l.id DESC LIMIT 3000`, store)
    .filter(l => keyOf(l.pno) === k).slice(0, 5)
    .map(l => ({ bill: l.no, invNo: l.inv_no || '', vendor: l.vendor || '', qty: Math.max(0, (l.rcv ?? l.qty) - (l.dmg || 0)) }));
}

async function status(me, s) {
  const store = storeOf(me, s);
  const out = { store, stores: storesOf(me).map(id => ({ id, name: NAME(id) })), on: SW.isOn(store), ready: SW.ready(store), name: NAME(store), gst: inv.gstSlabs(), cost: boss(me) };
  if (store === 'BS') Object.assign(out, { disc: await brandDisc(), recent: recent(store) });
  return out;
}

const OUT = (p, me) => ({ id: p.id, store: p.store, prod: Number(p.old_id), pno: p.pno, name: p.name, brand: p.brand, model: p.model, stock: p.stock, alert: p.alert,
  mrp: p.mrp, ...(boss(me) ? { sell: p.sell != null ? p.sell : p.cost } : {}), gst: p.gst, rack: p.rack, hsn: p.hsn, bar: p.bar, batch: p.batch, descr: p.descr });

// The parts of a parts list (Inventory's copy of it, with the billing's id) for a part / serial number, a bar code or a name:
// the same number first, then the most in stock
function find(me, text, s) {
  const store = storeOf(me, s);
  const t = cut(text, 80), k = keyOf(t);
  if (t.length < 2) return { rows: [], q: t, store, pend: [] };
  const like = `%${t.replace(/[%_]/g, ' ')}%`, klike = k.length >= 2 ? `%${k}%` : null;
  const rows = db.all(`SELECT *, CASE WHEN pkey = ? OR replace(replace(upper(bar), ' ', ''), '-', '') = ? THEN 0 ELSE 1 END AS ord FROM parts
    WHERE store = ? AND active = 1 AND old_id IS NOT NULL AND ((? IS NOT NULL AND pkey LIKE ?) OR name LIKE ? OR bar LIKE ? OR model LIKE ?)
    ORDER BY ord, stock DESC, name LIMIT 10`, k, k, store, klike, klike, like, like, like);
  return { rows: rows.map(p => ({ ...OUT(p, me), exact: p.ord === 0 })), q: t, on: SW.isOn(store), store, pend: store === 'BS' ? pending(store, k) : [] };
}

// One part, read from the parts list itself (Inventory's copy keeps no discounts for it)
const COLS = { id: 'id', n: 'name', d: 'description', br: 'brand', mo: 'model', mrp: 'gross_selling_price', cp: 'net_cost_price', tax: 'tax_rate',
  du: 'discount_to_user', dw: 'discount_to_wholeseller', dm: 'discount_to_mechanic', st: 'stock', al: 'stock_alert_on', bat: 'batch_no', sn: 'serial_no',
  bar: 'bar_code', hsn: 'hsn', rack: 'rack' };
async function rowOf(prod, have, store) {
  const c = Object.entries(COLS).filter(([, col]) => have.has(col));
  const out = await SW._.run(store, `SELECT JSON_OBJECT(${c.map(([k, col]) => `'${k}', \`${col}\``).join(', ')}) FROM \`cms_products\` WHERE id = ${Number(prod)};`);
  const line = out.split('\n').find(l => l.trim());
  if (!line) return null;
  try { return JSON.parse(line); } catch { return null; }
}
// a part of a parts list this login adds into (only: The Moto Lab's Edit Product)
function ours(me, id, only) {
  const p = db.one("SELECT * FROM parts WHERE id = ? AND store IN ('BS', 'ML') AND old_id IS NOT NULL", Number(id));
  if (!p || (only && p.store !== only)) fail(404, `Part not found in ${NAME(only || (p && p.store) || 'BS')}.`);
  who(me, p.store);
  return p;
}
const vals = r => ({ name: S(r.n), descr: S(r.d), brand: S(r.br), model: S(r.mo), mrp: billing.money(r.mrp), cp: billing.money(r.cp), tax: billing.fl(r.tax),
  du: billing.fl(r.du), dw: billing.fl(r.dw), dm: billing.fl(r.dm), stock: S(r.st), alert: Math.trunc(billing.fl(r.al)), batch: S(r.bat), sn: S(r.sn), bar: S(r.bar),
  hsn: S(r.hsn), rack: S(r.rack) });
async function part(me, id) {
  const p = ours(me, id);
  if (!SW.ready(p.store)) fail(409, `${NAME(p.store)} cannot be read from here: the stock login is not set.`);
  const r = await rowOf(p.old_id, await SW._.cols(p.store), p.store);
  if (!r) fail(404, `${p.name} is not in ${NAME(p.store)} any more.`);
  const v = vals(r);
  if (!boss(me)) delete v.cp;   // the cashier sees no cost (the parts list shows her none either)
  return { part: { id: p.id, store: p.store, prod: Number(p.old_id), pno: p.pno, ...v }, on: SW.isOn(p.store) };
}

// ---------------- Edit product (Sam 19 Dec 2026 6:36 PM IST: "इन्वेंट्री में ... सबको फुल एडिट का ऑप्शन देना है ... क्वांटिटी भी एडिट
// कर पाए, रैक एडिट कर पाए ... नाम भी ... पार्ट नंबर एडिट कर सकते हैं पूरा ... स्टॉक डिक्रीज ... खाली गणेश"): a Bike Surgeon part is
// edited by every Inventory login (the counters, the supervisor, the cashiers, the store keeper, the accountant, the manager, the
// owner): name, part no., brand, model, description, bar code, batch, rack, HSN, alert, MRP and more stock. Only the manager
// (Ganesh) and the owner lower the stock (to 0 too) and change the purchase price, the GST and the Customer / Mechanic /
// Wholesaler %. A Moto Lab part keeps its own rule: its manager and the owner, every box.
const editor = (me, store) => !!me && me.role !== 'feed' && !(me.only && me.only !== store) && (store === 'ML' ? may(me, 'ML') : store === 'BS');
function editable(me, id) {
  const p = db.one("SELECT * FROM parts WHERE id = ? AND store IN ('BS', 'ML') AND old_id IS NOT NULL", Number(id));
  if (!p || (me.only && p.store !== me.only)) fail(404, 'Part not found in the parts list.');
  if (!editor(me, p.store)) fail(403, p.store === 'ML' ? "Only The Moto Lab's manager or the owner can do this." : 'This login cannot change parts.');
  return p;
}
async function full(me, id) {
  const p = editable(me, id);
  if (!SW.ready(p.store)) fail(409, `${NAME(p.store)} cannot be read from here: the stock login is not set.`);
  const r = await rowOf(p.old_id, await SW._.cols(p.store), p.store);
  if (!r) fail(404, `${p.name} is not in ${NAME(p.store)} any more.`);
  const v = vals(r);
  if (!boss(me)) delete v.cp;   // only the manager and the owner see and change the purchase price
  return { part: { id: p.id, store: p.store, prod: Number(p.old_id), pno: p.pno, ...v }, on: SW.isOn(p.store), boss: boss(me), why: inv.STOCK_WHY };
}

// ---------------- the old form's checks (required: Product Name, Description, Brand, Model, MRP, Net Cost Price, Tax Rate,
// Rack Number, Stock; the rest may stay empty and go in as 0 / '' the way its insert-product.php writes them). Bike Surgeon: the
// Part No. (serial number) is a must, the Model may stay empty and an empty Description is the name.
const pctOk = (v, label) => { if (v != null && !(Number.isFinite(v) && v >= 0 && v <= 100)) fail(400, `${label} must be a number from 0 to 100.`); };
function form(b, store) {
  const bs = store === 'BS', L = LBL(store);
  const x = { name: cut(b.name, 160), descr: cut(b.descr, 400), brand: cut(b.brand, 60), model: cut(b.model, 200), mrp: nb(b.mrp), cp: nb(b.cp), tax: nb(b.tax),
    rack: cut(b.rack, 20), du: nb(b.du), dw: nb(b.dw), dm: nb(b.dm), stock: nb(b.stock), alert: nb(b.alert), batch: cut(b.batch, 60), sn: cut(b.sn, 100),
    bar: cut(b.bar, 100), hsn: cut(b.hsn, 12).replace(/\s/g, '') };
  if (!x.name) fail(400, 'Type the Product Name.');
  if (bs && !x.descr) x.descr = cut(x.name, 400);
  if (!x.descr) fail(400, 'Type the Description.');
  if (!x.brand) fail(400, 'Type the Brand.');
  if (bs) x.brand = x.brand.toUpperCase();
  if (!x.model && !bs) fail(400, 'Type the Model.');
  if (bs && !x.sn) fail(400, 'Type the Part No.: a vendor bill of this part finds it by this number, so it is not added twice.');
  if (!(Number.isFinite(x.mrp) && x.mrp > 0)) fail(400, 'Type the MRP of one piece.');
  if (!(Number.isFinite(x.cp) && x.cp > 0)) fail(400, bs ? 'Type the Net Cost Price: the purchase price of one piece, with GST.' : 'Type the Net Cost Price of one piece.');
  if (x.cp > x.mrp + 0.004) fail(400, 'The Net Cost Price cannot be more than the MRP.');
  if (!(x.tax != null && inv.gstSlabs().includes(x.tax))) fail(400, bs ? 'Pick the GST %.' : 'Pick the Tax Rate.');
  if (!x.rack) fail(400, 'Type the Rack Number.');
  if (!(x.stock != null && Number.isInteger(x.stock) && x.stock >= 0 && x.stock <= 99999)) fail(400, 'Type the Stock: whole pieces, 0 or more.');
  pctOk(x.du, L.du); pctOk(x.dw, L.dw); pctOk(x.dm, L.dm);
  if (x.alert != null && !(Number.isInteger(x.alert) && x.alert >= 0 && x.alert <= 9999)) fail(400, `${L.alert} must be a whole number, 0 or more.`);
  return x;
}
// the parts the list has with the same serial number or bar code
function dups(x, store, me) {
  const ks = [...new Set([keyOf(x.sn), keyOf(x.bar)].filter(k => k.length >= 2))];
  if (!ks.length) return [];
  const m = ks.map(() => '?').join(', ');
  return db.all(`SELECT * FROM parts WHERE store = ? AND active = 1 AND old_id IS NOT NULL AND (pkey IN (${m}) OR replace(replace(upper(bar), ' ', ''), '-', '') IN (${m}))
    ORDER BY stock DESC LIMIT 5`, store, ...ks, ...ks).map(p => OUT(p, me));
}
const log = (me, store, prod, pno, name, what, oldV, newV) => db.run('INSERT INTO stock_writes (at, who, bill, line, store, prod, pno, name, what, old, new) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
  inv.stamp ? inv.stamp() : C.stamp(C.now()), me.name || '', null, null, store, prod, pno, name, what, oldV == null ? null : String(oldV), newV == null ? null : String(newV));
const busy = new Set();
const lock = async (k, fn) => {
  if (busy.has(k)) fail(409, 'It is being saved just now.');
  busy.add(k);
  try { return await fn(); } finally { busy.delete(k); }
};
const unknown = (e, store) => { if (e.killed) fail(409, `${NAME(store)} did not answer in time: look at the part there before you try again.`); throw e; };
const OFF = store => `Writing into ${NAME(store)} is off (Settings > Purchase bills into the parts list). Nothing was saved.`;
const SHOP = store => (store === 'ML' ? 'The Moto Lab' : 'Bike Surgeon');

// Add Product: one new row, the columns the old form's insert writes (and 0 / '' / now in any other column a row must fill)
async function addNew(me, b) {
  const store = storeOf(me, b.store);
  who(me, store);
  if (!SW.isOn(store)) fail(409, OFF(store));
  const x = form(b, store);
  return lock(`new:${store}:${keyOf(x.sn) || keyOf(x.bar) || keyOf(x.name)}`, async () => {
    await billing.pull(true).catch(() => null);   // the parts list as it is now
    const same = dups(x, store, me);
    if (same.length && !b.anyway) throw Object.assign(new Error(`${same[0].name} (${same[0].pno}) is in ${NAME(store)} already, stock ${same[0].stock}. Add stock to it, or add a new part anyway.`), { status: 409, extra: { dup: same } });
    // Bike Surgeon: pieces on a vendor bill that still waits for the manager go in with that bill: told first (not counted twice)
    const pend = store === 'BS' && x.stock > 0 && !b.pendOk ? pending(store, keyOf(x.sn)) : [];
    if (pend.length) throw Object.assign(new Error(`${x.sn} is on vendor bill ${pend[0].bill} (${pend[0].vendor || 'vendor'}, ${pend[0].qty} pcs) that waits for the manager: its pieces go into stock when the manager says Done on that bill.`), { status: 409, extra: { pend } });
    // Bike Surgeon: an empty Customer / Mechanic / Wholesaler % is the brand's (Admin > Settings > Workflow > Brand discounts)
    if (store === 'BS') { const d = discOf(await brandDisc(), x.brand); if (d) for (const k of ['du', 'dm', 'dw']) if (x[k] == null) x[k] = d[k]; }
    const have = await SW._.cols(store);
    const row = { serial_no: x.sn, name: x.name, description: x.descr, brand: x.brand, model: x.model, stock: String(x.stock), rack: x.rack,
      gross_selling_price: n2(x.mrp), net_cost_price: n2(x.cp), tax_rate: n2(x.tax), discount_to_user: n2(x.du || 0), discount_to_wholeseller: n2(x.dw || 0),
      discount_to_mechanic: n2(x.dm || 0), stock_alert_on: String(x.alert || 0), batch_no: x.batch, bar_code: x.bar, hsn: x.hsn, image: '',
      added_by_id: '0', added_by_name: me.name || 'Inventory', added_at: ymdHis() };
    // Bike Surgeon's bills read the prices with GST (the way a vendor bill's new part goes in: stockwrite.js)
    if (store === 'BS') Object.assign(row, { gst_included: 'yes', image1: '', image2: '' });
    for (const [c, t] of have.req || []) if (!(c in row) && c !== 'id') row[c] = /int|dec|float|double|num|bit|real/.test(t) ? '0' : t === 'date' ? ymdHis().slice(0, 10) : /date|time/.test(t) ? ymdHis() : t === 'year' ? ymdHis().slice(0, 4) : '';
    const cs = Object.keys(row).filter(c => have.has(c));
    let out;
    try {
      out = await SW._.run(store, ['START TRANSACTION;', `INSERT INTO \`cms_products\` (${cs.map(c => `\`${c}\``).join(', ')}) VALUES (${cs.map(c => q(row[c])).join(', ')});`,
        "SELECT 'N', LAST_INSERT_ID();", 'COMMIT;'].join('\n'));
    } catch (e) { unknown(e, store); }
    const prod = Number((out.split('\n').map(l => l.split('\t')).find(l => l[0] === 'N') || [])[1]);
    if (!(prod > 0)) fail(409, `${NAME(store)} saved the part but did not give its number: look at the part there before you add it again.`);
    const pno = x.sn || x.bar || `OLD-${prod}`, L = LBL(store);
    db.tx(() => {
      log(me, store, prod, pno, x.name, 'New part', '—', `${x.name} (${pno}), stock ${x.stock}, MRP ${rs(x.mrp)}, ${store === 'BS' ? 'purchase' : 'Net Cost Price'} ${rs(x.cp)}, rack ${x.rack}${store === 'BS' ? `, ${L.du} ${n2(x.du || 0)} / ${L.dm} ${n2(x.dm || 0)} / ${L.dw} ${n2(x.dw || 0)}` : ''}`);
      note(me, store, 'new', prod, pno, x.name, x.brand, x.stock, x.mrp, x.rack);
    });
    inv.audit(me, `add inventory (${SHOP(store)})`, `${x.name} (${pno}) · stock ${x.stock} · MRP ${rs(x.mrp)} · Net Cost Price ${rs(x.cp)}${same.length ? ' · added although the same number is in the list' : ''}${b.pendOk ? ' · added with pieces although a waiting vendor bill has this part no.' : ''}`);
    await billing.pull(true).catch(() => null);
    const mine = db.one('SELECT id FROM parts WHERE store = ? AND old_id = ? ORDER BY active DESC, id DESC LIMIT 1', store, prod);
    // the manager sees the parts Saniya adds (Sam 19 Dec 1:46 PM IST)
    if (!boss(me)) inv.addAlert('newpart', mine ? mine.id : '', `${me.name || 'Inventory'} added a new part: ${x.name} (${pno}) · ${x.brand} · stock ${x.stock} · MRP ${rs(x.mrp)} · rack ${x.rack}`,
      { roles: 'owner,manager', key: `np:${store}:${prod}`, store });
    return { msg: `${x.name} added to ${NAME(store)}: stock ${x.stock}.`, id: mine ? mine.id : null, prod };
  });
}

// Add stock to a part the list has: the new pieces, and the values that changed. name, description, brand, model, batch, serial
// number and bar code stay as they are (the stock login may not change them)
const money = v => billing.money(v), fl = v => billing.fl(v), whole = v => Math.trunc(billing.fl(v));
const CH = [['mrp', 'gross_selling_price', money, rs], ['cp', 'net_cost_price', money, rs], ['tax', 'tax_rate', fl, n2],
  ['du', 'discount_to_user', fl, n2], ['dw', 'discount_to_wholeseller', fl, n2],
  ['dm', 'discount_to_mechanic', fl, n2], ['alert', 'stock_alert_on', whole, v => String(whole(v))]];
async function addStock(me, id, b) {
  const p = ours(me, id), store = p.store, L = LBL(store);
  if (!SW.isOn(store)) fail(409, OFF(store));
  const n = nb(b.qty);
  if (!(n != null && Number.isInteger(n) && n >= 0 && n <= 99999)) fail(400, 'How many pieces came in? Whole pieces, 0 or more.');
  return lock(`stk:${store}:${p.old_id}`, async () => {
    const have = await SW._.cols(store);
    const r = await rowOf(p.old_id, have, store);
    if (!r) fail(409, `${p.name} is not in ${NAME(store)} any more.`);
    const o = vals(r), set = [], logs = [];
    const add = (what, a, z) => logs.push([what, a, z]);
    // the new values: a box left empty keeps the old value (the cashier sees and changes no cost)
    const nv = {};
    for (const [k] of CH) nv[k] = b[k] == null || String(b[k]).trim() === '' ? null : nb(b[k]);
    if (!boss(me)) nv.cp = null;
    const mrp = nv.mrp != null ? nv.mrp : o.mrp, cp = nv.cp != null ? nv.cp : o.cp;
    if (nv.mrp != null && !(Number.isFinite(nv.mrp) && nv.mrp > 0)) fail(400, 'Type the MRP of one piece.');
    if (nv.cp != null && !(Number.isFinite(nv.cp) && nv.cp > 0)) fail(400, 'Type the Net Cost Price of one piece.');
    if ((nv.mrp != null || nv.cp != null) && cp > mrp + 0.004) fail(400, boss(me) ? 'The Net Cost Price cannot be more than the MRP.' : 'This MRP is below the part\'s purchase price: ask the manager.');
    if (nv.tax != null && !inv.gstSlabs().includes(nv.tax)) fail(400, store === 'BS' ? 'Pick the GST %.' : 'Pick the Tax Rate.');
    pctOk(nv.du, L.du); pctOk(nv.dw, L.dw); pctOk(nv.dm, L.dm);
    if (nv.alert != null && !(Number.isInteger(nv.alert) && nv.alert >= 0 && nv.alert <= 9999)) fail(400, `${L.alert} must be a whole number, 0 or more.`);
    const raw = { mrp: r.mrp, cp: r.cp, tax: r.tax, du: r.du, dw: r.dw, dm: r.dm, alert: r.al };
    for (const [k, col, read, show] of CH) {
      if (nv[k] == null || !have.has(col)) continue;
      const was = raw[k], empty = was == null || String(was).trim() === '';
      if (!empty && Math.abs(read(was) - nv[k]) < 0.005) continue;
      set.push(`\`${col}\` = ${q(k === 'alert' ? String(Math.trunc(nv[k])) : n2(nv[k]))}`);
      add(L[k], empty ? '—' : show(was), show(nv[k]));
    }
    for (const [k, col, len] of [['rack', 'rack', 20], ['hsn', 'hsn', 12]]) {
      if (b[k] == null || !have.has(col)) continue;
      const v = k === 'hsn' ? cut(b[k], len).replace(/\s/g, '') : cut(b[k], len);
      if (k === 'rack' && !v) fail(400, 'Type the Rack Number.');
      if (v === o[k]) continue;
      set.push(`\`${col}\` = ${q(v)}`);
      add(L[k], o[k] || '—', v || '—');
    }
    const empty = o.stock === '';
    if (n > 0) {
      if (!empty && !WHOLE.test(o.stock)) fail(409, `${NAME(store)} has "${o.stock.slice(0, 20)}" as the stock of ${p.name}: not a number. Correct it there first.`);
      const before = empty ? 0 : Number(o.stock);
      set.unshift(`\`stock\` = ${empty ? q(String(n)) : `CAST(TRIM(\`stock\`) AS SIGNED) + ${n}`}`);
      logs.unshift(['Stock', String(before), `${before + n} (+${n})`]);
    }
    if (!set.length) fail(400, 'Nothing to save: type the pieces that came in, or change a value.');
    const where = n > 0 ? (empty ? " AND (`stock` IS NULL OR TRIM(`stock`) = '')" : " AND TRIM(`stock`) REGEXP '^-?[0-9]+$'") : '';
    try {
      await SW._.run(store, ['START TRANSACTION;', `UPDATE \`cms_products\` SET ${set.join(', ')} WHERE id = ${Number(p.old_id)}${where};`,
        // the row must have changed (not gone, its stock still a whole number): else nothing is saved
        'INSERT INTO `cms_products` (`id`) SELECT MIN(`id`) FROM `cms_products` HAVING ROW_COUNT() <> 1;', 'COMMIT;'].join('\n'));
    } catch (e) {
      if (!e.killed && /duplicate entry/i.test(e.message)) fail(409, `${p.name} changed in ${NAME(store)} just now. Open it again and try again.`);
      unknown(e, store);
    }
    const name = o.name || p.name;
    db.tx(() => {
      for (const [what, a, z] of logs) log(me, store, Number(p.old_id), p.pno, name, what, a, z);
      if (n > 0) note(me, store, 'stock', Number(p.old_id), p.pno, name, o.brand || p.brand, n, mrp, nv.rack != null ? nv.rack : o.rack);
    });
    inv.audit(me, `add stock (${SHOP(store)})`, `${name} (${p.pno}) · ${logs.map(([w, a, z]) => `${w}: ${a} → ${z}`).join(' · ')}`.slice(0, 1000));
    await billing.pull(true).catch(() => null);
    const st = n > 0 ? ` Stock now ${(empty ? 0 : Number(o.stock)) + n}.` : '';
    return { msg: `${name}: ${n > 0 ? `+${n} ${n === 1 ? 'piece' : 'pieces'}` : 'saved'}.${st}`, id: p.id };
  });
}

// ---------------- Edit Product (Sam 8 Dec 11:14 PM IST: "सारे प्रोडक्ट एडिट ऑप्शन ... पार्ट लिस्ट में अगर मैं डबल क्लिक करता हूँ
// तो एडिट होना चाहिए"): every box of the old app's edit-inventory.php, the stock too (set to the counted number). Only what changed
// is written, in one go, and only while the stock is still the one shown on the form (else a bill came in between: nothing is saved).
// The Moto Lab's parts only.
const TXT = [['name', 'name', 'Product Name', 160], ['descr', 'description', 'Description', 400], ['brand', 'brand', 'Brand', 60], ['model', 'model', 'Model', 200],
  ['batch', 'batch_no', 'Batch Number', 60], ['sn', 'serial_no', 'Serial Number', 100], ['bar', 'bar_code', 'Bar Code', 100]];
// Bike Surgeon's words for the same boxes (its part number is the serial number)
const TXT_BS = { name: 'Part name', descr: 'Description', brand: 'Brand', model: 'Model', batch: 'Batch', sn: 'Part No.', bar: 'Bar code' };
const NEED = new Set(['name', 'descr', 'brand', 'model']);   // the old form's must-boxes: empty only when they were empty before
const NEED_BS = new Set(['name', 'brand', 'sn']);             // Bike Surgeon: a vendor bill finds the part by its Part No.
const BOSS_ONLY = new Set(['cp', 'tax', 'du', 'dw', 'dm']);   // Bike Surgeon: only the manager and the owner change these
const EDIT_OFF = 'Changing the name, description, brand, model, batch, part / serial number or bar code is not switched on on the server yet: the owner runs  bash /root/bs-erp-update.sh stock  once. Nothing was saved.';
async function edit(me, id, b) {
  const p = editable(me, id), store = p.store, L = LBL(store), bs = store === 'BS', big = boss(me);
  if (!SW.isOn(store)) fail(409, OFF(store));
  // what this login may change: a box it may not change is left as it is (its form does not show it)
  const has = k => b[k] != null && !(bs && !big && BOSS_ONLY.has(k));
  return lock(`stk:${store}:${p.old_id}`, async () => {
    const have = await SW._.cols(store);
    const r = await rowOf(p.old_id, have, store);
    if (!r) fail(409, `${p.name} is not in ${NAME(store)} any more.`);
    const o = vals(r), set = [], logs = [], add = (what, a, z) => logs.push([what, a, z]);
    // the stock on the form must still be the stock of the part (a bill or Add stock may have changed it meanwhile); Bike
    // Surgeon sells all day, so there only when the stock itself is changed
    const was = b.was == null ? o.stock : S(b.was);
    if (was !== o.stock && (!bs || b.stock != null)) throw Object.assign(new Error(`The stock of ${o.name || p.name} changed just now: ${was || '0'} → ${o.stock || '0'} (a bill or Add stock). Look at it and save again.`), { status: 409, extra: { stock: o.stock } });
    for (const [k, col, label0, len] of TXT) {
      if (b[k] == null || !have.has(col)) continue;
      const label = bs ? TXT_BS[k] : label0;
      let v = cut(b[k], len);
      if (bs && k === 'brand') v = v.toUpperCase();
      if (v === o[k]) continue;
      if (!v && (bs ? NEED_BS : NEED).has(k)) fail(400, `Type the ${label}.`);
      set.push(`\`${col}\` = ${q(v)}`);
      add(label, o[k] || '—', v || '—');
    }
    // the numbers: MRP, Net Cost Price and Tax Rate must stay filled; an empty discount or alert box = 0
    const nv = {};
    for (const [k] of CH) { const e = !has(k) || String(b[k]).trim() === ''; nv[k] = !has(k) ? null : e ? (['du', 'dw', 'dm', 'alert'].includes(k) ? 0 : NaN) : nb(b[k]); }
    if (nv.mrp != null && !(Number.isFinite(nv.mrp) && nv.mrp > 0)) fail(400, 'Type the MRP of one piece.');
    if (nv.mrp != null && nv.mrp > 1000000) fail(400, 'This MRP is too big. Check the number.');
    if (nv.cp != null && !(Number.isFinite(nv.cp) && nv.cp > 0)) fail(400, 'Type the Net Cost Price of one piece.');
    const mrp = nv.mrp != null ? nv.mrp : o.mrp, cp = nv.cp != null ? nv.cp : o.cp;
    if ((nv.mrp != null || nv.cp != null) && cp > mrp + 0.004) fail(400, big ? 'The Net Cost Price cannot be more than the MRP.' : `This MRP is below the purchase price of ${o.name || p.name}. Check the MRP on the box. If it is right, Ganesh or the owner changes it.`);
    if (nv.tax != null && !(Number.isFinite(nv.tax) && (inv.gstSlabs().includes(nv.tax) || Math.abs(nv.tax - o.tax) < 0.005))) fail(400, bs ? 'Pick the GST %.' : 'Pick the Tax Rate.');
    pctOk(nv.du, L.du); pctOk(nv.dw, L.dw); pctOk(nv.dm, L.dm);
    if (nv.alert != null && !(Number.isInteger(nv.alert) && nv.alert >= 0 && nv.alert <= 9999)) fail(400, `${bs ? 'Alert at' : 'Stock Alert'} must be a whole number, 0 or more.`);
    const raw = { mrp: r.mrp, cp: r.cp, tax: r.tax, du: r.du, dw: r.dw, dm: r.dm, alert: r.al };
    for (const [k, col, read, show] of CH) {
      if (nv[k] == null || !have.has(col)) continue;
      const w = raw[k], empty = w == null || String(w).trim() === '';
      if (empty ? nv[k] === 0 && ['du', 'dw', 'dm', 'alert'].includes(k) : Math.abs(read(w) - nv[k]) < 0.005) continue;
      set.push(`\`${col}\` = ${q(k === 'alert' ? String(Math.trunc(nv[k])) : n2(nv[k]))}`);
      add(L[k], empty ? '—' : show(w), show(nv[k]));
    }
    for (const [k, col, len] of [['rack', 'rack', 20], ['hsn', 'hsn', 12]]) {
      if (b[k] == null || !have.has(col)) continue;
      const v = k === 'hsn' ? cut(b[k], len).replace(/\s/g, '') : cut(b[k], len);
      if (v === o[k]) continue;
      if (k === 'rack' && !v) fail(400, 'Type the Rack Number.');
      set.push(`\`${col}\` = ${q(v)}`);
      add(L[k], o[k] || '—', v || '—');
    }
    // the stock: the counted number, set as it is (Bike Surgeon: with the reason, as the stock pencil; lower only by the
    // manager and the owner)
    let stockTo = null, before = null, why = '';
    if (b.stock != null) {
      const n = nb(b.stock);
      if (!(n != null && Number.isInteger(n) && n >= 0 && n <= 99999)) fail(400, 'Type the Stock: whole pieces, 0 or more.');
      if (String(n) !== o.stock) {
        if (bs) {
          before = o.stock === '' ? 0 : WHOLE.test(o.stock) ? Number(o.stock) : null;
          const down = before == null || n < before;
          if (down && !inv.STOCK_DOWN.includes(me.role)) fail(403, before == null ? `${NAME(store)} has "${o.stock.slice(0, 20)}" as the stock of ${o.name || p.name}: not a number. Ganesh or the owner corrects it.` : `Only Ganesh (the manager) or the owner can lower the stock (${before} → ${n}). Ask Ganesh.`);
          if (!inv.STOCK_WHY.includes(b.why)) fail(400, `Pick why the stock changes: ${inv.STOCK_WHY.join(', ')}.`);
          const nt = cut(b.note, 300);
          if (!nt && (down || ['Other', 'Lost / missing', 'Wrong entry'].includes(b.why))) fail(400, down ? 'Write a short note: why is the stock less?' : 'Write a short note for this reason.');
          why = `${b.why}${nt ? ': ' + nt : ''}`;
        }
        stockTo = n;
        set.unshift(`\`stock\` = ${q(String(n))}`);
        const d = before == null ? null : n - before;
        logs.unshift(['Stock (set)', o.stock || '0', bs ? `${n}${d == null ? '' : ` (${d > 0 ? '+' : ''}${d})`} · ${why}`.slice(0, 400) : String(n)]);
      }
    }
    if (!set.length) fail(400, 'Nothing changed.');
    // a serial number or bar code that another part of the list has
    const sn = b.sn != null ? cut(b.sn, 100) : o.sn, bar = b.bar != null ? cut(b.bar, 100) : o.bar;
    if ((sn !== o.sn || bar !== o.bar) && !b.anyway) {
      const same = dups({ sn: sn !== o.sn ? sn : '', bar: bar !== o.bar ? bar : '' }, store, me).filter(x => x.id !== p.id);
      if (same.length) throw Object.assign(new Error(`${same[0].name} (${same[0].pno}) has this number already, stock ${same[0].stock}. Save anyway?`), { status: 409, extra: { dup: same } });
    }
    // only while the row's stock is the one read: else nothing is saved (the duplicate id stops the transaction)
    const guard = o.stock === '' ? " AND (`stock` IS NULL OR TRIM(`stock`) = '')" : ` AND TRIM(\`stock\`) = ${q(o.stock)}`;
    try {
      await SW._.run(store, ['START TRANSACTION;', `UPDATE \`cms_products\` SET ${set.join(', ')} WHERE id = ${Number(p.old_id)}${guard};`,
        'INSERT INTO `cms_products` (`id`) SELECT MIN(`id`) FROM `cms_products` HAVING ROW_COUNT() <> 1;', 'COMMIT;'].join('\n'));
    } catch (e) {
      if (!e.killed && /command denied/i.test(e.message)) fail(409, EDIT_OFF);
      if (!e.killed && /duplicate entry/i.test(e.message)) fail(409, `${p.name} changed in ${NAME(store)} just now. Open it again and save again.`);
      unknown(e, store);
    }
    const name = b.name != null && cut(b.name, 160) ? cut(b.name, 160) : o.name || p.name;
    db.tx(() => { for (const [what, a, z] of logs) log(me, store, Number(p.old_id), sn || bar || p.pno, name, what, a, z); });
    inv.audit(me, `edit product (${SHOP(store)})`, `${name} (${sn || bar || p.pno}) · ${logs.map(([w, a, z]) => `${w}: ${a} → ${z}`).join(' · ')}`.slice(0, 1000));
    // the owner hears of a big stock change by hand and a big MRP jump, as from the pencils
    if (bs) {
      const pp = { ...p, name, pno: sn || p.pno, cost: o.cp || p.cost, mrp };
      if (stockTo != null && before != null) inv.stockAlert(me, pp, before, stockTo, why);
      if (nv.mrp != null && Math.abs(nv.mrp - o.mrp) >= 0.005) inv.mrpAlert(me, pp, o.mrp, nv.mrp);
    }
    await billing.pull(true).catch(() => null);
    const mine = db.one('SELECT id FROM parts WHERE store = ? AND old_id = ? ORDER BY active DESC, id DESC LIMIT 1', store, Number(p.old_id));
    return { msg: `${name}: saved (${logs.length} change${logs.length === 1 ? '' : 's'})${stockTo != null ? `, stock now ${stockTo}` : ''}.`, id: mine ? mine.id : p.id };
  });
}
// the part of a Moto Lab parts list number (The Moto Lab panel's Stock page opens its Edit here)
function byProd(me, prod) {
  who(me, 'ML');
  const p = db.one('SELECT id FROM parts WHERE store = ? AND old_id = ? ORDER BY active DESC, id DESC LIMIT 1', 'ML', Number(prod) || 0);
  if (!p) fail(404, `Part not found in ${NAME('ML')}.`);
  return part(me, p.id);
}

module.exports = { status, find, part, full, addNew, addStock, edit, byProd, who, may, storesOf, editor };
