// Every API endpoint (docs/API.md). Reads answer data; each change answers {ok, msg, ...} and the page loads fresh data.
'use strict';
const express = require('express');
const crypto = require('node:crypto');
const db = require('./db');
const auth = require('./auth');
const inv = require('./inv');
const csv = require('./csv');
const links = require('./links');
const C = require('./clock');
const { seed } = require('./seed');
const flow = require('./flow');
const reader = require('./reader');
const billing = require('./billing');
const SW = require('./stockwrite');
const stk = require('./stkadd');
const mladd = require('./mladd');
const transfers = require('./transfers');
const BF = require('./billfiles');
const blocks = require('./blocks');

const router = express.Router();
const { httpError } = inv;

function clock() {
  const d = C.now();
  return { today: C.ymd(d), dmy: C.dmy(d), now: C.clock(d), long: C.long(d), ms: d.getTime(), tz: process.env.TZ || 'Asia/Kolkata', frozen: !!process.env.DEMO_CLOCK };
}
const wrap = fn => async (req, res, next) => { try { const out = await fn(req, res); if (out !== undefined && !res.headersSent) res.json(out); } catch (e) { next(e); } };

// ---- who is calling: a signed-in login, or another portal's server (X-Feed-Key)
// FEED_KEYS = "cashier:k1,counter:k2,desk:k3,motolab:k4,..." (one key per sender; the key names the portal), or the shared FEED_KEY + X-Portal.
const FEED_PORTALS = { cashier: 'Cashier portal', counter: 'Counter staff portal', desk: 'Workshop desk portal', motolab: 'The Moto Lab portal', supervisor: 'Supervisor portal', spares: 'Spares Manager portal', admin: 'Admin panel', accounts: 'Accountant panel', billing: 'Old billing site' };
function feedActor(req) {
  const key = String(req.headers['x-feed-key'] || '');
  const keys = Object.fromEntries(String(process.env.FEED_KEYS || '').split(',').map(x => x.trim().split(':')).filter(x => x.length === 2 && x[0] && x[1]).map(([p, k]) => [k, p]));
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const own = Object.entries(keys).find(([k]) => key && same(k, key));
  const shared = process.env.FEED_KEY && key && same(process.env.FEED_KEY, key);
  if (!own && !shared) throw httpError(401, 'Wrong or missing feed key.');
  const portal = own ? own[1] : String(req.headers['x-portal'] || '');
  if (!FEED_PORTALS[portal]) throw httpError(400, `X-Portal must be one of: ${Object.keys(FEED_PORTALS).join(', ')}.`);
  return { id: null, name: String(req.headers['x-by'] || '').trim().slice(0, 60) || FEED_PORTALS[portal], role: 'feed', portal };
}
function me(req) {
  if (req.headers['x-feed-key'] !== undefined) return feedActor(req);
  const raw = auth.readCookie(req);
  if (raw) {
    const a = db.one('SELECT a.* FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token = ? AND s.expires_at > ? AND a.active = 1', auth.sha(raw), new Date().toISOString());
    if (a) return auth.publicAccount(a);
  }
  throw httpError(401, 'Please sign in.');
}
const ALL = ['owner', 'manager', 'store', 'accountant'], STAFF = ['owner', 'manager', 'store'], BOSS = ['owner', 'manager'];
// Inventory 2.0 roles see only their own pages (and the parts list without costs)
const EVERY = [...ALL, 'cashier', 'supervisor', 'counter'];
const LABEL = { owner: 'the owner', manager: 'the manager', store: 'the store keeper', accountant: 'the accountant', cashier: 'the cashier', supervisor: 'the supervisor', counter: 'the counter staff' };
// A read or a change, for these roles
const can = (roles, fn) => wrap((req, res) => {
  const m = me(req);
  if (m.role === 'feed' || !roles.includes(m.role)) throw httpError(403, `Only ${roles.map(r => LABEL[r]).join(' or ')} can do this.`);
  if (m.only) oneStore(m, req);
  return fn(m, req, res);
});
// Sam 8 Dec 9:33 IST: a login kept to one store (accounts.one_store; Mehek: The Moto Lab, not Bike Surgeon). Every read and change
// of that login gets its store, and a part, vendor bill, order row or rack check of another store answers "not found".
function oneStore(m, req) {
  const st = m.only, at = String(req.path || '');   // the path inside /api: /parts/12, /bills/3/pay, /counts/RC-0004 ...
  Object.defineProperty(req, 'query', { value: { ...req.query, store: st }, writable: true, configurable: true, enumerable: true });
  const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
  if (b) b.store = st;
  const mine = (row, what) => { if (row && row.store !== st) throw httpError(404, `${what} not found.`); };
  const part = id => mine(db.one('SELECT store FROM parts WHERE id = ?', Number(id)), 'Part');
  const x = re => { const v = (at.match(re) || [])[1]; try { return v && decodeURIComponent(v); } catch { return v; } };
  let id;
  if ((id = x(/^\/parts\/(\d+)(?:\/|$)/))) part(id);
  if ((id = x(/^\/bills\/(\d+)(?:\/|$)/))) mine(db.one('SELECT store FROM vendor_bills WHERE id = ?', Number(id)), 'Vendor bill');
  if ((id = x(/^\/orders\/(\d+)(?:\/|$)/))) mine(db.one('SELECT store FROM order_sheet WHERE id = ?', Number(id)), 'Order row');
  if ((id = x(/^\/counts\/([^/]+)(?:\/|$)/))) mine(db.one('SELECT p.store FROM counts c JOIN parts p ON p.id = c.part WHERE c.no = ? LIMIT 1', id), 'Rack check');
  // Sam 8 Dec 9:37 PM IST (The Moto Lab end to end for its manager): New stock bills and their items, bill photos, vendors
  if ((id = x(/^\/flow\/bills\/(\d+)(?:\/|$)/))) mine(db.one('SELECT store FROM vendor_bills WHERE id = ?', Number(id)), 'Vendor bill');
  if ((id = x(/^\/flow\/lines\/(\d+)(?:\/|$)/))) mine(db.one('SELECT b.store FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill WHERE l.id = ?', Number(id)), 'Item');
  if ((id = x(/^\/bill-files\/(\d+)(?:\/|$)/))) mine(db.one('SELECT b.store FROM bill_files f JOIN vendor_bills b ON b.id = f.bill WHERE f.id = ?', Number(id)), 'Bill photo');
  if ((id = x(/^\/vendors\/(\d+)(?:\/|$)/)) && !inv.vendorSeen(m, db.one('SELECT * FROM vendors WHERE id = ?', Number(id)))) throw httpError(404, 'Vendor not found.');
  if (b && /^\/flow\/(price|lines\/write|lines\/written)$/.test(at))
    for (const lid of [...(Array.isArray(b.lines) ? b.lines.map(l => l && l.id) : []), ...(Array.isArray(b.ids) ? b.ids : [])])
      if (lid) mine(db.one('SELECT b.store FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill WHERE l.id = ?', Number(lid)), 'Item');
  // the Bike Surgeon-only work: branch transfers, the counters' sticker stock add, the links to the other portals
  if (/^\/(transfers|stk|links|flow\/counter$|flow\/counters)/.test(at)) throw httpError(403, 'This is not for your login.');
  if (b) for (const pid of [b.part, ...(Array.isArray(b.lines) ? b.lines.map(l => l && l.part) : [])]) if (pid) part(pid);
}
const change = (roles, fn) => can(roles, (m, req, res) => {
  const out = fn(m, req.body || {}, req, res);
  setImmediate(() => links.flush().catch(() => {}));
  return { ok: true, ...(typeof out === 'string' ? { msg: out } : out) };
});
const feed = fn => wrap((req, res) => { const m = me(req); if (m.role !== 'feed') throw httpError(403, 'Only the other portals call this (X-Feed-Key).'); return fn(m, req, res); });

