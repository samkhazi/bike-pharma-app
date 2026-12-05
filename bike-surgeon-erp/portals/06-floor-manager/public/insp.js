// The bike check, 3 times (Sam, 5 Dec 2026 10:15 IST: "3 type ke inspection ... mandatory"; Figma "Inspection (5 Dec)", his OK
// 11:13 IST), drawn in live.js's frame and saved by server/insp.js. The same 23 parts on the new bike picture (bikeart.js: each
// part is its own shape, so a tap on the tyre is the tyre and a tap on the disc is the brake):
//   #check-<job card>-<1|2|3>   one check on the phone: Front, Middle, Rear, Whole bike; the next part opens by itself; a tap on
//                               a part jumps to it; a tap where two parts meet asks "Which one?"
//   New job card, step 2        check 1 inside the page (newjc.js): the job card saves only after 23 of 23
//   the job card page           the 3 checks side by side and what changed between them (wf.js puts it above Complete job card);
//                               the mechanic manager's card of the job card (mech.js)
'use strict';
(() => {
const B = window.BSF, A = window.BikeArt;
if (!B || !A) return;
const { esc, pill, toast } = B;
const N = 23, PN = A.POINTS;
const RN = { 1: 'Arrival', 2: 'After work', 3: 'Final' };
const WHO = { 1: 'Service advisor', 2: 'Mechanic', 3: 'Service advisor' };
const DESC = ['tyre and wheel', 'disc and caliper', 'fork tubes', 'front fender', 'lamp and glass', 'meter and display', 'bar, grips and switches',
  'both mirrors', 'under the front', 'front turn lights', 'tank and cap', 'seat and cover', 'engine and covers', 'pipe and silencer',
  'chain, sprockets and cover', 'footrests', 'rear shocks', 'rear fender', 'rear plate', 'rear turn lights', 'tail and brake light', 'drum or disc', 'tyre and wheel'];
// check 1: [name, what it means, colour]; checks 2 and 3: OK / Not OK
const S1 = { done: ['Done', 'part is fine', 'green'], in_service: ['Work now', 'fix in this job', 'yel'], scheduled: ['Later', 'pick a date', 'orange'], not_approved: ['Next service', 'customer said next time', 'red'] };
const S2 = { ok: ['OK', '', 'green'], not_ok: ['Not OK', '', 'red'] };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dm = d => (/^\d{4}-\d{2}-\d{2}/.test(d || '') ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}` : '');
const stOf = (r, p) => (p ? (r === 1 ? S1 : S2)[p.st] : null);
const label = (r, p, why = true) => { const s = stOf(r, p); if (!s) return 'Not checked'; return s[0] + (p.st === 'scheduled' && p.date ? ' · ' + dm(p.date) : '') + (why && p.st === 'not_ok' && p.note ? ' · ' + p.note : ''); };
const tone = (r, p) => { const s = stOf(r, p); return s ? s[2] : 'none'; };
const hm = t => B.when(String(t || '').slice(0, 16)) || '';
// where each part is on the picture (x1, y1, x2, y2 of bikeart.js's 800 x 440), and the zoom of Front, Middle, Rear
const BOX = [[538, 228, 714, 404], [588, 280, 662, 352], [545, 145, 649, 326], [539, 212, 721, 280], [574, 140, 626, 200], [555, 100, 601, 132], [473, 81, 537, 118],
  [512, 25, 566, 94], [522, 209, 563, 231], [610, 119, 660, 140], [392, 125, 536, 202], [184, 147, 400, 178], [390, 208, 518, 342], [352, 230, 523, 372],
  [180, 290, 418, 342], [341, 249, 391, 282], [294, 200, 329, 294], [149, 212, 269, 240], [78, 183, 153, 247], [86, 181, 136, 202], [118, 156, 177, 185],
  [169, 280, 242, 352], [118, 228, 294, 404]];
const ZONES = [['front', 'Front'], ['mid', 'Middle'], ['rear', 'Rear'], ['all', 'Whole bike']];
const PRESET = { front: [420, 112, 380, 304], mid: [168, 100, 380, 304], rear: [0, 112, 380, 304], all: [0, 0, 800, 440] };
const zoneOf = i => (i < 0 ? 'all' : i <= 9 ? 'front' : i <= 16 ? 'mid' : 'rear');

// ---------------- state ------------------------------------------------------------------------------------------------------------
const IV = {}, IVAT = {}, IVERR = {}, LOADING = {};   // job card -> GET /api/insp/:jc
let PEND = 0;                                         // saves on the way: the page shows what was tapped until they come back
const U = { key: '', jc: 0, r: 1, cur: -2, view: 'auto', later: false, date: '', note: false, nt: '', why: '', bad: false, which: null, busy: '' };
const round = (v, r) => (v && Array.isArray(v.rounds) ? v.rounds[r - 1] : null);
const editable = R => !!(R && R.open && R.can);
function firstOpen(R, from) { for (let k = 1; k <= N; k++) { const j = (from + k + N * 2) % N; if (!R.pts[j]) return j; } return -1; }
function setKey(jc, r) {
  const k = jc + '-' + r;
  if (U.key === k) return;
  Object.assign(U, { key: k, jc, r, cur: -2, view: 'auto', later: false, date: '', note: false, nt: '', why: '', bad: false, which: null });
}
// the part being checked: the first one not checked yet (none when the check is closed or done)
function fixCur(v) {
  const R = round(v, U.r);
  if (!R) return;
  if (!editable(R)) { U.cur = -1; return; }
  if (U.cur === -2) { U.cur = firstOpen(R, -1); if (U.cur < 0) U.view = 'all'; whyOf(R); }
}
function whyOf(R) { const p = U.cur >= 0 ? R.pts[U.cur] : null; U.why = p && p.st === 'not_ok' ? p.note || '' : ''; U.nt = p && p.note && U.r === 1 ? p.note : ''; U.bad = false; U.later = false; U.note = false; }
const redraw = () => { if (!B.hold()) B.render(); };
async function load(jc, quiet) {
  if (!(jc > 0) || LOADING[jc]) return;
  LOADING[jc] = true; IVAT[jc] = Date.now();
  try {
    const d = await B.api('GET', '/insp/' + jc);
    if (PEND) return;
    const was = JSON.stringify(IV[jc]);
    IV[jc] = d; IVERR[jc] = '';
    if (JSON.stringify(d) !== was) redraw();
  } catch (e) { const first = !IVERR[jc]; IVERR[jc] = e.message; if (!quiet || first) redraw(); }
  finally { LOADING[jc] = false; }
}
// the job card page reads its job card every few seconds (live.js): the checks with it
const onJc0 = B.onJc;
B.onJc = id => { if (onJc0) onJc0(id); if (!B.isPick() && !B.isFu() && !B.isPP() && (!IVAT[id] || Date.now() - IVAT[id] > 8000)) load(id, true); };
B.onCheck = param => { const m = /^(\d{1,9})-([123])$/.exec(String(param || '')); if (m) { setKey(+m[1], +m[2]); if (!IVAT[+m[1]] || Date.now() - IVAT[+m[1]] > 3000) load(+m[1]); } };
setInterval(() => {
  if (!B.ui.authed || document.hidden || PEND) return;
  const m = B.ui.route === 'check' && /^(\d{1,9})-([123])$/.exec(B.ui.param || '');
  if (m && Date.now() - (IVAT[+m[1]] || 0) >= 7000 && !U.busy) load(+m[1], true);
}, 3000);
// a box of the check in use: nothing is drawn again under the fingers
const before = B.hold;
B.hold = () => !!(before && before()) || (() => { const a = document.activeElement; return !!(a && a.closest && a.closest('.ik-wrap') && /^(INPUT|TEXTAREA)$/.test(a.tagName)); })();

// ---------------- the picture --------------------------------------------------------------------------------------------------------
function statusMap(R) { const m = {}; if (R) R.pts.forEach((p, i) => { if (p) m[i] = p.st; }); return m; }
function svgOf(R, o) {
  const s = A.svg({ status: statusMap(R), current: o.cur >= 0 ? o.cur : undefined, viewBox: o.vb || '0 0 800 440', id: o.id, hit: !!o.tap });
  return `<span class="ik-pic${o.tap ? ' tap' : ''}${o.cls ? ' ' + o.cls : ''}" role="img" aria-label="Bike picture: the 23 parts">${s}</span>`;
}
function curView() {
  const z = U.view !== 'auto' ? U.view : zoneOf(U.cur), p = PRESET[z];
  if (U.view !== 'auto' || U.cur < 0) return { z, vb: p.join(' ') };
  const b = BOX[U.cur];
  if (b[0] >= p[0] && b[1] >= p[1] && b[2] <= p[0] + p[2] && b[3] <= p[1] + p[3]) return { z, vb: p.join(' ') };
  // a part above the preset (the speedometer, the handlebar, the mirrors): the view moves to it
  const w = 380, h = 304, x = Math.max(0, Math.min(800 - w, (b[0] + b[2]) / 2 - w / 2)), y = Math.max(0, Math.min(440 - h, (b[1] + b[3]) / 2 - h / 2));
  return { z, vb: `${Math.round(x)} ${Math.round(y)} ${w} ${h}` };
}
// the parts under a tap: the spot itself and 12 spots round it (about a fingertip)
function partsAt(x, y) {
  const at = (px, py) => { const e = document.elementFromPoint(px, py), g = e && e.closest ? e.closest('.ik-pic.tap [data-pt]') : null; return g ? +g.dataset.pt : -1; };
  const c = at(x, y), hits = new Map();
  for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, p = at(x + 12 * Math.cos(a), y + 12 * Math.sin(a)); if (p >= 0) hits.set(p, (hits.get(p) || 0) + 1); }
  if (c >= 0 && (hits.get(c) || 0) >= 9) return [c];
  const list = [...hits.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]).filter(p => p !== c);
  return (c >= 0 ? [c, ...list] : list).slice(0, 3);
}

// ---------------- one check ------------------------------------------------------------------------------------------------------------
function counts(r, R) {
  const k = st => R.pts.filter(p => p && p.st === st).length, rest = N - R.n;
  const list = r === 1 ? Object.entries(S1).map(([s, v]) => [k(s), v[0], v[2]]) : Object.entries(S2).map(([s, v]) => [k(s), v[0], v[2]]);
  return `<span class="ik-cnt">${list.filter(x => x[0] || r === 1).map(([n, l, t]) => `<span class="t-${t}"><b>${n}</b>${esc(l)}</span>`).join('')}${rest && R.n ? `<span class="t-none"><b>${rest}</b>Not checked</span>` : ''}</span>`;
}
// the parts that are not simply Done / OK, in order
function plist(r, R, ed) {
  const L = R.pts.map((p, i) => [i, p]).filter(([, p]) => p && !['done', 'ok'].includes(p.st));
  if (!L.length) return '';
  return `<div class="ik-list">${L.map(([i, p]) => `<button class="ik-li" data-ik="pick" data-i="${i}" ${ed ? '' : 'disabled'}><i class="ik-no t-${tone(r, p)}">${i + 1}</i><b>${esc(PN[i])}</b><small>${esc(label(r, p))}</small></button>`).join('')}</div>`;
}
function head(v, r) {
  const c = v.card || {}, sub = [String(c.p || '').toUpperCase(), [c.mk, c.mo].filter(Boolean).join(' '), 'JC ' + v.jc].filter(Boolean).join(' · ');
  return `<div class="ik-head"><button class="ik-back" data-go="jc" data-param="${v.jc}" aria-label="Back to the job card">‹</button><div class="grow"><h1>Bike check</h1><p>${esc(sub)}</p></div><span class="ik-role">${WHO[r]}</span></div>
  <div class="ik-rounds">${[1, 2, 3].map(k => { const R = round(v, k), ok = R && R.n === N; return `<button class="ik-r${k === r ? ' on' : ''}${ok && k !== r ? ' ok' : ''}" data-ik="round" data-r="${k}">${ok ? '✓ ' : ''}${k} ${RN[k]}</button>`; }).join('')}</div>`;
}
function sheet(v, r, R) {
  const i = U.cur, p = R.pts[i], ph = R.ph && R.ph[i];
  const top = `<div class="ik-ph"><i class="ik-no cur">${i + 1}</i><span class="grow"><b>${esc(PN[i])}</b><small>${esc(DESC[i])}${p ? ' · now: ' + esc(label(r, p)) : ''}</small></span></div>`;
  const photo = ph ? `<div class="ik-photo"><img src="/api/insp/${v.jc}/${r}/photo/${i}?v=${encodeURIComponent(ph)}" alt="Photo of ${esc(PN[i])}" loading="lazy"><span class="grow"><b>Photo saved</b><small>${esc(hm(ph))}</small></span><button class="link" data-ik="phdel">Remove</button></div>` : '';
  const tools = `<div class="ik-tools">${r === 1 ? `<button class="btn" data-ik="note">${p && p.note ? '✎ Note' : '+ Note'}</button>` : ''}<button class="btn" data-ik="photo" ${U.busy ? 'disabled' : ''}>${U.busy === 'photo' ? 'Sending…' : ph ? '✓ Photo' : '+ Photo'}</button><button class="link" data-ik="prev">‹ Previous part</button></div>`;
  if (r === 1) {
    const acts = U.later ? `<div class="ik-later"><label class="field">Later: the date<input class="inp" type="date" id="ik-date" data-iki="date" value="${esc(U.date)}" min="${esc(v.today || '')}"></label><span class="row"><button class="btn pri" data-ik="setdate">Set the date</button><button class="btn" data-ik="later0">Back</button></span></div>`
      : `<p class="note">Pick one. The next part opens by itself.</p><div class="ik-acts4">${Object.entries(S1).map(([s, x]) => `<button class="ik-a t-${x[2]}${p && p.st === s ? ' on' : ''}" data-ik="${s === 'scheduled' ? 'later' : 'st'}" data-s="${s}"><b>${s === 'done' ? '✓ ' : ''}${x[0]}</b><small>${s === 'scheduled' && p && p.st === s && p.date ? esc(dm(p.date)) : x[1]}</small></button>`).join('')}</div>`;
    const note = U.note ? `<div class="ik-note"><input class="inp" id="ik-note" data-iki="note" maxlength="300" placeholder="Note on this part (goes with the button you tap)" value="${esc(U.nt)}">${p ? '<button class="btn" data-ik="savenote">Save note</button>' : ''}</div>` : '';
    return `<div class="ik-sheet">${top}${acts}${note}${photo}${tools}</div>`;
  }
  const was = [1, 2].filter(k => k < r).map(k => { const q = round(v, k).pts[i]; return `<span class="ik-was t-${tone(k, q)}">Check ${k}: ${esc(label(k, q))}${k === 1 && r === 2 ? ' (service advisor)' : ''}${k === 1 && q && q.note ? ' · ' + esc(q.note) : ''}</span>`; }).join('');
  return `<div class="ik-sheet">${top}<div class="ik-wasl">${was}</div>
  <div class="ik-acts2"><button class="ik-a t-green${p && p.st === 'ok' ? ' on' : ''}" data-ik="st" data-s="ok"><b>✓ OK</b></button><button class="ik-a t-red${p && p.st === 'not_ok' ? ' on' : ''}${U.bad ? ' sel' : ''}" data-ik="bad"><b>Not OK</b></button></div>
  <input class="inp ik-reason${U.bad ? ' need' : ''}" id="ik-why" data-iki="why" maxlength="300" placeholder="Reason (needed for Not OK)" value="${esc(U.why)}" enterkeyhint="done">
  ${photo}${tools}</div>`;
}
// Service complete (check 2) and Complete job card (check 3) open only after 23 of 23
function gate(v, r, R) {
  if (r === 1) return '';
  if (r === 2) {
    if (v.sc) return '<div class="ik-gate done"><b>✓ Service complete is saved</b></div>';
    const ok = R.n === N, can = R.can;
    return `<button class="ik-gate${ok && can ? ' go' : ''}" data-ik="sc" ${ok && can && !U.busy ? '' : 'disabled'}><b>${ok ? '' : '🔒 '}Service complete</b><small>${ok ? (can ? 'tap to mark it now' : 'the mechanic manager marks it') : 'opens after check 2 is 23 of 23'}</small></button>`;
  }
  if (v.done) return `<div class="ik-gate done"><b>✓ Job card completed</b><small>${esc(v.done.by)} · ${esc(hm(v.done.at))}</small></div>`;
  const ok = R.n === N && !!R.ride;
  return `<button class="ik-gate${ok ? ' go' : ''}" data-ik="cj" ${ok ? '' : 'disabled'}><b>${ok ? '' : '🔒 '}Complete job card${ok ? ' ›' : ''}</b><small>${ok ? 'on the job card page, with the note for the service report' : 'opens after 23 of 23 and the test ride'}</small></button>`;
}
function ride(v, R, ed) {
  const on = !!R.ride;
  return `<div class="ik-ride"><span class="grow"><b>Test ride taken</b><small>${on ? `${esc(R.ride.by)} · ${esc(hm(R.ride.at))}` : 'Needed before Complete job card'}</small></span><button class="ik-sw${on ? ' on' : ''}" data-ik="ride" role="switch" aria-checked="${on}" aria-label="Test ride taken" ${ed && !U.busy ? '' : 'disabled'}><i></i></button></div>`;
}
// the check: progress, zoom, the picture, then the part being checked (or what the check found)
function body(v, r, o) {
  const R = round(v, r), ed = editable(R), cur = ed ? U.cur : -1, z = curView();
  const why = !R.can && R.open ? (r === 2 ? 'Check 2 is done by the mechanic manager.' : `Check ${r} is done by the service advisors.`) : R.why;
  let h = `<div class="ik-prog"><span><b>${R.n} of ${N} checked</b><small>All ${N} needed</small></span><span class="ik-bar${R.n === N ? ' full' : ''}"><i style="width:${Math.round(R.n / N * 100)}%"></i></span></div>`;
  if (!ed && why) h += `<div class="ik-shut">${esc(why)}</div>`;
  h += `<div class="ik-zoom" role="tablist">${ZONES.map(([k, l]) => `<button class="${k === z.z ? 'on' : ''}" data-ik="zoom" data-z="${k}" role="tab" aria-selected="${k === z.z}">${l}</button>`).join('')}</div>`;
  if (R.n === N) h += `<div class="ik-okline">✓ Check ${r} complete${o.nj ? ': save is open now' : r === 1 ? '' : r === 2 ? (v.sc ? '' : ': now Service complete') : R.ride ? ': now Complete job card' : ': tick the test ride'}</div>`;
  h += `<div class="ik-stage">${svgOf(R, { cur, vb: z.vb, id: `ik${v.jc}r${r}${o.nj ? 'n' : ''}`, tap: ed, cls: z.z === 'all' ? 'all' : 'zoomed' })}${ed && R.n < N ? '<span class="ik-hint">Tap any part to jump to it</span>' : ''}</div>`;
  if (r === 3) h += ride(v, R, ed);
  if (cur >= 0) h += sheet(v, r, R);
  else h += (R.n ? counts(r, R) : '') + plist(r, R, ed) + (ed && R.n === N ? '<p class="note">Tap a part on the picture or in the list to change it.</p>' : '');
  h += gate(v, r, R);
  if (U.which && U.which.key === U.key) {
    const L = U.which.list;
    h += `<div class="ik-dim" data-ik="wx"></div><div class="ik-which" role="dialog" aria-label="Which one?"><h3>Which one?</h3><p>Your tap touched ${L.length} parts. Pick the one you mean.</p>
    ${L.map(i => { const p = R.pts[i]; return `<button class="ik-wi${i === cur ? ' cur' : ''}" data-ik="pick" data-i="${i}"><i class="ik-no t-${i === cur ? 'cur' : tone(r, p)}">${i + 1}</i><span class="grow"><b>${esc(PN[i])}</b><small>${esc(DESC[i])} · ${i === cur ? 'checking now' : esc(label(r, p, false))}</small></span></button>`; }).join('')}
    <button class="link" data-ik="wx">Cancel</button></div>`;
  }
  return `<div class="ik-wrap${o.nj ? ' nj' : ''}" data-jc="${v.jc}" data-r="${r}">${h}</div>`;
}
B.routes.check = () => {
  const m = /^(\d{1,9})-([123])$/.exec(B.ui.param || '');
  if (!m) return B.top('Bike check', '') + '<div class="errbox">No such check.</div>';
  const jc = +m[1], r = +m[2], v = IV[jc];
  setKey(jc, r);
  if (!v || v.jc !== jc) {
    if (!LOADING[jc] && !IVERR[jc]) load(jc);
    return `<div class="ik-page"><div class="ik-head"><button class="ik-back" data-go="jc" data-param="${jc}" aria-label="Back to the job card">‹</button><div class="grow"><h1>Bike check</h1><p>JC ${jc}</p></div></div>${IVERR[jc] ? `<div class="errbox">${esc(IVERR[jc])}</div>` : '<section class="card"><div class="empty">Reading the bike check…</div></section>'}</div>`;
  }
  fixCur(v);
  return `<div class="ik-page">${head(v, r)}${body(v, r, { page: true })}</div>`;
};
// New job card, step 2 (newjc.js): check 1 in the page; null = this job card has the old list (made before the checks)
B.inspNj = id => {
  const v = IV[id];
  if (!v || v.jc !== id) { if (!LOADING[id] && !IVERR[id]) load(id); return IVERR[id] ? `<div class="errbox">${esc(IVERR[id])}</div>` : '<div class="empty">Reading the bike check…</div>'; }
  if (!v.applies) return null;
  setKey(id, 1); fixCur(v);
  return body(v, 1, { nj: true });
};
B.inspCount = (id, r) => { const R = round(IV[id], r); return R ? R.n : -1; };
B.inspHas = id => !!(IV[id] && IV[id].applies);

// ---------------- the job card page: the 3 checks, what changed --------------------------------------------------------------------------
function mini(v, r) {
  const R = round(v, r), ok = R.n === N;
  const sub = R.done ? [r === 2 ? 'Mechanic' + (R.done.who ? ' ' + R.done.who : '') : 'Service advisor ' + (R.done.by || ''), hm(R.done.at)].filter(Boolean).join(' · ') + (r === 3 && R.ride ? ' · test ride ✓' : '')
    : R.n ? `${R.n} of ${N} so far` : (R.open ? 'Not started' : R.why || 'Not started');
  return `<button class="ik-mini" data-go="check" data-param="${v.jc}-${r}"><span class="between"><b>${r} · ${RN[r]}</b>${ok ? pill('✓ 23 of 23', 'green') : pill(`${R.n} of 23`, R.n ? 'yel' : 'gray')}</span>
  <small class="ik-ms">${esc(sub)}</small>${svgOf(R, { cur: -1, id: `ij${v.jc}r${r}`, cls: 'mini' })}${R.n ? counts(r, R) : '<span class="ik-cnt"></span>'}<span class="ik-open">${R.open && R.can ? 'Open check ›' : 'View check ›'}</span></button>`;
}
function changed(v) {
  const Rs = [1, 2, 3].map(r => round(v, r)), any = Rs.some(R => R.n);
  if (!any) return '';
  const plain = [], rows = [];
  for (let i = 0; i < N; i++) {
    const ps = Rs.map(R => R.pts[i]);
    if (!ps.some(Boolean)) continue;
    if (ps.every((p, k) => !p || (k === 0 ? p.st === 'done' : p.st === 'ok')) && ps[0]) { plain.push(i); continue; }
    rows.push(`<div class="ik-tr"><span class="ik-tp"><i class="ik-no t-dark">${i + 1}</i>${esc(PN[i])}</span>${ps.map((p, k) => `<span class="ik-tc"><em class="ik-k">Check ${k + 1}</em>${p ? `<i class="ik-dot t-${tone(k + 1, p)}"></i>${esc(label(k + 1, p))}` : '<span class="muted">—</span>'}</span>`).join('')}</div>`);
  }
  const path = ['Done', Rs[1].n ? 'OK' : '', Rs[2].n ? 'OK' : ''].filter(Boolean).join(' → ');
  return `<div class="ik-chg"><h3>What changed between the checks</h3><div class="ik-tab"><div class="ik-tr ik-th"><span>Part</span><span>Check 1 · Arrival</span><span>Check 2 · After work</span><span>Check 3 · Final</span></div>
  ${rows.join('') || '<div class="empty">Every part was fine at every check.</div>'}
  ${plain.length ? `<div class="ik-more">${plain.length} more part${plain.length === 1 ? '' : 's'}: ${path}</div>` : ''}</div></div>`;
}
B.inspJc = id => {
  const v = IV[id];
  if (!v || v.jc !== id || !v.applies || B.isPick() || B.isFu() || B.isPP()) return '';
  const k = [1, 2, 3].filter(r => round(v, r).n === N).length;
  return `<section class="card ik-jc"><div class="card-h"><div><h2>Bike checks</h2><p class="note">Same 23 parts, checked 3 times. Tap a picture to open that check.</p></div>${pill(`${k === 3 ? '✓ ' : ''}${k} of 3 done`, k === 3 ? 'green' : 'gray')}</div>
  <div class="ik-3">${[1, 2, 3].map(r => mini(v, r)).join('')}</div>${changed(v)}</section>`;
};
// the mechanic manager's card of the job card (mech.js): check 2 first
B.inspCard = id => {
  const v = IV[id];
  if (!v || v.jc !== id) { if (!LOADING[id] && !IVERR[id]) load(id); return IVERR[id] ? `<div class="errbox">${esc(IVERR[id])}</div>` : '<div class="empty">Reading the bike check…</div>'; }
  const last = [3, 2, 1].map(r => round(v, r)).find(R => R.n) || round(v, 1);
  return `${svgOf(last, { cur: -1, id: `im${id}`, cls: 'mini' })}<div class="ik-rows">${[1, 2, 3].map(r => { const R = round(v, r), ok = R.n === N;
    return `<button class="ik-row${r === 2 && R.open && R.can && !ok ? ' hot' : ''}" data-go="check" data-param="${id}-${r}"><span class="grow"><b>${r} · ${RN[r]}</b><small>${esc(R.n === N ? (R.done ? `${r === 2 ? 'Mechanic' : 'Service advisor'} · ${hm(R.done.at)}` : 'Done') : R.open ? `${R.n} of 23 so far` : R.why || '')}</small></span>${ok ? pill('✓ 23 of 23', 'green') : pill(`${R.n} of 23`, R.n ? 'yel' : 'gray')}<span class="ik-go">›</span></button>`; }).join('')}</div>`;
};

// ---------------- saving -------------------------------------------------------------------------------------------------------------------
async function save(i, st, o = {}) {
  const jc = U.jc, r = U.r, v = IV[jc], R = round(v, r);
  if (!editable(R)) return;
  const old = R.pts[i], note = r === 1 ? (o.note != null ? o.note : (U.note ? U.nt : (old && old.note) || '')) : (st === 'not_ok' ? o.why || '' : '');
  R.pts[i] = { st, note, date: o.date || '', by: '', at: '' };
  R.n = R.pts.filter(Boolean).length;
  // the next part opens by itself
  if (!o.stay) { U.cur = firstOpen(R, i); U.view = U.cur < 0 ? 'all' : 'auto'; whyOf(R); }
  U.which = null;
  B.render();
  PEND++;
  try {
    const d = await B.api('POST', `/insp/${jc}/${r}/pt`, { pt: i, st, note, date: o.date || '' });
    PEND--;
    if (!PEND) IV[jc] = d;
    if (r === 1 && B.njInspSet) B.njInspSet(PN[i], st);
  } catch (e) {
    PEND--;
    R.pts[i] = old; R.n = R.pts.filter(Boolean).length; U.cur = i; U.view = 'auto';
    toast(e.message); IVAT[jc] = 0; load(jc);
  }
  B.render();
}
async function post(url, body, busy) {
  const jc = U.jc;
  U.busy = busy || 'x'; B.render();
  try { const d = await B.api('POST', url, body || {}); if (d && d.rounds) IV[jc] = d; return d; }
  catch (e) { toast(e.message); return null; }
  finally { U.busy = ''; B.render(); }
}
// a photo of a part: the longer side 1000 px, JPEG 0.6 (about 80-150 kB)
let FILE = null;
function picker() {
  if (!FILE) {
    FILE = document.createElement('input'); FILE.type = 'file'; FILE.accept = 'image/*'; FILE.setAttribute('capture', 'environment'); FILE.hidden = true;
    document.body.appendChild(FILE);
    FILE.addEventListener('change', async () => {
      const f = FILE.files && FILE.files[0], jc = +FILE.dataset.jc, r = +FILE.dataset.r, i = +FILE.dataset.i;
      if (!f) return;
      U.busy = 'photo'; B.render();
      try { const data = await shrink(f); const d = await B.api('POST', `/insp/${jc}/${r}/photo/${i}`, { data }); IV[jc] = d; toast('Photo saved'); }
      catch (e) { toast(e.message); }
      finally { U.busy = ''; B.render(); }
    });
  }
  FILE.value = '';
  return FILE;
}
function shrink(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('The photo could not be read.'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('The photo could not be read.'));
      img.onload = () => {
        const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.6));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
function pick(i) {
  if (!(i >= 0 && i < N)) return;
  const R = round(IV[U.jc], U.r);
  if (!editable(R)) return;
  U.cur = i; U.view = 'auto'; U.which = null; whyOf(R); B.render();
}
function notOk() {
  const el = document.getElementById('ik-why'), why = String(el ? el.value : U.why).replace(/\s+/g, ' ').trim();
  if (!why) { U.bad = true; B.render(); const e2 = document.getElementById('ik-why'); if (e2) e2.focus(); toast('Write the reason for Not OK.'); return; }
  save(U.cur, 'not_ok', { why });
}

// ---------------- events -----------------------------------------------------------------------------------------------------------------
document.addEventListener('click', e => {
  const pic = e.target.closest('.ik-pic.tap');
  if (pic && !e.target.closest('[data-ik]')) {
    const wrap = pic.closest('.ik-wrap');
    if (!wrap || +wrap.dataset.jc !== U.jc || +wrap.dataset.r !== U.r) return;
    const L = partsAt(e.clientX, e.clientY);
    if (L.length === 1) pick(L[0]);
    else if (L.length > 1) { U.which = { key: U.key, list: L }; B.render(); }
    return;
  }
  const t = e.target.closest('[data-ik]');
  if (!t) return;
  const a = t.dataset.ik, R = round(IV[U.jc], U.r), i = U.cur;
  switch (a) {
    case 'round': B.go('check', `${U.jc}-${t.dataset.r}`); break;
    case 'zoom': U.view = t.dataset.z; B.render(); break;
    case 'pick': pick(+t.dataset.i); break;
    case 'wx': U.which = null; B.render(); break;
    case 'prev': if (R) { U.cur = (U.cur < 0 ? N : U.cur) - 1; if (U.cur < 0) U.cur = N - 1; U.view = 'auto'; whyOf(R); B.render(); } break;
    case 'st': if (i >= 0) save(i, t.dataset.s); break;
    case 'later': if (i >= 0) { const p = R.pts[i]; U.later = true; U.date = p && p.st === 'scheduled' && p.date ? p.date : ''; B.render(); const el = document.getElementById('ik-date'); if (el) el.focus(); } break;
    case 'later0': U.later = false; B.render(); break;
    case 'setdate': {
      const el = document.getElementById('ik-date'), d = el ? el.value : U.date, today = (IV[U.jc] || {}).today || '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { toast('Pick the date for Later.'); break; }
      if (today && d < today) { toast('The date for Later is already past.'); break; }
      save(i, 'scheduled', { date: d }); break;
    }
    case 'note': U.note = !U.note; if (U.note && i >= 0 && R.pts[i]) U.nt = R.pts[i].note || ''; B.render(); { const el = document.getElementById('ik-note'); if (el) el.focus(); } break;
    case 'savenote': if (i >= 0 && R.pts[i]) { const p = R.pts[i]; save(i, p.st, { note: U.nt.replace(/\s+/g, ' ').trim(), date: p.date, stay: true }); U.note = false; } break;
    case 'bad': if (i >= 0) notOk(); break;
    case 'photo': if (i >= 0) { const f = picker(); f.dataset.jc = U.jc; f.dataset.r = U.r; f.dataset.i = i; f.click(); } break;
    case 'phdel': if (i >= 0 && confirm(`Remove the photo of ${PN[i]}?`)) post(`/insp/${U.jc}/${U.r}/photo/${i}/delete`, {}, 'photo'); break;
    case 'ride': if (R) post(`/insp/${U.jc}/3/ride`, { on: !R.ride }, 'ride'); break;
    case 'sc': {
      const jc = U.jc;
      if (!confirm(`Service complete for job card #${jc}? The customer's app will show Service complete.`)) break;
      U.busy = 'sc'; B.render();
      B.api('POST', `/mm/jc/${jc}/complete`, {}).then(d => { toast((d && d.msg) || 'Service complete is saved.'); IVAT[jc] = 0; B.go('jc', jc); }, x => toast(x.message))
        .finally(() => { U.busy = ''; B.render(); });
      break;
    }
    case 'cj': B.go('jc', U.jc); setTimeout(() => { const el = document.querySelector('.wf-cj'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 600); break;
  }
});
document.addEventListener('input', e => {
  const t = e.target, k = t.dataset && t.dataset.iki;
  if (k === 'why') { U.why = t.value.slice(0, 300); if (U.bad && U.why.trim()) { U.bad = false; t.classList.remove('need'); } }
  if (k === 'note') U.nt = t.value.slice(0, 300);
  if (k === 'date') U.date = t.value;
});
document.addEventListener('keydown', e => {
  const k = e.target.dataset && e.target.dataset.iki;
  if (e.key === 'Enter' && k === 'why') { e.preventDefault(); if (U.cur >= 0) notOk(); }
  if (e.key === 'Enter' && k === 'note') { e.preventDefault(); const R = round(IV[U.jc], U.r), p = R && U.cur >= 0 ? R.pts[U.cur] : null; if (p) { save(U.cur, p.st, { note: U.nt.replace(/\s+/g, ' ').trim(), date: p.date, stay: true }); U.note = false; } else e.target.blur(); }
  if (e.key === 'Escape' && U.which) { U.which = null; B.render(); }
});
})();
