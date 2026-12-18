// Reads a vendor bill (photos or a PDF) with the AI reader and gives back the lines. The file is only held in memory
// while it is read; it is never written to disk or the database (Sam: bill photos are never kept).
// INVOICE_READER_URL: POST { image: <base64>, mime } (one page each) and answers
//   { no, date, gstin, total, tax, lines: [{ pno, name, brand, hsn, qty, rate, mrp, gst, amt, unsure }] }
// Same contract as the cashier panel's reader, with part no., MRP and GST added. tax (the bill's GST amount) and unsure (the
// fields of a line the reader could not read clearly: shown red for the cashier to check) are optional (update 26, 3 Dec).
// Or ANTHROPIC_API_KEY (no INVOICE_READER_URL): the server sends all pages in one request to Claude and gets the same
// fields back as JSON (READER_MODEL, default claude-opus-5-5). Plain fetch: this portal has no npm packages but express.
// Without either the cashier types the lines.
'use strict';
const MAX = 8 * 1024 * 1024;
const num = v => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) / 100 : null);
const s = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

function decode(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  return buf.length && buf.length <= MAX ? { mime: m[1], buf } : null;
}

const FIELDS = ['pno', 'name', 'hsn', 'qty', 'rate', 'mrp', 'gst'];
const LINE = { type: 'object', additionalProperties: false, required: ['pno', 'name', 'brand', 'hsn', 'qty', 'rate', 'rate_list', 'mrp', 'rate_incl', 'gst', 'amt', 'unsure'],
  properties: { pno: { type: 'string' }, name: { type: 'string' }, brand: { type: 'string' }, hsn: { type: 'string' }, qty: { type: 'number' },
    rate: { type: 'number' }, rate_list: { type: 'number' }, mrp: { type: 'number' }, rate_incl: { type: 'number' }, gst: { type: 'number' }, amt: { type: 'number' },
    unsure: { type: 'array', items: { type: 'string', enum: FIELDS } } } };
const SCHEMA = { type: 'object', additionalProperties: false, required: ['vendor', 'no', 'date', 'gstin', 'total', 'tax', 'lines'],
  properties: { vendor: { type: 'string' }, no: { type: 'string' }, date: { type: 'string' }, gstin: { type: 'string' }, total: { type: 'number' }, tax: { type: 'number' }, lines: { type: 'array', items: LINE } } };
