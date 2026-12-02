// Parts from outside, the customer's OK (Sam, 2 Dec 2026 18:14 IST), drawn in live.js's frame and saved by server/partask.js:
//   alert      Nagaraj sent a part "for customer approval" in the admin panel: its job card shows on top of Today and Job cards
//              (the advisors, the service manager, the owner), a popup with a bell comes, the menu's Customer OK blinks
//   send       Send to customer: the price the customer pays and a line for the customer, into the customer's app (Approve /
//              Not now); a customer not on the app: the advisor calls and taps Customer said yes / no
//   answer     the customer's answer in the app comes here by itself (and goes to Nagaraj); Arranged tells the app the part
//              has come, Not found tells the customer the advisor calls
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, ic, pill, toast, card } = B;

let PA = null, OFF = false, SEQ = 0, LAST = 0, SAVING = false, BOX = null, SEEN = null;
const R = () => { if (B.ui.route !== 'new' && !B.hold()) B.render(); };
const who = () => { const m = B.me(); return !!m && !m.mech && !m.pick && !m.pp; };
const L = () => (PA && PA.ready && PA.adv ? PA.list : []);
const toSend = () => L().filter(x => x.st === 'send');
const waiting = () => L().filter(x => x.st === 'wait');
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
  const x = added[0], c = cardOf(x.jc), txt = `${x.name} for job card #${x.jc} · ${x.plate || (c && c.p) || ''}${c && c.n ? ' · ' + c.n : ''}: ${comes(x.eta)}. Send it to the customer.`;
  bell();
  try { if (window.parent !== window) window.parent.postMessage({ bsNag: { title: 'A part needs the customer\'s OK', text: txt, button: 'Open Customer OK', route: 'pa' } }, location.origin); } catch { /* not in the one screen */ }
  if (!BOX) { BOX = { rid: x.rid, k: x.k, pop: true, err: '', amt: x.amt != null ? String(x.amt) : '', note: noteOf(x) }; drawBox(); }
}