// ---- sign in -------------------------------------------------------------------------------------------------------
router.post('/login', (req, res) => {
  const { phone, pin } = req.body || {};
  const r = auth.login(phone, pin);
  if (r.error) return res.status(r.status).json({ error: r.error });
  res.setHeader('Set-Cookie', auth.cookieHeader(r.cookie, auth.SESSION_DAYS * 86400));
  res.json({ me: r.me });
});
router.post('/logout', (req, res) => { auth.logout(req); res.setHeader('Set-Cookie', auth.cookieHeader('', 0)); res.json({ ok: true }); });
router.post('/pin', change(EVERY, (m, b) => {
  const a = db.one('SELECT * FROM accounts WHERE id = ?', m.id);
  if (!auth.oldPinOk(m.id, b.old, a.pin_hash)) throw httpError(400, 'Your current PIN is wrong.');
  if (!/^\d{4}$/.test(String(b.pin || ''))) throw httpError(400, 'New PIN must be 4 digits.');
  db.run('UPDATE accounts SET pin_hash = ? WHERE id = ?', auth.hashPin(b.pin), m.id);
  inv.audit(m, 'own PIN changed');
  return 'PIN changed.';
}));

// ---- the page's start data -----------------------------------------------------------------------------------------
router.get('/state', can(EVERY, m => ({
  // addInv: the parts lists this login adds into on Add inventory (Sam 19 Dec: Saniya, the manager, the owner; Mehek The Moto Lab)
  me: { ...m, addInv: mladd.storesOf(m) }, clock: clock(), demo: process.env.DEMO === '1', kpis: inv.kpis(m),
  // the billing link (server/billing.js): which stores are read straight from the billing, and when they were read last
  live: billing.view(m),
  flow: { badges: flow.badges(m), counters: flow.counters(), sections: flow.SECTIONS, brands: flow.brandList(), tatHours: flow.TAT_H, ...(m.role === 'owner' ? { priceMail: db.setting('price_mail', process.env.PRICE_MAIL_TO || '') } : {}),
    // update 26: the billings a vendor bill can be for (link on), and whether approved items go straight into them
    stores: billing.on() ? ['BS', 'ML'].filter(s => billing.live(s) && (!m.only || s === m.only)).map(s => ({ id: s, name: flow.STORE_NAME[s] })) : [], write: SW.status() },
  lists: {
    stores: inv.STORES, gst: inv.gstSlabs(), reduceWhy: inv.REDUCE_WHY, payModes: inv.PAY_MODES, mlCats: inv.ML_CATS,
    brands: db.all(`SELECT store, brand, count(*) n FROM parts WHERE active = 1 AND brand != ''${m.only ? ' AND store = ?' : ''} GROUP BY store, brand ORDER BY brand`, ...(m.only ? [m.only] : [])),
    racks: db.all(`SELECT store, rack, count(*) n FROM parts WHERE active = 1 AND rack != ''${m.only ? ' AND store = ?' : ''} GROUP BY store, rack ORDER BY rack`, ...(m.only ? [m.only] : [])),
    vendors: inv.vendorsList(m).map(v => ({ id: v.id, name: v.name, active: v.active, days: v.days, gstin: v.gstin, phone: v.phone })).sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0)),
  },
  settings: { reduceAlert: Number(db.setting('reduce_alert', 2000)), ...(m.role === 'owner' ? { alertPhones: inv.alertPhones() } : {}), oldPhotos: !!process.env.OLD_PHOTO_URL },
  push: process.env.ONESIGNAL_APP_ID ? { appId: process.env.ONESIGNAL_APP_ID } : null,
  unseen: inv.alertsFor(m).filter(a => !a.seen).length,
})));