const ASK = `These are the pages of one vendor bill (purchase invoice) of an Indian motorcycle spare parts shop. Read it and fill the JSON.
vendor: the VENDOR's (seller's) business name as printed at the top of the bill, not the buyer's (Bike Surgeon, Bike Pharma, The Moto Lab).
no: the vendor's bill / invoice number. date: the bill date as YYYY-MM-DD. gstin: the VENDOR's (seller's) GSTIN, not the buyer's. total: the grand total payable in rupees.
tax: the bill's total GST amount in rupees (CGST + SGST, or IGST, of all pages together), 0 if not printed.
lines: every item line on every page, in order, once each (a line repeated at a page break counts once). pno: the item's part number / part code exactly as printed (a code that wraps onto a second line is one part number). Many bills have no separate part number column and print the code inside the description: "BAJAJ 36JZ0294 (KIT CHAIN SPROCKET N125)" is pno "36JZ0294", name "Kit chain sprocket N125", brand "Bajaj"; "JP511230 VALVE EXHAUST" is pno "JP511230", name "Valve exhaust"; a description that is only a code, "JG181428", is pno "JG181428". For tyres and tubes the size and pattern are the name ("100/80-12 Lyfe Max TL 56J") and the maker's code after them ("...-114821") is the pno. A part code written by hand on the line may be used (then put pno in unsure). If the line has no part code at all ("Front Shield Dio Bs4", "Battery Clamp"), pno is "": never use the HSN, a size, a bike model or a made-up code as the part number.
name: the description without the part code. If the bill gives only the code and no words, write a short clear item name: maker + what the item is (from the HSN, e.g. 8507 battery, 4011 tyre, 4013 tube, 2710 oil, 8511 spark plug, 8512 light or horn, 7318 nut / bolt) + the model, e.g. "Exide battery XLTZ4A". Never give a name that is only the part number.
brand: the bike brand or part maker if printed or clear from the part (Hero, Honda, Bajaj, TVS, Yamaha, Suzuki, Royal Enfield, KTM...), else "".
hsn: HSN code or "". qty: quantity. rate: the net price of ONE unit before GST, after any trade discount on the line. rate_list: the printed price of ONE unit before any discount on the line and before GST (the Rate / Unit Price column); the same as rate when the line has no discount. mrp: MRP of one unit. Use the MRP / M.R.P. / list price column if there is one. If there is no MRP column but the bill shows a tax-inclusive price of one unit before the line discount (e.g. a column "Rate (Incl. of Tax)" next to the rate without tax, then a Disc. % column), that inclusive price is the MRP. Else 0. rate_incl: a printed tax-inclusive price of one unit before discount (a column like "Rate (Incl. of Tax)"), else 0.
gst: GST % of the line (CGST + SGST, or IGST), e.g. 18 or 28. amt: line amount as printed.
unsure: the fields of this line you could not read clearly (smudged, cut off, handwritten over, or not sure which column), from pno, name, hsn, qty, rate, mrp, gst; [] when all are clear.
Use "" or 0 for anything not printed. Never guess numbers. Do not include totals, freight or round-off as item lines.
Numbers written by hand on the bill (ticks, sums, the shop's own price notes next to the lines) are not printed values: never use them for rate, rate_list, mrp, rate_incl or the discount; read the printed numbers only.`;

async function readWithClaude(list) {
  const content = list.map(f => f.mime === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.buf.toString('base64') } }
    : { type: 'image', source: { type: 'base64', media_type: f.mime, data: f.buf.toString('base64') } });
  content.push({ type: 'text', text: ASK });
  return askClaude(content);
}
// the error text the API gives (never the key), for the root word aikey
const why = t => { try { const e = JSON.parse(t).error; return e ? `${e.type || ''}: ${e.message || ''}`.slice(0, 240) : ''; } catch { return String(t || '').slice(0, 120); } };
async function askClaude(content) {
  const r = await fetch(`${process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com'}/v1/messages`, { method: 'POST', signal: AbortSignal.timeout(180000),
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01' },
    body: JSON.stringify({ model: process.env.READER_MODEL || 'claude-opus-5-5', max_tokens: 16000, fallbacks: 'default', output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content }] }) });
  if (!r.ok) {
    const t = (await r.text().catch(() => '')).slice(0, 600);
    console.error('bill reader: Claude answered', r.status, t.slice(0, 300));
    return { status: r.status, why: why(t), fail: r.status === 401 || r.status === 403 ? 'The AI reader key is not accepted. Ask the owner, and type the lines for now.' : `The AI reader answered ${r.status}. Try again or type the lines.` };
  }
  const d = await r.json();
  if (d.stop_reason === 'refusal') return { fail: 'The AI reader could not read this bill. Type the lines.' };
  if (d.stop_reason === 'max_tokens') return { fail: 'The bill is too long to read at once. Read fewer pages at a time.' };
  const t = (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  try { return { data: JSON.parse(t) }; } catch { return { fail: 'The AI reader gave an unreadable answer. Try again or type the lines.' }; }
}
// The root word aikey (Sam 3 Dec): the same request as a bill (key, model, headers, JSON answer) with one line of text and no
// picture, so a key can be tested without a bill. Answers { ok, msg } in plain words; never prints the key.
async function ping() {
  if (process.env.INVOICE_READER_URL) return { ok: true, msg: 'INVOICE_READER_URL is set, so bills are read there and not with the key.' };
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, msg: 'No key in the Inventory .env yet.' };
  try {
    const x = await askClaude([{ type: 'text', text: 'This is a test call with no bill attached. Answer with empty text, 0 for numbers and no lines.' }]);
    if (x.fail) return { ok: false, msg: `${x.status ? `answered ${x.status}` : x.fail}${x.why ? ` (${x.why})` : ''}` };
    return { ok: true, msg: `answered, model ${process.env.READER_MODEL || 'claude-opus-5-5'}` };
  } catch (e) { return { ok: false, msg: `no answer (${String(e.message || e).slice(0, 120)})` }; }
}

