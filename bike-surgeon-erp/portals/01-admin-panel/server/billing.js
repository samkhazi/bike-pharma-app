// server/billing.js — the old billing's own figures inside ERP 2.0 (update 14, 29 Nov 2026).
//
// Sam (29 Nov): "same database ... all invoices, Zoho formats, Bike Pharma, vendors, credit notes, profit and margin,
// graphs — very accurate, the sales numbering must be exact". So nothing here is a new formula: every number is the
// billing's PHP (billing.bikesurgeon.online, the 29 Nov copy "billing.bikesurgeon.online 10.zip") ported line by line:
//   includes/bs-invoice-calc.php     one bill (parts, labour, free service, discounts, round off, money by mode)
//   includes/ml-invoice-calc.php     one Moto Lab bill
//   api/get-sales-data.php           Sales Report (+ includes/bs-pharma-breakdown.php, Bike Pharma by customer type)
//   includes/bs-dealer-credit.php    dealer credit bills, credit notes, what dealers owe
//   includes/bs-bill-list.php        All Invoices list and filters
//   zoho-bulk-export.php             Zoho Invoices / Payments .xlsx (includes/bs-xlsx.php)
//   vendors.php, vendor-view.php, vendor_zoho_export.php
//   includes/bs-business-report.php  Business report (purchase, sales, margin, outstanding, stock)
// The billing reads MySQL through PHP, so the small rules of both are copied too (PHP round / (float) / intval /
// empty, MySQL STR_TO_DATE, trailing-space and case-insensitive text comparison, DECIMAL sums). The tables are read
// whole (read only, the same login as the bills) and every value is read as text, exactly as PHP's mysqli gives it.
'use strict';

const zlib = require('node:zlib');
const C = require('./clock');

/* ============================== PHP behaviour ============================== */
const PHP_WS = ' \t\n\r\0\x0B';
const ptrim = (v, ch = PHP_WS) => {                                  // PHP trim()
  const s = v == null ? '' : String(v); let a = 0, b = s.length;
  while (a < b && ch.includes(s[a])) a++;
  while (b > a && ch.includes(s[b - 1])) b--;
  return s.slice(a, b);
};
const NUMRE = /^[ \t\n\r\v\f]*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/;
function fl(v) {                                                     // PHP (float)
  if (v == null || v === false) return 0;
  if (v === true) return 1;
  if (typeof v === 'number') return v;
  const m = NUMRE.exec(String(v)); if (!m) return 0;
  const n = Number(m[1]); return Number.isFinite(n) ? n : 0;
}
const iv = v => { const n = Math.trunc(fl(v)); return Object.is(n, -0) ? 0 : n; };   // PHP intval
const pow10 = p => (p >= 0 && p <= 22 ? Number('1e' + p) : Math.pow(10, p));
const rhelp = x => (x >= 0 ? Math.floor(x + 0.5) : Math.ceil(x - 0.5));
function rp(value, places = 2) { return rpm(value, places, rhelp); }   // PHP 8.3 round() (pre-rounding to 15 digits)
function rpm(value, places, h) {                                      // the same with another rounding mode (h = helper)
  value = Number(value);
  if (!Number.isFinite(value) || value === 0) return value || 0;
  const precPlaces = 14 - Math.floor(Math.log10(Math.abs(value)));
  const f1 = pow10(Math.abs(places));
  let t;
  if (precPlaces > places && precPlaces - 15 < places) {
    let use = precPlaces < -60 ? -60 : precPlaces;
    t = h(use >= 0 ? value * pow10(use) : value / pow10(-use));
    use = Math.max(-60, places - use);
    t = t / pow10(Math.abs(use));
  } else {
    t = places >= 0 ? value * f1 : value / f1;
    if (Math.abs(t) >= 1e15) return value;
  }
  t = h(t);
  t = places > 0 ? t / f1 : t * f1;
  return Object.is(t, -0) ? 0 : t;
}
// PHP 8.4 dropped the "pre-rounding"; both give the same answer on every amount the billing stores (2 decimals)
const empty = v => v == null || v === false || v === '' || v === '0' || v === 0 || (Array.isArray(v) && !v.length);
const lowA = v => String(v ?? '').replace(/[A-Z]+/g, m => m.toLowerCase());     // strtolower (PHP 8: ASCII only)
const upA = v => String(v ?? '').replace(/[a-z]+/g, m => m.toUpperCase());      // strtoupper
const ieq = (a, b) => lowA(a) === lowA(b);                                       // strcasecmp(a, b) === 0
function nf(v, dec = 0, dp = '.', ts = ',') {                       // number_format()
  let x = rp(fl(v), dec); const neg = x < 0 && rp(Math.abs(x), dec) !== 0; x = Math.abs(x);
  const [i, f] = x.toFixed(dec).split('.');
  return (neg ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, ts) + (dec > 0 ? dp + f : '');
}
const money = v => '₹' + nf(v, 2);                                  // dl_money()
const pstr = v => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(14)))) : v == null ? '' : v === true ? '1' : v === false ? '' : String(v));
// PHP 8 string <=> string: numeric strings compare as numbers, else byte order
const NUMSTR = /^[ \t\n\r\v\f]*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[ \t\n\r\v\f]*$/;
function pcmp(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : a > b ? 1 : 0;
  if (typeof a === 'boolean' || typeof b === 'boolean') return (!!a === !!b) ? 0 : (a ? 1 : -1);
  if (typeof a === 'number' || typeof b === 'number') {
    const s = typeof a === 'number' ? b : a;
    if (typeof s === 'string' && !NUMSTR.test(s)) { a = pstr(a); b = pstr(b); }
    else { a = fl(a); b = fl(b); return a < b ? -1 : a > b ? 1 : 0; }
  }
  a = String(a ?? ''); b = String(b ?? '');
  if (NUMSTR.test(a) && NUMSTR.test(b)) { const x = fl(a), y = fl(b); return x < y ? -1 : x > y ? 1 : 0; }
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}
const acmp = (x, y) => { for (let i = 0; i < x.length; i++) { const c = pcmp(x[i], y[i]); if (c) return c; } return 0; };   // [..] <=> [..]
// natcasesort(): PHP's strnatcasecmp (ext/standard/strnatcmp.c)
function natcmp(a, b) {
  a = lowA(a); b = lowA(b);
  const isd = c => c >= '0' && c <= '9', isw = c => c === ' ' || (c >= '\t' && c <= '\r');
  let ai = 0, bi = 0; const ae = a.length, be = b.length;
  if (!ae || !be) return ae === be ? 0 : ae ? 1 : -1;
  while (true) {
    let ca = a[ai], cb = b[bi];
    while (ca !== undefined && isw(ca)) ca = a[++ai];
    while (cb !== undefined && isw(cb)) cb = b[++bi];
    if (ca !== undefined && cb !== undefined && isd(ca) && isd(cb)) {
      const frac = ca === '0' || cb === '0';
      if (frac) {                                                     // compare_left: fractional part
        while (true) {
          const da = isd(a[ai] || ''), db = isd(b[bi] || '');
          if (!da && !db) break; if (!da) return -1; if (!db) return 1;
          if (a[ai] < b[bi]) return -1; if (a[ai] > b[bi]) return 1; ai++; bi++;
        }
      } else {                                                        // compare_right: longest run wins
        let bias = 0;
        while (true) {
          const da = isd(a[ai] || ''), db = isd(b[bi] || '');
          if (!da && !db) { if (bias) return bias; break; }
          if (!da) return -1; if (!db) return 1;
          if (!bias) bias = a[ai] < b[bi] ? -1 : a[ai] > b[bi] ? 1 : 0;
          ai++; bi++;
        }
      }
      if (ai >= ae && bi >= be) return 0;
      if (ai >= ae) return -1; if (bi >= be) return 1;
      continue;
    }
    if (ca === undefined && cb === undefined) return 0;
    if (ca === undefined) return -1; if (cb === undefined) return 1;
    if (ca < cb) return -1; if (ca > cb) return 1;
    ai++; bi++;
    if (ai >= ae && bi >= be) return 0;
    if (ai >= ae) return -1; if (bi >= be) return 1;
  }
}
const natcasesort = names => [...names].sort(natcmp);              // stable, like PHP 8
const pad2 = n => String(n).padStart(2, '0');
// DateTime::createFromFormat('!d-m-Y' | '!Y-m-d', s): exact pattern, out-of-range day/month roll over (31-02 → 03-03)
function mkDate(y, m, d) { const t = new Date(Date.UTC(2000, 0, 1)); t.setUTCFullYear(y, m - 1, d); return t; }
const ymdOf = t => `${String(t.getUTCFullYear()).padStart(4, '0')}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
const dmyOf = t => `${pad2(t.getUTCDate())}-${pad2(t.getUTCMonth() + 1)}-${String(t.getUTCFullYear()).padStart(4, '0')}`;
function pdmy(s) { const m = /^(\d{1,2})-(\d{1,2})-(\d{1,4})$/.exec(String(s ?? '')); return m ? mkDate(+m[3], +m[2], +m[1]) : null; }
function pymd(s) { const m = /^(\d{1,4})-(\d{1,2})-(\d{1,2})$/.exec(String(s ?? '')); return m ? mkDate(+m[1], +m[2], +m[3]) : null; }
const dayNo = t => Math.round(t.getTime() / 86400000);              // days since 1970 (for diff->days)
// date('d-m-Y h:i A', strtotime('Y-m-d H:i:s')) — the billing server is on India time, so it is the same clock text
function phpStamp(s, fmt) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(s ?? '').trim());
  if (!m) return '';
  const t = mkDate(+m[1], +m[2], +m[3]), h = +(m[4] || 0), mi = m[5] || '00';
  const y = t.getUTCFullYear(), Y = y < 0 ? '-' + String(-y).padStart(4, '0') : String(y).padStart(4, '0');
  const parts = { d: pad2(t.getUTCDate()), m: pad2(t.getUTCMonth() + 1), Y, h: pad2(((h + 11) % 12) + 1), i: mi, A: h < 12 ? 'AM' : 'PM', H: pad2(h) };
  return fmt.replace(/[dmYhiAH]/g, k => parts[k]);
}
const dmyToSlash = dmy => { const t = pdmy(ptrim(dmy)); return t ? dmyOf(t).replace(/-/g, '/') : String(dmy ?? ''); };

/* ============================== MySQL behaviour ============================== */
// Text comparison: the bill tables are utf8mb4_unicode_ci (trailing spaces ignored), the dealer / vendor / labour tables
// utf8mb4_0900_ai_ci (trailing spaces count). Both ignore case and accents.
const fold = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const kPad = v => (v == null ? null : fold(String(v).replace(/ +$/, '')));       // utf8mb4_unicode_ci
const kNo = v => (v == null ? null : fold(String(v)));                            // utf8mb4_0900_ai_ci
const mtrim = v => String(v).replace(/^ +| +$/g, '');                             // TRIM()
const nullif = v => (v == null || String(v).replace(/ +$/, '') === '' ? null : v); // NULLIF(col, '') on a PAD SPACE column
const MYNUM = /^[ \t\n\r\v\f]*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/;
const myNum = v => { if (v == null) return null; const m = MYNUM.exec(String(v)); return m ? Number(m[1]) : 0; };   // text → number in a comparison
// STR_TO_DATE(s, '%d-%m-%Y') of MySQL 8: spaces skipped before each part, 1-2 digit day / month, up to 4 digit year
// (2 digits: 70-99 → 19xx, else 20xx), extra text after the year only warns; an impossible date gives NULL
function strToDate(v) {
  if (v == null) return null;
  const s = String(v); let i = 0;
  const sp = () => { while (i < s.length && ' \t\n\r\v\f'.includes(s[i])) i++; };
  const num = max => { sp(); let j = i, out = ''; if (s[j] === '+' || s[j] === '-') return null; while (j < s.length && j - i < max && s[j] >= '0' && s[j] <= '9') out += s[j++]; if (!out) return null; const n = +out, len = j - i; i = j; return [n, len]; };
  const lit = c => { sp(); if (s[i] !== c) return false; i++; return true; };
  const d = num(2); if (!d || !lit('-')) return null;
  const m = num(2); if (!m || !lit('-')) return null;
  const y = num(4); if (!y) return null;
  let yr = y[0]; if (y[1] <= 2) yr = yr < 70 ? yr + 2000 : yr + 1900;
  const day = d[0], mon = m[0];
  if (mon < 1 || mon > 12 || day < 1 || day > 31) return null;
  if (day > new Date(Date.UTC(2000, mon, 0)).getUTCDate() && !(mon === 2 && day === 29 && ((yr % 4 === 0 && yr % 100 !== 0) || yr % 400 === 0))) return null;
  return `${String(yr).padStart(4, '0')}-${pad2(mon)}-${pad2(day)}`;
}
// DECIMAL text → exact integer of 10^-scale units (MySQL CAST(x AS DECIMAL(p, scale)), extra digits rounded half up)
function decUnits(v, scale) {
  const m = /^[ \t\n\r\v\f]*([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?/.exec(String(v ?? ''));
  if (!m || (!m[2] && !m[3])) return 0n;
  let digits = (m[2] || '') + (m[3] || ''), point = (m[2] || '').length + (m[4] ? Number(m[4]) : 0);
  if (point < 0) { digits = '0'.repeat(-point) + digits; point = 0; }
  if (point > digits.length) digits = digits.padEnd(point, '0');
  const int = digits.slice(0, point) || '0', frac = digits.slice(point);
  let u = BigInt(int) * 10n ** BigInt(scale) + BigInt((frac.slice(0, scale) || '').padEnd(scale, '0') || '0');
  if (frac.length > scale && frac[scale] >= '5') u += 1n;
  return m[1] === '-' ? -u : u;
}
const divRound = (a, b) => { const q = a / b, r = a % b; if (r === 0n) return q; const twice = (r < 0n ? -r : r) * 2n; return twice >= (b < 0n ? -b : b) ? q + (a < 0n ? -1n : 1n) : q; };
const cents = v => Number(decUnits(v, 2));                          // DECIMAL(…,2) text → paise, exact

/* ============================== reading the tables ============================== */
// Columns read from each table (null = every column). A column or table the billing does not have yet is skipped.
const NEED = {
  bs: {
    invoice: null, invoice_items: null, service_invoice: ['id', 'invoice_id', 'job_card_id', 'date'], job_card: null, mechanic: ['id', 'name', 'mechanic_name', 'phone', 'status'],
    job_labour_items: ['id', 'job_card_id', 'labour_name', 'labour_price', 'is_custom'],
    labour_charges: ['id', 'category', 'job_description', 'price_110cc', 'price_125cc', 'price_150cc', 'price_200cc', 'price_300cc', 'price_650cc'],
    cms_products: ['id', 'name', 'serial_no', 'hsn', 'tax_rate', 'discount_to_user', 'brand', 'net_cost_price', 'gross_selling_price', 'stock', 'rack'],
    dealers: null, dealer_credit_notes: null, dealer_credit_alloc: null,
    vendors: null, vendor_bills: null, vendor_bill_items: null, vendor_payments: null, bs_settings: null,
    bay: ['id', 'name', 'url', 'status'],
    service_adviser: ['id', 'name', 'phone', 'status'], feedback_calls: ['id', 'job_card_id', 'overall_rating', 'issue_resolved', 'call_status', 'called_at', 'complaint'],
  },
  ml: {
    invoice: null, invoice_items: null, ml_invoice_labour: null,
    cms_products: ['id', 'name', 'serial_no', 'hsn', 'tax_rate', 'brand', 'net_cost_price', 'gross_selling_price', 'stock', 'purchase_price'],
  },
};
// Tables only one page needs: when this login cannot read one, that page says so and every other page still works
const OPTIONAL = new Set(['bs.bay', 'bs.service_adviser', 'bs.feedback_calls']);
let OB = null;
const ob = () => OB || (OB = require('./oldbill'));
const colCache = { bs: null, ml: null };
async function columnsOf(which) {
  const c = colCache[which];
  if (c && Date.now() - c.at < 10 * 60 * 1000) return c.map;
  const names = Object.keys(NEED[which]).map(t => `'${t}'`).join(',');
  const out = await ob().run(which, `SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${names}) ORDER BY TABLE_NAME, ORDINAL_POSITION`);
  const map = new Map();
  for (const line of out.split('\n')) { const [t, col] = line.replace(/\r$/, '').split('\t'); if (t && col) { if (!map.has(t)) map.set(t, []); map.get(t).push(col); } }
  colCache[which] = { at: Date.now(), map };
  return map;
}
// The live source: the old billing's MySQL through oldbill.js (same login, same cache by table checksum)
const mysqlSource = {
  async load() {
    const T = { bs: {}, ml: {} }, cols = { bs: new Map(), ml: new Map() }, missing = [];
    for (const which of ['bs', 'ml']) {
      if (!ob().on()) break;
      let have;
      try { have = await columnsOf(which); } catch (e) { if (which === 'ml') { T.mlError = e.message; continue; } throw e; }
      for (const [t, want] of Object.entries(NEED[which])) {
        const all = have.get(t);
        if (!all) { T[which][t] = []; missing.push(`${which}.${t}`); continue; }
        const use = want ? want.filter(c => all.includes(c)) : all;
        cols[which].set(t, use);
        const sel = {}; for (const c of use) sel[c] = `CAST(\`${c}\` AS CHAR)`;
        try { T[which][t] = await ob().q(which, t, sel); } catch (e) {
          if (OPTIONAL.has(`${which}.${t}`)) { T[which][t] = []; missing.push(`${which}.${t}`); continue; }
          if (which === 'ml') { T.mlError = e.message; T.ml = {}; break; } throw e; }
      }
    }
    return { T, cols, missing };
  },
};
let source = mysqlSource, last = null, loading = null, wantGen = 0;
const useSource = s => { source = s; last = null; loading = null; };
// One worked-out copy of the billing for every page: rebuilt only when a table changed (oldbill hands back the same
// rows while a table's checksum is unchanged) or the day changed; at most one load at a time. last.gen = how many ERP
// writes (freshen) had happened when its load started: a load that started before the newest write is followed by one more.
function load() {
  if (loading) return loading.gen === wantGen ? loading : loading.then(load, load);
  const gen = wantGen;
  const p = (async () => {
    const { T, cols, missing } = await source.load();
    const today = C.ymd(C.now());
    const arrays = [];
    for (const w of ['bs', 'ml']) for (const t of Object.keys(NEED[w])) arrays.push(T[w] ? T[w][t] : undefined);
    if (last && last.today === today && last.mlError === (T.mlError || '') && arrays.every((a, i) => a === last.arrays[i])) { last.at = Date.now(); last.gen = gen; return last.S; }
    const S = build(T, cols, today); S.missing = missing; S.builtAt = C.stamp(C.now());
    const had = !!last;
    last = { at: Date.now(), arrays, today, mlError: T.mlError || '', S, gen };
    if (had) changedNow();
    return S;
  })();
  p.gen = gen; loading = p;
  p.then(() => { if (loading === p) loading = null; }, () => { if (loading === p) loading = null; });
  return p;
}
// Sam 11 Dec 10:59 AM IST ("Reading the bills… nahi aana chahiye, instantly open hona chahiye"): a page no longer waits while
// the copy is worked out again after a change in the billing. It gets the last copy at once and the new one is worked out
// meanwhile; when that one is different the panel's revision goes up, so the open pages ask again (within 3 seconds) and
// show the new figures. A page waits only for the very first copy, on a new day, and right after the ERP itself wrote a
// bill (freshen: the bill just made must be on its print). strict = wait for a copy newer than maxAgeMs (prints, downloads).
function snapshot(maxAgeMs = 2500, strict = false) {
  const ok = last && last.gen === wantGen && last.today === C.ymd(C.now());
  if (ok && Date.now() - last.at < maxAgeMs) return Promise.resolve(last.S);
  if (ok && !strict) { load().catch(e => console.error('billing copy:', String(e.message).slice(0, 200))); return Promise.resolve(last.S); }
  return load();
}
// after the ERP wrote a bill (billwrite.js): the next page or print waits for a copy read after the write
const freshen = () => { wantGen++; };
// a background load found the billing changed: the panel's revision goes up (the open pages ask again)
function changedNow() {
  try { const db = require('./db'), store = require('./store'); db.setSetting('revision', store.revision() + 1); } catch { /* the tests' copy without the panel */ }
}
// worked out ahead (oldbill.js: at the start and after a change it saw), so the first page after it does not wait
const warm = () => { if (ob().on()) load().catch(e => console.error('billing copy:', String(e.message).slice(0, 200))); };

/* ============================== Bike Surgeon bill engine (includes/bs-invoice-calc.php) ============================== */
const LABOUR_GST = 18, LABOUR_SAC = '998714';
const CCOL = { '110cc': 'p110', '125cc': 'p125', '150cc': 'p150', '200cc': 'p200', '300cc': 'p300', '650cc': 'p650' };
const PCOL = { p110: 'price_110cc', p125: 'price_125cc', p150: 'price_150cc', p200: 'price_200cc', p300: 'price_300cc', p650: 'price_650cc' };
const WS = '[ \\t\\n\\x0B\\f\\r]';
const GS_RE = new RegExp(`^${WS}*general${WS}+servic`, 'i');                       // fs_is_gs_name
const isGs = n => GS_RE.test(String(n ?? ''));
function bsPayBucket(m) {
  m = lowA(ptrim(m));
  if (m === '' || m === 'cash') return 'cash';
  if (['upi', 'phonepe', 'gpay', 'googlepay', 'paytm'].includes(m)) return 'upi';
  return 'card';
}
const roundDown = a => { a = rp(fl(a), 2); return a <= 0 ? 0 : Math.floor(a + 1e-9); };
const bsDisplayNo = inv => (!empty(inv.invoice_no) ? inv.invoice_no : 'BS2627/' + iv(inv.id));
const ordinal = n => ({ 1: '1st', 2: '2nd', 3: '3rd' }[n] || n + 'th');
function labourName(name, custom) {                                  // bs_labour_display_name
  const n = ptrim(String(name ?? '').replace(/[ \t\n\x0B\f\r]+/g, ' '));
  if (!custom) return n;
  if (/^additional[ \t\n\x0B\f\r]+labou?r\b/i.test(n)) return ptrim(n.replace(/\s*(–|—|â€“|â€”)\s*/gu, ' - '));
  if (n === '' || /^(extra[ \t\n\x0B\f\r]+)?(labou?r|charges?|extra|additional|custom|others?|misc\.?|service[ \t\n\x0B\f\r]+charges?|labou?r[ \t\n\x0B\f\r]+charges?|extra[ \t\n\x0B\f\r]+charges?)$/i.test(n)) return 'Additional Labour';
  return 'Additional Labour - ' + n;
}
function normGst(r) {                                                // bs_norm_gst_rate
  let v = fl(pstr(r).replace(/[^0-9.\-]/g, ''));
  if (v > 0 && v < 1) v = rp(v * 100, 2);
  for (const slab of [5, 12, 18, 28]) if (Math.abs(v - slab) < 0.01) return slab;
  return 18;
}
const staffOf = inv => {                                             // bs_staff_of
  const paid = ['PAID', 'CREDIT'].includes(upA(inv.payment_status ?? ''));
  let n = ptrim(paid ? (inv.collected_by_name ?? '') : (inv.created_by_name ?? ''));
  if (n === '' && paid) n = ptrim(inv.created_by_name ?? '');
  return n;
};
function paySplit(inv, net) {                                        // bs_payment_split
  const o = { cash: 0, upi: 0, card: 0 };
  const paid = upA(inv.payment_status ?? '') === 'PAID';
  const adv = rp(fl(inv.advance_amount ?? 0), 2);
  if (adv > 0) o[bsPayBucket(inv.advance_payment_method ?? 'cash')] += paid ? Math.min(adv, net) : adv;
  if (paid) {
    const rest = rp(Math.max(0, net - adv), 2);
    if (lowA(ptrim(inv.payment_method ?? '')) === 'split') {
      const parts = { cash: rp(fl(inv.split_cash ?? 0), 2), upi: rp(fl(inv.split_upi ?? 0), 2), card: rp(fl(inv.split_card ?? 0), 2) };
      const sum = parts.cash + parts.upi + parts.card;
      if (sum > 0) {
        const diff = rp(rest - sum, 2);
        if (diff !== 0) { const k = ['cash', 'upi', 'card'].reduce((a, b) => (parts[b] > parts[a] ? b : a)); parts[k] = rp(parts[k] + diff, 2); }
        for (const k of ['cash', 'upi', 'card']) o[k] += parts[k];
      } else o.cash += rest;
    } else o[bsPayBucket(inv.payment_method ?? '')] += rest;
  }
  for (const k of ['cash', 'upi', 'card']) o[k] = rp(o[k], 2);
  o.total = rp(o.cash + o.upi + o.card, 2);
  return o;
}
function bsBuild(inv, itemRows, jc, labourRows, free, siId, gs) {    // bs_invoice_build
  const parts = [], p = { mrp: 0, discount: 0, taxable: 0, gst: 0, total: 0, qty: 0 };
  let storedSum = 0;
  for (const r of itemRows) {
    const qty = iv(r.qty); if (qty <= 0) continue;
    const mrpUnit = rp(fl(r.goods_price), 2), gross = rp(mrpUnit * qty, 2), storedTotal = rp(fl(r.selling_price), 2);
    let dp = fl(r.discount_percent ?? 0);
    const discStored = rp(fl(r.discount), 2);
    if (dp <= 0 && gross > 0 && discStored > 0) dp = rp(discStored / gross * 100, 2);
    let total = storedTotal;
    if (gross > 0) { const cd = rp(gross * dp / 100, 2), ct = rp(gross - cd, 2); if (storedTotal <= 0 || Math.abs(ct - storedTotal) <= 0.05) total = ct; }
    const disc = gross > total ? rp(gross - total, 2) : 0;
    if (gross > 0 && disc > 0 && Math.abs(disc - rp(gross * dp / 100, 2)) > 0.01) dp = rp(disc / gross * 100, 2);
    if (disc <= 0) dp = 0;
    const stTaxable = rp(fl(r.item_price), 2);
    const rate = normGst(r.p_tax_rate != null && r.p_tax_rate !== '' ? r.p_tax_rate : (stTaxable > 0 && storedTotal > stTaxable ? rp((storedTotal / stTaxable - 1) * 100, 0) : 18));
    const taxable = rp(total / (1 + rate / 100), 2), gst = rp(total - taxable, 2), cgst = rp(gst / 2, 2), sgst = rp(gst - cgst, 2);
    parts.push({ name: r.disp_name, part_no: r.disp_part, hsn: r.disp_hsn, item_id: iv(r.id ?? 0), product_id: iv(r.product_id), qty, mrp: mrpUnit, gross,
      discount: disc, discount_pct: rp(dp, 2), rate_excl: qty > 0 ? rp(taxable / qty, 2) : taxable, taxable, gst_rate: rate, gst, cgst, sgst, total, stored_total: storedTotal });
    storedSum += storedTotal > 0 ? storedTotal : total;
    p.mrp += gross; p.discount += disc; p.taxable += taxable; p.gst += gst; p.total += total; p.qty += qty;
  }
  for (const k of ['mrp', 'discount', 'taxable', 'gst', 'total']) p[k] = rp(p[k], 2);
  const lab = [], l = { taxable: 0, gst: 0, total: 0, free_saved: 0 };
  const cc0 = lowA(ptrim(jc ? jc.service_package ?? '' : '')), col = CCOL[empty(cc0) ? '110cc' : cc0] || 'p110';
  const freeOn = !!free;
  for (const r of labourRows) {
    const stored = fl(r.stored_price), rate = fl(r[col] ?? 0), custom = iv(r.is_custom) === 1;
    let price = custom ? stored : (stored || rate), isFree = false, original = 0;
    if (freeOn && isGs(r.labour_name)) { isFree = true; original = rate || fl(gs[col] ?? 0) || stored || price; price = 0; }
    price = rp(price, 2);
    const taxable = rp(price / (1 + LABOUR_GST / 100), 2), g = rp(price - taxable, 2);
    lab.push({ name: labourName(r.labour_name, custom), raw_name: r.labour_name, is_custom: custom, free: isFree, original: rp(original, 2), price, taxable, gst: g, gst_rate: LABOUR_GST });
    l.taxable += taxable; l.gst += g; l.total += price; l.free_saved += original;
  }
  for (const k of Object.keys(l)) l[k] = rp(l[k], 2);
  const special = rp(fl(inv.special_discount ?? 0), 2), coupon = rp(fl(inv.coupon_discount ?? 0), 2), wallet = rp(fl(inv.wallet_used ?? 0), 2);
  const cat = inv.coupon_apply_to ?? '';
  const couponTo = cat === 'labour' || cat === 'parts' ? cat : (jc ? 'labour' : 'parts');
  const grossTotal = rp(p.total + l.total, 2), netRaw = rp(grossTotal - special - coupon - wallet, 2);
  let net = roundDown(netRaw);
  const st = upA(inv.payment_status ?? ''), frozen = st === 'PAID' || st === 'CREDIT';
  if (frozen) net = roundDown(rp(rp(storedSum, 2) + l.total - special - coupon - wallet, 2));
  const snap = inv.net_payable != null && inv.net_payable !== '' ? rp(fl(inv.net_payable), 2) : null;
  if (frozen && snap !== null && snap > 0 && Math.abs(snap - net) <= 1.0) net = snap;
  const roundOff = rp(net - (netRaw > 0 ? netRaw : 0), 2);
  const paid = st === 'PAID', credit = st === 'CREDIT', adv = rp(fl(inv.advance_amount ?? 0), 2), method = lowA(ptrim(inv.payment_method ?? ''));
  const freeSlot = freeOn ? iv(free.slot) : 0;
  const pd = inv.paid_date ?? '';
  return {
    invoice: inv, id: iv(inv.id), invoice_no: bsDisplayNo(inv), job_card_id: jc ? iv(jc.id) : 0, service_invoice_id: iv(siId), job_card: jc,
    kind: jc ? 'service' : (upA(inv.type ?? '') === 'M' ? 'mechanic' : 'parts'), vertical: jc ? 'Surgeon' : 'Pharma',
    parts, parts_sum: p, labour: lab, labour_sum: l, free_service: lab.some(x => x.free), free_slot: freeSlot,
    special_discount: special, coupon_code: String(inv.coupon_code ?? ''), coupon_discount: coupon, coupon_apply_to: couponTo, wallet_used: wallet,
    gst_total: rp(p.gst + l.gst, 2), gross_total: grossTotal, net_raw: netRaw, round_off: roundOff, net_payable: net,
    savings: rp(p.discount + l.free_saved + special + coupon, 2), paid, credit, dealer_id: iv(inv.dealer_id ?? 0),
    payment_method: method === '' ? 'cash' : method, advance: adv, advance_method: lowA(ptrim(inv.advance_payment_method ?? '')) || 'cash',
    balance_due: paid ? 0 : rp(Math.max(0, net - adv), 2), collected: paySplit(inv, net),
    date_dmy: ptrim(pd !== '' ? pd : (inv.date ?? '')),
  };
}
// every bill at once (the PHP works per batch of ids; nothing in a bill depends on the other bills of the batch)
function bsEngine(T) {
  const P = new Map(); for (const p of T.cms_products || []) P.set(Number(p.id), p);
  const inv = T.invoice || [], ids = new Set(inv.map(v => iv(v.id)));
  const si = new Map();                                              // invoice id → { jc: MIN(job_card_id) as text, si_id }
  for (const r of T.service_invoice || []) {
    const k = myNum(r.invoice_id); if (!Number.isInteger(k) || !ids.has(k)) continue;
    const o = si.get(k), jc = r.job_card_id, id = Number(r.id);
    if (!o) si.set(k, { jc, si_id: id });
    else { if (jc != null && (o.jc == null || kPad(jc) < kPad(o.jc))) o.jc = jc; if (id < o.si_id) o.si_id = id; }
  }
  const items = new Map();
  for (const r of T.invoice_items || []) {
    const k = myNum(r.invoice_id); if (!Number.isInteger(k) || !ids.has(k)) continue;
    const p = P.get(myNum(r.product_id));
    const row = { ...r, disp_name: nullif(r.name) ?? (p ? p.name : null) ?? ('Item #' + r.product_id), disp_part: p ? (nullif(p.serial_no) ?? '') : '',
      disp_hsn: p ? (nullif(p.hsn) ?? '87141090') : '87141090', p_tax_rate: p ? p.tax_rate ?? null : null };
    if (!items.has(k)) items.set(k, []); items.get(k).push(row);
  }
  for (const list of items.values()) list.sort((a, b) => (kPad(a.invoice_id) < kPad(b.invoice_id) ? -1 : kPad(a.invoice_id) > kPad(b.invoice_id) ? 1 : 0) || Number(a.id) - Number(b.id));
  const jcs = new Map(); for (const j of T.job_card || []) jcs.set(iv(j.id), j);
  const rateBy = new Map();
  for (const r of [...(T.labour_charges || [])].sort((a, b) => Number(a.id) - Number(b.id))) { const k = kNo(mtrim(r.job_description ?? '').toLowerCase()); if (!rateBy.has(k)) rateBy.set(k, r); }
  const lab = new Map();
  for (const r of [...(T.job_labour_items || [])].sort((a, b) => Number(a.job_card_id) - Number(b.job_card_id) || Number(a.id) - Number(b.id))) {
    const k = Number(r.job_card_id), rc = rateBy.get(kNo(mtrim(r.labour_name ?? '').toLowerCase()));
    const row = { id: r.id, job_card_id: r.job_card_id, labour_name: r.labour_name, stored_price: r.labour_price, is_custom: r.is_custom ?? '0' };
    for (const [pk, cn] of Object.entries(PCOL)) row[pk] = rc && rc[cn] != null ? rc[cn] : '0';
    if (!lab.has(k)) lab.set(k, []); lab.get(k).push(row);
  }
  // free service: a job card flagged at booking; its number = earlier flagged job cards of the same vehicle + 1
  const flaggedBy = new Map();
  for (const j of T.job_card || []) if (String(j.is_free_service_claim ?? '').trim() !== '' && Number(j.is_free_service_claim) === 1) {
    const vk = kPad(upA(String(j.vehicle_number ?? '')).replace(/ /g, '')); if (!flaggedBy.has(vk)) flaggedBy.set(vk, []); flaggedBy.get(vk).push(iv(j.id));
  }
  const gsRow = [...(T.labour_charges || [])].filter(r => kNo(mtrim(r.job_description ?? '').toLowerCase()).startsWith('general servic'))
    .sort((a, b) => (kNo(mtrim(b.job_description).toLowerCase()) === 'general servicing') - (kNo(mtrim(a.job_description).toLowerCase()) === 'general servicing') || Number(a.id) - Number(b.id))[0];
  const gs = {}; for (const [pk, cn] of Object.entries(PCOL)) gs[pk] = gsRow && gsRow[cn] != null ? gsRow[cn] : '0';
  const out = new Map();
  for (const v of inv) {
    const id = iv(v.id), s = si.get(id);
    let jid = s ? iv(s.jc) : 0;
    if (!jid) jid = iv(v.job_card_id ?? 0);
    if (!jid && !empty(v.identifier) && /^\d+$/.test(String(v.identifier))) jid = iv(v.identifier);
    const jc = jid ? jcs.get(jid) || null : null;
    let free = null;
    if (jc && iv(jc.is_free_service_claim ?? 0) === 1) {
      const vk = kPad(upA(String(jc.vehicle_number ?? '')).replace(/ /g, '')), prior = (flaggedBy.get(vk) || []).filter(x => x < jid).length;
      free = { slot: Math.min(3, prior + 1) };
    }
    out.set(id, bsBuild(v, items.get(id) || [], jc, jid ? lab.get(jid) || [] : [], free, s ? s.si_id : 0, gs));
  }
  return out;
}

