// The workflow of 4 Dec 2026 on the Service floor (Sam, 4 Dec 10:19 IST: "work flow sahi hai ... one shot"; Figma "Workflow
// (4 Dec)"), drawn in live.js's frame and saved by server/wf.js:
//   Reviews            a job card with Service complete waits for its advisor: the bike picture, a note, Complete job card (the
//                      Level 3 check and the bike checks are optional since Sam's 8 Dec ask). Bill Pay and Finalize Memo stay
//                      locked until then (the admin panel)
//   Booking calls      Rihan (and Sultan, the owners): every new online booking, pickup and visit, newest first; each call's
//                      result is kept with its time; Change slot; Push to reception after 3 tries without an answer
//   Booking follow-ups Misba (and Sultan, the owners): Due today / Later / Closed; Confirmed, Change slot, Follow up again,
//                      Not coming
//   the job card       Complete job card (the bike checks of insp.js beside it, optional since 8 Dec), the bike
//                      picture (23 points in their colours; the 3 bike checks of insp.js instead on the job cards made after 5 Dec),
//                      From the last visit (what the customer did not approve), the returns, Ready for pickup (the parts login)
//   Parts push         the parts login: "KA 17 AB 1234: the 4 parts you pushed are on the bill. Collect them from the counter."
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, ic, pill, toast, card } = B;
const R = () => { if (B.ui.route !== 'new' && !B.hold()) B.render(); };
const pad = n => String(n).padStart(2, '0');
const W = s => B.when(String(s || '').slice(0, 16)) || '';
const telOf = p => String(p || '').replace(/[^\d+]/g, '');
const plate = v => String(v || '').toUpperCase();

// ---------------- state ------------------------------------------------------------------------------------------------------------
let WM = null, WMAT = 0, WMSEQ = 0, OFF = false;      // GET /api/wf/me: the counts and what this login may do
let RV = null, RVERR = '', RVAT = 0;                   // Reviews
let BK = null, BKERR = '', BKAT = 0;                   // Booking calls
let FU = null, FUERR = '', FUAT = 0;                   // Booking follow-ups
let PP = null, PPAT = 0, PPSEEN = null;                // Ready for pickup (the parts login)
let CK = [], CKSEEN = null;                            // For checking: the parts out with the parts login, a return due
const JI = {}, JIAT = {};                              // job card -> GET /api/wf/jc/:id
let JISEQ = 0, SAVING = '', BOX = null, SL = null, SLERR = '';
const UIW = { ct: '', ft: '', rq: '', note: {}, hist: new Set() };
// a box of these pages is in use: nothing is drawn again under the fingers
const before = B.hold;
B.hold = () => !!(before && before()) || (() => { const a = document.activeElement; return !!(a && a.closest && a.closest('#root .wff') && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)); })();

const get = url => B.api('GET', url);
async function meLoad() {
  if (OFF || !B.ui.authed || (B.isIdle && B.isIdle())) return;   // (a stand-in with no cover today has no pages: Cover access)
  const seq = ++WMSEQ;
  try {
    const d = await get('/wf/me');
    if (seq !== WMSEQ) return;
    const was = JSON.stringify(WM), c0 = WM && WM.counts;
    WM = d; WMAT = Date.now();
    rings(c0, d.counts || {});
    if (JSON.stringify(d) !== was) R();
  } catch (e) { if (/^not found/i.test(e.message)) OFF = true; WMAT = Date.now(); }
}
async function rvLoad() {
  RVAT = Date.now();
  try { const d = await get('/wf/reviews'); const was = JSON.stringify(RV); RV = d; RVERR = ''; if (JSON.stringify(d) !== was && B.ui.route === 'reviews') R(); }
  catch (e) { const first = !RV && !RVERR; RVERR = e.message; if (first) R(); }
}
async function bkLoad() {
  BKAT = Date.now();
  try { const d = await get('/wf/bk'); const was = JSON.stringify(BK && BK.list); BK = d; BKERR = ''; if (JSON.stringify(d.list) !== was && B.ui.route === 'calls') { R(); drawBox(); } }
  catch (e) { const first = !BK && !BKERR; BKERR = e.message; if (first) R(); }
}
async function fuLoad() {
  FUAT = Date.now();
  try { const d = await get('/wf/fu'); const was = JSON.stringify(FU && FU.list); FU = d; FUERR = ''; if (JSON.stringify(d.list) !== was && B.ui.route === 'fu') { R(); drawBox(); } }
  catch (e) { const first = !FU && !FUERR; FUERR = e.message; if (first) R(); }
}
async function ppLoad() {
  PPAT = Date.now();
  try { const d = await get('/wf/pp'); const was = JSON.stringify([PP, CK]); PP = d.list || []; CK = Array.isArray(d.chk) ? d.chk : []; ppFresh(); ckFresh(); if (JSON.stringify([PP, CK]) !== was) R(); }
  catch { /* the next try */ }
}
async function jiLoad(id) {
  if (!(id > 0) || B.isFu() || (B.isPick() && !B.isPP())) return;   // (the pickup login with Prasad's parts push for the day: Cover access)
  const seq = ++JISEQ;
  JIAT[id] = Date.now();
  try {
    const d = await get('/wf/jc/' + id);
    if (seq !== JISEQ) return;
    const was = JSON.stringify(JI[id]);
    JI[id] = d;
    if (JSON.stringify(d) !== was && B.ui.route === 'jc' && +B.ui.param === id) R();
  } catch (e) { if (seq === JISEQ) JI[id] = { err: e.message }; }
}
// the advisor's bar (advjc.js, Sam 11 Dec) reads this job card info and reads it again after a change
B.wfInfo = id => JI[id] || null;
B.wfLoad = id => jiLoad(id);
// the job card's own data (live.js, after each read of the job card; mech.js and parts.js after a change)
const onJc0 = B.onJc;
B.onJc = id => { if (onJc0) onJc0(id); if (!JIAT[id] || Date.now() - JIAT[id] > 5000) jiLoad(id); };
const afterPoll = B.afterPoll;
B.afterPoll = D => { if (afterPoll) afterPoll(D); if (!WM && !OFF) meLoad(); };
setInterval(() => {
  if (OFF || !B.ui.authed || document.hidden || B.ui.route === 'new') return;
  const r = B.ui.route, now = Date.now();
  if (now - WMAT >= (['reviews', 'calls', 'fu'].includes(r) ? 8000 : 15000)) meLoad();
  if (r === 'reviews' && now - RVAT >= 10000) rvLoad();
  if (r === 'calls' && now - BKAT >= 8000) bkLoad();
  if (r === 'fu' && now - FUAT >= 8000) fuLoad();
  if (r === 'jc' && +B.ui.param > 0 && now - (JIAT[+B.ui.param] || 0) >= 10000) jiLoad(+B.ui.param);
  if (WM && WM.pp && B.isPP() && now - PPAT >= 10000) ppLoad();
}, 4000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && B.ui.authed) meLoad(); });