// a name that is only the part number gets maker + item type from the HSN (Sam 6 Nov: Exide bills print only the code)
const HSN_ITEM = [['8507', 'battery'], ['4011', 'tyre'], ['4013', 'tube'], ['2710', 'oil'], ['3403', 'oil'], ['8511', 'spark plug'], ['8512', 'light'], ['7318', 'nut / bolt'], ['4016', 'rubber part'], ['8714', 'part']];
const key = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function nameOf(l) {
  const name = s(l.name, 120), pno = s(l.pno, 40);
  if (name && key(name) !== key(pno)) return name;
  const item = (HSN_ITEM.find(([h]) => String(l.hsn || '').startsWith(h)) || [])[1];
  return item ? s(`${s(l.brand, 40) ? s(l.brand, 40) + ' ' : ''}${item} ${pno}`, 120) : name;
}
// Sam 18 Dec 2026: on many bills the part code is only inside the description ("BAJAJ 36JZ0294 (KIT CHAIN SPROCKET N125)",
// "JP511230 VALVE EXHAUST"). When the reader left pno empty, one clear code is taken out of the description: letters and at
// least 4 digits, 7 to 20 long (36JZ0294, 61310-K23-D60), or a dashed number (09280-25010). Not for tyres and tubes (sizes),
// and nothing when the description has two such codes. No code at all: pno stays empty and the Manager types it later.
const codeIn = (name, hsn) => {
  if (/^40(11|13)/.test(String(hsn || ''))) return '';
  const toks = String(name || '').split(/[\s(),;:]+/).map(t => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '')).filter(Boolean);
  const hits = [...new Set(toks.filter(t => {
    if (/[^A-Za-z0-9.-]/.test(t)) return false;
    const c = t.replace(/[.-]/g, ''), d = (c.match(/\d/g) || []).length;
    return c.length >= 7 && c.length <= 20 && (/[A-Za-z]/.test(c) ? d >= 4 : /-/.test(t) && d >= 7);
  }).map(t => t.toUpperCase()))];
  return hits.length === 1 ? hits[0] : '';
};
// the description without the code (and without the brand word in front): "BAJAJ 36JZ0294 (KIT CHAIN SPROCKET N125)" -> "KIT CHAIN SPROCKET N125"
const restOf = (name, code, brand) => {
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let r = String(name || '').replace(new RegExp(`(^|[^A-Za-z0-9])${esc(code)}(?=$|[^A-Za-z0-9])`, 'i'), '$1').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
  const b = s(brand, 40);
  if (b && r.toUpperCase().startsWith(b.toUpperCase() + ' ')) r = r.slice(b.length).trim();
  return r.replace(/^[-–:,.\s]+|[-–:,\s]+$/g, '') || code;
};
const withCode = l => { if (s(l.pno, 40)) return l; const c = codeIn(l.name, l.hsn); return c ? { ...l, pno: c, name: restOf(l.name, c, l.brand) } : l; };
// Sam 18 Dec 2026, 5:29 PM IST ("रेट भी एमआरपी है तो वो ऑटोमेटिकली रीड करना चाहिए"): a bill with no MRP column and no price with tax
// (Shree Navale, the CEAT dealer: Rate / Unit Price before GST) gives mrpRate = that rate before the line discount + its GST,
// to the rupee (485.59 at 18 % = 573, as the shop writes on these bills). mrp stays the printed MRP only: the parts list's MRP
// comes before mrpRate (server/flow.js lookLines), and the Manager can change either.
const rateMrp = l => { const base = num(l.rate_list) > 0 ? num(l.rate_list) : num(l.rate) > 0 ? num(l.rate) : 0, g = num(l.gst) > 0 && num(l.gst) <= 28 ? num(l.gst) : 0;
  return base > 0 ? Math.round(base * (1 + g / 100)) : 0; };