// the billing link only (an open page asks it every few seconds: when ver changed it loads the page again)
router.get('/live', can(EVERY, m => billing.view(m)));

// ---- parts ---------------------------------------------------------------------------------------------------------
router.get('/parts', can(EVERY, (m, req) => inv.listParts(m, req.query)));
router.get('/parts/code/:code', can(EVERY, (m, req) => inv.findByCode(m, req.params.code, req.query.store)));
router.get('/parts/:id', can(EVERY, (m, req) => inv.getPart(m, req.params.id)));
// Sam 4 Dec (point 2): the manager's history of a part: every piece sold from each vendor block, with the customer's discount
router.get('/parts/:id/history', can(BOSS, (m, req) => blocks.history(m, inv.partRow(req.params.id))));
// Sam 8 Dec 9:33 IST: the supervisor (Nagaraj) adds parts too
router.post('/parts', change([...STAFF, 'supervisor'], (m, b) => inv.addPart(m, b)));
router.patch('/parts/:id', change(STAFF, (m, b, req) => inv.editPart(m, req.params.id, b)));
router.post('/parts/:id/active', change(BOSS, (m, b, req) => inv.setActive(m, req.params.id, !!b.active)));
router.post('/parts/bulk', change(BOSS, (m, b) => inv.bulkEdit(m, b.ids, b.set || {})));
router.post('/parts/:id/reduce', change(BOSS, (m, b, req) => inv.reduce(m, req.params.id, b)));
router.post('/parts/:id/return', change(STAFF, (m, b, req) => inv.returnIn(m, req.params.id, b)));
router.post('/parts/:id/photos', express.json({ limit: '30mb' }), change(STAFF, (m, b, req) => inv.addPhoto(m, req.params.id, b)));
router.delete('/parts/:id/photos/:pid', change(STAFF, (m, b, req) => inv.delPhoto(m, req.params.id, req.params.pid)));
// Sam 14 Dec: internet photos (server/webphoto.js): Right (one or many), Wrong (the next picture of the search comes)
router.post('/webphotos/right', change(STAFF, (m, b) => inv.webRight(m, b.ids)));
router.post('/parts/:id/photos/:pid/wrong', can(STAFF, async (m, req) => ({ ok: true, ...(await inv.webWrong(m, req.params.id, req.params.pid)) })));
router.post('/import/parts-csv', express.json({ limit: '30mb' }), change(BOSS, (m, b) => csv.importParts(m, b)));