// ---------------- the alert on top of Today and Job cards; the job card's own card; the menu ---------------------------------
B.paNav = () => {
  if (!PA || !PA.ready || !PA.adv) return null;
  const n = toSend().length, w = waiting().length;
  return ['pa', 'Customer OK', 'user', n + w ? String(n + w) : '', n > 0];
};
function rowOf(x, full) {
  const c = cardOf(x.jc), mdl = x.model || (c ? [c.mk, c.mo].filter(Boolean).join(' ') : ''), dis = SAVING ? 'disabled' : '';
  const st = x.st === 'send' ? '' : x.st === 'wait' ? pill(x.cs && x.cs.app ? `In the customer's app · ${T(x.cs.at)}${day(x.cs.at)}` : `Waiting for the customer · ${T(x.cs.at)}${day(x.cs.at)}`, 'violet')
    : x.st === 'yes' ? pill(`Customer said yes${x.ok.via === 'app' ? ' in the app' : ''}`, 'green') : x.st === 'no' ? pill('Customer said no', 'gray')
    : x.st === 'arr' || x.st === 'bill' ? pill(x.told ? 'Arrived · the app told the customer' : 'Arrived', 'green') : pill('Not found · ' + x.nf, 'gray');
  const acts = x.st === 'send' ? `<button class="btn pri" data-pa="open" data-rid="${x.rid}" data-k="${esc(x.k)}" ${dis}>${ic('user')}Send to customer</button>`
    : x.st === 'wait' ? `<button class="btn" data-pa="yes" data-rid="${x.rid}" data-k="${esc(x.k)}" ${dis}>${ic('check')}Customer said yes</button><button class="btn" data-pa="no" data-rid="${x.rid}" data-k="${esc(x.k)}" ${dis}>Customer said no</button>` : '';
  return `<div class="pa-row ${x.st}"><div class="pa-main"><b>${esc(x.name)}${x.q > 1 ? ' × ' + x.q : ''}</b>
   <small>${full ? `<a href="#jc-${x.jc}">Job card #${x.jc}</a> · <span class="mono">${esc(x.plate || (c && c.p) || '—')}</span>${mdl ? ' · ' + esc(mdl) : ''}${c && c.n ? ' · ' + esc(c.n) : ''}${c && c.by ? ' · advisor ' + esc(c.by) : ''}<br>` : ''}Nagaraj ${T(x.at)}${day(x.at)} · ${esc(comes(x.eta))}${x.amt != null ? ' · ' + B.inr(x.amt) : ''}${x.cs && x.cs.by ? ' · sent by ' + esc(x.cs.by) : ''}</small></div>
   <div class="pa-side">${st}${acts}</div></div>`;
}
B.paTop = () => {
  const s = toSend(), w = waiting();
  if (!s.length && !w.length) return '';
  const list = [...s, ...w];
  return `<section class="pa-alert ${s.length ? 'hot' : ''}" role="alert"><div class="pa-h">${ic('alert')}<b>${s.length ? `Customer approval needed · ${s.length} part${s.length === 1 ? '' : 's'} to send` : `${w.length} part${w.length === 1 ? '' : 's'} waiting for the customer's OK`}</b>
   <button class="link" data-go="pa">All ›</button></div>${list.slice(0, 5).map(x => rowOf(x, true)).join('')}${list.length > 5 ? `<p class="note">And ${list.length - 5} more in Customer OK.</p>` : ''}
   <p class="note">Nagaraj gets these parts from outside. Send each one to the customer's app and call the customer; the customer's yes goes to Nagaraj.</p></section>`;
};
B.paJc = id => {
  const list = L().filter(x => x.jc === id);
  if (!list.length) return '';
  return card('Parts from outside · the customer\'s OK', `<div>${list.map(x => rowOf(x, false)).join('')}</div>`, String(list.length));
};

// ---------------- the page: every part asked ---------------------------------------------------------------------------------
const TABS = [['send', 'To send'], ['wait', 'With the customer'], ['yes', 'Said yes'], ['no', 'Said no'], ['arr', 'Arrived'], ['nf', 'Not found']];
let TAB = '';
B.routes.pa = () => {
  if (!PA) return B.top('Customer OK', 'Parts from outside') + `<section class="card"><div class="empty">${OFF ? 'This is not switched on.' : 'Reading…'}</div></section>`;
  if (!PA.ready) return B.top('Customer OK', 'Parts from outside') + '<section class="card"><div class="empty">The admin panel does not have the customer approvals yet: the owner runs the update first.</div></section>';
  const by = Object.fromEntries(TABS.map(([t]) => [t, L().filter(x => (t === 'arr' ? x.st === 'arr' || x.st === 'bill' : x.st === t))]));
  const tab = TAB && by[TAB] ? TAB : by.send.length ? 'send' : 'wait';
  const seg = `<div class="seg" role="tablist">${TABS.map(([t, l]) => `<button class="${tab === t ? 'on' : ''}" data-pa="tab" data-t="${t}" role="tab" aria-selected="${tab === t}">${l}<b>${by[t].length}</b></button>`).join('')}</div>`;
  const rows = by[tab].map(x => rowOf(x, true)).join('') || '<div class="empty">Nothing here.</div>';
  return B.top('Customer OK', `Parts Nagaraj gets from outside · the customer says yes first${PA.app ? '' : ' · the customer\'s app is not linked: call the customer'}`)
    + `<section class="card"><div class="bar2">${seg}</div><div>${rows}</div></section>`
    + '<section class="card"><p class="note"><b>How it goes:</b> Nagaraj (To arrange in the admin panel) sends a part for the customer\'s approval with the day it comes. Here: Send to customer puts it in the customer\'s app (Approve / Not now); call the customer too. The customer\'s yes goes to Nagaraj; he arranges it and the app tells the customer the part has come.</p></section>';
};

// ---------------- Send to customer: the price, a line for the customer --------------------------------------------------------
const noteOf = x => `${x.name} is not in stock with us. We get it from outside: it ${comes(x.eta)}. Tap Approve to order it.`.slice(0, 500);
function drawBox() {
  let el = document.getElementById('papop');
  const x = BOX && find(BOX.rid, BOX.k);
  if (!BOX || !x || !B.ui.authed) { if (el) el.remove(); BOX = null; return; }
  if (!el) { el = document.createElement('div'); el.id = 'papop'; el.className = 'scrim'; document.body.appendChild(el); }
  const c = cardOf(x.jc), dis = SAVING ? 'disabled' : '', sendable = x.st === 'send', app = PA.app;
  el.innerHTML = `<form class="modal pa-modal" role="dialog" aria-modal="true" aria-labelledby="papopT" data-pa-form="1">
   <div class="between"><h2 id="papopT" class="pa-mh">${BOX.pop ? '🔔 A part needs the customer\'s OK' : 'Send to the customer'}</h2><button type="button" class="btn" data-pa="close" aria-label="Close">✕</button></div>
   <div class="pa-box"><b>${esc(x.name)}${x.q > 1 ? ' × ' + x.q : ''}</b><small>Job card #${x.jc} · <span class="mono">${esc(x.plate || (c && c.p) || '—')}</span>${x.model ? ' · ' + esc(x.model) : ''}${c && c.n ? ' · ' + esc(c.n) : ''}</small>
    <small>Nagaraj ${T(x.at)}${day(x.at)}: ${esc(comes(x.eta))}${x.amt != null ? ' · his price ' + B.inr(x.amt) : ''}</small></div>
   ${sendable && app ? `<label class="field">Price the customer pays (₹)<input class="inp" id="paAmt" inputmode="decimal" maxlength="10" autocomplete="off" value="${esc(BOX.amt)}" placeholder="For example 1450"></label>
   <label class="field">A line for the customer<textarea class="inp" id="paNote" rows="3" maxlength="500">${esc(BOX.note)}</textarea></label>` : ''}
   ${BOX.err ? `<div class="errbox">${esc(BOX.err)}</div>` : ''}
   <div class="row pa-acts">${sendable && app ? `<button class="btn pri" type="submit" ${dis}>${ic('user')}${SAVING ? 'Sending…' : 'Send to the customer\'s app'}</button>` : ''}
    <button type="button" class="btn" data-pa="yes" data-rid="${x.rid}" data-k="${esc(x.k)}" ${dis}>${ic('check')}Customer said yes</button>
    <button type="button" class="btn" data-pa="no" data-rid="${x.rid}" data-k="${esc(x.k)}" ${dis}>Customer said no</button></div>
   <p class="note">${sendable && app ? 'The customer gets "A part needs your OK" in the app. Call the customer too. Customer said yes / no: when the customer answers you on the phone.' : 'Call the customer, then tap the answer. It goes to Nagaraj at once.'}</p></form>`;
  if (BOX.focus !== false) { const f = el.querySelector('#paAmt'); if (f && !f.value) f.focus(); BOX.focus = false; }
}
document.addEventListener('input', e => { if (!BOX) return; if (e.target.id === 'paAmt') BOX.amt = e.target.value; if (e.target.id === 'paNote') BOX.note = e.target.value; });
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
  if (SAVING) return;
  const amt = Number(String(BOX.amt || '').replace(/[₹,\s]/g, ''));
  if (!(amt > 0)) { BOX.err = 'Write the price the customer pays (₹).'; drawBox(); return; }
  post('/pa/send', { rid: BOX.rid, k: BOX.k, amt: BOX.amt, note: BOX.note });
}, true);
document.addEventListener('click', e => {
  const t = e.target.closest('[data-pa]');
  if (!t) return;
  const a = t.dataset.pa, rid = +t.dataset.rid || 0, k = t.dataset.k || '';
  if (a === 'tab') { TAB = t.dataset.t; R(); return; }
  if (a === 'close') { BOX = null; drawBox(); R(); return; }
  if (SAVING) return;
  if (a === 'open') { const x = find(rid, k); if (!x) return; BOX = { rid, k, pop: false, err: '', amt: x.amt != null ? String(x.amt) : '', note: noteOf(x) }; drawBox(); return; }
  if (a === 'yes' || a === 'no') {
    const x = find(rid, k); if (!x) return;
    if (!confirm(a === 'yes' ? `Did the customer say YES to ${x.name}? Nagaraj then arranges it.` : `Did the customer say NO to ${x.name}? Nothing is fitted and the request closes.`)) return;
    if (!BOX || BOX.rid !== rid || BOX.k !== k) BOX = null;
    post('/pa/decide', { rid, k, v: a });
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && BOX && !SAVING) { BOX = null; drawBox(); R(); } });
})();
