// Customer approvals: parts from outside (Sam, 2 Dec 2026 18:14 IST; 4 Dec Flow 5: "nothing goes to the customer's phone"),
// drawn in live.js's frame and saved by server/partask.js:
//   alert      Nagaraj sends a part to the advisor in the admin panel (price and days): its job card shows on top of Today and
//              Job cards (the advisors, the service manager, the owner), a popup with a bell comes, the menu's item blinks
//   call       the advisor calls the customer, then taps Approved, or Not approved with the reason (it shows on the bike's next
//              job card); the answer goes to Nagaraj at once
//   app        a part sent to the customer's app before 4 Dec: the customer's answer there still comes here by itself
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, ic, pill, toast, card } = B;

let PA = null, OFF = false, SEQ = 0, LAST = 0, SAVING = false, BOX = null, SEEN = null;
const R = () => { if (B.ui.route !== 'new' && !B.hold()) B.render(); };
const who = () => { const m = B.me(); return !!m && !m.mech && !m.pick && !m.pp && !m.idle; };   // (6 Dec: not a stand-in with no cover today)
const L = () => (PA && PA.ready && PA.adv ? PA.list : []);
const toSend = () => L().filter(x => x.st === 'send' || x.st === 'wait');
const waiting = () => [];
const D2 = s => (s && s.length >= 10 ? `${s.slice(8, 10)} ${B.MONTHS[+s.slice(5, 7) - 1].slice(0, 3)}` : '');
const T = s => { const x = String(s || ''); if (x.length < 16) return ''; const h = +x.slice(11, 13); return `${((h + 11) % 12) + 1}:${x.slice(14, 16)} ${h < 12 ? 'am' : 'pm'}`; };
const day = s => (PA && String(s || '').slice(0, 10) !== PA.today ? ', ' + D2(s) : '');
const daysTo = eta => (PA && eta ? Math.round((Date.parse(eta + 'T12:00:00Z') - Date.parse(PA.today + 'T12:00:00Z')) / 864e5) : 0);
const comes = eta => { const n = daysTo(eta); return n < 0 ? `was to come ${D2(eta)}` : n === 0 ? 'comes today' : n === 1 ? `comes tomorrow, ${D2(eta)}` : `comes in ${n} days, ${D2(eta)}`; };
const cardOf = jc => { const D = B.data(); return (D && D.cards && D.cards.find(c => c.id === jc)) || null; };
const keyOf = x => x.rid + '|' + x.k;
const find = (rid, k) => L().find(x => x.rid === rid && x.k === k) || null;

async function load() {
  if (OFF || !B.ui.authed || !who()) return;
  const seq = ++SEQ;
  try {
    const d = await B.api('GET', '/pa');
    if (seq !== SEQ) return;
    LAST = Date.now();
    if (!d.on) { OFF = true; PA = null; R(); return; }
    const was = JSON.stringify(PA && PA.list);
    PA = d;
    fresh();
    if (JSON.stringify(d.list) !== was) { R(); if (BOX) drawBox(); }
  } catch (e) { if (/not found|404/i.test(e.message)) { OFF = true; PA = null; } }
}
setInterval(() => {
  if (OFF || !B.ui.authed || document.hidden || !who()) return;
  if (B.ui.route === 'pa' || B.ui.route === 'jc' || Date.now() - LAST >= 15000) load();
}, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
const afterPoll = B.afterPoll;
B.afterPoll = D => { if (afterPoll) afterPoll(D); if (!PA && !OFF) load(); };

// ---------------- a new ask: a popup with a bell (and the one screen's popup while this panel is not on screen) -------------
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
    [0, 0.25].forEach(w => { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = 880; g.gain.value = 0.12; o.connect(g); g.connect(AC.destination); o.start(AC.currentTime + w); o.stop(AC.currentTime + w + 0.18); });
  } catch { /* no sound */ }
}
function fresh() {
  const now = toSend(), ids = new Set(now.map(keyOf));
  if (SEEN === null) { SEEN = ids; return; }   // the first look: no popup for what was there already
  const added = now.filter(x => !SEEN.has(keyOf(x)));
  SEEN = ids;
  if (!added.length) return;
  const x = added[0], c = cardOf(x.jc), txt = `${x.name} for job card #${x.jc} · ${x.plate || (c && c.p) || ''}${c && c.n ? ' · ' + c.n : ''}: ${comes(x.eta)}${x.amt != null ? ', ' + B.inr(x.amt) : ''}. Call the customer.`;
  bell();
  try { if (window.parent !== window) window.parent.postMessage({ bsNag: { title: 'A part needs the customer\'s approval', text: txt, button: 'Open Customer approvals', route: 'pa' } }, location.origin); } catch { /* not in the one screen */ }
  if (!BOX) { BOX = { rid: x.rid, k: x.k, pop: true, kind: 'pop', err: '', note: '' }; drawBox(); }
}