// ---- vendors, stock in, payments -----------------------------------------------------------------------------------
// Sam 4 Dec (point 6): the cashier (Misba) sees the vendors and their bills too, view only
router.get('/vendors', can([...ALL, 'cashier'], m => ({ vendors: inv.vendorsList(m) })));
router.get('/vendors/:id', can([...ALL, 'cashier'], (m, req) => inv.vendorPage(m, req.params.id)));
// the cashier (Misba) adds a new vendor right on Upload vendor bill (Sam 3 Dec); changing a vendor stays with the others
router.post('/vendors', change([...STAFF, 'accountant', 'cashier'], (m, b) => inv.saveVendor(m, null, b)));
router.patch('/vendors/:id', change([...STAFF, 'accountant'], (m, b, req) => inv.saveVendor(m, req.params.id, b)));
router.get('/bills', can(ALL, (m, req) => ({ bills: inv.listBills(m, req.query) })));
router.get('/bills/:id', can([...ALL, 'cashier'], (m, req) => inv.billPage(m, req.params.id)));
router.post('/stock-in', change(STAFF, (m, b) => inv.stockIn(m, b)));
router.post('/bills/:id/pay', change(['owner', 'manager', 'accountant'], (m, b, req) => inv.pay(m, req.params.id, b)));
router.post('/bills/:id/cancel', change(BOSS, (m, b, req) => inv.cancelBill(m, req.params.id, b)));
// Sam 19 Dec 2026 6:36 PM IST: the owner removes a test vendor bill, or a vendor with its bills (the page asks first)
router.get('/remove/:kind/:id', can(['owner'], (m, req) => inv.removeCheck(m, req.params.kind === 'vendor' ? 'vendor' : 'bill', req.params.id)));
router.post('/bills/:id/remove', change(['owner'], (m, b, req) => inv.removeBill(m, req.params.id)));
router.post('/vendors/:id/remove', change(['owner'], (m, b, req) => inv.removeVendor(m, req.params.id)));
router.post('/vendor-returns', change(BOSS, (m, b) => inv.vendorReturn(m, b)));
router.post('/vendor-returns/:no/done', change(BOSS, (m, b, req) => inv.vendorReturnDone(m, req.params.no, b)));


