// Reminder calls (Sam 18 Dec 2026, 3:47 PM IST: "एडवाइजर्स को एक ऑप्शन देना है रिमाइंडरिंग का ऑप्शन, रिमाइंडर कॉल का ऑप्शन ...
// हर एक तीनों एडवाइज़र के पोर्टल में उनका जो उन्होंने गाड़ी कराई है तो उनका 2500 किलोमीटर के बाद सर्विस कॉल दिखेगा उनको ...
// ओल्ड डेटा भी"), the page of server/remind.js in live.js's frame:
//   the menu       Reminder calls with the calls due now: the advisor's own; Sultan and the owners: every advisor's (an advisor chip
//                  for each, also the ones who left)
//   To call        the bike has run 2500 km since its last service (a booked customer who did not come first)
//   Call again     Call later (the day picked), No answer and Switched off (tomorrow)
//   Booked         the customer said a day; 3 days after it with no new job card, the call comes back to To call
//   Next 7 days    due soon (an early call is fine)
//   Done           Not interested, Sold the bike / wrong number, and the old service app's closed ones
//   Save the call  what the customer said, the day (Booked, Call later), a note; every call is kept (the history under the card)
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, ic, pill, toast } = B;
const plate = v => String(v || '').toUpperCase();
const telOf = p => String(p || '').replace(/[^\d+]/g, '');
const nf = n => Number(n || 0).toLocaleString('en-IN');
const W = s => B.when(String(s || '').slice(0, 16)) || '';
const dayTxt = ymd => (ymd ? B.when(String(ymd).slice(0, 10), false) : '');
// 'tomorrow' / 'on 24 Dec' (pre = 'on'), 'yesterday' / 'since 3 Aug' (pre = 'since')
const dWord = (ymd, pre) => { const t = dayTxt(ymd); return /^(Today|Yesterday|Tomorrow)$/.test(t) ? t.toLowerCase() : `${pre} ${t}`; };
const plus = (ymd, n) => B.ymdOf(B.ms(ymd) + n * 864e5);
const get = url => B.api('GET', url);
const R = () => { if (B.ui.route === 'remind' && !B.hold()) B.render(); };

// ---------------- state ------------------------------------------------------------------------------------------------------------
let RC = null, RCERR = '', RCAT = 0, RCSEQ = 0, RCBUSY = false;   // GET /api/rc: this login's calls
let RN = null, RNAT = 0, OFF = false;                              // GET /api/rc/n: the menu's number
let SAVING = false, BOX = null, qT = 0;
const HIST = {}, HOPEN = new Set();
const UIR = { t: 'call', adv: 0, q: '', show: 60 };
const TABS = [['call', 'To call'], ['again', 'Call again'], ['booked', 'Booked'], ['soon', 'Next 7 days'], ['closed', 'Done']];
const EMPTY = { call: 'No reminder call is due now.', again: 'No call is set for a later day.', booked: 'No booked customer is waiting.',
  soon: 'No bike comes due in the next 7 days.', closed: 'Nothing is closed yet.' };

const qOf = () => (UIR.q.replace(/[^A-Za-z0-9]/g, '').length >= 3 ? UIR.q.trim() : '');
function urlOf() {
  const p = [];
  if (UIR.adv) p.push('adv=' + UIR.adv);
  const q = qOf(); if (q) p.push('q=' + encodeURIComponent(q));
  return '/rc' + (p.length ? '?' + p.join('&') : '');
}
async function load() {
  const seq = ++RCSEQ, url = urlOf();
  RCAT = Date.now(); RCBUSY = true;
  try {
    const d = await get(url);
    if (seq !== RCSEQ) return;
    const was = JSON.stringify(RC);
    RC = { ...d, url }; RCERR = '';
    if (JSON.stringify(RC) !== was) R();
  } catch (e) { if (seq !== RCSEQ) return; const first = !RC; RCERR = e.message; if (first) R(); }
  finally { if (seq === RCSEQ) RCBUSY = false; }
}
async function nLoad() {
  if (OFF || !B.ui.authed) return;
  RNAT = Date.now();
  try {
    const d = await get('/rc/n'), was = JSON.stringify(RN);
    RN = d;
    if (JSON.stringify(d) !== was && B.ui.route !== 'new' && !B.hold()) B.render();
  } catch (e) { if (/^not found/i.test(e.message)) OFF = true; }
}
async function hLoad(jc) {
  try { HIST[jc] = await get('/rc/' + jc); } catch (e) { HIST[jc] = { err: e.message }; }
  R();
}
const find = jc => { if (!RC) return null; for (const k of ['call', 'again', 'booked', 'soon', 'closed', 'hits']) { const x = (RC[k] || []).find(y => y.jc === jc); if (x) return x; } return null; };