// ---------------- the alert on top of Today and Job cards; the job card's own card; the menu ---------------------------------
B.paNav = () => {
  if (!PA || !PA.ready || !PA.adv) return null;
  const n = toSend().length, w = waiting().length;
  return ['pa', 'Customer approvals', 'user', n + w ? String(n + w) : '', n > 0];
};
const tel = x => { const c = cardOf(x.jc); return c && c.ph ? String(c.ph).replace(/[^\d+]/g, '') : ''; };
const callBtn = x => (tel(x) ? `<a class="btn" href="tel:${esc(tel(x))}">${ic('phone')}Call</a>` : '');
function rowOf(x, full) {
  const c = cardOf(x.jc), mdl = x.model || (c ? [c.mk, c.mo].filter(Boolean).join(' ') : ''), dis = SAVING ? 'disabled' : '';
  const st = x.st === 'send' ? pill('Call the customer', 'orange') : x.st === 'wait' ? pill(x.cs && x.cs.app ? `In the customer's app · ${T(x.cs.at)}${day(x.cs.at)}` : `Waiting for the customer · ${T(x.cs.at)}${day(x.cs.at)}`, 'violet')
    : x.st === 'yes' ? pill(`Approved${x.ok.via === 'app' ? ' in the app' : ''}`, 'green') : x.st === 'no' ? pill('Not approved', 'gray')
    : x.st === 'arr' || x.st === 'bill' ? pill('Arrived', 'green') : pill('Not found · ' + x.nf, 'gray');
  const acts = x.st === 'send' || x.st === 'wait' ? `${callBtn(x)}<button class="btn pri" data-pa="yes" data-rid="${x.rid}" data-k="${esc(x.k)}" ${dis}>${ic('check')}Approved</button><button class="btn" data-pa="no" data-rid="${x.rid}" data-k="${esc(x.k)}" ${dis}>Not approved</button>` : '';
  return `<div class="pa-row ${x.st}"><div class="pa-main"><b>${esc(x.name)}${x.q > 1 ? ' × ' + x.q : ''}</b>
   <small>${full ? `<a href="#jc-${x.jc}">Job card #${x.jc}</a> · <span class="mono">${esc(x.plate || (c && c.p) || '—')}</span>${mdl ? ' · ' + esc(mdl) : ''}${c && c.n ? ' · ' + esc(c.n) : ''}${c && c.by ? ' · advisor ' + esc(c.by) : ''}<br>` : ''}Nagaraj ${T(x.at)}${day(x.at)} · ${esc(comes(x.eta))}${x.amt != null ? ' · ' + B.inr(x.amt) : ''}${x.ok && x.ok.by ? ' · ' + esc(x.ok.by) : ''}${x.ok && x.ok.note ? ' · “' + esc(x.ok.note) + '”' : ''}</small></div>
   <div class="pa-side">${st}${acts}</div></div>`;
}
B.paTop = () => {
  const s = toSend(), w = waiting();
  if (!s.length && !w.length) return '';
  const list = [...s, ...w];
  return `<section class="pa-alert ${s.length ? 'hot' : ''}" role="alert"><div class="pa-h">${ic('alert')}<b>Customer approval needed · ${s.length} part${s.length === 1 ? '' : 's'}: call the customer</b>
   <button class="link" data-go="pa">All ›</button></div>${list.slice(0, 5).map(x => rowOf(x, true)).join('')}${list.length > 5 ? `<p class="note">And ${list.length - 5} more in Customer approvals.</p>` : ''}
   <p class="note">Nagaraj gets these parts from outside. Call the customer, then tap Approved or Not approved: the answer goes to Nagaraj at once. Nothing goes to the customer's phone.</p></section>`;
};
B.paJc = id => {
  const list = L().filter(x => x.jc === id);
  if (!list.length) return '';
  return card('Parts from outside · customer approval', `<div>${list.map(x => rowOf(x, false)).join('')}</div>`, String(list.length));
};

