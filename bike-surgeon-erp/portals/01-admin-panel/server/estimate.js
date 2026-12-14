// The job card's estimate (Sam, 14 Dec 2026 1:23 PM IST: "each and every job card estimate, whatever the part has been added,
// labour has been added ... estimate print"; 1:32 PM: "at least give estimate print to cashier"; Figma "Estimate (14 Dec)"):
// the labour and the parts on a job card now, worked out by the bill's own calculation (billwrite calcOf: the labour price of the
// bike's cc, free service, discounts, GST), as an A4 PDF: ESTIMATE, not a tax invoice, valid 7 days (the terms of the old
// billing's quotation-print.php). A job card without a bill yet has only its labour.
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
const { Pdf, wrap, fit, ind } = require('./reports')._;
const IMG = require('./rcptimg');

const X = bw._;
const { fail, iv } = X;
const S = v => String(v ?? '');
const VALID_DAYS = 7;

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
  const by = jcols.includes('created_by_name') ? S(X.cells(await X.mysql(`SELECT created_by_name FROM job_card WHERE id = ${jc};`))[0]).replace(/\s+-\s+.*$/, '').trim() : '';
  const st = S(inv.payment_status).toUpperCase();
  return {
    jc, inv: invId, invNo: invId > 0 ? S(inv.invoice_no) || 'BS2627/' + invId : '', paid: st === 'PAID' || st === 'CREDIT',
    plate: S(j.vehicle_number).trim().toUpperCase(), model: [j.make, j.model].map(x => S(x).trim()).filter(Boolean).join(' '),
    name: S(inv.customer_name).trim() || S(j.name).trim(), phone: (S(inv.customer_phone).trim() || S(j.phone).trim()).replace(/\D/g, '').slice(-10),
    service: S(j.service_type).trim(), advisor: by,
    labour: calc.labour.map(l => ({ name: S(l.name), price: Number(l.price) || 0, free: !!l.free, original: Number(l.original) || 0 })),
    parts: calc.parts.map(p => ({ name: S(p.name), no: S(p.part_no).trim(), qty: iv(p.qty), mrp: Number(p.mrp) || 0, disc: Number(p.discount) || 0, total: Number(p.total) || 0 })),
    labourTotal: calc.labour_sum.total, partsTotal: calc.parts_sum.total, partsQty: calc.parts_sum.qty,
    special: calc.special_discount, coupon: calc.coupon_discount, wallet: calc.wallet_used, round: calc.round_off,
    total: calc.net_payable, advance: calc.advance, balance: calc.balance_due,
  };
}