/* ============================== The Moto Lab bill engine (includes/ml-invoice-calc.php) ============================== */
function mlPayBucket(m) {
  m = lowA(ptrim(m));
  if (['upi', 'gpay', 'phonepe', 'paytm'].includes(m)) return 'upi';
  if (['card', 'debit', 'credit'].includes(m)) return 'card';
  return 'cash';
}
function mlStaffOf(inv) {
  let n = '';
  if (upA(inv.payment_status ?? '') === 'PAID') n = ptrim(inv.collected_by_name ?? '');
  if (n === '') n = ptrim(inv.created_by_name ?? '');
  return ptrim(n.replace(/[ \t\n\x0B\f\r]+-[ \t\n\x0B\f\r]+[^\n]*$/, ''));
}
function mlDisplayNo(inv, today) {
  const raw = ptrim(inv.invoice_no ?? '');
  if (raw !== '') return raw.replace(/^BS/, 'ML');
  const t = pdmy(String(inv.date ?? '')) || pymd(today);
  const m = t.getUTCMonth() + 1, y = t.getUTCFullYear(), yy = n => String(n).slice(2, 4);
  return 'ML' + (m >= 4 ? yy(y) + yy(y + 1) : yy(y - 1) + yy(y)) + '/' + String(inv.id).padStart(3, '0');
}
function mlBuild(inv, itemRows, labourRows, today) {
  const paid = upA(inv.payment_status ?? '') === 'PAID', frozen = paid && inv.net_payable != null && inv.net_payable !== '';
  const parts = [], ps = { mrp: 0, discount: 0, taxable: 0, gst: 0, total: 0, qty: 0 };
  for (const r of itemRows) {
    const qty = iv(r.quantity); if (qty <= 0) continue;
    const saved = rp(fl(r.rate), 2), cur = rp(fl(r.p_price ?? 0), 2), ok = !empty(r.p_id) && cur > 0;
    let unit, total, src;
    if (frozen || !ok) { unit = saved; total = rp(fl(r.amount), 2) || rp(saved * qty, 2); src = frozen ? 'saved' : 'saved_deleted_product'; }
    else { unit = cur; total = rp(cur * qty, 2); src = 'inventory'; }
    let mrpUnit = rp(fl(r.p_mrp ?? 0), 2); if (mrpUnit < unit) mrpUnit = unit;
    const gross = rp(mrpUnit * qty, 2), disc = Math.max(0, rp(gross - total, 2));
    let tr = fl(r.p_tax ?? 18); if (tr > 0 && tr < 1) tr *= 100;
    if (![5, 12, 18, 28].includes(rp(tr, 0)) || Math.abs(tr - rp(tr, 0)) > 0.01) tr = 18;
    const taxable = rp(total / (1 + tr / 100), 2), gst = rp(total - taxable, 2), cgst = rp(gst / 2, 2), sgst = rp(gst - cgst, 2);
    const pc = r.p_cost;
    parts.push({ name: !empty(r.p_name) ? r.p_name : r.product_name, desc: r.description ?? '', product_id: iv(r.product_id), hsn: !empty(r.p_hsn) ? r.p_hsn : '',
      part_no: !empty(r.p_serial) ? r.p_serial : '', qty, unit, mrp: mrpUnit, gross, discount: disc, discount_pct: gross > 0 ? rp(disc / gross * 100, 2) : 0,
      rate_excl: rp(taxable / qty, 2), taxable, gst_rate: tr, gst, cgst, sgst, total, price_source: src, saved_total: rp(fl(r.amount), 2),
      cost: pc != null && pc !== '' && fl(pc) > 0 ? rp(fl(pc) * qty, 2) : null });
    ps.mrp += gross; ps.discount += disc; ps.taxable += taxable; ps.gst += gst; ps.total += total; ps.qty += qty;
  }
  for (const k of ['mrp', 'discount', 'taxable', 'gst', 'total']) ps[k] = rp(ps[k], 2);
  const labour = [], ls = { taxable: 0, gst: 0, total: 0 };
  for (const r of labourRows) {
    const price = rp(fl(r.labour_amount), 2), taxable = rp(price / 1.18, 2);
    labour.push({ name: r.labour_name, price, taxable, gst: rp(price - taxable, 2) });
    ls.taxable += taxable; ls.gst += rp(price - taxable, 2); ls.total += price;
  }
  for (const k of Object.keys(ls)) ls[k] = rp(ls[k], 2);
  const sdPct = fl(inv.special_discount ?? 0), sdAmt = sdPct > 0 ? rp(ps.total * sdPct / 100, 2) : 0, wallet = rp(fl(inv.wallet_used ?? 0), 2);
  let net = rp(ps.total - sdAmt - wallet + ls.total, 2);
  if (frozen) net = rp(fl(inv.net_payable), 2);
  const col = { cash: 0, upi: 0, card: 0 }, method = lowA(ptrim(inv.payment_method ?? '')) || 'cash';
  let splitEntered = null;
  if (paid) {
    if (method === 'split') {
      const sp = { cash: rp(fl(inv.split_cash ?? 0), 2), upi: rp(fl(inv.split_upi ?? 0), 2), card: rp(fl(inv.split_card ?? 0), 2) };
      const sum = sp.cash + sp.upi + sp.card; splitEntered = { ...sp };
      if (sum > 0) {
        const diff = rp(net - sum, 2);
        if (diff !== 0) { const k = ['cash', 'upi', 'card'].reduce((a, b) => (sp[b] > sp[a] ? b : a)); sp[k] = rp(sp[k] + diff, 2); }
        for (const k of ['cash', 'upi', 'card']) col[k] += sp[k];
      } else col.cash += net;
    } else col[mlPayBucket(method)] += net;
  }
  for (const k of ['cash', 'upi', 'card']) col[k] = rp(col[k], 2);
  col.total = rp(col.cash + col.upi + col.card, 2);
  let cost = 0, costMissing = 0, costMissingValue = 0;
  for (const pp of parts) { if (pp.cost === null) { cost += pp.total; costMissing++; costMissingValue += pp.total; } else cost += pp.cost; }
  cost = rp(cost, 2);
  let date = ptrim(inv.date ?? '');
  if (!empty(inv.paid_at)) { const t = phpStamp(inv.paid_at, 'd-m-Y'); if (t) date = t; }
  return {
    invoice: inv, id: iv(inv.id), invoice_no: mlDisplayNo(inv, today), parts, parts_sum: ps, labour, labour_sum: ls,
    special_pct: sdPct, special_discount: sdAmt, wallet_used: wallet, gst_total: rp(ps.gst + ls.gst, 2), net_payable: net, paid, frozen,
    payment_method: method, collected: col, split_entered: splitEntered,
    split_mismatch: splitEntered ? rp(net - (splitEntered.cash + splitEntered.upi + splitEntered.card), 2) : 0,
    kind: ls.total > 0 ? 'service' : 'parts', staff: mlStaffOf(inv), date_dmy: date,
    cost, profit: rp(net - cost, 2), cost_missing: costMissing, cost_missing_value: rp(costMissingValue, 2),
  };
}
function mlEngine(T, today) {
  const P = new Map(); for (const p of T.cms_products || []) P.set(Number(p.id), p);
  const items = new Map();
  for (const r of [...(T.invoice_items || [])].sort((a, b) => Number(a.invoice_id) - Number(b.invoice_id) || Number(a.id) - Number(b.id))) {
    const p = P.get(Number(r.product_id)), k = Number(r.invoice_id);
    const row = { ...r, p_id: p ? p.id : null, p_name: p ? p.name ?? null : null, p_hsn: p ? p.hsn ?? null : null, p_serial: p ? p.serial_no ?? null : null,
      p_mrp: p ? p.gross_selling_price ?? null : null, p_price: p ? p.net_cost_price ?? null : null, p_tax: p ? p.tax_rate ?? null : null, p_cost: p ? p.purchase_price ?? null : null };
    if (!items.has(k)) items.set(k, []); items.get(k).push(row);
  }
  const lab = new Map();
  for (const r of [...(T.ml_invoice_labour || [])].sort((a, b) => Number(a.invoice_id) - Number(b.invoice_id) || Number(a.id) - Number(b.id))) {
    const k = Number(r.invoice_id); if (!lab.has(k)) lab.set(k, []); lab.get(k).push(r);
  }
  const out = new Map();
  for (const v of T.invoice || []) out.set(iv(v.id), mlBuild(v, items.get(iv(v.id)) || [], lab.get(iv(v.id)) || [], today));
  return out;
}


/* ============================== one snapshot of the billing ============================== */
// T = { bs: {table: rows}, ml: {...} }, cols = { bs: Map table → columns, ml: ... }
function build(T, cols, today) {
  const has = (w, t, c) => { const m = cols && cols[w] && cols[w].get ? cols[w].get(t) : null; if (m) return m.includes(c); const r = (T[w][t] || [])[0]; return !!r && c in r; };
  const bs = bsEngine(T.bs), ml = mlEngine(T.ml || {}, today);
  // the date a bill counts on: STR_TO_DATE(IFNULL(NULLIF(paid_date, ''), date), '%d-%m-%Y')
  const bsDay = [...(T.bs.invoice || [])].map(v => [iv(v.id), strToDate(nullif(v.paid_date) ?? v.date)]).sort((a, b) => b[0] - a[0]);
  const mlPaidAt = has('ml', 'invoice', 'paid_at');
  const mlDay = [...((T.ml || {}).invoice || [])].map(v => [iv(v.id), mlPaidAt && v.paid_at != null ? String(v.paid_at).slice(0, 10) : strToDate(v.date)]).sort((a, b) => b[0] - a[0]);
  const notes = new Map((T.bs.dealer_credit_notes || []).map(n => [iv(n.id), n]));
  const dealers = new Map((T.bs.dealers || []).map(d => [iv(d.id), d]));
  const S = { T, cols, today, bs, ml, bsDay, mlDay, notes, dealers, mlOk: !T.mlError, mlError: T.mlError || '', memo: new Map() };
  return S;
}
const inRange = (days, f, t) => days.filter(([, d]) => d !== null && d >= f && d <= t).map(([id]) => id);   // ORDER BY id DESC