// ---------------- the menu and the Today page (live.js) ------------------------------------------------------------------------
B.rcOn = () => !!(RN && !RN.off && !OFF);
B.rcNav = () => (B.rcOn() ? ['remind', 'Reminder calls', 'clock', RN.call > 0 ? String(RN.call) : '', false] : null);

// ---------------- the page ---------------------------------------------------------------------------------------------------------
function stPill(x, g, today) {
  if (g === 'closed') return pill(x.last && x.last.lbl ? 'Done · ' + x.last.lbl : 'Done', 'gray');
  if (g === 'booked') return pill(x.old ? 'Booked (old app) · comes by ' + dayTxt(x.day) : x.day < today ? `Booked for ${dayTxt(x.day)} · not come yet` : 'Booked for ' + dWord(x.day, '').trim(), 'green');
  if (g === 'again') return pill('Call ' + dWord(x.day, 'on'), 'blue');
  if (g === 'soon') return pill('Due ' + dWord(x.due, 'on'), 'yel');
  if (x.missed) return pill(`Booked for ${dayTxt(x.missed)} · did not come`, 'red');
  if (x.due === today) return pill('Due today', 'orange');
  if (x.due < today) return pill('Due ' + dWord(x.due, 'since'), 'red');
  return pill('Due ' + dWord(x.due, 'on'), 'gray');
}
function histHtml(h) {
  if (!h) return '<div class="wf-hist"><small class="muted">Reading the calls…</small></div>';
  if (h.err) return `<div class="wf-hist"><small class="muted">${esc(h.err)}</small></div>`;
  const rows = h.calls.map(c => `<div><span class="mono">${esc(W(c.at))}</span><b>${esc(c.lbl)}</b><small>${esc(c.by)}${c.day ? ' · ' + esc((c.res === 'booked' ? 'comes ' : 'call ') + dWord(c.day, 'on')) : ''}${c.note ? ' · ' + esc(c.note) : ''}</small></div>`);
  if (h.old) rows.push(`<div><span class="mono">${esc(W(h.old.at) || '—')}</span><b>${esc(h.old.lbl || 'Called')}</b><small>Service app${h.old.note ? ' · ' + esc(h.old.note) : ''}</small></div>`);
  return `<div class="wf-hist">${rows.join('') || '<small class="muted">No call is saved yet.</small>'}</div>`;
}
function cardOf(x, g) {
  const open = HOPEN.has(x.jc), dis = SAVING ? 'disabled' : '', l = x.last;
  const run = x.kmd ? `${nf(x.kmd)} km a day` : `no daily running written: ${RC.dayKm} km a day`;
  const lastTxt = l ? `${x.tries ? `${x.tries} ${x.tries === 1 ? 'call' : 'calls'} · ` : ''}last: <b>${esc(l.lbl || 'Called')}</b>${l.at ? ' · ' + esc(W(l.at)) : ''}${l.by ? ' · ' + esc(l.by) : ''}` : '';
  return `<div class="wf-bk rc-bk ${g === 'call' ? 'due' : ''}"><div class="wf-bkh"><b class="mono">${esc(plate(x.p) || '—')}</b><b>${esc(x.n || 'Customer')}</b>${stPill(x, g, RC.today)}</div>
  <div class="wf-bkb"><small>${esc(x.bike || '—')} · Job card #${x.jc}${RC.all ? ` · Advisor <b>${esc(x.advN || '—')}</b>` : ''}</small>
   <small>Last service <b>${esc(dayTxt(x.from))}</b>${x.km ? ` at <b>${nf(x.km)} km</b>` : ''} · ${esc(run)} · ${nf(RC.km)} km in ${x.days} days: <b>${esc(dayTxt(x.due))}</b></small>
   ${l && l.note ? `<small class="wf-pre">“${esc(l.note)}”</small>` : ''}
   ${l ? `<button class="link wf-hb" data-rc="hist" data-id="${x.jc}" aria-expanded="${open}">${lastTxt} ${open ? '▴' : '▾'}</button>` : '<small class="muted">Not called yet</small>'}
   ${open ? histHtml(HIST[x.jc]) : ''}</div>
  <div class="wf-bka">${x.ph ? `<a class="btn wf-call" href="tel:${esc(telOf(x.ph))}">${ic('phone')}<span class="mono">${esc(x.ph)}</span></a>` : '<span class="muted">No mobile number</span>'}
   <button class="btn pri" data-rc="box" data-id="${x.jc}" ${dis}>${ic('check')}Save the call</button>
   <button class="btn" data-go="jc" data-param="${x.jc}">${ic('doc')}Job card</button></div></div>`;
}
B.routes.remind = () => {
  const head = B.top('Reminder calls', `The customers whose bike has run ${nf(RC ? RC.km : 2500)} km since its last service, by the daily running on the job card. Call, then save what the customer said.`);
  if (!RC) {
    if (!RCERR && !RCBUSY) load();
    return head + (RCERR ? `<div class="errbox">${esc(RCERR)}</div>` : '<section class="card"><div class="empty">Reading the reminder calls…</div></section>');
  }
  if (Date.now() - RCAT > 30000 && !RCBUSY) load();
  const c = RC.counts || {}, q = qOf();
  const warn = RC.linked ? '' : '<div class="warnbox">Your login is not matched to an advisor of the job cards (by name or mobile number), so no calls show here. Ask the owner to make your name the same as in the job cards.</div>';
  const advs = RC.all && RC.advs.length ? `<div class="chips rc-advs">${[{ id: 0, n: 'All advisors', on: true, call: RC.callAll }, ...RC.advs]
    .map(a => `<button class="chip ${UIR.adv === a.id ? 'on' : ''}" data-rc="adv" data-id="${a.id}">${esc(a.n)}${a.on ? '' : ' (left)'}<i>${nf(a.call)}</i></button>`).join('')}</div>` : '';
  const tab = TABS.some(([k]) => k === UIR.t) ? UIR.t : 'call';
  const seg = `<div class="seg" role="tablist">${TABS.map(([k, l]) => `<button class="${tab === k && !q ? 'on' : ''}" data-rc="tab" data-t="${k}" role="tab" aria-selected="${tab === k && !q}">${l}<b>${nf(c[k] || 0)}</b></button>`).join('')}</div>`;
  const sbox = `<label class="sbox rc-q">${ic('search')}<input id="rcq" autocomplete="off" enterkeyhint="search" aria-label="Search the reminder calls" placeholder="Vehicle no., mobile or name" value="${esc(UIR.q)}">${UIR.q ? '<button type="button" data-rc="qx" aria-label="Clear the search">✕</button>' : ''}</label>`;
  let body;
  if (q) {
    const L = RC.hits || [], done = RC.q === q && RC.hits;
    body = `<p class="note">${!done ? 'Searching…' : L.length ? `${L.length}${L.length >= 50 ? '+' : ''} found for “${esc(RC.q)}”, every state.` : `Nothing found for “${esc(RC.q)}”. A bike has a reminder after its latest job card is completed.`}</p>`
      + (L.length ? `<div class="wf-bks">${L.map(x => cardOf(x, x.g)).join('')}</div>` : '');
  } else {
    const L = RC[tab] || [], n = Math.min(L.length, UIR.show);
    body = L.length ? `<div class="wf-bks">${L.slice(0, n).map(x => cardOf(x, tab)).join('')}</div>`
      + (n < L.length ? `<div class="rc-more"><button class="btn" data-rc="more">Show ${Math.min(60, L.length - n)} more · ${nf(L.length - n)} left</button></div>`
        : (c[tab] || 0) > L.length ? `<p class="note">The first ${nf(L.length)} are here. Search by vehicle number, mobile or name for the others.</p>` : '')
      : `<div class="empty">${EMPTY[tab]}</div>`;
  }
  const foot = `<p class="note">No answer and Switched off come back tomorrow. Booked: 3 days after that day with no new job card of the bike, the call comes back to To call. A new job card of the bike ends its call; its next reminder starts when it is completed. Calls saved in the old service app are kept.</p>`;
  return head + warn + `<section class="card rc"><div class="rc-tools">${seg}${sbox}</div>${advs}${body}${foot}</section>`;
};