/* ============================== the PDF (A4, like the invoices ZIP's) ============================== */
const YEL = [0.945, 0.761, 0.196], LYEL = [1, 0.949, 0.8], PALE = [1, 0.996, 0.969], GREY = [0.36, 0.36, 0.36], LINE = [0.82, 0.82, 0.82];
const rs = v => 'Rs. ' + ind(v);
function pdfOf(e, o) {
  const P = new Pdf(`Estimate ${o.no}`), M = 36, W = P.W - 2 * M, RX = M + W, BOT = P.H - 52;
  let y = 0;
  const top = more => {
    P.add(); P.rect(0, 0, P.W, 5, YEL);
    P.text(M, 40, 'BIKE SURGEON', { size: 17, bold: true }); P.text(M, 52, 'Service estimate', { size: 8.5, color: GREY });
    P.text(M, 66, 'SDRM AUTOMOTIVE PRIVATE LIMITED', { size: 8.5, bold: true });
    P.text(M, 77, '432 1st Main Road, PB Road, Davanagere - 577006, Karnataka', { size: 8, color: GREY }); P.text(M, 88, 'GSTIN 29ABPCS9793M1ZW', { size: 8, color: GREY });
    P.text(RX, 40, 'ESTIMATE', { size: 14, bold: true, align: 'r' });
    P.rect(RX - 84, 45, 84, 11, YEL); P.text(RX - 42, 53.2, 'NOT A TAX INVOICE', { size: 7, bold: true, align: 'c' });
    P.text(RX, 68, 'Estimate no  ' + o.no, { size: 9, bold: true, align: 'r' }); P.text(RX, 80, 'Date  ' + o.when, { size: 9, align: 'r' });
    P.text(RX, 92, 'Valid until  ' + o.until, { size: 9, align: 'r' });
    if (more) P.text(RX, 104, '(continued)', { size: 8, color: GREY, align: 'r' }); else P.text(RX, 104, 'Job card  ' + e.jc, { size: 9, align: 'r' });
    P.line(M, 111, RX, 111, { w: 1.2 }); y = 124;
  };
  const room = h => { if (y + h <= BOT) return false; top(true); return true; };
  top(false);
  // who and which bike
  const Lf = [['Customer', e.name || 'Customer']], Rt = [];
  if (e.phone) Lf.push(['Mobile', e.phone]);
  if (e.invNo) Lf.push(['Bill', e.invNo + ' (not paid yet)']);
  if (e.plate) Rt.push(['Vehicle', e.plate]); if (e.model) Rt.push(['Model', e.model]);
  if (e.service) Rt.push(['Service', e.service]);
  if (e.advisor) Rt.push(['Advisor', e.advisor]);
  const col = (list, x, w) => { let yy = y; for (const [k, v] of list) { P.text(x, yy + 9, k, { size: 8, bold: true }); for (const l of wrap(v, w - 58, 8.5, k === 'Customer', 2)) { P.text(x + 58, yy + 9, l, { size: 8.5, bold: k === 'Customer' }); yy += 11; } yy += 2; } return yy; };
  y = Math.max(col(Lf, M, 268), col(Rt, M + 280, W - 280)) + 10;
  // the tables
  const head = cols => { P.rect(M, y, W, 16, LYEL); let x = M; for (const [l, w, a] of cols) { P.text(a === 'r' ? x + w - 3 : x + 3, y + 11, l, { size: 8, bold: true, align: a }); x += w; } P.line(M, y + 16, RX, y + 16, { w: 0.8 }); y += 16; };
  const row = (cols, vals, name, sub, bold) => {
    const nl = wrap(name, cols[1][1] - 6, 8, bold, 2), h = Math.max(15, 5 + nl.length * 10 + (sub ? 8 : 0));
    if (room(h + 2)) head(cols);
    let x = M;
    cols.forEach(([, w, a], k) => {
      if (k === 1) { nl.forEach((t, i) => P.text(x + 3, y + 11 + i * 10, t, { size: 8, bold })); if (sub) P.text(x + 3, y + 10 + nl.length * 10, fit(sub, w - 6, 7), { size: 7, color: GREY }); }
      else if (vals[k] !== '') P.text(a === 'r' ? x + w - 3 : x + 3, y + 11, fit(vals[k], w - 6, 8, bold), { size: 8, bold, align: a });
      x += w;
    });
    y += h; P.line(M, y, RX, y, { w: bold ? 0.8 : 0.3, color: bold ? [0, 0, 0] : LINE });
  };
  const LC = [['#', 18, 'l'], ['Labour', W - 18 - 90, 'l'], ['Amount', 90, 'r']];
  if (room(40)) { /* a new page */ }
  head(LC);
  if (!e.labour.length) row(LC, ['', '', ''], 'No labour on this job card yet.', '', false);
  e.labour.forEach((l, i) => row(LC, [String(i + 1), '', l.free ? 'Free' : ind(l.price)], l.name, l.free ? `Free service (saved Rs. ${ind(l.original)})` : '', false));
  row(LC, ['', '', ind(e.labourTotal)], 'Labour total', '', true);
  y += 10;
  const PC = [['#', 18, 'l'], ['Part', W - 18 - 34 - 62 - 52 - 70, 'l'], ['Qty', 34, 'r'], ['MRP', 62, 'r'], ['Disc.', 52, 'r'], ['Amount', 70, 'r']];
  if (room(40)) { /* a new page */ }
  head(PC);
  if (!e.parts.length) row(PC, ['', '', '', '', '', ''], 'No parts on this job card\'s bill yet.', '', false);
  e.parts.forEach((p, i) => row(PC, [String(i + 1), '', String(p.qty), ind(p.mrp), p.disc > 0 ? ind(p.disc) : '-', ind(p.total)], p.name, p.no ? 'Part no ' + p.no : '', false));
  row(PC, ['', '', e.partsQty ? String(e.partsQty) : '', '', '', ind(e.partsTotal)], 'Parts total', '', true);
  y += 12;
  // the money
  const TT = [['Labour', ind(e.labourTotal)], ['Parts', ind(e.partsTotal)]];
  if (e.special > 0) TT.push(['Special discount', '-' + ind(e.special)]);
  if (e.coupon > 0) TT.push(['Coupon', '-' + ind(e.coupon)]);
  if (e.wallet > 0) TT.push(['Wallet', '-' + ind(e.wallet)]);
  if (e.round) TT.push(['Round off', ind(e.round)]);
  TT.push(['Estimated total', rs(e.total), true]);
  if (e.advance > 0) { TT.push(['Advance paid', ind(Math.min(e.advance, e.total))]); TT.push(['Balance to pay', rs(e.balance), true]); }
  const bw2 = 220, bh = TT.length * 14 + 12;
  if (room(bh + 4)) { /* a new page */ }
  P.line(RX - bw2, y, RX, y, { w: 0.8 }); P.line(RX - bw2, y + bh, RX, y + bh, { w: 0.8 }); P.line(RX - bw2, y, RX - bw2, y + bh, { w: 0.8 }); P.line(RX, y, RX, y + bh, { w: 0.8 });
  let ty = y + 16;
  for (const [k, v, b] of TT) { P.text(RX - bw2 + 8, ty, k, { size: b ? 9.5 : 8.5, bold: !!b }); P.text(RX - 8, ty, v, { size: b ? 9.5 : 8.5, bold: !!b, align: 'r' }); ty += 14; }
  y += bh + 16;
  // the terms (the old billing's quotation, for an estimate given while the work goes on)
  const terms = ['This is an estimate only: the final bill can change with the parts and work actually needed.', 'Prices include GST and can change without notice.',
    `Valid for ${VALID_DAYS} days from the date above (until ${o.until}).`, 'Not a tax invoice: the tax invoice is given with the payment.'];
  const th = 22 + terms.length * 11;
  if (room(th + 30)) { /* a new page */ }
  P.rect(M, y, W, th, YEL); P.rect(M + 1.5, y + 1.5, W - 3, th - 3, PALE);
  P.text(M + 9, y + 14, 'TERMS', { size: 8.5, bold: true });
  terms.forEach((t, i) => P.text(M + 9, y + 26 + i * 11, '-  ' + fit(t, W - 26, 8), { size: 8, color: [0.2, 0.2, 0.2] }));
  y += th + 16;
  P.text(M + W / 2, y, `Thank you for choosing Bike Surgeon. We care for your bike.${o.by ? '  Prepared by ' + o.by + '.' : ''}`, { size: 8, color: [0.54, 0.54, 0.54], align: 'c' });
  return P.build();
}
const pad = n => String(n).padStart(2, '0');
const clockOf = d => { const h = d.getHours(); return `${pad(((h + 11) % 12) + 1)}:${pad(d.getMinutes())} ${h < 12 ? 'am' : 'pm'}`; };
// an estimate's PDF, written down in the log: kind 'print' (the counter or the job card) or 'wa' (sent on WhatsApp)
async function make(jcId, byName, kind, e0) {
  const e = e0 || await of(jcId);
  if (e.paid) throw fail(409, `Job card #${e.jc} is paid already: print its bill instead.`);
  const rev = revOf(e.jc, e.total), no = `EST-${e.jc}-${rev}`;
  const d = C.now(), until = new Date(d.getTime()); until.setDate(until.getDate() + VALID_DAYS);
  const pdf = pdfOf(e, { no, when: `${C.dmy(d)}, ${clockOf(d)}`, until: C.dmy(until), by: S(byName).trim() });
  tables();
  const row = db.run('INSERT INTO est_log (jc, inv, rev, total, kind, by, at, phone, st) VALUES (?,?,?,?,?,?,?,?,?)', e.jc, e.inv || null, rev, e.total, kind, S(byName).trim() || null,
    X.now().ymdHis, e.phone || null, kind === 'print' ? 'made' : 'sending');
  return { pdf, e, no, o: { no, when: `${C.dmy(d)}, ${clockOf(d)}`, until: C.dmy(until), by: S(byName).trim() }, id: Number(row && row.lastInsertRowid) || 0,
    name: `Estimate ${e.plate.replace(/\s+/g, '') || 'JC' + e.jc}.pdf` };
}
// the counter's Print estimate and Send (the bill page, Ongoing invoices and its search): the billing's name of the login, else its own
async function byOf(me) {
  let by = S(me && me.name).trim();
  try { const st = await X.staffOf(me); if (st && st.n) by = st.n; } catch { /* the login's own name */ }
  return by;
}
async function print(me, jc) { return make(jc, await byOf(me), 'print'); }