// ---------------- a bell (a browser plays sounds only after a tap on the page) -------------------------------------------------
let AC = null;
function unlock() {
  try {
    if (!AC) { const A = window.AudioContext || window.webkitAudioContext; if (A) AC = new A(); }
    if (AC && AC.state !== 'running') { const r = AC.resume(); if (r && r.catch) r.catch(() => {}); }
  } catch { AC = null; }
}
['pointerup', 'click', 'keydown', 'touchend'].forEach(t => document.addEventListener(t, unlock, { passive: true }));
function bell() {
  try {
    if (!AC || AC.state !== 'running') return;
    [0, 0.22].forEach(w => { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = 784; g.gain.value = 0.12; o.connect(g); g.connect(AC.destination); o.start(AC.currentTime + w); o.stop(AC.currentTime + w + 0.18); });
  } catch { /* no sound */ }
}
const nag = (title, text, button, route) => { try { if (window.parent !== window) window.parent.postMessage({ bsNag: { title, text, button, route } }, location.origin); } catch { /* not in the one screen */ } };
// Rihan: a booking waits for his call; Misba: a follow-up is due
function rings(c0, c) {
  if (!c0) return;
  if (B.isPick() && c.calls > (c0.calls || 0)) { bell(); toast('A booking waits for your call.'); nag('A booking to call', 'A new online booking (or a call back) waits for your call.', 'Open Booking calls', 'calls'); }
  if (B.isFu() && c.fu > (c0.fu || 0)) { bell(); toast('A booking follow-up is due.'); }
}
function ppFresh() {
  const open = (PP || []).filter(x => !x.pick), ids = new Set(open.map(x => x.rid));
  if (PPSEEN === null) { PPSEEN = ids; return; }
  const added = open.filter(x => !PPSEEN.has(x.rid));
  PPSEEN = ids;
  if (!added.length) return;
  const x = added[0];
  bell();
  nag('Parts ready for pickup', ppText(x), 'Open Parts push', 'parts');
}
// For checking (Sam 4 Dec): Saniya tapped Part ready: take it from her (a bell once); a return is due to the counter
function ckFresh() {
  const ids = new Set(CK.map(x => x.rid + '|' + x.k));
  if (CKSEEN === null) { CKSEEN = ids; return; }
  const added = CK.filter(x => !CKSEEN.has(x.rid + '|' + x.k));
  CKSEEN = ids;
  if (!added.length) return;
  const x = added[0];
  bell();
  nag('Part ready for checking', `${plate(x.plate) || 'Job card #' + x.jc}: take ${x.name} from Saniya. It must come back to the counter.`, 'Open Parts push', 'parts');
}
const ppText = x => `${plate(x.plate) || 'Job card #' + x.jc}: the ${x.n === 1 ? 'part' : x.n + ' parts'} you pushed ${x.n === 1 ? 'is' : 'are'} on the bill. Collect ${x.n === 1 ? 'it' : 'them'} from the counter.`;

// ---------------- the menu --------------------------------------------------------------------------------------------------------
B.wfNav = () => {
  if (!WM || OFF) return {};
  const c = WM.counts || {}, o = {}, n = v => (v > 0 ? String(v) : '');
  if (WM.adv && c.rev !== null && c.rev !== undefined) o.rev = ['reviews', 'Reviews', 'check', n(c.rev), c.rev > 0];
  if (WM.calls) o.calls = ['calls', 'Booking calls', 'phone', n(c.calls), c.calls > 0];
  if (WM.fuOn) o.fu = ['fu', 'Booking follow-ups', 'cal', n(c.fu), c.fu > 0];
  return o;
};
const isMgr = () => !!(WM && WM.calls && WM.fuOn && !B.isPick() && !B.isFu());

// ---------------- the bike picture: 23 points in their colours (newjc.js's order, front tyre first) -------------------------------
const POINTS = ['Front Tyre', 'Front Brake', 'Front Suspension/Forks', 'Front Mudguard', 'Headlight', 'Speedometer / Console', 'Handlebar / Switches',
  'Mirrors', 'Horn', 'Indicators (Front)', 'Fuel Tank', 'Seat', 'Engine', 'Exhaust / Silencer', 'Chain & Sprocket', 'Footrest', 'Rear Shock Absorber',
  'Rear Mudguard', 'Number Plate', 'Indicators (Rear)', 'Tail Light', 'Rear Brake', 'Rear Tyre'];
const XY = [[352, 186], [310, 160], [292, 116], [324, 104], [303, 76], [276, 50], [250, 36], [262, 16], [286, 98], [322, 80], [216, 64], [150, 66], [208, 128],
  [128, 144], [140, 172], [180, 152], [116, 104], [72, 104], [40, 116], [50, 88], [64, 76], [95, 160], [48, 196]];
const PCOL = { not_checked: ['Not checked', '#9EA3AB', '#FFFFFF'], in_service: ['In service', '#F5C518', '#1A1A1A'], done: ['Done', '#2E9E5C', '#FFFFFF'],
  scheduled: ['Scheduled', '#EE8A2C', '#FFFFFF'], not_approved: ['Next service', '#D64545', '#FFFFFF'] };
const PORDER = ['not_checked', 'in_service', 'done', 'scheduled', 'not_approved'];
const q2c = (a, c, b, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [(1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]]; });
const BIKE = [
  { c: [95, 160, 46] }, { c: [95, 160, 34] }, { c: [95, 160, 7] }, { c: [310, 160, 46] }, { c: [310, 160, 34] }, { c: [310, 160, 7] },
  { p: [...q2c([182, 60], [216, 38], [256, 56]), [252, 86], ...q2c([252, 86], [216, 92], [186, 84])], f: 1 },
  { p: [...q2c([108, 66], [150, 54], [190, 60]), [186, 78], [114, 80]], f: 1 },
  { p: [[56, 82], [112, 72], [124, 92], [70, 100]], f: 1 },
  { p: [[176, 102], [244, 102], [248, 150], [180, 156]], f: 1 },
  { p: [[96, 136], [166, 140], [166, 150], [104, 150]], f: 1 },
  { l: [[300, 152], [272, 54]] }, { l: [[316, 150], [286, 56]] }, { l: [[262, 46], [244, 34]] }, { l: [[262, 46], [266, 18]] },
  { l: [...q2c([282, 122], [310, 100], [338, 116])] }, { l: [...q2c([52, 122], [80, 96], [112, 108])] },
  { l: [[95, 160], [184, 142]] }, { l: [[120, 88], [110, 132]] }, { l: [[252, 62], [200, 140]] }, { l: [[132, 82], [186, 140]] },
  { e: [298, 76, 12, 9] }, { l: [[322, 80], [332, 80]] }, { l: [[50, 88], [40, 88]] }, { p: [[30, 108], [52, 108], [52, 124], [30, 124]], f: 2 },
];
const P2 = pts => pts.map(p => `${Math.round(p[0] * 10) / 10},${Math.round(p[1] * 10) / 10}`).join(' ');
const BODY = BIKE.map(s => s.c ? `<circle cx="${s.c[0]}" cy="${s.c[1]}" r="${s.c[2]}" class="ln"/>` : s.e ? `<ellipse cx="${s.e[0]}" cy="${s.e[1]}" rx="${s.e[2]}" ry="${s.e[3]}" class="ln"/>`
  : s.p ? `<polygon points="${P2(s.p)}" class="${s.f === 2 ? 'w2' : 'w1'}"/>` : `<polyline points="${P2(s.l)}" class="ln"/>`).join('');