// ---------------- the page: every part asked ---------------------------------------------------------------------------------
const TABS = [['send', 'To call'], ['yes', 'Approved'], ['no', 'Not approved'], ['arr', 'Arrived'], ['nf', 'Not found']];
let TAB = '';
B.routes.pa = () => {
  if (!PA) return B.top('Customer approvals', 'Parts from outside') + `<section class="card"><div class="empty">${OFF ? 'This is not switched on.' : 'Reading…'}</div></section>`;
  if (!PA.ready) return B.top('Customer approvals', 'Parts from outside') + '<section class="card"><div class="empty">The admin panel does not have the customer approvals yet: the owner runs the update first.</div></section>';
  const by = Object.fromEntries(TABS.map(([t]) => [t, L().filter(x => (t === 'arr' ? x.st === 'arr' || x.st === 'bill' : t === 'send' ? x.st === 'send' || x.st === 'wait' : x.st === t))]));
  const tab = TAB && by[TAB] ? TAB : 'send';
  const seg = `<div class="seg" role="tablist">${TABS.map(([t, l]) => `<button class="${tab === t ? 'on' : ''}" data-pa="tab" data-t="${t}" role="tab" aria-selected="${tab === t}">${l}<b>${by[t].length}</b></button>`).join('')}</div>`;
  const rows = by[tab].map(x => rowOf(x, true)).join('') || '<div class="empty">Nothing here.</div>';
  return B.top('Customer approvals', 'Parts Nagaraj gets from outside · call the customer, then tap Approved or Not approved')
    + `<section class="card"><div class="bar2">${seg}</div><div>${rows}</div></section>`
    + '<section class="card"><p class="note"><b>How it goes:</b> Nagaraj sends a part to the advisor in the admin panel with its price and the days it takes. Here: call the customer and tap Approved (Nagaraj arranges it) or Not approved with the reason (nothing is fitted; it shows on the bike\'s next job card). Nothing goes to the customer\'s phone.</p></section>';
};

