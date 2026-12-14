// The job card's estimate (Sam, 14 Dec 2026 1:23 PM IST: "each and every job card estimate, whatever the part has been added,
// labour has been added ... estimate print"; 1:32 PM: "at least give estimate print to cashier"; Figma "Estimate (14 Dec)"):
// the labour and the parts on a job card now, worked out by the bill's own calculation (billwrite calcOf: the labour price of the
// bike's cc, free service, discounts, GST). Drawn in Sam's own format (6:35 PM, his PDF "Estimate Bill | Bike Surgeon": A5,
// ESTIMATE BILL, not a tax invoice, valid 7 days, parts with HSN, discount and CGST/SGST): estdoc.js, the PDF and the WhatsApp
// picture alike. A job card without a bill yet has only its labour.
// Every PDF made is written down here (est_log, the panel's own database): who, when, the total. Its number EST-<job card>-<n>
// goes up only when the total changes, so the same estimate printed twice keeps its number.
// The same PDF goes to the customer on WhatsApp from the server (SmartPing, the template job_estimate), from the counter's bill
// page and the advisor's job card on the Service floor (it asks here, this machine only: pub below).
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');
const C = require('./clock');
const bw = require('./billwrite');
const { ind } = require('./reports')._;
const ED = require('./estdoc');

const X = bw._;
const { fail, iv } = X;
const S = v => String(v ?? '');
const VALID_DAYS = ED.VALID_DAYS;

/* ============================== the log ============================== */
let T = false;
function tables() {
  if (T) return;
  db.get().exec(`CREATE TABLE IF NOT EXISTS est_log (id INTEGER PRIMARY KEY, jc INTEGER NOT NULL, inv INTEGER, rev INTEGER NOT NULL, total REAL NOT NULL,
      kind TEXT NOT NULL, by TEXT, at TEXT NOT NULL, phone TEXT, st TEXT, why TEXT);
    CREATE INDEX IF NOT EXISTS est_log_jc ON est_log (jc, id);`);
  T = true;
}
// the estimate's number: the job card's last one again while the total is the same, else the next
function revOf(jc, total) {
  tables();
  const l = db.one('SELECT rev, total FROM est_log WHERE jc = ? ORDER BY id DESC LIMIT 1', jc);
  return !l ? 1 : Math.abs(Number(l.total) - total) < 0.005 ? iv(l.rev) : iv(l.rev) + 1;
}
// the last estimate of a job card (the bill page and the job card show it), and the last one sent on WhatsApp (wa)
function last(jc) {
  try {
    tables();
    const n = iv(jc), l = db.one('SELECT rev, total, kind, by, at, st FROM est_log WHERE jc = ? ORDER BY id DESC LIMIT 1', n);
    if (!l) return null;
    const w = db.one("SELECT rev, total, by, at, phone, st, why FROM est_log WHERE jc = ? AND kind = 'wa' ORDER BY id DESC LIMIT 1", n);
    return { no: `EST-${n}-${iv(l.rev)}`, total: Number(l.total) || 0, kind: S(l.kind), by: S(l.by), at: S(l.at), st: S(l.st),
      wa: w ? { no: `EST-${n}-${iv(w.rev)}`, total: Number(w.total) || 0, by: S(w.by), at: S(w.at), phone: S(w.phone), st: S(w.st), why: S(w.why) } : null };
  } catch { return null; }
}