// ---- Inventory 2.0 · Bike Pharma restock flow (server/flow.js) -----------------------------------------------------
const MONEY = ['owner', 'manager', 'accountant'], UPLOAD = ['owner', 'manager', 'accountant', 'cashier'];
router.get('/flow/dues', can(MONEY, (m, req) => flow.dues(m, req.query)));
router.post('/flow/bills/:id/due', change(MONEY, (m, b, req) => flow.editDue(m, req.params.id, b)));
router.get('/flow/due-history', can(MONEY, (m, req) => ({ rows: flow.dueHistory(req.query, m) })));
router.get('/flow/calendar', can(MONEY, (m, req) => flow.calendar(m, req.query.month)));
router.post('/flow/read', express.json({ limit: '60mb' }), can(UPLOAD, async (m, req) => {
  const r = await reader.readBill((req.body || {}).files);
  if (!r.ok) return { ok: false, reason: r.reason };
  const lines = flow.lookLines(r.lines, (req.body || {}).store);
  return { ok: true, readId: flow.keepRead(r.lines, { no: r.no, date: r.date, total: r.total }), vendor: r.vendor || null, no: r.no, date: r.date, gstin: r.gstin, total: r.total, tax: r.tax || null, lines };
}));
router.post('/flow/look', can(UPLOAD, (m, req) => ({ lines: flow.lookLines((req.body || {}).lines, (req.body || {}).store) })));
router.post('/flow/upload', change(UPLOAD, (m, b) => flow.uploadBill(m, b)));
router.get('/flow/uploads', can(UPLOAD, m => ({ rows: flow.myUploads(m) })));
router.get('/flow/new-stock', can(['owner', 'manager', 'supervisor'], (m, req) => flow.newStock(m, req.query)));
// Sam 4 Dec: the big New stock popup (supervisor, manager), a counter's Add inventory, and the bill photos
router.get('/flow/nag', can(EVERY, m => flow.nag(m)));
router.post('/flow/counter-add', change(['owner', 'manager', 'counter'], (m, b) => flow.counterAdd(m, b)));
router.get('/flow/bills/:id/files', can(BF.VIEW, (m, req) => BF.list(m, req.params.id)));
router.post('/flow/bills/:id/files', express.json({ limit: '12mb' }), change(BF.VIEW, (m, b, req) => BF.add(m, req.params.id, b.data)));
router.delete('/flow/bills/:id/files/:fid', change(BF.VIEW, (m, b, req) => BF.del(m, req.params.id, req.params.fid)));
router.get('/bill-files/:fid', can(BF.VIEW, (m, req, res) => { BF.pipeOut(res, BF.fileOf(req.params.fid)); }));
router.get('/flow/bills/:id', can(['owner', 'manager', 'supervisor', 'accountant', 'cashier', 'counter'], (m, req) => flow.flowBill(m, req.params.id)));
router.post('/flow/bills/:id/assign', change(['owner', 'manager', 'supervisor'], (m, b, req) => flow.assign(m, req.params.id, b)));
router.get('/flow/pricing', can(BOSS, (m, req) => flow.pricing(m, req.query)));
// update 26: the manager's approval puts the items straight into the billing (stock + prices); Try again / Write again; an
// item found in the billing by hand is marked done; the owner's switch
const flowAsync = (roles, fn) => can(roles, async (m, req) => { const out = await fn(m, req.body || {}, req); setImmediate(() => links.flush().catch(() => {})); return { ok: true, ...out }; });
// Sam 16 Dec 12:04 PM IST: every Inventory login changes a part's MRP from its page (the pencil on MRP); a live store's MRP goes into the billing
router.post('/parts/:id/mrp', flowAsync(EVERY, (m, b, req) => inv.setMrp(m, req.params.id, b)));
router.post('/parts/:id/stock', flowAsync(EVERY, (m, b, req) => inv.setStock(m, req.params.id, b)));   // Sam 16 Dec 1:11 PM IST: stock pencil
router.post('/flow/price', flowAsync(BOSS, async (m, b) => {
  const p = flow.price(m, b);
  const w = await flow.toBilling(m, p.ids);
  return { msg: [p.msg, w.msg].filter(Boolean).join(' '), billing: { written: w.written, failed: w.failed, unsure: w.unsure, off: w.off } };
}));
router.post('/flow/lines/write', flowAsync(BOSS, async (m, b) => {
  const w = await flow.toBilling(m, b.ids, { again: !!b.again });
  return { msg: w.msg || 'Nothing to write: these items are in the parts list already, or not approved.', billing: { written: w.written, failed: w.failed, unsure: w.unsure, off: w.off } };
}));
router.post('/flow/lines/written', change(BOSS, (m, b) => flow.markWritten(m, b.ids)));
router.post('/flow/pricing/save', change(BOSS, (m, b) => flow.priceSave(m, b)));   // Sam 16 Dec 3:59 PM IST: Save on Waiting for price (bill stays)
router.post('/flow/write-switch', change(['owner'], (m, b) => {
  db.setSetting('stock_write', b.on ? 'on' : 'off');
  inv.audit(m, 'parts list stock write switched', b.on ? 'on' : 'off');
  return b.on ? 'Approved items go straight into the parts list (stock and prices).' : 'Switched off: approved items are added to the stock by hand.';
}));
// Sam 19 Dec: Saniya (a cashier login) sees the counters and the Tyre / Oil / Battery sections too (flow.counterList checks her)
router.get('/flow/counter', can(['owner', 'manager', 'supervisor', 'counter', 'cashier'], (m, req) => flow.counterList(m, req.query)));
router.post('/flow/lines/:id/stock', flowAsync(['owner', 'manager', 'counter'], (m, b, req) => flow.stockLine(m, req.params.id, b)));
router.get('/flow/tracker', can(BOSS, m => flow.tracker(m)));
// 4 Dec (Flow 4): a part arranged from outside for a job card goes into stock from its parts request (one-time key from the
// admin panel); the manager's Uploaded vendor bills page lists these adds
router.get('/stk/log', can(['owner', 'manager', 'accountant', 'supervisor'], (m, req) => stk.log(req.query)));
router.get('/stk/:tok', can(['owner', 'manager', 'supervisor', 'counter'], (m, req) => stk.info(m, req.params.tok)));
router.post('/stk/:tok', flowAsync(['owner', 'manager', 'supervisor', 'counter'], (m, b, req) => stk.save(m, req.params.tok, b)));
// Sam 8 Dec 10:39 PM IST: The Moto Lab's Add inventory the old Moto Lab app's way (part / serial number check, then the old form).
// Sam 19 Dec 1:44 PM IST: the same page adds Bike Surgeon parts for Saniya (a cashier login), the manager and the owner
// (mladd.may decides who adds where)
const ADDR = [...BOSS, 'cashier'];
router.get('/mladd/status', can(ADDR, (m, req) => mladd.status(m, req.query.store)));
router.get('/mladd/find', can(ADDR, (m, req) => mladd.find(m, req.query.q, req.query.store)));
router.get('/mladd/part/:id', can(ADDR, (m, req) => mladd.part(m, req.params.id)));
router.post('/mladd/new', flowAsync(ADDR, (m, b) => mladd.addNew(m, b)));
router.post('/mladd/stock/:id', flowAsync(ADDR, (m, b, req) => mladd.addStock(m, req.params.id, b)));
// Sam 8 Dec 11:14 PM IST: Edit Product of a Moto Lab part (every box of the old app's edit page, the stock too)
router.get('/mladd/prod/:prod', can(BOSS, (m, req) => mladd.byProd(m, req.params.prod)));
router.post('/mladd/edit/:id', flowAsync(BOSS, (m, b, req) => mladd.edit(m, req.params.id, b)));
// Sam 19 Dec 2026 6:36 PM IST: Edit product of a Bike Surgeon part for every Inventory login (double-click in the Parts list);
// mladd.editor decides; only the manager and the owner change the purchase price, GST, discounts and lower the stock
router.get('/parts/:id/full', can(EVERY, (m, req) => mladd.full(m, req.params.id)));
router.post('/parts/:id/edit', flowAsync(EVERY, (m, b, req) => mladd.edit(m, req.params.id, b)));
router.post('/flow/counters', change(['owner'], (m, b) => flow.setCounters(m, b.counters)));
router.post('/flow/price-mail', change(['owner'], (m, b) => {
  const list = String(b.to || '').split(',').map(x => x.trim()).filter(Boolean);
  if (list.some(x => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x))) throw httpError(400, 'Check the email address.');
  db.setSetting('price_mail', list.join(','));
  inv.audit(m, 'pricing email changed', list.join(','));
  return list.length ? `Pricing emails go to ${list.join(', ')}.` : 'Pricing emails switched off.';
}));

