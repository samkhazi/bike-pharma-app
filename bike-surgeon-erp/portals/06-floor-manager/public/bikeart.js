/* Bike Surgeon: the inspection bike. 23 parts, each its own shape (no pins).
   Side view, front on the right, viewBox 0 0 800 440. Pure data + SVG text (no DOM),
   so the same drawing works in the floor portal, the admin PDF and Figma. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.BikeArt = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const POINTS = ['Front Tyre', 'Front Brake', 'Front Suspension/Forks', 'Front Mudguard', 'Headlight',
    'Speedometer / Console', 'Handlebar / Switches', 'Mirrors', 'Horn', 'Indicators (Front)', 'Fuel Tank', 'Seat',
    'Engine', 'Exhaust / Silencer', 'Chain & Sprocket', 'Footrest', 'Rear Shock Absorber', 'Rear Mudguard',
    'Number Plate', 'Indicators (Rear)', 'Tail Light', 'Rear Brake', 'Rear Tyre'];
  const W = 800, H = 440;
  const f = (n) => Math.round(n * 10) / 10;
  const P = (x, y) => f(x) + ' ' + f(y);
  const rad = (a) => a * Math.PI / 180;
  const A = (r1, r2, rot, large, sweep, x, y) => 'A' + f(r1) + ' ' + f(r2) + ' ' + f(rot) + ' ' + large + ' ' + sweep + ' ' + P(x, y);

  function circle(cx, cy, r) { return 'M' + P(cx - r, cy) + A(r, r, 0, 1, 0, cx + r, cy) + A(r, r, 0, 1, 0, cx - r, cy) + 'Z'; }
  function ring(cx, cy, r1, r2) { return circle(cx, cy, r2) + circle(cx, cy, r1); }
  function ellipse(cx, cy, rx, ry, rot) {
    const c = Math.cos(rad(rot || 0)), s = Math.sin(rad(rot || 0));
    return 'M' + P(cx - rx * c, cy - rx * s) + A(rx, ry, rot || 0, 0, 1, cx + rx * c, cy + rx * s) + A(rx, ry, rot || 0, 0, 1, cx - rx * c, cy - rx * s) + 'Z';
  }
  function capsule(x1, y1, x2, y2, w) { return taper(x1, y1, w, x2, y2, w); }
  function taper(x1, y1, w1, x2, y2, w2) {
    const L = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / L, ny = (x2 - x1) / L, a = w1 / 2, b = w2 / 2;
    return 'M' + P(x1 + nx * a, y1 + ny * a) + 'L' + P(x2 + nx * b, y2 + ny * b) + A(b, b, 0, 0, 0, x2 - nx * b, y2 - ny * b)
      + 'L' + P(x1 - nx * a, y1 - ny * a) + A(a, a, 0, 0, 0, x1 + nx * a, y1 + ny * a) + 'Z';
  }
  // round tube: path + a gradient line across it (for the 3D shading)
  function tubeShape(x1, y1, w1, x2, y2, w2, o) {
    const L = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / L, ny = (x2 - x1) / L, h = Math.max(w1, w2) / 2, mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    return Object.assign({ d: taper(x1, y1, w1, x2, y2, w2), m: 'metal', t: 'b', cyl: [f(mx - nx * h), f(my - ny * h), f(mx + nx * h), f(my + ny * h)] }, o || {});
  }
  function band(cx, cy, r1, r2, a1, a2) {
    const pa = (r, a) => [cx + r * Math.cos(rad(a)), cy + r * Math.sin(rad(a))];
    const lg = a2 - a1 > 180 ? 1 : 0, rc = (r2 - r1) / 2;
    const o1 = pa(r2, a1), o2 = pa(r2, a2), i2 = pa(r1, a2), i1 = pa(r1, a1);
    return 'M' + P(o1[0], o1[1]) + A(r2, r2, 0, lg, 1, o2[0], o2[1]) + A(rc, rc, 0, 0, 1, i2[0], i2[1])
      + A(r1, r1, 0, lg, 0, i1[0], i1[1]) + A(rc, rc, 0, 0, 1, o1[0], o1[1]) + 'Z';
  }
  function rrect(cx, cy, w, h, r, rot) {
    const c = Math.cos(rad(rot || 0)), s = Math.sin(rad(rot || 0));
    const T = (x, y) => [cx + x * c - y * s, cy + x * s + y * c];
    const x = w / 2, y = h / 2, q = [
      T(-x + r, -y), T(x - r, -y), T(x, -y + r), T(x, y - r), T(x - r, y), T(-x + r, y), T(-x, y - r), T(-x, -y + r)];
    return 'M' + P(q[0][0], q[0][1]) + 'L' + P(q[1][0], q[1][1]) + A(r, r, 0, 0, 1, q[2][0], q[2][1]) + 'L' + P(q[3][0], q[3][1])
      + A(r, r, 0, 0, 1, q[4][0], q[4][1]) + 'L' + P(q[5][0], q[5][1]) + A(r, r, 0, 0, 1, q[6][0], q[6][1])
      + 'L' + P(q[7][0], q[7][1]) + A(r, r, 0, 0, 1, q[0][0], q[0][1]) + 'Z';
  }
  function gear(cx, cy, r, n, depth) {
    let d = '';
    for (let k = 0; k < n; k++) {
      const a = 360 / n * k, t = 360 / n / 4;
      [[a - t, r], [a + t, r], [a + 2 * t - t / 2, r - depth], [a + 4 * t - t / 2, r - depth]].forEach(([g, rr], j) => {
        d += (k === 0 && j === 0 ? 'M' : 'L') + P(cx + rr * Math.cos(rad(g)), cy + rr * Math.sin(rad(g)));
      });
    }
    return d + 'Z';
  }
  const line = (pts) => 'M' + pts.map((p) => P(p[0], p[1])).join('L');
  function zigzag(x1, y1, x2, y2, n, amp) {
    const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L, nx = -uy, ny = ux, pts = [[x1, y1]];
    for (let k = 1; k < 2 * n; k++) { const t = k / (2 * n), s = k % 2 ? amp : -amp; pts.push([x1 + ux * L * t + nx * s, y1 + uy * L * t + ny * s]); }
    pts.push([x2, y2]);
    return line(pts);
  }

  /* Layers in paint order (back to front). pt = point index, -1 = frame (not a point).
     shape: { d, m: material, t: tone b|l|d|f(far side), w: stroke-only width, eo: evenodd, hit: invisible tap area, cyl: tube shading line } */
  function layers() {
    const R = [206, 316], F = [626, 316];
    const u = [-Math.sin(rad(25)), -Math.cos(rad(25))];
    const FP = (L, dx, dy) => [F[0] + u[0] * L + (dx || 0), F[1] + u[1] * L + (dy || 0)];
    const L = [];
    const add = (pt, shapes) => L.push({ pt, shapes });
    const s = (d, o) => Object.assign({ d, m: 'paint', t: 'b' }, o || {});
    const T = (a, b, w1, w2, o) => tubeShape(a[0], a[1], w1, b[0], b[1], w2 == null ? w1 : w2, o);

    const wheel = (C) => {
      const sp = [];
      for (let k = 0; k < 5; k++) {
        const a = rad(-90 + 72 * k), b = rad(-90 + 72 * k + 14);
        sp.push(s(taper(C[0] + 30 * Math.cos(a), C[1] + 30 * Math.sin(a), 9, C[0] + 58 * Math.cos(b), C[1] + 58 * Math.sin(b), 6), { m: 'metal' }));
      }
      return [s(ring(C[0], C[1], 30, 58), { hit: 1 }), s(ring(C[0], C[1], 64, 88), { m: 'rubber', eo: 1 }),
        s(circle(C[0], C[1], 77), { m: 'rubber', t: 'd', w: 1.6, dash: '5 7' }),
        s(band(C[0], C[1], 80, 84, -165, -105), { m: 'rubber', t: 'l', op: 0.45, nol: 1 }),
        s(ring(C[0], C[1], 57, 64), { m: 'metal', eo: 1 }),
        s(band(C[0], C[1], 59, 62, -170, -110), { m: 'metal', t: 'l', nol: 1 })].concat(sp);
    };
    const disc = (C, capA) => {
      let d = ring(C[0], C[1], 13, 36);
      for (let k = 0; k < 8; k++) { const a = rad(22.5 + 45 * k); d += circle(C[0] + 25 * Math.cos(a), C[1] + 25 * Math.sin(a), 2.8); }
      const cx = C[0] + 31 * Math.cos(rad(capA)), cy = C[1] + 31 * Math.sin(rad(capA));
      return [s(d, { m: 'metal', eo: 1 }), s(band(C[0], C[1], 30, 34, -160, -100), { m: 'metal', t: 'l', nol: 1 }),
        s(circle(C[0], C[1], 13), { m: 'metal', t: 'd' }), s(circle(C[0], C[1], 5), { m: 'metal', t: 'l' }),
        s(rrect(cx, cy, 30, 14, 5, capA + 90), { m: 'paint' }), s(rrect(cx, cy, 22, 5, 2, capA + 90), { m: 'paint', t: 'd' })];
    };
    const fork = (dx, dy, t, from) => [T(FP(100, dx, dy), FP(176, dx, dy), 13, 13, { t }), T(FP(from == null ? -6 : from, dx, dy), FP(104, dx, dy), 20, 20, { m: 'paint', t }),
      T(FP(98, dx, dy), FP(106, dx, dy), 22, 22, { m: 'rubber', t })];

    // ---- far side (lighter, behind) ----
    add(2, fork(11, -5, 'f'));
    add(7, [T([533, 82], [541, 49], 4, 4, { t: 'f' }), s(ellipse(546, 37, 20, 11.5, -8), { t: 'f' })]);
    add(9, [T([620, 132], [638, 128], 4, 4, { t: 'f' }), s(taper(638, 128, 8, 654, 125, 12), { m: 'lens', t: 'f' })]);
    add(19, [T([134, 183], [116, 186], 4, 4, { t: 'f' }), s(taper(116, 186, 8, 99, 189, 12), { m: 'lens', t: 'f' })]);
    // ---- frame ----
    add(-1, [s(ellipse(206, 405, 70, 5, 0), { m: 'shadow' }), s(ellipse(626, 405, 70, 5, 0), { m: 'shadow' }),
      T([386, 300], [206, 316], 18, 12, { m: 'frame' }),
      T([536, 150], [402, 204], 14, 14, { m: 'frame' }),
      T([398, 194], [182, 166], 10, 10, { m: 'frame' }),
      s('M376 240L406 244L406 306C406 316 398 321 389 319L372 312Z', { m: 'frame' }),
      T([546, 160], [518, 244], 12, 12, { m: 'frame' })]);
    add(22, wheel(R));
    add(0, wheel(F));
    add(-1, [s('M398 176L344 179L326 206L334 238L386 242L402 214Z', { m: 'frame' }),
      s('M336 178L236 171L180 164C175 170 177 178 185 180L242 192L322 204Z', { m: 'frame' })]);
    // engine
    add(12, [s('M392 272L468 264C492 263 506 276 506 294L504 320C502 334 490 342 474 342L412 342C398 342 390 332 390 318Z', { m: 'paint' }),
      s('M446 270L498 266L512 226L462 230Z', { m: 'metal' }),
      s(line([[452, 259], [502, 255]]), { m: 'metal', t: 'd', w: 1.6 }),
      s(line([[456, 249], [505, 245]]), { m: 'metal', t: 'd', w: 1.6 }),
      s(line([[459, 239], [509, 235]]), { m: 'metal', t: 'd', w: 1.6 }),
      s('M462 230L512 226L518 214C518 210 514 208 510 208L472 210C466 210 462 214 462 218Z', { m: 'paint' }),
      s('M400 282L470 275C486 275 496 283 497 294', { m: 'paint', t: 'l', w: 3, nol: 1 }),
      s(circle(440, 306, 23), { m: 'paint', t: 'l' }), s(circle(440, 306, 9), { m: 'metal' })]);
    // exhaust
    add(13, [s('M514 230C527 244 525 300 514 338C508 352 496 358 482 359', { m: 'metal', t: 'd', w: 11 }),
      s('M514 230C527 244 525 300 514 338C508 352 496 358 482 359', { m: 'metal', t: 'l', w: 3.5 }),
      T([488, 360], [364, 360], 24, 24),
      s(rrect(430, 356, 70, 9, 4, 0), { m: 'metal', t: 'l' }),
      s(circle(364, 360, 7), { m: 'metal', t: 'd' })]);
    // chain + sprocket
    const chain = 'M206 290L404 306A12 12 0 0 1 404 330L206 342A26 26 0 0 1 206 290Z';
    add(14, [s(chain, { m: 'rubber', t: 'd', w: 5.5 }), s(chain, { m: 'metal', t: 'l', w: 2, dash: '2 3' }),
      s(gear(404, 318, 14, 14, 3), { m: 'metal' }), s(circle(404, 318, 5), { m: 'metal', t: 'd' }),
      s(capsule(404, 306, 206, 290, 12), { hit: 1 }), s(capsule(404, 330, 206, 342, 12), { hit: 1 })]);
    add(21, disc(R, -140));
    // rear shock (mono)
    add(16, [s(capsule(318, 288, 304, 208, 26), { hit: 1 }),
      T([316, 280], [310, 250], 11, 11, { t: 'd' }),
      s(zigzag(317, 279, 306, 217, 7, 10), { m: 'paint', t: 'd', w: 4.6 }),
      s(zigzag(317, 279, 306, 217, 7, 10), { m: 'paint', w: 2.8 }),
      T([307, 216], [305, 211], 22, 22), T([318, 282], [317, 279], 22, 22),
      s(circle(304, 208, 6), { m: 'metal' }), s(circle(318, 288, 6), { m: 'metal' })]);
    add(17, [s(band(R[0], R[1], 95, 104, -122, -54), { m: 'paint' }), s(band(R[0], R[1], 98.5, 101, -116, -60), { m: 'paint', t: 'l', nol: 1 })]);
    add(3, [s(band(F[0], F[1], 95, 104, -146, -24), { m: 'paint' }), s(band(F[0], F[1], 98.5, 101, -138, -32), { m: 'paint', t: 'l', nol: 1 })]);
    // seat + tank
    add(11, [s('M398 160C374 151 330 147 280 147L196 147C186 147 181 154 185 162L236 170L330 177C366 180 392 176 400 168Z', { m: 'rubber' }),
      s('M386 154C356 150 320 150 286 150L200 150', { m: 'rubber', t: 'l', w: 2.2, op: 0.7 })]);
    add(10, [s('M536 150C536 134 524 126 504 125L446 127C420 129 402 141 394 158L392 194C424 203 478 204 510 198C524 188 538 170 536 150Z', { m: 'paint' }),
      s('M516 133C490 130 456 131 428 140', { m: 'paint', t: 'l', w: 6, nol: 1 }),
      s('M410 186C440 194 480 194 506 188', { m: 'paint', t: 'd', w: 1.4, op: 0.5 }),
      s('M420 166C446 177 476 180 500 176', { m: 'paint', t: 'd', w: 1.4 })]);
    // footrest
    add(15, [T([372, 272], [388, 252], 6, 6), T([346, 276], [376, 276], 11, 11, { m: 'rubber' })]);
    // tail
    add(20, [s('M177 156L177 180L138 185C124 186 116 178 118 169C120 161 129 156 141 156Z', { m: 'lens' }),
      s('M171 161L171 175L142 179C132 179 126 174 128 168C130 163 134 162 144 162Z', { m: 'lens', t: 'l' })]);
    add(19, [T([128, 190], [110, 193], 4, 4), s(taper(110, 193, 8, 92, 196, 12), { m: 'lens' })]);
    add(18, [T([128, 211], [150, 186], 5, 5), s(rrect(106, 228, 52, 32, 3, -8), { m: 'paint' }),
      s(rrect(106, 228, 44, 24, 2, -8), { m: 'paint', t: 'l' }),
      s(line([[89, 226], [104, 224]]), { m: 'paint', t: 'd', w: 3 }), s(line([[108, 224], [123, 222]]), { m: 'paint', t: 'd', w: 3 })]);
    // front
    add(-1, [T(FP(176), FP(214), 16, 16, { m: 'frame' })]);
    add(8, [T([540, 220], [524, 217], 4, 4), s(circle(552, 220, 11), { m: 'paint' }), s(circle(552, 220, 5), { m: 'paint', t: 'd' })]);
    add(2, fork(0, 0, 'b', 30));
    add(1, disc(F, 180));
    add(4, [s('M616 140C594 139 574 152 574 170C574 188 594 201 616 200Z', { m: 'paint' }),
      s(ellipse(616, 170, 10, 30, 0), { m: 'lens' }), s(ellipse(617, 164, 5, 17, 0), { m: 'lens', t: 'l' })]);
    add(5, [s(rrect(578, 116, 44, 24, 6, -16), { m: 'paint' }), s(circle(570, 118, 8), { m: 'lens' }),
      s(rrect(590, 111, 13, 9, 2, -16), { m: 'lens', t: 'd' })]);
    add(9, [T([612, 138], [630, 134], 4, 4), s(taper(630, 134, 8, 647, 131, 12), { m: 'lens' })]);
    add(6, [T([533, 114], [530, 98], 9, 9), T([530, 98], [482, 88], 8, 8),
      T([507, 93], [480, 87.5], 13, 13, { m: 'rubber' }), s(rrect(515, 95, 13, 15, 3, -13), { m: 'paint', t: 'd' })]);
    add(7, [T([520, 92], [528, 57], 4.5, 4.5), s(ellipse(533, 45, 21, 12, -8), { m: 'paint' }),
      s(ellipse(533, 45, 16, 8, -8), { m: 'lens' }), s(capsule(520, 92, 528, 57, 14), { hit: 1 })]);
    return L;
  }

  // number badge spots (for the whole view and the PDF)
  const BADGE = [[690, 362], [640, 338], [571, 198], [676, 233], [596, 170], [578, 116], [494, 90], [533, 45], [552, 220],
    [640, 132], [468, 160], [290, 161], [470, 250], [424, 361], [330, 301], [361, 276], [311, 248], [209, 216],
    [106, 228], [100, 195], [147, 170], [218, 338], [144, 362]];

  const PAL = {
    not_checked: { g: null, o: '#59616C', l: '#FFFFFF', d: '#6B7380', s: '#7A828E' },
    done: { g: ['#9BE6B9', '#2E9E5C'], o: '#1F6E41', l: '#D8F6E4', d: '#237A48', s: '#2E9E5C' },
    in_service: { g: ['#FFEBA0', '#EDB80A'], o: '#866800', l: '#FFF7D1', d: '#A68100', s: '#D9A800' },
    scheduled: { g: ['#FFD0A3', '#E5791C'], o: '#8F4A0B', l: '#FFEAD6', d: '#B05E12', s: '#E57A1E' },
    not_approved: { g: ['#F7AAAA', '#D64545'], o: '#8C2A2A', l: '#FBDCDC', d: '#A33434', s: '#D64545' },
    current: { g: ['#FFFFFF', '#FFE48F'], o: '#1A1A1A', l: '#FFFFFF', d: '#3A3A3A', s: '#1A1A1A' }
  };
  const MAT = { paint: ['#FFFFFF', '#D1D7DF'], rubber: ['#9AA1AC', '#626A76'], metal: ['#F4F6F8', '#AEB6C1'], lens: ['#FDFEFF', '#D3DCE6'],
    frame: ['#F1F3F6', '#DCE1E7'] };
  // tube shading: edge, light, mid, edge
  const CYL = { paint: ['#BCC4CE', '#FFFFFF', '#E4E8ED', '#B3BCC7'], rubber: ['#535B66', '#A9B0BA', '#7A828D', '#4D5560'],
    metal: ['#97A1AE', '#FFFFFF', '#CDD3DA', '#8F99A6'], lens: ['#C9D3DE', '#FFFFFF', '#E9EEF3', '#C3CDD8'], frame: ['#D5DAE1', '#F8F9FB', '#E8EBEF', '#D0D6DD'] };
  const ALIAS = { ok: 'done', notok: 'not_approved', not_ok: 'not_approved' };

  const FLAT = ['#3E8EDE', '#E0463C', '#8E5BD8', '#2BB3A3', '#F2A33A', '#5C6BC0', '#7CB342', '#EC6FA9', '#D35400', '#26A69A', '#F4C20D',
    '#6D4C41', '#4FC3F7', '#9C27B0', '#43A047', '#FF7043', '#00897B', '#C0CA33', '#AB47BC', '#FB8C00', '#E53935', '#1E88E5', '#00ACC1'];
  const slug = (t) => t.replace(/[^A-Za-z0-9]+/g, ' ').trim();
  function stOf(map, i) { const v = map && (map[i] != null ? map[i] : map[POINTS[i]]); const k = ALIAS[v] || v; return PAL[k] ? k : 'not_checked'; }

  /* opt: { status: {i|name: st}, current: i, badges: bool, viewBox: 'x y w h', id: prefix, hit: bool } */
  function svg(opt) {
    opt = opt || {};
    const id = opt.id || 'bk', used = {}, out = [], cyls = [];
    const grad = (m, st) => {
      const key = st === 'not_checked' || m === 'frame' ? m : m + '-' + st;
      if (!used[key]) used[key] = st === 'not_checked' || m === 'frame' ? MAT[m] : (m === 'rubber' ? [PAL[st].g[0], PAL[st].d] : PAL[st].g);
      return 'url(#' + id + '-' + key + ')';
    };
    const cylGrad = (sh, m, st, far) => {
      const n = id + '-c' + cyls.length;
      let c = st === 'not_checked' || m === 'frame' ? CYL[m] : [PAL[st].d, PAL[st].l, PAL[st].g[1], PAL[st].d];
      if (far) c = c.map(() => null);
      cyls.push('<linearGradient id="' + n + '" gradientUnits="userSpaceOnUse" x1="' + sh.cyl[0] + '" y1="' + sh.cyl[1] + '" x2="' + sh.cyl[2] + '" y2="' + sh.cyl[3] + '">'
        + (far ? '<stop offset="0" stop-color="#E3E7EC"/><stop offset="1" stop-color="#EEF1F4"/>'
          : '<stop offset="0" stop-color="' + c[0] + '"/><stop offset="0.38" stop-color="' + c[1] + '"/><stop offset="0.72" stop-color="' + c[2] + '"/><stop offset="1" stop-color="' + c[3] + '"/>') + '</linearGradient>');
      return 'url(#' + n + ')';
    };
    for (const lay of layers()) {
      const st = lay.pt < 0 ? 'not_checked' : (opt.current === lay.pt ? 'current' : stOf(opt.status, lay.pt));
      const pal = PAL[st], frame = lay.pt < 0;
      let g = '';
      if (opt.flat) {
        for (const sh of lay.shapes) {
          if (sh.m === 'shadow') continue;
          const c = frame ? '#E6E9ED' : FLAT[lay.pt];
          g += sh.w ? '<path d="' + sh.d + '" fill="none" stroke="' + c + '" stroke-width="' + Math.max(sh.w, 4) + '" stroke-linecap="round"/>'
            : '<path d="' + sh.d + '" fill="' + c + '"' + (sh.eo ? ' fill-rule="evenodd"' : '') + ' stroke="#FFFFFF" stroke-width="1"/>';
        }
        out.push('<g' + (opt.names ? ' id="' + (frame ? 'Frame' : slug(POINTS[lay.pt])) + '"' : '') + '>' + g + '</g>');
        continue;
      }
      for (const sh of lay.shapes) {
        if (sh.hit) { if (opt.hit !== false && !frame) g += '<path d="' + sh.d + '" fill="transparent" stroke="none" class="hit"/>'; continue; }
        const m = sh.m, far = sh.t === 'f';
        if (m === 'shadow') { g += '<path d="' + sh.d + '" fill="#1A1A1A" opacity="0.16"/>'; continue; }
        const outline = frame ? '#B9C0CA' : far ? (st === 'not_checked' ? '#A9B1BC' : pal.s) : pal.o;
        const op = sh.op ? ' opacity="' + sh.op + '"' : '';
        if (sh.w) {
          const col = sh.t === 'l' ? (st === 'not_checked' ? (m === 'paint' ? '#FFFFFF' : '#E9EDF2') : pal.l)
            : sh.t === 'd' ? (st === 'not_checked' ? (m === 'rubber' ? '#4E5560' : '#6B7380') : pal.d)
              : (st === 'not_checked' ? (m === 'rubber' ? '#5C646F' : m === 'metal' ? '#9AA3AF' : '#8A929E') : pal.s);
          g += '<path d="' + sh.d + '" fill="none" stroke="' + col + '" stroke-width="' + sh.w + '" stroke-linecap="round" stroke-linejoin="round"'
            + (sh.dash ? ' stroke-dasharray="' + sh.dash + '"' : '') + (sh.op ? op : sh.t === 'l' ? ' opacity="0.85"' : '') + '/>';
          continue;
        }
        let fill;
        if (far) fill = st === 'not_checked' ? (sh.cyl ? cylGrad(sh, m, st, true) : '#E9ECF0') : pal.l;
        else if (sh.t === 'l') fill = st === 'not_checked' ? '#FFFFFF' : pal.l;
        else if (sh.t === 'd') fill = st === 'not_checked' ? (sh.cyl ? cylGrad(sh, 'rubber', st) : '#7D8591') : (sh.cyl ? cylGrad(sh, m, st) : pal.d);
        else fill = sh.cyl ? cylGrad(sh, m, st) : grad(m, st);
        g += '<path d="' + sh.d + '" fill="' + fill + '"' + (sh.eo ? ' fill-rule="evenodd"' : '') + op
          + (sh.nol ? ' stroke="none"' : ' stroke="' + outline + '" stroke-width="' + (frame || far ? 1.2 : 1.5) + '" stroke-linejoin="round"') + '/>';
      }
      const nm = opt.names ? ' id="' + (frame ? 'Frame' : (st === 'current' ? 'NOW ' : '') + slug(POINTS[lay.pt])) + (out.length ? ' ' + out.length : '') + '"' : '';
      out.push(frame ? '<g class="bk-frame"' + nm + '>' + g + '</g>'
        : '<g class="bk-pt' + (st === 'current' ? ' bk-cur' : '') + '" data-pt="' + lay.pt + '"' + nm + (st === 'current' && !opt.names ? ' filter="url(#' + id + '-glow)"' : '') + '>' + g + '</g>');
    }
    if (opt.badges) {
      BADGE.forEach((b, i) => {
        const st = opt.current === i ? 'current' : stOf(opt.status, i), pal = PAL[st];
        const fill = st === 'not_checked' ? '#FFFFFF' : st === 'current' ? '#1A1A1A' : pal.s;
        const ink = st === 'not_checked' || st === 'in_service' ? '#1A1A1A' : '#FFFFFF';
        out.push('<g class="bk-badge" data-pt="' + i + '"><circle cx="' + b[0] + '" cy="' + b[1] + '" r="9.5" fill="' + fill + '" stroke="' + (st === 'not_checked' ? '#59616C' : '#FFFFFF') + '" stroke-width="1.6"/>'
          + '<text x="' + b[0] + '" y="' + (b[1] + 3.6) + '" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="10" font-weight="700" fill="' + ink + '">' + (i + 1) + '</text></g>');
      });
    }
    let defs = '<defs>';
    for (const k in used) defs += '<linearGradient id="' + id + '-' + k + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + used[k][0] + '"/><stop offset="1" stop-color="' + used[k][1] + '"/></linearGradient>';
    defs += cyls.join('');
    defs += '<radialGradient id="' + id + '-sh" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#1A1A1A" stop-opacity="0.2"/><stop offset="1" stop-color="#1A1A1A" stop-opacity="0"/></radialGradient>';
    defs += '<filter id="' + id + '-glow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="3.5" flood-color="#F5C518" flood-opacity="1"/></filter></defs>';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + (opt.viewBox || '0 0 ' + W + ' ' + H) + '" class="bk-svg">' + defs
      + '<ellipse cx="410" cy="404" rx="350" ry="14" fill="url(#' + id + '-sh)"/>' + out.join('') + '</svg>';
  }

  return { POINTS, W, H, layers, svg, BADGE, PAL, MAT, CYL };
});
