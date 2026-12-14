// The job card estimate in Sam's own format (14 Dec 2026 6:35 PM IST: "need this format to send estimate for customers so
// update that one", with his PDF "Estimate Bill | Bike Surgeon"): A5, the yellow company head, ESTIMATE BILL, "not a tax
// invoice", the logo and the estimate's numbers, the customer and vehicle details, the spare parts with HSN, MRP, discount and
// CGST/SGST, the labour, the totals, the note and the terms, and a pale ESTIMATE across the page.
// One layout (in points, A5, from the top left), drawn two ways: the PDF printed at the counter and on the job card, and the
// PNG picture sent on WhatsApp (the same layout as one long page). No packages: the PDF writes the PDF's own Helvetica and
// Courier; the picture draws the same letters from outlines (estfont.js: Arimo and Cousine have the same letter widths), so
// both come out alike. The Rupee sign, the stars, the warning signs, the two small icons and the logo are drawn as shapes.
'use strict';
const zlib = require('node:zlib');
const K = require('./estfont');

/* ============================== letters ============================== */
let FONT = null, LOGO = null;
const font = () => FONT || (FONT = JSON.parse(zlib.inflateRawSync(Buffer.from(K.F, 'base64')).toString()));
const logoData = () => LOGO || (LOGO = JSON.parse(zlib.inflateRawSync(Buffer.from(K.LOGO, 'base64')).toString()));
const STAR = 0x2605, WARN = 0x26a0, RUPEE = 0x20b9;
const ICON = new Set([STAR, WARN]);
function adv(f, cp) {
  if (ICON.has(cp)) return 1000;
  const F = font()[f];
  return (F[cp] || F[63])[0];
}
// the text as the letters can show it: every space alike, a letter the font has not = ?
function clean(s, f = 'r') {
  const F = font()[f];
  return String(s ?? '').replace(/[\t\n\r ]/g, ' ').replace(/[^\x20-\x7e]/gu, ch => {
    const cp = ch.codePointAt(0);
    return ICON.has(cp) || (F[cp] && (cp !== RUPEE || f !== 'm')) ? ch : '?';
  });
}
function tw(s, size, f = 'r', ls = 0) {
  let a = 0, n = 0;
  for (const ch of s) { a += adv(f, ch.codePointAt(0)); n++; }
  return a * size / 1000 + ls * n;
}
const ell = f => (f === 'm' ? '.' : '…');
function fit(s, w, size, f = 'r') {
  s = clean(s, f);
  if (tw(s, size, f) <= w) return s;
  let lo = 0, hi = s.length;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (tw(s.slice(0, mid).trimEnd() + ell(f), size, f) <= w) lo = mid; else hi = mid - 1; }
  return s.slice(0, lo).trimEnd() + ell(f);
}
// lines of at most w points (a word longer than a line is cut); max lines, the last one cut with …
function wrap(s, w, size, f = 'r', max = 0) {
  const parts = clean(s, f).trim().split(/( +)/), out = [];
  let cur = '';
  for (let i = 0; i < parts.length; i += 2) {
    let wd = parts[i];
    if (!wd) continue;
    const t = cur ? cur + (parts[i - 1] || ' ') + wd : wd;
    if (tw(t, size, f) <= w) { cur = t; continue; }
    if (cur) out.push(cur);
    while (wd.length > 1 && tw(wd, size, f) > w) {
      let k = wd.length - 1;
      while (k > 1 && tw(wd.slice(0, k), size, f) > w) k--;
      out.push(wd.slice(0, k)); wd = wd.slice(k);
    }
    cur = wd;
  }
  if (cur) out.push(cur);
  if (!out.length) out.push('');
  if (max && out.length > max) { const keep = out.slice(0, max); keep[max - 1] = fit(out.slice(max - 1).join(' '), w, size, f); return keep; }
  return out;
}
// a letter's outline (1000 units, y up), as path commands
const OUT = new Map();
function outline(f, cp) {
  const k = f + cp;
  let d = OUT.get(k);
  if (d) return d;
  const F = font()[f], g = F[cp] || F[63];
  d = [];
  const re = /([MLQZ])([^MLQZ]*)/g;
  let m;
  while ((m = re.exec(g[1]))) d.push([m[1], ...(m[2].trim() ? m[2].trim().split(/[ ,]+/).map(Number) : [])]);
  OUT.set(k, d);
  return d;
}
// path commands with every point moved (the commands' points come in pairs after the letter)
const mapD = (d, fn) => d.map(c => { const o = [c[0]]; for (let i = 1; i < c.length; i += 2) o.push(...fn(c[i], c[i + 1])); return o; });
const glyphD = (f, cp, x, b, size) => mapD(outline(f, cp), (gx, gy) => [x + gx * size / 1000, b - gy * size / 1000]);

/* ============================== numbers ============================== */
const R2 = v => Math.round((Number(v) || 0) * 100 + Number.EPSILON * 100) / 100;
function ind(v, dec = 2) {                                              // Indian grouping: 1,23,456.50
  const n = R2(v), [i, d] = Math.abs(n).toFixed(dec).split('.');
  const g = i.length > 3 ? i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + i.slice(-3) : i;
  return (n < 0 ? '-' : '') + g + (d ? '.' + d : '');
}
const rs = v => '₹' + ind(v);
const pct = v => String(R2(v)).replace(/\.0+$/, '');

