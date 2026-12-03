'use strict';
// The WhatsApp receipt picture (pre-order, Moto Lab order, mechanic wallet slip), made here as a PNG: no browser, no package.
// The billing's picture maker (a headless browser) does not run for the panel's own user on the server, so these pictures
// are drawn from the same lines as the printed receipt, at 2x the 340 px receipt (680 px wide), with the Inter letters
// in rcptfont.js. render(blocks) -> PNG Buffer. Blocks:
//   { k: 'c', t, v, c, ls }            a centred paragraph (wrapped), v = a letter size below, c = colour
//   { k: 'hr' }                        the dashed line
//   { k: 'row', l, r, big }            label left, value right (bold); big = the balance line
//   { k: 'table', cols: [{ h, w, r }], rows: [[cell | [cell, small line under it], ...]] }   w = fixed width, r = right aligned
//   { k: 'stamp', t }                  the boxed status word
//   { k: 'yel', runs: [{ t, b }] }     the yellow box (b = bold)
//   { k: 'p', runs: [{ t, b }], v, c } a centred note paragraph
const zlib = require('node:zlib');

let F = null;
function font() {
  if (F) return F;
  const raw = zlib.inflateRawSync(Buffer.from(require('./rcptfont'), 'base64'));
  let o = 0; const V = {};
  const n = raw[o++];
  for (let i = 0; i < n; i++) {
    const ln = raw[o++], name = raw.toString('latin1', o, o + ln); o += ln;
    const px = raw[o++], asc = raw[o++], desc = raw[o++], cnt = raw.readUInt16LE(o); o += 2;
    const G = new Map();
    for (let j = 0; j < cnt; j++) {
      const cp = raw.readUInt16LE(o), adv = raw.readUInt16LE(o + 2) / 4, x = raw.readInt8(o + 4), y = raw.readInt8(o + 5), w = raw[o + 6], h = raw[o + 7]; o += 8;
      G.set(cp, { adv, x, y, w, h, a: raw.subarray(o, o + w * h) }); o += w * h;
    }
    V[name] = { px, asc, desc, lh: Math.round(px * 1.45), G };
  }
  return (F = V);
}
const Q = 63;   // '?' for a letter the receipt font does not have
function glyph(v, ch) {
  const g = v.G.get(ch.codePointAt(0)); if (g) return g;
  const base = ch.normalize('NFKD')[0];   // é -> e
  return (base && v.G.get(base.codePointAt(0))) || v.G.get(Q);
}
const clean = s => String(s ?? '').replace(/[\s ]+/g, ' ').trim();
const width = (s, v, ls = 0) => { let w = 0; for (const ch of s) w += glyph(v, ch).adv + ls; return w; };
const hex = c => { const m = /^#?([0-9a-f]{6})$/i.exec(c || '#111111'); const n = parseInt(m ? m[1] : '111111', 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

class Img {
  constructor(w, h) { this.w = w; this.h = h; this.p = Buffer.alloc(w * h * 3, 255); }
  mix(x, y, c, a) {
    if (a <= 0 || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3; if (a > 1) a = 1;
    for (let k = 0; k < 3; k++) this.p[i + k] = Math.round(this.p[i + k] + (c[k] - this.p[i + k]) * a);
  }
  rect(x, y, w, h, c) { for (let j = Math.max(0, y); j < Math.min(this.h, y + h); j++) for (let i = Math.max(0, x); i < Math.min(this.w, x + w); i++) this.mix(i, j, c, 1); }
  round(x, y, w, h, r, c) {   // a filled rounded box, smooth corners
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      const cx = i < x + r ? x + r : i >= x + w - r ? x + w - r : null, cy = j < y + r ? y + r : j >= y + h - r ? y + h - r : null;
      if (cx === null || cy === null) { this.mix(i, j, c, 1); continue; }
      const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cy); this.mix(i, j, c, r + 0.5 - d);
    }
  }
  text(s, x, base, v, c, ls = 0) {
    let pen = x; const col = hex(c);
    for (const ch of s) {
      const g = glyph(v, ch), gx = Math.round(pen) + g.x, gy = base + g.y;
      for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) { const a = g.a[j * g.w + i]; if (a) this.mix(gx + i, gy + j, col, a / 255); }
      pen += g.adv + ls;
    }
  }
}

// words of one or more runs, wrapped to lines no wider than max (a word wider than a line is cut)
function wrap(runs, max) {
  const f = font(), words = []; let endSp = true;
  for (const r of runs) {
    const t = String(r.t ?? '').replace(/[\s\u00a0]+/g, ' ');
    if (!t) continue;
    let first = true;
    for (const w of t.split(' ')) {
      if (w) words.push({ t: w, v: r.v, c: r.c, ls: r.ls || 0, glue: first && t[0] !== ' ' && !endSp && words.length > 0 });
      first = false;
    }
    endSp = t[t.length - 1] === ' ';
  }
  const lines = []; let cur = [], cw = 0;
  const push = () => { if (cur.length) lines.push({ items: cur, w: cw }); cur = []; cw = 0; };
  for (const wd of words) {
    const v = f[wd.v], sp = cur.length && !wd.glue ? width(' ', v) : 0;
    if (cur.length && cw + sp + width(wd.t, v, wd.ls) > max) push();
    let t = wd.t;
    while (width(t, v, wd.ls) > max) {
      let piece = '';
      for (const ch of t) { if (piece && width(piece + ch, v, wd.ls) > max) break; piece += ch; }
      cur.push({ ...wd, t: piece, x: 0 }); cw = width(piece, v, wd.ls); push();
      t = t.slice(piece.length);
    }
    const s2 = cur.length && !wd.glue ? width(' ', v) : 0;
    cur.push({ ...wd, t, x: cw + s2 }); cw += s2 + width(t, v, wd.ls);
  }
  push();
  return lines;
}