// the points of a job card from any of the shapes they come in: [{label, st, date}], {label: [st, date]} or {label: {status, date}}
function norm(src) {
  const of = label => {
    if (Array.isArray(src)) { const x = src.find(y => y && y.label === label); return x ? [x.st || x.status, x.date] : null; }
    if (src && typeof src === 'object') { const v = src[label]; if (Array.isArray(v)) return v; if (v && typeof v === 'object') return [v.status || v.st, v.date]; if (typeof v === 'string') return [v, '']; }
    return null;
  };
  return POINTS.map((label, i) => { const v = of(label) || []; return { n: i + 1, label, st: PCOL[v[0]] ? v[0] : 'not_checked', date: String(v[1] || '').slice(0, 10) }; });
}
function bikeSvg(pts) {
  const dots = pts.map((p, i) => { const [x, y] = XY[i], c = PCOL[p.st];
    return `<g><title>${i + 1}. ${esc(p.label)}: ${c[0]}${p.date ? ' · ' + esc(p.date) : ''}</title><circle cx="${x}" cy="${y}" r="9.5" fill="${c[1]}" stroke="#FFFFFF" stroke-width="1.6"/><text x="${x}" y="${y + 3.4}" text-anchor="middle" fill="${c[2]}">${i + 1}</text></g>`; }).join('');
  return `<svg class="wf-bike" viewBox="0 0 400 220" role="img" aria-label="Bike picture: the 23 check points">${BODY}${dots}</svg>`;
}
// the picture, its colours with their counts, and the points to act on (in service, scheduled, next service)
B.bikePic = src => {
  const pts = norm(src), cnt = k => pts.filter(p => p.st === k).length;
  const act = pts.filter(p => ['in_service', 'scheduled', 'not_approved'].includes(p.st));
  return `<div class="wf-pic">${bikeSvg(pts)}<div class="wf-legend">${PORDER.map(k => `<span><i style="background:${PCOL[k][1]}"></i>${PCOL[k][0]} <b>${cnt(k)}</b></span>`).join('')}</div>
  ${act.length ? `<div class="wf-plist">${act.map(p => `<div><i style="background:${PCOL[p.st][1]};color:${PCOL[p.st][2]}">${p.n}</i><span>${esc(p.label)}</span><small>${PCOL[p.st][0]}${p.date ? ' · ' + esc(p.date.slice(8, 10) + '/' + p.date.slice(5, 7)) : ''}</small></div>`).join('')}</div>` : ''}</div>`;
};