/* ============================== dealer credit (includes/bs-dealer-credit.php) ============================== */
const DL_MODES = { cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank Transfer' };
const dlMode = m => DL_MODES[m] || upA(m);
function dlDue(dmy, today, grace = 2) {                             // last day of the bill's month + grace days
  const t = pdmy(ptrim(dmy)) || pymd(today);
  const e = mkDate(t.getUTCFullYear(), t.getUTCMonth() + 2, 0); e.setUTCDate(e.getUTCDate() + Math.max(0, iv(grace)));
  return ymdOf(e);
}
const ymdToDmy = ymd => { const t = pymd(ymd); return t ? dmyOf(t) : String(ymd ?? ''); };
function dlPaidMap(S, ids) {                                         // received against each credit bill (cancelled notes left out)
  const want = new Set(ids.map(Number)), sum = new Map();
  for (const a of S.T.bs.dealer_credit_alloc || []) {
    const n = S.notes.get(iv(a.note_id)); if (!n || Number(n.cancelled) !== 0) continue;
    const k = iv(a.invoice_id); if (!want.has(k)) continue;
    sum.set(k, (sum.get(k) || 0) + cents(a.amount));
  }
  const out = new Map(); for (const [k, c] of sum) out.set(k, rp(c / 100, 2));
  return out;
}
function dlDealers(S, activeOnly = false) {                          // ORDER BY shop_name
  return [...(S.T.bs.dealers || [])].filter(d => !activeOnly || kNo(d.status) === 'active')
    .sort((a, b) => (kNo(a.shop_name) < kNo(b.shop_name) ? -1 : kNo(a.shop_name) > kNo(b.shop_name) ? 1 : 0) || iv(a.id) - iv(b.id));
}
function dlCreditBills(S, dealerId = 0, onlyOpen = false) {
  const m = S.memo.get('cb:' + dealerId + ':' + onlyOpen); if (m) return m;
  const rows = (S.T.bs.invoice || []).filter(v => kPad(v.payment_status) === 'credit' && v.dealer_id != null && (!dealerId || myNum(v.dealer_id) === Number(dealerId)));
  const paid = dlPaidMap(S, rows.map(v => iv(v.id)));
  const out = [];
  for (const v of rows) {
    const id = iv(v.id), c = S.bs.get(id); if (!c) continue;
    const net = c.net_payable, p = Math.min(net, paid.get(id) ?? 0), bal = rp(net - p, 2);
    if (onlyOpen && bal <= 0.004) continue;
    const due = !empty(v.credit_due_date) ? v.credit_due_date : dlDue(c.date_dmy, S.today);
    const over = bal > 0.004 && S.today > due;
    const dd = pymd(String(due).slice(0, 10)), td = pymd(S.today);
    out.push({ id, invoice_no: c.invoice_no, date: c.date_dmy, due, net, paid: rp(p, 2), balance: bal, overdue: over,
      days_over: over && dd && td ? Math.abs(dayNo(td) - dayNo(dd)) : 0, status: bal <= 0.004 ? 'cleared' : p > 0 ? 'part paid' : 'unpaid',
      dealer_id: iv(v.dealer_id), override_by: v.credit_override_by ?? '', calc: c });
  }
  const ts = b => { const t = pdmy(b.date); return t ? t.getTime() : 0; };
  out.sort((a, b) => ts(a) - ts(b) || a.id - b.id);
  S.memo.set('cb:' + dealerId + ':' + onlyOpen, out);
  return out;
}
function dlStatus(S, dealer, bills = null) {
  if (bills === null) bills = dlCreditBills(S, iv(dealer.id));
  const lim = dealer.credit_limit != null && dealer.credit_limit !== '' && fl(dealer.credit_limit) > 0 ? rp(fl(dealer.credit_limit), 2) : null;
  const s = { billed: 0, received: 0, outstanding: 0, overdue: 0, overdue_count: 0, open_count: 0, next_due: null, oldest_overdue: null, blocked: false, reason: '', limit: lim, limit_left: null };
  for (const b of bills) {
    s.billed += b.net; s.received += b.paid;
    if (b.balance > 0.004) {
      s.outstanding += b.balance; s.open_count++;
      if (b.overdue) { s.overdue += b.balance; s.overdue_count++; if (!s.oldest_overdue || b.due < s.oldest_overdue) s.oldest_overdue = b.due; }
      else if (!s.next_due || b.due < s.next_due) s.next_due = b.due;
    }
  }
  for (const k of ['billed', 'received', 'outstanding', 'overdue']) s[k] = rp(s[k], 2);
  if (s.limit !== null) s.limit_left = rp(s.limit - s.outstanding, 2);
  if ((dealer.status ?? 'active') !== 'active') { s.blocked = true; s.reason = 'Dealer is marked inactive'; }
  else if (s.overdue > 0) { s.blocked = true; s.reason = 'Overdue ' + money(s.overdue) + ' (due ' + ymdToDmy(s.oldest_overdue) + ') — clear it to get new credit'; }
  return s;
}
function dlNoteAllocs(S, noteIds) {
  const want = new Set(noteIds.map(Number)); if (!want.size) return new Map();
  const allocs = S.T.bs.dealer_credit_alloc || [];
  const rows = allocs.filter(a => want.has(iv(a.note_id)) && S.notes.has(iv(a.note_id))).sort((a, b) => iv(a.id) - iv(b.id));
  const invIds = new Set(rows.map(a => iv(a.invoice_id)));
  const all = new Map();
  for (const a of [...allocs].filter(a => invIds.has(iv(a.invoice_id)) && S.notes.has(iv(a.note_id))).sort((a, b) => iv(a.note_id) - iv(b.note_id) || iv(a.id) - iv(b.id))) {
    const k = iv(a.invoice_id); if (!all.has(k)) all.set(k, []); all.get(k).push({ ...a, cancelled: S.notes.get(iv(a.note_id)).cancelled });
  }
  const out = new Map();
  for (const x of rows) {
    const iid = iv(x.invoice_id), c = S.bs.get(iid) || null, net = c ? c.net_payable : 0;
    let applied = 0;
    for (const y of all.get(iid) || []) if (iv(y.note_id) <= iv(x.note_id) && !iv(y.cancelled)) applied += fl(y.amount);
    const k = iv(x.note_id); if (!out.has(k)) out.set(k, []);
    out.get(k).push({ invoice_id: iid, invoice_no: c ? c.invoice_no : '#' + iid, invoice_date: c ? c.date_dmy : '', invoice_amount: net,
      amount: rp(fl(x.amount), 2), balance_after: rp(Math.max(0, net - applied), 2) });
  }
  return out;
}
function dlNotesInRange(S, from, to, staff = '') {                   // newest first
  const f = String(from).replace(/[^0-9-]/g, ''), t = String(to).replace(/[^0-9-]/g, '');
  const list = (S.T.bs.dealer_credit_notes || []).filter(n => Number(n.cancelled) === 0 && n.note_date != null && n.note_date >= f && n.note_date <= t
    && (staff === '__none__' ? (n.created_by_name == null || kNo(n.created_by_name) === '') : staff === '' ? true : kNo(n.created_by_name ?? '') === kNo(staff)))
    .sort((a, b) => (a.note_date < b.note_date ? 1 : a.note_date > b.note_date ? -1 : 0) || iv(b.id) - iv(a.id));
  const al = dlNoteAllocs(S, list.map(n => iv(n.id)));
  return list.map(n => { const d = S.dealers.get(myNum(n.dealer_id)); return { ...n, shop_name: d ? d.shop_name : null, dealer_phone: d ? d.phone : null, dealer_gstin: d ? d.gstin : null, alloc: al.get(iv(n.id)) || [] }; });
}
function dlReport(S, from, to, staff = '', creditCalcs = []) {
  const notes = dlNotesInRange(S, from, to, staff);
  const rec = { cash: 0, upi: 0, card: 0, bank: 0, total: 0, count: notes.length }, list = [];
  for (const n of notes) {
    rec[n.mode] = (rec[n.mode] ?? 0) + fl(n.amount); rec.total += fl(n.amount);
    list.push({ note_no: n.note_no, date: ymdToDmy(n.note_date), dealer: n.shop_name ?? '', amount: rp(fl(n.amount), 2), mode: dlMode(n.mode), reference: n.reference,
      by: n.created_by_name, id: iv(n.id), invoices: n.alloc.map(a => a.invoice_no + ' (' + nf(a.amount, 2) + ')') });
  }
  for (const k of Object.keys(rec)) if (k !== 'count') rec[k] = rp(rec[k], 2);
  const billed = { count: 0, total: 0, list: [] };
  const paid = creditCalcs.length ? dlPaidMap(S, creditCalcs.map(c => c.id)) : new Map();
  for (const c of creditCalcs) {
    billed.count++; billed.total += c.net_payable;
    const d = S.dealers.get(iv(c.invoice.dealer_id ?? 0));
    billed.list.push({ invoice_id: c.id, invoice_no: c.invoice_no, date: c.date_dmy, dealer: d ? d.shop_name ?? (c.invoice.customer_name ?? '') : (c.invoice.customer_name ?? ''),
      amount: c.net_payable, paid: rp(Math.min(c.net_payable, paid.get(c.id) ?? 0), 2), due: ymdToDmy(c.invoice.credit_due_date ?? '') });
  }
  billed.total = rp(billed.total, 2);
  const open = dlCreditBills(S, 0, true), o = { total: 0, overdue: 0, bills: open.length, dealers: 0 }, ds = new Set();
  for (const b of open) { o.total += b.balance; if (b.overdue) o.overdue += b.balance; ds.add(b.dealer_id); }
  o.dealers = ds.size; o.total = rp(o.total, 2); o.overdue = rp(o.overdue, 2);
  return { received: rec, notes: list, billed, outstanding: o };
}

/* ============================== Bike Pharma by customer type (includes/bs-pharma-breakdown.php) ============================== */
function pharmaType(c) { if (c.credit) return 'credit'; const t = upA(ptrim(c.invoice.type ?? '')); return t === 'M' ? 'mechanic' : t === 'W' ? 'wholesale' : 'regular'; }
function pharmaBreakdown(S, calcs, from, to, staff = '') {
  const blank = (label, note) => ({ label, note, bills: 0, total: 0, cash: 0, upi: 0, card: 0 });
  const T = { regular: blank('Regular customers', 'Normal counter sale (type U)'), mechanic: blank('Mechanics', 'Mechanic price list (type M)'),
    wholesale: blank('Wholesale — paid', 'Wholesaler paid at the counter (type W)'), credit: blank('Wholesale — on credit', 'Dealer credit bills · not collected yet') };
  const pending = { bills: 0, total: 0, advance: 0 }, creditIds = [];
  for (const c of calcs) {
    if (!c || c.kind === 'service') continue;
    if (!c.paid && !c.credit) { if (c.net_payable > 0 || c.advance > 0) { pending.bills++; pending.total += c.net_payable; pending.advance += c.advance; } continue; }
    const k = pharmaType(c); T[k].bills++; T[k].total += c.net_payable;
    if (k === 'credit') { creditIds.push(c); continue; }
    for (const m of ['cash', 'upi', 'card']) T[k][m] += c.collected[m];
  }
  const crPaid = creditIds.length ? dlPaidMap(S, creditIds.map(c => c.id)) : new Map();
  let crRec = 0; for (const c of creditIds) crRec += Math.min(c.net_payable, crPaid.get(c.id) ?? 0);
  for (const r of Object.values(T)) for (const f of ['total', 'cash', 'upi', 'card']) r[f] = rp(r[f], 2);
  const col = { cash: 0, upi: 0, card: 0, total: 0, bills: 0 };
  for (const k of ['regular', 'mechanic', 'wholesale']) { for (const m of ['cash', 'upi', 'card']) col[m] += T[k][m]; col.total += T[k].total; col.bills += T[k].bills; }
  for (const f of ['cash', 'upi', 'card', 'total']) col[f] = rp(col[f], 2);
  const DC = dlReport(S, from, to, staff, []), rec = DC.received;
  const mi = { cash: rp(col.cash + rec.cash, 2), upi: rp(col.upi + rec.upi, 2), card: rp(col.card + rec.card, 2), bank: rp(rec.bank, 2) };
  mi.total = rp(mi.cash + mi.upi + mi.card + mi.bank, 2);
  return { types: T, collected: col, check: Math.abs(col.cash + col.upi + col.card - col.total) < 0.01, total_sales: rp(col.total + T.credit.total, 2),
    total_bills: col.bills + T.credit.bills, credit_billed: T.credit.total, credit_received_on_these_bills: rp(crRec, 2),
    credit_pending_on_these_bills: rp(T.credit.total - crRec, 2), dealer_received: rec, dealer_outstanding: DC.outstanding, money_in: mi,
    pending_counter: { bills: pending.bills, total: rp(pending.total, 2), advance: rp(pending.advance, 2) } };
}

/* ============================== The Moto Lab summary (ml_sales_summary) ============================== */
function mlSummary(S, from, to, staff = '') {
  if (!S.mlOk) return { success: false, error: S.mlError || 'Moto Lab not loaded' };
  const ids = inRange(S.mlDay, from, to);
  const Sm = { total_sales: 0, parts_total: 0, labour_total: 0, special_discount: 0, gst_total: 0, service_total: 0, parts_only_total: 0, cost: 0, profit: 0, margin: 0, cost_missing_lines: 0, cost_missing_value: 0 };
  const Cm = { cash: 0, upi: 0, card: 0, total: 0, count: { cash: 0, upi: 0, card: 0 } }, R = { total_count: 0, paid_count: 0, pending_count: 0, pending_value: 0 };
  const names = new Map(); let none = false; const SW = new Map(), list = [];
  for (const id of ids) {
    const c = S.ml.get(id); if (!c) continue;
    const who = c.staff;
    if (who !== '') names.set(lowA(who), who); else none = true;
    if (staff !== '' && (staff === '__none__' ? who !== '' : !ieq(who, staff))) continue;
    R.total_count++;
    if (!c.paid) { R.pending_count++; R.pending_value += c.net_payable; continue; }
    R.paid_count++;
    Sm.total_sales += c.net_payable; Sm.parts_total += rp(c.parts_sum.total - c.special_discount - c.wallet_used, 2); Sm.labour_total += c.labour_sum.total;
    Sm.special_discount += c.special_discount; Sm.gst_total += c.gst_total;
    if (c.kind === 'service') Sm.service_total += c.net_payable; else Sm.parts_only_total += c.net_payable;
    Sm.cost += c.cost; Sm.profit += c.profit; Sm.cost_missing_lines += c.cost_missing; Sm.cost_missing_value += c.cost_missing_value;
    for (const k of ['cash', 'upi', 'card']) { Cm[k] += c.collected[k]; if (c.collected[k] > 0) Cm.count[k]++; }
    const w = who || '(not recorded)';
    if (!SW.has(w)) SW.set(w, { name: w, role: '', bills: 0, cash: 0, upi: 0, card: 0, total: 0 });
    const x = SW.get(w); x.bills++; for (const k of ['cash', 'upi', 'card']) x[k] += c.collected[k]; x.total += c.net_payable;
    const inv = c.invoice;
    list.push({ source: 'motolab', invoice_id: id, invoice_no: c.invoice_no, date: c.date_dmy, customer_name: !empty(inv.customer_name ?? '') ? inv.customer_name : 'Walk-in Customer',
      customer_phone: inv.customer_phone ?? '', vehicle_number: '', invoice_type: c.kind, payment_method: c.payment_method === 'split' ? 'split' : mlPayBucket(c.payment_method),
      split_cash: c.collected.cash, split_upi: c.collected.upi, split_card: c.collected.card, collected: c.collected, amount: c.net_payable,
      parts_amount: rp(c.parts_sum.total - c.special_discount - c.wallet_used, 2), labour_amount: c.labour_sum.total, special_discount: c.special_discount, round_off: 0,
      split_mismatch: c.split_mismatch, collected_by_name: who, collected_by_role: '', collected_at: '', advance_amount: 0, balance_due: 0,
      cost: c.cost, profit: c.profit, cost_missing: c.cost_missing });
  }
  for (const k of Object.keys(Sm)) if (!['cost_missing_lines'].includes(k)) Sm[k] = rp(Sm[k], 2);
  Sm.margin = Sm.total_sales > 0 ? rp(Sm.profit / Sm.total_sales * 100, 1) : 0;
  for (const k of ['cash', 'upi', 'card']) Cm[k] = rp(Cm[k], 2);
  Cm.total = rp(Cm.cash + Cm.upi + Cm.card, 2);
  R.pending_value = rp(R.pending_value, 2); R.paid_sales = Sm.total_sales;
  const sw = [...SW.values()]; for (const w of sw) for (const k of ['cash', 'upi', 'card', 'total']) w[k] = rp(w[k], 2);
  sw.sort((a, b) => b.total - a.total);
  return { success: true, source: 'motolab', summary: Sm, collected: Cm, reconcile: R, staff_list: natcasesort([...names.values()]), staff_has_none: none, staff_wise: sw, invoices: list };
}

/* ============================== Sales Report (api/get-sales-data.php) ============================== */
function applyDiscounts(items, labour, special, coupon, wallet, to) {
  const cp = coupon > 0 && to === 'parts' ? coupon : 0, cl = coupon > 0 && to !== 'parts' ? coupon : 0;
  let parts = items - cp - special - wallet, lab = labour - cl;
  if (parts < 0) { lab += parts; parts = 0; }
  if (lab < 0) { parts += lab; lab = 0; }
  if (parts < 0) parts = 0;
  return [rp(parts, 2), rp(lab, 2), rp((items + labour) - (parts + lab), 2)];
}
function sales(S, from, to, staff = '') {
  staff = ptrim(staff);
  const res = { success: false, error: null, summary: { total_sales: 0, total_invoices: 0, service_total: 0, parts_total: 0, labour_total: 0, discount_total: 0, round_off_total: 0,
    gst_total: 0, free_service_count: 0, free_service_saved: 0, advance_total: 0, balance_total: 0 },
    collected: { cash: 0, upi: 0, card: 0, total: 0, count: { cash: 0, upi: 0, card: 0 } },
    payment_methods: { cash: { count: 0, total: 0, percentage: 0 }, upi: { count: 0, total: 0, percentage: 0 }, card: { count: 0, total: 0, percentage: 0 },
      split: { count: 0, total: 0, percentage: 0, split_cash: 0, split_upi: 0, split_card: 0 } },
    reconcile: { total_count: 0, paid_count: 0, pending_count: 0, paid_sales: 0, pending_value: 0, pending_advance: 0, pending_advance_by_mode: { cash: 0, upi: 0, card: 0 },
      money_in: 0, credit_count: 0, credit_value: 0, paid_adv: [] },
    entry_warnings: [], staff, staff_list: [], staff_wise: [], brands: { details: [] }, daily_breakdown: [] };
  const allIds = inRange(S.bsDay, from, to);
  const BIZ = { pharma: { bills: 0, cash: 0, upi: 0, card: 0, total: 0 }, service: { bills: 0, cash: 0, upi: 0, card: 0, total: 0 } };
  const R = res.reconcile, SW = new Map(), names = new Map(); let none = false;
  const ids = [], creditCalcs = [], staffCalcs = [];
  for (const id of allIds) {
    const c = S.bs.get(id); if (!c) continue;
    const who = staffOf(c.invoice);
    if (who !== '') names.set(lowA(who), who); else none = true;
    if (staff === '__none__' ? who !== '' : (staff !== '' && !ieq(who, staff))) continue;
    staffCalcs.push(c); R.total_count++;
    if (c.paid) { ids.push(id); continue; }
    if (c.credit) { creditCalcs.push(c); R.credit_count++; R.credit_value += c.net_payable; continue; }
    R.pending_count++; R.pending_value += c.net_payable; R.pending_advance += c.collected.total;
    for (const k of ['cash', 'upi', 'card']) R.pending_advance_by_mode[k] += c.collected[k];
  }
  R.paid_count = ids.length;
  res.staff_list = natcasesort([...names.values()]); res.staff_has_none = none;
  const Sm = res.summary, Cm = res.collected, PM = res.payment_methods, list = [];
  for (const id of ids) {
    const c = S.bs.get(id), inv = c.invoice;
    const [parts, lab, disc] = applyDiscounts(c.parts_sum.total, c.labour_sum.total, c.special_discount, c.coupon_discount, c.wallet_used, c.coupon_apply_to);
    const amount = c.net_payable, svc = c.kind === 'service';
    Sm.total_sales += amount; Sm.parts_total += parts; Sm.labour_total += lab; Sm.discount_total += disc; Sm.round_off_total += c.round_off; Sm.gst_total += c.gst_total;
    if (svc) Sm.service_total += amount;
    if (c.free_service) { Sm.free_service_count++; Sm.free_service_saved += c.labour_sum.free_saved; }
    Sm.advance_total += c.advance;
    // the advance inside this bill's money (as paySplit counts it): the Sales report's Money received counts it on the day it was taken
    if (c.advance > 0 && amount > 0) R.paid_adv.push([id, rp(Math.min(c.advance, amount), 2), bsPayBucket(c.advance_method)]);
    for (const k of ['cash', 'upi', 'card']) { Cm[k] += c.collected[k]; if (c.collected[k] > 0) Cm.count[k]++; }
    if (c.payment_method === 'split') {
      const entered = rp(fl(inv.split_cash ?? 0) + fl(inv.split_upi ?? 0) + fl(inv.split_card ?? 0), 2), due = rp(amount - Math.min(c.advance, amount), 2);
      if (entered > 0 && Math.abs(entered - due) >= 1) res.entry_warnings.push({ invoice_id: id, invoice_no: c.invoice_no, date: c.date_dmy, type: 'split', bill: due, entered,
        diff: rp(entered - due, 2), free_service: c.free_service,
        note: c.free_service ? 'Free service bill — split entered includes General Servicing charge?' : (c.advance > 0 && Math.abs(entered - amount) < 1 ? 'Split entered for full bill — advance counted twice?' : 'Split entered does not match the bill') });
    }
    if (c.advance > amount + 0.009 && amount > 0) res.entry_warnings.push({ invoice_id: id, invoice_no: c.invoice_no, date: c.date_dmy, type: 'advance', bill: amount, entered: c.advance,
      diff: rp(c.advance - amount, 2), free_service: c.free_service, note: 'Advance is more than the bill' });
    const bk = svc ? 'service' : 'pharma'; BIZ[bk].bills++; BIZ[bk].total += amount; for (const k of ['cash', 'upi', 'card']) BIZ[bk][k] += c.collected[k];
    const who = staffOf(inv) || '(not recorded)';
    if (!SW.has(who)) SW.set(who, { name: who, role: inv.collected_by_role ?? '', bills: 0, cash: 0, upi: 0, card: 0, total: 0 });
    const w = SW.get(who); w.bills++; for (const k of ['cash', 'upi', 'card']) w[k] += c.collected[k]; w.total += amount;
    const m = c.payment_method === 'split' ? 'split' : bsPayBucket(c.payment_method);
    PM[m].count++; PM[m].total += amount;
    if (m === 'split') { PM.split.split_cash += c.collected.cash; PM.split.split_upi += c.collected.upi; PM.split.split_card += c.collected.card; }
    list.push({ invoice_id: id, invoice_no: c.invoice_no, job_card_id: c.job_card_id || null, date: c.date_dmy,
      customer_name: !empty(inv.customer_name ?? '') ? inv.customer_name : (svc ? 'Customer' : 'Walk-in Customer'), customer_phone: inv.customer_phone ?? '',
      vehicle_number: c.job_card ? c.job_card.vehicle_number ?? '' : '', payment_method: m, split_cash: c.collected.cash, split_upi: c.collected.upi, split_card: c.collected.card,
      collected: c.collected, amount, gross_amount: c.gross_total, parts_amount: parts, labour_amount: lab, labour_gross: c.labour_sum.total, discount_amount: disc,
      round_off: c.round_off, special_discount: c.special_discount, coupon_discount: c.coupon_discount, coupon_code: c.coupon_code, coupon_apply_to: c.coupon_apply_to,
      free_service: c.free_service, free_service_saved: c.free_service ? c.labour_sum.free_saved : 0, advance_amount: c.advance, advance_method: upA(c.advance_method),
      balance_due: c.balance_due, invoice_type: svc ? 'service' : 'parts', vertical: c.vertical,
      collected_by_name: !empty(inv.collected_by_name ?? '') ? inv.collected_by_name : staffOf(inv), collected_by_role: inv.collected_by_role ?? '',
      collected_at: !empty(inv.collected_at) ? phpStamp(inv.collected_at, 'd-m-Y h:i A') : '', source: 'bikesurgeon' });
  }
  for (const k of Object.keys(Sm)) if (!['free_service_count', 'total_invoices'].includes(k)) Sm[k] = rp(Sm[k], 2);
  Sm.total_invoices = list.length;
  for (const k of ['cash', 'upi', 'card']) Cm[k] = rp(Cm[k], 2);
  Cm.total = rp(Cm.cash + Cm.upi + Cm.card, 2);
  for (const [k, v] of Object.entries(PM)) {
    v.total = rp(v.total, 2); v.percentage = Sm.total_sales > 0 ? rp(v.total / Sm.total_sales * 100, 1) : 0;
    if (k === 'split') for (const sk of ['split_cash', 'split_upi', 'split_card']) v[sk] = rp(v[sk], 2);
  }
  R.paid_sales = Sm.total_sales;
  for (const k of ['pending_value', 'pending_advance', 'credit_value']) R[k] = rp(R[k], 2);
  for (const k of Object.keys(R.pending_advance_by_mode)) R.pending_advance_by_mode[k] = rp(R.pending_advance_by_mode[k], 2);
  R.money_in = rp(Cm.total + R.pending_advance, 2);
  const sw = [...SW.values()]; for (const w of sw) for (const k of ['cash', 'upi', 'card', 'total']) w[k] = rp(w[k], 2);
  sw.sort((a, b) => b.total - a.total); res.staff_wise = sw;
  res.brands.details = brands(S, ids);
  res.daily_breakdown = list;
  const ml = mlSummary(S, from, to, staff);
  res.motolab = ml;
  const biz = [{ key: 'pharma', name: 'Bike Pharma', note: 'Parts counter (no job card)', ...BIZ.pharma }, { key: 'service', name: 'Bike Surgeon (Service)', note: 'Job card bills · parts + labour', ...BIZ.service }];
  const mlc = ml.success ? ml.collected : { cash: 0, upi: 0, card: 0, total: 0 };
  biz.push({ key: 'motolab', name: 'The Moto Lab', note: ml.success ? 'All Moto Lab bills' : 'Not loaded: ' + (ml.error ?? ''), bills: ml.success ? ml.reconcile.paid_count : 0,
    cash: mlc.cash, upi: mlc.upi, card: mlc.card, total: ml.success ? ml.summary.total_sales : 0, ok: !!ml.success });
  for (const b of biz) { for (const k of ['cash', 'upi', 'card', 'total']) b[k] = rp(b[k], 2); b.ok = b.ok ?? true; b.check = Math.abs(b.cash + b.upi + b.card - b.total) < 0.01; }
  const comb = { cash: 0, upi: 0, card: 0, total: 0, bills: 0 };
  for (const b of biz) for (const k of Object.keys(comb)) comb[k] += b[k];
  for (const k of ['cash', 'upi', 'card', 'total']) comb[k] = rp(comb[k], 2);
  const mlR = ml.success ? ml.reconcile : { pending_count: 0, pending_value: 0 };
  comb.pending_count = R.pending_count + mlR.pending_count; comb.pending_value = rp(R.pending_value + mlR.pending_value, 2);
  comb.pending_advance = R.pending_advance; comb.pending_advance_by_mode = R.pending_advance_by_mode;
  comb.money_in = rp(comb.total + R.pending_advance, 2); comb.cash_in_hand = rp(comb.cash + R.pending_advance_by_mode.cash, 2);
  const DC = dlReport(S, from, to, staff, creditCalcs);
  res.dealer_credit = DC;
  comb.credit_billed = DC.billed.total; comb.credit_received = DC.received.total; comb.credit_received_by_mode = DC.received;
  comb.money_in = rp(comb.money_in + DC.received.total, 2); comb.cash_in_hand = rp(comb.cash_in_hand + DC.received.cash, 2);
  comb.motolab_ok = !!ml.success; comb.check = Math.abs(comb.cash + comb.upi + comb.card - comb.total) < 0.01;
  res.combined = { businesses: biz, ...comb };
  res.pharma = pharmaBreakdown(S, staffCalcs, from, to, staff);
  res.pharma.matches_card = Math.abs(res.pharma.collected.total - rp(BIZ.pharma.total, 2)) < 0.01;
  if (ml.success) {
    const nm = new Map(); for (const n of [...res.staff_list, ...(ml.staff_list || [])]) nm.set(lowA(n), n);
    res.staff_list = natcasesort([...nm.values()]); res.staff_has_none = !!res.staff_has_none || !!ml.staff_has_none;
    const SWc = new Map();
    for (const [where, rows] of [['Bike Surgeon', res.staff_wise], ['Moto Lab', ml.staff_wise || []]]) for (const w of rows) {
      const k = lowA(w.name);
      if (!SWc.has(k)) SWc.set(k, { name: w.name, role: w.role ?? '', bills: 0, cash: 0, upi: 0, card: 0, total: 0, where: new Set() });
      const x = SWc.get(k); for (const f of ['bills', 'cash', 'upi', 'card', 'total']) x[f] += w[f];
      x.where.add(where); if (empty(x.role) && !empty(w.role)) x.role = w.role;
    }
    const swc = [...SWc.values()]; for (const w of swc) { for (const f of ['cash', 'upi', 'card', 'total']) w[f] = rp(w[f], 2); w.where = [...w.where].join(' + '); }
    swc.sort((a, b) => b.total - a.total); res.staff_wise_combined = swc;
  }
  res.success = true;
  return res;
}
// Top 10 brands of the paid bills: SUM(ROUND(CAST(selling_price AS DECIMAL(12,2)), 2)), bills, by cms_products.brand
function brands(S, ids, limit = 10) {
  if (!ids.length) return [];
  const want = new Set(ids), P = new Map(); for (const p of S.T.bs.cms_products || []) P.set(Number(p.id), p);
  const g = new Map();
  for (const ii of S.T.bs.invoice_items || []) {
    const k = myNum(ii.invoice_id); if (!Number.isInteger(k) || !want.has(k)) continue;
    if (!(myNum(ii.qty) > 0) || !(myNum(ii.selling_price) > 0)) continue;
    const p = P.get(myNum(ii.product_id)); if (!p || p.brand == null || nullif(p.brand) === null) continue;
    const bk = kPad(p.brand); if (!g.has(bk)) g.set(bk, { brand: p.brand, s: 0n, inv: new Set() });
    const x = g.get(bk); x.s += decUnits(ii.selling_price, 2); x.inv.add(kPad(ii.invoice_id));
  }
  const rows = [...g.values()].sort((a, b) => (a.s < b.s ? 1 : a.s > b.s ? -1 : 0)).slice(0, limit)
    .map(x => ({ brand: x.brand, sales: rp(Number(x.s) / 100, 2), invoices: x.inv.size, percentage: 0 }));
  let bt = 0; for (const r of rows) bt += r.sales;
  for (const r of rows) r.percentage = bt > 0 ? rp(r.sales / bt * 100, 1) : 0;
  return rows;
}

/* ============================== date presets (includes/bs-date-range.php) ============================== */
const RANGES = { today: 'Today', yesterday: 'Yesterday', this_week: 'This week', last_week: 'Last week', this_month: 'This month', last_month: 'Last month', custom: 'Custom' };
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dMY = t => `${pad2(t.getUTCDate())} ${MON3[t.getUTCMonth()]} ${t.getUTCFullYear()}`;
const addD = (t, n) => { const x = new Date(t.getTime()); x.setUTCDate(x.getUTCDate() + n); return x; };
function dateRange(q, today, def = 'today') {
  const T = pymd(today), g = k => (typeof q[k] === 'string' ? q[k] : null);
  const parse = v => { v = ptrim(v ?? ''); return v === '' ? null : pymd(v) || pdmy(v); };
  let key = g('range') ?? '', from, to;
  if (key === '' && (g('date_from') !== null || g('from') !== null)) key = 'custom';
  if (!Object.hasOwn(RANGES, key)) key = def;
  const wd = (T.getUTCDay() + 6) % 7;                                  // Monday 0 … Sunday 6 (PHP weeks run Monday–Sunday)
  if (key === 'yesterday') { from = addD(T, -1); to = from; }
  else if (key === 'this_week') { from = addD(T, -wd); to = T; }
  else if (key === 'last_week') { from = addD(T, -wd - 7); to = addD(from, 6); }
  else if (key === 'this_month') { from = mkDate(T.getUTCFullYear(), T.getUTCMonth() + 1, 1); to = T; }
  else if (key === 'last_month') { from = mkDate(T.getUTCFullYear(), T.getUTCMonth(), 1); to = mkDate(T.getUTCFullYear(), T.getUTCMonth() + 1, 0); }
  else if (key === 'custom') {
    from = parse(g('from') ?? g('date_from')) || T; to = parse(g('to') ?? g('date_to')) || from;
    if (to < from) [from, to] = [to, from];
  } else { key = 'today'; from = T; to = T; }
  const f = ymdOf(from), t = ymdOf(to);
  return { key, label: RANGES[key], from: f, to: t, from_dmy: dmyOf(from), to_dmy: dmyOf(to), text: f === t ? dMY(from) : dMY(from) + ' – ' + dMY(to) };
}

/* ============================== the panel's API: GET /api/billing/:what ============================== */
const BILL_ROWS = 3000;                                              // bill rows sent with a report (the totals always cover every bill)
const billRow = x => ({ src: x.source === 'motolab' ? 'ml' : 'bs', id: x.invoice_id, no: x.invoice_no, jc: x.job_card_id || null, date: x.date, cust: x.customer_name,
  ph: x.customer_phone || '', veh: x.vehicle_number || '', type: x.invoice_type, pay: x.payment_method, cash: x.split_cash, upi: x.split_upi, card: x.split_card,
  amt: x.amount, parts: x.parts_amount, lab: x.labour_amount, ro: x.round_off || 0, adv: x.advance_amount || 0, bal: x.balance_due || 0,
  by: x.collected_by_name || '', role: x.collected_by_role || '', at: x.collected_at || '' });
function salesApi(S, q) {
  const r = dateRange(q, S.today);
  const out = sales(S, r.from, r.to, typeof q.staff === 'string' ? q.staff : '');
  out.range = r;
  const ml = out.motolab && out.motolab.success ? out.motolab.invoices : [];
  const all = [...out.daily_breakdown, ...ml];
  let bsSum = 0, mlSum = 0; for (const x of out.daily_breakdown) bsSum += x.amount; for (const x of ml) mlSum += x.amount;
  out.bills = all.slice(0, BILL_ROWS).map(billRow);
  out.bills_count = all.length; out.bills_bs = rp(bsSum, 2); out.bills_ml = rp(mlSum, 2); out.bills_total = rp(bsSum + mlSum, 2);
  delete out.daily_breakdown; if (out.motolab) delete out.motolab.invoices;
  out.built = S.builtAt || ''; out.missing = S.missing || [];
  return out;
}
/* ============================== All invoices (all-invoices.php + includes/bs-bill-list.php) ============================== */
// strtotime() for the ways the billing writes a time: 'Y-m-d H:i[:s]' or 'd-m-Y[ h:i[:s] am]' → epoch seconds (India time, no DST), else null
function strtotime(s) {
  s = ptrim(String(s ?? '')); let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*(am|pm)?$/i.exec(s), y, mo, d;
  if (m) { [y, mo, d] = [+m[1], +m[2], +m[3]]; } else { m = /^(\d{1,2})-(\d{1,2})-(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*(am|pm)?$/i.exec(s); if (!m) return null; [d, mo, y] = [+m[1], +m[2], +m[3]]; }
  let h = +(m[4] || 0); const ap = (m[7] || '').toLowerCase();
  if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
  return Date.UTC(y, mo - 1, d, h, +(m[5] || 0), +(m[6] || 0)) / 1000 - 19800;
}
const dateOf = (fmt, ts) => {                                         // date($fmt, $ts) on India time
  const t = new Date((ts + 19800) * 1000), H = t.getUTCHours();
  const P = { d: pad2(t.getUTCDate()), m: pad2(t.getUTCMonth() + 1), M: MON3[t.getUTCMonth()], Y: String(t.getUTCFullYear()), h: pad2(((H + 11) % 12) + 1), i: pad2(t.getUTCMinutes()), A: H < 12 ? 'AM' : 'PM', H: pad2(H) };
  return fmt.replace(/[dmMYhiAH]/g, k => P[k]);
};
function fmtDt(dt) {                                                 // createFromFormat('Y-m-d H:i:s') → 'd-m-Y h:i A', else '—'
  if (empty(dt)) return '—';
  const m = /^(\d{1,4})-(\d{1,2})-(\d{1,2}) (\d{1,2}):(\d{1,2}):(\d{1,2})$/.exec(String(dt));
  return m ? dateOf('d-m-Y h:i A', Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000 - 19800) : '—';
}
function timeTaken(a, b) {
  if (empty(a) || empty(b)) return null;
  const s = strtotime(a), e = strtotime(b); if (!s || !e || e <= s) return null;
  const mins = rp((e - s) / 60, 0), h = Math.floor(mins / 60), mm = mins % 60;
  return h > 0 ? `${h}h ${mm}m` : `${mm}m`;
}
const BIZ_LABEL = { pharma: 'Bike Pharma', service: 'Bike Surgeon Service', motolab: 'The Moto Lab' };
const B_MODES = ['cash', 'upi', 'card', 'split', 'free', 'credit'];
function listFilters(q) {
  const g = k => ptrim(typeof q[k] === 'string' ? q[k] : '');
  let biz = lowA(g('biz')); if (!Object.hasOwn(BIZ_LABEL, biz)) biz = '';
  let st = upA(g('status')); if (!['PAID', 'PENDING', 'CREDIT'].includes(st)) st = '';
  let mode = lowA(g('mode')); if (!B_MODES.includes(mode)) mode = '';
  return { biz, status: st, mode, staff: g('staff'), q: lowA(g('q')) };
}
// every bill of both businesses in the range, newest first (bs_bill_rows)
function billRows(S, from, to, withMl = true) {
  const k = 'rows:' + from + ':' + to + ':' + withMl, memo = S.memo.get(k); if (memo) return memo;
  const rows = [], ids = inRange(S.bsDay, from, to);
  const calcs = ids.map(id => S.bs.get(id)).filter(Boolean), creditIds = calcs.filter(c => c.credit).map(c => c.id);
  const cpaid = creditIds.length ? dlPaidMap(S, creditIds) : new Map();
  for (const id of ids) {
    const c = S.bs.get(id); if (!c) continue;
    const inv = c.invoice, jc = c.job_card || {}, paid = c.paid, credit = !!c.credit;
    let mode = paid ? (c.net_payable <= 0 ? 'free' : c.payment_method === 'split' ? 'split' : bsPayBucket(c.payment_method)) : '';
    if (credit) mode = 'credit';
    const staff = staffOf(inv), cp = credit ? rp(Math.min(c.net_payable, cpaid.get(id) ?? 0), 2) : 0;
    const dealer = credit ? S.dealers.get(iv(inv.dealer_id ?? 0)) || null : null;
    rows.push({ src: 'bs', biz: c.kind === 'service' ? 'service' : 'pharma', id, invoice_no: c.invoice_no, date: c.date_dmy, customer: inv.customer_name ?? '', phone: inv.customer_phone ?? '',
      vehicle: upA(jc.vehicle_number ?? ''), paid, mode, cash: c.collected.cash, upi: c.collected.upi, card: c.collected.card, net: c.net_payable, advance: c.advance, staff,
      credit, credit_paid: cp, credit_balance: credit ? rp(c.net_payable - cp, 2) : 0, credit_due: credit ? inv.credit_due_date ?? '' : '', dealer,
      blob: lowA([id, c.invoice_no, inv.customer_name ?? '', inv.customer_phone ?? '', c.job_card_id || '', jc.vehicle_number ?? '', staff, dealer ? dealer.shop_name ?? '' : ''].map(pstr).join(' ')), calc: c });
  }
  if (withMl && S.mlOk) {
    for (const id of inRange(S.mlDay, from, to)) {
      const m = S.ml.get(id); if (!m) continue;
      const inv = m.invoice, mode = m.paid ? (m.net_payable <= 0 ? 'free' : m.payment_method === 'split' ? 'split' : mlPayBucket(m.payment_method)) : '';
      rows.push({ src: 'ml', biz: 'motolab', id, invoice_no: m.invoice_no, date: m.date_dmy, customer: inv.customer_name ?? '', phone: inv.customer_phone ?? '', vehicle: '', paid: m.paid, mode,
        cash: m.collected.cash, upi: m.collected.upi, card: m.collected.card, net: m.net_payable, advance: 0, staff: m.staff, credit: false, credit_paid: 0, credit_balance: 0, credit_due: '', dealer: null,
        blob: lowA([id, m.invoice_no, inv.customer_name ?? '', inv.customer_phone ?? '', m.staff].map(pstr).join(' ')), calc: m });
    }
  }
  if (withMl) {
    const ts = r => { const t = pdmy(r.date); return t ? t.getTime() : 0; };
    rows.sort((a, b) => (ts(b) - ts(a)) || (a.src === b.src ? b.id - a.id : a.src < b.src ? -1 : 1));
  }
  S.memo.set(k, rows);
  return rows;
}
function billMatches(r, f) {                                         // bs_bill_matches
  if (f.biz !== '' && r.biz !== f.biz) return false;
  if (f.status !== '' && (r.paid ? 'PAID' : r.credit ? 'CREDIT' : 'PENDING') !== f.status) return false;
  if (f.mode !== '' && !(r.mode === f.mode || (['cash', 'upi', 'card'].includes(f.mode) && r.paid && r[f.mode] > 0))) return false;
  if (f.staff !== '' && (f.staff === '__none__' ? r.staff !== '' : !ieq(r.staff, f.staff))) return false;
  if (f.q !== '' && !r.blob.includes(f.q)) return false;
  return true;
}
const asPrinted = v => Number(pstr(v)) || 0;                         // a float as PHP echoes it into the page (14 digits), read back by the page
// one bill as the All invoices page shows it (the row of all-invoices.php: every line it prints, as data)
const ML_PANEL = 'https://themotolab.bikesurgeon.online';
function invView(r, today) {
  const c = r.calc, inv = c.invoice;
  if (r.src === 'ml') return { src: 'ml', biz: 'motolab', id: r.id, no: r.invoice_no, date: r.date, cust: r.customer, ph: r.phone, net: c.net_payable, paid: r.paid, mode: r.mode,
    cash: c.collected.cash, upi: c.collected.upi, card: c.collected.card, pl: c.labour_sum.total > 0 ? [c.parts_sum.total - c.special_discount - c.wallet_used, c.labour_sum.total] : null,
    sp: c.special_discount > 0 ? nf(c.special_pct, 2).replace(/0+$/, '').replace(/\.$/, '') : '', by: r.staff !== '' ? { name: r.staff, role: 'Moto Lab' } : null,
    st: r.paid ? 'paid' : 'pending', link: `${ML_PANEL}/${r.paid ? 'print_invoice.php' : 'bill-details.php'}?id=${r.id}`, zoho: r.paid };
  const jc = c.job_card, hasJc = c.job_card_id > 0, si = c.service_invoice_id, credit = r.credit, paid = c.paid;
  const pd = !empty(inv.paid_date) && inv.paid_date !== inv.date ? (credit ? 'credit ' : 'paid ') + inv.paid_date : '';
  const role = inv.collected_by_role ?? '';
  const by = !empty(inv.collected_by_name) ? { name: inv.collected_by_name, role: !empty(role) ? String(role).replace(/_/g, ' ') : '', rk: String(role), at: !empty(inv.collected_at) ? dateOf('d-m h:i A', strtotime(inv.collected_at) ?? 0) : '' }
    : r.staff !== '' ? { name: r.staff, created: true } : null;
  const due = r.credit_balance > 0 && !empty(r.credit_due) ? dateOf('d-m', strtotime(r.credit_due) ?? 0) : '';
  return { src: 'bs', biz: r.biz, id: r.id, no: c.invoice_no, date: inv.date ?? '', pd, cust: empty(inv.customer_name) ? '' : inv.customer_name, ph: empty(inv.customer_phone) ? '' : inv.customer_phone,
    jc: hasJc ? { id: c.job_card_id, veh: upA(jc && jc.vehicle_number || ''), mm: ptrim(((jc && jc.make) ?? '') + ' ' + ((jc && jc.model) ?? '')), st: si ? 'Finalized' : paid ? 'Paid, not finalized' : 'In progress',
      free: c.free_service ? ordinal(c.free_slot) + ' free service' : '', in: fmtDt(jc && jc.created_at), out: fmtDt(jc && jc.completed_at), dur: jc ? timeTaken(jc.mechanic_assigned_at ?? '', jc.completed_at ?? '') : null } : null,
    show: c.gross_total > 0 || !!c.free_service || paid || credit, net: c.net_payable, saved: c.free_service && c.net_payable <= 0 ? c.labour_sum.free_saved : null,
    pl: hasJc && c.labour_sum.total > 0 ? [c.parts_sum.total, c.labour_sum.total] : null, ro: c.round_off < 0 ? Math.abs(c.round_off) : 0,
    cr: credit ? { paid: r.credit_paid, bal: r.credit_balance, due } : null,
    adv: !paid && !credit && c.advance > 0 ? [c.advance, c.balance_due] : null,
    st: credit ? (r.credit_balance <= 0 ? 'cleared' : !empty(r.credit_due) && today > r.credit_due ? 'overdue' : 'credit') : paid ? 'paid' : 'pending',
    mode: r.mode, cash: c.collected.cash, upi: c.collected.upi, card: c.collected.card, dealer: credit && r.dealer ? { id: iv(r.dealer.id), name: r.dealer.shop_name ?? '' } : null, by,
    act: hasJc && si ? 'service' : hasJc ? 'view' : paid || credit ? (credit ? 'invoice' : 'thermal') : 'open', si: si || 0, zoho: paid || credit };
}
const INV_PAGE = 200;
// who sees what on All invoices. The billing sets this per user (bs_access: allowed_business, show_totals; Zoho export for
// owner / manager / hr). Here it goes by the login's role: counter and workshop logins see the bills but not the totals box.
const ALL_BIZ = ['pharma', 'service', 'motolab'];
const INV_ACCESS = { owner: { biz: ALL_BIZ, totals: true, zoho: true }, accountant: { biz: ALL_BIZ, totals: true, zoho: true }, manager: { biz: ALL_BIZ, totals: true, zoho: true },
  reception: { biz: ALL_BIZ, totals: false, zoho: false }, service: { biz: ['service'], totals: false, zoho: false }, advisor: { biz: ['service'], totals: false, zoho: false } };
const invAccess = role => INV_ACCESS[role] || { biz: [], totals: false, zoho: false };
function invoicesApi(S, q, me = {}) {
  const A = invAccess(me.role || 'owner'), r = dateRange(q, S.today), f = listFilters(q);
  if (f.biz !== '' && !A.biz.includes(f.biz)) f.biz = '';
  const all = billRows(S, r.from, r.to, true).filter(x => A.biz.includes(x.src === 'ml' ? 'motolab' : x.biz));
  const names = new Map(); let none = false;
  for (const x of all) { if (x.staff !== '') names.set(lowA(x.staff), x.staff); else none = true; }
  const list = all.filter(x => billMatches(x, f));
  // the totals box under the list (updateTotals): paid = sales, pending = not in sales yet, dealer credit apart
  const t = { cash: 0, upi: 0, card: 0 }, pAdv = { cash: 0, upi: 0, card: 0 }; let paid = 0, net = 0, pN = 0, pVal = 0, crN = 0, crVal = 0, crPaid = 0;
  for (const x of list) {
    const c = asPrinted(x.cash), u = asPrinted(x.upi), d = asPrinted(x.card);
    if (x.credit) { crN++; crVal += asPrinted(x.net); crPaid += asPrinted(x.credit_paid); continue; }
    if (x.paid) { paid++; t.cash += c; t.upi += u; t.card += d; net += asPrinted(x.net); } else { pN++; pVal += asPrinted(x.net); pAdv.cash += c; pAdv.upi += u; pAdv.card += d; }
  }
  const sales = t.cash + t.upi + t.card, adv = pAdv.cash + pAdv.upi + pAdv.card;
  const notes = dlNotesInRange(S, r.from, r.to), rec = { cash: 0, upi: 0, card: 0, bank: 0, total: 0, count: notes.length };
  for (const n of notes) { rec[n.mode] = (rec[n.mode] ?? 0) + fl(n.amount); rec.total += fl(n.amount); }
  const set = (S.T.bs.bs_settings || []).find(x => kNo(x.k) === 'zoho_next_payment_no');
  const page = Math.max(1, iv(q.page || 1)), pages = Math.max(1, Math.ceil(list.length / INV_PAGE));
  return { range: r, filters: f, count: list.length, in_range: all.length, page: Math.min(page, pages), pages, per_page: INV_PAGE,
    rows: list.slice((Math.min(page, pages) - 1) * INV_PAGE, Math.min(page, pages) * INV_PAGE).map(x => { const v = invView(x, S.today); if (!A.zoho) v.zoho = false; return v; }),
    totals: !A.totals ? null : { paid: { n: paid, cash: t.cash, upi: t.upi, card: t.card, total: sales, net, check: Math.abs(sales - net) < 0.01, shown: paid + pN },
      pending: { n: pN, value: pVal, adv: { ...pAdv, total: adv }, balance: Math.max(0, pVal - adv) }, money_in: sales + adv,
      credit: { n: crN, value: crVal, paid: crPaid, balance: Math.max(0, crVal - crPaid) }, dealer_received: rec },
    biz: A.biz, staff_list: natcasesort([...names.values()]), staff_none: none, ml_error: S.mlOk || !A.biz.includes('motolab') ? '' : S.mlError,
    zoho: A.zoho, zoho_next_pay: A.zoho ? (Math.max(set ? iv(set.v) : 0, iv(me.nextPay || 0)) || '') : '', numbers: A.totals ? numCheck(S) : null, built: S.builtAt || '' };
}
// Bill numbers check (not in the billing): bills saved without a number, a number used by two bills, numbers missing in a series.
// A bill without a number shows as the billing prints it (BS2627/<bill id>); "clash" = that number is also another bill's own number.
function numCheck(S) {
  return memo(S, 'numcheck', () => {
    const one = (list, raw) => {
      const seen = new Map(), none = [];
      for (const c of list) { const r = upA(ptrim(String(raw(c) ?? ''))); if (r === '') none.push(c); else seen.set(r, (seen.get(r) || 0) + 1); }
      const dup = [...seen].filter(([, n]) => n > 1).map(([k, n]) => ({ no: k, bills: n }));
      const series = new Map();
      for (const k of seen.keys()) { const m = /^(.*?)(\d+)$/.exec(k); if (m) { if (!series.has(m[1])) series.set(m[1], []); series.get(m[1]).push(+m[2]); } }
      const ser = [...series].filter(([, l]) => l.length >= 20).sort((a, b) => b[1].length - a[1].length).map(([prefix, l]) => {
        const have = new Set(l), max = Math.max(...l), gaps = []; for (let i = 1; i <= max; i++) if (!have.has(i)) gaps.push(i);
        return { prefix, bills: l.length, first: Math.min(...l), last: max, gaps: gaps.length, gap_list: gaps.slice(0, 10) };
      });
      const days = none.map(c => pdmy(c.date_dmy)).filter(Boolean).map(ymdOf).sort(), ids = none.map(c => c.id);
      return { bills: list.length, numbered: list.length - none.length, dup: dup.length, dup_list: dup.slice(0, 8), series: ser,
        none: none.length, none_from: days[0] || '', none_to: days[days.length - 1] || '', none_ids: ids.length ? [Math.min(...ids), Math.max(...ids)] : [], none_eg: none.slice(0, 3).map(c => c.invoice_no),
        clash: none.filter(c => seen.has(upA(c.invoice_no))).length };
    };
    return { bs: one([...S.bs.values()], c => c.invoice.invoice_no), ml: S.mlOk ? one([...S.ml.values()], c => (c.invoice || {}).invoice_no) : null };
  });
}

/* ============================== Zoho Books files (zoho-bulk-export.php + includes/bs-xlsx.php) ============================== */
// Cells carry PHP's types: a JS number is a PHP float, I(n) a PHP int (the CSV prints a float with 2 decimals, an int as is;
// the Excel file writes both the same way), true/false a TRUE/FALSE cell, '' or null an empty cell.
class PInt { constructor(v) { this.v = v; } }
const I = v => new PInt(v);
const ZOHO_TAX_TYPE = 'Tax Group', ZOHO_ACCOUNT_GOODS = 'Sales', ZOHO_ACCOUNT_LABOUR = 'Labour Charges', ZOHO_PLACE_OF_SUPPLY = 'KA', ZOHO_ML_VERTICAL = 'Moto Lab';
const zohoTaxName = rate => { const r = Math.trunc(rp(rate, 0)); return r > 0 ? 'GST' + r : ''; };
const ZOHO_PAY = { cash: ['Cash', 'Cash'], upi: ['UPI', 'PayTm Clearance'], bank: ['Bank Transfer', 'SDRM Bank Account'], card: ['Bank Transfer', 'SDRM Bank Account'] };
const ZOHO_INV_MODE = { cash: 'Cash', upi: 'UPI', card: 'Bank Transfer', bank: 'Bank Transfer', split: 'Split (Cash + UPI)', credit: 'Credit' };
const ZOHO_INV_HEAD = ['Invoice Date', 'Invoice Number', 'Invoice Status', 'Customer Name', 'CF.Customer Phone', 'GST Identification Number (GSTIN)', 'Place of Supply', 'GST Treatment',
  'Item Name', 'SKU', 'Item Desc', 'Item Type', 'HSN/SAC', 'Quantity', 'CF.MRP', 'Item Price', 'Is Inclusive Tax', 'Discount Type', 'Discount', 'Item Tax', 'Item Tax %', 'Item Tax Type',
  'Account', 'Sales Vertical', 'Campaign', 'CF.Rate (Excl GST)', 'Adjustment', 'Adjustment Description', 'CF.Round Off', 'CF.Payment Mode', 'Payment Terms Label', 'Payment Terms', 'Due Date', 'CF.Customer Type'];
const ZOHO_INV_W = [12, 15, 10, 24, 14, 18, 8, 12, 40, 22, 8, 8, 10, 8, 10, 10, 8, 10, 8, 8, 8, 10, 14, 12, 30, 12, 10, 22, 10, 18, 18, 10, 12, 14];
const ZOHO_PAY_HEAD = ['Payment Number Suffix', 'Customer Name', 'Payment Type', 'Payment status', 'Date', 'Mode', 'Exchange Rate', 'Amount', 'Bank Charges', 'Deposit To', 'Reference Number',
  'Invoice Number', 'Amount Applied to Invoice', 'CF.Balance Due', 'Description', 'Campaign', 'Sales vertical'];
const ZOHO_PAY_W = [12, 26, 16, 12, 12, 14, 8, 12, 8, 18, 14, 15, 12, 12, 20, 30, 12];
// \s of PHP's /u patterns (Unicode spaces: Zs, Zl, Zp, tab … CR and NEL)
const USP = '[\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
const reSp = new RegExp(USP + '+', 'gu'), reSpComma = new RegExp(USP + '+,', 'gu');
const swap = (s, list, to) => { for (const x of list) s = s.split(x).join(to); return s; };
function zohoItemName(s) {                                           // zoho_item_name(): the cleaned Zoho item list's spelling
  s = swap(String(s ?? ''), ['\r', '\n'], '');
  s = swap(s, ['â€“', 'â€”', '–', '—'], '-');
  s = swap(s, ['Â ', ' ', 'Â'], ' ');
  s = swap(s, ['‘', '’'], "'");
  s = swap(s, ['“', '”', '"'], '');
  s = s.replace(reSp, ' ').replace(reSpComma, ',');
  s = ptrim(s).replace(/^\.+/, '').replace(/,+$/, '');
  return ptrim(s);
}
const zPhone = p => { p = String(p ?? '').replace(/[^0-9]/g, ''); return p.length === 10 ? I(Number(p)) : p; };
const zHsn = h => { let d = String(h ?? '').replace(/[^0-9]/g, ''); if (d.length === 4) d = '99' + d; return d === '' ? '' : I(Number(d)); };
const zLine = (price, qty, dps) => rp(rp(price * qty, 2) * (1 - fl(dps) / 100), 2);
const zNum = v => rp(fl(v), 2);
const zAdjText = labels => [...new Set(labels.filter(x => !empty(x)))].join(', ');
function zInvMode(c) {
  if (!empty(c.credit)) return ZOHO_INV_MODE.credit;
  if (!c.paid) return ZOHO_INV_MODE[bsPayBucket(c.advance_method ?? 'cash')] ?? 'Cash';
  if ((c.payment_method ?? '') === 'split') {
    const used = ['cash', 'upi', 'card'].filter(k => c.collected[k] > 0);
    return used.length === 1 ? ZOHO_INV_MODE[used[0]] : ZOHO_INV_MODE.split;
  }
  return ZOHO_INV_MODE[bsPayBucket(c.payment_method ?? '')] ?? 'Cash';
}
function zTerms(c) {                                                 // Due on Receipt, or Net N to the pay-by date of a dealer credit bill
  const invDmy = dmyToSlash(c.date_dmy);
  if (empty(c.credit) || empty(c.invoice.credit_due_date)) return ['Due on Receipt', I(0), invDmy];
  const d0 = pdmy(ptrim(c.date_dmy)), d1 = pymd(String(c.invoice.credit_due_date).slice(0, 10));
  if (!d0 || !d1) return ['Due on Receipt', I(0), invDmy];
  const n = Math.max(0, Math.round((d1.getTime() - d0.getTime()) / 86400000));
  return [n > 0 ? 'Net ' + n : 'Due on Receipt', I(n), dmyOf(d1).replace(/-/g, '/')];
}
function zCustType(c) {
  if (!empty(c.credit)) return 'Wholesale';
  if ((c.kind ?? '') === 'service') return '';
  const t = upA(ptrim(c.invoice.type ?? ''));
  return t === 'M' ? 'Mechanic' : t === 'W' ? 'Wholesale' : 'Regular User';
}
const zCampaign = c => (c.free_service ? `Free Claim - ${ordinal(c.free_slot)} Service (${c.free_slot} of 3)` : 'NA');
// q: type, from, to (Y-m-d; or date_from / date_to d-m-Y), biz, status, mode, staff, q, pay_start, invoice_id, ml_invoice_id, format, ignore_hsn
function zohoFile(S, q, me = {}) {
  const A = invAccess(me.role || 'owner'), str = k => (typeof q[k] === 'string' ? q[k] : '');
  const type = str('type') === 'payments' ? 'payments' : 'invoices', asCsv = str('format') === 'csv';
  const single = iv(str('invoice_id') || 0), singleMl = iv(str('ml_invoice_id') || 0);
  const valid = d => /^\d{1,4}-\d{1,2}-\d{1,2}$/.test(String(d)) && !!pymd(d);
  let from = str('from') || S.today, to = str('to') || from;
  if (!empty(str('date_from'))) { const d = pdmy(str('date_from')); if (d) from = ymdOf(d); }
  if (!empty(str('date_to'))) { const d = pdmy(str('date_to')); if (d) to = ymdOf(d); }
  if (!valid(from) || !valid(to)) return { status: 400, error: 'Dates must be YYYY-MM-DD' };
  const fromRaw = from, toRaw = to; from = ymdOf(pymd(from)); to = ymdOf(pymd(to));
  const F = listFilters(q); if (F.biz !== '' && !A.biz.includes(F.biz)) F.biz = '';
  let payNo = Math.max(0, iv(str('pay_start').replace(/[^0-9]/g, '') || 0));
  // which bills: PAID + Bike Surgeon bills with an advance (Draft) + dealer CREDIT bills, oldest first
  const bs = [], ml = [];
  if (single) { const c = S.bs.get(single); if (c && A.biz.includes(c.kind === 'service' ? 'service' : 'pharma')) bs.push(c); }
  else if (singleMl) { const m = S.mlOk && A.biz.includes('motolab') ? S.ml.get(singleMl) : null; if (m) ml.push(m); }
  else {
    const list = billRows(S, from, to, F.biz === '' || F.biz === 'motolab').filter(x => A.biz.includes(x.src === 'ml' ? 'motolab' : x.biz));
    for (const r of [...list].reverse()) {
      if (!billMatches(r, F)) continue;
      if (!r.paid && !r.credit && !(r.src === 'bs' && r.advance > 0)) continue;
      (r.src === 'bs' ? bs : ml).push(r.calc);
    }
  }
  const rows = [], hsnBad = [];
  const hsnChk = (code, invNo, name, pid, raw, biz) => { const l = String(code instanceof PInt ? code.v : code).length; if (l !== 6 && l !== 8) hsnBad.push({ inv: invNo, name, pid, hsn: pstr(raw), biz }); };
  let header, widths, nextPay = 0;
  if (type === 'invoices') {
    header = ZOHO_INV_HEAD; widths = ZOHO_INV_W;
    for (const c of bs) {
      if (!c.parts.length && !c.labour.length) continue;
      const inv = c.invoice, gstin = upA(ptrim(inv.customer_gstin ?? '')), campaign = zCampaign(c), lines = []; let zsum = 0;
      for (const p of c.parts) {
        const dps = zNum(p.discount_pct || (p.gross > 0 ? p.discount / p.gross * 100 : 0));
        zsum += zLine(p.mrp, p.qty, dps);
        const rate = Math.trunc(rp(p.gst_rate, 0)), h = zHsn(p.hsn);
        hsnChk(h, c.invoice_no, p.name, p.product_id ?? 0, p.hsn, 'bs');
        lines.push([zohoItemName(p.name), p.part_no, '', 'goods', h, I(p.qty), zNum(p.mrp), zNum(p.mrp), true, 'item_level', dps, zohoTaxName(rate), I(rate), ZOHO_TAX_TYPE, ZOHO_ACCOUNT_GOODS, c.vertical, campaign, zNum(p.rate_excl)]);
      }
      for (const l of c.labour) {
        const price = l.free ? (l.original || I(0)) : l.price, pv = price instanceof PInt ? price.v : price;
        zsum += l.free ? 0 : l.price;
        lines.push([zohoItemName(l.name), '', '', 'service', zHsn(LABOUR_SAC), I(1), '', zNum(pv), true, 'item_level', I(l.free ? 100 : 0), zohoTaxName(LABOUR_GST), I(LABOUR_GST), ZOHO_TAX_TYPE,
          ZOHO_ACCOUNT_LABOUR, 'Surgeon', campaign, zNum(l.free ? rp(pv / (1 + LABOUR_GST / 100), 2) : l.taxable)]);
      }
      const adj = rp(c.net_payable - zsum, 2), labels = [];
      if (c.special_discount > 0) labels.push('Special discount');
      if (c.coupon_discount > 0) labels.push('Coupon');
      if (c.wallet_used > 0) labels.push('Old credits');
      if (c.round_off != 0 || Math.abs(adj - rp(-c.special_discount - c.coupon_discount - c.wallet_used, 2)) >= 0.01) labels.push('Round off');
      const status = !empty(c.credit) ? 'Open' : c.paid ? 'Paid' : 'Draft', [tl, td, due] = zTerms(c);
      const base = [dmyToSlash(c.date_dmy), c.invoice_no, status, !empty(inv.customer_name) ? inv.customer_name : 'Walk-in Customer', zPhone(inv.customer_phone ?? ''), gstin, ZOHO_PLACE_OF_SUPPLY, gstin !== '' ? 'business_gst' : 'consumer'];
      const tail = [zNum(adj), adj != 0 ? zAdjText(labels) : '', zNum(c.round_off), zInvMode(c), tl, td, due, zCustType(c)];
      for (const ln of lines) rows.push([...base, ...ln, ...tail]);
    }
    for (const m of ml) {
      if (!m.paid || (!m.parts.length && !m.labour.length)) continue;
      const inv = m.invoice, gstin = upA(ptrim(inv.customer_gst ?? '')), lines = []; let zsum = 0;
      for (const p of m.parts) {
        const dps = zNum(p.mrp > 0 ? Math.max(0, (p.mrp - p.unit) / p.mrp * 100) : 0);
        zsum += zLine(p.mrp, p.qty, dps);
        const rate = Math.trunc(rp(p.gst_rate, 0)), h = zHsn(!empty(p.hsn) ? p.hsn : '87141090');
        hsnChk(h, m.invoice_no, p.name, p.product_id ?? 0, p.hsn, 'ml');
        lines.push([zohoItemName(p.name), p.part_no, '', 'goods', h, I(p.qty), zNum(p.mrp), zNum(p.mrp), true, 'item_level', dps, zohoTaxName(rate), I(rate), ZOHO_TAX_TYPE, ZOHO_ACCOUNT_GOODS, ZOHO_ML_VERTICAL, 'NA', zNum(p.rate_excl)]);
      }
      for (const l of m.labour) {
        zsum += l.price;
        lines.push([zohoItemName(l.name), '', '', 'service', zHsn(LABOUR_SAC), I(1), '', zNum(l.price), true, 'item_level', I(0), zohoTaxName(18), I(18), ZOHO_TAX_TYPE, ZOHO_ACCOUNT_LABOUR, ZOHO_ML_VERTICAL, 'NA', zNum(l.taxable)]);
      }
      const adj = rp(m.net_payable - zsum, 2), labels = [];
      if (m.special_discount > 0) labels.push('Special discount');
      if (m.wallet_used > 0) labels.push('Old credits');
      if (Math.abs(adj + m.special_discount + m.wallet_used) >= 0.01) labels.push('Round off');
      const col = m.collected;
      const mm = m.payment_method === 'split' ? ([col.cash, col.upi, col.card].filter(v => v > 0).length > 1 ? ZOHO_INV_MODE.split : col.upi > 0 ? 'UPI' : col.card > 0 ? 'Bank Transfer' : 'Cash')
        : ZOHO_INV_MODE[mlPayBucket(m.payment_method)] ?? 'Cash';
      const base = [dmyToSlash(m.date_dmy), m.invoice_no, 'Paid', !empty(inv.customer_name) ? inv.customer_name : 'Walk-in Customer', zPhone(inv.customer_phone ?? ''), gstin, ZOHO_PLACE_OF_SUPPLY, gstin !== '' ? 'business_gst' : 'consumer'];
      const tail = [zNum(adj), adj != 0 ? zAdjText(labels) : '', zNum(0), mm, 'Due on Receipt', I(0), dmyToSlash(m.date_dmy), ''];
      for (const ln of lines) rows.push([...base, ...ln, ...tail]);
    }
  } else {
    header = ZOHO_PAY_HEAD; widths = ZOHO_PAY_W;
    const next = () => (payNo <= 0 ? '' : I(payNo++));
    const prow = (name, ptype, pstatus, date, mode, amount, invNo, applied, balance, desc, campaign, vertical, ref = 'NA', no = null) => {
      const [zm, dep] = ZOHO_PAY[mode] ?? ZOHO_PAY.cash;
      return [no === null ? next() : no, name, ptype, pstatus, date, zm, I(1), zNum(amount), I(0), dep, ref !== '' ? ref : 'NA', invNo, zNum(applied), zNum(Math.max(0, balance)), desc, campaign, vertical];
    };
    for (const c of bs) {
      if (!empty(c.credit)) continue;                                 // dealer credit: paid through credit notes (below)
      const inv = c.invoice, name = !empty(inv.customer_name) ? inv.customer_name : 'Walk-in Customer';
      const desc = c.job_card ? (upA(String(c.job_card.vehicle_number ?? '').split(' ').join('')) || 'NA') : 'NA', campaign = zCampaign(c), payDate = dmyToSlash(c.date_dmy);
      let balance = c.net_payable;
      if (c.advance > 0) {
        const advMode = bsPayBucket(c.advance_method), advAmt = c.paid ? Math.min(c.advance, c.net_payable) : c.advance;
        const advDate = !empty(inv.advance_paid_at) ? dateOf('d/m/Y', strtotime(inv.advance_paid_at) ?? 0) : dmyToSlash(inv.date ?? c.date_dmy);
        balance = rp(balance - advAmt, 2);
        if (advAmt > 0) rows.push(prow(name, 'Advance Payment', 'Draft', advDate, advMode, advAmt, c.invoice_no, advAmt, balance, desc, campaign, c.vertical));
      }
      if (!c.paid) continue;
      const rest = { cash: c.collected.cash, upi: c.collected.upi, card: c.collected.card };
      if (c.advance > 0) rest[bsPayBucket(c.advance_method)] -= Math.min(c.advance, c.net_payable);
      for (const mode of ['cash', 'upi', 'card']) {
        const amt = rp(rest[mode], 2); if (amt <= 0) continue;
        balance = rp(balance - amt, 2);
        rows.push(prow(name, 'Invoice Payment', 'Paid', payDate, mode, amt, c.invoice_no, amt, balance, desc, campaign, c.vertical));
      }
    }
    for (const m of ml) {
      if (!m.paid) continue;
      const name = !empty(m.invoice.customer_name ?? '') ? m.invoice.customer_name : 'Walk-in Customer';
      let balance = m.net_payable;
      for (const mode of ['cash', 'upi', 'card']) {
        const amt = rp(m.collected[mode], 2); if (amt <= 0) continue;
        balance = rp(balance - amt, 2);
        rows.push(prow(name, 'Invoice Payment', 'Paid', dmyToSlash(m.date_dmy), mode, amt, m.invoice_no, amt, balance, 'NA', 'NA', ZOHO_ML_VERTICAL));
      }
    }
    // dealer credit notes received in these dates: one Zoho payment per note, applied to its bills
    const notesOk = !single && !singleMl && A.biz.includes('pharma') && ['', 'pharma'].includes(F.biz) && ['', 'CREDIT', 'PAID'].includes(F.status)
      && (F.mode === '' || F.mode === 'credit' || ['cash', 'upi', 'card'].includes(F.mode));
    if (notesOk) {
      for (const n of [...dlNotesInRange(S, from, to, F.staff)].reverse()) {
        if (['cash', 'upi', 'card'].includes(F.mode) && n.mode !== F.mode) continue;
        if (F.q !== '' && !lowA([n.note_no, n.shop_name, n.dealer_phone, n.reference, n.created_by_name, ...n.alloc.map(a => a.invoice_no)].map(pstr).join(' ')).includes(F.q)) continue;
        const no = next();
        for (const a of n.alloc) rows.push(prow(!empty(n.shop_name) ? n.shop_name : 'Dealer', 'Invoice Payment', 'Paid', dateOf('d/m/Y', strtotime(n.note_date) ?? 0), n.mode, n.amount,
          a.invoice_no, a.amount, a.balance_after, 'Dealer credit ' + pstr(n.note_no), 'NA', 'Pharma', !empty(n.reference) ? n.reference : 'NA', no));
      }
    }
    if (payNo > 0) nextPay = payNo;                                   // where the numbering stopped (the billing saves it in bs_settings; the ERP keeps its own)
  }
  if (hsnBad.length && empty(str('ignore_hsn'))) return { status: 200, html: zohoHsnPage(hsnBad, q) };
  const tag = single ? 'inv' + single : singleMl ? 'ml' + singleMl : fromRaw + '_to_' + toRaw + (F.biz ? '_' + F.biz : '');
  const fname = 'zoho-' + type + '-' + tag, all = [header, ...rows];
  if (asCsv) return { name: fname + '.csv', type: 'text/csv; charset=utf-8', body: Buffer.from('﻿' + csvOf(all), 'utf8'), rows: rows.length, nextPay };
  return { name: fname + '.xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: xlsxBuild(all, type === 'invoices' ? 'Invoices' : 'Payments', widths), rows: rows.length, nextPay };
}
// Zoho rejects an HSN that is blank or not 6 / 8 digits: list the items to correct instead of a file that will fail (?ignore_hsn=1 downloads anyway)
function zohoHsnPage(bad, q) {
  const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));
  const items = new Map();
  for (const b of bad) { const k = b.biz + ':' + b.pid + ':' + b.name; if (!items.has(k)) items.set(k, { ...b, bills: [] }); items.get(k).bills.push(b.inv); }
  const qs = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (typeof v === 'string') qs.set(k, v); qs.set('ignore_hsn', '1');
  const td = 'padding:8px;border-bottom:1px solid #eee;';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Zoho export stopped - wrong HSN</title></head>
<body style="font-family:Segoe UI,Arial,sans-serif;background:#f6f6f4;color:#222;padding:24px;margin:0"><div style="max-width:980px;margin:0 auto;background:#fff;border:1px solid #f0c8c8;border-radius:14px;padding:24px">
<h2 style="color:#c62828;margin:0 0 6px">Zoho file not created: ${items.size} item(s) have a wrong HSN</h2>
<p style="color:#666;margin:0 0 16px">Zoho accepts an HSN of 6 or 8 digits only (numbers). Correct these items in the billing's HSN Check &amp; Fix, then download again.</p>
<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px"><tr style="text-align:left;font-size:12px;text-transform:uppercase;color:#555"><th style="${td}">Business</th><th style="${td}">Product ID</th><th style="${td}">Item</th><th style="${td}">HSN now</th><th style="${td}">Invoices</th></tr>
${[...items.values()].map(it => `<tr><td style="${td}">${it.biz === 'ml' ? 'Moto Lab' : 'Bike Surgeon'}</td><td style="${td}">${e(it.pid)}</td><td style="${td}font-weight:600">${e(it.name)}</td><td style="${td}color:#c62828;font-family:monospace">${it.hsn === '' ? 'blank' : e(it.hsn)}</td><td style="${td}">${e([...new Set(it.bills)].join(', '))}</td></tr>`).join('')}
</table></div><div style="margin-top:20px;display:flex;gap:10px;flex-wrap:wrap"><a href="javascript:history.back()" style="background:#222;color:#fff;padding:10px 18px;border-radius:10px;font-weight:700;text-decoration:none">Back</a>
<a href="?${e(qs.toString())}" style="color:#777;padding:10px 6px;font-size:13px" onclick="return confirm('These rows will fail in Zoho. Download anyway?')">Download anyway</a></div></div></body></html>`;
}
// fputcsv(): a float as number_format(v, 2, '.', ''), TRUE/FALSE as true / false; quotes when a field has , " \ space tab or a line break
function csvOf(rows) {
  const cell = v => {
    v = v instanceof PInt ? String(v.v) : typeof v === 'boolean' ? (v ? 'true' : 'false') : typeof v === 'number' ? nf(v, 2, '.', '') : v == null ? '' : String(v);
    if (!/[,"\\\n\r\t ]/.test(v)) return v;
    let o = '"', esc = false;
    for (const ch of v) { if (ch === '\\') esc = true; else if (!esc && ch === '"') o += '"'; else esc = false; o += ch; }
    return o + '"';
  };
  return rows.map(r => r.map(cell).join(',') + '\n').join('');
}
// bs_xlsx_build(): the same sheet XML as the billing's own Excel writer, zipped
const xlsxCol = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
const xlsxEsc = v => String(v).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const fmt6 = v => { let s = v.toFixed(6).replace(/0+$/, '').replace(/\.$/, ''); return s === '-0' ? '0' : s; };
function xlsxSheet(rows, widths = []) {
  let xml = '';
  rows.forEach((row, ri) => {
    const rn = ri + 1; xml += `<row r="${rn}">`;
    row.forEach((v, ci) => {
      const ref = xlsxCol(ci) + rn, st = ri === 0 ? ' s="1"' : '';
      if (v === null || v === undefined || v === '') { if (ri === 0) xml += `<c r="${ref}"${st}/>`; return; }
      if (typeof v === 'boolean') xml += `<c r="${ref}" t="b"${st}><v>${v ? 1 : 0}</v></c>`;
      else if (v instanceof PInt) xml += `<c r="${ref}"${st}><v>${v.v}</v></c>`;
      else if (typeof v === 'number' && Number.isFinite(v)) xml += `<c r="${ref}"${st}><v>${fmt6(v)}</v></c>`;
      else xml += `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${xlsxEsc(typeof v === 'number' ? (Number.isNaN(v) ? 'NAN' : v > 0 ? 'INF' : '-INF') : v)}</t></is></c>`;
    });
    xml += '</row>';
  });
  const cols = widths.length ? '<cols>' + widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${pstr(fl(w))}" customWidth="1"/>`).join('') + '</cols>' : '';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' + cols + '<sheetData>' + xml + '</sheetData></worksheet>';
}
function xlsxBuild(rows, sheet = 'Sheet1', widths = []) {
  const name = xlsxEsc([...String(sheet).replace(/[\\/?*[\]:]/g, ' ')].slice(0, 31).join(''));
  return zipFiles([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ['xl/worksheets/sheet1.xml', xlsxSheet(rows, widths)],
  ]);
}
// a plain .zip (deflate), enough for an .xlsx
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function zipFiles(files, when = new Date()) {
  const loc = [], cen = []; let off = 0;
  const t = ((when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1)) & 0xFFFF, d = (((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate()) & 0xFFFF;
  for (const [name, content] of files) {
    const nb = Buffer.from(name, 'utf8'), raw = Buffer.from(content, 'utf8'), z = zlib.deflateRawSync(raw), crc = crc32(raw);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(t, 10); h.writeUInt16LE(d, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nb.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(t, 12); c.writeUInt16LE(d, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    loc.push(h, nb, z); cen.push(c, nb); off += 30 + nb.length + z.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...loc, cd, e]);
}

/* ============================== Vendors (vendors.php, vendor-view.php, vendor_bill_process.php get_payments, vendor_zoho_export.php) ============================== */
// Read only: the purchase bills and payments the billing has. Entering bills and payments stays in the billing for now.
const dsum = (rows, f) => { let c = 0n; for (const r of rows) { const v = f(r); if (v != null) c += decUnits(v, 2); } return Number(c) / 100; };   // SUM(DECIMAL) → floatval
const vIs = (v, s) => kNo(v ?? '') === kNo(s);                        // status = 'PENDING' on the vendor tables (0900_ai_ci)
const vOverdue = (b, today) => b.due_date != null && String(b.due_date) !== '' && String(b.due_date) < today && vIs(b.status, 'PENDING');
const ucaCmp = (a, b) => { const x = kNo(a ?? ''), y = kNo(b ?? ''); return x < y ? -1 : x > y ? 1 : 0; };
function vendorsApi(S, q) {
  const bills = S.T.bs.vendor_bills || [], by = new Map();
  for (const b of bills) { const k = iv(b.vendor_id); if (!by.has(k)) by.set(k, []); by.get(k).push(b); }
  const s = ptrim(typeof q.q === 'string' ? q.q : ''), sk = kNo(s);
  const list = (S.T.bs.vendors || []).filter(v => s === '' || [v.name, v.phone, v.gstin].some(x => x != null && kNo(x).includes(sk)))
    .sort((a, b) => ucaCmp(a.status, b.status) || ucaCmp(a.name, b.name)).map(v => {
      const bs = by.get(iv(v.id)) || [], pend = bs.filter(b => vIs(b.status, 'PENDING'));
      const total = dsum(bs, b => b.amount), paid = dsum(bs, b => b.paid_amount), bal = dsum(pend, b => b.bill_balance);
      return { id: iv(v.id), name: v.name ?? '', phone: v.phone ?? '', gstin: v.gstin ?? '', active: v.status === 'ACTIVE', status: v.status ?? '', balance: bal, purchased: total, paid,
        bills: bs.length, pending: pend.length, overdue: bs.filter(b => vOverdue(b, S.today)).length };
    });
  let due = 0; for (const v of list) if (v.active) due += v.balance;
  return { q: s, vendors: list, total_due: due, pending: list.reduce((a, v) => a + v.pending, 0), overdue: list.reduce((a, v) => a + v.overdue, 0), built: S.builtAt || '' };
}
function vendorApi(S, q) {
  const id = iv(q.id || 0), v = (S.T.bs.vendors || []).find(x => iv(x.id) === id);
  if (!id || !v) { const e = new Error('No such vendor.'); e.status = 404; throw e; }
  const today = S.today, bs = (S.T.bs.vendor_bills || []).filter(b => iv(b.vendor_id) === id);
  const items = S.T.bs.vendor_bill_items || [], pays = S.T.bs.vendor_payments || [];
  const ov = bs.filter(b => vOverdue(b, today));
  const stats = { bills: bs.length, amount: dsum(bs, b => b.amount), paid: dsum(bs, b => b.paid_amount), balance: dsum(bs, b => b.bill_balance),
    pending: bs.filter(b => vIs(b.status, 'PENDING')).length, cleared: bs.filter(b => vIs(b.status, 'CLEARED')).length, overdue: ov.length, overdue_amount: dsum(ov, b => b.bill_balance) };
  // overdue first, then by due date (no date first), newest bill first
  const order = [...bs].sort((a, b) => (vOverdue(a, today) ? 0 : 1) - (vOverdue(b, today) ? 0 : 1) || ((a.due_date ?? '') < (b.due_date ?? '') ? -1 : (a.due_date ?? '') > (b.due_date ?? '') ? 1 : 0) || iv(b.id) - iv(a.id));
  const ts = s => strtotime(s) ?? 0;
  const rows = order.map(b => {
    const isOv = !empty(b.due_date) && b.due_date < today && b.status === 'PENDING', amt = fl(b.amount), pa = fl(b.paid_amount), isPt = pa > 0 && b.status === 'PENDING';
    const it = items.filter(x => iv(x.bill_id) === iv(b.id)).sort((x, y) => iv(x.id) - iv(y.id));
    const ps = pays.filter(x => iv(x.bill_id) === iv(b.id)).sort((x, y) => ((y.paid_at ?? '') > (x.paid_at ?? '') ? 1 : (y.paid_at ?? '') < (x.paid_at ?? '') ? -1 : 0));
    return { id: iv(b.id), no: b.invoice_no ?? '', date: b.invoice_date ?? '', due: b.due_date ?? '', st: isOv ? 'overdue' : b.status === 'CLEARED' ? 'cleared' : isPt ? 'partial' : 'pending',
      late: isOv ? Math.floor((ts(today) - ts(b.due_date)) / 86400) : 0, amount: amt, paid: pa, balance: fl(b.bill_balance), pct: amt > 0 ? Math.min(100, rp(pa / amt * 100, 0)) : 0,
      items_n: it.length, cust: b.customer_name ?? '', cust_gstin: b.customer_gstin ?? '', cust_mobile: b.customer_mobile ?? '', pos: b.place_of_supply ?? '',
      rc: !empty(b.reverse_charge) && b.reverse_charge !== 'No' ? b.reverse_charge : '', bill_to: b.bill_to_address ?? '', notes: b.notes ?? '', status: b.status ?? '',
      items: it.slice(0, 50).map(x => ({ part: x.part_number ?? '', name: x.item_name ?? '', desc: x.item_description ?? '', qty: x.qty ?? '', rate: fl(x.unit_price), gst: x.gst_rate ?? '', hsn: x.hsn_code ?? '', total: fl(x.item_total) })),
      pays: ps.map(p => ({ date: dateOf('d M Y', ts(p.paid_at)), method: p.payment_method ?? '', ref: p.reference_note ?? '', amount: fl(p.amount) })) };
  });
  // every payment to this vendor (the Total Paid box)
  const allBills = new Map((S.T.bs.vendor_bills || []).map(b => [iv(b.id), b.invoice_no]));
  const payments = pays.filter(p => iv(p.vendor_id) === id).sort((x, y) => ((y.paid_at ?? '') > (x.paid_at ?? '') ? 1 : (y.paid_at ?? '') < (x.paid_at ?? '') ? -1 : 0))
    .map(p => ({ date: dateOf('d M Y, h:i A', ts(p.paid_at)), invoice_no: allBills.get(iv(p.bill_id)) ?? '—', method: p.payment_method ?? 'CASH', ref: p.reference_note ?? '', notes: p.payment_notes ?? '', paid_by: p.paid_by ?? '', amount: fl(p.amount) }));
  return { vendor: { id, name: v.name ?? '', phone: v.phone ?? '', gstin: v.gstin ?? '', address: v.address ?? '', status: v.status ?? '' }, stats, bills: rows, payments, today, built: S.builtAt || '' };
}
// the Zoho Books bills file of one vendor (all its bills) or one bill: vendor_zoho_export.php, a CSV
const VZ_HEAD = ['Bill Date', 'Bill Number', 'PurchaseOrder', 'Bill Status', 'Source of Supply', 'Destination of Supply', 'GST Treatment', 'GST Identification Number (GSTIN)',
  'Is Inclusive Tax', 'TDS Percentage', 'TDS Amount', 'TDS Section Code', 'TDS Name', 'Vendor Name', 'Due Date', 'Currency Code', 'Exchange Rate',
  'Attachment ID', 'Attachment Preview ID', 'Attachment Name', 'Attachment Type', 'Attachment Size', 'Item Name', 'SKU', 'Item Description', 'Account', 'Usage unit', 'Quantity', 'Rate',
  'Adjustment', 'Item Type', 'Tax Name', 'Tax Percentage', 'Tax Amount', 'Tax Type', 'Item Exemption Code', 'Reverse Charge Tax Name', 'Reverse Charge Tax Rate',
  'Reverse Charge Tax Type', 'Item Total', 'SubTotal', 'Total', 'Balance', 'Vendor Notes', 'Terms & Conditions', 'Payment Terms', 'Payment Terms Label',
  'Is Billable', 'Customer Name', 'Project Name', 'Purchase Order Number', 'Is Discount Before Tax', 'Entity Discount Amount', 'Discount Account',
  'Is Landed Cost', 'Warehouse Name', 'Branch Name', 'CF.Transporte_Name', 'TCS Tax Name', 'TCS Percentage', 'Nature Of Collection', 'TCS Amount', 'HSN/SAC', 'Supply Type', 'ITC Eligibility'];
function vendorZoho(S, q) {
  const vid = iv(q.vendor_id || 0), billId = iv(q.bill_id || 0), all = !empty(q.all);
  const v = (S.T.bs.vendors || []).find(x => iv(x.id) === vid) || null;
  const gstin = v ? v.gstin ?? '' : '', vname = v ? v.name ?? '' : '';
  const bills = all ? (S.T.bs.vendor_bills || []).filter(b => iv(b.vendor_id) === vid).sort((a, b) => ((a.invoice_date ?? '') < (b.invoice_date ?? '') ? -1 : (a.invoice_date ?? '') > (b.invoice_date ?? '') ? 1 : iv(a.id) - iv(b.id)))
    : (S.T.bs.vendor_bills || []).filter(b => iv(b.id) === billId);
  const today = S.today, d = s => dateOf('d/m/Y', strtotime(s) ?? 0), P = x => (typeof x === 'number' ? I(x) : x);
  const out = [VZ_HEAD];
  for (const b of bills) {
    const status = b.status === 'CLEARED' ? 'Paid' : fl(b.paid_amount) > 0 ? 'Partially Paid' : !empty(b.due_date) && b.due_date < today ? 'Overdue' : 'Open';
    let items = (S.T.bs.vendor_bill_items || []).filter(x => iv(x.bill_id) === iv(b.id)).sort((x, y) => iv(x.id) - iv(y.id));
    if (!items.length) items = [{ item_name: 'Goods', item_description: !empty(b.notes) ? b.notes : b.invoice_no, qty: I(1), unit_price: fl(b.amount) / 1.18, gst_rate: I(18), tax_name: 'GST18',
      tax_amount: rp(fl(b.amount) - fl(b.amount) / 1.18, 2), item_total: fl(b.amount), hsn_code: '', account: 'Cost of Goods Sold' }];
    const billDate = !empty(b.invoice_date) ? d(b.invoice_date) : '', due = !empty(b.due_date) ? d(b.due_date) : '';
    const sub = fl(b.amount) / 1.18, total = fl(b.amount), bal = fl(b.bill_balance);
    items.forEach((it, idx) => {
      const val = x => (x instanceof PInt ? x.v : x);
      const rate = fl(val(it.unit_price)), qty = fl(val(it.qty)), gst = fl(val(it.gst_rate));
      const tax = it.tax_name ?? 'GST' + Math.trunc(gst), taxAmt = rp(qty * rate * gst / 100, 2), itemTotal = rp(qty * rate + taxAmt, 2);
      out.push([billDate, b.invoice_no, '', status, 'KA', 'KA', 'business_gst', gstin, 'FALSE', '', '', '', '', vname, due, 'INR', '1', '', '', '', '', '', 'Goods', '',
        it.item_description ?? it.item_name ?? '', it.account ?? 'Cost of Goods Sold', '', qty, rp(rate, 2), '0', 'goods', tax, gst, taxAmt, '', '', '', '', '', itemTotal,
        idx === 0 ? rp(sub, 2) : '', idx === 0 ? rp(total, 2) : '', idx === 0 ? rp(bal, 2) : '', b.notes ?? '', '', '0', 'Due on Receipt', 'FALSE', '', '', '', 'TRUE', '0', '0',
        'FALSE', '', '', '', '', '', '', '', it.hsn_code ?? '', '', '']);
    });
  }
  // fputcsv on PHP values: a float is written as PHP prints it (14 digits), no BOM
  const cell = x => (x instanceof PInt ? String(x.v) : typeof x === 'number' ? pstr(x) : x);
  const body = csvOf(out.map(r => r.map(cell)));
  const fname = ('zoho_bills_' + (all ? vname : 'bill_' + billId) + '_' + today.replace(/-/g, '') + '.csv').replace(/[^a-z0-9_\-.]/gi, '_');
  return { name: fname, type: 'text/csv', body: Buffer.from(body, 'utf8') };
}

/* ============================== Dealers on credit (dealers.php, dealer-view.php, dealer-credit-note.php) ============================== */
// Read only: receiving a payment (a new credit note) and cancelling a note stay in the billing for now.
const hq = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));   // htmlspecialchars, ENT_QUOTES
const DL_GRACE = 2;                                                    // DL_DEFAULT_GRACE
function dealersApi(S) {
  const dealers = dlDealers(S), by = new Map();
  for (const b of dlCreditBills(S, 0)) { if (!by.has(b.dealer_id)) by.set(b.dealer_id, []); by.get(b.dealer_id).push(b); }
  const tot = { out: 0, over: 0, over_d: 0, active: 0, blocked: 0 }, rows = [];
  for (const d of dealers) {
    const st = dlStatus(S, d, by.get(iv(d.id)) || []);
    tot.out += st.outstanding; tot.over += st.overdue; if (st.overdue > 0) tot.over_d++; if (d.status === 'active') tot.active++; if (st.blocked) tot.blocked++;
    rows.push({ id: iv(d.id), shop: d.shop_name ?? '', city: d.city ?? '', owner: d.owner_name ?? '', phone: d.phone ?? '', gstin: d.gstin ?? '', active: d.status === 'active',
      limit: st.limit, limit_left: st.limit_left, outstanding: st.outstanding, open_count: st.open_count, overdue: st.overdue, next_due: st.next_due ? ymdToDmy(st.next_due) : '',
      blocked: st.blocked, s: lowA(`${d.shop_name ?? ''} ${d.owner_name ?? ''} ${d.phone ?? ''} ${d.gstin ?? ''} ${d.city ?? ''}`) });
  }
  rows.sort((a, b) => b.overdue - a.overdue || b.outstanding - a.outstanding);     // usort on [overdue, outstanding], stable
  const from = S.today.slice(0, 8) + '01';
  let rec = 0; for (const n of dlNotesInRange(S, from, S.today)) rec += fl(n.amount);
  return { dealers: rows, totals: { count: dealers.length, active: tot.active, outstanding: tot.out, overdue: tot.over, overdue_dealers: tot.over_d, blocked: tot.blocked, received_month: rec },
    month_from: ymdToDmy(from), grace: DL_GRACE, built: S.builtAt || '' };
}
function dlNoteRow(S, n, al) {
  const ts = strtotime(n.created_at ?? '');
  return { id: iv(n.id), no: n.note_no ?? '', date: ymdToDmy(n.note_date ?? ''), amount: fl(n.amount), mode: dlMode(n.mode ?? ''), reference: n.reference ?? '', remarks: n.remarks ?? '',
    alloc: (al.get(iv(n.id)) || []).map(a => ({ invoice_id: a.invoice_id, invoice_no: a.invoice_no, amount: a.amount })), by: n.created_by_name ?? '', at: dateOf('d-m h:i A', ts === null ? 0 : ts),
    cancelled: iv(n.cancelled) !== 0, cancel_reason: n.cancel_reason ?? '', cancelled_by: n.cancelled_by ?? '' };
}
function dealerApi(S, q) {
  const id = iv(q.id || 0), d = (S.T.bs.dealers || []).find(x => iv(x.id) === id);
  if (!id || !d) { const e = new Error('No such dealer.'); e.status = 404; throw e; }
  const bills = dlCreditBills(S, id), st = dlStatus(S, d, bills);
  const notes = (S.T.bs.dealer_credit_notes || []).filter(n => myNum(n.dealer_id) === id)
    .sort((a, b) => ((a.note_date ?? '') < (b.note_date ?? '') ? 1 : (a.note_date ?? '') > (b.note_date ?? '') ? -1 : 0) || iv(b.id) - iv(a.id));
  const al = dlNoteAllocs(S, notes.map(n => iv(n.id)));
  const sumOf = (L, k) => L.reduce((a, b) => a + b[k], 0);              // array_sum(array_column(...))
  const open = bills.filter(b => b.balance > 0.004);
  return { dealer: { id, shop: d.shop_name ?? '', owner: d.owner_name ?? '', phone: d.phone ?? '', gstin: d.gstin ?? '', city: d.city ?? '', grace: iv(d.grace_days), status: d.status ?? '' },
    st: { outstanding: st.outstanding, open_count: st.open_count, overdue: st.overdue, overdue_count: st.overdue_count, oldest_overdue: st.oldest_overdue ? ymdToDmy(st.oldest_overdue) : '',
      next_due: st.next_due ? ymdToDmy(st.next_due) : '', billed: st.billed, received: st.received, limit: st.limit, limit_left: st.limit_left, blocked: st.blocked, reason: st.reason },
    bills: bills.map(b => ({ id: b.id, no: b.invoice_no, date: b.date, due: ymdToDmy(b.due), net: b.net, paid: b.paid, balance: b.balance, status: b.status, overdue: b.overdue, days_over: b.days_over,
      override_by: b.override_by, kind: b.calc && b.calc.kind === 'service' ? 'service' : 'pharma' })),
    totals: { all: { net: sumOf(bills, 'net'), paid: sumOf(bills, 'paid'), balance: sumOf(bills, 'balance') }, open: { net: sumOf(open, 'net'), paid: sumOf(open, 'paid'), balance: sumOf(open, 'balance') } },
    notes: notes.map(n => dlNoteRow(S, n, al)), today: S.today, built: S.builtAt || '' };
}
// "Rupees Seven Hundred Fifty Only" (bs_amount_in_words: whole rupees, Indian numbering)
function amountWords(amount) {
  let n = Math.floor(fl(amount)); if (n === 0) return 'Rupees Zero Only';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = x => (x < 20 ? ones[x] : tens[Math.trunc(x / 10)] + (x % 10 ? '-' + ones[x % 10] : ''));
  const three = x => { const h = Math.trunc(x / 100), r = x % 100; return ((h ? ones[h] + ' Hundred' : '') + (r ? ' ' + two(r) : '')).trim(); };
  const parts = [], crore = Math.trunc(n / 10000000); n %= 10000000; const lakh = Math.trunc(n / 100000); n %= 100000; const thou = Math.trunc(n / 1000); n %= 1000;
  if (crore) parts.push(three(crore) + ' Crore'); if (lakh) parts.push(two(lakh) + ' Lakh'); if (thou) parts.push(two(thou) + ' Thousand'); if (n) parts.push(three(n));
  return 'Rupees ' + parts.join(' ') + ' Only';
}
const CO_LINES = 'SDRM AUTOMOTIVE PRIVATE LIMITED<br>432 1st Main Rd, PB Road, Davanagere-577006, Karnataka<br>GSTIN 29ABPCS9793M1ZW';
// the credit note / payment receipt (dealer-credit-note.php), an A5 page to print
function creditNoteHtml(S, q) {
  const id = iv(q.id || 0), n = (S.T.bs.dealer_credit_notes || []).find(x => iv(x.id) === id);
  if (!id || !n) return { status: 404, html: '<h3 style="font-family:sans-serif;padding:20px;">Credit note not found</h3>' };
  const dd = (S.T.bs.dealers || []).find(x => iv(x.id) === iv(n.dealer_id));
  const d = dd || { shop_name: 'Dealer', phone: '', gstin: '', address: '', city: '', owner_name: '' };
  const st = dlStatus(S, d), alloc = dlNoteAllocs(S, [id]).get(id) || [], cancelled = iv(n.cancelled) === 1;
  const adr = (String(d.address ?? '') + (!empty(d.city) ? ', ' + d.city : '')).replace(/^[, ]+|[, ]+$/g, '');
  const cts = strtotime(n.cancelled_at ?? '');
  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Credit Note ${hq(n.note_no)}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box;}
body{font-family:Arial,Helvetica,sans-serif;background:#eee;color:#111;font-size:12.5px;}
.page{width:148mm;min-height:200mm;margin:10px auto;background:#fff;padding:12mm 11mm;position:relative;}
@media print{@page{size:A5 portrait;margin:0;} body{background:#fff;} .page{margin:0;width:auto;min-height:auto;} .no-print{display:none !important;}}
.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:8px;}
.brand{font-size:20px;font-weight:800;letter-spacing:.3px;}
.co{font-size:10.5px;color:#444;line-height:1.5;margin-top:2px;}
.title{text-align:center;font-size:15px;font-weight:800;letter-spacing:2px;margin:14px 0 4px;}
.subt{text-align:center;font-size:10.5px;color:#555;margin-bottom:12px;}
.grid{display:flex;justify-content:space-between;gap:12px;}
.kv{width:58%;}
.kv div{display:flex;padding:4px 0;border-bottom:1px dotted #ccc;}
.kv span:first-child{width:42%;color:#555;}
.kv span:last-child{font-weight:700;}
.amt{width:40%;background:#7b1fa2;color:#fff;border-radius:6px;padding:12px;text-align:center;align-self:flex-start;}
.amt .l{font-size:11px;opacity:.85;} .amt .v{font-size:22px;font-weight:800;margin-top:4px;}
.words{font-size:11px;color:#333;margin:8px 0 12px;}
.from{border:1px solid #ddd;border-radius:6px;padding:8px 10px;margin-bottom:12px;line-height:1.55;}
.from b{font-size:13.5px;}
table{width:100%;border-collapse:collapse;font-size:11.5px;}
th{background:#f3e5f5;text-align:left;padding:6px;border-bottom:1px solid #ce93d8;font-size:10.5px;text-transform:uppercase;}
td{padding:6px;border-bottom:1px solid #eee;}
.r{text-align:right;}
.sum{margin-top:10px;display:flex;justify-content:space-between;font-size:12px;font-weight:700;background:#fafafa;padding:8px 10px;border-radius:6px;}
.sign{margin-top:34px;display:flex;justify-content:space-between;font-size:11px;color:#444;}
.sign div{border-top:1px solid #999;padding-top:4px;width:42%;text-align:center;}
.void{position:absolute;top:40%;left:10%;right:10%;text-align:center;font-size:54px;font-weight:900;color:rgba(200,0,0,.18);transform:rotate(-18deg);}
.foot{margin-top:14px;text-align:center;font-size:9.5px;color:#777;}
.btn{position:fixed;bottom:20px;right:20px;padding:10px 22px;background:#7b1fa2;color:#fff;border:none;border-radius:6px;font-size:14px;font-weight:bold;cursor:pointer;}
.back{position:fixed;bottom:20px;left:20px;padding:10px 18px;background:#333;color:#fff;border-radius:6px;font-size:13px;text-decoration:none;}
</style>
</head>
<body>
<div class="page">
    ${cancelled ? '<div class="void">CANCELLED</div>' : ''}
    <div class="top">
        <div>
            <div class="brand">BikeSurgeon</div>
            <div class="co">${CO_LINES}</div>
        </div>
        <div style="text-align:right;font-size:11px;color:#444;line-height:1.6;">
            <div style="font-size:14px;font-weight:800;color:#7b1fa2;">${hq(n.note_no)}</div>
            <div>Date: <b>${hq(ymdToDmy(n.note_date ?? ''))}</b></div>
        </div>
    </div>
    <div class="title">CREDIT NOTE — PAYMENT RECEIPT</div>
    <div class="subt">Payment received against dealer credit bills</div>
    <div class="grid">
        <div class="kv">
            <div><span>Payment Date</span><span>${hq(ymdToDmy(n.note_date ?? ''))}</span></div>
            <div><span>Payment Mode</span><span>${hq(dlMode(n.mode ?? ''))}</span></div>
            <div><span>Reference No.</span><span>${hq(!empty(n.reference) ? n.reference : 'NA')}</span></div>
            <div><span>Sales Vertical</span><span>Pharma (Wholesale)</span></div>
            <div><span>Received by</span><span>${hq(!empty(n.created_by_name) ? n.created_by_name : '—')}</span></div>
        </div>
        <div class="amt"><div class="l">Amount Received</div><div class="v">${money(fl(n.amount))}</div></div>
    </div>
    <div class="words">Amount in words: <b>${hq(amountWords(n.amount))}</b></div>
    <div class="from">
        <div style="font-size:10.5px;color:#777;">Received From</div>
        <b>${hq(d.shop_name)}</b>${!empty(d.owner_name) ? ' — ' + hq(d.owner_name) : ''}<br>
        ${hq(adr)}${!empty(d.address) || !empty(d.city) ? '<br>' : ''}
        Phone ${hq(d.phone)}${!empty(d.gstin) ? ' · GSTIN ' + hq(d.gstin) : ''}
    </div>
    <table>
        <thead><tr><th>Invoice No.</th><th>Invoice Date</th><th class="r">Invoice Amount</th><th class="r">Payment Applied</th><th class="r">Balance Due</th></tr></thead>
        <tbody>
${alloc.map(a => `        <tr><td><b>${hq(a.invoice_no)}</b></td><td>${hq(a.invoice_date)}</td><td class="r">${money(a.invoice_amount)}</td>
            <td class="r"><b>${money(a.amount)}</b></td><td class="r">${money(a.balance_after)}</td></tr>`).join('\n')}
        </tbody>
    </table>
    <div class="sum"><span>Total applied</span><span>${money(alloc.reduce((s, a) => s + a.amount, 0))}</span></div>
    <div class="sum" style="background:#f3e5f5;"><span>Dealer's outstanding today</span><span>${money(st.outstanding)}</span></div>
    ${!empty(n.remarks) ? `<div style="margin-top:8px;font-size:11px;color:#444;">Remarks: ${hq(n.remarks)}</div>` : ''}
    ${cancelled ? `<div style="margin-top:8px;font-size:11px;color:#c62828;font-weight:700;">Cancelled by ${hq(n.cancelled_by)} on ${hq(dateOf('d-m-Y', cts === null ? 0 : cts))} — ${hq(n.cancel_reason)}</div>` : ''}
    <div class="sign"><div>Dealer's signature</div><div>Authorised signatory<br>for SDRM Automotive Pvt Ltd</div></div>
    <div class="foot">This is a receipt for money received against credit bills. Thank you for your business!</div>
</div>
<a class="back no-print" href="/#dealer-${iv(n.dealer_id)}">← Dealer ledger</a>
<button class="btn no-print" onclick="window.print()">🖨️ Print</button>
</body>
</html>`;
  return { status: 200, html };
}

// a dealer's statement to print (the billing prints its ledger page): where he stands, his credit bills and his credit notes
function dealerStatementHtml(S, q) {
  let A; try { A = dealerApi(S, q); } catch (e) { return { status: 404, html: '<h3 style="font-family:sans-serif;padding:20px;">Dealer not found</h3>' }; }
  const d = A.dealer, s = A.st, all = !empty(q.all), list = all ? A.bills : A.bills.filter(b => b.balance > 0.004), t = all ? A.totals.all : A.totals.open;
  const badge = d.status !== 'active' ? 'INACTIVE — no new credit' : s.blocked ? 'NEW CREDIT BLOCKED' : 'CREDIT ALLOWED';
  const st = b => (b.status === 'cleared' ? 'CLEARED' : b.overdue ? `OVERDUE ${b.days_over}d` : b.status === 'part paid' ? 'PART PAID' : 'DUE');
  const box = (l, v, sub) => `<div class="c"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${sub}</div></div>`;
  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Statement ${hq(d.shop)}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box;}
body{font-family:Arial,Helvetica,sans-serif;background:#eee;color:#111;font-size:12px;}
.page{width:210mm;min-height:280mm;margin:10px auto;background:#fff;padding:12mm;}
@media print{@page{size:A4 portrait;margin:8mm;} body{background:#fff;} .page{margin:0;width:auto;min-height:auto;padding:0;} .no-print{display:none !important;}}
.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:8px;}
.brand{font-size:20px;font-weight:800;} .co{font-size:10.5px;color:#444;line-height:1.5;margin-top:2px;}
h2{font-size:14px;letter-spacing:1.5px;margin:0 0 4px;} h3{font-size:12.5px;margin:16px 0 6px;}
.who{display:flex;justify-content:space-between;gap:16px;margin:12px 0;border:1px solid #ddd;border-radius:6px;padding:10px 12px;line-height:1.6;}
.who b{font-size:14px;} .bdg{display:inline-block;padding:3px 10px;border-radius:12px;font-weight:800;font-size:11px;border:1px solid #111;}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;}
.c{border:1px solid #ddd;border-radius:6px;padding:8px 10px;} .c .l{font-size:10px;color:#666;text-transform:uppercase;} .c .v{font-size:15px;font-weight:800;margin-top:2px;} .c .s{font-size:10px;color:#666;margin-top:2px;}
table{width:100%;border-collapse:collapse;font-size:11px;} th{background:#f5f5f5;text-align:left;padding:6px;border-bottom:1px solid #999;font-size:10px;text-transform:uppercase;}
td{padding:6px;border-bottom:1px solid #eee;vertical-align:top;} .r{text-align:right;} tfoot td{font-weight:800;border-top:1px solid #999;}
.x{color:#999;text-decoration:line-through;} .foot{margin-top:14px;text-align:center;font-size:9.5px;color:#777;}
.btn{position:fixed;bottom:20px;right:20px;padding:10px 22px;background:#111;color:#fff;border:none;border-radius:6px;font-size:14px;font-weight:bold;cursor:pointer;}
.back{position:fixed;bottom:20px;left:20px;padding:10px 18px;background:#333;color:#fff;border-radius:6px;font-size:13px;text-decoration:none;}
</style>
</head>
<body>
<div class="page">
  <div class="top">
    <div><div class="brand">BikeSurgeon</div><div class="co">${CO_LINES}</div></div>
    <div style="text-align:right;"><h2>DEALER STATEMENT</h2><div style="font-size:11px;color:#444;">As on <b>${hq(ymdToDmy(A.today))}</b> · ${all ? 'all credit bills' : 'unpaid credit bills'}</div></div>
  </div>
  <div class="who">
    <div><b>${hq(d.shop)}</b>${d.owner ? ' — ' + hq(d.owner) : ''}<br>Phone ${hq(d.phone)}${d.gstin ? ' · GSTIN ' + hq(d.gstin) : ''}${d.city ? ' · ' + hq(d.city) : ''}<br>Pay by: month end + ${d.grace} day(s) · Credit limit: ${s.limit !== null ? money(s.limit) : 'no limit'}</div>
    <div style="text-align:right;"><span class="bdg">${badge}</span>${s.blocked && d.status === 'active' ? `<div style="font-size:10.5px;color:#444;margin-top:4px;max-width:260px;">${hq(s.reason)}</div>` : ''}</div>
  </div>
  <div class="cards">${box('Outstanding', money(s.outstanding), `${s.open_count} unpaid bill(s)`)}${box('Overdue', money(s.overdue), s.overdue_count ? `${s.overdue_count} bill(s) · due ${hq(s.oldest_overdue)}` : 'nothing overdue')}${box('Next due', s.next_due ? hq(s.next_due) : '—', 'for bills not yet due')}${box('Total billed on credit', money(s.billed), `received ${money(s.received)}`)}${s.limit !== null ? box('Limit left', money(Math.max(0, s.limit_left)), `of ${money(s.limit)}`) : ''}</div>
  <h3>Credit bills ${all ? '(all)' : '(unpaid)'}</h3>
  <table><thead><tr><th>Invoice</th><th>Bill date</th><th>Pay by</th><th class="r">Bill amount</th><th class="r">Received</th><th class="r">Balance</th><th>Status</th></tr></thead>
  <tbody>${list.map(b => `<tr><td><b>${hq(b.no)}</b></td><td>${hq(b.date)}</td><td>${hq(b.due)}</td><td class="r">${money(b.net)}</td><td class="r">${money(b.paid)}</td><td class="r"><b>${money(b.balance)}</b></td><td>${st(b)}</td></tr>`).join('') || `<tr><td colspan="7" style="text-align:center;color:#777;padding:14px;">${all ? 'No credit bills yet.' : 'Nothing outstanding.'}</td></tr>`}</tbody>
  ${list.length ? `<tfoot><tr><td colspan="3">Total</td><td class="r">${money(t.net)}</td><td class="r">${money(t.paid)}</td><td class="r">${money(t.balance)}</td><td></td></tr></tfoot>` : ''}</table>
  <h3>Credit notes — payments received</h3>
  <table><thead><tr><th>Credit note</th><th>Date</th><th class="r">Amount</th><th>Mode</th><th>Reference</th><th>Applied to</th></tr></thead>
  <tbody>${A.notes.map(n => `<tr${n.cancelled ? ' class="x"' : ''}><td><b>${hq(n.no)}</b>${n.cancelled ? ' (cancelled)' : ''}</td><td>${hq(n.date)}</td><td class="r">${money(n.amount)}</td><td>${hq(n.mode)}</td><td>${hq(n.reference || '—')}</td><td>${n.alloc.map(a => `${hq(a.invoice_no)} · ${money(a.amount)}`).join('<br>')}</td></tr>`).join('') || '<tr><td colspan="6" style="text-align:center;color:#777;padding:14px;">No payments received yet.</td></tr>'}</tbody></table>
  <div class="foot">Bills of a month are due by month end + the grace days. Cancelled credit notes are struck through and not counted.</div>
</div>
<a class="back no-print" href="/#dealer-${d.id}">← Dealer ledger</a>
<button class="btn no-print" onclick="window.print()">🖨️ Print</button>
</body>
</html>`;
  return { status: 200, html };
}

/* ============================== Profit & loss = the billing's Business report (includes/bs-business-report.php, business-report.php) ============================== */
// Sales by business, cost of the parts at the inventory purchase price, profit and margin, purchase (sold + in stock), stock and
// outstanding, exactly like the billing's Business report, plus its Excel. All money is added in whole paise, as there.
const brP = v => { v = fl(v); const r = v < 0 ? -Math.floor(-v * 100 + 0.5) : Math.floor(v * 100 + 0.5); return r === 0 ? 0 : r; };   // br_p: rupees → paise
const brR = p => rp(p / 100, 2);                                                                                                  // br_r: paise → rupees
const hEven = x => { const i = Math.trunc(x), f = Math.abs(x - i); return f > 0.5 || (f === 0.5 && i % 2 !== 0) ? i + (i < 0 || Object.is(i, -0) ? -1 : 1) : i; };   // PHP_ROUND_HALF_EVEN
const brYmd = dmy => { const t = pdmy(ptrim(dmy)); return t ? ymdOf(t) : ''; };                                                    // br_dmy_to_ymd
const brDmy = ymd => { const t = pymd(ptrim(ymd).slice(0, 10)); return t ? dmyOf(t) : String(ymd ?? ''); };          // br_ymd_to_dmy
const brDays = (a, b) => { const x = pymd(a), y = pymd(b); return x && y ? dayNo(y) - dayNo(x) : null; };                            // br_days
const noComma = v => String(v ?? '').replace(/,/g, '');                                                                          // REPLACE(COALESCE(x,''),',','')
const brBrand = v => { const b = upA(ptrim(v ?? '').replace(/[\t\n\x0B\f\r ]+/g, ' ')); return empty(b) ? '(No brand)' : b; };     // "Hero" and "HERO" = one brand
const BR_NI = '(Not in inventory)', E7 = 10n ** 7n, E4 = 10n ** 4n;
const sHas = (S, w, t, c) => { const m = S.cols && S.cols[w] && S.cols[w].get ? S.cols[w].get(t) : null; if (m) return m.includes(c); const r = ((S.T[w] || {})[t] || [])[0]; return !!r && c in r; };
const memo = (S, k, f) => { if (!S.memo.has(k)) S.memo.set(k, f()); return S.memo.get(k); };
const bySort = list => list.sort((a, b) => acmp([b.total, a.name], [a.total, b.name]));                                         // [total desc, name]
function rdPartsLabour(c) {                                                                                                     // bs_rd_parts_labour
  const cpP = c.coupon_discount > 0 && c.coupon_apply_to === 'parts' ? c.coupon_discount : 0, cpL = c.coupon_discount > 0 && c.coupon_apply_to !== 'parts' ? c.coupon_discount : 0;
  let parts = c.parts_sum.total - cpP - c.special_discount - c.wallet_used, lab = c.labour_sum.total - cpL;
  if (parts < 0) { lab += parts; parts = 0; }
  if (lab < 0) { parts += lab; lab = 0; }
  parts = Math.max(0, parts + c.round_off);
  if (Math.abs(parts + lab - c.net_payable) >= 0.01) parts = Math.max(0, rp(c.net_payable - lab, 2));
  return [rp(parts, 2), rp(lab, 2)];
}
function brCost(S) {                                                                                                            // product id → [cost (rupees, commas taken out), part no, name, brand]
  return memo(S, 'br:cost', () => { const m = new Map(); for (const p of S.T.bs.cms_products || []) m.set(iv(p.id), [fl(noComma(p.net_cost_price)), String(p.serial_no ?? ''), String(p.name ?? ''), String(p.brand ?? '')]); return m; });
}
const NOCOST = [0, '', '', ''];
function brSales(S, from, to) {                                                                                                 // br_sales
  return memo(S, `br:s:${from}:${to}`, () => {
    const biz0 = () => ({ bills: 0, net: 0, parts: 0, labour: 0, cost: 0, cash: 0, upi: 0, card: 0, free: 0 });
    const O = { paid: { pharma: biz0(), service: biz0() }, credit: { pharma: biz0(), service: biz0() }, items: [], labour: [], adj: { special: 0, coupon: 0, wallet: 0, other: 0 },
      lines_total: 0, labour_total: 0, net_total: 0, cost_total: 0, pending_in_period: { bills: 0, net: 0 }, no_cost_qty: 0, bills: [], key: from + ':' + to };
    const cost = brCost(S), items = new Map(), labour = new Map();
    for (const id of inRange(S.bsDay, from, to).reverse()) {                                                                    // ORDER BY id
      const c = S.bs.get(id); if (!c) continue;
      if (!c.paid && !c.credit) { if (c.net_payable > 0) { O.pending_in_period.bills++; O.pending_in_period.net += brP(c.net_payable); } continue; }
      const biz = c.kind === 'service' ? 'service' : 'pharma', B = O[c.paid ? 'paid' : 'credit'][biz], net = brP(c.net_payable), pp = brP(rdPartsLabour(c)[0]);
      B.bills++; B.net += net; B.parts += pp; B.labour += net - pp;
      if (c.paid) { B.cash += brP(c.collected.cash); B.upi += brP(c.collected.upi); B.card += brP(c.collected.card); }
      if (c.net_payable <= 0) B.free++;
      // cost the dashboard way, per bill ROUND(SUM(cost x qty), 2): each line to the paisa, the paise left over on the bill's biggest line
      let billCost = 0, lines = 0, lab = 0, rawBill = 0; const keys = [];
      for (const l of c.parts) {
        const pid = l.product_id, k = pid > 0 ? 'p' + pid : 'n' + upA(ptrim(l.name)), cp = pid > 0 ? cost.get(pid) || NOCOST : NOCOST;
        const unit = pid > 0 ? cp[0] : 0, raw = unit * l.qty, lc = brP(raw); rawBill += raw;
        if (unit <= 0) O.no_cost_qty += l.qty;
        let it = items.get(k);
        if (!it) { it = { pid, part: pid > 0 && cp[1] !== '' ? cp[1] : l.part_no, name: l.name, brand: pid > 0 ? cp[3] : '', qty: 0, bills: 0, total: 0, cost: 0, last: 0 }; items.set(k, it); }
        it.qty += l.qty; it.total += brP(l.total); it.cost += lc;
        if (it.last !== id) { it.bills++; it.last = id; }
        keys.push([k, lc]); billCost += lc; lines += brP(l.total);
      }
      const want = Math.trunc(rpm(rawBill * 100, 0, hEven)) || 0;                                                               // MariaDB ROUND() on a DOUBLE
      if (want !== billCost && keys.length) { keys.sort((a, b) => b[1] - a[1]); items.get(keys[0][0]).cost += want - billCost; billCost = want; }
      for (const l of c.labour) {
        const k = upA(ptrim(l.name)) + (l.free ? ' (FREE)' : '');
        let x = labour.get(k); if (!x) { x = { name: l.name + (l.free ? ' (Free service)' : ''), count: 0, total: 0 }; labour.set(k, x); }
        x.count++; x.total += brP(l.price); lab += brP(l.price);
      }
      B.cost += billCost;
      const cn = ptrim(c.invoice.customer_name ?? '');
      O.bills.push({ id, no: c.invoice_no, date: brYmd(c.date_dmy), biz: biz === 'service' ? 'Service' : 'Pharma', customer: empty(cn) ? (biz === 'service' ? 'Customer' : 'Walk-in') : cn,
        vehicle: upA(c.job_card ? c.job_card.vehicle_number ?? '' : ''), net, cost: billCost,
        mode: !c.paid ? 'Dealer credit' : c.net_payable <= 0 ? 'Free' : c.payment_method === 'split' ? 'Split' : upA(bsPayBucket(c.payment_method)) });
      O.lines_total += lines; O.labour_total += lab; O.net_total += net; O.cost_total += billCost;
      const sp = brP(c.special_discount), cpn = brP(c.coupon_discount), wl = brP(c.wallet_used);
      O.adj.special += sp; O.adj.coupon += cpn; O.adj.wallet += wl; O.adj.other += net - (lines + lab - sp - cpn - wl);
    }
    O.bills.sort((a, b) => acmp([a.date, a.id], [b.date, b.id]));
    O.items = bySort([...items.values()].map(({ last, ...it }) => it)); O.labour = bySort([...labour.values()]);
    return O;
  });
}
function brReceivable(S) {                                                                                                      // br_receivable (as on today)
  return memo(S, 'br:r', () => {
    const R = { bills: [], total: 0, advance: 0, net: 0, age: { '0-7': [0, 0], '8-30': [0, 0], '31-90': [0, 0], '90+': [0, 0] } };
    const ids = (S.T.bs.invoice || []).filter(v => !['paid', 'credit'].includes(kPad(upA(v.payment_status ?? '')))).map(v => iv(v.id)).sort((a, b) => a - b);
    for (const id of ids) {
      const c = S.bs.get(id); if (!c || c.net_payable <= 0) continue;                                                        // ₹0 / empty drafts are not money due
      const bal = brP(c.balance_due), ymd = brYmd(c.date_dmy), days = ymd ? brDays(ymd, S.today) : null;
      const bk = days === null || days > 90 ? '90+' : days > 30 ? '31-90' : days > 7 ? '8-30' : '0-7', inv = c.invoice, cn = ptrim(inv.customer_name ?? '');
      R.bills.push({ id, bill_no: c.invoice_no, date: ymd, days, biz: c.kind === 'service' ? 'Service' : 'Pharma', customer: empty(cn) ? '-' : cn, phone: String(inv.customer_phone ?? ''),
        vehicle: upA(c.job_card ? c.job_card.vehicle_number ?? '' : ''), net: brP(c.net_payable), advance: brP(c.advance), balance: bal, staff: String(inv.created_by_name ?? '') });
      R.total += bal; R.advance += brP(c.advance); R.net += brP(c.net_payable); R.age[bk][0]++; R.age[bk][1] += bal;
    }
    R.bills.sort((a, b) => acmp([b.days ?? 99999, a.id], [a.days ?? 99999, b.id]));
    return R;
  });
}
function brDealerCredit(S) {                                                                                                    // br_dealer_credit
  return memo(S, 'br:d', () => {
    const D = { available: false, dealers: [], total: 0, overdue: 0, bills: 0 };
    if (!sHas(S, 'bs', 'invoice', 'dealer_id')) return D;
    D.available = true;
    const dl = new Map(dlDealers(S).map(d => [iv(d.id), d])), by = new Map();
    for (const b of dlCreditBills(S, 0, true)) {
      const did = b.dealer_id, d = dl.get(did) || {}, bp = brP(b.balance);
      let x = by.get(did); if (!x) { x = { shop: d.shop_name ?? 'Dealer #' + did, phone: d.phone ?? '', bills: 0, balance: 0, overdue: 0, oldest: b.date }; by.set(did, x); }
      x.bills++; x.balance += bp; if (b.overdue) x.overdue += bp;
      D.total += bp; if (b.overdue) D.overdue += bp; D.bills++;
    }
    D.dealers = [...by.values()].sort((a, b) => b.balance - a.balance);
    return D;
  });
}
// stock and prices are text: read as exact decimals ("1,650.01" → 1650.01); value of an item = ROUND(stock x price, 2), in paise
const brSq = p => decUnits(noComma(p.stock), 3), brCv = (sq, priceU) => Number(divRound(sq * priceU, E7));
function brStock(S) {                                                                                                           // br_stock_summary (totals)
  return memo(S, 'br:t', () => {
    const T = { products: 0, in_stock: 0, qty: 0, cost: 0, mrp: 0, no_cost: 0, negative: 0, out: 0, comma_cost: 0 }; let q = 0n;
    for (const p of S.T.bs.cms_products || []) {
      const sq = brSq(p), cp = decUnits(noComma(p.net_cost_price), 6);
      T.products++; if (String(p.net_cost_price ?? '').includes(',')) T.comma_cost++;
      if (sq > 0n) { T.in_stock++; q += sq; T.cost += brCv(sq, cp); T.mrp += brCv(sq, decUnits(noComma(p.gross_selling_price), 6)); if (cp <= 0n) T.no_cost++; }
      else if (sq < 0n) T.negative++; else T.out++;
    }
    T.qty = Number(q) / 1000;
    return T;
  });
}
function brPurchaseInventory(S, SA) {                                                                                           // br_purchase_inventory
  return memo(S, 'br:pi:' + SA.key, () => {
    const sold = new Map(), extra = [];
    for (const it of SA.items) { if (it.pid > 0) sold.set(it.pid, [it.qty, it.cost, it.total]); else extra.push(it); }
    const rows = [];
    for (const r of [...(S.T.bs.cms_products || [])].sort((a, b) => iv(a.id) - iv(b.id))) {
      const id = iv(r.id), sqU = brSq(r), st = Number(sqU) / 1000, cpU = decUnits(noComma(r.net_cost_price), 6);
      const [sq, sc, ss] = sold.get(id) || [0, 0, 0]; sold.delete(id);
      const inq = st > 0 ? st : 0, inv = st > 0 ? brCv(sqU, cpU) : 0;
      if (inq <= 0 && sq <= 0) continue;
      rows.push({ id, part: String(r.serial_no ?? ''), name: String(r.name ?? ''), brand: brBrand(r.brand), rack: String(r.rack ?? ''), cp: Number(divRound(cpU, E4)),
        mrp: Number(divRound(decUnits(noComma(r.gross_selling_price), 6), E4)), sold_qty: sq, sold_val: sc, sold_sales: ss, stock_qty: inq, stock_val: inv, qty: sq + inq, val: sc + inv, neg: st < 0 ? st : 0 });
    }
    for (const pid of sold.keys()) { const it = SA.items.find(x => x.pid === pid); if (it) extra.push(it); }   // sold, but the product is no longer in inventory
    for (const it of extra) rows.push({ id: it.pid || '', part: it.part, name: it.name, brand: BR_NI, rack: '', cp: 0, mrp: 0, sold_qty: it.qty, sold_val: it.cost, sold_sales: it.total,
      stock_qty: 0, stock_val: 0, qty: it.qty, val: it.cost, neg: 0 });
    rows.sort((a, b) => acmp([a.brand === BR_NI, upA(a.brand), upA(a.name), a.id], [b.brand === BR_NI, upA(b.brand), upA(b.name), b.id]));
    return { rows, ...brBrands(rows, r => r.cp <= 0) };
  });
}
function brBrands(rows, noPrice) {
  const tot = { items: 0, qty: 0, val: 0, sold_qty: 0, sold_val: 0, stock_qty: 0, stock_val: 0, no_price: 0, no_price_qty: 0 }, by = new Map();
  for (const r of rows) {
    let x = by.get(r.brand); if (!x) { x = { brand: r.brand, items: 0, qty: 0, val: 0, sold_qty: 0, sold_val: 0, stock_qty: 0, stock_val: 0, no_price: 0 }; by.set(r.brand, x); }
    for (const k of ['qty', 'val', 'sold_qty', 'sold_val', 'stock_qty', 'stock_val']) { x[k] += r[k]; tot[k] += r[k]; }
    x.items++; tot.items++; if (noPrice(r)) { x.no_price++; tot.no_price++; tot.no_price_qty += r.qty; }
  }
  return { brands: [...by.values()].sort((a, b) => acmp([b.val, a.brand], [a.val, b.brand])), tot };
}
const mlFirst = S => { let f = null; for (const v of (S.T.ml || {}).invoice || []) { const d = strToDate(v.date); if (d !== null && (f === null || d < f)) f = d; } return f; };   // MIN(STR_TO_DATE(date))
function brMotolab(S, from, to) {                                                                                               // br_motolab
  return memo(S, `br:ml:${from}:${to}`, () => {
    const O = { ok: false, err: '', bills: [], items: [], labour: [], labour_total: 0, sales: { bills: 0, net: 0, cost: 0, no_cost_lines: 0 }, first: '',
      purchase: { rows: [], brands: [], tot: { items: 0, qty: 0, val: 0, sold_qty: 0, sold_val: 0, stock_qty: 0, stock_val: 0, no_price: 0 } }, pending: { bills: [], total: 0 } };
    if (!S.mlOk) { O.err = S.mlError || 'The Moto Lab database could not be read.'; return O; }
    const today = S.today, first = mlFirst(S) || today; O.first = first;
    const allIds = inRange(S.mlDay, first < from ? first : from, today > to ? today : to).reverse(), inPeriod = new Set(inRange(S.mlDay, from, to));
    const sold = new Map(), items = new Map(), labour = new Map();
    for (const id of allIds) {
      const c = S.ml.get(id); if (!c) continue;
      const net = brP(c.net_payable), inv = c.invoice;
      if (!c.paid) {
        if (net > 0) { const cn = ptrim(inv.customer_name ?? ''); O.pending.bills.push({ bill_no: c.invoice_no, date: brYmd(c.date_dmy), biz: 'Moto Lab', customer: empty(cn) ? '-' : cn,
          phone: String(inv.customer_phone ?? ''), vehicle: '', net, advance: 0, balance: net }); O.pending.total += net; }
        continue;
      }
      const inP = inPeriod.has(id);
      for (const l of c.parts) {
        const lc = brP(l.cost != null ? l.cost : l.total), k = l.product_id > 0 ? 'p' + l.product_id : 'n' + upA(ptrim(String(l.name ?? '')));
        let s = sold.get(k); if (!s) { s = { pid: l.product_id, part: l.part_no, name: l.name, qty: 0, cost: 0 }; sold.set(k, s); }
        s.qty += l.qty; s.cost += lc;
        if (inP) {
          let it = items.get(k); if (!it) { it = { pid: l.product_id, part: l.part_no, name: l.name, brand: '', qty: 0, bills: 0, total: 0, cost: 0, last: 0 }; items.set(k, it); }
          it.qty += l.qty; it.total += brP(l.total); it.cost += lc;
          if (it.last !== id) { it.bills++; it.last = id; }
        }
      }
      if (!inP) continue;
      const mc = brP(c.cost);                                                                                                   // bill cost exactly as the Moto Lab panel
      for (const l of c.labour) {
        const k = upA(ptrim(String(l.name ?? '')));
        let x = labour.get(k); if (!x) { x = { name: l.name, count: 0, total: 0 }; labour.set(k, x); }
        x.count++; x.total += brP(l.price); O.labour_total += brP(l.price);
      }
      const cn = ptrim(inv.customer_name ?? ''), m = c.payment_method === 'split' ? 'Split' : upA(mlPayBucket(c.payment_method));
      O.bills.push({ id, no: c.invoice_no, date: brYmd(c.date_dmy), biz: 'Moto Lab', customer: empty(cn) ? 'Walk-in' : cn, vehicle: '', mode: net <= 0 ? 'Free' : m, net, cost: mc });
      O.sales.bills++; O.sales.net += net; O.sales.cost += mc; O.sales.no_cost_lines += c.cost_missing || 0;
    }
    const brandOf = new Map(((S.T.ml || {}).cms_products || []).map(p => [iv(p.id), p.brand]));
    O.items = bySort([...items.values()].map(({ last, ...it }) => ({ ...it, brand: it.pid > 0 ? brandOf.get(it.pid) ?? '' : '' })));
    O.labour = bySort([...labour.values()]);
    // purchase: sold + stock today at purchase price (a product without a purchase price at its bill price, the same "no profit" rule)
    const hasPP = sHas(S, 'ml', 'cms_products', 'purchase_price'), rows = [];
    for (const r of [...((S.T.ml || {}).cms_products || [])].sort((a, b) => iv(a.id) - iv(b.id))) {
      const id = iv(r.id), sqU = brSq(r), st = Number(sqU) / 1000, pv = hasPP ? r.purchase_price : null;
      const ppU = pv != null && myNum(pv) !== 0 ? decUnits(pv, 6) : decUnits(noComma(r.net_cost_price), 6);                     // COALESCE(NULLIF(purchase_price, 0), price)
      const s = sold.get('p' + id); sold.delete('p' + id);
      const inq = st > 0 ? st : 0, inv = st > 0 ? brCv(sqU, ppU) : 0;
      if (inq <= 0 && !s) continue;
      rows.push({ id, part: String(r.serial_no ?? ''), name: String(r.name ?? ''), brand: brBrand(r.brand), cp: Number(divRound(ppU, E4)), nop: !hasPP || pv == null || myNum(pv) <= 0 ? 1 : 0,
        sold_qty: s ? s.qty : 0, sold_val: s ? s.cost : 0, stock_qty: inq, stock_val: inv, qty: (s ? s.qty : 0) + inq, val: (s ? s.cost : 0) + inv });
    }
    for (const s of sold.values()) rows.push({ id: s.pid || '', part: s.part, name: s.name, brand: BR_NI, cp: 0, nop: 1, sold_qty: s.qty, sold_val: s.cost, stock_qty: 0, stock_val: 0, qty: s.qty, val: s.cost });
    rows.sort((a, b) => acmp([a.brand === BR_NI, a.brand, upA(a.name), a.id], [b.brand === BR_NI, b.brand, upA(b.name), b.id]));
    const { brands, tot } = brBrands(rows, r => r.nop); delete tot.no_price_qty;
    O.purchase = { rows, brands, tot };
    O.bills.sort((a, b) => acmp([a.date, a.id], [b.date, b.id]));
    O.pending.bills.sort((a, b) => acmp([a.date, a.bill_no], [b.date, b.bill_no]));
    O.ok = true;
    return O;
  });
}
const bsFirst = S => { let f = null; for (const [, d] of S.bsDay) if (d !== null && (f === null || d < f)) f = d; return f || S.today; };   // br_first_date
const brFirstAll = S => { const f = bsFirst(S), m = S.mlOk ? mlFirst(S) : null; return m && m < f ? m : f; };                      // br_first_all
function brCollect(S, from, to) {                                                                                               // br_collect
  const today = S.today, first = bsFirst(S), SS = brSales(S, from, to);
  const SA = from <= first && to >= today ? SS : brSales(S, first, today);
  const PI = brPurchaseInventory(S, SA), R = brReceivable(S), D = brDealerCredit(S), T = brStock(S), ML = brMotolab(S, from, to);
  const sum = (g, k) => SS[g].pharma[k] + SS[g].service[k];
  const K = { paid_sales: sum('paid', 'net'), paid_bills: sum('paid', 'bills'), credit_sales: sum('credit', 'net'), credit_bills: sum('credit', 'bills'),
    cash: sum('paid', 'cash'), upi: sum('paid', 'upi'), card: sum('paid', 'card') };
  K.total_sales = K.paid_sales + K.credit_sales; K.total_bills = K.paid_bills + K.credit_bills;
  K.cost = SS.cost_total; K.profit = K.total_sales - K.cost; K.purchase = PI.tot.val; K.receivable = R.total + D.total;
  K.ml_sales = ML.sales.net; K.ml_bills = ML.sales.bills; K.ml_profit = ML.sales.net - ML.sales.cost;
  K.ml_purchase = ML.purchase.tot.val; K.ml_stock = ML.purchase.tot.stock_val; K.ml_outstanding = ML.pending.total;
  K.all_sales = K.total_sales + K.ml_sales; K.all_bills = K.total_bills + K.ml_bills; K.all_profit = K.profit + K.ml_profit;
  K.all_purchase = K.purchase + K.ml_purchase; K.all_stock = PI.tot.stock_val + K.ml_stock; K.all_outstanding = K.receivable + K.ml_outstanding;
  const mf = ML.first || first;
  return { from, to, today, first: mf < first ? mf : first, bs_first: first, generated: phpStamp(C.stamp(C.now()), 'd-m-Y h:i A'), ml: ML,
    sales: SS, sales_all: SA, purchase: PI, receivable: R, dealer: D, stock: T, k: K };
}
// data to correct (not in the billing's report): bill lines sold below their purchase price, products whose purchase price is above the MRP
function brChecks(S, from, to) {
  return memo(S, `br:chk:${from}:${to}`, () => {
    const cost = brCost(S), lines = [], same = new Set(); let loss = 0, sameLines = 0, sameSales = 0, sameStock = 0, above = 0; const odd = [];
    for (const p of S.T.bs.cms_products || []) {
      const cp = fl(noComma(p.net_cost_price)), mrp = fl(noComma(p.gross_selling_price));
      if (mrp > 0 && cp === mrp) { same.add(iv(p.id)); if (brSq(p) > 0n) sameStock++; }
      if (mrp > 0 && cp > mrp) { above++; if (cp >= mrp * 10) odd.push({ item: String(p.name ?? ''), part: String(p.serial_no ?? ''), brand: String(p.brand ?? ''), mrp, cost: cp }); }
    }
    const add = (biz, c, l, lc) => { const sold = brP(l.total); if (lc > sold) { loss += lc - sold; lines.push({ biz, no: c.invoice_no, date: c.date_dmy, item: String(l.name ?? ''), qty: l.qty, sold, cost: lc }); } };
    for (const id of inRange(S.bsDay, from, to)) {
      const c = S.bs.get(id); if (!c || (!c.paid && !c.credit)) continue;
      for (const l of c.parts) {
        const cp = l.product_id > 0 ? cost.get(l.product_id) : null; if (!cp || cp[0] <= 0) continue;
        add(c.kind === 'service' ? 'Bike Surgeon Service' : 'Bike Pharma', c, l, brP(cp[0] * l.qty));
        if (same.has(l.product_id)) { sameLines++; sameSales += brP(l.total); }
      }
    }
    if (S.mlOk) for (const id of inRange(S.mlDay, from, to)) {
      const c = S.ml.get(id); if (!c || !c.paid) continue;
      for (const l of c.parts) if (l.cost != null) add('The Moto Lab', c, l, brP(l.cost));
    }
    lines.sort((a, b) => b.cost - b.sold - (a.cost - a.sold));
    odd.sort((a, b) => b.cost / b.mrp - a.cost / a.mrp);
    return { lines: lines.length, loss, top: lines.slice(0, 8), above_mrp: above, x10: odd.length, odd: odd.slice(0, 5), same: { products: same.size, in_stock: sameStock, lines: sameLines, sales: sameSales } };
  });
}
const BR_PRESETS = { all: 'All time (full)', this_fy: 'This FY (Apr–Mar)', last_fy: 'Last FY', this_month: 'This month', last_month: 'Last month', custom: 'Custom' };
const brPct = (a, b) => (b != 0 ? nf(a / b * 100, 1) + '%' : '-');
// business-report.php: the period (default all time) and everything the page and its Excel show
function bizReport(S, q = {}) {
  const today = pymd(S.today), first = pymd(brFirstAll(S)), y = today.getUTCFullYear(), mo = today.getUTCMonth() + 1, fy = mo >= 4 ? y : y - 1;
  let key = String(q.range ?? 'all'); if (!Object.hasOwn(BR_PRESETS, key)) key = 'all';
  const parse = v => { v = ptrim(Array.isArray(v) ? '' : v ?? ''); return v !== '' && /^\d{1,4}-\d{1,2}-\d{1,2}$/.test(v) ? pymd(v) : null; };   // createFromFormat('!Y-m-d')
  let from, to;
  if (key === 'this_month') { from = mkDate(y, mo, 1); to = today; }
  else if (key === 'last_month') { from = mkDate(y, mo - 1, 1); to = mkDate(y, mo, 0); }
  else if (key === 'this_fy') { from = mkDate(fy, 4, 1); to = today; }
  else if (key === 'last_fy') { from = mkDate(fy - 1, 4, 1); to = mkDate(fy, 3, 31); }
  else if (key === 'custom') { from = parse(q.from) || first; to = parse(q.to) || today; if (to < from) [from, to] = [to, from]; }
  else { from = first; to = today; }
  if (from < first && key !== 'custom') from = first;
  const F = ymdOf(from), T = ymdOf(to), isAll = F <= ymdOf(first) && T >= S.today;
  const D = brCollect(S, F, T), SS = D.sales, SA = D.sales_all, PI = D.purchase, PT = PI.tot, R = D.receivable, DL = D.dealer, ST = D.stock, K = D.k, ML = D.ml, MP = ML.purchase.tot;
  const salesRows = [];
  for (const [g, suffix] of [['paid', ''], ['credit', ' - Dealer credit']]) for (const [b, label] of [['pharma', 'Bike Pharma (counter)'], ['service', 'Bike Surgeon Service']]) {
    const x = SS[g][b]; if (g === 'credit' && x.bills === 0) continue;
    salesRows.push({ label: label + suffix, x, credit: g === 'credit', biz: b });
  }
  const tot = { bills: 0, parts: 0, labour: 0, net: 0, cash: 0, upi: 0, card: 0, cost: 0 };
  for (const r of salesRows) for (const k of Object.keys(tot)) tot[k] += r.x[k];
  const sumRows = [['Sales', K.total_sales, K.ml_sales, K.all_sales], ['Purchase', PT.val, MP.val, K.all_purchase], ['Stock in hand', PT.stock_val, MP.stock_val, K.all_stock],
    ['Outstanding', R.total + DL.total, ML.pending.total, K.all_outstanding]];
  const billsRow = ['Bills', K.total_bills, K.ml_bills, K.all_bills];
  const allBills = [...SS.bills, ...ML.bills].sort((a, b) => acmp([a.date, a.biz === 'Moto Lab', a.id], [b.date, b.biz === 'Moto Lab', b.id]));
  const allPending = [...R.bills, ...ML.pending.bills].sort((a, b) => acmp([a.date, a.bill_no], [b.date, b.bill_no]));   // oldest first
  const months = new Map();
  for (const [mk, bl] of [['bs', SS.bills], ['ml', ML.bills]]) for (const b of bl) {
    const ym = b.date.slice(0, 7); if (ym === '') continue;
    let m = months.get(ym); if (!m) { m = { bs: 0, ml: 0, bs_n: 0, ml_n: 0, bs_cost: 0, ml_cost: 0 }; months.set(ym, m); }
    m[mk] += b.net; m[mk + '_n']++; m[mk + '_cost'] += b.cost;
  }
  const monthList = [...months.entries()].sort((a, b) => pcmp(a[0], b[0])).map(([ym, m]) => ({ ym, label: MON3[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4), ...m }));
  const fileBase = 'Bike-Surgeon-MotoLab-Business-Report-' + (isAll ? 'All-Time-to-' + dmyOf(to) : dmyOf(from) + '-to-' + dmyOf(to));
  return { key, F, T, from, to, first: ymdOf(first), isAll, periodText: (isAll ? 'All time: ' : '') + dMY(from) + ' to ' + dMY(to), D, SS, SA, PI, PT, R, DL, ST, K, ML, MP,
    salesRows, tot, sumRows, billsRow, allBills, allPending, months: monthList, fileBase, checkPurch: PT.sold_val === SA.cost_total && PT.stock_val === ST.cost };
}
// the page in the ERP: rupees, plus profit and margin per business (the billing works them out but does not show them)
function pnlApi(S, q) {
  const B = bizReport(S, q || {}), { K, SS, ML, PT, MP, R, DL, ST } = B, r = brR;
  const line = (label, bills, net, cost, extra = {}) => ({ label, bills, sales: r(net), cost: r(cost), profit: r(net - cost), margin: brPct(net - cost, net), ...extra });
  const bsCost = SS.cost_total, mlCost = ML.sales.cost;
  return {
    range: B.key, from: B.F, to: B.T, first: B.first, today: S.today, is_all: B.isAll, period: B.periodText, generated: B.D.generated,
    presets: Object.entries(BR_PRESETS).filter(([k]) => k !== 'custom'),
    kpi: { sales: r(K.all_sales), bills: K.all_bills, profit: r(K.all_profit), margin: brPct(K.all_profit, K.all_sales), purchase: r(K.all_purchase), stock: r(K.all_stock), outstanding: r(K.all_outstanding) },
    business: [...B.salesRows.map(x => line(x.label, x.x.bills, x.x.net, x.x.cost, { biz: x.biz, credit: x.credit })),
      line('Bike Surgeon + Bike Pharma total', B.tot.bills, B.tot.net, bsCost, { total: true }), line('The Moto Lab', ML.sales.bills, ML.sales.net, mlCost, { total: true, biz: 'motolab' }),
      line('Combined total', K.all_bills, K.all_sales, bsCost + mlCost, { total: true, grand: true })],
    split: ['pharma', 'service'].map(b => { const p = SS.paid[b], c = SS.credit[b]; return line(b === 'pharma' ? 'Bike Pharma (counter)' : 'Bike Surgeon Service', p.bills + c.bills, p.net + c.net, p.cost + c.cost, { biz: b }); })
      .concat([line('The Moto Lab', ML.sales.bills, ML.sales.net, mlCost, { biz: 'motolab' })]),
    summary: { bills: B.billsRow.slice(1), rows: [...B.sumRows.map(([l, a, b, c]) => [l, r(a), r(b), r(c)]), ['Profit', r(K.profit), r(K.ml_profit), r(K.all_profit)]],
      margin: [brPct(K.profit, K.total_sales), brPct(K.ml_profit, K.ml_sales), brPct(K.all_profit, K.all_sales)] },
    months: B.months.map(m => ({ ym: m.ym, label: m.label, bills: m.bs_n + m.ml_n, bs: r(m.bs), ml: r(m.ml), all: r(m.bs + m.ml), profit: r(m.bs + m.ml - m.bs_cost - m.ml_cost), margin: brPct(m.bs + m.ml - m.bs_cost - m.ml_cost, m.bs + m.ml) })),
    months_total: (t => ({ bills: t.bills, bs: r(t.bs), ml: r(t.ml), all: r(t.bs + t.ml), profit: r(t.bs + t.ml - t.cost), margin: brPct(t.bs + t.ml - t.cost, t.bs + t.ml) }))(
      B.months.reduce((a, m) => ({ bills: a.bills + m.bs_n + m.ml_n, bs: a.bs + m.bs, ml: a.ml + m.ml, cost: a.cost + m.bs_cost + m.ml_cost }), { bills: 0, bs: 0, ml: 0, cost: 0 })),
    purchase: [['Bike Surgeon + Bike Pharma', PT.qty, PT.val, PT.sold_val, PT.stock_val], ['The Moto Lab', MP.qty, MP.val, MP.sold_val, MP.stock_val],
      ['Combined total', PT.qty + MP.qty, K.all_purchase, PT.sold_val + MP.sold_val, K.all_stock]].map(([l, q2, v, s, st]) => ({ label: l, qty: rp(q2, 2), val: r(v), sold: r(s), stock: r(st) })),
    outstanding: [['Bike Surgeon + Bike Pharma – pending bills', R.bills.length, R.total], ['Bike Surgeon + Bike Pharma – dealer credit', DL.bills, DL.total],
      ['The Moto Lab – pending bills', ML.pending.bills.length, ML.pending.total], ['Combined total', R.bills.length + DL.bills + ML.pending.bills.length, K.all_outstanding]].map(([l, n, v]) => ({ label: l, bills: n, amount: r(v) })),
    age: Object.entries(R.age).map(([k, [n, v]]) => ({ age: k, bills: n, amount: r(v) })),
    checks: { purchase_ok: B.checkPurch, sold_val: r(PT.sold_val), cost_total: r(B.SA.cost_total), stock_val: r(PT.stock_val), stock_cost: r(ST.cost), stock_mrp: r(ST.mrp),
      no_cost_qty: SS.no_cost_qty, ml_no_cost_lines: ML.sales.no_cost_lines, no_cost_stock: ST.no_cost, negative: ST.negative, comma_cost: ST.comma_cost, pending_in_period: { bills: SS.pending_in_period.bills, amount: r(SS.pending_in_period.net) },
      not_in_inventory: PI_NI(B.PI), ...(x => ({ below_cost: { lines: x.lines, loss: r(x.loss), top: x.top.map(l => ({ ...l, sold: r(l.sold), cost: r(l.cost) })) },
        above_mrp: x.above_mrp, above_mrp_10x: x.x10, odd: x.odd, same_as_mrp: { ...x.same, sales: r(x.same.sales) } }))(brChecks(S, B.F, B.T)) },
    ml_ok: ML.ok, ml_error: ML.ok ? '' : ML.err, built: S.builtAt || '',
  };
}
const PI_NI = PI => PI.rows.filter(x => x.brand === BR_NI).length;
// the Excel of business-report.php (?export=excel): 10 sheets, same rows, same cells
function brXlsx(sheets) {
  const files = []; let ct = '', wb = '', rels = '';
  sheets.forEach((sh, si) => {
    const n = si + 1, hdr = sh.header_rows || [0], bold = sh.bold_rows || []; let xml = '';
    sh.rows.forEach((row, ri) => {
      const rn = ri + 1, b = hdr.includes(ri) || bold.includes(ri); xml += `<row r="${rn}">`;
      row.forEach((v, ci) => {
        const ref = xlsxCol(ci) + rn, isI = v instanceof PInt, isNum = isI || (typeof v === 'number' && Number.isFinite(v));
        const st = b ? (isNum ? ' s="3"' : ' s="1"') : isNum && !isI ? ' s="2"' : '';
        if (v === null || v === undefined || v === '') { if (b) xml += `<c r="${ref}" s="1"/>`; return; }
        if (isNum) xml += `<c r="${ref}"${st}><v>${isI ? String(v.v) : fmt6(v)}</v></c>`;
        else xml += `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${xlsxEsc(v)}</t></is></c>`;
      });
      xml += '</row>';
    });
    const cols = sh.widths && sh.widths.length ? '<cols>' + sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${pstr(fl(w))}" customWidth="1"/>`).join('') + '</cols>' : '';
    const fz = sh.freeze != null ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${iv(sh.freeze)}" topLeftCell="A${iv(sh.freeze) + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : '';
    files.push([`xl/worksheets/sheet${n}.xml`, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' + fz + cols + '<sheetData>' + xml + '</sheetData></worksheet>']);
    ct += `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`;
    wb += `<sheet name="${xlsxEsc([...String(sh.name).replace(/[\\/?*[\]:]/g, ' ')].slice(0, 31).join(''))}" sheetId="${n}" r:id="rId${n}"/>`;
    rels += `<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`;
  });
  const ns = sheets.length + 1;
  files.push(['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + ct + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + wb + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + `<Relationship Id="rId${ns}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFDECEC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>']);
  return files;
}
function pnlSheets(S, q) {
  const B = bizReport(S, q || {}), { K, SS, ML, PI, PT, MP, DL } = B, n = brR, f = v => fl(v);
  const sh = [];
  let rows = [['Bike Surgeon + The Moto Lab - Business Report'], ['Period', B.periodText], ['Generated', B.D.generated], [],
    ['', 'Bike Surgeon', 'The Moto Lab', 'Combined total'], B.billsRow.map((v, i) => (i ? I(v) : v))];
  for (const r of B.sumRows) rows.push([r[0], n(r[1]), n(r[2]), n(r[3])]);
  rows.push([], ['Business', 'Bills', 'Sales']);
  const hdr = [4, rows.length - 1];
  for (const r of B.salesRows) rows.push([r.label, I(r.x.bills), n(r.x.net)]);
  rows.push(['Bike Surgeon total', I(B.tot.bills), n(B.tot.net)]); const bold = [rows.length - 1, 0];
  rows.push(['The Moto Lab', I(ML.sales.bills), n(ML.sales.net)]); bold.push(rows.length - 1);
  rows.push(['Combined total', I(K.all_bills), n(K.all_sales)]); bold.push(rows.length - 1);
  rows.push([], ['Month', 'Bills', 'Bike Surgeon', 'The Moto Lab', 'Combined']); hdr.push(rows.length - 1);
  let mb = 0, ms = 0, mm = 0;
  for (const m of B.months) { mb += m.bs_n + m.ml_n; ms += m.bs; mm += m.ml; rows.push([m.label, I(m.bs_n + m.ml_n), n(m.bs), n(m.ml), n(m.bs + m.ml)]); }
  rows.push([`Total (${B.months.length} months)`, I(mb), n(ms), n(mm), n(ms + mm)]); bold.push(rows.length - 1);
  sh.push({ name: 'Summary', rows, header_rows: hdr, bold_rows: bold, widths: [32, 18, 18, 18, 16] });
  rows = [['#', 'Bill no', 'Date', 'Business', 'Customer', 'Vehicle', 'Payment', 'Sales']]; let i = 0, tn = 0;
  for (const b of B.allBills) { tn += b.net; rows.push([I(++i), b.no, brDmy(b.date), b.biz, b.customer, b.vehicle, b.mode, n(b.net)]); }
  rows.push(['', '', '', '', 'Total', '', '', n(tn)]);
  sh.push({ name: 'All Bills', rows, freeze: 1, bold_rows: [rows.length - 1], widths: [7, 16, 11, 10, 28, 14, 13, 13, 14, 13] });
  const idc = v => (typeof v === 'number' ? I(v) : v);
  rows = [['Part no', 'Item', 'Brand', 'Purchase price', 'Qty', 'Total purchase', 'Sold qty', 'Sold', 'Stock qty', 'In stock']];
  for (const r of ML.purchase.rows) rows.push([r.part, r.name, r.brand, n(r.cp), f(r.qty), n(r.val), f(r.sold_qty), n(r.sold_val), f(r.stock_qty), n(r.stock_val)]);
  rows.push(['', 'Total', '', '', f(MP.qty), n(MP.val), f(MP.sold_qty), n(MP.sold_val), f(MP.stock_qty), n(MP.stock_val)]);
  const mlPurch = { name: 'Moto Lab Purchase Items', rows, freeze: 1, bold_rows: [rows.length - 1], widths: [20, 44, 14, 12, 9, 15, 9, 14, 9, 14] };
  rows = [['#', 'Part no', 'Item', 'Brand', 'Qty', 'Bills', 'Sales']]; i = 0;
  for (const it of ML.items) rows.push([I(++i), it.part, it.name, it.brand, f(it.qty), I(it.bills), n(it.total)]);
  for (const l of ML.labour) rows.push(['', '', 'Labour: ' + (l.name ?? ''), '', I(l.count), '', n(l.total)]);
  const mlSales = { name: 'Moto Lab Sales Items', rows, freeze: 1, widths: [6, 18, 44, 14, 8, 8, 14, 14, 14] };
  rows = [['Brand', 'Items', 'Total qty', 'Total purchase', 'Sold qty', 'Sold (purchase price)', 'Stock qty', 'Stock (purchase price)', 'Items without purchase price']];
  for (const b of PI.brands) rows.push([b.brand, I(b.items), f(b.qty), n(b.val), f(b.sold_qty), n(b.sold_val), f(b.stock_qty), n(b.stock_val), I(b.no_price)]);
  rows.push(['Total', I(PT.items), f(PT.qty), n(PT.val), f(PT.sold_qty), n(PT.sold_val), f(PT.stock_qty), n(PT.stock_val), I(PT.no_price)]);
  sh.push({ name: 'BS Purchase by Brand', rows, freeze: 1, bold_rows: [rows.length - 1], widths: [28, 9, 11, 16, 10, 18, 10, 18, 14] });
  rows = [['ID', 'Part no', 'Item', 'Brand', 'Rack', 'Purchase price', 'MRP', 'Sold qty', 'Stock qty', 'Total qty', 'Sold value', 'Stock value', 'Total purchase']];
  for (const r of PI.rows) rows.push([idc(r.id), r.part, r.name, r.brand, r.rack, n(r.cp), n(r.mrp), f(r.sold_qty), f(r.stock_qty), f(r.qty), n(r.sold_val), n(r.stock_val), n(r.val)]);
  rows.push(['', '', 'Total', '', '', '', '', f(PT.sold_qty), f(PT.stock_qty), f(PT.qty), n(PT.sold_val), n(PT.stock_val), n(PT.val)]);
  sh.push({ name: 'BS Purchase Items', rows, freeze: 1, bold_rows: [rows.length - 1], widths: [8, 20, 44, 14, 8, 12, 10, 9, 9, 9, 14, 14, 15] });
  rows = [['#', 'Part no', 'Item', 'Brand', 'Qty', 'Bills', 'Sales']]; i = 0;
  for (const it of SS.items) rows.push([I(++i), it.part, it.name, it.brand, f(it.qty), I(it.bills), n(it.total)]);
  sh.push({ name: 'BS Sales Items', rows, freeze: 1, widths: [6, 18, 44, 14, 8, 8, 14, 14, 14] });
  rows = [['Labour / service', 'Times', 'Amount']];
  for (const l of SS.labour) rows.push([l.name, I(l.count), n(l.total)]);
  sh.push({ name: 'BS Labour', rows, freeze: 1, widths: [50, 10, 14] }, mlPurch, mlSales);
  rows = [['Bill no', 'Bill date', 'Days', 'Business', 'Customer', 'Phone', 'Vehicle', 'Created by', 'Bill amount', 'Advance', 'Balance']];
  for (const b of B.allPending) rows.push([b.bill_no, brDmy(b.date), b.days == null ? '' : I(b.days), b.biz, b.customer, b.phone, b.vehicle, b.staff ?? '', n(b.net), n(b.advance), n(b.balance)]);
  sh.push({ name: 'Pending Bills', rows, freeze: 1, widths: [16, 11, 7, 10, 26, 14, 14, 16, 13, 11, 13] });
  rows = [['Dealer', 'Phone', 'Open bills', 'Oldest bill', 'Balance', 'Overdue']];
  for (const d of DL.dealers) rows.push([d.shop, d.phone, I(d.bills), d.oldest, n(d.balance), n(d.overdue)]);
  sh.push({ name: 'Dealer Credit', rows, freeze: 1, widths: [34, 14, 10, 12, 14, 14] });
  return { sheets: sh, name: B.fileBase + '.xlsx' };
}
function pnlExcel(S, q) { const x = pnlSheets(S, q); return { name: x.name, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: zipFiles(brXlsx(x.sheets), C.now()), files: x.sheets }; }

// the billing's own print styles (print_invoice.php, print-thermal.php, print-invoice-service.php), copied as they are
const PR_CSS = {
  a5: `
*{margin:0;padding:0;box-sizing:border-box;}
html,body{height:100%;}
body{font-family:Arial,sans-serif;background:#fff;padding:5px;}
@media print{@page{size:A5 portrait;margin:8mm;}body{padding:0;margin:0;background:#fff;}.no-print{display:none;}-webkit-print-color-adjust:exact;print-color-adjust:exact;.invoice-box{max-width:100%;width:100%;}}
.invoice-box{width:100%;max-width:570px;margin:0 auto;background:#fff;display:flex;flex-direction:column;min-height:calc(100vh - 10px);}
.company-header{background:#F1C232;padding:10px;text-align:center;border-radius:4px 4px 0 0;}
.company-name{font-size:13px;font-weight:bold;color:#7B4F00;margin-bottom:3px;letter-spacing:.5px;}
.company-address{font-size:9px;line-height:1.6;color:#000;margin-bottom:2px;}
.company-gstin{font-size:9.5px;font-weight:700;color:#000;}
.header{text-align:center;padding:5px 0;margin-bottom:6px;}
.header-title{font-size:18px;font-weight:bold;color:#000;letter-spacing:1px;}
.top-section{display:flex;justify-content:space-between;margin-bottom:6px;padding:0 8px;}
.left-section{flex:1;}
.logo-area{margin-bottom:6px;}
.logo-area img{height:45px;display:block;}
.customer-box{border:1px solid #ccc;padding:6px;border-radius:4px;background:#f9f9f9;}
.bill-label{font-size:10px;font-weight:bold;color:#000;margin-bottom:3px;text-transform:uppercase;}
.customer-info{font-size:10px;line-height:1.5;color:#333;}
.customer-info div{margin-bottom:1px;}
.customer-info strong{color:#000;font-weight:600;}
.gstin-value{color:#c47a00;font-weight:bold;letter-spacing:1px;}
.right-section{text-align:right;padding-left:15px;}
.invoice-info{font-size:10px;line-height:1.6;color:#333;}
.invoice-info div{margin-bottom:2px;}
.invoice-info strong{color:#000;font-weight:600;}
.invoice-no-big{font-size:13px;font-weight:900;color:#c47a00;letter-spacing:1px;}
.table-section{padding:0 8px;margin-bottom:6px;}
.table{width:100%;border-collapse:collapse;font-size:8px;}
.table thead{background:#F1C232;}
.table th{border:1px solid #000;padding:4px 2px;font-weight:bold;text-align:center;color:#000;font-size:7.5px;}
.table td{border:1px solid #666;padding:3px 2px;text-align:center;vertical-align:middle;font-size:8px;}
.table tbody tr:nth-child(even){background:#f9f9f9;}
td.desc{text-align:left;padding-left:4px;font-weight:500;}
td.part{font-family:monospace;font-size:7.5px;}
.table tfoot tr{background:#f1f1f1;font-weight:bold;border-top:2px solid #000;}
.table tfoot td{font-size:9px;padding:5px 2px;}
.spacer{flex:1;}
.bottom-block{margin-top:auto;padding-top:8px;}
.summary-section{padding:0 8px;margin-bottom:6px;}
.summary{width:260px;margin-left:auto;border:2px solid #F1C232;border-radius:4px;overflow:hidden;}
.summary div{display:flex;justify-content:space-between;padding:4px 8px;font-size:9.5px;border-bottom:1px solid #ddd;}
.summary div:nth-child(even){background:#f9f9f9;}
.summary .net-row{background:#F1C232;font-weight:bold;font-size:10.5px;border-bottom:none;}
.summary .net-row span{color:#000;}
.summary .adv-row{background:#fff8e1;font-weight:700;}
.summary .adv-row span:first-child{color:#c47a00;}
.summary .adv-row span:last-child{color:#c47a00;}
.summary .bal-row{background:#fff0f0;font-weight:700;font-size:10.5px;}
.summary .bal-row span:first-child{color:#c0392b;}
.summary .bal-row span:last-child{color:#c0392b;}
.coupon-row{background:#e8f5e9!important;}
.coupon-row span:first-child{color:#2e7d32!important;font-weight:700!important;}
.coupon-row span:last-child{color:#2e7d32!important;font-weight:700!important;}
.divider{height:2px;background:#F1C232;margin:6px 8px;}
.terms-section{padding:0 8px;margin-bottom:6px;}
.terms-box{background:#fffef7;padding:6px 8px;border:2px solid #F1C232;border-radius:4px;}
.terms-title{font-size:9.5px;font-weight:bold;color:#000;margin-bottom:3px;text-transform:uppercase;}
ul.terms{margin-left:16px;font-size:8px;line-height:1.4;color:#333;padding-left:0;}
ul.terms li{margin-bottom:1px;}
.print-button{position:fixed;bottom:20px;right:20px;padding:12px 24px;background:#F1C232;color:#000;border:none;border-radius:6px;font-size:14px;font-weight:bold;cursor:pointer;box-shadow:0 4px 8px rgba(0,0,0,.2);}
@media print{html,body{height:auto!important;min-height:0!important;}.invoice-box{min-height:0!important;}} /* A5-FIT */
`,
  a5credit: `.terms-section{display:none;}`,
  thermal: `
* { margin:0; padding:0; box-sizing:border-box; }
body { font-family:'Courier New',Courier,monospace; background:#fff; color:#000;
       width:80mm; margin:0 auto; padding:5mm 4mm 8mm; font-size:12px; line-height:1.35; }
@media print { @page { size:80mm auto; margin:0; } body { padding:3mm 3mm 6mm; } .no-print { display:none !important; } }
.c { text-align:center; }
.b { font-weight:bold; }
.shop { font-size:20px; font-weight:bold; letter-spacing:.5px; }
.sub  { font-size:9.5px; color:#444; }
.hr2  { border-top:2px solid #000; margin:6px 0; }
.hr   { border-top:1px dotted #000; margin:6px 0; }
.title { font-size:17px; font-weight:bold; letter-spacing:.5px; margin-top:4px; }
.invno { font-size:15px; font-weight:bold; }
.row { display:flex; justify-content:space-between; gap:8px; }
.row > span:last-child { text-align:right; white-space:nowrap; }
.item { margin:6px 0 2px; }
.item-name { font-size:13px; font-weight:bold; text-transform:uppercase; margin-bottom:2px; word-break:break-word; }
.small { font-size:10px; color:#444; }
.tot { font-weight:bold; }
.net { display:flex; justify-content:space-between; align-items:baseline; border-top:2px solid #000; padding-top:6px; margin-top:6px; }
.net .lbl { font-size:15px; font-weight:bold; }
.net .amt { font-size:21px; font-weight:bold; }
.words { font-size:9.5px; color:#333; margin:2px 0 3px; }
.stamp { border:2px solid #000; text-align:center; font-size:17px; font-weight:bold; letter-spacing:2px; padding:5px; margin:8px 0; }
.free { font-weight:bold; }
.foot { text-align:center; font-size:9.5px; color:#444; margin-top:4px; }
.thanks { font-size:12px; font-weight:bold; color:#333; margin:2px 0; }
.print-btn { position:fixed; bottom:20px; right:20px; padding:10px 22px; background:#000; color:#fff; border:none;
             border-radius:6px; font-size:14px; font-weight:bold; cursor:pointer; }
`,
  service: `
*{margin:0;padding:0;box-sizing:border-box;}
body{font-family:Arial,Helvetica,sans-serif;background:#fff;color:#111;padding:6px;}
.box{width:100%;max-width:600px;margin:0 auto;}
@media print{@page{size:A5 portrait;margin:7mm;}body{padding:0;}.no-print{display:none!important;}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact;} .box{max-width:100%;}}
.co{background:#F1C232;text-align:center;padding:9px 8px 8px;}
.co-name{font-size:14px;font-weight:800;color:#7B4F00;letter-spacing:.4px;}
.co-addr{font-size:8.5px;margin-top:2px;}
.co-gst{font-size:9px;font-weight:700;margin-top:1px;}
.title{background:#111;color:#F1C232;text-align:center;font-size:11.5px;font-weight:800;letter-spacing:3px;padding:6px;}
.top{display:flex;justify-content:space-between;align-items:center;padding:10px 2px 8px;}
.top img{height:38px;}
.meta{text-align:right;font-size:9.5px;line-height:1.55;}
.meta .no{font-size:15px;font-weight:900;color:#c47a00;letter-spacing:.5px;}
.det{border:1px solid #d9d9d9;border-radius:5px;overflow:hidden;}
.det-h{display:flex;background:#F1C232;font-size:8.5px;font-weight:800;text-transform:uppercase;}
.det-h div{flex:1;padding:4px 8px;}
.det-b{display:flex;}
.col{flex:1;font-size:8.5px;}
.col+.col{border-left:1px solid #e5e5e5;}
.r{display:flex;justify-content:space-between;gap:6px;padding:3.5px 8px;border-bottom:1px solid #f0f0f0;}
.r span:first-child{color:#666;}
.r span:last-child{font-weight:700;text-align:right;}
.veh{color:#c47a00!important;}
.next{background:#111;color:#F1C232;text-align:center;font-size:8.5px;font-weight:700;padding:5px;}
.free-banner{margin-top:8px;border:1.5px solid #2e7d32;background:#e8f5e9;border-radius:5px;padding:6px 9px;display:flex;justify-content:space-between;align-items:center;}
.free-banner .l{color:#1b5e20;font-size:10.5px;font-weight:900;letter-spacing:.3px;}
.free-banner .rr{color:#2e7d32;font-size:8px;font-weight:700;text-align:right;line-height:1.4;}
.sec{margin:10px 0 5px;background:#f3f3f3;border-left:3px solid #F1C232;padding:4px 8px;font-size:9.5px;font-weight:800;letter-spacing:.3px;}
table{width:100%;border-collapse:collapse;font-size:8.5px;}
th{background:#F1C232;border:1px solid #333;padding:4px 3px;font-size:7.8px;font-weight:800;text-align:center;line-height:1.2;}
th small{display:block;font-size:6.5px;font-weight:600;}
td{border:1px solid #bbb;padding:4px 3px;text-align:center;vertical-align:middle;}
td.d{text-align:left;padding-left:5px;}
td.d b{font-size:8.5px;}
td.d .sub{display:block;font-size:6.8px;color:#777;margin-top:1px;}
td .pc{display:block;font-size:6.8px;color:#888;}
tfoot td{font-weight:800;background:#f6f6f6;border-top:1.5px solid #111;}
.tagfree{display:inline-block;background:#2e7d32;color:#fff;font-size:6.5px;font-weight:800;padding:1px 5px;border-radius:3px;margin-left:3px;vertical-align:middle;}
.strike{text-decoration:line-through;color:#999;margin-right:4px;}
.freeamt{color:#2e7d32;font-weight:800;}
.free-row td{background:#f1f8f1;}
.sum-wrap{display:flex;justify-content:flex-end;margin-top:10px;}
.sum{width:300px;border:1.5px solid #F1C232;border-radius:5px;overflow:hidden;font-size:9px;}
.sum .r{padding:5px 9px;border-bottom:1px solid #eee;}
.sum .r span:first-child{color:#222;}
.sum .r small{font-size:7px;color:#666;font-weight:400;}
.sum .disc span{color:#e65100!important;font-weight:700;}
.sum .disc{background:#fff8e6;}
.sum .freer{background:#e8f5e9;}
.sum .freer span{color:#2e7d32!important;font-weight:800;}
.sum .rnd span{font-weight:700;}
.sum .net{background:#F1C232;font-size:12.5px;font-weight:900;padding:8px 9px;border-bottom:none;}
.sum .net span{color:#000!important;font-weight:900;}
.sum .adv span{color:#c47a00!important;font-weight:700;}
.sum .bal{background:#fff0f0;}
.sum .bal span{color:#c0392b!important;font-weight:800;}
.words{text-align:right;font-size:8.5px;font-weight:700;margin-top:5px;}
.saved{text-align:right;font-size:8.5px;font-weight:800;color:#2e7d32;margin-top:2px;}
.paidline{text-align:right;font-size:8px;color:#444;margin-top:2px;}
.terms{margin-top:10px;border:1.5px solid #F1C232;border-radius:5px;background:#fffdf5;padding:6px 9px;}
.terms b{font-size:8.5px;}
.terms ul{margin:3px 0 0 14px;font-size:7.8px;line-height:1.5;color:#333;}
.print-button{position:fixed;bottom:20px;right:20px;padding:12px 24px;background:#F1C232;color:#000;border:none;border-radius:6px;font-size:14px;font-weight:bold;cursor:pointer;box-shadow:0 4px 8px rgba(0,0,0,.2);}
`,
};
// ---------------- bill prints (update 14): the billing's own print pages, same layout, same numbers.
// thermal = print-thermal.php (80 mm, counter bills), invoice = print_invoice.php (A5 tax invoice, dealer credit bills),
// service = print-invoice-service.php (A5 service invoice, opened with the service invoice id),
// bill = what All invoices opens for a bill: the service print for a job card bill, A5 for a dealer credit bill, else the thermal bill.
// The logo is the ERP's own /logo.svg (the same Bike Surgeon logo as the billing's Logo.png). No "Powered by" line.
const fsOrdinal = n => ({ 1: '1st', 2: '2nd', 3: '3rd' })[n] ?? n + 'th';
const nl2br = s => String(s).replace(/(\r\n|\n\r|\n|\r)/g, '<br />$1');
const pctTxt = v => nf(fl(v), 2).replace(/0+$/, '').replace(/\.$/, '');                    // rtrim(rtrim(number_format(v, 2), '0'), '.')
const falsy = v => v == null || v === '' || v === '0' || v === 0 || v === false;            // PHP ?: and if ($x)
const prItems = S => memo(S, 'pr:items', () => { const m = new Map(); for (const r of S.T.bs.invoice_items || []) { const k = iv(r.invoice_id); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  for (const l of m.values()) l.sort((a, b) => iv(a.id) - iv(b.id)); return m; });
const prProd = S => memo(S, 'pr:prod', () => new Map((S.T.bs.cms_products || []).map(p => [iv(p.id), p])));
const prSvc = S => memo(S, 'pr:si', () => { const byId = new Map(), byInv = new Map();
  for (const r of [...(S.T.bs.service_invoice || [])].sort((a, b) => iv(a.id) - iv(b.id))) { byId.set(iv(r.id), r); const k = iv(r.invoice_id); if (k > 0 && !byInv.has(k)) byInv.set(k, r); }
  return { byId, byInv }; });
// includes/bs-bill-to-print.php: the Bill To company / insurance lines of a bill
function prBillTo(inv, style, withGstin, customerGstin) {
  const bt = { name: ptrim(String(inv.bill_to_name ?? '')), address: ptrim(String(inv.bill_to_address ?? '')), gstin: upA(ptrim(String(inv.customer_gstin ?? ''))) };
  const g = withGstin && (customerGstin === undefined || ptrim(String(customerGstin)) === '' || upA(ptrim(String(customerGstin))) !== bt.gstin);
  const rows = [];
  if (bt.name !== '') rows.push(['Company', upA(bt.name), true]);
  if (bt.address !== '') rows.push(['Address', bt.address, false]);
  if (g && bt.gstin !== '') rows.push(['GSTIN', bt.gstin, true]);
  const v = r => (r[0] === 'Address' ? nl2br(hq(r[1])) : hq(r[1]));
  if (style === 'thermal') return rows.map(r => (r[0] === 'Company' ? `<div class="b" style="font-size:12px;line-height:1.35;margin:2px 0 1px;">Company: ${hq(r[1])}</div>`
    : r[0] === 'Address' ? `<div style="font-size:11px;line-height:1.35;margin:1px 0 2px;"><span>Address: </span>${nl2br(hq(r[1]))}</div>`
    : `<div class="row${r[2] ? ' b' : ''}"><span>${hq(r[0])}</span><span style="text-align:right;">${hq(r[1])}</span></div>`)).join('\n');
  if (style === 'r') return rows.map(r => `<div class="r"><span>${hq(r[0] === 'GSTIN' ? 'Customer GSTIN' : r[0])}</span><span${r[0] === 'Address' ? ' style="text-align:right;max-width:65%;font-size:11px !important;font-weight:600 !important;line-height:1.35 !important;"' : r[0] === 'GSTIN' ? ' class="veh"' : ''}>${v(r)}</span></div>`).join('\n');
  return rows.map(r => `<div style="margin-bottom:1px;"><strong>${hq(r[0])}:</strong> ${r[2] ? '<b>' + v(r) + '</b>' : v(r)}</div>`).join('');
}
const prDue = inv => (!empty(inv.credit_due_date) ? dateOf('d-m-Y', strtotime(inv.credit_due_date) ?? 0) : '');
const prNote = c => (c.paid || c.credit ? '' : '<div class="no-print" style="background:#fff3cd;color:#664d03;border:1px solid #ffe69c;border-radius:6px;padding:8px 12px;margin:8px auto;max-width:560px;font:600 13px Arial,sans-serif;text-align:center;">Not paid yet. This is a view of the bill; it is finished in the billing.</div>\n');

// print_invoice.php: A5 TAX INVOICE. It works its numbers out from the bill lines itself (MRP x qty, discount %, GST from the product).
function prA5(S, c, note = '') {
  const inv = c.invoice, id = c.id, P = prProd(S);
  const L = (prItems(S).get(id) || []).map(r => {
    const p = P.get(iv(r.product_id)) || {};
    const mrp = fl(r.goods_price), qty = iv(r.qty), dp = fl(r.discount_percent) > 0 ? fl(r.discount_percent) : fl(p.discount_to_user), tax = fl(falsy(p.tax_rate) ? 18 : p.tax_rate);
    const amt = rp(mrp * qty, 2), disc = rp(amt * dp / 100, 2), after = rp(amt - disc, 2), excl = rp(after / (1 + tax / 100), 2), cgst = rp((after - excl) / 2, 2), sgst = rp((after - excl) / 2, 2);
    return { serial: p.serial_no ?? '', name: p.name ?? '', hsn: p.hsn ?? '', mrp, qty, dp, amt, disc, after, excl, cgst, sgst };
  });
  const t = L.reduce((a, x) => ({ qty: a.qty + x.qty, amt: a.amt + x.amt, dis: a.dis + x.disc, tamt: a.tamt + x.excl, cgst: a.cgst + x.cgst, sgst: a.sgst + x.sgst, sp: a.sp + x.after }),
    { qty: 0, amt: 0, dis: 0, tamt: 0, cgst: 0, sgst: 0, sp: 0 });
  const wallet = fl(inv.wallet_used ?? 0), special = fl(inv.special_discount ?? 0), couponCode = inv.coupon_code ?? '', coupon = fl(inv.coupon_discount ?? 0);
  const gstin = upA(ptrim(String(inv.customer_gstin ?? ''))), adv = fl(inv.advance_amount ?? 0), advMethod = upA(String(inv.advance_payment_method ?? 'CASH')), hasAdv = adv > 0;
  const net = t.sp - special - wallet - coupon, bal = hasAdv ? rp(net - adv, 2) : 0, credit = (inv.payment_status ?? '') === 'CREDIT', due = credit ? prDue(inv) : '';
  const no = !empty(inv.invoice_no) ? inv.invoice_no : 'BS2627/' + id, n2 = v => nf(v, 2);
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Tax Invoice</title>
<style>${PR_CSS.a5}</style>
</head>
<body>
${note}<div class="invoice-box">
    <div class="company-header">
        <div class="company-name">SDRM AUTOMOTIVE PRIVATE LIMITED</div>
        <div class="company-address">432 1ST MAIN ROAD PB ROAD, DAVANAGERE – 577006</div>
        <div class="company-gstin">GSTIN: 29ABPCS9793M1ZW</div>
    </div>
    <div class="header"><div class="header-title">TAX INVOICE</div></div>
    <div class="top-section">
        <div class="left-section">
            <div class="logo-area"><img src="/logo.svg" alt="Logo"></div>
            <div class="customer-box">
                <div class="bill-label">Bill To:</div>
                <div class="customer-info">
                    <div><strong>Customer:</strong> ${hq(inv.customer_name)}</div>
                    <div><strong>Phone:</strong> ${hq(inv.customer_phone)}</div>
${prBillTo(inv, 'a4', false)}
${gstin !== '' ? `                    <div><strong>GSTIN:</strong> <span class="gstin-value">${hq(gstin)}</span></div>\n` : ''}                </div>
            </div>
        </div>
        <div class="right-section">
            <div class="invoice-info">
                <div><strong>Invoice No:</strong><br><span class="invoice-no-big">${hq(no)}</span></div>
                <div><strong>Date:</strong> ${hq(inv.date)}</div>
                <div><strong>Time:</strong> ${hq(inv.time)}</div>
            </div>
        </div>
    </div>
    <div style="height:10px;"></div>
    <div class="table-section">
    <table class="table">
    <thead><tr>
        <th style="width:4%;">NO.</th><th style="width:13%;">PART NO.</th><th style="width:23%;">DESCRIPTION</th>
        <th style="width:7%;">HSN</th><th style="width:7%;">MRP</th><th style="width:4%;">QTY</th>
        <th style="width:8%;">AMT</th><th style="width:7%;">DISC</th><th style="width:8%;">T.AMT<br>(Excl.)</th>
        <th style="width:7%;">CGST<br>9%</th><th style="width:7%;">SGST<br>9%</th><th style="width:8%;">TOTAL<br>(Incl.)</th>
    </tr></thead>
    <tbody>
${L.map((x, i) => `    <tr>
        <td>${i + 1}</td>
        <td class="part">${hq(x.serial)}</td>
        <td class="desc">${hq(x.name)}</td>
        <td>${hq(x.hsn)}</td>
        <td>${n2(x.mrp)}</td><td>${x.qty}</td>
        <td>${n2(x.amt)}</td>
        <td>${x.dp > 0 ? n2(x.disc) : '-'}</td>
        <td>${n2(x.excl)}</td>
        <td>${n2(x.cgst)}</td>
        <td>${n2(x.sgst)}</td>
        <td><strong>${n2(x.after)}</strong></td>
    </tr>
`).join('')}    </tbody>
    <tfoot><tr>
        <td colspan="4" style="text-align:right;"><strong>TOTAL</strong></td><td></td>
        <td><strong>${t.qty}</strong></td>
        <td><strong>${n2(t.amt)}</strong></td>
        <td><strong>${n2(t.dis)}</strong></td>
        <td><strong>${n2(t.tamt)}</strong></td>
        <td><strong>${n2(t.cgst)}</strong></td>
        <td><strong>${n2(t.sgst)}</strong></td>
        <td><strong>${n2(t.sp)}</strong></td>
    </tr></tfoot>
    </table>
    </div>
    <div class="spacer"></div>
    <div class="bottom-block">
        <div class="summary-section">
        <div class="summary">
            <div><span>Total MRP:</span><span>&#8377;${n2(t.amt)}</span></div>
${t.dis > 0 ? `            <div><span>Item Discount:</span><span>- &#8377;${n2(t.dis)}</span></div>\n` : ''}            <div><span>Tax (CGST+SGST):</span><span>&#8377;${n2(t.cgst + t.sgst)}</span></div>
${special > 0 ? `            <div><span>Special Discount:</span><span>- &#8377;${n2(special)}</span></div>\n` : ''}${wallet > 0 ? `            <div><span>Old Credits:</span><span>- &#8377;${n2(wallet)}</span></div>\n` : ''}${!falsy(couponCode) && coupon > 0 ? `            <div class="coupon-row"><span>&#127967; Coupon (${hq(couponCode)}):</span><span>- &#8377;${n2(coupon)}</span></div>\n` : ''}            <div class="net-row"><span>NET PAYABLE:</span><span>&#8377;${n2(net)}</span></div>
${credit ? `            <div class="bal-row"><span>ON CREDIT (Dealer)${due ? ' — pay by ' + due : ''}:</span><span>&#8377;${n2(net)}</span></div>\n` : ''}${!hasAdv ? '' : `            <div class="adv-row"><span>Advance Paid (${hq(advMethod)}):</span><span>- &#8377;${n2(adv)}</span></div>
${inv.payment_status !== 'PAID' && bal > 0 ? `            <div class="bal-row"><span>BALANCE DUE:</span><span>&#8377;${n2(bal)}</span></div>\n` : `            <div style="background:#fff8e1;display:flex;justify-content:space-between;padding:4px 8px;font-size:9.5px;border-bottom:1px solid #ddd;">
                <span style="color:#c47a00;font-weight:700;">Remaining Paid (${hq(upA(String(inv.payment_method ?? 'CASH')))}):</span>
                <span style="color:#c47a00;font-weight:700;">&#8377;${n2(Math.max(0, net - adv))}</span>
            </div>
            <div style="background:#e8f5e9;display:flex;justify-content:space-between;padding:5px 8px;font-size:10.5px;font-weight:bold;">
                <span style="color:#2e7d32;">&#10003; FULLY PAID</span>
                <span style="color:#2e7d32;">&#8377;${n2(net)}</span>
            </div>
`}`}        </div>
        </div>
        <div class="divider"></div>
${credit ? `        <style>${PR_CSS.a5credit}</style>
        <div style="padding:0 8px;margin-bottom:6px;">
        <div style="background:#fffef7;padding:6px 8px;border:2px solid #F1C232;border-radius:4px;">
            <div style="font-size:9.5px;font-weight:bold;color:#000;margin-bottom:3px;text-transform:uppercase;">Terms and Conditions (Credit Sale):</div>
            <ul style="margin-left:16px;font-size:8px;line-height:1.4;color:#333;padding-left:0;">
                <li>This is a credit sale. Full payment is due${due ? ' on or before <b>' + due + '</b>' : ' by the due date'}.</li>
                <li>No further credit will be given while any amount is overdue.</li>
                <li>Payment only by Cash / UPI / Bank Transfer to SDRM Automotive Pvt Ltd (Bike Surgeon), against an official receipt.</li>
                <li>Goods once sold will not be taken back or exchanged.</li>
                <li>Subject to Davanagere jurisdiction.</li>
            </ul>
            <div style="font-size:9px;font-weight:bold;color:#000;margin-top:5px;text-decoration:underline;">Declaration</div>
            <div style="font-size:8.5px;color:#000;line-height:1.4;">We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.</div>
            <div style="display:flex;justify-content:space-between;margin-top:14px;font-size:8.5px;color:#000;">
                <span>Receiver's Signature</span><span>For SDRM Automotive Pvt Ltd (Bike Surgeon)<br><br>Authorised Signatory</span>
            </div>
        </div>
        </div>
` : ''}        <div class="terms-section">
        <div class="terms-box">
            <div class="terms-title">Terms and Conditions:</div>
            <ul class="terms">
                <li>Goods once sold will not be taken back or exchanged.</li>
                <li>No service-related issues will be entertained after delivery.</li>
                <li>Centre is not responsible for loss of personal belongings left in or on the vehicle.</li>
                <li>Customer must verify bike condition and take a test ride at the time of delivery.</li>
                <li>Additional repairs or spare parts will be carried out only after customer approval.</li>
                <li>This invoice is system generated and need seal and signature require.</li>
            </ul>
        </div>
        </div>
    </div>
</div>
<button class="print-button no-print" onclick="window.print()">Print Invoice</button>
<script>/* A5-FIT: shrink a slightly-too-long bill so it fits one A5 page */
(function(){var W=132,H=192;function px(mm){return mm*96/25.4;}
function fit(){var b=document.querySelector('.invoice-box');if(!b)return;b.style.zoom='';var w=b.style.width,m=b.style.minHeight;
b.style.width=px(W)+'px';b.style.minHeight='0';var h=b.scrollHeight;b.style.width=w;b.style.minHeight=m;
var s=px(H)/h;if(s<1)b.style.zoom=Math.max(s,0.72).toFixed(3);}
function unfit(){var b=document.querySelector('.invoice-box');if(b)b.style.zoom='';}
window.addEventListener('beforeprint',fit);window.addEventListener('afterprint',unfit);
if(window.matchMedia){var q=window.matchMedia('print');(q.addEventListener?q.addEventListener('change',function(e){e.matches?fit():unfit();}):q.addListener(function(e){e.matches?fit():unfit();}));}})();
</script>
</body>
</html>
`;
}

// print-thermal.php: 80 mm TAX INVOICE, every amount from the bill calculation (the same numbers as every other screen)
function prThermal(S, c, note = '') {
  const inv = c.invoice, rs = v => '₹' + nf(fl(v), 2), gstin = upA(ptrim(String(inv.customer_gstin ?? '')));
  const pay = m => ({ cash: 'CASH', upi: 'UPI', card: 'CARD', split: 'SPLIT' })[lowA(String(m ?? ''))] ?? upA(String(m ?? ''));
  let n = 1;
  const parts = c.parts.map(p => `<div class="item">
    <div class="item-name">${n++}. ${hq(p.name)}</div>
    <div class="row"><span>MRP</span><span>${rs(p.mrp)}</span></div>
    <div class="row"><span>Rate (excl GST)</span><span>${rs(p.rate_excl)} &nbsp;x ${p.qty}</span></div>
    <div class="row"><span>Discount ${pctTxt(p.discount_pct)}%</span><span>- ${rs(p.discount)}</span></div>
    <div class="row"><span>GST ${pctTxt(p.gst_rate)}%</span><span>${rs(p.gst)}</span></div>
    <div class="row tot"><span>Total</span><span>${rs(p.total)}</span></div>
</div>
<div class="hr"></div>
`).join('');
  const labour = c.labour.map(l => `<div class="item">
    <div class="item-name">${n++}. ${hq(l.name)}</div>
${l.free ? `    <div class="row free"><span>${upA(fsOrdinal(c.free_slot))} FREE SERVICE</span><span>FREE</span></div>
${l.original > 0 ? `    <div class="row small"><span>Labour value</span><span>${rs(l.original)} saved</span></div>\n` : ''}` : `    <div class="row"><span>Labour (excl GST)</span><span>${rs(l.taxable)}</span></div>
    <div class="row"><span>GST ${l.gst_rate}%</span><span>${rs(l.gst)}</span></div>
    <div class="row tot"><span>Total</span><span>${rs(l.price)}</span></div>
`}</div>
<div class="hr"></div>
`).join('');
  const due = c.credit ? prDue(inv) : '';
  let payRows = '';
  if (c.advance > 0) {
    payRows = `<div class="row tot"><span>Advance Paid (${pay(c.advance_method)})</span><span>- ${rs(c.advance)}</span></div>\n` + (!c.paid
      ? `<div class="row tot" style="font-size:14px;"><span>BALANCE DUE</span><span>${rs(c.balance_due)}</span></div>\n`
      : `<div class="row tot"><span>Balance Paid (${pay(c.payment_method)})</span><span>${rs(Math.max(0, c.net_payable - c.advance))}</span></div>\n`);
  } else if (c.paid) payRows = `<div class="row tot"><span>Paid via</span><span>${pay(c.payment_method)}</span></div>\n`;
  if (c.paid && c.payment_method === 'split') payRows += `<div class="small">\n${[['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']].filter(([k]) => c.collected[k] > 0).map(([k, lbl]) => `    <div class="row"><span>&nbsp;&nbsp;${lbl}</span><span>${rs(c.collected[k])}</span></div>\n`).join('')}</div>\n`;
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tax Invoice ${hq(c.invoice_no)}</title>
<style>${PR_CSS.thermal}</style>
</head>
<body>
${note}
<div class="c">
    <div class="shop">BikeSurgeon</div>
    <div class="sub">SDRM AUTOMOTIVE PRIVATE LIMITED</div>
    <div class="sub">432 1ST MAIN RD, PB ROAD, DAVANAGERE-577006</div>
    <div class="sub b" style="color:#000;">GSTIN: 29ABPCS9793M1ZW</div>
</div>

<div class="hr2"></div>
<div class="c title">TAX INVOICE</div>
<div class="c invno">${hq(c.invoice_no)}</div>
<div class="hr"></div>

<div class="row"><span>Date</span><span>${hq(inv.date ?? '')}</span></div>
${!empty(inv.time) ? `<div class="row"><span>Time</span><span>${hq(inv.time)}</span></div>\n` : ''}<div class="row b"><span>Customer</span><span>${hq(upA(String(falsy(inv.customer_name) ? 'Walk-in' : inv.customer_name)))}</span></div>
${!empty(inv.customer_phone) ? `<div class="row"><span>Phone</span><span>${hq(inv.customer_phone)}</span></div>\n` : ''}${prBillTo(inv, 'thermal', false)}
${gstin !== '' ? `<div class="row"><span>GSTIN</span><span>${hq(gstin)}</span></div>\n` : ''}${c.job_card ? `<div class="row"><span>Vehicle</span><span>${hq(upA(String(c.job_card.vehicle_number ?? '')))}</span></div>\n` : ''}
<div class="hr"></div>

${parts}${labour}
<div class="row"><span>Total MRP</span><span>${rs(c.parts_sum.mrp)}</span></div>
<div class="row tot"><span>Total Discount</span><span>- ${rs(c.parts_sum.discount)}</span></div>
${c.labour.length ? `<div class="row"><span>Labour</span><span>${rs(c.labour_sum.total)}</span></div>\n` : ''}<div class="row small"><span>(GST included in total)</span><span>${rs(c.gst_total)}</span></div>
${c.special_discount > 0 ? `<div class="row tot"><span>Special Discount</span><span>- ${rs(c.special_discount)}</span></div>\n` : ''}${c.coupon_discount > 0 ? `<div class="row tot"><span>Coupon${!falsy(c.coupon_code) ? ' (' + hq(c.coupon_code) + ')' : ''}</span><span>- ${rs(c.coupon_discount)}</span></div>\n` : ''}${c.wallet_used > 0 ? `<div class="row tot"><span>Old Credits</span><span>- ${rs(c.wallet_used)}</span></div>\n` : ''}<div class="row tot"><span>Round Off</span><span>${c.round_off < 0 ? '- ' + rs(Math.abs(c.round_off)) : rs(0)}</span></div>

<div class="net"><span class="lbl">NET PAYABLE</span><span class="amt">${rs(c.net_payable)}</span></div>
<div class="words">${hq(amountWords(c.net_payable))}</div>

${payRows}${c.credit ? `<div class="row tot"><span>Payment</span><span>CREDIT (Dealer)</span></div>
${due ? `<div class="row tot"><span>Pay by</span><span>${hq(due)}</span></div>\n` : ''}<div class="stamp">CREDIT BILL</div>
` : ''}${c.paid ? '<div class="stamp">&#10003; &nbsp;PAID</div>\n' : ''}
${c.savings > 0 ? `<div class="c small b">You saved ${rs(c.savings)} on this bill</div>\n` : ''}
<div class="hr"></div>
<div class="foot">
    <div>Goods once sold will not be taken back or exchanged.</div>
    <div class="thanks">Thank you for your business!</div>
</div>

<button class="print-btn no-print" onclick="window.print()">🖨️ Print</button>
<script>
if (new URLSearchParams(window.location.search).get('autoprint') === '1') { window.onload = function () { window.print(); }; }
</script>
</body>
</html>
`;
}

// print-invoice-service.php: A5 SERVICE TAX INVOICE (svc = the service_invoice row; for a job card bill without one, its bill date)
const NEXT_KM = 2500;   // the next service: after 2500 km (Sam 18 Dec 2026)
function prService(S, svc, c, note = '') {
  const inv = c.invoice, T = S.T.bs, jcId = iv(svc.job_card_id) || c.job_card_id;
  const j = c.job_card || (T.job_card || []).find(x => iv(x.id) === jcId) || {};
  const m2 = v => nf(fl(v), 2);
  let mech = '-';
  if (!empty(j.mechanic_id)) { const mq = (T.mechanic || []).find(x => iv(x.id) === iv(j.mechanic_id)); if (mq) mech = mq.name ?? mq.mechanic_name ?? '-'; }
  // SELECT DISTINCT lc.category … JOIN: the job card's labour lines are buffered and labour_charges is scanned, so the rate-card order
  const cats = [], key = s => kNo(mtrim(String(s ?? '')).toLowerCase()), mine = new Set((T.job_labour_items || []).filter(x => iv(x.job_card_id) === jcId).map(x => key(x.labour_name)));
  for (const lc of [...(T.labour_charges || [])].sort((a, b) => iv(a.id) - iv(b.id)))
    if (lc.category != null && mtrim(String(lc.category)) !== '' && mine.has(key(lc.job_description))) { const k = upA(ptrim(String(lc.category))); if (k !== '' && !cats.includes(k)) cats.push(k); }
  // Sam 18 Dec 2026: the next service after 2500 km for every customer (it was 1000 km and 30 days). Its day: when the bike has run
  // 2500 km at the job card's daily running (5 to 120 days; none written: 25 km a day, 100 days), the day of the advisors' reminder call
  const kmd = Math.round(Number(j.daily_km_avg) || 0), nDays = kmd > 0 ? Math.min(120, Math.max(5, Math.ceil(NEXT_KM / kmd))) : NEXT_KM / 25;
  const sd = pdmy(svc.date ?? '') || pymd(svc.date ?? '') || pymd(S.today), next = dmyOf(new Date(sd.getTime() + nDays * 864e5));
  let jcDate = '-';
  if (!empty(j.created_at)) { const s = String(j.created_at), m = /^(\d{1,4})-(\d{1,2})-(\d{1,2}) (\d{1,2}):(\d{1,2}):(\d{1,2})$/.exec(s), d = (m ? mkDate(+m[1], +m[2], +m[3]) : null) || pdmy(s) || pymd(s); if (d) jcDate = dmyOf(d); }
  const odo = iv(j.odo_reading ?? 0), name = falsy(inv.customer_name ?? '') ? j.name ?? '' : inv.customer_name, phone = falsy(inv.customer_phone ?? '') ? j.phone ?? '' : inv.customer_phone;
  const gstin = upA(ptrim(String(inv.customer_gstin ?? ''))), ps = c.parts_sum, ls = c.labour_sum, slot = c.free_slot ? upA(fsOrdinal(c.free_slot)) : '';
  const payL = { cash: 'Cash', upi: 'UPI', card: 'Card', split: 'Split' }, rates = new Set(c.parts.map(p => String(p.gst_rate))), time = hq(inv.time ?? '');
  const parts = c.parts.length ? c.parts.map((p, i) => `<tr>
    <td>${i + 1}</td>
    <td class="d"><b>${hq(p.name)}</b><span class="sub">${p.part_no !== '' ? 'Part ' + hq(p.part_no) + ' · ' : ''}HSN ${hq(p.hsn)}</span></td>
    <td>${m2(p.mrp)}</td>
    <td>${m2(p.rate_excl)}</td>
    <td>${p.qty}</td>
    <td>${m2(p.discount)}<span class="pc">${pctTxt(p.discount_pct)}%</span></td>
    <td>${m2(p.gst)}${rates.size > 1 ? `<span class="pc">${pctTxt(p.gst_rate)}%</span>` : ''}</td>
    <td><b>${m2(p.total)}</b></td>
</tr>
`).join('') : '<tr><td colspan="8" style="color:#999;font-style:italic;padding:8px;">No spare parts on this invoice</td></tr>\n';
  const labour = c.labour.length ? c.labour.map((l, i) => (l.free ? `<tr class="free-row">
    <td>${i + 1}</td>
    <td class="d">${hq(l.name)}<span class="tagfree">${slot} FREE SERVICE</span></td>
    <td colspan="3">${l.original > 0 ? `<span class="strike">&#8377;${m2(l.original)}</span>` : ''}<span class="freeamt">0.00 FREE</span></td>
</tr>
` : `<tr>
    <td>${i + 1}</td>
    <td class="d">${hq(l.name)}</td>
    <td>${m2(l.taxable)}</td><td>${m2(l.gst)}</td><td><b>${m2(l.price)}</b></td>
</tr>
`)).join('') : '<tr><td colspan="5" style="color:#999;font-style:italic;padding:8px;">No labour on this invoice</td></tr>\n';
  const modes = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']].filter(([k]) => c.collected[k] > 0).map(([k, lbl]) => lbl + ' &#8377;' + m2(c.collected[k]));
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>Service Invoice ${hq(c.invoice_no)} - Bike Surgeon</title>
<style>${PR_CSS.service}</style>
</head>
<body>
${note}<div class="box">

<div class="co">
    <div class="co-name">SDRM AUTOMOTIVE PRIVATE LIMITED</div>
    <div class="co-addr">432 1ST MAIN ROAD PB ROAD, DAVANAGERE – 577006</div>
    <div class="co-gst">GSTIN: 29ABPCS9793M1ZW</div>
</div>
<div class="title">TAX INVOICE SERVICE</div>

<div class="top">
    <img src="/logo.svg" alt="Bike Surgeon">
    <div class="meta">
        Invoice No:<br><span class="no">${hq(c.invoice_no)}</span><br>
        <b>Date:</b> ${hq(dmyOf(sd))}<br>
        <b>Time:</b> ${falsy(time) ? '-' : time}
    </div>
</div>

<div class="det">
    <div class="det-h"><div>&#128100; Customer Details</div><div>&#127949; Vehicle Details</div></div>
    <div class="det-b">
        <div class="col">
            <div class="r"><span>Customer Name</span><span>${hq(name)}</span></div>
            <div class="r"><span>Contact No.</span><span>${hq(phone)}</span></div>
${prBillTo(inv, 'r', true, gstin)}
${gstin !== '' ? `            <div class="r"><span>Customer GSTIN</span><span class="veh">${hq(gstin)}</span></div>\n` : ''}            <div class="r"><span>City</span><span>Davanagere</span></div>
            <div class="r"><span>State</span><span>Karnataka (29)</span></div>
            <div class="r"><span>Technician</span><span>${hq(mech)}</span></div>
            <div class="r"><span>Service Package</span><span>${hq(j.service_package ?? '-')}</span></div>
        </div>
        <div class="col">
            <div class="r"><span>Reg. Number</span><span class="veh">${hq(upA(String(j.vehicle_number ?? '-')))}</span></div>
            <div class="r"><span>Vehicle Make</span><span>${hq(j.make ?? '-')}</span></div>
            <div class="r"><span>Vehicle Model</span><span>${hq(j.model ?? '-')}</span></div>
            <div class="r"><span>Job Card No.</span><span>${jcId}</span></div>
            <div class="r"><span>Job Card Date</span><span>${hq(jcDate)}</span></div>
            <div class="r"><span>Type of Service</span><span>${hq(cats.length ? cats.join(', ') : 'GENERAL SERVICE')}</span></div>
            <div class="r"><span>ODO Reading</span><span>${odo > 0 ? nf(odo, 0) + ' km' : '-'}</span></div>
            <div class="r"><span>Fuel Level</span><span>${hq(j.fuel_level ?? '-')}</span></div>
        </div>
    </div>
    <div class="next">&#128276; Next Service Due: ${hq(next)}${odo > 0 ? ` &nbsp;|&nbsp; Next Service KM: ${nf(odo + NEXT_KM, 0)} km` : ''}</div>
</div>

${c.free_service ? `<div class="free-banner">
    <div class="l">&#127873; FREE SERVICE CLAIM — ${slot} FREE SERVICE</div>
    <div class="rr">${c.free_slot} of 3 used &middot; ${3 - c.free_slot} remaining<br>General Servicing labour &#8377;0</div>
</div>
` : ''}
<!-- PARTS -->
<div class="sec">PARTS &amp; PRODUCTS</div>
<table>
<thead><tr>
    <th style="width:5%">NO</th><th style="width:33%">DESCRIPTION</th><th style="width:9%">MRP</th>
    <th style="width:10%">Rate<small>(excl GST)</small></th><th style="width:6%">QTY</th>
    <th style="width:11%">DISCOUNT</th><th style="width:10%">GST<small>${rates.size === 1 && c.parts.length ? pctTxt(c.parts[0].gst_rate) + '%' : ''}</small></th>
    <th style="width:11%">TOTAL</th>
</tr></thead>
<tbody>
${parts}</tbody>
${c.parts.length ? `<tfoot><tr>
    <td colspan="2" style="text-align:right;padding-right:8px;">TOTAL</td>
    <td>${m2(ps.mrp)}</td><td></td><td>${ps.qty}</td>
    <td>${m2(ps.discount)}</td><td>${m2(ps.gst)}</td><td>${m2(ps.total)}</td>
</tr></tfoot>
` : ''}</table>

<!-- LABOUR -->
<div class="sec">LABOUR CHARGES</div>
<table>
<thead><tr>
    <th style="width:5%">NO</th><th style="width:56%">LABOUR DESCRIPTION</th>
    <th style="width:13%">Rate<small>(excl GST)</small></th><th style="width:12%">GST<small>${LABOUR_GST}%</small></th>
    <th style="width:14%">TOTAL (&#8377;)</th>
</tr></thead>
<tbody>
${labour}</tbody>
${c.labour.length ? `<tfoot><tr>
    <td colspan="2" style="text-align:right;padding-right:8px;">TOTAL LABOUR</td>
    <td>${m2(ls.taxable)}</td><td>${m2(ls.gst)}</td><td>${m2(ls.total)}</td>
</tr></tfoot>
` : ''}</table>

<!-- SUMMARY -->
<div class="sum-wrap"><div style="width:300px;">
<div class="sum">
${c.parts.length ? `    <div class="r"><span>Parts MRP Total</span><span>&#8377;${m2(ps.mrp)}</span></div>
${ps.discount > 0 ? `    <div class="r disc"><span>Item Discount</span><span>- &#8377;${m2(ps.discount)}</span></div>\n` : ''}    <div class="r"><span>Parts Total <small>(GST &#8377;${m2(ps.gst)} included)</small></span><span>&#8377;${m2(ps.total)}</span></div>
` : ''}    <div class="r"><span>Labour Charges <small>(GST &#8377;${m2(ls.gst)} included)</small></span><span>&#8377;${m2(ls.total)}</span></div>
${c.free_service && ls.free_saved > 0 ? `    <div class="r freer"><span>&#127873; ${fsOrdinal(c.free_slot)} Free Service (General Servicing)</span><span>&#8377;${m2(ls.free_saved)} saved</span></div>\n` : ''}${c.coupon_discount > 0 ? `    <div class="r disc"><span>Coupon${!falsy(c.coupon_code) ? ' (' + hq(c.coupon_code) + ')' : ''} — ${c.coupon_apply_to === 'parts' ? 'Parts' : 'Labour'}</span><span>- &#8377;${m2(c.coupon_discount)}</span></div>\n` : ''}${c.special_discount > 0 ? `    <div class="r disc"><span>Special Discount</span><span>- &#8377;${m2(c.special_discount)}</span></div>\n` : ''}${c.wallet_used > 0 ? `    <div class="r disc"><span>Old Credits</span><span>- &#8377;${m2(c.wallet_used)}</span></div>\n` : ''}    <div class="r rnd"><span>Round Off</span><span>${c.round_off < 0 ? '- &#8377;' + m2(Math.abs(c.round_off)) : '&#8377;0.00'}</span></div>
    <div class="r net"><span>NET PAYABLE</span><span>&#8377;${m2(c.net_payable)}</span></div>
${c.advance > 0 ? `    <div class="r adv"><span>Advance Paid (${payL[c.advance_method] ?? upA(c.advance_method)})</span><span>- &#8377;${m2(c.advance)}</span></div>
${!c.paid ? `    <div class="r bal"><span>BALANCE DUE</span><span>&#8377;${m2(c.balance_due)}</span></div>\n` : ''}` : ''}</div>
<div class="words">${hq(amountWords(c.net_payable))}</div>
${c.savings > 0 ? `<div class="saved">Total savings on this bill: &#8377;${m2(c.savings)}</div>\n` : ''}${c.paid ? `<div class="paidline">&#10003; Paid — ${modes.join(' + ')}</div>\n` : ''}</div></div>

<div class="terms">
    <b>TERMS AND CONDITIONS:</b>
    <ul>
        <li>Goods once sold will not be taken back or exchanged.</li>
        <li>Customer is requested to remove all personal belongings before handing over the vehicle.</li>
        <li>Customer must verify the bike condition and take a test ride at the time of delivery.</li>
        <li>Additional repairs or spare parts will be carried out only after customer approval.</li>
        <li>This invoice is system generated and requires seal and signature.</li>
    </ul>
</div>

</div>
<button class="print-button no-print" onclick="window.print()">Print Invoice</button>
</body>
</html>
`;
}
const PR_MISS = t => ({ status: 404, html: `<h3 style="font-family:sans-serif;padding:20px;">${t}</h3>` });
// /api/billing/print/{thermal|invoice|service|bill}?id= : a login sees the bills of the businesses it sees in All invoices
function billPrintHtml(S, kind, q, me = {}) {
  const A = invAccess(me.role || 'owner'), id = iv(q.id || 0);
  let c = null, si = null;
  if (kind === 'service') { si = id ? prSvc(S).byId.get(id) : null; if (!si) return PR_MISS('Service invoice not found'); c = iv(si.invoice_id) > 0 ? S.bs.get(iv(si.invoice_id)) : null; if (!c) return PR_MISS('No bill is linked to this service invoice yet.'); }
  else { c = id ? S.bs.get(id) : null; if (!c) return PR_MISS('Invoice not found'); }
  if (!A.biz.includes(c.kind === 'service' ? 'service' : 'pharma')) return { status: 403, html: '<h3 style="font-family:sans-serif;padding:20px;">Your login cannot print this bill.</h3>' };
  if (kind === 'service') return { html: prService(S, si, c) };
  if (kind === 'invoice') return { html: prA5(S, c) };
  if (kind === 'thermal') return { html: prThermal(S, c) };
  const note = prNote(c);                                                                                 // bill: the print All invoices opens
  if (c.job_card_id > 0) return { html: prService(S, prSvc(S).byInv.get(c.id) || { id: 0, invoice_id: c.id, job_card_id: c.job_card_id, date: c.invoice.date ?? '' }, c, note) };
  return { html: c.credit ? prA5(S, c, note) : prThermal(S, c, note) };
}
// The dashboard graphs. The billing's own 30-day graph (chart_data.php) added up the item prices and the rate-card labour of paid bills only:
// no discount, no dealer credit, no Moto Lab. Here it is the Profit & loss (Business report) way: paid + dealer credit bills, the net bill amount,
// on the day the bill was paid (else its bill date); profit = sales − cost of the parts. Last 30 days, and last 12 months by month.
function chartApi(S) {
  return memo(S, 'chart', () => {
    const t = pymd(S.today), at = (mo, d) => ymdOf(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + mo, d)));
    const from = at(-11, 1), SS = brSales(S, from, S.today), ML = brMotolab(S, from, S.today);
    const z = () => ({ service: [0, 0, 0], pharma: [0, 0, 0], motolab: [0, 0, 0] });                                               // [sales, cost, bills] in paise
    const days = new Map(), months = new Map();
    for (let i = 29; i >= 0; i--) days.set(at(0, t.getUTCDate() - i), z());
    for (let i = 11; i >= 0; i--) months.set(at(-i, 1).slice(0, 7), z());
    const add = (b, k) => { for (const x of [days.get(b.date), months.get(b.date.slice(0, 7))]) if (x) { x[k][0] += b.net; x[k][1] += b.cost; x[k][2]++; } };
    for (const b of SS.bills) add(b, b.biz === 'Service' ? 'service' : 'pharma');
    for (const b of ML.bills) add(b, 'motolab');
    const out = x => Object.fromEntries(Object.entries(x).map(([k, [s, c, n]]) => [k, [brR(s), brR(s - c), n]]));               // [sales, profit, bills] in rupees
    const sum = list => list.reduce((a, x) => { for (const k of Object.keys(a)) for (let i = 0; i < 3; i++) a[k][i] += x[k][i]; return a; }, z());
    const dow = d => pymd(d).getUTCDay();
    return {
      today: S.today, ml_ok: S.mlOk, ml_error: S.mlOk ? '' : S.mlError || 'The Moto Lab database could not be read.',
      days: [...days].map(([d, x]) => ({ key: d, label: +d.slice(8) + ' ' + MON3[+d.slice(5, 7) - 1], sun: dow(d) === 0, today: d === S.today, ...out(x) })),
      days_total: out(sum([...days.values()])),
      months: [...months].map(([ym, x]) => ({ key: ym, label: MON3[+ym.slice(5) - 1] + ' ' + ym.slice(0, 4), part: ym === S.today.slice(0, 7), ...out(x) })),
      months_total: out(sum([...months.values()])), built: S.builtAt || '' };
  });
}
/* ============================== Live floor: the bays and their cameras ============================== */
// Sam 29 Nov: "no video in live streaming". The bays are the mechanic panel's `bay` table of the billing (name, camera
// link = an HLS playlist on the camera server, http). A bay is in use while a job card has bay_id = the bay and status
// ONGOING (mechanic panel job-details.php); the mechanic is mechanic.name of job_card.mechanic_id. The camera links stay
// on this server: the page plays /api/live/cam/<bay id>/index.m3u8, which this server fetches from the camera, because
// a browser does not play an http camera inside the https ERP.
const natKey = s => String(s).toUpperCase().replace(/\d+/g, d => d.padStart(8, '0'));
const camLink = b => { const u = ptrim(b && b.url != null ? b.url : ''); if (!/^https?:\/\/[^\s]+$/i.test(u)) return null; try { return new URL(u); } catch { return null; } };
// Many job cards stay ONGOING for weeks (never closed in the billing): a bay counts as busy only for one that went into
// it today or yesterday (mechanic_assigned_at, else initiated_at, else created_at, which has two date formats); the older
// ones are counted apart (old), not shown as the vehicle in the bay.
function liveBaysApi(S) {
  return memo(S, 'live:bays', () => {
    const mech = new Map((S.T.bs.mechanic || []).map(m => [iv(m.id), ptrim(m.name ?? '') || ptrim(m.mechanic_name ?? '')]));
    const t0 = strtotime(S.today), yday = t0 == null ? S.today : dateOf('Y-m-d', t0 - 86400);
    const inBay = new Map(), old = new Map();
    for (const j of S.T.bs.job_card || []) {
      if (upA(ptrim(j.status ?? '')) !== 'ONGOING') continue;
      const b = iv(j.bay_id ?? 0); if (b <= 0) continue;
      const ts = [j.mechanic_assigned_at, j.initiated_at, j.created_at].map(x => (empty(x) ? null : strtotime(x))).find(x => x != null);
      const day = ts == null ? '' : dateOf('Y-m-d', ts);
      if (day < yday) { old.set(b, (old.get(b) || 0) + 1); continue; }
      if (!inBay.has(b)) inBay.set(b, []);
      inBay.get(b).push({ id: iv(j.id), plate: ptrim(j.vehicle_number ?? ''), model: [ptrim(j.make ?? ''), ptrim(j.model ?? '')].filter(Boolean).join(' '),
        mech: mech.get(iv(j.mechanic_id ?? 0)) || '', since: ts == null ? '' : dateOf('Y-m-d H:i', ts), stream: upA(ptrim(j.stream_status ?? '')) !== 'STOPPED' });
    }
    const bays = (S.T.bs.bay || []).map(b => ({ id: iv(b.id), name: ptrim(b.name ?? '') || `Bay ${iv(b.id)}`, cam: !!camLink(b),
      jobs: (inBay.get(iv(b.id)) || []).sort((x, y) => y.id - x.id), old: old.get(iv(b.id)) || 0 }));
    for (const b of bays) b.busy = b.jobs.length > 0;
    bays.sort((a, b) => (natKey(a.name) < natKey(b.name) ? -1 : natKey(a.name) > natKey(b.name) ? 1 : a.id - b.id));
    return { bays, busy: bays.filter(b => b.busy).length, cams: bays.filter(b => b.cam).length, old: bays.reduce((n, b) => n + b.old, 0),
      unread: (S.missing || []).includes('bs.bay'), built: S.builtAt };
  });
}
// A file of a bay's camera: '' = its playlist (bay.url); else a file next to it (a piece of video or a playlist inside
// it), only plain names in the playlist's own folder, so this server never asks any other address.
const CAM_FILE = /\.(m3u8|ts|m4s|mp4|aac|vtt)$/i;
function camTarget(S, id, p = '') {
  const b = (S.T.bs.bay || []).find(x => iv(x.id) === iv(id)), base = camLink(b);
  if (!base) return null;
  if (!p) return { base, url: base };
  if (typeof p !== 'string' || p.length > 300 || !/^[A-Za-z0-9_\-.\/]+$/.test(p) || p.startsWith('/') || p.split('/').some(x => x === '' || x === '.' || x === '..') || !CAM_FILE.test(p)) return null;
  const dir = new URL('.', base), url = new URL(p, dir);
  return url.origin === base.origin && url.pathname.startsWith(dir.pathname) ? { base, url } : null;
}
// A playlist from the camera with each of its links turned into one of ours (relative, so it also works through the
// front door): a playlist inside it -> sub.m3u8?p=..., a piece of video -> seg?p=... A link to anywhere else stays as it is.
function camRewrite(text, from, base) {
  const dir = new URL('.', base);
  const ours = uri => {
    let t; try { t = new URL(String(uri).trim(), from); } catch { return null; }
    if (t.origin !== base.origin || !t.pathname.startsWith(dir.pathname)) return null;
    let rel; try { rel = decodeURIComponent(t.pathname.slice(dir.pathname.length)); } catch { return null; }
    if (!rel || !CAM_FILE.test(rel)) return null;
    return `${/\.m3u8$/i.test(rel) ? 'sub.m3u8' : 'seg'}?p=${encodeURIComponent(rel)}`;
  };
  return String(text).split(/\r?\n/).map(line => {
    if (!line.trim()) return line;
    if (line.startsWith('#')) return line.replace(/URI="([^"]*)"/g, (m, u) => { const r = ours(u); return r ? `URI="${r}"` : m; });
    return ours(line) || line;
  }).join('\n');
}
// GET one file of the camera (no redirects followed): resolves with the response, or fails with code ETIMEDOUT etc.
function camGet(url, ms = 8000) {
  return new Promise((ok, no) => {
    const lib = url.protocol === 'https:' ? require('node:https') : require('node:http');
    const r = lib.get(url, { headers: { 'user-agent': 'bike-surgeon-erp', accept: '*/*' } }, ok);
    r.setTimeout(ms, () => r.destroy(Object.assign(new Error('The camera did not answer in time.'), { code: 'ETIMEDOUT' })));
    r.on('error', no);
  });
}
async function camText(url, ms, max = 2e6) {
  const r = await camGet(url, ms);
  if (r.statusCode !== 200) { r.resume(); return { code: r.statusCode, text: '' }; }
  r.setEncoding('utf8'); let text = '';
  for await (const c of r) { text += c; if (text.length > max) { r.destroy(); return { code: 413, text: '' }; } }
  return { code: 200, text };
}
const camWhy = e => (e.code === 'ETIMEDOUT' ? 'no answer in 8 seconds' : e.code === 'ECONNREFUSED' ? 'the camera server refused the connection'
  : e.code === 'EHOSTUNREACH' || e.code === 'ENETUNREACH' ? 'the camera server cannot be reached' : e.code === 'ENOTFOUND' ? 'the camera address is not known' : String(e.code || e.message || e).slice(0, 80));
const camCode = c => (c === 404 ? 'not streaming now (404)' : c === 413 ? 'the video list is too big' : `the camera answered ${c}`);
// The page's camera files: {status, type, text} for a playlist, {status, res} (the camera's response, to pipe) for a piece
async function liveCam(id, file, p = '') {
  const S = await snapshot();
  const t = camTarget(S, id, file === 'index' ? '' : p);
  if (!t || (file === 'sub' && !/\.m3u8$/i.test(p)) || (file === 'seg' && /\.m3u8$/i.test(p))) return { status: 404, error: t ? 'No such camera file.' : 'This bay has no camera link.' };
  try {
    if (file === 'seg') {
      const r = await camGet(t.url, 15000);
      if (r.statusCode !== 200) { r.resume(); return { status: r.statusCode === 404 ? 404 : 502, error: camCode(r.statusCode) }; }
      return { status: 200, res: r };
    }
    const { code, text } = await camText(t.url, 8000);
    if (code !== 200) return { status: code === 404 ? 404 : 502, error: camCode(code) };
    if (!text.startsWith('#EXTM3U')) return { status: 502, error: 'The camera did not send a video list.' };
    return { status: 200, type: 'application/vnd.apple.mpegurl', text: camRewrite(text, t.url, t.base) };
  } catch (e) { return { status: e.code === 'ETIMEDOUT' ? 504 : 502, error: `The camera: ${camWhy(e)}.` }; }
}
// For bs-erp-update.sh: does each bay's camera answer this server? [{name, ok, ms, why}]
async function liveCheck() {
  let S; try { S = await snapshot(); } catch (e) { return { bays: [], why: 'the billing could not be read: ' + String(e.message).slice(0, 120) }; }
  if ((S.missing || []).includes('bs.bay')) return { bays: [], why: 'this database login cannot read the bay table' };
  const list = (S.T.bs.bay || []).map(b => ({ name: ptrim(b.name ?? '') || `Bay ${iv(b.id)}`, url: camLink(b) })).sort((a, b) => (natKey(a.name) < natKey(b.name) ? -1 : 1));
  const bays = await Promise.all(list.map(async b => {
    const t0 = Date.now();
    if (!b.url) return { name: b.name, ok: false, ms: 0, why: 'no camera link in the billing' };
    try {
      const { code, text } = await camText(b.url, 8000, 1e6);
      const ok = code === 200 && text.startsWith('#EXTM3U');
      return { name: b.name, ok, ms: Date.now() - t0, why: ok ? '' : code !== 200 ? camCode(code) : 'the camera did not send a video list' };
    } catch (e) { return { name: b.name, ok: false, ms: Date.now() - t0, why: camWhy(e) }; }
  }));
  return { bays, why: bays.length ? '' : 'the bay table is empty' };
}

/* ============================== the staff incentives (the attendance app's Incentives page, Sam 1 Dec) ============================== */
// GET /api/feed/incentives?month=YYYY-MM (routes.js, X-Att-Key): the numbers behind each incentive of the month, worked out
// from the same job cards and bills as the reports. Per mechanic and advisor: job cards completed, 5-star share of the
// answered feedback calls, comebacks ("problem not solved"), repeat customers (credited to the mechanic and the advisor of
// the vehicle's earlier job card). Bike Pharma: the counter bills (sales, margin, each billing login's sales) and the dealer
// dues paid by their due date. The Moto Lab: sales without GST. Sam 2 Dec 9:35-9:46 IST: each person's job cards of the month
// and the vehicles that came back within INC_BACK_DAYS (a comeback, apart from the feedback calls, which are not real calls
// now), the paid service bills (the service manager's target) and the parts in stock with a purchase price and a margin
// (the Bike Pharma manager's data). Names and counts only, no customer phone goes out.
const incPlate = v => upA(String(v ?? '')).replace(/[^A-Z0-9]/g, '');
const incPh = v => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const incYmd = (y, m, d) => (y >= 2000 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad2(m)}-${pad2(d)}` : '');
function incJcDay(j) {                                               // the job card's own day: its dd, mm, yy, else created_at
  let y = iv(j.yy); if (y > 0 && y < 100) y += 2000;
  const own = incYmd(y, iv(j.mm), iv(j.dd)); if (own) return own;
  const s = String(j.created_at ?? ''); let t = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (t) return incYmd(+t[1], +t[2], +t[3]);
  t = /^(\d{1,2})-(\d{1,2})-(\d{4})/.exec(s); return t ? incYmd(+t[3], +t[2], +t[1]) : '';
}
const incAddDays = (ymd, n) => { const t = pymd(ymd); t.setUTCDate(t.getUTCDate() + n); return ymdOf(t); };
const incBrand = v => upA(String(v ?? '')).replace(/[^A-Z0-9]+/g, ' ').trim();          // "Royal  Enfield" -> "ROYAL ENFIELD"
const INC_BACK_DAYS = 15;                                            // a vehicle back within 15 days of its completed job card = a comeback
function incentiveFeed(S, month) {
  return memo(S, 'inc:' + month, () => {
    const [Y, Mo] = month.split('-').map(Number), from = `${month}-01`, dim = new Date(Date.UTC(Y, Mo, 0)).getUTCDate(), to = `${month}-${pad2(dim)}`;
    const upto = S.today < to ? S.today : to, day = S.today < from ? 0 : S.today > to ? dim : iv(S.today.slice(8, 10));
    const rup = p => rp(p / 100, 2);
    // the people of the billing
    const st = v => upA(ptrim(v ?? ''));
    const mech = new Map((S.T.bs.mechanic || []).map(m => [iv(m.id), { id: iv(m.id), name: ptrim(m.name ?? '') || ptrim(m.mechanic_name ?? '') || `Mechanic ${iv(m.id)}`, phone: incPh(m.phone), status: st(m.status) }]));
    const adv = new Map((S.T.bs.service_adviser || []).map(a => [iv(a.id), { id: iv(a.id), name: ptrim(a.name ?? '') || `Advisor ${iv(a.id)}`, phone: incPh(a.phone), status: st(a.status) }]));
    // each job card's latest answered feedback call (call status Connected)
    const fb = new Map();
    for (const f of S.T.bs.feedback_calls || []) {
      if (lowA(ptrim(f.call_status ?? '')) !== 'connected') continue;
      const k = iv(f.job_card_id), o = k ? fb.get(k) : null;
      if (k && (!o || iv(f.id) > iv(o.id))) fb.set(k, f);
    }
    const jcs = [];
    for (const j of S.T.bs.job_card || []) {
      const id = iv(j.id); if (id <= 0) continue;
      const done = st(j.status).startsWith('COMPLETED'), own = incJcDay(j), c = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(j.completed_at ?? ''));
      const vno = upA(ptrim(j.vehicle_number ?? '')), ph = incPh(j.phone), a = iv(j.created_by);
      if (a > 0 && !adv.has(a)) adv.set(a, { id: a, name: ptrim(j.created_by_name ?? '') || `Advisor ${a}`, phone: '', status: '' });
      jcs.push({ id, done, day: own, cday: done ? ((c && incYmd(+c[1], +c[2], +c[3])) || own) : '', key: incPlate(vno) || (ph ? 'P' + ph : ''), vno: vno || '—', mech: iv(j.mechanic_id), adv: a,
        cust: ptrim(j.name ?? '').slice(0, 40), model: ptrim([j.make, j.model].filter(x => ptrim(x ?? '') !== '').join(' ')).slice(0, 40), what: ptrim(j.service_type ?? '').split('(')[0].trim().slice(0, 40) });
    }
    jcs.sort((a, b) => a.id - b.id);
    const out = { mechanic: new Map(), adviser: new Map() };
    const one = (kind, pid) => { let o = out[kind].get(pid); if (!o) out[kind].set(pid, o = { vehicles: 0, rated: 0, five: 0, comebacks: 0, repeat: 0, back: 0, cb: [], rep: [], jobs: [], bk: [] }); return o; };
    const nameOf = (kind, pid) => { const p = (kind === 'mechanic' ? mech : adv).get(pid); return p ? p.name : (pid > 0 ? `#${pid}` : '—'); };
    for (const j of jcs) {
      if (!j.done || !j.cday || j.cday < from || j.cday > to) continue;
      const f = fb.get(j.id), r = f ? iv(f.overall_rating) : 0;
      for (const [kind, pid] of [['mechanic', j.mech], ['adviser', j.adv]]) {
        if (pid <= 0) continue;
        const o = one(kind, pid); o.vehicles++;
        if (o.jobs.length < 200) o.jobs.push({ jc: j.id, vehicle: j.vno, done: j.cday, cust: j.cust, model: j.model, what: j.what });
        if (r > 0) { o.rated++; if (r >= 5) o.five++; }
      }
      if (f && j.mech > 0 && lowA(ptrim(f.issue_resolved ?? '')) === 'no') {
        const o = one('mechanic', j.mech); o.comebacks++;
        if (o.cb.length < 40) o.cb.push({ jc: j.id, vehicle: j.vno, done: j.cday, called: String(f.called_at ?? '').slice(0, 10), stars: r, note: ptrim(f.complaint ?? '').slice(0, 120) });
      }
    }
    // comebacks by return (Sam 2 Dec 9:46 IST: the feedback calls are not real calls now): a job card completed this month whose
    // vehicle has a new job card on a later day within INC_BACK_DAYS; it goes to the mechanic of the completed one
    const byKey = new Map();
    for (const j of jcs) if (j.key && j.day) { if (!byKey.has(j.key)) byKey.set(j.key, []); byKey.get(j.key).push(j); }
    for (const j of jcs) {
      if (!j.done || !j.cday || j.cday < from || j.cday > to || j.mech <= 0 || !j.key) continue;
      const lim = incAddDays(j.cday, INC_BACK_DAYS), nx = (byKey.get(j.key) || []).find(x => x.id !== j.id && x.day > j.cday && x.day <= lim);
      if (!nx) continue;
      const o = one('mechanic', j.mech); o.back++;
      if (o.bk.length < 40) o.bk.push({ jc: j.id, vehicle: j.vno, done: j.cday, cust: j.cust, again: { jc: nx.id, day: nx.day, what: nx.what, adv: nameOf('adviser', nx.adv) } });
    }
    // repeat customers: a vehicle with a job card made this month whose last completed job card before this month (in the 12
    // months before, and more than INC_BACK_DAYS before: sooner is a comeback) was someone's work: its mechanic and its advisor
    // get the repeat customer, once a vehicle a month
    const prev = new Map(), seen = new Set();
    for (const j of jcs) if (j.done && j.key && j.cday && j.cday < from) { const p = prev.get(j.key); if (!p || j.cday > p.cday || (j.cday === p.cday && j.id > p.id)) prev.set(j.key, j); }
    for (const j of jcs) {
      if (!j.key || !j.day || j.day < from || j.day > to || seen.has(j.key)) continue;
      const p = prev.get(j.key); if (!p || p.cday < incAddDays(j.day, -365) || j.day <= incAddDays(p.cday, INC_BACK_DAYS)) continue;
      seen.add(j.key);
      const row = { vehicle: j.vno, cust: j.cust, model: j.model, earlier: { jc: p.id, day: p.cday, adv: nameOf('adviser', p.adv), mech: nameOf('mechanic', p.mech), what: p.what },
        now: { jc: j.id, day: j.day, adv: nameOf('adviser', j.adv), done: j.done, what: j.what } };
      for (const [kind, pid] of [['mechanic', p.mech], ['adviser', p.adv]]) {
        if (pid <= 0) continue;
        const o = one(kind, pid); o.repeat++; if (o.rep.length < 60) o.rep.push(row);
      }
    }
    // Bike Pharma: the counter bills (no job card), paid or on dealer credit, at the bill total of the Sales Report; the cost of
    // a part without a purchase price is its selling price (no profit), so the margin is never shown higher than it is. Sam 2 Dec
    // 8:55 IST: the Bike Pharma manager's ₹5 lakh target shows the counter sale and the wholesale apart (types, as the Sales Report)
    const cost = brCost(S), by = new Map(), names = new Map(), dayOf = memo(S, 'inc:days', () => new Map(S.bsDay));
    let sales = 0, costP = 0, bills = 0, noCost = 0;
    const types = { regular: [0, 0], mechanic: [0, 0], wholesale: [0, 0], credit: [0, 0] };   // by customer type, as the Sales Report
    const from120 = incAddDays(from, -120);
    for (const id of inRange(S.bsDay, from120 < from ? from120 : from, upto)) {
      const c = S.bs.get(id); if (!c || c.kind === 'service' || (!c.paid && !c.credit)) continue;
      const who = ptrim(c.invoice.created_by_name ?? ''), k = lowA(who), d = dayOf.get(id) || '';
      if (who !== '') { const n = names.get(k) || { name: who, bills: 0 }; n.bills++; names.set(k, n); }
      if (d < from) continue;
      const net = brP(c.net_payable); let bc = 0;
      for (const l of c.parts) {
        const u = l.product_id > 0 ? (cost.get(l.product_id) || NOCOST)[0] : 0;
        if (u > 0) bc += brP(u * l.qty); else { const t = brP(l.total); bc += t; noCost += t; }
      }
      sales += net; costP += bc; bills++;
      const ty = types[pharmaType(c)]; ty[0]++; ty[1] += net;
      const x = by.get(k) || { name: who || '(no name)', sales: 0, bills: 0 }; x.sales += net; x.bills++; by.set(k, x);
    }
    // dealer dues whose due date falls in the month (up to today): the share paid by its due date (notes not cancelled)
    const paidBy = new Map();
    for (const a of S.T.bs.dealer_credit_alloc || []) {
      const n = S.notes.get(iv(a.note_id)); if (!n || Number(n.cancelled) !== 0) continue;
      const k = iv(a.invoice_id); if (!paidBy.has(k)) paidBy.set(k, []); paidBy.get(k).push([String(n.note_date ?? '').slice(0, 10), cents(a.amount)]);
    }
    let due = 0, onTime = 0, dueBills = 0;
    for (const b of dlCreditBills(S)) {
      const dd = String(b.due).slice(0, 10); if (dd < from || dd > upto) continue;
      const net = brP(b.net); if (net <= 0) continue;
      let p = 0; for (const [nd, amt] of paidBy.get(b.id) || []) if (nd && nd <= dd) p += amt;
      dueBills++; due += net; onTime += Math.min(net, p);
    }
    // Bike Pharma by brand (Sam 2 Dec: the counters are brand-wise, as the billing's own Daily Order Sheet and its brand
    // limits): the parts of the month's bills, paid or on dealer credit, by the brand of the part in the parts list, on the
    // counter bills and apart on the job card bills (the workshop's parts come from the counters). A typed part has no brand.
    const byBrand = new Map();
    for (const id of inRange(S.bsDay, from, upto)) {
      const c = S.bs.get(id); if (!c || (!c.paid && !c.credit)) continue;
      const w = c.kind === 'service' ? 'w' : 'c';
      for (const l of c.parts) {
        const b = l.product_id > 0 ? incBrand((cost.get(l.product_id) || NOCOST)[3]) : '';
        const x = byBrand.get(b) || { c: 0, w: 0 }; x[w] += brP(l.total); byBrand.set(b, x);
      }
    }
    // the month's answered feedback calls of all completed job cards (the Bike Pharma manager's customer satisfaction)
    let rated = 0, five = 0;
    for (const j of jcs) {
      if (!j.done || !j.cday || j.cday < from || j.cday > to) continue;
      const r = iv((fb.get(j.id) || {}).overall_rating); if (r > 0) { rated++; if (r >= 5) five++; }
    }
    // the paid service bills of the month (the Sales Report's Bike Surgeon (Service) card): the service manager's target
    // (Sam 2 Dec 9:51 IST: "13 लाख सेल किया है सुल्तान ने, कितना लेबर"), parts and labour apart as the Sales Report
    // Sam 2 Dec 10:14 IST ("how he has reached ... proper details"): the same bills by day, by the advisor and the mechanic of the
    // job card, and by the work (the job card's service type)
    let svc = 0, svcBills = 0, svcParts = 0, svcFree = 0;
    const sDay = new Array(dim).fill(0), sDayN = new Array(dim).fill(0), sAdv = new Map(), sMech = new Map(), sWork = new Map();
    const sAdd = (m, k, name, v, pl) => { let o = m.get(k); if (!o) m.set(k, o = { name, bills: 0, sales: 0, labour: 0 }); o.bills++; o.sales += v; o.labour += v - pl; };
    for (const id of inRange(S.bsDay, from, upto)) {
      const c = S.bs.get(id); if (!c || c.kind !== 'service' || !c.paid) continue;
      const v = brP(c.net_payable), pl = brP(rdPartsLabour(c)[0]);
      svc += v; svcParts += pl; svcBills++; if (c.free_service) svcFree++;
      const d = String(dayOf.get(id) || ''), dn = d.startsWith(month) ? iv(d.slice(8, 10)) : 0;
      if (dn >= 1 && dn <= dim) { sDay[dn - 1] += v; sDayN[dn - 1]++; }
      const j = c.job_card || null, a = j ? iv(j.created_by) : 0, m = j ? iv(j.mechanic_id) : 0, w = j ? ptrim(j.service_type ?? '').split('(')[0].trim().slice(0, 40) : '';
      sAdd(sAdv, a, a > 0 ? nameOf('adviser', a) : 'No advisor on the job card', v, pl);
      sAdd(sMech, m, m > 0 ? nameOf('mechanic', m) : 'No mechanic on the job card', v, pl);
      sAdd(sWork, lowA(w) || '~', w || 'Not given', v, pl);
    }
    const sList = (m, n) => [...m.values()].sort((a, b) => b.sales - a.sales).slice(0, n).map(x => ({ name: x.name, bills: x.bills, sales: rup(x.sales), labour: rup(x.labour) }));
    // the parts list's parts in stock (Sam 2 Dec 9:41 IST: "कितने आइटम्स के ऊपर ... प्रॉफिट मार्जिन डाला हुआ है ... क्या पेंडिंग है"):
    // clean = a purchase price and a selling price above it; pending = no purchase price, or selling at or below it (the
    // biggest stock value first). Today's parts list, whatever the month.
    const stk = { parts: 0, clean: 0, no_cost: 0, no_margin: 0, value: 0, pending_value: 0, pending: [] }, pend = [];
    for (const p of S.T.bs.cms_products || []) {
      const q = fl(noComma(p.stock)); if (!(q > 0)) continue;
      const cp = fl(noComma(p.net_cost_price)), sp = fl(noComma(p.gross_selling_price)), v = brP(Math.max(0, sp) * q);
      stk.parts++; stk.value += v;
      if (cp > 0 && sp > cp) { stk.clean++; continue; }
      if (cp <= 0) stk.no_cost++; else stk.no_margin++;
      stk.pending_value += v;
      pend.push({ pno: ptrim(p.serial_no ?? '').slice(0, 30), name: ptrim(p.name ?? '').slice(0, 50), brand: ptrim(p.brand ?? '').slice(0, 24), stock: q, cost: rp(cp, 2), price: rp(sp, 2), why: cp <= 0 ? 'no purchase price' : 'no margin', v });
    }
    pend.sort((a, b) => b.v - a.v);
    stk.pending = pend.slice(0, 40).map(({ v, ...x }) => x); stk.value = rup(stk.value); stk.pending_value = rup(stk.pending_value);
    const M = mlSummary(S, from, upto);
    const per = kind => { const o = {}; for (const [pid, x] of out[kind]) o[pid] = x; return o; };
    const people = m => [...m.values()].sort((a, b) => a.id - b.id);
    return {
      ok: true, month, from, to, upto, today: S.today, days: dim, day, built: S.builtAt || '',
      missing: (S.missing || []).filter(t => ['bs.service_adviser', 'bs.feedback_calls', 'bs.job_card', 'bs.mechanic'].includes(t)),
      people: { mechanic: people(mech), adviser: people(adv) }, mechanic: per('mechanic'), adviser: per('adviser'), rating: { rated, five },
      pharma: { sales: rup(sales), cost: rup(costP), margin: sales > 0 ? rp((sales - costP) / sales * 100, 2) : null, bills, no_cost: rup(noCost),
        staff: [...by.values()].map(x => ({ name: x.name, sales: rup(x.sales), bills: x.bills })).sort((a, b) => b.sales - a.sales),
        names: [...names.values()].sort((a, b) => b.bills - a.bills),
        brands: [...byBrand].filter(([, x]) => x.c + x.w > 0).map(([b, x]) => ({ b, c: rup(x.c), w: rup(x.w) })).sort((a, b) => b.c + b.w - a.c - a.w),
        types: Object.fromEntries(Object.entries(types).map(([t, [n, v]]) => [t, { bills: n, sales: rup(v) }])),
        workshop: rup([...byBrand.values()].reduce((a, x) => a + x.w, 0)),
        collection: { bills: dueBills, due: rup(due), on_time: rup(onTime), pct: due > 0 ? rp(onTime / due * 100, 2) : null }, stock: stk },
      service: { sales: rup(svc), bills: svcBills, parts: rup(svcParts), labour: rup(svc - svcParts), free: svcFree,
        daily: sDay.map(rup), daily_bills: sDayN, adv: sList(sAdv, 30), mech: sList(sMech, 40), work: sList(sWork, 20) }, back_days: INC_BACK_DAYS,
      motolab: M.success ? { ok: true, sales: M.summary.total_sales, gst: M.summary.gst_total, net: rp(M.summary.total_sales - M.summary.gst_total, 2), bills: M.reconcile.paid_count }
        : { ok: false, error: String(M.error || 'not read') },
    };
  });
}
// The Bike Pharma counter work of the month (Sam 2 Dec: "हम कोई चीज़ नहीं देंगे ... उसमें ऑलरेडी दिया हुआ है ना सारी चीज़ें ...
// नोटिफिकेशन अटेंड कौन कर रहा है सब है ना आपके पास"), read straight from the billing per billing login name, apart from the copy
// of the bills (these tables change all day and the reports do not need them):
//   parts requests     the workshop's requests he attended (service-notifications.php): within 15 minutes (not marked
//                      missed), and each part of them marked In stock / Arranging / Arranged (the part's estimate is ready)
//   parts added        the parts he added to the parts list in the month, with a barcode or not
//   Daily Order Sheet  each line by brand and by who ordered it, received in full or not (a line received in part goes on
//                      as a carried row: it counts as received when the last of them is); lines of the last 3 days wait
// Names and counts only. A table this login cannot read gives that part an error; the rest still comes.
async function incWork(f) {
  const { from, to, today } = f, next = incAddDays(to, 1), cut = [to, incAddDays(today, -3)].sort()[0];
  const out = { people: {}, req: { ok: false, error: '' }, added: { ok: false, error: '' }, orders: { ok: false, error: '', cut, brands: [] } };
  if (!ob().on()) { const e = 'the billing link is off'; out.req.error = out.added.error = out.orders.error = e; return out; }
  const P = n => { const nm = ptrim(n ?? ''), k = lowA(nm); if (!k) return null;
    return out.people[k] || (out.people[k] = { name: nm, req: 0, on_time: 0, parts: 0, marked: 0, added: 0, barcode: 0, orders: 0, received: 0 }); };
  const inMonth = v => { const d = String(v ?? '').slice(0, 10); return d >= from && d <= to; };
  const why = e => String(e && e.message || e).replace(/\s+/g, ' ').slice(0, 160);
  const W = `pushed_at >= '${from} 00:00:00' AND pushed_at < '${next} 00:00:00'`;
  await Promise.all([
    (async () => {
      const [rq, it] = await Promise.all([
        ob().q('bs', 'service_parts_request', { id: 'id', st: 'status', at: 'pushed_at', by: 'attended_by', miss: 'is_missed', type: 'request_type' }, W),
        ob().q('bs', 'service_parts_request_items', { rid: 'request_id', st: 'item_status' }, `request_id IN (SELECT id FROM service_parts_request WHERE ${W})`)]);
      const who = new Map();
      let n = 0, open = 0;
      for (const r of rq) {
        if (!inMonth(r.at) || lowA(ptrim(r.type ?? '')) === 'return') continue;
        n++;
        const p = P(r.by);
        if (!p) { if (iv(r.miss) === 1 || String(r.st) === 'missed') open++; continue; }
        p.req++; if (iv(r.miss) !== 1) p.on_time++;
        who.set(iv(r.id), p);
      }
      for (const x of it) {
        const p = who.get(iv(x.rid)); if (!p) continue;
        p.parts++; if (['in_stock', 'arranging', 'arranged'].includes(String(x.st ?? ''))) p.marked++;
      }
      out.req = { ok: true, error: '', n, open_missed: open };
    })().catch(e => { out.req.error = why(e); }),
    (async () => {
      const ad = await ob().q('bs', 'cms_products', { by: 'added_by_name', at: 'added_at', bc: 'bar_code' }, `added_at >= '${from} 00:00:00' AND added_at < '${next} 00:00:00'`);
      let n = 0;
      for (const r of ad) {
        if (!inMonth(r.at)) continue;
        const p = P(r.by); if (!p) continue;
        n++; p.added++; if (ptrim(r.bc ?? '') !== '') p.barcode++;
      }
      out.added = { ok: true, error: '', n };
    })().catch(e => { out.added.error = why(e); }),
    (async () => {
      const rows = (await ob().q('bs', 'daily_order_sheet', { id: 'id', d: 'order_date', b: 'brand', by: 'order_placed_by', st: 'status', cf: 'carried_forward_from' },
        `order_date >= '${from}'`)).filter(r => String(r.d ?? '').slice(0, 10) >= from);
      const kid = new Map(); for (const r of rows) { const p = iv(r.cf); if (p > 0) kid.set(p, r); }
      const br = new Map();
      let n = 0;
      for (const r of rows) {
        const d = String(r.d ?? '').slice(0, 10);
        if (iv(r.cf) > 0 || d > to || d > cut) continue;                 // a carried row is the rest of an earlier line
        let x = r; for (let i = 0; i < 60 && kid.has(iv(x.id)); i++) x = kid.get(iv(x.id));
        const got = String(x.st ?? '') === 'done', b = incBrand(r.b), o = br.get(b) || { b, lines: 0, received: 0 };
        o.lines++; if (got) o.received++; br.set(b, o); n++;
        const p = P(r.by); if (p) { p.orders++; if (got) p.received++; }
      }
      out.orders = { ok: true, error: '', cut, n, brands: [...br.values()] };
    })().catch(e => { out.orders.error = why(e); }),
  ]);
  out.people = Object.values(out.people);
  return out;
}
async function incentives(month) {
  const S = await snapshot(), f = incentiveFeed(S, month);
  // Sam 11 Dec 2026: each person's comeback minus of the month (server/comeback.js), worked out by the system, nobody confirms it
  let comebacks;
  try { comebacks = require('./comeback').feed(S, month); }
  catch (e) { console.error('comebacks:', e.message); comebacks = { ok: false, error: 'The comebacks could not be worked out just now.' }; }
  return { ...f, comebacks, work: await incWork(f) };
}

const API = { sales: salesApi, invoices: invoicesApi, vendors: vendorsApi, vendor: vendorApi, dealers: dealersApi, dealer: dealerApi, pnl: pnlApi, chart: chartApi, bays: liveBaysApi };
const on = () => ob().on();
async function zoho(q = {}, me = {}) { return zohoFile(await snapshot(2500, true), q || {}, me || {}); }
async function vendorFile(q = {}) { return vendorZoho(await snapshot(2500, true), q || {}); }
async function creditNote(q = {}) { return creditNoteHtml(await snapshot(2500, true), q || {}); }
async function dealerStatement(q = {}) { return dealerStatementHtml(await snapshot(2500, true), q || {}); }
async function pnlFile(q = {}) { return pnlExcel(await snapshot(2500, true), q || {}); }
const billPrint = kind => async (q = {}, me = {}) => billPrintHtml(await snapshot(2500, true), kind, q || {}, me || {});   // a print: the bill just made must be on it
const printThermal = billPrint('thermal'), printInvoice = billPrint('invoice'), printService = billPrint('service'), printBill = billPrint('bill');
async function api(what, q = {}, me = {}) {
  if (!Object.hasOwn(API, what)) { const e = new Error('No such report.'); e.status = 404; throw e; }
  const S = await snapshot();
  return API[what](S, q || {}, me || {});
}

module.exports = { api, on, zoho, liveCam, liveCheck, liveBaysApi, camTarget, camRewrite, vendorFile, creditNote, dealerStatement, pnlFile, printThermal, printInvoice, printService, printBill, billPrintHtml, pnlApi, chartApi, pnlExcel, pnlSheets, bizReport, brCollect, brSales, brXlsx, rpm, hEven, dealerStatementHtml, vendorsApi, vendorApi, vendorZoho, dealersApi, dealerApi, creditNoteHtml, amountWords, dateRange, salesApi, invoicesApi, zohoFile, xlsxSheet, csvOf, zohoItemName, PInt, pstr, empty, billRows, billMatches, listFilters, invView, strtotime, fmtDt, timeTaken, fl, iv, rp, nf, ptrim, strToDate, natcasesort, decUnits, bsEngine, mlEngine, bsPayBucket, mlPayBucket, staffOf, useSource, snapshot, freshen, warm,
  build, sales, mlSummary, dlCreditBills, dlStatus, dlNotesInRange, dlReport, dlPaidMap, dlDealers, pharmaBreakdown, incentiveFeed, incWork, incentives, zipFiles, xlsxBuild };