// ---------------- the box: Save the call -----------------------------------------------------------------------------------------
function boxHtml() {
  const b = BOX, x = b.x, today = RC.today, dis = SAVING ? 'disabled' : '', need = b.res === 'booked' || b.res === 'later';
  const quick = [['Tomorrow', plus(today, 1)], ['In 3 days', plus(today, 3)], ['In a week', plus(today, 7)]];
  const who = `<div class="wf-who"><b>${esc(x.n || 'Customer')}</b><span class="mono">${esc(plate(x.p))}</span>${x.ph ? `<a class="mono" href="tel:${esc(telOf(x.ph))}">${ic('phone')} ${esc(x.ph)}</a>` : ''}
   <small>${esc(x.bike || '')} · last service ${esc(dayTxt(x.from))}${x.km ? ` at ${nf(x.km)} km` : ''} · due ${esc(dayTxt(x.due))}${x.tries ? ` · ${x.tries} ${x.tries === 1 ? 'call' : 'calls'} so far` : ''}</small></div>`;
  const hint = b.res === 'booked' ? '3 days after this day with no new job card of the bike, the call comes back to To call.'
    : b.res === 'later' ? 'The call waits in Call again till that day.' : b.res === 'rnr' || b.res === 'off' ? 'The call comes back tomorrow.'
      : b.res ? 'The reminder closes. The next one starts after the bike\'s next service.' : 'Call the customer first, then pick what the customer said.';
  return `<form class="modal wf-modal" role="dialog" aria-modal="true" aria-labelledby="rcboxT" data-rc-form="1">
   <div class="between"><h2 id="rcboxT">Save the call</h2><button type="button" class="btn" data-rc="close" aria-label="Close">✕</button></div>
   ${who}<div class="wf-choice">${(RC.res || []).map(r => `<button type="button" class="${b.res === r.k ? 'on' : ''} ${r.k === 'booked' ? 'r-confirmed' : r.k === 'no' || r.k === 'sold' ? 'r-cancel' : ''}" data-rc="pick" data-v="${r.k}" aria-pressed="${b.res === r.k}">${esc(r.l)}</button>`).join('')}</div>
   ${need ? `<label class="field">${b.res === 'booked' ? 'The day the customer comes' : 'The day to call again'}<input class="inp" id="rc-day" type="date" data-rcb="day" value="${esc(b.day)}" min="${today}" max="${plus(today, 120)}"></label>
    <div class="chips">${quick.map(([l, v]) => `<button type="button" class="chip ${b.day === v ? 'on' : ''}" data-rc="qday" data-v="${v}">${l}</button>`).join('')}</div>` : ''}
   ${b.res ? `<label class="field">Note (optional)<input class="inp" id="rc-note" data-rcb="note" maxlength="300" value="${esc(b.note)}" autocomplete="off"></label>` : ''}
   <p class="note">${hint}</p>${b.err ? `<div class="errbox">${esc(b.err)}</div>` : ''}
   ${b.res ? `<div class="row"><button class="btn pri" type="submit" ${dis}>${ic('check')}${SAVING ? 'Saving…' : 'Save the call'}</button></div>` : ''}</form>`;
}
function drawBox() {
  let el = document.getElementById('rcbox');
  if (!BOX || !RC || !B.ui.authed) { if (el) el.remove(); BOX = null; return; }
  const a = document.activeElement, fid = a && el && el.contains(a) ? a.id : '', pos = fid && a.selectionStart;
  if (!el) { el = document.createElement('div'); el.id = 'rcbox'; el.className = 'scrim'; document.body.appendChild(el); }
  el.innerHTML = boxHtml();
  const f = fid ? document.getElementById(fid) : BOX.focus ? el.querySelector(BOX.focus) : null;
  if (f) { f.focus(); try { if (pos != null) f.setSelectionRange(pos, pos); } catch { /* not a text box */ } }
  BOX.focus = '';
}
const closeBox = () => { if (SAVING) return; BOX = null; drawBox(); };
async function save() {
  const b = BOX;
  if (!b || SAVING || !b.res) return;
  if ((b.res === 'booked' || b.res === 'later') && !b.day) { b.err = b.res === 'booked' ? 'Pick the day the customer comes.' : 'Pick the day to call again.'; drawBox(); return; }
  SAVING = true; b.err = ''; drawBox(); R();
  try {
    const r = await B.api('POST', '/rc/' + b.x.jc, { res: b.res, day: b.res === 'booked' || b.res === 'later' ? b.day : '', note: b.note });
    toast(r.msg || 'Saved.');
    BOX = null; delete HIST[b.x.jc];
    load(); nLoad(); setTimeout(() => B.poll(), 400);
  } catch (e) { if (BOX) BOX.err = e.message; }
  finally { SAVING = false; drawBox(); R(); }
}