// ---------------- the popup of a new ask, and Not approved with its reason -----------------------------------------------------------
function drawBox() {
  let el = document.getElementById('papop');
  const x = BOX && find(BOX.rid, BOX.k);
  if (!BOX || !x || !B.ui.authed) { if (el) el.remove(); BOX = null; return; }
  if (!el) { el = document.createElement('div'); el.id = 'papop'; el.className = 'scrim'; document.body.appendChild(el); }
  const c = cardOf(x.jc), dis = SAVING ? 'disabled' : '', no = BOX.kind === 'no';
  el.innerHTML = `<form class="modal pa-modal" role="dialog" aria-modal="true" aria-labelledby="papopT" data-pa-form="1">
   <div class="between"><h2 id="papopT" class="pa-mh">${no ? 'Not approved' : '🔔 A part needs the customer\'s approval'}</h2><button type="button" class="btn" data-pa="close" aria-label="Close">✕</button></div>
   <div class="pa-box"><b>${esc(x.name)}${x.q > 1 ? ' × ' + x.q : ''}</b><small>Job card #${x.jc} · <span class="mono">${esc(x.plate || (c && c.p) || '—')}</span>${x.model ? ' · ' + esc(x.model) : ''}${c && c.n ? ' · ' + esc(c.n) : ''}</small>
    <small>Nagaraj ${T(x.at)}${day(x.at)}: ${esc(comes(x.eta))}${x.amt != null ? ' · ' + B.inr(x.amt) : ''}</small></div>
   ${no ? `<label class="field">Why did the customer not approve? (required)<textarea class="inp" id="paNote" rows="3" maxlength="300" placeholder="For example: price too high, will do it next service">${esc(BOX.note)}</textarea></label>` : ''}
   ${BOX.err ? `<div class="errbox">${esc(BOX.err)}</div>` : ''}
   <div class="row pa-acts">${no ? `<button class="btn dark" type="submit" ${dis}>${SAVING ? 'Saving…' : 'Save: not approved'}</button>`
     : `${callBtn(x)}<button type="button" class="btn pri" data-pa="yes" data-rid="${x.rid}" data-k="${esc(x.k)}" ${dis}>${ic('check')}Approved</button><button type="button" class="btn" data-pa="no" data-rid="${x.rid}" data-k="${esc(x.k)}" ${dis}>Not approved</button>`}</div>
   <p class="note">${no ? 'Nothing is fitted. The part shows on the bike\'s next job card with this reason.' : 'Call the customer, then tap the answer. It goes to Nagaraj at once. Nothing goes to the customer\'s phone.'}</p></form>`;
  if (no && BOX.focus !== false) { const f = el.querySelector('#paNote'); if (f) f.focus(); BOX.focus = false; }
}
document.addEventListener('input', e => { if (!BOX) return; if (e.target.id === 'paNote') BOX.note = e.target.value; });
const before = B.hold;
B.hold = () => !!(before && before()) || !!BOX;

async function post(url, body) {
  SAVING = true; if (BOX) { BOX.err = ''; drawBox(); } R();
  try {
    const d = await B.api('POST', url, body);
    PA = { ...PA, ...d }; SEEN = new Set(toSend().map(keyOf));
    toast(d.msg || 'Saved');
    BOX = null; drawBox();
    return true;
  } catch (e) { if (BOX) { BOX.err = e.message; } else toast(e.message); return false; }
  finally { SAVING = false; drawBox(); R(); }
}
document.addEventListener('submit', e => {
  if (!e.target.dataset || e.target.dataset.paForm !== '1' || !BOX) return;
  e.preventDefault(); e.stopPropagation();
  if (SAVING || BOX.kind !== 'no') return;
  if (!String(BOX.note || '').trim()) { BOX.err = 'Write why the customer did not approve.'; drawBox(); return; }
  post('/pa/decide', { rid: BOX.rid, k: BOX.k, v: 'no', note: BOX.note });
}, true);
document.addEventListener('click', e => {
  const t = e.target.closest('[data-pa]');
  if (!t) return;
  const a = t.dataset.pa, rid = +t.dataset.rid || 0, k = t.dataset.k || '';
  if (a === 'tab') { TAB = t.dataset.t; R(); return; }
  if (a === 'close') { BOX = null; drawBox(); R(); return; }
  if (SAVING) return;
  if (a === 'yes') {
    const x = find(rid, k); if (!x) return;
    if (!confirm(`Did the customer APPROVE ${x.name}${x.amt != null ? ' (' + B.inr(x.amt) + ')' : ''}? Nagaraj then arranges it.`)) return;
    if (!BOX || BOX.rid !== rid || BOX.k !== k) BOX = null;
    post('/pa/decide', { rid, k, v: 'yes' });
  }
  if (a === 'no') { const x = find(rid, k); if (!x) return; BOX = { rid, k, kind: 'no', pop: false, err: '', note: '' }; drawBox(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && BOX && !SAVING) { BOX = null; drawBox(); R(); } });
})();