// ---- transfers, order sheet, reorder, rack checks ------------------------------------------------------------------
// Sam 19 Dec 2026 6:36 PM IST: every transfer of the parts list (the old Stock Transfer page's records too), day by day with
// all its lines; Saniya sees them and makes them too (another cashier login does not)
const trWho = m => { if (m.role === 'cashier' && !mladd.may(m, 'BS')) throw httpError(403, 'This is not for your login.'); };
router.get('/transfers', can([...ALL, 'cashier'], (m, req) => { trWho(m); return transfers.list(m, req.query); }));
router.post('/transfers', flowAsync([...BOSS, 'cashier'], (m, b) => { trWho(m); return transfers.make(m, b); }));
router.get('/orders', can(ALL, (m, req) => inv.orderSheet(req.query, m)));
router.post('/orders', change(STAFF, (m, b) => inv.addOrder(m, b)));
router.patch('/orders/:id', change(STAFF, (m, b, req) => inv.editOrder(m, req.params.id, b)));
router.get('/reorder', can(ALL, (m, req) => ({ rows: inv.reorder(m, req.query), total: inv.reorderCount(req.query) })));
router.get('/counts', can(ALL, m => ({ counts: inv.listCounts(m) })));
router.get('/counts/:no', can(ALL, (m, req) => inv.countPage(req.params.no)));
router.post('/counts', change(STAFF, (m, b) => inv.startCount(m, b)));
router.post('/counts/:no/apply', change(BOSS, (m, b, req) => inv.applyCount(m, req.params.no, b)));