// ---------------- events -----------------------------------------------------------------------------------------------------------
document.addEventListener('click', e => {
  const t = e.target.closest('[data-rc]');
  if (!t) { if (BOX && e.target.id === 'rcbox') closeBox(); return; }
  const a = t.dataset.rc, id = +t.dataset.id || 0;
  switch (a) {
    case 'tab': UIR.t = t.dataset.t; UIR.show = 60; if (UIR.q) { UIR.q = ''; load(); } B.render(); return;
    case 'adv': UIR.adv = id; UIR.show = 60; load(); B.render(); return;
    case 'more': UIR.show += 60; B.render(); return;
    case 'qx': { UIR.q = ''; UIR.show = 60; load(); B.render(); const q = document.getElementById('rcq'); if (q) q.focus(); return; }
    case 'hist': if (HOPEN.has(id)) HOPEN.delete(id); else { HOPEN.add(id); if (!HIST[id] || HIST[id].err) hLoad(id); } B.render(); return;
    case 'close': closeBox(); return;
    case 'pick': if (BOX) { BOX.res = t.dataset.v; BOX.err = ''; const need = BOX.res === 'booked' || BOX.res === 'later'; if (!need) BOX.day = ''; BOX.focus = need ? '#rc-day' : '#rc-note'; drawBox(); } return;
    case 'qday': if (BOX) { BOX.day = t.dataset.v; BOX.err = ''; drawBox(); } return;
    case 'box': { if (SAVING) return; const x = find(id); if (!x) return; BOX = { x, res: '', day: '', note: '', err: '', focus: '' }; drawBox(); }
  }
});
document.addEventListener('submit', e => {
  if (!e.target.dataset || e.target.dataset.rcForm !== '1') return;
  e.preventDefault(); e.stopPropagation();
  save();
}, true);
const onBoxField = e => { const t = e.target; if (!BOX || !t.dataset || !t.dataset.rcb) return false; BOX[t.dataset.rcb] = t.value; if (BOX.err) { BOX.err = ''; drawBox(); } return true; };
document.addEventListener('change', e => { onBoxField(e); });
document.addEventListener('input', e => {
  if (onBoxField(e)) return;
  if (e.target.id !== 'rcq') return;
  UIR.q = e.target.value.slice(0, 40); UIR.show = 60;
  clearTimeout(qT); qT = setTimeout(load, 350);
  B.render();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && BOX) closeBox(); });
window.addEventListener('hashchange', () => { if (BOX) closeBox(); });

// ---------------- reading again ----------------------------------------------------------------------------------------------------
const afterPoll = B.afterPoll;
B.afterPoll = D => { if (afterPoll) afterPoll(D); if (!RN && !OFF && !RNAT) nLoad(); };
setInterval(() => {
  if (OFF || !B.ui.authed || document.hidden || B.ui.route === 'new') return;
  const now = Date.now();
  if (now - RNAT >= 60000) nLoad();
  if (B.ui.route === 'remind' && !BOX && !RCBUSY && now - RCAT >= 30000) load();
}, 5000);
// opened straight at this page (a reload): live.js drew it before this file was there
if (B.ui.authed) { nLoad(); if (B.ui.route === 'remind') { load(); R(); } }
})();