function layout(blocks, img) {
  const f = font(), W = 680, PADX = 28, CW = W - PADX * 2, INK = '#111111', GREY = '#333333';
  let y = 32;
  const vline = items => items.reduce((m, it) => (f[it.v].px > m.px ? f[it.v] : m), f[items[0].v]);
  // draw wrapped lines, align 'c' | 'l' | 'r' inside [x0, x0 + w]
  const para = (runs, x0, w, al, y0, draw = true) => {
    const lines = wrap(runs, w); let yy = y0;
    for (const ln of lines) {
      const v = vline(ln.items), base = yy + Math.round((v.lh - (v.asc + v.desc)) / 2) + v.asc;
      const sx = al === 'c' ? x0 + (w - ln.w) / 2 : al === 'r' ? x0 + w - ln.w : x0;
      if (img && draw) for (const it of ln.items) img.text(it.t, Math.round(sx + it.x), base, f[it.v], it.c || INK, it.ls);
      yy += v.lh;
    }
    return yy - y0;
  };
  for (const b of blocks) {
    if (b.k === 'c') y += para([{ t: clean(b.t), v: b.v || 'body', c: b.c, ls: b.ls }], PADX, CW, 'c', y) + (b.v === 't' ? 8 : 0);
    else if (b.k === 'hr') {
      y += 18;
      if (img) for (let x = PADX; x < W - PADX; x += 14) img.rect(x, y, Math.min(8, W - PADX - x), 2, hex(INK));
      y += 2 + 18;
    } else if (b.k === 'row') {
      const lv = b.big ? 'big' : 'body', rv = b.big ? 'big' : 'bodyB', l = clean(b.l), r = clean(b.r);
      const lw = width(l, f[lv]), rw = width(r, f[rv]);
      const lmax = Math.max(CW * 0.4, CW - 20 - Math.min(rw, CW * 0.6)), lw2 = Math.min(lw, lmax), rmax = CW - 20 - lw2;
      const h1 = para([{ t: l, v: lv }], PADX, lmax, 'l', y), h2 = para([{ t: r, v: rv }], PADX + CW - rmax, rmax, 'r', y);
      y += Math.max(h1, h2) + (b.big ? 4 : 2);
    } else if (b.k === 'table') {
      const fixed = b.cols.reduce((s, c) => s + (c.w || 0), 0), flex = b.cols.filter(c => !c.w).length || 1;
      const cols = b.cols.map(c => ({ ...c, w: c.w || (CW - fixed) / flex }));
      const xs = []; cols.reduce((x, c) => (xs.push(x), x + c.w), PADX);
      const row = (cells, v, sv) => {
        let h = 0;
        cells.forEach((cell, i) => {
          const [main, small] = Array.isArray(cell) ? cell : [cell, ''];
          const al = cols[i].r ? 'r' : 'l', x = xs[i] + 4, w = cols[i].w - 8;
          let hh = para([{ t: clean(main), v }], x, w, al, y + 8);
          if (small) hh += para([{ t: clean(small), v: sv, c: GREY }], x, w, al, y + 8 + hh);
          h = Math.max(h, hh);
        });
        return h + 16;
      };
      const hh = row(cols.map(c => c.h), 'th', 'th');
      if (img) img.rect(PADX, y + hh - 2, CW, 2, hex(INK));
      y += hh;
      for (const r of b.rows) y += row(r, 'td', 'sub');
    } else if (b.k === 'stamp') {
      const v = f.bodyB, t = clean(b.t), tw = width(t, v, 2), w = Math.round(tw + 48 + 8), h = v.lh + 16 + 8, x = Math.round((W - w) / 2);
      y += 16;
      if (img) { img.round(x, y, w, h, 12, hex(INK)); img.round(x + 4, y + 4, w - 8, h - 8, 8, hex('#ffffff')); img.text(t, Math.round(x + 4 + 24), y + 4 + 8 + Math.round((v.lh - (v.asc + v.desc)) / 2) + v.asc, v, INK, 2); }
      y += h + 16;
    } else if (b.k === 'yel') {
      const runs = b.runs.map(r => ({ t: r.t, v: r.b ? 'bodyB' : 'body' }));
      const th = para(runs, PADX + 16, CW - 32, 'c', 0, false);   // measure only
      const h = th + 24;
      if (img) { img.round(PADX, y, CW, h, 16, hex('#FFD400')); para(runs, PADX + 16, CW - 32, 'c', y + 12); }
      y += h;
    } else if (b.k === 'p') {
      y += 16;
      y += para(b.runs.map(r => ({ t: r.t, v: r.b ? (b.v === 'sub' || !b.v ? 'th' : 'bodyB') : b.v || 'sub', c: b.c || GREY })), PADX, CW, 'c', y);
    }
  }
  return y + 32;
}

// PNG: 8-bit RGB, one IDAT
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(img) {
  const { w, h, p } = img, line = w * 3 + 1, raw = Buffer.alloc(line * h);
  for (let y = 0; y < h; y++) { raw[y * line] = 0; p.copy(raw, y * line + 1, y * w * 3, (y + 1) * w * 3); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function render(blocks) {
  const h = Math.min(6000, layout(blocks, null)), img = new Img(680, h);
  layout(blocks, img);
  return png(img);
}

module.exports = { render };