// ---- reports and sheets --------------------------------------------------------------------------------------------
router.get('/moves', can(ALL, (m, req) => ({ moves: inv.movesLog(req.query) })));
router.get('/reports/brands', can(ALL, (m, req) => ({ rows: inv.byBrand(m, req.query.store) })));
router.get('/reports/movers', can(ALL, (m, req) => ({ rows: inv.movers(m, req.query) })));
router.get('/reports/gst', can(ALL, (m, req) => ({ rows: inv.gstStock(req.query.store) })));
router.get('/data-check', can(ALL, (m, req) => inv.dataCheck(m, req.query.store)));
router.post('/parts/:id/join', change(BOSS, (m, b, req) => inv.mergeParts(m, req.params.id, b.ids)));
router.post('/data-check/gst-done', change(BOSS, (m, b) => inv.dropGstCheck(m, b.store, b.pno)));
router.get('/reports/dues', can(['owner', 'manager', 'accountant'], m => ({ rows: inv.dues(m) })));
const SHEETS = {
  parts: (m, q) => csv.exportParts(m, q),
  moves: (m, q) => csv.toCsv(['at', 'store', 'serial_no', 'name', 'qty', 'before', 'after', 'why', 'ref', 'from', 'who', 'note'], inv.movesLog({ ...q, limit: 5000 }).map(x => [x.at, x.store, x.pno, x.name, x.qty, x.before, x.after, x.why, x.ref, x.src, x.who, x.note])),
  transfers: async (m, q) => csv.toCsv(['no', 'day', 'direction', 'serial_no', 'name', 'hsn', 'mrp', 'margin_%', 'profit', 'qty', 'stock_before', 'stock_after', 'new_item', 'by', 'note'], (await transfers.sheet(m, q)).map(t => [t.no, t.day, t.dir === 'in' ? 'RNR to DVG (in)' : 'DVG to RNR (out)', t.pno, t.name, t.hsn, t.mrp, t.margin, t.profit, t.qty, t.before, t.after, t.isNew ? 'yes' : 'no', t.by, t.note])),
  bills: (m, q) => csv.toCsv(['no', 'vendor', 'vendor_bill_no', 'bill_date', 'due', 'amount', 'paid', 'balance', 'status', 'store', 'entered_by'], inv.listBills(m, q).map(b => [b.no, b.vendor_name, b.inv_no, b.inv_date, b.due, b.amount, b.paid, b.balance, b.status, b.store, b.by])),
  orders: (m, q) => csv.toCsv(['day', 'brand', 'serial_no', 'name', 'qty', 'received', 'vendor', 'promise', 'status', 'by'], inv.orderSheet(q, m).rows.map(o => [o.day, o.brand, o.pno, o.name, o.qty, o.got, o.vendor, o.promise, o.status, o.by])),
  reorder: (m, q) => csv.toCsv(['store', 'serial_no', 'name', 'brand', 'model', 'rack', 'stock', 'alert', 'sold_90_days', 'on_order', 'suggest', 'level'], inv.reorder(m, { ...q, all: 1 }).map(p => [p.store, p.pno, p.name, p.brand, p.model, p.rack, p.stock, p.alert, p.sold90, p.onOrder, p.suggest, p.level])),
  gst: (m, q) => csv.toCsv(['hsn', 'gst_%', 'parts', 'pieces', 'taxable_value', 'gst_value'], inv.gstStock(q.store).map(r => [r.hsn, r.gst, r.parts, r.pcs, r.taxable, r.tax])),
  brands: (m, q) => csv.toCsv(['brand', 'parts', 'pieces', 'value_at_mrp', ...(inv.seesCost(m) ? ['value_at_cost'] : []), 'low'], inv.byBrand(m, q.store).map(r => [r.brand, r.parts, r.pcs, r.mrpv, ...(inv.seesCost(m) ? [r.costv] : []), r.low])),
};
router.get('/export/:kind', can([...ALL, 'cashier'], async (m, req, res) => {
  const kind = String(req.params.kind).replace(/\.csv$/, '');
  if (!SHEETS[kind]) throw httpError(404, `Sheets: ${Object.keys(SHEETS).join(', ')}.`);
  if (m.role === 'cashier') { if (kind !== 'transfers') throw httpError(403, 'Only the transfers sheet is for your login.'); trWho(m); }   // Saniya: the transfers sheet
  const out = await SHEETS[kind](m, req.query);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="inventory-${kind}-${C.ymd(C.now())}.csv"`);
  res.send(out);
}));

// ---- alerts, push, settings, logins --------------------------------------------------------------------------------
router.get('/alerts', can(EVERY, m => ({ alerts: inv.alertsFor(m) })));
router.post('/alerts/seen', change(EVERY, m => inv.seeAlerts(m)));
router.post('/push/device', change(EVERY, (m, b) => {
  const player = String(b.player || '').trim();
  if (!/^[A-Za-z0-9-]{8,64}$/.test(player)) throw httpError(400, 'Bad device id.');
  db.run('INSERT INTO push_devices (account, player, at) VALUES (?,?,?) ON CONFLICT(player) DO UPDATE SET account = excluded.account, at = excluded.at', m.id, player, inv.stamp());
  return 'This device gets alerts now.';
}));
router.post('/settings', change(['owner'], (m, b) => {
  if (b.gst != null) {
    const list = [...new Set((Array.isArray(b.gst) ? b.gst : String(b.gst).split(',')).map(Number))].filter(n => n >= 0 && n <= 40).sort((a, c) => a - c);
    if (!list.length) throw httpError(400, 'Give at least one GST rate.');
    const used = db.all(`SELECT DISTINCT gst FROM parts WHERE active = 1 AND gst NOT IN (${list.map(() => '?').join(',')})`, ...list).map(r => r.gst);
    if (used.length) throw httpError(400, `Parts still use GST ${used.join(', ')} %. Change those parts first.`);
    db.setSetting('gst_slabs', JSON.stringify(list));
  }
  if (b.reduceAlert != null) { const n = Number(b.reduceAlert); if (!(n >= 0)) throw httpError(400, 'Amount must be 0 or more.'); db.setSetting('reduce_alert', Math.round(n)); }
  if (b.alertPhones != null) {
    const list = String(b.alertPhones).split(',').map(s => s.replace(/\D/g, '').slice(-10)).filter(Boolean);
    if (list.some(p => p.length !== 10)) throw httpError(400, 'Each phone needs 10 digits.');
    db.setSetting('alert_phones', list.join(','));
  }
  inv.audit(m, 'settings changed', JSON.stringify(b).slice(0, 300));
  return 'Settings saved.';
}));
router.get('/links', can(['owner', 'manager'], () => links.status()));
router.post('/links/retry/:id', change(['owner'], (m, b, req) => { links.retry(req.params.id); return 'It will be sent again within a minute.'; }));
router.get('/accounts', can(['owner'], () => ({ accounts: db.all('SELECT id, name, phone, role, ctr, active, created_at FROM accounts ORDER BY active DESC, name'), roles: auth.ROLES })));
router.post('/accounts', change(['owner'], (m, b) => { const id = auth.addAccount(b); inv.audit(m, 'login added', `${b.name} ${b.role}`); return { id, msg: `Login added for ${b.name}.` }; }));
router.patch('/accounts/:id', change(['owner'], (m, b, req) => {
  const a = db.one('SELECT * FROM accounts WHERE id = ?', Number(req.params.id));
  if (!a) throw httpError(404, 'Login not found.');
  if (a.id === m.id && (b.active === false || (b.role && b.role !== 'owner'))) throw httpError(400, 'You cannot switch off or change your own owner login.');
  if ((b.role || a.role) === 'counter' && !(b.ctr != null ? String(b.ctr) : a.ctr)) throw httpError(400, 'Pick the counter (C1 to C4) for a counter login.');
  if (b.role != null) { if (!auth.ROLES[b.role]) throw httpError(400, 'Unknown role.'); db.run('UPDATE accounts SET role = ? WHERE id = ?', b.role, a.id); }
  if (b.ctr != null) { const c = String(b.ctr).toUpperCase(); if (c && !/^C[1-9]$/.test(c)) throw httpError(400, 'Counter must be C1 to C9.'); db.run('UPDATE accounts SET ctr = ? WHERE id = ?', c, a.id); }
  if (b.active != null) { db.run('UPDATE accounts SET active = ? WHERE id = ?', b.active ? 1 : 0, a.id); if (!b.active) db.run('DELETE FROM sessions WHERE account_id = ?', a.id); }
  if (b.pin != null) { if (!/^\d{4}$/.test(String(b.pin))) throw httpError(400, 'PIN must be 4 digits.'); db.run('UPDATE accounts SET pin_hash = ? WHERE id = ?', auth.hashPin(b.pin), a.id); db.run('DELETE FROM sessions WHERE account_id = ?', a.id); }
  inv.audit(m, 'login changed', `${a.name}: ${Object.keys(b).join(', ')}`);
  return 'Login saved.';
}));
router.get('/audit', can(['owner'], (m, req) => ({ log: db.all('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?', Math.min(1000, Number(req.query.limit) || 200)) })));

// ---- Sam 4 Dec (point 2): the admin panel's parts requests show each part's vendor blocks (view only, no prices). Only the
// admin panel on this server asks (127.0.0.1, never through the front door, which always adds X-Forwarded-For).
const localOnly = req => /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(String(req.socket.remoteAddress || '')) && !req.headers['x-forwarded-for'] && !req.headers['x-real-ip'] && !req.headers.forwarded;
router.get('/pub/blocks', (req, res) => {
  if (!localOnly(req)) return res.status(403).json({ error: 'Only the admin panel on this server reads this.' });
  const ids = String(req.query.ids || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 300);
  res.json({ blocks: blocks.byProd(String(req.query.store || 'BS'), ids) });
});

// ---- the other portals (X-Feed-Key) --------------------------------------------------------------------------------
// A bill made at the cashier, a counter, the workshop desk or The Moto Lab takes its parts out of stock (same bill again = only the difference)
router.post('/import/sales', express.json({ limit: '5mb' }), feed((m, req) => ({ ok: true, ...inv.importSales(m, req.body) })));
router.get('/feed/parts', feed((m, req) => {
  const since = Number(req.query.since) || 0, st = inv.STORES[req.query.store] ? req.query.store : 'BS';
  const rows = db.all('SELECT * FROM parts WHERE store = ? AND upd > ? ORDER BY upd LIMIT 2000', st, since);
  const cost = ['admin', 'accounts'].includes(m.portal);
  return { parts: rows.map(p => ({ id: p.id, pno: p.pno, name: p.name, brand: p.brand, model: p.model, hsn: p.hsn, gst: p.gst, mrp: p.mrp, ...(cost ? { cost: p.cost } : {}), dUser: p.d_user, dWhole: p.d_whole, dMech: p.d_mech, stock: p.stock, alert: p.alert, rack: p.rack, bar: p.bar, active: !!p.active, upd: p.upd })),
    next: rows.length ? rows[rows.length - 1].upd : since, more: rows.length === 2000 };
}));
router.get('/feed/stock', feed((m, req) => {
  const st = inv.STORES[req.query.store] ? req.query.store : 'BS';
  const k = inv.pkeyOf(req.query.pno);
  if (!k) throw httpError(400, 'pno is needed.');
  return { parts: db.all('SELECT id, pno, name, model, stock, rack, mrp FROM parts WHERE store = ? AND active = 1 AND (pkey = ? OR bar = ?) ORDER BY stock DESC LIMIT 20', st, k, String(req.query.pno).trim()) };
}));

// ---- sample data (npm run dev) -------------------------------------------------------------------------------------
router.post('/reset', change(['owner'], () => {
  if (process.env.ALLOW_RESET !== '1') throw httpError(403, 'Reset is switched off on this server.');
  seed({ force: true });
  return 'Sample data loaded again.';
}));

module.exports = { router, feedActor };