/* ============================== the estimate ============================== */
// fuel as the New job card writes it (floor newjc.js fuelLabel): the label, or the level in % turned into the same words
const fuelOf = j => {
  const l = S(j.fuel_label).trim(); if (l) return l;
  const v = S(j.fuel_level).trim(); if (!v) return '';
  const n = Number(v); if (!Number.isFinite(n)) return v;
  return n <= 5 ? 'Empty' : n <= 30 ? '1/4' : n <= 60 ? 'Half' : n <= 85 ? '3/4' : 'Full';
};
async function of(jcId) {
  const jc = iv(jcId);
  if (!(jc > 0)) throw fail(404, 'No such job card.');
  if (!bw.isOn()) throw fail(409, 'Bills in the ERP are switched off.');
  await X.sqlMode();
  // the job card's bill: its newest (the Service floor and the bill page read the same one); none yet = only the labour
  const invId = iv(X.cells(await X.mysql(`SELECT id FROM invoice WHERE job_card_id = ${jc} ORDER BY id DESC LIMIT 1;`))[0]);
  const inv = invId > 0 ? await X.invRow(invId) : { id: 0, job_card_id: jc, payment_status: 'PENDING', type: 'U' };
  const { calc, T: tb } = await X.calcOf(invId, inv);
  const j = tb.job_card.find(r => iv(r.id) === jc);
  if (!j || !calc) throw fail(404, `Job card #${jc} is not in the job cards.`);
  const jcols = await X.cols('job_card');
  // the details of the estimate's card: ODO, fuel (not read by the calculation), the technician, the customer's city
  const want = ['odo_reading', 'fuel_level', 'fuel_label', 'mechanic_id', 'user_id'].filter(c => jcols.includes(c));
  const jx = want.length ? (await X.rows(`SELECT ${X.J(want)} FROM job_card WHERE id = ${jc};`))[0] || {} : {};
  const mid = iv(jx.mechanic_id ?? j.mechanic_id), uid = iv(jx.user_id ?? j.user_id);
  const cell1 = async (t, col, id) => (id > 0 && (await X.cols(t)).includes(col) ? S(X.cells(await X.mysql(`SELECT \`${col}\` FROM \`${t}\` WHERE id = ${id};`))[0]).replace(/\s+/g, ' ').trim() : '');
  const tech = await cell1('mechanic', 'name', mid), city = await cell1('user', 'city', uid);
  const by = jcols.includes('created_by_name') ? S(X.cells(await X.mysql(`SELECT created_by_name FROM job_card WHERE id = ${jc};`))[0]).replace(/\s+-\s+.*$/, '').trim() : '';
  const st = S(inv.payment_status).toUpperCase();
  return {
    jc, inv: invId, invNo: invId > 0 ? S(inv.invoice_no) || 'BS2627/' + invId : '', paid: st === 'PAID' || st === 'CREDIT',
    plate: S(j.vehicle_number).trim().toUpperCase(), model: [j.make, j.model].map(x => S(x).trim()).filter(Boolean).join(' '),
    name: S(inv.customer_name).trim() || S(j.name).trim(), phone: (S(inv.customer_phone).trim() || S(j.phone).trim()).replace(/\D/g, '').slice(-10),
    service: S(j.service_type).trim(), advisor: by,
    vmake: S(j.make).trim(), vmodel: S(j.model).trim(), pkg: S(j.service_package).trim(), tech, city, odo: S(jx.odo_reading).trim(), fuel: fuelOf(jx),
    labour: calc.labour.map(l => ({ name: S(l.name), price: Number(l.price) || 0, free: !!l.free, original: Number(l.original) || 0 })),
    parts: calc.parts.map(p => ({ name: S(p.name), no: S(p.part_no).trim(), hsn: S(p.hsn).trim(), qty: iv(p.qty), mrp: Number(p.mrp) || 0, gross: Number(p.gross) || 0,
      disc: Number(p.discount) || 0, dpct: Number(p.discount_pct) || 0, taxable: Number(p.taxable) || 0, cgst: Number(p.cgst) || 0, sgst: Number(p.sgst) || 0,
      rate: Number(p.gst_rate) || 0, total: Number(p.total) || 0 })),
    labourTotal: calc.labour_sum.total, partsTotal: calc.parts_sum.total, partsQty: calc.parts_sum.qty,
    special: calc.special_discount, coupon: calc.coupon_discount, wallet: calc.wallet_used, round: calc.round_off,
    total: calc.net_payable, advance: calc.advance, balance: calc.balance_due,
  };
}