// ---------------- the job card page: Complete job card, Ready for pickup (full width); picture, last visit, returns (right) -----
const RET_ST = { new: ['With Saniya', 'orange'], mgr: ['With the manager (damaged)', 'red'], dec: ['To close', 'violet'], acc: ['Back to stock', 'green'], closed: ['Closed', 'gray'] };
function ppBanner(x) {
  return `<section class="wf-ready" role="status"><span class="wf-ri">${ic('box')}</span><div class="grow"><b>Ready for pickup</b><span>${esc(ppText(x))}</span><small>Job card #${x.jc}${x.model ? ' · ' + esc(x.model) : ''} · on the bill ${esc(W(x.done))}</small></div>
  ${x.can ? `<button class="btn pri" data-wf="picked" data-rid="${x.rid}" data-p="${esc(plate(x.plate))}" ${SAVING ? 'disabled' : ''}>${ic('check')}Collected</button>` : ''}</section>`;
}
// a part out for checking: Return due to the counter; Given to the counter only after Saniya's Received back
function ckCard(x) {
  const back = !!x.back;
  return `<section class="wf-chk${back ? ' back' : ''}" role="status"><span class="wf-chkt">FOR CHECKING</span><div class="grow"><b>${back ? 'Saniya received it back: tap Given to the counter' : 'Return due to the counter'}</b>
  <span>${esc(plate(x.plate) || 'Job card #' + x.jc)} · ${esc(x.name)}${x.q > 1 ? ' ×' + x.q : ''}</span>
  <small>Job card #${x.jc}${x.model ? ' · ' + esc(x.model) : ''} · ready at Saniya ${esc(W(x.out))}${back ? ` · back with Saniya ${esc(W(x.back.at))}` : ''}</small>
  ${back ? '' : '<small>Take it from Saniya for the mechanic. If it fits, tell Saniya: she puts it on the job card. If not, bring it back to her.</small>'}</div>
  <span class="wf-chka"><button class="btn${back ? ' pri' : ''}" data-wf="given" data-rid="${x.rid}" data-k="${esc(x.k)}" data-n="${esc(x.name)}" ${back && !SAVING ? '' : 'disabled'}>${ic('check')}Given to the counter</button>${back ? '' : '<small>After Saniya taps Received back</small>'}</span></section>`;
}
// Sam 8 Dec: the Level 3 check is optional: a line to know, never a lock (nothing when the job card has no 3-level check)
function l3Line(l) {
  if (!l || !l.known || !l.req) return '';
  if (l.passed) return `<span class="wf-l3 ok">✓ Level 3 check (test ride) passed${l.by ? ' · ' + esc(l.by) : ''}${l.at ? ' · ' + esc(W(l.at)) : ''}</span>`;
  if (l.st) return '<span class="wf-l3 gray">Level 3 check saved as rework (optional).</span>';
  return '<span class="wf-l3 gray">Level 3 check (test ride): not done (optional).</span>';
}
// Sam 18 Dec 3:47 PM IST: the owner opens a completed job card (and its paid or locked bill) again
function reopenBox(d) {
  const sh = (d.shut || []).map(b => `${esc(b.no)} (${esc(b.st)})`).join(', ');
  return `<section class="wf-cj ro"><div class="wf-cjh"><span class="wf-ck">${ic('pen')}</span><b>Owner: open this job card again</b></div>
  <p class="note">${d.done ? 'Its Complete is undone: an advisor completes it again after the changes, then Bill Pay opens. ' : ''}${sh ? `Its bill ${sh} opens too, so the labour and parts can change; then the payment is taken again.` : ''}</p>
  <div class="row"><button class="btn" data-wf="reopen" data-id="${d.jc}" ${SAVING ? 'disabled' : ''}>${ic('pen')}${SAVING === 'ro' + d.jc ? 'Opening…' : 'Reopen job card'}</button></div></section>`;
}
function doneBox(d) { const h = doneBox0(d); return d.own && (d.done || (d.shut && d.shut.length)) ? h + reopenBox(d) : h; }
function doneBox0(d) {
  const id = d.jc;
  if (d.done) {
    const rep = d.done.rep === 'sent' ? 'The service report went to the customer on WhatsApp.' : d.done.rep ? `The service report was not sent${d.done.why ? ': ' + esc(d.done.why) : '.'}` : 'The service report is being sent to the customer on WhatsApp.';
    return `<section class="wf-cj done"><div class="wf-cjh"><span class="wf-ck">✓</span><b>Job card completed</b><small>${esc(d.done.by)} · ${esc(W(d.done.at))}</small></div>
    <p class="note">Bill Pay and Finalize Memo are open. ${rep}${d.done.note ? `<br>Note: ${esc(d.done.note)}` : ''}</p></section>`;
  }
  // Sam 11 Dec: the advisor's bar (advjc.js) has Work done, Service complete and Complete job card (its popup), all optional
  if (d.adv && B.delOpen) return '';
  // Service complete: the advisors' since Sam's 8 Dec 6:45 PM ask, after Sameer's Work done (any job card, old or new flow)
  if (!d.sc && d.adv && d.wd) return scBox(d);
  if (!d.need) return '';
  if (!d.sc) return d.adv ? `<section class="wf-cj wait"><div class="wf-cjh"><span class="wf-ck">${ic('clock')}</span><b>Complete job card</b>${pill('After Service complete', 'gray')}</div>
    <p class="note">After Sameer's Work done, an advisor marks Service complete here, then completes the job card. Bill Pay and Finalize Memo stay locked until an advisor completes it.</p></section>` : '';
  if (!d.adv) return `<section class="wf-cj wait"><div class="wf-cjh"><span class="wf-ck">${ic('clock')}</span><b>Waiting for the advisor</b>${pill('Service complete', 'green')}</div>
    <p class="note">The advisor checks the bike and completes the job card. Bill Pay and Finalize Memo open after that.</p></section>`;
  const l = d.l3, note = UIW.note[id] || '';
  // check 3 of the bike check (insp.js) and the test ride: optional since Sam's 8 Dec ask, shown, never a lock
  const k = d.insp, block = false;
  const k3Line = !k ? '' : k.n3 >= k.N && k.ride ? `<span class="wf-l3 ok">✓ Bike check 3 (final): 23 of 23, test ride taken</span>`
    : `<span class="wf-l3 gray">Bike check 3 (final): ${k.n3} of ${k.N}${k.ride ? ', test ride taken' : ''} (optional) <button class="link" data-go="check" data-param="${id}-3">Open check 3 ›</button></span>`;
  return `<section class="wf-cj ready"><div class="wf-cjh"><span class="wf-ck">${ic('check')}</span><b>Complete job card</b>${pill('Service complete ' + W(d.sc.at), 'green')}</div>
  ${k3Line}${l3Line(l)}
  <label class="field wff">Note on the service report (optional)<textarea class="inp" id="wf-note-${id}" data-wfi="note" data-id="${id}" rows="2" maxlength="500" placeholder="For example: chain cleaned and adjusted; front brake pads at 30%">${esc(note)}</textarea></label>
  <div class="row"><button class="btn pri" data-wf="complete" data-id="${id}" ${block || SAVING ? 'disabled' : ''}>${ic('check')}${SAVING === 'jc' + id ? 'Completing…' : 'Complete job card'}</button></div>
  <p class="note">Bill Pay and Finalize Memo open at once. The service report PDF with the bike pictures goes to the customer on WhatsApp only when an inspection was done (the bike check or a Level check).</p></section>`;
}
// Service complete (the advisors', Sam 8 Dec 6:45 PM IST): Sameer's Work done and every customer issue marked
function scBox(d) {
  const id = d.jc, i = d.iss, ok = !i || i.marked >= i.n;
  const conds = [[true, `Work done ${W(d.wd.at)}${d.wd.by ? ' · ' + d.wd.by : ''}`],
    [ok, !i ? 'Customer issues (checked when you save)' : i.n ? `Every customer issue marked (${i.marked} of ${i.n})` : 'Every customer issue marked (no issue written)']];
  return `<section class="wf-cj ${ok ? 'ready' : 'wait'}"><div class="wf-cjh"><span class="wf-ck">${ic(ok ? 'check' : 'clock')}</span><b>Service complete</b>${pill(ok ? 'Ready' : 'Not yet', ok ? 'yel' : 'gray')}</div>
  <div class="scc">${conds.map(([y, t]) => `<span class="${y ? 'ok' : ''}">${y ? '✓' : '○'} ${esc(t)}</span>`).join('')}</div>
  <div class="row"><button class="btn pri" data-wf="sc" data-id="${id}" ${ok && !SAVING ? '' : 'disabled'}>${ic('check')}${SAVING === 'sc' + id ? 'Saving…' : 'Service complete'}</button></div>
  <p class="note">${ok ? 'The customer\'s app then shows Service complete. Next: Complete job card, then the bill.' : 'Sameer marks each customer issue Done or Not done first.'} The bike checks and the 3-level check are optional.</p></section>`;
}
B.wfJc = id => {
  const d = JI[id], ins = B.inspJc ? B.inspJc(id) : '';   // the 3 bike checks (insp.js), above Complete job card
  if (!d || d.err || d.jc !== id) return ins;
  return ((d.ck || []).map(ckCard).join('')) + ((d.pp || []).filter(x => !x.pick).map(ppBanner).join('')) + ins + (B.isPP() ? '' : doneBox(d));
};
B.wfPic = JCd => {
  if (!JCd || !JCd.jc) return '';
  const id = JCd.jc.id, d = JI[id], out = [];
  // a job card with the 3 bike checks shows them above (insp.js), not this picture
  if (JCd.pmap && Object.keys(JCd.pmap).some(k => POINTS.includes(k)) && !(B.inspHas && B.inspHas(id))) {
    const pts = norm(JCd.pmap);
    out.push(card('Bike picture', B.bikePic(JCd.pmap), `${pts.filter(p => p.st !== 'not_checked').length} of ${POINTS.length} checked`));
  }
  if (d && !d.err && d.jc === id) {
    const nx = d.next || { parts: [], points: [] };
    if (nx.parts.length || nx.points.length) out.push(card('From the last visit · not approved', `<div>${nx.parts.map(x => `<div class="chk"><span class="c">${ic('box')}</span><span class="grow"><b>${esc(x.name)}${x.q > 1 ? ' × ' + x.q : ''}</b><br><small class="muted">Job card #${x.jc}${x.at ? ' · ' + esc(W(x.at)) : ''}${x.note ? ' · ' + esc(x.note) : ''}</small></span>${pill('Part not approved', 'red')}</div>`).join('')}
      ${nx.points.map(x => `<div class="chk"><span class="c" style="color:${PCOL.not_approved[1]}">●</span><span class="grow"><b>${esc(x.label)}</b><br><small class="muted">Job card #${x.jc}${x.at ? ' · ' + esc(x.at) : ''}</small></span>${pill('Next service', 'red')}</div>`).join('')}</div>
      <p class="note">The customer said no to these last time. Ask again on this visit.</p>`, String(nx.parts.length + nx.points.length)));
    if (d.ret && d.ret.length) out.push(card('Returns', `<div>${d.ret.map(r => { const s = RET_ST[r.st] || [r.st || '—', 'gray']; return `<div class="chk"><span class="c">↩</span><span class="grow"><b>${esc(r.part)}${r.q > 1 ? ' × ' + r.q : ''}</b><br><small class="muted">${esc(r.why)}${r.note ? ' · ' + esc(r.note) : ''} · ${esc(W(r.at))}${r.by ? ' · ' + esc(r.by) : ''}</small></span>${pill(s[0], s[1])}</div>`; }).join('')}</div>`, String(d.ret.length)));
  }
  return out.join('');
};

// ---------------- Reviews ---------------------------------------------------------------------------------------------------------
B.routes.reviews = () => {
  const head = B.top('Reviews', 'After Sameer\'s Work done: the advisor marks Service complete, looks at the bike and completes the job card. Oldest first.');
  if (!RV) { if (!RVERR) rvLoad(); return head + (RVERR ? `<div class="errbox">${esc(RVERR)}</div>` : '<section class="card"><div class="empty">Reading…</div></section>'); }
  if (!RV.ready) return head + '<div class="warnbox">The admin panel does not have this yet: the owner runs the update first.</div>';
  const q = UIW.rq.toUpperCase().replace(/[^A-Z0-9]/g, ''), L = RV.list.filter(x => !q || plate(x.plate).replace(/[^A-Z0-9]/g, '').includes(q) || String(x.jc).includes(q));
  const today = RV.done.filter(x => String(x.at).slice(0, 10) === RV.today).length, old = RV.list[0], since = x => x.sc || x.wd;
  const kpi = (l, v, n, cls = '') => `<div class="kpi ${cls}"><span class="l">${l}</span><span class="v">${v}</span><span class="n">${n}</span></div>`;
  const rows = L.map(x => `<button class="wf-row wf-rv" data-go="jc" data-param="${x.jc}"><span class="wf-m"><b><span class="mono">${esc(plate(x.plate) || '—')}</span> · #${x.jc}</b><small>${esc([x.make, x.model].filter(Boolean).join(' ') || '—')}${x.bill ? ' · bill ' + esc(x.bill) : ''}</small></span>
   <span class="wf-m"><small>Advisor</small><b>${esc(x.adv || '—')}</b></span><span class="wf-m"><small>Mechanic</small><b>${esc(x.mech || '—')}</b></span>
   <span class="wf-m"><small>${x.sc ? 'Service complete' : 'Work done · Service complete next'}</small><b>${esc(W(since(x)))}</b><small class="tone-${B.since(since(x)) > 120 ? 'red' : 'orange'}">waiting ${esc(B.dur(B.since(since(x))) || '0m')}</small></span><span class="wf-go">Open ›</span></button>`).join('');
  const done = RV.done.slice(0, 40).map(x => `<button class="wf-row" data-go="jc" data-param="${x.jc}"><span class="wf-m"><b><span class="mono">${esc(plate(x.plate) || '—')}</span> · #${x.jc}</b><small>${esc(x.model || '')}</small></span>
   <span class="wf-m"><small>Completed</small><b>${esc(W(x.at))}</b><small>${esc(x.by)}</small></span><span class="wf-m">${x.rep ? pill(x.rep === 'sent' ? 'Report sent' : 'Report not sent', x.rep === 'sent' ? 'green' : 'gray') : pill('Report being sent', 'yel')}${x.why ? `<small class="muted">${esc(x.why)}</small>` : ''}</span></button>`).join('');
  return head + `<div class="kpis">${kpi('Waiting to complete', RV.list.length, 'Work done or Service complete, job card not completed', RV.list.length ? 'hot' : '')}${kpi('Completed today', today, 'Bill Pay and Finalize Memo open')}${kpi('Waiting longest', old ? esc(B.dur(B.since(since(old))) || '0m') : '—', old ? `<span class="mono">${esc(plate(old.plate))}</span> · #${old.jc}` : 'Nothing waits', 'sm')}</div>
  <section class="card"><div class="between wf-bar"><h2>Service complete</h2><label class="sbox wf-q">${ic('search')}<input id="wf-rq" data-wfi="rq" value="${esc(UIW.rq)}" placeholder="Vehicle no. or job card" autocomplete="off"></label></div>
  ${rows ? `<div class="wf-list">${rows}</div>` : `<div class="empty">${RV.list.length ? 'Nothing like that.' : 'Nothing waits for review.'}</div>`}
  <p class="note">Open a job card: Service complete (after Sameer's Work done), then Complete job card (bike check 3 and the Level 3 check are optional). Bill Pay and Finalize Memo stay locked until then. Only the advisors, Sultan and the owners do these.</p></section>
  ${done ? card('Completed · last 7 days', `<div class="wf-list">${done}</div>`, String(RV.done.length)) : ''}`;
};

// ---------------- the online bookings: Rihan's calls and Misba's follow-ups ------------------------------------------------------
const RES0 = { confirmed: 'Confirmed', rnr: 'RNR (rang, no answer)', busy: 'Busy / call cut', off: 'Switched off / not reachable', later: 'Call back later',
  cancel: 'Customer cancelled', push: 'Pushed to reception', slot: 'Slot changed', again: 'Follow up again', notcoming: 'Not coming' };
const NC0 = ['Not needed now', 'Went to another shop', 'Price', 'Vehicle sold', 'Wrong number', 'Other'];
const RESL = r => ((BK && BK.res) || (FU && FU.res) || RES0)[r] || RES0[r] || r;
const nowS = () => { const d = new Date(B.nowMs()); return `${B.ymdOf(d.getTime())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
const dayTxt = ymd => (ymd ? B.when(ymd, false) : '');
const bkFind = id => ((BK && BK.list) || []).concat((FU && FU.list) || []).find(b => b.id === id) || null;
const dueAt = b => (b.st === 'later' ? b.cb : b.st === 'rec' ? b.fu : '');
function stPill(b, n = nowS()) {
  if (b.f === 'cancelled' || b.st === 'cancel') return pill(b.why ? (b.why === 'Customer cancelled' ? 'Cancelled' : 'Not coming · ' + b.why) : 'Cancelled', 'gray');
  if (b.f === 'converted') return pill('Job card made', 'green');
  if (b.st === 'conf' || b.f === 'confirmed') return pill('Confirmed', 'green');
  if (b.st === 'rec') return pill(b.fu && b.fu > n ? 'Follow up ' + W(b.fu) : 'With reception · due', b.fu && b.fu > n ? 'violet' : 'red');
  if (b.st === 'later') return pill('Call back ' + W(b.cb), b.cb <= n ? 'red' : 'orange');
  if (b.na) return pill(`${b.na} of 3 without an answer`, 'orange');
  return pill('New', 'yel');
}
function bkCard(b, page) {
  const n = nowS(), open = b.f === 'pending', last = b.calls[b.calls.length - 1], hist = UIW.hist.has(b.id), dis = SAVING ? 'disabled' : '';
  const info = [b.type, b.bike].filter(Boolean).map(esc).join(' · ');
  let acts = '';
  if (page === 'calls' && open && ['new', 'later'].includes(b.st)) {
    acts = `<button class="btn pri" data-wf="res" data-id="${b.id}" ${dis}>${ic('phone')}Call result</button><button class="btn" data-wf="slot" data-id="${b.id}" data-via="bk" ${dis}>${ic('cal')}Change slot</button>`
      + (b.na >= 3 || isMgr() ? `<button class="btn ${b.na >= 3 ? 'dark' : ''}" data-wf="push" data-id="${b.id}" ${dis}>Push to reception${b.na >= 3 ? '' : ` (${b.na}/3)`}</button>` : '');
  } else if (page === 'calls' && open && b.st === 'conf' && b.mode === 'pickup') {
    acts = `<button class="btn" data-go="pickups">${ic('bike')}Accept it on Pickups</button>`;
  } else if (page === 'fu' && open && b.st === 'rec') {
    acts = `<button class="btn pri" data-wf="fuok" data-id="${b.id}" ${dis}>${ic('check')}Confirmed</button><button class="btn" data-wf="slot" data-id="${b.id}" data-via="fu" ${dis}>${ic('cal')}Change slot</button>`
      + `<button class="btn" data-wf="again" data-id="${b.id}" ${dis}>${ic('clock')}Follow up again</button><button class="btn" data-wf="nc" data-id="${b.id}" ${dis}>Not coming</button>`;
  } else if (page === 'calls' && b.st === 'rec' && isMgr()) acts = '<button class="btn" data-go="fu">Open Booking follow-ups ›</button>';
  const call = b.ph && open && !['conf', 'cancel'].includes(b.st) ? `<a class="btn wf-call" href="tel:${esc(telOf(b.ph))}">${ic('phone')}<span class="mono">${esc(b.ph)}</span></a>` : b.ph ? `<span class="mono muted">${esc(b.ph)}</span>` : '';
  return `<div class="wf-bk ${b.st} ${dueAt(b) && dueAt(b) <= n && open ? 'due' : ''}"><div class="wf-bkh"><b>${esc(b.n || 'Customer')}</b>${b.mode === 'pickup' ? pill('Pickup', 'violet') : pill('Visit', 'blue')}${stPill(b, n)}</div>
  <div class="wf-bkb"><small>Booked ${esc(W(b.at))}${b.sched ? ' · for <b>' + esc(dayTxt(b.sched)) + '</b>' : ''}${b.slot ? ' · moved to <b>' + esc(b.slot) + '</b>' : ''}</small>
   ${info ? `<small>${info}</small>` : ''}${b.mode === 'pickup' && b.addr ? `<small>${ic('map')} ${esc(b.addr)}</small>` : ''}${b.note ? `<small class="wf-pre">“${esc(b.note)}”</small>` : ''}
   ${b.rec ? `<small>Pushed to reception by ${esc(b.rec.by)} · ${esc(W(b.rec.at))}</small>` : ''}${b.done ? `<small>${b.st === 'conf' ? 'Confirmed' : 'Closed'} by ${esc(b.done.by)} · ${esc(W(b.done.at))}</small>` : ''}${b.wnote ? `<small>Note: ${esc(b.wnote)}</small>` : ''}
   ${b.tries ? `<button class="link wf-hb" data-wf="hist" data-id="${b.id}">${b.tries} ${b.tries === 1 ? 'try' : 'tries'} · last: ${esc(RESL(last && last.res))} ${esc(W(last && last.at))} ${hist ? '▴' : '▾'}</button>` : '<small class="muted">Not called yet</small>'}
   ${hist ? `<div class="wf-hist">${b.calls.slice().reverse().map(c => `<div><span class="mono">${esc(W(c.at))}</span><b>${esc(RESL(c.res))}</b><small>${esc(c.by)}${c.note ? ' · ' + esc(c.note) : ''}</small></div>`).join('')}</div>` : ''}</div>
  <div class="wf-bka">${call}${acts}</div></div>`;
}
function tabs(key, list, cur) {
  return `<div class="seg" role="tablist">${list.map(([t, l, n]) => `<button class="${cur === t ? 'on' : ''}" data-wf="tab" data-k="${key}" data-t="${t}" role="tab" aria-selected="${cur === t}">${l}<b>${n}</b></button>`).join('')}</div>`;
}
const byAtDesc = (a, b) => String(b.at).localeCompare(String(a.at)) || b.id - a.id;
const byDue = (a, b) => String(dueAt(a) || a.at).localeCompare(String(dueAt(b) || b.at)) || a.id - b.id;
B.routes.calls = () => {
  const head = B.top('Booking calls', 'Every new online booking, pickup and visit, newest first. Save each call. After 3 tries without an answer, push it to reception.');
  if (!BK) { if (!BKERR) bkLoad(); return head + (BKERR ? `<div class="errbox">${esc(BKERR)}</div>` : '<section class="card"><div class="empty">Reading the bookings…</div></section>'); }
  const n = nowS(), L = BK.list;
  const g = {
    call: L.filter(b => b.f === 'pending' && ['new', 'later'].includes(b.st)),
    conf: L.filter(b => b.st === 'conf' || (b.f === 'confirmed' && !['rec', 'cancel'].includes(b.st))),
    rec: L.filter(b => b.st === 'rec' && b.f === 'pending'),
    closed: L.filter(b => b.st === 'cancel' || b.f === 'cancelled'),
  };
  const due = g.call.filter(b => b.st === 'new' || !b.cb || b.cb <= n).sort(byAtDesc), later = g.call.filter(b => b.st === 'later' && b.cb && b.cb > n).sort(byDue);
  g.call = [...due, ...later];
  const T = [['call', 'To call', due.length], ['conf', 'Confirmed', g.conf.length], ['rec', 'With reception', g.rec.length], ['closed', 'Closed', g.closed.length]];
  const tab = g[UIW.ct] ? UIW.ct : 'call', list = tab === 'call' ? g.call : g[tab].sort(byAtDesc);
  const warn = BK.write ? '' : '<div class="warnbox">The online bookings list is not changed from this panel yet: the owner runs <b>bash /root/bs-erp-update.sh pickup</b>. The calls are saved here meanwhile.</div>';
  return head + warn + `<section class="card"><div class="bar2">${tabs('ct', T, tab)}</div>
  ${list.length ? `<div class="wf-bks">${list.map(b => bkCard(b, 'calls')).join('')}</div>` : `<div class="empty">${tab === 'call' ? 'No booking waits for a call.' : 'Nothing here.'}</div>`}
  <p class="note">${BK.app ? 'Change slot moves the booking in the customer\'s app too: the customer sees "Your booking moved to …".' : 'The customer\'s app is not linked: Change slot changes the day here and in the online bookings list.'} A confirmed pickup: accept it on Pickups; the customer gets the pickup code.</p></section>`;
};
B.routes.fu = () => {
  const head = B.top('Booking follow-ups', 'The bookings Rihan could not reach after 3 tries. Call the customer, then save what the customer said.');
  if (!FU) { if (!FUERR) fuLoad(); return head + (FUERR ? `<div class="errbox">${esc(FUERR)}</div>` : '<section class="card"><div class="empty">Reading the follow-ups…</div></section>'); }
  const today = B.todayYmd(), L = FU.list;
  const g = {
    due: L.filter(b => b.st === 'rec' && b.f === 'pending' && (!b.fu || b.fu.slice(0, 10) <= today)).sort(byDue),
    later: L.filter(b => b.st === 'rec' && b.f === 'pending' && b.fu && b.fu.slice(0, 10) > today).sort(byDue),
    closed: L.filter(b => b.st !== 'rec' || b.f !== 'pending').sort((a, b) => String((b.done && b.done.at) || b.at).localeCompare(String((a.done && a.done.at) || a.at))),
  };
  const T = [['due', 'Due today', g.due.length], ['later', 'Later', g.later.length], ['closed', 'Closed', g.closed.length]];
  const tab = g[UIW.ft] ? UIW.ft : 'due';
  return head + `<section class="card"><div class="bar2">${tabs('ft', T, tab)}</div>
  ${g[tab].length ? `<div class="wf-bks">${g[tab].map(b => bkCard(b, 'fu')).join('')}</div>` : `<div class="empty">${tab === 'due' ? 'No follow-up is due today.' : 'Nothing here.'}</div>`}
  <p class="note">Confirmed: a visit shows as Confirmed to the advisors; a pickup goes to Rihan to accept. Not coming closes the booking and cancels it in the customer's app.</p></section>`;
};

// ---------------- the box: a call's result, a new slot, follow up again, not coming ----------------------------------------------
const local = ms => { const d = new Date(ms); return `${B.ymdOf(ms)}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
function quick() {
  const now = B.nowMs(), h = new Date(now).getUTCHours() + new Date(now).getUTCMinutes() / 60, tm = B.ymdOf(now + 864e5);
  return [['In 1 hour', local(now + 3600e3)], ['In 3 hours', local(now + 3 * 3600e3)], h < 17.5 ? ['Today 6 pm', B.todayYmd() + 'T18:00'] : null, ['Tomorrow 11 am', tm + 'T11:00'], ['Tomorrow 4 pm', tm + 'T16:00']].filter(Boolean);
}
async function slotsLoad() {
  SL = null; SLERR = ''; drawBox();
  try { SL = await get('/wf/slots'); const d0 = SL.days.find(d => d.slots.some(s => s.state === 'open')); if (BOX && BOX.k === 'slot' && !BOX.day) BOX.day = d0 ? d0.date : (SL.days[0] || {}).date; }
  catch (e) { SLERR = e.message; }
  drawBox();
}
function boxBody(b) {
  const x = BOX, dis = SAVING ? 'disabled' : '';
  const who = `<div class="wf-who"><b>${esc(b.n || 'Customer')}</b>${b.mode === 'pickup' ? pill('Pickup', 'violet') : pill('Visit', 'blue')}${b.ph ? `<a class="mono" href="tel:${esc(telOf(b.ph))}">${esc(b.ph)}</a>` : ''}
   <small>Booked ${esc(W(b.at))}${b.sched ? ' · for ' + esc(dayTxt(b.sched)) : ''}${b.slot ? ' · moved to ' + esc(b.slot) : ''}${b.tries ? ` · ${b.tries} ${b.tries === 1 ? 'try' : 'tries'} so far` : ''}</small></div>`;
  const noteF = (lbl = 'Note (optional)') => `<label class="field">${lbl}<input class="inp" id="wf-bnote" data-wfb="note" maxlength="300" value="${esc(x.note)}" autocomplete="off"></label>`;
  const when = lbl => `<label class="field">${lbl}<input class="inp" id="wf-bat" data-wfb="at" type="datetime-local" value="${esc(x.at)}" min="${esc(local(B.nowMs()))}"></label>
   <div class="chips">${quick().map(([l, v]) => `<button type="button" class="chip ${x.at === v ? 'on' : ''}" data-wf="qat" data-v="${v}">${l}</button>`).join('')}</div>`;
  if (x.k === 'res') {
    const R6 = ['confirmed', 'rnr', 'busy', 'off', 'later', 'cancel'];
    return [`Call result`, who + `<div class="wf-choice">${R6.map(r => `<button type="button" class="${x.res === r ? 'on' : ''} r-${r}" data-wf="pick" data-v="${r}">${esc(RESL(r))}</button>`).join('')}</div>
     ${x.res === 'later' ? when('Call back at') : ''}${x.res === 'cancel' ? `<label class="field">Why did the customer cancel? (required)<input class="inp" id="wf-bwhy" data-wfb="why" maxlength="120" value="${esc(x.why)}" autocomplete="off"></label>` : ''}
     ${x.res ? noteF() : '<p class="note">Call the customer first, then pick what happened.</p>'}`, x.res ? `<button class="btn pri" type="submit" ${dis}>${ic('check')}${SAVING ? 'Saving…' : 'Save the call'}</button>` : ''];
  }
  if (x.k === 'again') return ['Follow up again', who + when('Call again at') + noteF(), `<button class="btn pri" type="submit" ${dis}>${ic('clock')}${SAVING ? 'Saving…' : 'Save'}</button>`];
  if (x.k === 'nc') {
    const L = (FU && FU.why) || NC0;
    return ['Not coming', who + `<div class="wf-choice">${L.map(w => `<button type="button" class="${x.why === w ? 'on' : ''}" data-wf="ncw" data-v="${esc(w)}">${esc(w)}</button>`).join('')}</div>${noteF(x.why === 'Other' ? 'The reason (required)' : 'Note (optional)')}
     <p class="note">The booking closes and is cancelled in the customer's app.</p>`, `<button class="btn dark" type="submit" ${x.why ? dis : 'disabled'}>${SAVING ? 'Saving…' : 'Close: not coming'}</button>`];
  }
  // a new slot
  let body = '';
  if (SLERR) body = `<div class="errbox">${esc(SLERR)}</div><button type="button" class="btn" data-wf="slre">Try again</button>`;
  else if (!SL) body = '<div class="empty">Reading the slots…</div>';
  else {
    const day = SL.days.find(d => d.date === x.day) || SL.days[0];
    body = `<div class="wf-days">${SL.days.map(d => { const o = d.slots.filter(s => s.state === 'open').length; return `<button type="button" class="${day && d.date === day.date ? 'on' : ''}" data-wf="sday" data-v="${d.date}" ${o ? '' : 'aria-disabled="true"'}><small>${esc(d.weekday)}</small><b>${d.day}</b><small>${o ? o + ' open' : 'Full'}</small></button>`; }).join('')}</div>
    <div class="wf-slots">${day ? day.slots.map(s => `<button type="button" class="${x.start === s.start ? 'on' : ''} ${s.state}" data-wf="sslot" data-v="${esc(s.start)}" ${s.state === 'open' ? '' : 'disabled'}>${esc(s.label)}<small>${s.state === 'full' ? 'Full' : s.state === 'past' ? 'Over' : s.left !== null && s.left !== undefined ? s.left + ' left' : 'Open'}</small></button>`).join('') : ''}</div>
    ${SL.app ? '' : '<p class="note">The customer\'s app is not linked: only the day in the online bookings list changes.</p>'}`;
  }
  return ['Change slot', who + body, `<button class="btn pri" type="submit" ${x.start ? dis : 'disabled'}>${ic('cal')}${SAVING ? 'Moving…' : 'Move the booking'}</button>`];
}
function drawBox() {
  let el = document.getElementById('wfbox');
  const b = BOX && bkFind(BOX.id);
  if (!BOX || !b || !B.ui.authed) { if (el) el.remove(); if (BOX && !b) BOX = null; return; }
  const a = document.activeElement, fid = a && el && el.contains(a) ? a.id : '', pos = fid && a.selectionStart;
  if (!el) { el = document.createElement('div'); el.id = 'wfbox'; el.className = 'scrim'; document.body.appendChild(el); }
  const [title, body, btn] = boxBody(b);
  el.innerHTML = `<form class="modal wf-modal" role="dialog" aria-modal="true" aria-labelledby="wfboxT" data-wf-form="1">
   <div class="between"><h2 id="wfboxT">${esc(title)}</h2><button type="button" class="btn" data-wf="close" aria-label="Close">✕</button></div>
   ${body}${BOX.err ? `<div class="errbox">${esc(BOX.err)}</div>` : ''}${btn ? `<div class="row">${btn}</div>` : ''}</form>`;
  const f = fid ? document.getElementById(fid) : BOX.focus ? el.querySelector(BOX.focus) : null;
  if (f) { f.focus(); try { if (pos != null) f.setSelectionRange(pos, pos); } catch { /* not a text box */ } }
  BOX.focus = '';
}
function openBox(k, id, extra = {}) {
  BOX = { k, id, res: '', at: '', why: '', note: '', day: '', start: '', err: '', focus: '', ...extra };
  if (k === 'slot') slotsLoad(); else drawBox();
}
const closeBox = () => { if (SAVING) return; BOX = null; drawBox(); };
window.addEventListener('hashchange', () => { if (BOX && !SAVING) { BOX = null; drawBox(); } });

// ---------------- saving -----------------------------------------------------------------------------------------------------------
async function post(key, url, body) {
  if (SAVING) return null;
  SAVING = key; if (BOX) BOX.err = ''; drawBox(); R();
  try {
    const r = await B.api('POST', url, body || {});
    toast([r.msg, r.warn].filter(Boolean).join(' ') || 'Saved.');
    return r;
  } catch (e) { if (BOX) BOX.err = e.message; else toast(e.message); return null; }
  finally { SAVING = ''; drawBox(); R(); }
}
const refresh = () => { meLoad(); if (B.ui.route === 'calls' || BK) bkLoad(); if (B.ui.route === 'fu' || FU) fuLoad(); setTimeout(() => B.poll(), 500); };
async function saveBox() {
  const x = BOX;
  if (!x || SAVING) return;
  let r = null;
  if (x.k === 'res') {
    if (!x.res) return;
    if (x.res === 'later' && !x.at) { x.err = 'Pick when to call back.'; drawBox(); return; }
    if (x.res === 'cancel' && !x.why.trim()) { x.err = 'Write why the customer cancelled.'; drawBox(); return; }
    r = await post('res', `/wf/bk/${x.id}/call`, { res: x.res, note: x.note, at: x.res === 'later' ? x.at : '', why: x.res === 'cancel' ? x.why : '' });
  } else if (x.k === 'again') {
    if (!x.at) { x.err = 'Pick the day and time of the next call.'; drawBox(); return; }
    r = await post('again', `/wf/fu/${x.id}/again`, { at: x.at, note: x.note });
  } else if (x.k === 'nc') {
    if (!x.why) return;
    if (x.why === 'Other' && !x.note.trim()) { x.err = 'Write the reason.'; drawBox(); return; }
    r = await post('nc', `/wf/fu/${x.id}/notcoming`, { why: x.why, note: x.note });
  } else if (x.k === 'slot') {
    if (!x.start) return;
    r = await post('slot', `/wf/${x.via === 'fu' ? 'fu' : 'bk'}/${x.id}/slot`, { start: x.start });
  }
  if (r) { BOX = null; drawBox(); refresh(); }
}
document.addEventListener('submit', e => {
  if (!e.target.dataset || e.target.dataset.wfForm !== '1') return;
  e.preventDefault(); e.stopPropagation();
  saveBox();
}, true);

// ---------------- events -----------------------------------------------------------------------------------------------------------
document.addEventListener('click', e => {
  const t = e.target.closest('[data-wf]');
  if (!t) { if (BOX && e.target.id === 'wfbox' && !SAVING) closeBox(); return; }
  const a = t.dataset.wf, id = +t.dataset.id || 0;
  switch (a) {
    case 'tab': UIW[t.dataset.k] = t.dataset.t; B.render(); return;
    case 'hist': if (UIW.hist.has(id)) UIW.hist.delete(id); else UIW.hist.add(id); B.render(); return;
    case 'close': closeBox(); return;
    case 'pick': if (BOX) { BOX.res = t.dataset.v; BOX.err = ''; BOX.focus = BOX.res === 'cancel' ? '#wf-bwhy' : BOX.res === 'later' ? '#wf-bat' : ''; drawBox(); } return;
    case 'qat': if (BOX) { BOX.at = t.dataset.v; BOX.err = ''; drawBox(); } return;
    case 'ncw': if (BOX) { BOX.why = t.dataset.v; BOX.err = ''; BOX.focus = BOX.why === 'Other' ? '#wf-bnote' : ''; drawBox(); } return;
    case 'sday': if (BOX) { BOX.day = t.dataset.v; BOX.start = ''; drawBox(); } return;
    case 'sslot': if (BOX) { BOX.start = t.dataset.v; BOX.err = ''; drawBox(); } return;
    case 'slre': slotsLoad(); return;
  }
  if (SAVING) return;
  switch (a) {
    case 'res': openBox('res', id); break;
    case 'slot': openBox('slot', id, { via: t.dataset.via }); break;
    case 'again': openBox('again', id, { focus: '#wf-bat' }); break;
    case 'nc': openBox('nc', id); break;
    case 'push': { const b = bkFind(id); if (!b || !confirm(`Push ${b.n || 'this booking'} to reception? Misba follows it up today.`)) break; post('push', `/wf/bk/${id}/push`).then(r => { if (r) refresh(); }); break; }
    case 'fuok': { const b = bkFind(id); if (!b || !confirm(`Did ${b.n || 'the customer'} confirm the booking${b.sched ? ' for ' + dayTxt(b.sched) : ''}?`)) break; post('fuok', `/wf/fu/${id}/confirmed`).then(r => { if (r) refresh(); }); break; }
    case 'sc': {
      if (!confirm(`Service complete for job card #${id}? The customer's app will show Service complete.`)) break;
      post('sc' + id, `/mm/jc/${id}/complete`, {}).then(r => { if (r) { jiLoad(id); meLoad(); if (RV) rvLoad(); B.loadJc(); } });
      break;
    }
    case 'reopen': {
      if (!confirm(`Open job card #${id} again?\n\nIts Complete is undone and its paid or locked bill opens, so the labour and parts can change. Then an advisor completes it again and the payment is taken again.`)) break;
      post('ro' + id, `/wf/jc/${id}/reopen`, {}).then(r => { if (r) { jiLoad(id); meLoad(); if (RV) rvLoad(); if (B.loadJc) B.loadJc(); } });
      break;
    }
    case 'complete': {
      if (!confirm(`Complete job card #${id}? Bill Pay and Finalize Memo open, and the service report goes to the customer on WhatsApp.`)) break;
      post('jc' + id, `/wf/jc/${id}/complete`, { note: UIW.note[id] || '' }).then(r => { if (r) { delete UIW.note[id]; jiLoad(id); meLoad(); if (RV) rvLoad(); } });
      break;
    }
    case 'given': {
      if (!confirm(`Given ${t.dataset.n || 'the part'} back to the counter?`)) break;
      post('ck', '/wf/chk/given', { rid: +t.dataset.rid, k: t.dataset.k || '' }).then(r => { if (r) { ppLoad(); if (B.ui.route === 'jc') jiLoad(+B.ui.param); meLoad(); } });
      break;
    }
    case 'picked': {
      if (!confirm(`Collected the parts of ${t.dataset.p || 'this job card'} from the counter?`)) break;
      post('pp', `/wf/pp/${+t.dataset.rid}/picked`).then(r => { if (r) { ppLoad(); if (B.ui.route === 'jc') jiLoad(+B.ui.param); meLoad(); } });
      break;
    }
  }
});
document.addEventListener('input', e => {
  const t = e.target, k = t.dataset && (t.dataset.wfi || t.dataset.wfb);
  if (!k) return;
  if (t.dataset.wfb && BOX) { BOX[k] = t.value; if (BOX.err) { BOX.err = ''; } return; }
  if (k === 'note') UIW.note[+t.dataset.id] = t.value;
  if (k === 'rq') { UIW.rq = t.value.slice(0, 30); B.render(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && BOX) closeBox(); });

// ---------------- the parts login's page: Ready for pickup on top ----------------------------------------------------------------
const parts0 = B.routes.parts;
if (parts0) B.routes.parts = () => {
  const h = parts0(), open = B.isPP() ? (PP || []).filter(x => !x.pick) : [], ck = B.isPP() ? CK : [];
  if (!open.length && !ck.length) return h;
  const box = `<div class="wf-readys">${ck.map(ckCard).join('')}${open.map(ppBanner).join('')}</div>`, i = h.indexOf('<section');
  return i < 0 ? h + box : h.slice(0, i) + box + h.slice(i);
};

// opened straight at one of these pages or a job card (a reload): live.js drew it before this file was there
if (B.ui.authed) { meLoad(); if (B.ui.route === 'jc' && +B.ui.param > 0) jiLoad(+B.ui.param); R(); }
})();