/* ============================== shapes ============================== */
const KAP = 0.5523;
const rectD = (x, y, w, h) => [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']];
// a rectangle with round corners: r = one radius or [top left, top right, bottom right, bottom left]
function rrectD(x, y, w, h, r) {
  const [a, b, c, d] = (Array.isArray(r) ? r : [r, r, r, r]).map(v => Math.max(0, Math.min(v, w / 2, h / 2)));
  const o = [['M', x + a, y], ['L', x + w - b, y]];
  if (b) o.push(['C', x + w - b + b * KAP, y, x + w, y + b - b * KAP, x + w, y + b]);
  o.push(['L', x + w, y + h - c]);
  if (c) o.push(['C', x + w, y + h - c + c * KAP, x + w - c + c * KAP, y + h, x + w - c, y + h]);
  o.push(['L', x + d, y + h]);
  if (d) o.push(['C', x + d - d * KAP, y + h, x, y + h - d + d * KAP, x, y + h - d]);
  o.push(['L', x, y + a]);
  if (a) o.push(['C', x, y + a - a * KAP, x + a - a * KAP, y, x + a, y]);
  o.push(['Z']);
  return o;
}
function circleD(cx, cy, r) {
  const k = r * KAP;
  return [['M', cx + r, cy], ['C', cx + r, cy + k, cx + k, cy + r, cx, cy + r], ['C', cx - k, cy + r, cx - r, cy + k, cx - r, cy],
    ['C', cx - r, cy - k, cx - k, cy - r, cx, cy - r], ['C', cx + k, cy - r, cx + r, cy - k, cx + r, cy], ['Z']];
}
// the star and the warning sign inside a line of text (1 em wide), at the pen x and the baseline b
function iconPaths(cp, x, b, s, color, wc) {
  if (cp === STAR) {
    const cx = x + 0.5 * s, cy = b - 0.36 * s, R = 0.47 * s, r = R * 0.42, d = [];
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r : R; d.push([i ? 'L' : 'M', cx + q * Math.cos(a), cy + q * Math.sin(a)]); }
    d.push(['Z']);
    return [{ d, fill: color }];
  }
  const [tri, mark] = wc || [color, '#ffffff'];
  return [{ d: [['M', x + 0.5 * s, b - 0.86 * s], ['L', x + 0.98 * s, b + 0.05 * s], ['L', x + 0.02 * s, b + 0.05 * s], ['Z']], fill: tri },
    { d: rectD(x + 0.452 * s, b - 0.56 * s, 0.096 * s, 0.33 * s), fill: mark }, { d: rectD(x + 0.452 * s, b - 0.16 * s, 0.096 * s, 0.1 * s), fill: mark }];
}
// the card head's two small icons (a person, a motorbike): s = the size of the line's letters
function personPaths(x, b, s, color) {
  return [{ d: circleD(x + 0.5 * s, b - 0.66 * s, 0.2 * s), fill: color }, { d: rrectD(x + 0.14 * s, b - 0.4 * s, 0.72 * s, 0.44 * s, [0.3 * s, 0.3 * s, 0.04 * s, 0.04 * s]), fill: color }];
}
function bikePaths(x, b, s, color) {
  const w = (cx, cy) => [...circleD(cx, cy, 0.2 * s), ...circleD(cx, cy, 0.1 * s)];
  return [{ d: [...w(x + 0.2 * s, b - 0.18 * s), ...w(x + 1.0 * s, b - 0.18 * s)], fill: color, eo: true },
    { d: [['M', x + 0.2 * s, b - 0.22 * s], ['L', x + 0.42 * s, b - 0.5 * s], ['L', x + 0.78 * s, b - 0.5 * s], ['L', x + 0.66 * s, b - 0.24 * s], ['L', x + 0.46 * s, b - 0.24 * s], ['L', x + 0.3 * s, b - 0.14 * s], ['Z']], fill: color },
    { d: [['M', x + 0.74 * s, b - 0.56 * s], ['L', x + 0.84 * s, b - 0.56 * s], ['L', x + 1.04 * s, b - 0.2 * s], ['L', x + 0.96 * s, b - 0.16 * s], ['Z']], fill: color },
    { d: rectD(x + 0.68 * s, b - 0.72 * s, 0.22 * s, 0.07 * s), fill: color }];
}

/* ============================== the layout ============================== */
const PW = 419.53, PH = 595.28, M = 22.5, CW = PW - 2 * M;           // A5 and the margins of Sam's PDF
const BX = 28.5, BR = 390.7, BW = BR - BX;                              // titles and tables
const YEL = '#f1c232', INK = '#000000', DARK = '#1a1a1a', GOLD = '#c47a00', GRID = '#666666';
const PCOL = [28.5, 42.7, 84.7, 153.0, 183.0, 210.0, 225.7, 255.7, 279.7, 309.7, 335.2, 360.0, 390.7];
const LCOL = [28.5, 50.2, 303.0, 390.7];
const VALID_DAYS = 7;
const TERMS = d => ['This is an estimate only — final bill may differ based on actual parts used during service.',
  'Prices are subject to change without prior notice.', `This estimate is valid for ${d} days from the date of issue.`,
  'Additional repairs will be carried out only after customer approval.', 'GST will be applicable as per government norms on the final invoice.',
  'Work will commence only after customer approval of this estimate.'];