const pad = n => String(n).padStart(2, '0');
const clockOf = d => { const h = d.getHours(); return `${pad(((h + 11) % 12) + 1)}:${pad(d.getMinutes())} ${h < 12 ? 'am' : 'pm'}`; };
// an estimate's PDF, written down in the log: kind 'print' (the counter or the job card) or 'wa' (sent on WhatsApp)
async function make(jcId, byName, kind, e0) {
  const e = e0 || await of(jcId);
  if (e.paid) throw fail(409, `Job card #${e.jc} is paid already: print its bill instead.`);
  const rev = revOf(e.jc, e.total), no = `EST-${e.jc}-${rev}`;
  const d = C.now(), until = new Date(d.getTime()); until.setDate(until.getDate() + VALID_DAYS);
  const o = { no, date: C.dmy(d), when: `${C.dmy(d)}, ${clockOf(d)}`, until: C.dmy(until), by: S(byName).trim(), days: VALID_DAYS };
  const pdf = ED.pdf(e, o);
  tables();
  const row = db.run('INSERT INTO est_log (jc, inv, rev, total, kind, by, at, phone, st) VALUES (?,?,?,?,?,?,?,?,?)', e.jc, e.inv || null, rev, e.total, kind, S(byName).trim() || null,
    X.now().ymdHis, e.phone || null, kind === 'print' ? 'made' : 'sending');
  return { pdf, e, no, o, id: Number(row && row.lastInsertRowid) || 0,
    name: `Estimate ${e.plate.replace(/\s+/g, '') || 'JC' + e.jc}.pdf` };
}
// the counter's Print estimate and Send (the bill page, Ongoing invoices and its search): the billing's name of the login, else its own
async function byOf(me) {
  let by = S(me && me.name).trim();
  try { const st = await X.staffOf(me); if (st && st.n) by = st.n; } catch { /* the login's own name */ }
  return by;
}
async function print(me, jc) { return make(jc, await byOf(me), 'print'); }

/* ============================== WhatsApp (SmartPing) ============================== */
// Sam 14 Dec 1:23 PM IST ("it will go to the WhatsApp through the backend ... from the smart ping"), and 2:07 PM ("do it fast,
// make it an image ... the estimate with the labour and everything should go"): the estimate goes as a PICTURE (Sam's estimate
// format, estdoc.js, as one long page) from our SmartPing number to the job card's mobile. Until Sam's own template is
// Live, the approved bill template bill_receipt_live carries it (the picture + name, amount, number = the estimate number), as
// the pre-orders did. When his template job_estimate (Template Type Image; 4 values: name, vehicle number, job card number,
// total) is Live, its name typed in Settings > Workflow is used; "off" stops it.
const STANDIN = 'bill_receipt_live', EST_TPL = 'job_estimate';
const tplOf = () => { const v = S(db.setting('wf_tpl_est', '')).trim(); return /^off$/i.test(v) ? '' : v || STANDIN; };
const show = p => (p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : p);
// SmartPing's own words when it says no (long codes hidden); a template or campaign it does not have = not ready yet
function spWhy(r, tpl) {
  const t = S(r.text).replace(/[A-Za-z0-9_-]{24,}/g, '…').replace(/\s+/g, ' ').trim().slice(0, 140);
  if (r.code >= 400 && r.code < 500 && /campaign|template/i.test(t)) return `the WhatsApp template ${tpl} is not ready on SmartPing yet (it needs a Live API campaign of the same name). Print the estimate meanwhile`;
  return `SmartPing answered ${r.code}${t ? ': ' + t : ''}`;
}
// can it be sent now (the job card and the bill page show the button with this)
function waState() {
  const tpl = tplOf();
  if (!tpl) return { on: false, tpl: '', why: 'The estimate on WhatsApp is switched off (Settings > Workflow).' };
  if (!X.waOn()) return { on: false, tpl, why: 'WhatsApp is switched off (Settings > Bills).' };
  if (X.waKey().length < 16) return { on: false, tpl, why: 'The SmartPing key is not in the panel .env yet.' };
  return { on: true, tpl, why: '' };
}
// one tap = one message: the same estimate (same total) of a job card again within a minute is refused
const SENT = new Map();
const BUSY = new Set();
async function send(jcId, byName) {
  const w = waState();
  if (!w.on) throw fail(409, w.why);
  const e = await of(jcId);
  if (e.paid) throw fail(409, `Job card #${e.jc} is paid already: its bill went to the customer.`);
  if (!/^[6-9]\d{9}$/.test(e.phone)) throw fail(409, `Job card #${e.jc} has no customer mobile number: print the estimate instead.`);
  const k = SENT.get(e.jc);
  if (BUSY.has(e.jc) || (k && Date.now() - k.t < 60000 && Math.abs(k.total - e.total) < 0.005)) throw fail(409, 'This estimate was sent just now: wait a minute to send it again.');
  BUSY.add(e.jc);
  try {
    const m = await make(e.jc, byName, 'wa', e), c = X.WAC(), file = `estimate_${e.jc}_${crypto.randomBytes(6).toString('hex')}.png`;
    let why = '';
    try {
      let png;
      try { png = ED.png(e, m.o); } catch (er) { console.error('estimate picture:', er.message); throw new Error('the estimate picture was not made'); }
      // readable by the web server that gives it to SmartPing, whatever this process's umask (as the counter's pictures)
      try { fs.writeFileSync(path.join(c.dir, file), png, { mode: 0o644 }); fs.chmodSync(path.join(c.dir, file), 0o644); }
      catch (er) { console.error('estimate WhatsApp:', er.message); throw new Error('the estimate picture could not be saved on the server (the bills folder)'); }
      const name = e.name || 'Customer';
      const r = await X.postJson(c.url, { apiKey: X.waKey(), campaignName: w.tpl, destination: '+91' + e.phone, userName: name, source: 'erp-estimate',
        templateParams: w.tpl === STANDIN ? [name, ind(e.total), m.no] : [name, e.plate || '-', String(e.jc), ind(e.total)], media: { url: `${c.pub}/${file}`, filename: file } });
      if (!(r.code >= 200 && r.code < 300)) throw new Error(spWhy(r, w.tpl));
    } catch (er) { why = S(er.message).slice(0, 220) || 'it could not be sent'; }
    db.run('UPDATE est_log SET st = ?, why = ? WHERE id = ?', why ? 'not sent' : 'sent', why || null, m.id);
    X.audit(null, why ? 'estimate not sent' : 'estimate sent', `${m.no} job card #${e.jc} to ••••••${e.phone.slice(-4)} by ${S(byName).trim() || '?'}${why ? ': ' + why : ''}`);
    if (why) throw fail(502, `Not sent: ${why}.`);
    SENT.set(e.jc, { t: Date.now(), total: e.total });
    return { ok: true, msg: `Estimate ${m.no} (Rs. ${ind(e.total)}) sent to ${show(e.phone)} on WhatsApp.`, last: last(e.jc) };
  } finally { BUSY.delete(e.jc); }
}
async function sendMe(me, jc) { return send(jc, await byOf(me)); }

