// The mechanic manager's pages of the Service floor (Sam, 29 Nov 2026: "Sameer ka portal ... purane mechanic panel jaisa"):
// the old mechanic portal's own buttons, saved by server/mech.js in the same tables in the same way, drawn in live.js's frame:
//   Mechanic floor   the new job cards to give a mechanic, the ongoing, paused and today's completed ones, the trays, the bays
//   Trays            a tray sent to the workshop: Accept, then Received
//   Bays             which vehicle is in which bay, with which mechanic
//   Mechanics        a new mechanic (the page of live.js)
//   a job card       the mechanic, bay and delivery time (the service starts), pause, the parts estimate, a parts request, a
//                    part given back, the customer's issues, the 23 bike check points (Sam 5 Dec: a job card made after that has
//                    the 3 bike checks of insp.js instead, check 2 after the work); and the 3-level check, whose Level 3
//                    (the test ride) the service advisors do on the same page
//                    Sam 1 Dec (Figma "Sameer job card flow"): Work done (the live view stops, the mechanic is free) -> the
//                    customer's issues open for Done / Not done -> Service complete (the advisor's since Sam's 8 Dec 6:45 PM
//                    ask; the customer's app shows it); Level 2 and
//                    the bike checks are optional since Sam's 8 Dec ask; Start work again only when the bike needs more work
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, ic, pill, inr, toast, card } = B;
const R = () => B.render();
const num = v => { const n = Number(String(v ?? '').replace(/[₹,\s]/g, '')); return Number.isFinite(n) ? n : 0; };
const isMM = () => { const me = B.me(); return !!me && (me.role === 'owner' || me.mech === true); };
// the Bays page: also the service manager's (Sam, 1 Dec: Sultan sees every running bay); the bay cameras: the owner and the
// service manager (server/cams.js says the same)
const canCam = () => { const me = B.me(); return !!me && !me.mech && !me.pick && ['owner', 'service_manager'].includes(me.role); };
const canBays = () => isMM() || canCam();

// ---------------- state -----------------------------------------------------------------------------------------------------------
const MD = {};        // job card -> its buttons' data (GET /api/mm/jc/:id), or { err }
const F = {};         // job card -> what is typed in its boxes
const MF = { name: '', phone: '', address: '' };   // a new mechanic
const OPEN = { p: false, o: false };               // the older new / ongoing job cards shown
let SEQ = 0, SAVING = '', TT = 'PENDING';
const RET_WHY = ['Wrong part', 'Not fitting', 'Not needed', 'Damaged in box', 'Other'];   // server/wf.js RET_WHY
// a box of these pages is in use: live.js then draws only the chip, so nothing typed or picked is lost
B.hold = () => { const a = document.activeElement; return !!(a && a.closest && a.closest('.mmf') && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)); };

// 'YYYY-MM-DD HH:MM(:SS)' or 'YYYY-MM-DDTHH:MM' -> the datetime-local box
const dtLocal = v => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(v || '')); return m ? `${m[1]}T${m[2]}` : ''; };
const yest = () => B.ymdOf(B.nowMs() - 864e5);
const recent = c => (c.go || c.at).slice(0, 10) >= yest();   // busy now: an ongoing job card of today or yesterday (Live floor)
function form(id) {
  if (!F[id]) {
    const d = MD[id], j = (d && d.j) || {};
    F[id] = { re: false, mech: j.mid || '', bay: j.bid || '', due: dtLocal(j.due), est: j.pe ? String(j.pe) : '', parts: [], partIn: '', why: {}, open: 0, pt: {}, qc: null, ie: 0, iet: '', ienew: '' };
  }
  return F[id];
}
// one job card's buttons, read again after each change
B.onJc = id => {
  if (!B.mmOn()) return;
  const seq = ++SEQ;
  B.api('GET', '/mm/jc/' + id).then(d => { if (seq !== SEQ) return; MD[id] = d; if (!B.hold()) R(); },
    e => { if (seq !== SEQ) return; MD[id] = { err: e.message }; R(); });
};
// the advisor's bar (advjc.js, Sam 11 Dec) reads the floor buttons' data of the job card
B.mmInfo = id => MD[id] || null;
// a job card read in the background (live.js pfCards, Sam 11 Dec): its buttons too, once, so it opens at once
B.pfJc = id => { if (!B.mmOn() || MD[id]) return; B.api('GET', '/mm/jc/' + id).then(d => { if (!MD[id]) MD[id] = d; }, () => {}); };
function after(id) { if (id) B.onJc(id); setTimeout(() => B.poll(), 600); setTimeout(() => B.poll(), 2500); }
// a change of the customer's issues (Sam 11 Dec): the list is drawn again as soon as it is read, also while the new-issue box
// still has the cursor (Enter adds the issue; the box keeps its text in F, so nothing typed is lost)
function issNow(id) { const seq = ++SEQ; B.api('GET', '/mm/jc/' + id).then(d => { if (seq !== SEQ) return; MD[id] = d; R(); }, () => {}); }
async function send(key, url, body, id, now) {
  if (SAVING) return null;
  SAVING = key; R();
  try { const r = await B.api('POST', url, body || {}); SAVING = ''; if (r.msg || r.warn) toast([r.msg, r.warn].filter(Boolean).join(' ')); after(id); if (now && id) issNow(id); R(); return r; }
  catch (e) { SAVING = ''; toast(e.message); R(); return null; }
}
const busy = k => SAVING === k ? 'disabled' : SAVING ? 'disabled' : '';
const notFor = t => B.top(esc(t), '') + '<div class="warnbox">This page is for the mechanic manager and the owner.</div>';