// e = the estimate (estimate.js of(): who, which bike, the parts and labour worked out by the bill's own calculation, the totals);
// o = { no, date, days }. long = one page as long as it needs (the WhatsApp picture). Gives the pages' drawing steps.
function layout(e, o, long) {
  const H = long ? 1e7 : PH, pages = [];
  let P = null, y = 0;
  const page = () => { P = []; pages.push(P); y = M; };
  const room = h => y + h <= H - M;
  const R = (x, yy, w, h, fill) => { if (w > 0 && h > 0) P.push({ t: 'r', x, y: yy, w, h, fill }); };
  const PATH = (d, fill, eo) => P.push({ t: 'p', d, fill, eo: !!eo });
  const HL = (x1, x2, yy, lw, c) => R(x1, yy - lw / 2, x2 - x1, lw, c);
  const VL = (x, y1, y2, lw, c) => R(x - lw / 2, y1, lw, y2 - y1, c);
  const ring = (x, yy, w, h, r, lw, c) => PATH([...rrectD(x - lw / 2, yy - lw / 2, w + lw, h + lw, r + lw / 2), ...rrectD(x + lw / 2, yy + lw / 2, w - lw, h - lw, Math.max(0, r - lw / 2))], c, true);
  const dashH = (x1, x2, yy, lw, c, on, off) => { for (let x = x1; x < x2; x += on + off) R(x, yy - lw / 2, Math.min(on, x2 - x), lw, c); };
  // text from x on the baseline b; the Rupee sign, the star and the warning sign are drawn as shapes. Gives the x after it.
  const T = (s, x, b, size, q = {}) => {
    const f = q.f || 'r', color = q.color || INK, ls = q.ls || 0;
    let run = '', rx = x, cx = x;
    const flush = () => { if (run) P.push({ t: 't', s: run, x: rx, y: b, size, f, color, ls }); run = ''; };
    for (const ch of clean(s, f)) {
      const cp = ch.codePointAt(0);
      if (cp === RUPEE || ICON.has(cp)) {
        flush();
        if (cp === RUPEE) PATH(glyphD(f, cp, cx, b, size), color);
        else for (const p of iconPaths(cp, cx, b, size, color, q.wc)) PATH(p.d, p.fill, p.eo);
      } else { if (!run) rx = cx; run += ch; }
      cx += adv(f, cp) * size / 1000 + ls;
    }
    flush();
    return cx;
  };
  const W = (s, size, q = {}) => tw(clean(s, q.f || 'r'), size, q.f || 'r', q.ls || 0);
  const TA = (s, x, b, size, q = {}) => T(s, q.al === 'c' ? x - W(s, size, q) / 2 : q.al === 'r' ? x - W(s, size, q) : x, b, size, q);
  // several pieces on one line (bold label, plain value): al l / c / r about x
  const runs = (rr, x, b, size, al, color) => {
    const tot = rr.reduce((a, [s, f]) => a + W(s, size, { f }), 0);
    let cx = al === 'c' ? x - tot / 2 : al === 'r' ? x - tot : x;
    for (const [s, f, c] of rr) cx = T(s, cx, b, size, { f, color: c || color });
  };
  // a table row: cells = [{ lines, al, f, size, lh, pad, color }] between the column edges xs; the grid in bc
  const cells = (xs, y0, h, cs, fill, bc, lw = 0.75) => {
    if (fill) R(xs[0], y0 + lw / 2, xs[xs.length - 1] - xs[0], h - lw, fill);
    cs.forEach((c, k) => {
      if (!c) return;
      const x0 = xs[k], x1 = xs[k + 1], size = c.size || 6, f = c.f || 'r', L = c.lh || size * 1.12, n = c.lines.length, pad = c.pad ?? 3.4;
      let b = y0 + (h - n * L) / 2 + L / 2 + 0.35 * size;
      for (const ln of c.lines) {
        const w = W(ln, size, { f }), room2 = x1 - x0 - (c.al === 'l' || c.al === 'r' ? pad + 1 : 2.4), sz = w > room2 ? size * room2 / w : size;
        TA(ln, c.al === 'l' ? x0 + pad : c.al === 'r' ? x1 - pad : (x0 + x1) / 2, b, sz, { f, color: c.color, al: c.al || 'c' });
        b += L;
      }
    });
    for (const x of xs) VL(x, y0, y0 + h, lw, bc);
    HL(xs[0], xs[xs.length - 1], y0 + h, lw, bc);
  };
  const head = (xs, labels, h) => {                                    // yellow, black lines
    R(xs[0], y, xs[xs.length - 1] - xs[0], h, YEL);
    HL(xs[0], xs[xs.length - 1], y, 0.75, INK);
    cells(xs, y, h, labels.map(l => ({ lines: l, f: 'b', size: 5.62, lh: 6.8 })), null, INK);
    y += h;
  };
  const foot = (xs, cs) => {                                           // the TOTAL row: a thick black line on top, grey
    const h = 16;
    R(xs[0], y + 1.5, xs[xs.length - 1] - xs[0], h - 1.5, '#f1f1f1');
    cells(xs, y + 1.5, h - 1.5, cs.map(c => c && { ...c, f: 'b', size: 6.75 }), null, GRID);
    R(xs[0] - 0.375, y, xs[xs.length - 1] - xs[0] + 0.75, 1.5, INK);
    y += h;
  };
  const sect = (title, need) => {
    if (!room(17.2 + need)) page();
    R(BX, y, BW, 14.2, '#f1f1f1'); R(BX, y, 2.2, 14.2, YEL);
    T(title, BX + 8.2, y + 9.7, 7.5, { f: 'b', color: DARK });
    y += 17.2;
  };
  const C = (s, q = {}) => ({ lines: [String(s)], ...q });

  page();
  /* ---------- the head: company, ESTIMATE BILL, not a tax invoice ---------- */
  PATH(rrectD(M, 22.5, CW, 48.7, [6, 6, 0, 0]), YEL);
  TA('SDRM AUTOMOTIVE PRIVATE LIMITED', PW / 2, 39.0, 9.75, { f: 'b', color: '#7b4f00', al: 'c', ls: 0.3 });
  TA('432 1ST MAIN ROAD PB ROAD, DAVANAGERE – 577006', PW / 2, 51.0, 6.75, { color: DARK, al: 'c' });
  TA('GSTIN: 29ABPCS9793M1ZW', PW / 2, 62.3, 7.12, { f: 'b', color: DARK, al: 'c' });
  R(M, 71.2, CW, 23.2, INK);
  TA('ESTIMATE BILL', PW / 2 + 1.1, 87.0, 11.25, { f: 'b', color: YEL, al: 'c', ls: 2.2 });
  R(M, 97.5, CW, 15, YEL);
  dashH(M, M + CW, 97.9, 0.75, '#c49000', 2.2, 1.3); dashH(M, M + CW, 112.1, 0.75, '#c49000', 2.2, 1.3);
  TA('★ THIS IS AN ESTIMATE — NOT A TAX INVOICE — PAYMENT NOT COLLECTED ★', PW / 2 + 0.75, 107.2, 6, { f: 'b', color: DARK, al: 'c', ls: 1.5 });
  /* ---------- the logo, and the estimate's numbers on the right ---------- */
  {
    const L = logoData(), [x0, y0, x1, y1] = [25.9, 289, 629, 378.7], k = 206 / (x1 - x0), ox = 27.5 - x0 * k, oy = 124 + (33 - (y1 - y0) * k) / 2 - y0 * k;
    const pt = (x, yy) => [ox + x * k, oy + yy * k];
    const poly = c => c.map((p, i) => [i ? 'L' : 'M', ...pt(p[0], p[1])]).concat([['Z']]);
    for (const [x, yy, w, h] of L.bars) { const [a, b2] = pt(x, yy); R(a, b2, w * k, h * k, '#f6c31c'); }
    for (const l of L.letters) PATH(l.c.flatMap(poly), '#3f3f3f', !!l.eo);
    for (const l of L.icon) { const c = l.c.filter(q => q.length > 2); if (c.length) PATH(c.flatMap(poly), '#3f3f3f', !!l.eo); }
  }
  [['Estimate No:', o.no], ['Ref Invoice:', e.inv > 0 ? '#' + e.inv : '-'], ['Date:', o.date], ['Job Card:', '#' + e.jc]]
    .forEach(([k, v], i) => runs([[k, 'b'], [' ' + v, 'r']], 390.7, 126.0 + i * 12.73, 7.5, 'r', INK));
  /* ---------- customer and vehicle details ---------- */
  {
    const x = 28.9, w = 361.5, top = 172.9, hh = 16, rh = 12, n = 7, mid = 209.5, lv = 112.0, rv = 292.7, h = hh + n * rh + 1.2;
    PATH(rrectD(x, top, w, hh, [4, 4, 0, 0]), YEL);
    personPaths(35.0, top + 10.7, 6.75, DARK).forEach(p => PATH(p.d, p.fill, p.eo));
    T('CUSTOMER DETAILS', 43.5, top + 10.7, 6.75, { f: 'b', color: DARK });
    bikePaths(214.8, top + 10.7, 6.75, DARK).forEach(p => PATH(p.d, p.fill, p.eo));
    T('VEHICLE DETAILS', 224.2, top + 10.7, 6.75, { f: 'b', color: DARK });
    const odo = Number(String(e.odo ?? '').replace(/[^\d.]/g, '')) || 0;
    const left = [['Customer Name', e.name], ['Contact No.', e.phone], ['City', e.city || 'Davanagere'], ['State', e.state || 'Karnataka'], ['Technician', e.tech], ['Service Package', e.pkg]];
    const right = [['Reg. Number', e.plate, GOLD], ['Vehicle Make', e.vmake], ['Vehicle Model', e.vmodel], ['Invoice Ref.', e.inv > 0 ? '#' + e.inv : '', GOLD], ['Estimate Date', o.date],
      ['ODO Reading', odo > 0 ? Math.round(odo).toLocaleString('en-US') + ' km' : ''], ['Fuel Level', String(e.fuel ?? '').trim()]];
    const side = (rows, lx, vx, vw) => rows.forEach(([k, v, c], i) => {
      const ry = top + hh + i * rh;
      R(lx + 0.4, ry, vx - lx - 0.4, rh, '#fafafa');
      T(k, lx + 4.1, ry + 7.9, 5.62, { color: '#555555' });
      T(fit(String(v ?? '').trim() || '-', vw, 6, 'b'), vx + 2, ry + 8.1, 6, { f: 'b', color: c || INK });
    });
    side(left, x, lv, mid - lv - 5); side(right, mid, rv, x + w - rv - 5);
    for (let i = 1; i < n; i++) HL(i < left.length ? x : mid, x + w, top + hh + i * rh, 0.75, '#f0f0f0');
    VL(lv, top + hh, top + hh + left.length * rh, 0.75, '#f0f0f0'); VL(rv, top + hh, top + h, 0.75, '#f0f0f0'); VL(mid, top + hh, top + h, 0.75, '#e0e0e0');
    ring(x, top, w, h, 4, 0.75, '#cccccc');
  }
  /* ---------- valid for 7 days ---------- */
  R(M, 279.0, CW, 15, DARK);
  TA(`⚠ This estimate is valid for ${o.days || VALID_DAYS} days from date of issue  |  Subject to change based on actual parts used`, PW / 2, 288.7, 6,
    { f: 'b', color: YEL, al: 'c', wc: [YEL, DARK] });
  y = 300.0;

  /* ---------- the spare parts ---------- */
  const parts = e.parts || [];
  const rates = [...new Set(parts.map(p => R2(p.rate)))], half = rates.length === 1 && rates[0] > 0 ? pct(rates[0] / 2) + '%' : '';
  const ph = [['NO.'], ['PART NO.'], ['DESCRIPTION'], ['HSN'], ['MRP'], ['QTY'], ['AMT'], ['DISC%'], ['T.AMT', '(Excl.)'], half ? ['CGST', half] : ['CGST'], half ? ['SGST', half] : ['SGST'], ['TOTAL']];
  sect('SPARE PARTS ESTIMATE', 21 + 12.7 + (parts.length === 1 ? 16 : 0));
  head(PCOL, ph, 21);
  const sum = { qty: 0, amt: 0, tamt: 0, cgst: 0, sgst: 0, total: 0 };
  parts.forEach((p, i) => {
    const no = wrap(p.no || '-', PCOL[2] - PCOL[1] - 3, 5.62, 'm', 3), ds = wrap(p.name || '-', PCOL[3] - PCOL[2] - 5, 6, 'r', 4);
    const h = Math.max(12.7, Math.max(no.length, ds.length) * 6.6 + 5.3), last = i === parts.length - 1;
    if (!room(h + (last ? 16 : 0))) { page(); head(PCOL, ph, 21); }
    cells(PCOL, y, h, [C(i + 1), { lines: no, f: 'm', size: 5.62, lh: 6.6 }, { lines: ds, al: 'l', lh: 6.6, pad: 3.4 }, C(fit(p.hsn || '-', 28, 6)), C(ind(p.mrp)), C(p.qty), C(ind(p.gross)),
      C(p.dpct > 0 ? pct(p.dpct) + '%' : '—'), C(ind(p.taxable)), C(ind(p.cgst)), C(ind(p.sgst)), C(ind(p.total), { f: 'b' })], i % 2 ? '#f9f9f9' : null, GRID);
    y += h;
    sum.qty += Number(p.qty) || 0; sum.amt += R2(p.gross); sum.tamt += R2(p.taxable); sum.cgst += R2(p.cgst); sum.sgst += R2(p.sgst); sum.total += R2(p.total);
  });
  if (parts.length) {
    foot([PCOL[0], PCOL[4], PCOL[5], PCOL[6], PCOL[7], PCOL[8], PCOL[9], PCOL[10], PCOL[11], PCOL[12]],
      [C('TOTAL', { al: 'r', pad: 1.3 }), null, C(sum.qty), C(ind(sum.amt)), null, C(ind(sum.tamt)), C(ind(sum.cgst)), C(ind(sum.sgst)), C(ind(sum.total))]);
  } else {
    cells([PCOL[0], PCOL[12]], y, 14, [C('No spare parts on this job card yet.', { color: '#555555' })], null, GRID);
    y += 14;
  }

  /* ---------- the labour ---------- */
  const lab = e.labour || [];
  y += 12;
  sect('LABOUR / SERVICE CHARGES', 14.2 + 12.7 + (lab.length === 1 ? 16 : 0));
  const lhead = () => head(LCOL, [['NO.'], ['LABOUR DESCRIPTION'], ['AMOUNT (₹)']], 14.2);
  lhead();
  lab.forEach((l, i) => {
    const ds = wrap(l.name || '-', LCOL[2] - LCOL[1] - 7.4, 6, 'r', 6), h = Math.max(12.7, ds.length * 6.75 + 4.5), last = i === lab.length - 1;
    if (!room(h + (last ? 16 : 0))) { page(); lhead(); }
    const amt = l.free ? (l.original > 0 ? `FREE (${ind(l.original)})` : 'FREE') : ind(l.price);
    cells(LCOL, y, h, [C(i + 1), { lines: ds, al: 'l', pad: 3.7, lh: 6.75 }, C(amt, { f: l.free ? 'b' : 'r' })], i % 2 ? '#f9f9f9' : null, GRID);
    y += h;
  });
  if (lab.length) foot([LCOL[0], LCOL[2], LCOL[3]], [C('TOTAL LABOUR', { al: 'r', pad: 1.3 }), C(ind(e.labourTotal))]);
  else { cells([LCOL[0], LCOL[3]], y, 14, [C('No labour on this job card yet.', { color: '#555555' })], null, GRID); y += 14; }

  /* ---------- the totals ---------- */
  {
    const rows = [['Parts Total:', rs(e.partsTotal)], ['Labour Charges:', rs(e.labourTotal)]];
    if (e.special) rows.push(['Special Discount:', '- ' + rs(e.special)]);
    if (e.coupon) rows.push(['Coupon Discount:', '- ' + rs(e.coupon)]);
    if (e.wallet) rows.push(['Wallet Used:', '- ' + rs(e.wallet)]);
    if (R2(e.round)) rows.push(['Round Off:', (e.round < 0 ? '- ' : '+ ') + rs(Math.abs(e.round))]);
    const after = e.advance > 0 ? [['Advance Paid:', rs(e.advance)], ['Balance to Pay:', rs(e.balance), 'b']] : [];
    const bh = (rows.length + after.length) * 15 + 15.7;
    y += 5.2;
    if (!room(bh)) page();
    const bx = 219.7, bw = 170.3, top = y;
    const line = ([k, v, f], i, sep) => {
      if (i % 2) R(bx, y, bw, 15, '#f9f9f9');
      T(k, bx + 6, y + 10.2, 7.12, { f: f || 'r', color: DARK }); TA(v, bx + bw - 6.8, y + 10.2, 7.12, { f: f || 'r', color: DARK, al: 'r' });
      y += 15;
      if (sep) HL(bx, bx + bw, y, 0.75, '#dddddd');
    };
    rows.forEach((r, i) => line(r, i, true));
    PATH(rrectD(bx, y, bw, 15.7, after.length ? 0 : [0, 0, 3, 3]), YEL);
    T('ESTIMATED TOTAL:', bx + 6, y + 10.9, 8.25, { f: 'b', color: INK }); TA(rs(e.total), bx + bw - 6.8, y + 10.9, 8.25, { f: 'b', color: INK, al: 'r' });
    y += 15.7;
    after.forEach((r, i) => line(r, i, i < after.length - 1));
    ring(bx, top, bw, y - top, 3, 1, YEL);
  }

  /* ---------- the note, the terms, thank you ---------- */
  {
    const nt = wrap('⚠ ESTIMATE ONLY — Amount may vary based on actual parts used  |  GST applicable on final invoice  |  Payment not collected', 361.5 - 16, 6, 'b');
    const nh = nt.length * 7.5 + 11.3;
    y += 5.6;
    if (!room(nh)) page();
    PATH(rrectD(28.9, y, 361.5, nh, 3), '#fff3cd'); ring(28.9, y, 361.5, nh, 3, 0.75, '#ffc107');
    nt.forEach((ln, i) => TA(ln, PW / 2 - 0.3, y + 5.65 + 3.75 + 2.1 + i * 7.5, 6, { f: 'b', color: '#856404', al: 'c', wc: ['#f2b100', DARK] }));
    y += nh;
  }
  {
    const tl = TERMS(o.days || VALID_DAYS).map(t => wrap(t, 390 - 48 - 8, 6)), nl = tl.reduce((a, l) => a + l.length, 0);
    const th = 21.7 + (nl - 1) * 9.1 + 8.2;
    y += 4.8;
    if (!room(1.5 + 5.3 + th + 22)) page();
    R(BX, y, BW, 1.5, YEL);
    y += 1.5 + 5.3;
    const tx = 29.2, tW = 390.0 - tx;
    PATH(rrectD(tx, y, tW, th, 3), '#fffef7'); ring(tx, y, tW, th, 3, 1.1, YEL);
    T('TERMS & CONDITIONS:', 36.0, y + 12.0, 7.12, { f: 'b', color: INK });
    let b = y + 21.7;
    for (const lines of tl) {
      T('•', 43.2, b, 6, { color: '#333333' });
      for (const ln of lines) { T(ln, 48.0, b, 6, { color: '#333333' }); b += 9.1; }
    }
    y += th;
    dashH(M, M + CW, y + 5.5, 0.75, '#d0d0d0', 2.2, 2.2);
    runs([['Thank you for choosing ', 'r'], ['Bike Surgeon', 'b'], [' — We Care For Your Bike', 'r']], PW / 2, y + 15.8, 6, 'c', '#aaaaaa');
    y += 20;
  }
  // the pale ESTIMATE across each page, over everything (light)
  const wm = (cy) => {
    const s = 65, w = tw('ESTIMATE', s, 'b'), a = 38 * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a), cx = PW / 2;
    const d = [];
    let gx = cx - w / 2;
    for (const ch of 'ESTIMATE') { d.push(...glyphD('b', ch.codePointAt(0), gx, cy + 0.358 * s, s)); gx += adv('b', ch.codePointAt(0)) * s / 1000; }
    return { t: 'p', d: mapD(d, (px, py) => [cx + (px - cx) * cos + (py - cy) * sin, cy - (px - cx) * sin + (py - cy) * cos]), fill: YEL, a: 0.12 };
  };
  if (long) pages[0].push(wm(Math.min(297.6, (y + M) / 2)));
  else for (const pg of pages) pg.push(wm(PH / 2));
  return { pages, end: y + M };
}