/* ============================== the Service floor's advisor (this machine only) ============================== */
// The job card's Estimate popup (Figma E1, E2): the lines and the total, Print / PDF and Send on WhatsApp. The floor checks its
// login (advisors, Sultan, owners) and sends the name for "Prepared by" and the log.
const byQ = v => S(v).replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 60);
function pub(router, localOnly) {
  const lo = fn => async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!localOnly(req)) return res.status(404).json({ error: 'Not found.' });
    try { await fn(req, res); }
    catch (e) { if (!e.status) console.error('estimate (floor):', e.message); res.status(e.status || 502).json({ error: e.status ? e.message : 'The estimate could not be made: ' + S(e.message).slice(0, 160) }); }
  };
  router.get('/pub/est/:jc', lo(async (req, res) => { const e = await of(req.params.jc); res.json({ ...e, last: last(e.jc), wa: waState() }); }));
  // only the last one made and sent (the job card's bar shows it: no bill read)
  router.get('/pub/est/:jc/last', lo(async (req, res) => { const n = iv(req.params.jc); if (!(n > 0)) throw fail(404, 'No such job card.'); res.json({ last: last(n) }); }));
  router.get('/pub/est/:jc/pdf', lo(async (req, res) => {
    const { pdf, name } = await make(req.params.jc, byQ(req.query.by), 'print');
    res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `inline; filename="${name.replace(/[^A-Za-z0-9 ._-]/g, '')}"`); res.end(pdf);
  }));
  router.post('/pub/est/:jc/send', lo(async (req, res) => res.json(await send(req.params.jc, byQ((req.body || {}).by)))));
}

module.exports = { of, last, make, print, send, sendMe, waState, pub, EST_TPL, STANDIN, _: { revOf, tables, spWhy } };