// ---------------- rows of the floor -----------------------------------------------------------------------------------------------
function mrow(c, kind) {
  const model = [c.mk, c.mo].filter(Boolean).join(' ');
  let mid = '', right = '', go = 'Open ›';
  if (kind === 'p') { mid = `<b>${esc(c.svc || '—')}</b><small>Made ${esc(B.when(c.at) || '—')}${c.by ? ' by ' + esc(c.by) : ''}</small>`; go = 'Give mechanic ›'; }
  else {
    mid = `<b class="${c.mech ? '' : 'tone-orange'}">${esc(c.mech || 'No mechanic')}</b><small>${esc(c.bay || 'No bay')}</small>`;
    if (kind === 'o') { const [t, tone] = B.left({ ...c, tab: 'o' }); right = `<small>Started ${esc(B.when(c.go) || '—')}</small><small class="tone-${tone}">${esc(t)}</small>`; }
    if (kind === 's') { right = `<small class="tone-orange">Paused ${esc(B.when(c.done) || '')}</small>`; go = 'Reassign ›'; }
    if (kind === 'w') { right = `<small class="tone-blue">Work done ${esc(B.when(c.wd) || '')}</small><small>Mark the issues; the advisor marks Service complete</small>`; go = 'Check ›'; }
    if (kind === 'c' && c.sc && c.ms === 's') { right = `<small class="tone-green">Service complete ${esc(B.when(c.sc) || '')}</small><small>Test ride and bill next</small>`; go = 'View ›'; }
    else if (kind === 'c') { const t = c.go && c.done ? (B.ms(c.done) - B.ms(c.go)) / 60000 : null; right = `<small class="tone-green">Out ${esc(B.when(c.done) || '—')}</small>${t > 0 ? `<small>Service time ${esc(B.dur(t))}</small>` : ''}`; go = 'View ›'; }
  }
  return `<a class="mrow" href="#jc-${c.id}"><span class="jno">#${c.id}</span><span><b class="mono">${esc(c.p || '—')}</b><small>${esc([model, c.n].filter(Boolean).join(' · ') || '—')}</small></span>
  <span>${mid}</span><span>${right}</span><span class="go">${go}</span></a>`;
}
function list(cards, kind, openKey, emptyTxt) {
  if (!cards.length) return `<div class="empty">${emptyTxt}</div>`;
  const week = B.ymdOf(B.nowMs() - 6 * 864e5), isOld = c => (c.go || c.at).slice(0, 10) < week;
  const fresh = openKey ? cards.filter(c => !isOld(c)) : cards, old = openKey ? cards.filter(isOld) : [];
  const show = openKey && OPEN[openKey] ? cards : fresh;
  return (show.length ? `<div class="mlist">${show.map(c => mrow(c, kind)).join('')}</div>` : '<div class="empty">None of the last 7 days.</div>')
    + (old.length ? `<p class="note"><b>${old.length}</b> more ${old.length === 1 ? 'is' : 'are'} older than 7 days and still open. <button class="link" data-mm="older" data-k="${openKey}">${OPEN[openKey] ? 'Hide them' : 'Show them'}</button></p>` : '');
}
function trayRow(t, small) {
  const st = t.st === 'PENDING' ? pill('Waiting', 'red') : t.st === 'ACCEPTED' ? pill('Accepted', 'blue') : t.st === 'DONE' ? pill('Received', 'green') : pill(t.st || 'No status', 'gray');
  const btn = t.st === 'PENDING' ? `<button class="btn pri" data-mm="tacc" data-id="${t.id}" ${busy('t' + t.id)}>${ic('check')}Accept</button>`
    : t.st === 'ACCEPTED' ? `<button class="btn dark" data-mm="tdone" data-id="${t.id}" ${busy('t' + t.id)}>${ic('box')}Received</button>` : '';
  const times = [t.acc ? 'accepted ' + B.when(t.acc) : '', t.done ? 'received ' + B.when(t.done) : ''].filter(Boolean).join(' · ');
  return `<div class="tray"><div class="between"><b>Tray ${t.no ? esc(t.no) : '—'}</b>${st}</div>
  <div>${t.jc ? `<a class="mono" href="#jc-${t.jc}">${esc(t.p || '—')}</a> · job card #${t.jc}` : `<span class="mono">${esc(t.p || '—')}</span>`}${t.bay ? ' · ' + esc(t.bay) : ''}</div>
  <small class="muted">Sent ${esc(B.when(t.at) || '—')}${t.by ? ' by ' + esc(t.by) : ''}${times && !small ? ' · ' + esc(times) : ''}</small>
  ${t.notes && !small ? `<div class="pre">${esc(t.notes)}</div>` : ''}${btn ? `<div>${btn}</div>` : ''}</div>`;
}
function bayCard(b, small) {
  const n = b.now.length, cam = !small && canCam() ? (b.cam ? `<button class="btn camb" data-mm="cam" data-id="${b.id}"><span class="camdot"></span>Watch camera</button>`
    : '<small class="muted">No camera link for this bay</small>') : '';
  return `<div class="bay ${n ? 'busy' : ''}"><div class="between"><b>${esc(b.n)}</b>${n ? pill(n > 1 ? `Busy · ${n}` : 'Busy', 'orange') : pill('Free', 'green')}</div>${cam}
  ${b.now.map(c => { const [t, tone] = B.left({ ...c, tab: 'o' }); return `<a class="jb" href="#jc-${c.id}"><span><b class="mono">${esc(c.p || '—')}</b><br><small class="muted">#${c.id}${c.mo ? ' · ' + esc(c.mo) : ''}${c.mech ? ' · ' + esc(c.mech) : ''}</small></span>${small ? '' : `<small class="tone-${tone}" style="text-align:right">${esc(t)}</small>`}</a>`; }).join('')}
  ${b.old && !small ? `<span class="note">${b.old === 1 ? '1 older ongoing job card' : b.old + ' older ongoing job cards'} of this bay ${b.old === 1 ? 'was' : 'were'} never closed.</span>` : ''}</div>`;
}

// ---------------- Mechanic floor ------------------------------------------------------------------------------------------------
function pFloor() {
  const D = B.data();
  if (!isMM()) return notFor('Mechanic floor');
  if (!D || !D.mm) return B.waiting('Mechanic floor');
  const m = D.mm, k = m.counts, today = D.today, d = new Date(B.ms(today));
  const me = B.me(), first = me && me.name ? me.name.split(' ')[0] : '';
  const byId = (a, b) => b.id - a.id;
  // ms 's' = paused (a job of more than one day), or Work done (wd) / Service complete (sc) of the flow below
  const nw = D.cards.filter(c => c.tab === 'p').sort(byId), ong = D.cards.filter(c => c.ms === 'o').sort(byId), pau = D.cards.filter(c => c.ms === 's' && !c.wd).sort(byId);
  const wdl = D.cards.filter(c => c.ms === 's' && c.wd && !c.sc).sort((a, b) => (a.wd || '').localeCompare(b.wd || '') || a.id - b.id);
  const fin = c => (c.ms === 's' && c.sc ? c.sc : c.done) || '';
  const done = D.cards.filter(c => (c.ms === 'c' && (c.done || c.at).slice(0, 10) === today) || (c.ms === 's' && c.sc && c.sc.slice(0, 10) === today))
    .sort((a, b) => fin(b).localeCompare(fin(a)) || b.id - a.id);
  const now = ong.filter(recent).length, busyBays = m.bays.filter(b => b.now.length).length;
  const kpi = (go, l, v, n, hot) => `<button class="kpi ${hot ? 'hot' : ''}" ${go ? `data-go="${go}"` : 'data-mm="jump" data-k="' + l + '"'}><span class="l">${l}</span><span class="v">${v}</span><span class="n">${n}</span></button>`;
  const kpis = `<div class="kpis k6">
  ${kpi('', 'New job cards', k.n, 'Waiting for a mechanic', k.n > 0)}
  ${kpi('', 'Ongoing', k.o, `<b>${now}</b> of today and yesterday`)}
  ${kpi('', 'Paused', k.s, 'Jobs of more than one day')}
  ${kpi('', 'Completed today', k.c, `<b>${k.w || 0}</b> work done · being checked`)}
  ${kpi('trays', 'Trays waiting', m.has ? k.tp : '—', m.has ? `<b>${k.ta}</b> accepted · <b>${k.td}</b> received today` : 'Trays cannot be read', m.has && k.tp > 0)}
  ${kpi('bays', 'Bays busy now', `${busyBays}/${m.bays.length}`, 'Ongoing job cards of today and yesterday')}
 </div>`;
  const off = B.mmOn() ? '' : '<div class="warnbox">The buttons of the mechanic manager are not switched on on this server yet: the pages show the floor, nothing can be changed.</div>';
  const trays = m.trays.filter(t => t.st === 'PENDING' || t.st === 'ACCEPTED').slice(0, 6);
  const side = card('Trays waiting', m.has ? (trays.length ? trays.map(t => trayRow(t, true)).join('') : '<div class="empty">No tray is waiting.</div>') : '<div class="empty">The trays cannot be read.</div>',
    m.has ? String(k.tp + k.ta) : '', '<button class="link" data-go="trays">All trays ›</button>')
    + card('Bays now', `<div class="baygrid sm">${m.bays.map(b => bayCard(b, true)).join('')}</div>`, `${busyBays} of ${m.bays.length} busy`, '<button class="link" data-go="bays">All bays ›</button>');
  return B.top('Mechanic floor', `${B.DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${B.MONTHS[d.getUTCMonth()]}${first ? ` · ${esc(first)}` : ''}`) + B.warnings() + off + kpis
    + `<div class="grid g2"><div class="grid" style="align-content:start">
    <div id="mm-new">${card('New job cards · give a mechanic', list(nw, 'p', 'p', 'No new job card is waiting.'), String(nw.length))}</div>
    <div id="mm-ong">${card('Ongoing', list(ong, 'o', 'o', 'No job card is ongoing.'), String(ong.length))}</div>
    <div id="mm-wd">${card('Work done · mark the issues', list(wdl, 'w', '', 'No job card is waiting for its checks.'), String(wdl.length))}</div>
    <div id="mm-pau">${card('Paused', list(pau, 's', '', 'No job card is paused.'), String(pau.length))}</div>
    <div id="mm-done">${card('Completed today', list(done, 'c', '', 'No job card is completed today yet.'), String(done.length))}</div>
  </div><div class="grid" style="align-content:start">${side}</div></div>`;
}

// ---------------- Trays -------------------------------------------------------------------------------------------------------------
function pTrays() {
  const D = B.data();
  if (!isMM()) return notFor('Trays');
  if (!D || !D.mm) return B.waiting('Trays');
  const m = D.mm, k = m.counts;
  if (!m.has) return B.top('Trays', '') + '<div class="warnbox">The database login cannot read the trays.</div>';
  const tabs = [['PENDING', 'Waiting', k.tp], ['ACCEPTED', 'Accepted', k.ta], ['DONE', 'Received today', k.td], ['ALL', 'Latest', m.trays.length]];
  const seg = `<div class="seg">${tabs.map(([t, l, n]) => `<button class="${TT === t ? 'on' : ''}" data-mm="ttab" data-k="${t}">${l}<b>${n}</b></button>`).join('')}</div>`;
  const rows = m.trays.filter(t => TT === 'ALL' || (TT === 'DONE' ? t.st === 'DONE' && t.done.slice(0, 10) === D.today : t.st === TT));
  return B.top('Trays', 'Parts trays sent to the workshop · Accept when it comes, Received when it is back') + (B.mmOn() ? '' : '<div class="warnbox">The buttons are not switched on on this server yet.</div>')
    + `<section class="card"><div class="bar2">${seg}</div>${rows.length ? `<div class="traygrid">${rows.map(t => trayRow(t)).join('')}</div>` : '<div class="empty">No tray here.</div>'}</section>`;
}

// ---------------- Bays ---------------------------------------------------------------------------------------------------------------
function pBays() {
  const D = B.data();
  if (!canBays()) return notFor('Bays');
  if (!D || !D.mm) return B.waiting('Bays');
  const bays = D.mm.bays, n = bays.filter(b => b.now.length).length;
  // the busy bays first for the service manager and the owner (Sam, 1 Dec: which job cards are open, what work is going on)
  const list = canCam() ? [...bays.filter(b => b.now.length), ...bays.filter(b => !b.now.length)] : bays;
  return B.top('Bays', `<b>${n}</b> of <b>${bays.length}</b> busy now · an ongoing job card of today or yesterday makes a bay busy${canCam() ? ' · Watch camera to see the bay live' : ''}`)
    + `<div class="baygrid">${list.map(b => bayCard(b)).join('')}</div>`;
}

// ---------------- a bay's camera (server/cams.js plays it through this panel) ----------------------------------------------
// The window lives outside the page (the page is drawn again every few seconds, and a frame drawn again starts again): opened
// with Watch camera, closed with Close, Esc, a tap outside or another page.
let CAMW = null;
function camKey(e) { if (e.key === 'Escape') camClose(); }
function camClose() { if (CAMW) { CAMW.remove(); CAMW = null; document.removeEventListener('keydown', camKey); } }
function camOpen(id) {
  camClose();
  const D = B.data(), b = ((D && D.mm && D.mm.bays) || []).find(x => x.id === id);
  if (!b || !b.cam) return;
  const j = b.now[0], el = document.createElement('div');
  el.className = 'scrim camscrim';
  el.innerHTML = `<div class="modal wide camwin" role="dialog" aria-modal="true" aria-labelledby="camT"><div class="between"><h2 id="camT">${esc(b.n)} camera</h2><button type="button" class="btn" data-camx="1">Close</button></div>
  <div class="camframe"><iframe src="api/live/player/${encodeURIComponent(id)}" title="${esc(b.n)} camera" allow="autoplay; fullscreen" allowfullscreen></iframe></div>
  <small class="muted">${j ? `${esc(j.p || '—')} · job card #${j.id}${j.mo ? ' · ' + esc(j.mo) : ''}${j.mech ? ' · ' + esc(j.mech) : ''}${b.now.length > 1 ? ` · +${b.now.length - 1} more in this bay` : ''}` : 'Free bay'}</small></div>`;
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-camx]')) camClose(); });
  document.body.appendChild(el); CAMW = el;
  document.addEventListener('keydown', camKey);
  el.querySelector('[data-camx]').focus();
}
window.addEventListener('hashchange', camClose);

// ---------------- Mechanics: a new mechanic ----------------------------------------------------------------------------------
B.mechTop = () => {
  if (!isMM() || !B.mmOn()) return '';
  return card('Add a new mechanic', `<div class="mmf mm3">
  <label class="field">Full name<input class="inp" data-mmi="mname" value="${esc(MF.name)}" maxlength="100" placeholder="e.g. Nikhil"></label>
  <label class="field">Phone number<input class="inp mono" data-mmi="mphone" value="${esc(MF.phone)}" inputmode="numeric" maxlength="15" placeholder="10-digit mobile"></label>
  <label class="field">Address (optional)<input class="inp" data-mmi="maddr" value="${esc(MF.address)}" maxlength="300" placeholder="Address"></label></div>
  <div><button class="btn pri" data-mm="madd" ${busy('madd')}>${ic('plus')}Add mechanic</button></div>`);
};

// ---------------- a job card: the mechanic manager's buttons + the 3-level check ---------------------------------------
const PT = [['not_checked', 'Not checked'], ['done', 'Done'], ['in_service', 'Not done · work started now'], ['scheduled', 'Not done · later, on a date'], ['not_approved', 'Not done · next service']];
const PT_TONE = { done: 'green', in_service: 'blue', scheduled: 'orange', not_approved: 'red' };
function assignHtml(d, f) {
  const D = B.data(), j = d.j, mech = D.mechs.find(m => m.id === j.mid), bays = (D.mm && D.mm.bays) || [], bay = bays.find(b => b.id === j.bid);
  if (j.ms === 'c' || j.ms === 'n') return `${mech ? `<div class="mm-who"><span class="avatar p-yel">${esc(B.initials(mech.n))}</span><span class="grow"><b>${esc(mech.n)}</b><small>${esc(bay ? bay.n : '')}</small></span></div>` : ''}
  <div class="note">This job card is ${j.ms === 'c' ? 'completed' : 'not approved'}: its mechanic is not changed here.</div>`;
  let head = '';
  const assigned = j.mid > 0 && !!mech, fl = d.flow, who = mech ? esc(mech.n.split(' ')[0]) : 'The mechanic';
  if (assigned) {
    const state = j.ms === 's' ? (fl ? (fl.sc ? 'Service complete' : 'Work done') : 'Assigned · service paused') : 'Assigned · service started';
    head = `<div class="mm-who"><span class="avatar p-yel">${esc(B.initials(mech.n))}</span><span class="grow"><b>${esc(mech.n)}</b><small>${state}${bay ? ' · ' + esc(bay.n) : ''}${j.due ? ' · delivery ' + esc(B.when(j.due.replace('T', ' '))) : ''}</small></span></div>`;
    // Work done (Sam 1 Dec): the bike is finished; Pause stays only for a job of more than one day
    if (j.ms === 'o') head += `<div class="row mm-acts"><button class="btn pri" data-mm="wd" data-id="${j.id}" ${busy('wd')}>✓ Work done</button>`
      + (j.stopped ? '<span class="note">Stream stopped · the mechanic is free</span>' : `<button class="btn" data-mm="pause" data-id="${j.id}" ${busy('pause')}>⏸ Pause · free the mechanic</button>`) + '</div>'
      + `<p class="note">Work done = ${who} has finished this bike. The live view stops, ${who} is free, and the customer's issues open for marking. Pause stays only for a job of more than one day.</p>`;
    else if (j.ms === 's' && fl) return head + `<div class="mm-ok">✓ Work done ${esc(B.when(fl.wd) || '')} · live view stopped · ${who} is free</div>
      <div class="row mm-acts"><button class="btn" data-mm="again" data-id="${j.id}" ${busy('again')}>↺ Start work again</button></div>
      <p class="note">Only if the bike needs more work: it goes back to ${who} and the marks stay.</p>`;
    else if (j.ms === 's') head += '<div class="warnbox">Service paused: give the mechanic again to go on, or mark Work done when the work is finished.</div>'
      + `<div class="row mm-acts"><button class="btn pri" data-mm="wd" data-id="${j.id}" ${busy('wd')}>✓ Work done</button></div>`;
  }
  const open = !assigned || j.ms === 's' || f.re;
  if (!open) return head + `<div><button class="btn" data-mm="re" data-id="${j.id}">Reassign mechanic</button></div>`;
  const cnt = (key, id) => D.cards.filter(c => c.ms === 'o' && c[key] === id && c.id !== j.id && recent(c)).length;
  const mo = D.mechs.filter(m => !m.off || +f.mech === m.id).map(m => { const n = cnt('mid', m.id); return `<option value="${m.id}" ${+f.mech === m.id ? 'selected' : ''}>${esc(m.n)} — ${n ? `busy · ${n} now` : '✓ free'}</option>`; }).join('');
  const bo = bays.map(b => { const n = b.now.filter(c => c.id !== j.id).length; return `<option value="${b.id}" ${+f.bay === b.id ? 'selected' : ''}>${esc(b.n)} — ${n ? `${n} active` : '✓ free'}</option>`; }).join('');
  return head + `<div class="mmf mm3">
  <label class="field">Mechanic<select class="sel" data-mmi="mech" data-id="${j.id}"><option value="" ${f.mech ? '' : 'selected'} disabled>Select mechanic</option>${mo}</select></label>
  <label class="field">Bay<select class="sel" data-mmi="bay" data-id="${j.id}"><option value="" ${f.bay ? '' : 'selected'} disabled>Select bay</option>${bo}</select></label>
  <label class="field">Delivery time<input class="inp" type="datetime-local" data-mmi="due" data-id="${j.id}" value="${esc(f.due)}"></label></div>
  <div><button class="btn pri" data-mm="assign" data-id="${j.id}" ${busy('assign')}>${ic('wrench')}${assigned ? 'Reassign and start service' : 'Assign and start service'}</button>${assigned && f.re && j.ms !== 's' ? ` <button class="btn" data-mm="unre" data-id="${j.id}">Cancel</button>` : ''}</div>
  <p class="note">Free or busy = ongoing job cards of today and yesterday. The customer's app gets "Service started".</p>`;
}
function partsHtml(d, f) {
  const j = d.j;
  const est = `<div class="mm-sec"><b>Mechanic's estimate</b><div class="mmf row"><input class="inp" data-mmi="est" data-id="${j.id}" inputmode="decimal" maxlength="10" value="${esc(f.est)}" placeholder="Parts estimate ₹" style="max-width:180px">
  <button class="btn" data-mm="est" data-id="${j.id}" ${busy('est')}>${ic('check')}Save</button></div>${j.pe ? `<small class="muted">Saved ${inr(j.pe)}</small>` : ''}</div>`;
  // the part push of parts.js (Sam 1 Dec): the parts of this vehicle with our stock; the typed request when it is not there
  const req = B.ppBox ? `<div class="mm-sec"><div class="between"><b>Parts for this bike</b>${B.ppTag ? B.ppTag(j.id) : ''}</div>${B.ppBox(j.id)}</div>` : `<div class="mm-sec"><b>Parts request</b><div class="mmf row"><input class="inp" data-mmi="part" data-id="${j.id}" maxlength="200" value="${esc(f.partIn)}" placeholder="Part name, then Enter">
  <button class="btn" data-mm="padd" data-id="${j.id}">${ic('plus')}Add</button></div>
  ${f.parts.length ? `<div class="tags">${f.parts.map((p, i) => `<span class="chip">${esc(p)} <button class="x" data-mm="pdel" data-id="${j.id}" data-k="${i}" aria-label="Remove">×</button></span>`).join('')}</div>` : ''}
  <div><button class="btn pri" data-mm="psend" data-id="${j.id}" ${f.parts.length ? busy('psend') : 'disabled'}>${ic('box')}Send parts request${f.parts.length ? ` (${f.parts.length})` : ''}</button></div></div>`;
  return est + req + retHtml(d, f, j.id);
}
// the parts of the latest bill with ↩ Return, and the returns asked: the mechanic manager's Parts card and (Sam 18 Dec) the parts
// login's job card
function retHtml(d, f, id) {
  const j = { id };
  // a return needs its reason (Sam 4 Dec, Flow 9): Saniya sees it on Return orders; damaged in the box goes to Sultan
  const rf = f.ret, back = d.parts.length ? `<div class="mm-sec"><b>Parts on the latest bill</b>${d.parts.map(p => { const open = !p.back && rf && rf.k === p.n; return `<div class="chk"><span class="c">${ic('box')}</span><span class="grow"><b>${esc(p.n)}</b><br><small class="muted mono">${esc(p.pn)} · qty ${esc(p.q)}</small></span>
    ${p.back ? pill('Return waiting', 'orange') : open ? '' : `<button class="btn" data-mm="ret" data-id="${j.id}" data-k="${esc(p.n)}" ${busy('ret')}>↩ Return</button>`}</div>
    ${open ? `<div class="mmf mm-ret"><label class="field">Why it goes back<select class="sel" data-mmi="rwhy" data-id="${j.id}"><option value="" ${rf.why ? '' : 'selected'} disabled>Pick the reason</option>${RET_WHY.map(w => `<option value="${esc(w)}" ${rf.why === w ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select></label>
    <label class="field">${rf.why === 'Other' ? 'The reason (required)' : 'Note (optional)'}<input class="inp" data-mmi="rnote" data-id="${j.id}" maxlength="300" value="${esc(rf.note)}" placeholder="${rf.why === 'Damaged in box' ? 'What is damaged?' : 'A short note for Saniya'}"></label>
    <div class="row"><button class="btn pri" data-mm="rsend" data-id="${j.id}" ${busy('ret')}>↩ Send back</button><button class="btn" data-mm="rclose" data-id="${j.id}">Cancel</button></div>
    <p class="note">Saniya sees it on Return orders. A part damaged in the box goes to Sultan with its photo.</p></div>` : ''}`; }).join('')}</div>` : '';
  const rets = d.returns.length ? `<div class="mm-sec"><b>Returns asked</b>${d.returns.map(r => `<div class="chk"><span class="c">↩</span><span class="grow"><b>${esc(r.names.join(', ') || '—')}</b><br><small class="muted">${esc(B.when(r.at) || '')}</small></span>${r.st === 'done' ? pill('Done', 'green') : pill(r.st ? r.st.replace(/_/g, ' ') : 'Waiting', 'orange')}</div>`).join('')}</div>` : '';
  return back + rets;
}
// Sam 18 Dec 3:50 PM IST: the parts login searches the parts of the job card it opened (on its bill, and asked in its parts
// requests) by name or part number, e.g. "brake pad": on the bill or not, without reading the whole job card
const fkey = v => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function ppHits(JC, d, q) {
  const words = fkey(q).split(' ').filter(Boolean);
  if (!words.length) return null;
  const hit = (...t) => { const a = fkey(t.join(' ')), z = a.replace(/ /g, ''); return words.every(w => a.includes(w) || z.includes(w)); };
  const bill = (d.parts || []).filter(p => hit(p.n, p.pn)), asked = [];
  for (const r of (JC && JC.requests) || []) {
    for (const n of r.items && r.items.length ? r.items.map(i => i.n) : r.names || []) if (hit(n)) asked.push({ n, at: r.at, st: r.st });
  }
  return { bill, asked };
}
const PQ_ST = { pending: ['Nobody attended yet', 'red'], seen: ['Seen', 'orange'], done: ['Done', 'green'], missed: ['Missed', 'gray'] };   // live.js PR_ST
function ppFindRes(JC, d, q) {
  const h = ppHits(JC, d, q), nb = (d.parts || []).length, na = ((JC && JC.requests) || []).reduce((t, r) => t + (r.items && r.items.length ? r.items.length : (r.names || []).length), 0);
  if (!h) return `<p class="note">On the bill: ${nb} part${nb === 1 ? '' : 's'} · asked: ${na}. Type a part name or number to check it.</p>`;
  const b = h.bill.map(p => `<div class="chk"><span class="c">✓</span><span class="grow"><b>${esc(p.n)}</b><br><small class="muted mono">${esc(p.pn)} · qty ${esc(p.q)}</small></span>${p.back ? pill('Return waiting', 'orange') : pill('On the bill', 'green')}</div>`).join('');
  const a = h.asked.map(x => { const [t, c] = PQ_ST[x.st] || [x.st || 'Asked', 'gray']; return `<div class="chk"><span class="c">${ic('box')}</span><span class="grow"><b>${esc(x.n)}</b><br><small class="muted">Asked ${esc(B.when(x.at) || '')}</small></span>${pill(t, c)}</div>`; }).join('');
  return (b || `<div class="chk"><span class="c">✕</span><span class="grow"><b>Not on the bill</b><br><small class="muted">No part on this job card's bill has "${esc(q.trim())}"</small></span>${pill('Not added', 'red')}</div>`)
    + (a ? `<div class="mm-sec"><b>Asked for this job card</b>${a}</div>` : '');
}
function ppFind(JC, d, f, id) {
  return card('Find a part on this job card', `<div class="mmf"><input class="inp" type="search" data-mmi="ppq" data-id="${id}" maxlength="60" value="${esc(f.q || '')}" placeholder="Search: brake pad, oil filter, part number…" autocomplete="off" enterkeyhint="search"></div>
  <div id="ppq-${id}">${ppFindRes(JC, d, f.q || '')}</div>`);
}
// the customer's issues open for Done / Not done only after Work done (a completed job card stays open for them)
const issuesOpen = d => d.j.mid > 0 && (!!d.flow || d.j.ms === 'c');
function issuesHtml(d, f) {
  const j = d.j, open = issuesOpen(d);
  if (!d.issues.length) return '<div class="empty">The advisor wrote no customer issue on this job card.</div>';
  const top = !(j.mid > 0) ? '<div class="note">Give a mechanic first.</div>'
    : !open ? '<div class="note">No Done / Not done while the bike is still being worked on. They open after Work done.</div>'
    : '<div class="note">Each issue Done, or Not done with the reason. The advisor sees it on the job card.</div>';
  return top + d.issues.map(x => {
    const done = x.st === 'done', nd = x.st === 'not_done', why = open && f.open === x.id;
    return `<div class="chk ${done ? 'done' : nd ? 'nd' : ''}"><span class="c">${done ? '✓' : nd ? '✕' : ''}</span><span class="grow"><b>${esc(x.t)}</b>${x.why ? `<br><small class="muted">${esc(x.why)}</small>` : ''}
    ${why ? `<div class="mmf row" style="margin-top:8px"><input class="inp" data-mmi="why" data-id="${j.id}" data-k="${x.id}" maxlength="500" value="${esc(f.why[x.id] || '')}" placeholder="Reason why not done (required)">
    <button class="btn dark" data-mm="inot" data-id="${j.id}" data-k="${x.id}" ${busy('i' + x.id)}>Save</button><button class="btn" data-mm="iclose" data-id="${j.id}">Cancel</button></div>` : ''}</span>
    ${done || nd ? `<small class="muted">${done ? 'Done' : 'Not done'}</small>` : why ? '' : !open ? '<small class="muted">Not marked</small>' : `<span class="row"><button class="btn" data-mm="idone" data-id="${j.id}" data-k="${x.id}" ${busy('i' + x.id)}>✓ Done</button><button class="btn" data-mm="iopen" data-id="${j.id}" data-k="${x.id}">✕ Not done</button></span>`}</div>`;
  }).join('');
}
// Sam 11 Dec 11:35 AM IST (Figma A2): the advisors mark the customer's issues too, at any step (optional), and change them:
// the words, a new issue, one taken out, a wrong mark fixed. Each mark and change keeps the name and the time.
function advIssues(d, f, id) {
  const L = d.issues, n = L.filter(x => x.st === 'done' || x.st === 'not_done').length;
  const by = x => x.by ? ` · ${esc(x.by)}${x.byAt ? ', ' + esc(B.when(x.byAt) || x.byAt) : ''}` : '';
  const rows = L.map(x => {
    const done = x.st === 'done', nd = x.st === 'not_done', why = f.open === x.id;
    if (f.ie === x.id) return `<div class="chk ai-ed"><span class="c">${ic('pen')}</span><span class="grow mmf row"><input class="inp" data-mmi="ietext" data-id="${id}" maxlength="300" value="${esc(f.iet)}" aria-label="The issue">
      <button class="btn pri" data-mm="iesave" data-id="${id}" data-k="${x.id}" ${busy('ie')}>Save</button><button class="btn" data-mm="iecancel" data-id="${id}">Cancel</button></span></div>`;
    const st = done ? `Done${by(x)}` : nd ? `Not done${by(x)}${x.why ? ' · ' + esc(x.why) : ''}` : 'Not marked';
    return `<div class="chk ${done ? 'done' : nd ? 'nd' : ''}"><span class="c">${done ? '✓' : nd ? '✕' : ''}</span><span class="grow"><b>${esc(x.t)}</b><br><small class="muted">${st}</small>
      ${why ? `<div class="mmf row" style="margin-top:8px"><input class="inp" data-mmi="why" data-id="${id}" data-k="${x.id}" maxlength="500" value="${esc(f.why[x.id] || '')}" placeholder="Reason why not done (required)">
      <button class="btn dark" data-mm="inot" data-id="${id}" data-k="${x.id}" ${busy('i' + x.id)}>Save</button><button class="btn" data-mm="iclose" data-id="${id}">Cancel</button></div>` : ''}</span>
      <span class="ai-acts">${why ? '' : `<button class="btn ai-m${done ? ' on' : ''}" data-mm="idone" data-id="${id}" data-k="${x.id}" ${done ? 'disabled' : busy('i' + x.id)}>${ic('check')}Done</button><button class="btn ai-m${nd ? ' nd' : ''}" data-mm="iopen" data-id="${id}" data-k="${x.id}" ${busy('i' + x.id)}>${ic('x')}Not done</button>`}
      <button class="ai-ic" data-mm="iedit" data-id="${id}" data-k="${x.id}" title="Change the words" aria-label="Change ${esc(x.t)}">${ic('pen')}</button><button class="ai-ic del" data-mm="irm" data-id="${id}" data-k="${x.id}" title="Take this issue out" aria-label="Take out ${esc(x.t)}">${ic('trash')}</button></span></div>`;
  }).join('');
  const add = `<div class="mmf row ai-add"><input class="inp" id="ai-new-${id}" data-mmi="ienew" data-id="${id}" maxlength="300" value="${esc(f.ienew)}" placeholder="Type a new issue…" aria-label="A new issue"><button class="btn" data-mm="ieadd" data-id="${id}" ${busy('ie')}>${ic('plus')}Add issue</button></div>`;
  return `<div id="ai-iss-${id}">${card("Customer's issues", `<div class="note">Sameer marks these at the bay. The advisor can mark them too, and change them. Marking is optional.</div>
    ${rows || '<div class="empty">No customer issue written yet.</div>'}${add}
    <p class="note">Change the words, add an issue, take one out, or fix a wrong mark. Every change keeps the name and the time. Complete job card works even when an issue is not marked.</p>`,
    '', L.length ? pill(`${n} of ${L.length} marked · optional`, n === L.length ? 'green' : 'yel') : '')}</div>`;
}
function pointsHtml(d, f) {
  const j = d.j, n = d.points.filter(p => p.st !== 'not_checked').length;
  return `${B.bikePic ? B.bikePic(d.points) : ''}<p class="note"><b>${n}</b> of <b>${d.points.length}</b> checked</p><div class="pts">${d.points.map(p => {
    const t = f.pt[p.label], st = t ? t.st : p.st;
    return `<div class="pt ${PT_TONE[p.st] || ''}"><span class="grow"><b>${esc(p.label)}</b>${p.st !== 'not_checked' ? `<small class="tone-${PT_TONE[p.st] || 'gray'}">${esc((PT.find(x => x[0] === p.st) || ['', ''])[1])}${p.date ? ' · ' + esc(p.date) : ''}</small>` : ''}</span>
    <span class="mmf"><select class="sel" data-mmpt="${esc(p.label)}" data-id="${j.id}" aria-label="${esc(p.label)}" ${SAVING ? 'disabled' : ''}>${PT.map(([v, l]) => `<option value="${v}" ${st === v ? 'selected' : ''}>${l}</option>`).join('')}</select></span>
    ${st === 'scheduled' && t ? `<span class="mmf row"><input class="inp" type="date" data-mmi="ptdate" data-id="${j.id}" data-k="${esc(p.label)}" value="${esc(t.date || '')}"><button class="btn pri" data-mm="ptsave" data-id="${j.id}" data-k="${esc(p.label)}" ${busy('pt')}>Save date</button></span>` : ''}</div>`;
  }).join('')}</div>`;
}
// the 3-level check: the strip of the levels, every point with the advisor's answer and each level's mark, the next level's form
function qcHtml(d, f, id) {
  const q = d.qc;
  if (!q.req) return card('3-level check', '<div class="note">No General Service Checklist points on this job card, so the 3-level check is not required. It appears by itself when the advisor ticks General Service points on the job card.</div>');
  const lab = { yes: ['Yes', 'green'], maybe: ['Maybe', 'orange'], not: ['No', 'red'] };
  const steps = `<div class="qcsteps">${[1, 2, 3].map(L => {
    const r = q.recs[L], m = q.meta[L], ok = r && r.st === 'passed', rw = r && r.st === 'rework';
    const cls = ok ? 'passed' : rw ? 'rework' : L === q.next ? 'next' : 'locked';
    const s = ok ? '✓ Passed' : rw ? '✕ Rework needed' : L === q.next ? '● Pending — do now' : `Waiting for Level ${L - 1}`;
    return `<div class="qcs ${cls}${rw && L === q.next ? ' next' : ''}"><span class="n">Level ${L} · ${esc(m.who)}</span><b>${esc(m.when)}</b><span class="s">${s}</span>${r ? `<small>${esc(r.by)} · ${esc(B.when(String(r.at).slice(0, 16)) || r.at)}</small>` : ''}</div>`;
  }).join('')}</div>`;
  const marks = [1, 2, 3].map(L => new Map(((q.recs[L] || {}).items || []).map(x => [x.label, x])));
  const rows = [{ label: 'TEST RIDE TAKEN', ans: '', l3: true }, ...q.adv];
  const table = `<div class="qcwrap"><table class="lines qctab"><thead><tr><th>Check point</th><th>Advisor</th><th>L1 Mechanic</th><th>L2 Manager</th><th>L3 Advisor</th></tr></thead><tbody>${rows.map(p => `<tr class="${p.l3 ? 'ride' : ''}"><td>${esc(p.label)}</td>
    <td>${p.ans ? pill(lab[p.ans][0], lab[p.ans][1]) : '—'}</td>${[1, 2, 3].map(L => { if (p.l3 && L < 3) return '<td class="muted">—</td>'; const x = marks[L - 1].get(p.label); return `<td>${x ? (x.s === 'ok' ? pill('✓ OK', 'green') : `<span title="${esc(x.n)}">${pill('✕ Issue', 'red')}</span>${x.n ? `<br><small class="muted">${esc(x.n)}</small>` : ''}`) : '<span class="muted">·</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
  let body = '';
  if (q.form) {
    const fm = q.form;
    if (!f.qc || f.qc.level !== fm.level) f.qc = { level: fm.level, by: fm.by || '', typed: false, notes: '', ans: {} };
    const s = f.qc;
    if (!s.typed && fm.by) s.by = fm.by;   // the mechanic given after the form was first drawn
    body = `<div class="qcform mmf"><b class="t">${esc(fm.title)}</b><span class="note">${esc(fm.when)} — mark every point. Any issue needs a short note.${fm.level === 3 ? ' <b>Level 3 passes only with the test ride OK.</b>' : ''}</span>
    ${fm.level === 2 ? '<div class="note">Level 2: tick every point OK or Issue by hand.</div>' : `<div><button class="btn" data-mm="qall" data-id="${id}">✓ Mark all OK</button>${fm.level === 3 ? ' <span class="note">(the test ride is ticked on its own)</span>' : ''}</div>`}
    ${fm.points.map(p => { const a = s.ans[p.key] || {}; return `<div class="qcpt ${a.s || ''} ${p.must ? 'must' : ''}"><span class="grow"><b>${esc(p.label)}</b>${p.last !== null && p.last !== undefined ? `<small class="tone-red">Last check: issue — ${esc(p.last)}</small>` : ''}</span>
      <span class="qseg"><button class="${a.s === 'ok' ? 'sel o' : ''}" data-mm="qset" data-id="${id}" data-k="${esc(p.key)}" data-v="ok">✓ OK</button><button class="${a.s === 'issue' ? 'sel i' : ''}" data-mm="qset" data-id="${id}" data-k="${esc(p.key)}" data-v="issue">✕ Issue</button></span>
      ${a.s === 'issue' ? `<input class="inp" data-mmi="qn" data-id="${id}" data-k="${esc(p.key)}" maxlength="300" value="${esc(a.n || '')}" placeholder="What is the issue?">` : ''}</div>`; }).join('')}
    <div class="mm3"><label class="field">${esc(fm.who)} name *<input class="inp" data-mmi="qby" data-id="${id}" maxlength="120" value="${esc(s.by)}"></label>
    <label class="field">Remarks (optional)<input class="inp" data-mmi="qnotes" data-id="${id}" maxlength="1000" value="${esc(s.notes)}"></label></div>
    <div><button class="btn pri" data-mm="qsave" data-id="${id}" ${busy('qc')}>Submit Level ${fm.level} check</button></div></div>`;
  } else if (q.next) body = `<p class="note">Level ${q.next} is done by the <b>${esc(q.meta[q.next].who.toLowerCase())}</b>.</p>`;
  const notes = [1, 2, 3].filter(L => q.recs[L] && q.recs[L].notes).map(L => `<p class="note">Level ${L}: ${esc(q.recs[L].notes)}</p>`).join('');
  return card('3-level check', steps + table + body + notes, 'General Service Checklist', q.next === 0 ? pill('✓ All 3 levels passed', 'green') : pill(`Pending: Level ${q.next}`, 'yel'));
}
// Service complete (Sam 1 Dec): Work done and every customer issue marked (the advisor's button since 8 Dec, wf.js). Sam
// 8 Dec: the bike check (check 2) and the Level 2 check are optional, so they are not lines here (their cards show them)
function scHtml(d) {
  const j = d.j, fl = d.flow, n = d.need;
  if (fl && fl.sc) return card('Service complete', `<div class="mm-ok">✓ Service complete · ${esc(B.when(fl.sc) || '')}${fl.scBy ? ' · ' + esc(fl.scBy) : ''}</div>
    <p class="note">The customer's app now shows Service complete. Next: the advisor completes the job card, then the bill.</p>`, '', pill('Done', 'green'));
  if (!n || (j.ms !== 'o' && j.ms !== 's')) return '';
  // Sam 8 Dec 6:45 PM IST: the advisor marks Service complete (their job card page, wf.js), not the mechanic manager
  const conds = [[n.wd, 'Work done'], [n.marked === n.issues, n.issues ? `Every issue marked (${n.marked} of ${n.issues})` : 'Every issue marked (no issue written)']];
  const ready = conds.every(c => c[0]);
  return card('Service complete', `<div class="scbar"><div class="scc">${conds.map(([ok, t]) => `<span class="${ok ? 'ok' : ''}">${ok ? '✓' : '○'} ${esc(t)}</span>`).join('')}</div></div>
    <p class="note">${ready ? 'Ready for the advisor: the advisor marks Service complete, then completes the job card.' : 'Give Work done and mark every issue; then the advisor marks Service complete.'}</p>`,
    '', ready ? pill('With the advisor', 'yel') : pill('Not yet', 'gray'));
}
B.jcTop = () => {
  if (!B.mmOn()) return null;
  const JC = B.jc(), id = JC.jc.id, d = MD[id];
  if (!d || (d.j && d.j.id !== id)) return { html: isMM() ? `<section class="card"><div class="empty">Reading the mechanic manager's buttons…</div></section>` : '', qc: true, chk: isMM(), qcHtml: '' };
  if (d.err) return { html: `<div class="errbox">${esc(d.err)}</div>`, qc: false, chk: false };
  // the parts login (Prasad): the part push of this job card (parts.js) and (Sam 18 Dec) ↩ Return of a part on its bill
  if (d.pp) {
    const f = form(id), ret = d.parts && d.returns ? retHtml(d, f, id) : '';
    return { html: (d.parts ? ppFind(JC, d, f, id) : '') + card('Parts for this bike', B.ppBox ? B.ppBox(id) : '<div class="empty">Reload the page.</div>', '', B.ppTag ? B.ppTag(id) : '')
      + (ret ? card('Return a part', ret) : ''), qc: true, qcHtml: '', chk: false };
  }
  const f = form(id), qc = qcHtml(d, f, id), mine = !!d.qc.form;
  // the advisors (Sam 11 Dec): the customer's issues with Done / Not done and Edit, then their Level check when it is theirs
  if (!d.mm && d.fa && d.j) return { html: advIssues(d, f, id) + (mine ? qc : ''), qcHtml: mine ? '' : qc, qc: true, chk: true };
  if (!d.mm) return { html: mine ? qc : '', qcHtml: mine ? '' : qc, qc: true, chk: false };
  const nIss = d.issues.filter(x => x.st === 'done' || x.st === 'not_done').length, nAll = d.issues.length;
  const issPill = !nAll ? '' : !issuesOpen(d) ? pill('Opens after Work done', 'gray') : pill(`${nIss} of ${nAll} marked`, nIss === nAll ? 'green' : 'yel');
  return { qc: true, chk: true, qcHtml: '', html: `<div class="grid g2e mm-top">
    ${card('Mechanic and bay', assignHtml(d, f))}
    ${card('Parts', partsHtml(d, f))}
    ${card("Customer's issues", issuesHtml(d, f), '', issPill)}
    ${d.insp && B.inspCard ? card('Bike check · 3 times', B.inspCard(id), '', d.insp.n2 >= d.insp.N ? pill('Check 2 ✓', 'green') : pill(`Check 2: ${d.insp.n2} of ${d.insp.N}`, d.insp.n1 >= d.insp.N ? 'yel' : 'gray'))
      : card('Bike check · 23 points', pointsHtml(d, f))}</div>${qc}${scHtml(d)}` };
};

// ---------------- events -----------------------------------------------------------------------------------------------------------
function addPart(id) { const f = form(id), v = f.partIn.replace(/\s+/g, ' ').trim(); if (!v) return; if (f.parts.length >= 30) { toast('Up to 30 parts in one request.'); return; } f.parts.push(v.slice(0, 200)); f.partIn = ''; R(); const el = document.querySelector('[data-mmi="part"]'); if (el) el.focus(); }
document.addEventListener('click', e => {
  const t = e.target.closest('[data-mm]');
  if (!t) return;
  const a = t.dataset.mm, id = Math.floor(+t.dataset.id || 0), k = t.dataset.k;
  const f = id ? form(id) : null;
  switch (a) {
    case 'older': OPEN[k] = !OPEN[k]; R(); break;
    case 'cam': camOpen(id); break;
    case 'jump': { const el = document.getElementById({ 'New job cards': 'mm-new', Ongoing: 'mm-ong', Paused: 'mm-pau', 'Completed today': 'mm-done' }[k] || ''); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); break; }
    case 'ttab': TT = k; R(); break;
    case 'tacc': send('t' + id, `/mm/tray/${id}/accept`); break;
    case 'tdone': send('t' + id, `/mm/tray/${id}/done`); break;
    case 'madd': {
      if (!MF.name.trim()) { toast('Enter mechanic name'); break; }
      if (MF.phone.trim().length < 8) { toast('Enter valid phone number'); break; }
      send('madd', '/mm/mechanic', { name: MF.name, phone: MF.phone.trim(), address: MF.address }).then(r => { if (r) { MF.name = ''; MF.phone = ''; MF.address = ''; R(); } });
      break;
    }
    case 're': f.re = true; R(); break;
    case 'unre': f.re = false; R(); break;
    case 'assign':
      if (!f.mech) { toast('Select a mechanic.'); break; }
      if (!f.bay) { toast('Select a bay.'); break; }
      if (!f.due) { toast('Set delivery time.'); break; }
      send('assign', `/mm/jc/${id}/assign`, { mechanic: +f.mech, bay: +f.bay, due: f.due }, id).then(r => { if (r) f.re = false; });
      break;
    case 'wd': if (confirm(`Work done for job card #${id}? The live view stops and the mechanic is free. Then mark the customer's issues.`)) send('wd', `/mm/jc/${id}/done`, {}, id); break;
    case 'again': if (confirm(`Start work again on job card #${id}? It goes back to the mechanic. The marks stay.`)) send('again', `/mm/jc/${id}/again`, {}, id); break;
    case 'pause': if (confirm(`Pause job card #${id}? The live stream stops and the mechanic is free when he has no other job card.`)) send('pause', `/mm/jc/${id}/pause`, {}, id); break;
    case 'est':
      if (!/^\d{1,7}(\.\d{1,2})?$/.test(f.est.trim())) { toast('Enter valid amount'); break; }
      send('est', `/mm/jc/${id}/estimate`, { value: f.est.trim() }, id);
      break;
    case 'padd': addPart(id); break;
    case 'pdel': f.parts.splice(+k, 1); R(); break;
    case 'psend': if (f.partIn.trim()) addPart(id); if (!f.parts.length) { toast('Add at least one part'); break; }
      send('psend', `/mm/jc/${id}/parts`, { parts: f.parts }, id).then(r => { if (r) { f.parts = []; R(); } });
      break;
    case 'ret': f.ret = { k, why: '', note: '' }; R(); { const el = document.querySelector('[data-mmi="rwhy"]'); if (el) el.focus(); } break;
    case 'rclose': f.ret = null; R(); break;
    case 'rsend': {
      const r = f.ret; if (!r) break;
      if (!RET_WHY.includes(r.why)) { toast('Pick why the part goes back.'); break; }
      if (r.why === 'Other' && !r.note.trim()) { toast('Write the reason.'); break; }
      send('ret', `/mm/jc/${id}/return`, { item: r.k, why: r.why, note: r.note.trim() }, id).then(x => { if (x) { f.ret = null; R(); } });
      break;
    }
    case 'idone': send('i' + k, `/mm/jc/${id}/issue`, { item: +k, status: 'done', reason: '' }, id, true); break;
    case 'iopen': f.open = +k; R(); { const el = document.querySelector('[data-mmi="why"]'); if (el) el.focus(); } break;
    case 'iclose': f.open = 0; R(); break;
    // Sam 11 Dec: Edit of the customer's issues (the advisors and the mechanic manager)
    case 'iedit': { const x = (MD[id] && MD[id].issues || []).find(y => y.id === +k); if (!x) break; f.ie = +k; f.iet = x.t; f.open = 0; R(); const el = document.querySelector('[data-mmi="ietext"]'); if (el) { el.focus(); el.select(); } break; }
    case 'iecancel': f.ie = 0; f.iet = ''; R(); break;
    case 'iesave': if (!f.iet.trim()) { toast('Write the issue.'); break; }
      send('ie', `/mm/jc/${id}/issue-edit`, { act: 'edit', item: +k, text: f.iet }, id, true).then(r => { if (r) { f.ie = 0; f.iet = ''; R(); } }); break;
    case 'irm': { const x = (MD[id] && MD[id].issues || []).find(y => y.id === +k); if (!x || !confirm(`Take out the issue "${x.t}" from job card #${id}?`)) break;
      send('ie', `/mm/jc/${id}/issue-edit`, { act: 'remove', item: +k }, id, true); break; }
    case 'ieadd': if (!f.ienew.trim()) { toast('Type the new issue first.'); const el = document.getElementById('ai-new-' + id); if (el) el.focus(); break; }
      send('ie', `/mm/jc/${id}/issue-edit`, { act: 'add', text: f.ienew }, id, true).then(r => { if (r) { f.ienew = ''; R(); } }); break;
    case 'inot': if (!(f.why[k] || '').trim()) { toast('Enter reason for not done'); break; }
      send('i' + k, `/mm/jc/${id}/issue`, { item: +k, status: 'not_done', reason: f.why[k] }, id, true).then(r => { if (r) { f.open = 0; R(); } });
      break;
    case 'ptsave': { const p = f.pt[k]; if (!p || !p.date) { toast('Please select a date'); break; }
      send('pt', `/mm/jc/${id}/point`, { label: k, status: 'scheduled', date: p.date }, id).then(r => { if (r) { delete f.pt[k]; R(); } }); break; }
    case 'qset': { const s = f.qc; if (!s) break; s.ans[k] = { ...(s.ans[k] || {}), s: t.dataset.v }; R(); if (t.dataset.v === 'issue') { const el = document.querySelector(`[data-mmi="qn"][data-k="${CSS.escape(k)}"]`); if (el) el.focus(); } break; }
    case 'qall': { const s = f.qc, fm = MD[id] && MD[id].qc.form; if (!s || !fm || fm.level === 2) break; for (const p of fm.points) if (!p.must) s.ans[p.key] = { ...(s.ans[p.key] || {}), s: 'ok' }; R(); break; }
    case 'qsave': {
      const s = f.qc, fm = MD[id] && MD[id].qc.form; if (!s || !fm) break;
      const miss = fm.points.find(p => !['ok', 'issue'].includes((s.ans[p.key] || {}).s));
      if (miss) { toast('Mark every point OK or Issue.'); break; }
      if (fm.points.some(p => s.ans[p.key].s === 'issue' && !String(s.ans[p.key].n || '').trim())) { toast('Write what the issue is.'); break; }
      if (!s.by.trim()) { toast('Enter the name of the person checking.'); break; }
      if (fm.level === 3 && fm.points.some(p => p.must && s.ans[p.key].s !== 'ok') && !confirm('Test ride is NOT marked OK. This will be saved as REWORK, not passed. Continue?')) break;
      const answers = Object.fromEntries(fm.points.map(p => [p.key, { s: s.ans[p.key].s, n: String(s.ans[p.key].n || '').trim() }]));
      send('qc', `/mm/jc/${id}/qc`, { level: fm.level, by: s.by.trim(), notes: s.notes, answers }, id).then(r => { if (r) f.qc = null; });
      break;
    }
  }
});
document.addEventListener('input', e => {
  const t = e.target, k = t.dataset && t.dataset.mmi;
  if (!k) return;
  const id = Math.floor(+t.dataset.id || 0), f = id ? form(id) : null, v = t.value;
  switch (k) {
    case 'mname': MF.name = v; break;
    case 'mphone': MF.phone = v.replace(/\D/g, '').slice(0, 15); if (t.value !== MF.phone) t.value = MF.phone; break;
    case 'maddr': MF.address = v; break;
    case 'mech': f.mech = v; break;
    case 'bay': f.bay = v; break;
    case 'due': f.due = v; break;
    case 'est': f.est = v; break;
    case 'part': f.partIn = v; break;
    case 'why': f.why[t.dataset.k] = v; break;
    case 'ietext': f.iet = v; break;
    case 'ienew': f.ienew = v; break;
    case 'ptdate': if (f.pt[t.dataset.k]) f.pt[t.dataset.k].date = v; break;
    case 'qn': if (f.qc) f.qc.ans[t.dataset.k] = { ...(f.qc.ans[t.dataset.k] || {}), n: v }; break;
    case 'qby': if (f.qc) { f.qc.by = v; f.qc.typed = true; } break;
    case 'qnotes': if (f.qc) f.qc.notes = v; break;
    case 'rwhy': if (f.ret) f.ret.why = v; break;
    case 'rnote': if (f.ret) f.ret.note = v; break;
    case 'ppq': { f.q = v; const el = document.getElementById('ppq-' + id); if (el && MD[id]) el.innerHTML = ppFindRes(B.jc(), MD[id], v); break; }
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset && (t.dataset.mmi === 'mech' || t.dataset.mmi === 'bay')) { const f = form(Math.floor(+t.dataset.id)); f[t.dataset.mmi] = t.value; return; }
  if (t.dataset && t.dataset.mmi === 'rwhy') { const f = form(Math.floor(+t.dataset.id)); if (f.ret) { f.ret.why = t.value; t.blur(); R(); const el = document.querySelector('[data-mmi="rnote"]'); if (el && t.value === 'Other') el.focus(); } return; }
  const label = t.dataset && t.dataset.mmpt;
  if (label === undefined) return;
  const id = Math.floor(+t.dataset.id), f = form(id), v = t.value;
  if (v === 'scheduled') { f.pt[label] = { st: 'scheduled', date: '' }; t.blur(); R(); const el = document.querySelector(`[data-mmi="ptdate"][data-k="${CSS.escape(label)}"]`); if (el) el.focus(); return; }
  delete f.pt[label];
  t.blur();
  send('pt', `/mm/jc/${id}/point`, { label, status: v }, id);
});
document.addEventListener('keydown', e => {
  const t = e.target, k = t.dataset && t.dataset.mmi;
  if (e.key !== 'Enter' || !k) return;
  const id = Math.floor(+t.dataset.id || 0);
  if (k === 'part') { e.preventDefault(); addPart(id); }
  else if (k === 'est') { e.preventDefault(); document.querySelector(`[data-mm="est"][data-id="${id}"]`)?.click(); }
  else if (k === 'why') { e.preventDefault(); document.querySelector(`[data-mm="inot"][data-k="${CSS.escape(t.dataset.k)}"]`)?.click(); }
  else if (k === 'rnote') { e.preventDefault(); document.querySelector(`[data-mm="rsend"][data-id="${id}"]`)?.click(); }
  else if (k === 'ietext') { e.preventDefault(); document.querySelector(`[data-mm="iesave"][data-id="${id}"]`)?.click(); }
  else if (k === 'ienew') { e.preventDefault(); document.querySelector(`[data-mm="ieadd"][data-id="${id}"]`)?.click(); }
});

B.routes.mm = pFloor;
B.routes.trays = pTrays;
B.routes.bays = pBays;
// opened straight at a job card (a reload): live.js asked for it before this file was there
if (B.ui.route === 'jc' && B.jc() && B.jc().jc && B.jc().jc.id === +B.ui.param) B.onJc(+B.ui.param);
})();