const clean = l0 => { const l = withCode(l0), mrp = num(l.mrp) > 0 ? num(l.mrp) : num(l.rate_incl) > 0 ? num(l.rate_incl) : 0;
  return ({ pno: s(l.pno, 40), name: nameOf(l), brand: s(l.brand, 40), hsn: s(l.hsn, 12), qty: num(l.qty) || 1, rate: num(l.rate) ?? 0, mrp, mrpRate: mrp > 0 ? 0 : rateMrp(l), gst: num(l.gst), amt: num(l.amt) ?? 0,
    unsure: [...new Set((Array.isArray(l.unsure) ? l.unsure : []).map(String).filter(k => FIELDS.includes(k)))] }); };

async function readBill(files) {
  const url = process.env.INVOICE_READER_URL;
  const list = (Array.isArray(files) ? files : [files]).slice(0, 6).map(decode);
  if (!list.length || list.some(x => !x)) return { ok: false, reason: 'Use JPG, PNG or PDF files under 8 MB (up to 6).' };
  if (!url && process.env.ANTHROPIC_API_KEY) {
    try {
      const x = await readWithClaude(list);
      if (x.fail) return { ok: false, reason: x.fail };
      const d = x.data, out = { ok: true, lines: [], vendor: d.vendor ? s(d.vendor, 100) : null, no: d.no ? s(d.no, 40) : null, date: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : null, gstin: d.gstin ? s(d.gstin, 15).toUpperCase() : null, total: num(d.total) || null, tax: num(d.tax) || null };
      for (const l of (Array.isArray(d.lines) ? d.lines : []).slice(0, 300)) { const line = clean(l); if (line.pno || line.name) out.lines.push(line); }
      return out;
    } catch (e) { console.error('bill reader:', e.message); return { ok: false, reason: 'The AI reader did not answer. Try again or type the lines.' }; }
    finally { list.length = 0; }
  }
  if (!url) return { ok: false, reason: 'The AI bill reader is not set up on this server yet. Type the lines.' };
  const out = { ok: true, lines: [], vendor: null, no: null, date: null, gstin: null, total: null, tax: null };
  try {
    for (const f of list) {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(process.env.INVOICE_READER_KEY ? { Authorization: `Bearer ${process.env.INVOICE_READER_KEY}` } : {}) },
        body: JSON.stringify({ image: f.buf.toString('base64'), mime: f.mime }), signal: AbortSignal.timeout(60000) });
      if (!r.ok) return { ok: false, reason: `The AI reader answered ${r.status}. Type the lines.` };
      const d = await r.json();
      out.vendor ||= d.vendor ? s(d.vendor, 100) : null; out.no ||= d.no ? s(d.no, 40) : null; out.date ||= d.date ? s(d.date, 10) : null; out.gstin ||= d.gstin ? s(d.gstin, 15) : null;
      if (d.total != null) out.total = num(d.total);
      if (num(d.tax) > 0) out.tax = num((out.tax || 0) + num(d.tax));   // one answer per page: the pages' GST adds up
      for (const l of (Array.isArray(d.lines) ? d.lines : []).slice(0, 300)) {
        const line = clean(l);
        // a line printed at the end of one page and the start of the next counts once
        if (!out.lines.some(x => x.pno && x.pno === line.pno && x.qty === line.qty && x.rate === line.rate)) out.lines.push(line);
      }
    }
    return out;
  } catch (e) {
    return { ok: false, reason: 'The AI reader did not answer. Type the lines.' };
  } finally { list.length = 0; }
}

module.exports = { readBill, decode, ping, clean };