/* ============================== the PDF ============================== */
const hex01 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const nn = v => { const r = Math.round(v * 100) / 100; return Object.is(r, -0) ? '0' : String(r); };
const rgOf = (h, op) => hex01(h).map(v => nn(Math.round(v * 1000) / 1000)).join(' ') + ' ' + op;
const WIN = { 0x2014: 0x97, 0x2013: 0x96, 0x2022: 0x95, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2026: 0x85, 0xd7: 0xd7, 0xb7: 0xb7, 0xb0: 0xb0, 0xa9: 0xa9 };
const pdfStr = s => '(' + [...s].map(ch => {
  let c = ch.codePointAt(0);
  if (c > 0x7e) c = WIN[c] || 0x3f;
  return c === 0x28 || c === 0x29 || c === 0x5c ? '\\' + String.fromCharCode(c) : c < 0x20 || c > 0x7e ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c);
}).join('') + ')';
function pathPdf(d) {
  const o = [], Y = v => nn(PH - v);
  let cx = 0, cy = 0;
  for (const c of d) {
    if (c[0] === 'M' || c[0] === 'L') { o.push(`${nn(c[1])} ${Y(c[2])} ${c[0] === 'M' ? 'm' : 'l'}`); [cx, cy] = [c[1], c[2]]; }
    else if (c[0] === 'C') { o.push(`${nn(c[1])} ${Y(c[2])} ${nn(c[3])} ${Y(c[4])} ${nn(c[5])} ${Y(c[6])} c`); [cx, cy] = [c[5], c[6]]; }
    else if (c[0] === 'Q') {
      const [qx, qy, x, y] = c.slice(1);
      o.push(`${nn(cx + (qx - cx) * 2 / 3)} ${Y(cy + (qy - cy) * 2 / 3)} ${nn(x + (qx - x) * 2 / 3)} ${Y(y + (qy - y) * 2 / 3)} ${nn(x)} ${Y(y)} c`);
      [cx, cy] = [x, y];
    } else if (c[0] === 'Z') o.push('h');
  }
  return o.join(' ');
}
const FN = { r: '/F1', b: '/F2', m: '/F3' };
function pdf(e, o) {
  const { pages } = layout(e, o, false), out = [], offs = [];
  let len = 0;
  const push = b => { const buf = Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1'); out.push(buf); len += buf.length; };
  const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n`); push(body); push('\nendobj\n'); };
  push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  const first = 8, n = first + pages.length * 2;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${first + i * 2 + 1} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  obj(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
  obj(6, '<< /Type /ExtGState /ca 0.12 /CA 0.12 >>');
  obj(7, `<< /Title ${pdfStr(clean(`Estimate ${o.no}`))} /Producer (Bike Surgeon ERP) >>`);
  pages.forEach((ops, i) => {
    const s = [];
    for (const op of ops) {
      if (op.t === 'r') s.push(`${rgOf(op.fill, 'rg')} ${nn(op.x)} ${nn(PH - op.y - op.h)} ${nn(op.w)} ${nn(op.h)} re f`);
      else if (op.t === 'p') s.push(`${op.a ? 'q /GS1 gs ' : ''}${rgOf(op.fill, 'rg')} ${pathPdf(op.d)} ${op.eo ? 'f*' : 'f'}${op.a ? ' Q' : ''}`);
      else if (op.t === 't') s.push(`BT ${FN[op.f]} ${nn(op.size)} Tf ${nn(op.ls || 0)} Tc ${rgOf(op.color, 'rg')} 1 0 0 1 ${nn(op.x)} ${nn(PH - op.y)} Tm ${pdfStr(op.s)} Tj ET`);
    }
    const body = zlib.deflateSync(Buffer.from(s.join('\n'), 'latin1')), cn = first + i * 2;
    offs[cn] = len; push(`${cn} 0 obj\n<< /Length ${body.length} /Filter /FlateDecode >>\nstream\n`); push(body); push('\nendstream\nendobj\n');
    obj(cn + 1, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> /ExtGState << /GS1 6 0 R >> >> /Contents ${cn} 0 R >>`);
  });
  const xref = len;
  push(`xref\n0 ${n}\n0000000000 65535 f \n` + Array.from({ length: n - 1 }, (_, i) => String(offs[i + 1]).padStart(10, '0') + ' 00000 n \n').join(''));
  push(`trailer\n<< /Size ${n} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(out);
}

/* ============================== the picture (PNG) ============================== */
// shapes are filled by adding up signed areas along each row (the font-rs way): smooth edges, the nonzero or even-odd rule
function flatten(d, k) {
  const out = [];
  let cur = null, px = 0, py = 0;
  const pt = (x, y) => { px = x * k; py = y * k; cur.push(px, py); };
  for (const c of d) {
    if (c[0] === 'M') { if (cur && cur.length > 4) out.push(cur); cur = []; pt(c[1], c[2]); }
    else if (c[0] === 'L') pt(c[1], c[2]);
    else if (c[0] === 'Q' || c[0] === 'C') {
      const P = [px, py]; for (let i = 1; i < c.length; i += 2) P.push(c[i] * k, c[i + 1] * k);
      let l = 0; for (let i = 2; i < P.length; i += 2) l += Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]);
      const n = Math.max(2, Math.min(32, Math.ceil(l / 1.5)));
      for (let s = 1; s <= n; s++) {
        const t = s / n, u = 1 - t;
        if (c[0] === 'Q') cur.push(u * u * P[0] + 2 * u * t * P[2] + t * t * P[4], u * u * P[1] + 2 * u * t * P[3] + t * t * P[5]);
        else cur.push(u * u * u * P[0] + 3 * u * u * t * P[2] + 3 * u * t * t * P[4] + t * t * t * P[6], u * u * u * P[1] + 3 * u * u * t * P[3] + 3 * u * t * t * P[5] + t * t * t * P[7]);
      }
      px = P[P.length - 2]; py = P[P.length - 1];
    } else if (c[0] === 'Z') { if (cur && cur.length > 4) out.push(cur); cur = null; }
  }
  if (cur && cur.length > 4) out.push(cur);
  return out;
}
function edge(a, w, h, x0, y0, x1, y1) {
  if (y0 === y1) return;
  let dir = 1;
  if (y0 > y1) { dir = -1; [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; }
  const dxdy = (x1 - x0) / (y1 - y0);
  let x = x0;
  if (y0 < 0) x -= y0 * dxdy;
  const end = Math.min(h, Math.ceil(y1));
  for (let y = Math.max(0, Math.floor(y0)); y < end; y++) {
    const row = y * w, dy = Math.min(y + 1, y1) - Math.max(y, y0), xn = x + dxdy * dy, d = dy * dir;
    const xa = Math.min(x, xn), xb = Math.max(x, xn), xaf = Math.floor(xa), xai = xaf, xbc = Math.ceil(xb), xbi = xbc;
    if (xbi <= xai + 1) {
      const xm = 0.5 * (x + xn) - xaf;
      a[row + xai] += d - d * xm; a[row + xai + 1] += d * xm;
    } else {
      const s = 1 / (xb - xa), x0f = xa - xaf, a0 = 0.5 * s * (1 - x0f) * (1 - x0f), x1f = xb - xbc + 1, am = 0.5 * s * x1f * x1f;
      a[row + xai] += d * a0;
      if (xbi === xai + 2) a[row + xai + 1] += d * (1 - a0 - am);
      else {
        const a1 = s * (1.5 - x0f);
        a[row + xai + 1] += d * (a1 - a0);
        for (let xi = xai + 2; xi < xbi - 1; xi++) a[row + xi] += d * s;
        a[row + xbi - 1] += d * (1 - (a1 + (xbi - xai - 3) * s) - am);
      }
      a[row + xbi] += d * am;
    }
    x = xn;
  }
}
// the coverage of shapes (contours in pixels): { ox, oy, w, h, cov }
function cover(contours, eo) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of contours) for (let i = 0; i < c.length; i += 2) { if (c[i] < x0) x0 = c[i]; if (c[i] > x1) x1 = c[i]; if (c[i + 1] < y0) y0 = c[i + 1]; if (c[i + 1] > y1) y1 = c[i + 1]; }
  if (!(x1 > x0) || !(y1 > y0)) return null;
  const ox = Math.floor(x0), oy = Math.floor(y0), w = Math.ceil(x1) - ox + 3, h = Math.ceil(y1) - oy + 1, a = new Float32Array(w * h);
  for (const c of contours) {
    const n = c.length;
    for (let i = 0; i < n; i += 2) { const j = (i + 2) % n; edge(a, w, h, c[i] - ox, c[i + 1] - oy, c[j] - ox, c[j + 1] - oy); }
  }
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = 0, i = y * w; x < w; x++, i++) {
      s += a[i];
      let v = Math.abs(s);
      if (eo) { v %= 2; if (v > 1) v = 2 - v; } else if (v > 1) v = 1;
      a[i] = v;
    }
  }
  return { ox, oy, w, h, cov: a };
}
const GLYPHS = new Map();
function glyphCover(f, cp, spx, phase) {
  const key = `${f}${cp}|${spx}|${phase}`;
  let g = GLYPHS.get(key);
  if (g !== undefined) return g;
  if (GLYPHS.size > 6000) GLYPHS.clear();
  g = cover(flatten(mapD(outline(f, cp), (gx, gy) => [phase + gx * spx / 1000, -gy * spx / 1000]), 1), false);
  GLYPHS.set(key, g);
  return g;
}
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function pngOf(img, W, H) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) Buffer.from(img.buffer, img.byteOffset + y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1);
  const chunk = (type, data) => {
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]), l = Buffer.alloc(4), c = Buffer.alloc(4);
    l.writeUInt32BE(data.length); c.writeUInt32BE(crc32(td));
    return Buffer.concat([l, td, c]);
  };
  const ih = Buffer.alloc(13);
  ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2; ih[10] = 0; ih[11] = 0; ih[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
// the estimate as one long picture: k pixels a point (2.5 = 1049 pixels wide)
function png(e, o, k = 2.5) {
  const { pages, end } = layout(e, o, true), W = Math.round(PW * k), H = Math.max(1, Math.round(end * k)), img = new Uint8Array(W * H * 3).fill(255);
  const blend = (x, y, rgb, a) => {
    if (x < 0 || y < 0 || x >= W || y >= H || a <= 0.002) return;
    const i = (y * W + x) * 3, t = a > 1 ? 1 : a;
    img[i] += Math.round((rgb[0] - img[i]) * t); img[i + 1] += Math.round((rgb[1] - img[i + 1]) * t); img[i + 2] += Math.round((rgb[2] - img[i + 2]) * t);
  };
  const paint = (c, X, Y, rgb, a = 1) => {
    if (!c) return;
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) { const v = c.cov[y * c.w + x]; if (v > 0.002) blend(X + c.ox + x, Y + c.oy + y, rgb, v * a); }
  };
  const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  for (const op of pages[0]) {
    if (op.t === 'r') {
      const rgb = rgbOf(op.fill), x0 = op.x * k, y0 = op.y * k, x1 = (op.x + op.w) * k, y1 = (op.y + op.h) * k;
      for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, Math.ceil(y1)); y++) {
        const cy = Math.min(y + 1, y1) - Math.max(y, y0);
        for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, Math.ceil(x1)); x++) blend(x, y, rgb, (Math.min(x + 1, x1) - Math.max(x, x0)) * cy);
      }
    } else if (op.t === 'p') paint(cover(flatten(op.d, k), op.eo), 0, 0, rgbOf(op.fill), op.a || 1);
    else if (op.t === 't') {
      const rgb = rgbOf(op.color), spx = Math.round(op.size * k * 100) / 100, by = Math.round(op.y * k);
      let x = op.x * k;
      for (const ch of op.s) {
        const cp = ch.codePointAt(0);
        if (ch !== ' ') {
          let fx = Math.floor(x), ph = Math.round((x - fx) * 4) / 4;
          if (ph >= 1) { fx += 1; ph = 0; }
          paint(glyphCover(op.f, cp, spx, ph), fx, by, rgb);
        }
        x += (adv(op.f, cp) * op.size / 1000 + (op.ls || 0)) * k;
      }
    }
  }
  return pngOf(img, W, H);
}

module.exports = { pdf, png, VALID_DAYS, _: { layout, tw, wrap, fit, clean, ind } };