/* ============================== the picture (WhatsApp) ============================== */
const rsI = v => '\u20b9' + ind(v);
function imgOf(e, o) {
  const sub = t => ({ k: 'c', t, v: 'sub', c: '#333333' }), row = (l, r, big) => ({ k: 'row', l, r, ...(big ? { big: 1 } : {}) });
  const out = [{ k: 'c', t: 'BIKE SURGEON', v: 'shop', ls: 1 }, sub('SDRM AUTOMOTIVE PRIVATE LIMITED'), sub('432 1ST MAIN RD, PB ROAD, DAVANAGERE-577006'), sub('GSTIN: 29ABPCS9793M1ZW'),
    { k: 'hr' }, { k: 'c', t: 'SERVICE ESTIMATE', v: 't' }, sub(`Not a tax invoice · valid till ${o.until}`), { k: 'hr' },
    row('Estimate', o.no), row('Date', o.when), row('Job card', '#' + e.jc), ...(e.plate ? [row('Vehicle', e.plate)] : []), ...(e.model ? [row('Model', e.model)] : []),
    ...(e.name ? [row('Customer', e.name)] : []), ...(e.phone ? [row('Mobile', show(e.phone))] : []), { k: 'hr' }];
  if (e.labour.length) out.push({ k: 'table', cols: [{ h: 'Labour' }, { h: 'Amount', w: 160, r: 1 }],
    rows: e.labour.map(l => [l.name, l.free ? (l.original ? `Free (${rsI(l.original)})` : 'Free') : rsI(l.price)]) });
  if (e.parts.length) out.push({ k: 'table', cols: [{ h: 'Parts' }, { h: 'Qty', w: 64, r: 1 }, { h: 'Amount', w: 160, r: 1 }],
    rows: e.parts.map(p => [p.no ? [p.name, p.no] : p.name, String(p.qty), rsI(p.total)]) });
  if (!e.labour.length && !e.parts.length) out.push({ k: 'p', runs: [{ t: 'No labour or parts on this job card yet.' }] });
  out.push({ k: 'hr' }, row(`Labour (${e.labour.length} line${e.labour.length === 1 ? '' : 's'})`, rsI(e.labourTotal)), row(`Parts (${e.partsQty || 0} item${e.partsQty === 1 ? '' : 's'})`, rsI(e.partsTotal)));
  if (e.special) out.push(row('Special discount', '- ' + rsI(e.special)));
  if (e.coupon) out.push(row('Coupon', '- ' + rsI(e.coupon)));
  if (e.wallet) out.push(row('Wallet', '- ' + rsI(e.wallet)));
  if (e.round) out.push(row('Round off', (e.round < 0 ? '- ' : '') + rsI(Math.abs(e.round))));
  out.push(row('Estimated total', rsI(e.total), 1));
  if (e.advance) out.push(row('Advance paid', rsI(e.advance)), row('Balance', rsI(e.balance)));
  out.push({ k: 'yel', runs: [{ t: 'This is an estimate.', b: 1 }, { t: ' The final bill can change if more work or parts are needed.' }] });
  if (o.by) out.push({ k: 'p', runs: [{ t: `Made by ${o.by}` }] });
  return out;
}

/* ============================== WhatsApp (SmartPing) ============================== */
// Sam 14 Dec 1:23 PM IST ("it will go to the WhatsApp through the backend ... from the smart ping"), and 2:07 PM ("do it fast,
// make it an image ... the estimate with the labour and everything should go"): the estimate goes as a PICTURE (drawn here like
// the counter's receipt pictures, rcptimg.js) from our SmartPing number to the job card's mobile. Until Sam's own template is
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
      try { png = IMG.render(imgOf(e, m.o)); } catch (er) { console.error('estimate picture:', er.message); throw new Error('the estimate picture was not made'); }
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

module.exports = { of, last, make, print, send, sendMe, waState, pub, EST_TPL, STANDIN, _: { pdfOf, imgOf, revOf, tables, spWhy } };
