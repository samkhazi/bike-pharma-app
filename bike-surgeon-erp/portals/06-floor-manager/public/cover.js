// Cover access (Sam 6 Dec 2026, Saddam Bhai's ask; Figma "Cover access (6 Dec)" 634:2, Sam's "HAA OKAY" 9:30 IST): Sultan's page
// that gives Prasad's parts push to Rihan and Sameer's mechanic floor to Ravi for one day, only while that person is away per the
// attendance (server/cover.js); the stand-in's line on top of every page (and in the phone menu); the page of a stand-in with no
// cover today. A stand-in's pages change by themselves (within 20 seconds) when a cover is given or ends.
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, ic, pill, toast } = B;
const R = () => { if (B.ui.route !== 'new' && !B.hold()) B.render(); };
const first = s => String(s || '').trim().split(/\s+/)[0] || '';
const t12 = t => { const m = /(\d{1,2}):(\d{2})/.exec(String(t || '')); if (!m) return ''; const h = +m[1]; return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`; };
// 'Today 10:05 AM', 'Yesterday 2:10 PM', '4 Dec, 9:52 AM'
const whenAP = t => { const d = B.when(String(t || '').slice(0, 16), false); return d ? `${d}${/^(Today|Yesterday|Tomorrow)$/.test(d) ? ' ' : ', '}${t12(t)}` : t12(t); };
const ARROW = '<span class="cv-ar" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>';

// ---------------- state ------------------------------------------------------------------------------------------------------------
let CV = null, CVERR = '', CVAT = 0, SEQ = 0;   // GET /api/cover: Sultan's page
let MEX = null, MEAT = 0, N = 0;                // GET /api/cover/me: this login's covers; the covers on (Sultan's menu badge)
let SAVING = '', OLDER = false, DLG = null;
// Sultan (the service manager) and the owners, signed in as themselves (the server says the same)
const mgr = () => { const m = B.me(); return !!m && !m.mech && !m.pp && !m.pick && !m.fu && !m.stand && !m.idle && ['owner', 'service_manager'].includes(m.role); };
B.coverMgr = mgr;
B.coverN = () => N;

const sig = x => JSON.stringify([!!(x && x.idle), ((x && x.cover) || []).map(c => `${c.k}|${c.at}`)]);
async function meLoad() {
  if (!B.ui.authed) return;
  MEAT = Date.now();
  try {
    const d = await B.api('GET', '/cover/me'), m = B.me() || {}, was = JSON.stringify(MEX);
    MEX = d;
    // a cover given or ended: this login's pages change (live.js reads who it is again)
    if (m.stand && sig(d) !== sig(m)) {
      const had = (m.cover || []).map(c => c.k), has = (d.cover || []).map(c => c.k);
      const say = [...(d.cover || []).filter(c => !had.includes(c.k)).map(c => `${c.who}'s ${c.what} is with you today.`),
        ...(m.cover || []).filter(c => !has.includes(c.k)).map(c => `${c.who}'s ${c.what} is not with you any more.`)];
      if (say.length) toast(say.join(' '));
      B.loadMe();
      return;
    }
    if (d.mgr && d.n !== N) { N = d.n; R(); }
    else if (JSON.stringify(d) !== was && B.ui.route === 'idle') R();
  } catch { /* the next try */ }
}
async function load() {
  if (!mgr()) return;
  const seq = ++SEQ;
  CVAT = Date.now();
  try {
    const d = await B.api('GET', '/cover');
    if (seq !== SEQ) return;
    CV = d; CVERR = ''; N = (d.pairs || []).filter(p => p.on).length;
    R();
  } catch (e) { if (seq === SEQ) { CVERR = e.message; R(); } }
}
B.onCover = r => (r === 'idle' ? meLoad() : load());
setInterval(() => {
  if (!B.ui.authed || document.hidden) return;
  const m = B.me();
  if (!m) return;
  if ((m.stand || mgr()) && Date.now() - MEAT >= (m.stand ? 20000 : 30000)) meLoad();
  if (mgr() && B.ui.route === 'cover' && Date.now() - CVAT >= 30000 && !DLG && !SAVING) load();
}, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && B.ui.authed) { const m = B.me(); if (m && (m.stand || mgr())) meLoad(); } });

// ---------------- the stand-in: a line on top of every page, the phone menu, the page with no cover ---------------------------------
const line = c => `<b>${esc(c.who)}'s ${esc(c.what)} is with you today</b><span>Given by ${esc(first(c.by))} at ${esc(t12(c.at))}. Ends at 11:59 PM, or when ${esc(c.who)} marks attendance.</span>`;
B.coverTop = () => { const m = B.me(); return m && m.cover && m.cover.length ? m.cover.map(c => `<div class="cv-top">${line(c)}</div>`).join('') : ''; };
B.coverSide = () => { const m = B.me(); return m && m.cover && m.cover.length ? `<div class="cv-side">${m.cover.map(line).join('')}</div>` : ''; };
B.routes.idle = () => {
  const d = ((MEX && MEX.of) || [])[0], who = (d && d.who) || 'the person';
  const txt = d ? `On a day ${who} is on leave or absent, Sultan gives you ${who}'s ${d.what}. It opens here by itself then.`
    : 'On a day they are needed, Sultan gives you the pages. They open here by themselves then.';
  return `<div class="top"><div><h1>Service floor</h1></div></div><div class="card"><div class="empty cv-idle">${ic('clock', 'i cv-ic')}<b>No pages for you right now</b><span>${esc(txt)}</span></div></div>`;
};

// ---------------- Sultan's page --------------------------------------------------------------------------------------------------
const who1 = (name, chip) => `<div class="cv-who"><span class="avatar">${esc((first(name)[0] || '?').toUpperCase())}</span><span class="cv-wt"><b>${esc(name)}</b>${chip}</span></div>`;
const box = (cls, h, t, title = '') => `<div class="cv-state ${cls}"${title ? ` title="${esc(title)}"` : ''}><b>${esc(h)}</b><span>${esc(t)}</span></div>`;
function pairCard(p) {
  const on = p.on, who = p.who || 'Nobody', now = on ? p.to.find(t => t.on) : null, std = now || p.to[0] || null, n = std ? first(std.name) : 'The stand-in';
  const head = `<div class="cv-h"><div><h2>${esc(p.title)}</h2><small>${esc(p.who ? `${p.who}'s Service floor pages` : 'Nobody has this login yet')}</small></div>${on ? pill('ON', 'green') : pill('OFF', 'gray')}</div>`;
  const fors = p.for.length ? p.for.map(f => who1(f.name, pill(f.att.label, f.att.tone))).join('') : who1('Nobody', pill('No login', 'gray'));
  const tos = p.to.length ? p.to.map(t => who1(t.name, t.on ? pill('Has it now', 'green') : pill('Stand-in', 'gray'))).join('') : who1('No stand-in', pill('Not set', 'gray'));
  const state = on ? box('on', `${first(on.to)} has ${who}'s ${p.short} now`, `Given by ${first(on.by)} at ${t12(on.at)}. Ends by itself at 11:59 PM tonight, or as soon as ${who} marks attendance.`)
    : p.block ? box('', p.block, p.for.length && p.to.length ? `The switch works only while ${who} is on leave, absent, on week off, or has left for the day (from Attendance).` : 'The server update sets the logins and the stand-ins.')
    : !CV.att.ok ? box('warn', 'The attendance could not be read just now', 'You can still give it, on your word. It ends at 11:59 PM tonight.', CV.att.why || '')
    : box('', `${who} is away today`, `${n} can have ${who}'s ${p.short} till 11:59 PM tonight. It ends earlier by itself if ${who} marks attendance.`);
  const gets = std ? `<div class="cv-gets"><h4>What ${esc(first(std.name))} gets</h4><ul>${std.gets.map(g => `<li>${esc(g)}</li>`).join('')}</ul></div>` : '';
  const read = CV.att.ok ? `Attendance read at ${t12(CV.att.at)}` : 'Attendance not read';
  const act = on ? `<button class="btn" data-cv="back" data-k="${esc(p.k)}"${SAVING ? ' disabled' : ''}>Take back now</button><span class="note">${esc(read)}</span>`
    : p.for.length && p.to.length ? p.to.map(t => `<button class="btn pri" data-cv="give" data-k="${esc(p.k)}" data-to="${t.id}"${p.block || SAVING ? ' disabled' : ''}>Give to ${esc(first(t.name))} for today</button>`).join('')
      + `<span class="note">${esc(p.block ? `Opens when ${who} is away` : read)}</span>` : '';
  return `<section class="card cv-card">${head}<div class="cv-pp"><div class="cv-col">${fors}</div>${ARROW}<div class="cv-col">${tos}</div></div>${state}${gets}${act ? `<div class="cv-act">${act}</div>` : ''}</section>`;
}
function logCard() {
  const all = CV.log || [], y = B.ymdOf(B.ms(B.todayYmd()) - 864e5), recent = all.filter(e => String(e.at).slice(0, 10) >= y), rows = OLDER ? all : recent;
  const more = all.length > recent.length;
  const body = rows.length ? `<div class="cv-lh"><span>When</span><span>What</span><span>By</span></div>${rows.map(e => `<div class="cv-lr"><span class="muted">${esc(whenAP(e.at))}</span><span>${esc(e.what)}</span><span class="muted">${esc(e.by)}</span></div>`).join('')}`
    : `<div class="empty">${OLDER ? 'No cover in the last 90 days.' : 'No cover today or yesterday.'}</div>`;
  return `<section class="card cv-log"><div class="card-h"><h2>${OLDER ? 'Last 90 days' : 'Today and yesterday'}</h2><span class="note">${more || OLDER ? `<button class="link" data-cv="older">${OLDER ? 'Only today and yesterday' : `Older (${all.length - recent.length})`}</button> · ` : ''}Kept for 90 days</span></div>${body}</section>`;
}
function foot() {
  const l = CV.pairs.filter(p => p.who && p.to.length).map(p => `${p.who} → ${p.to.map(t => first(t.name)).join(' or ')}`), pp = CV.pairs.find(p => p.k === 'pp');
  if (!l.length) return '<div class="cv-foot">No pairs are set yet: the server update sets them.</div>';
  return `<div class="cv-foot">Only ${l.length === 1 ? 'this pair' : `these ${l.length} pairs`}: ${esc(l.join(' and '))}.${pp && pp.who ? ` Inventory (stock) stays with ${esc(pp.who)}.` : ''} The owners can switch too.</div>`;
}
B.routes.cover = () => {
  const sub = esc("Give a person's Service floor pages to a stand-in for one day, while that person is on leave or absent. Only Sultan and the owners see this page.");
  if (!mgr()) return B.top('Cover access', '') + '<div class="card"><div class="empty">Only Sultan and the owners see this page.</div></div>';
  if (!CV) return B.top('Cover access', sub) + (CVERR ? `<div class="errbox">${esc(CVERR)} The page tries again by itself.</div>` : '<div class="card"><div class="empty">Reading…</div></div>');
  return B.top('Cover access', sub) + (CVERR ? `<div class="errbox">${esc(CVERR)} The page tries again by itself.</div>` : '')
    + `<div class="cv-grid">${CV.pairs.map(pairCard).join('')}</div>${logCard()}${foot()}`;
};

// ---------------- the boxes: give (Figma C2), take back --------------------------------------------------------------------------
function dlgClose() { if (DLG) { DLG.remove(); DLG = null; } }
function dlgOpen(html) {
  dlgClose();
  DLG = document.createElement('div');
  DLG.innerHTML = `<div class="cv-dim" data-cv="x"></div><div class="cv-dlg" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(DLG);
  const b = DLG.querySelector('.cv-btns .btn:last-child');
  if (b) b.focus();
}
function giveAsk(k, id) {
  const p = CV && CV.pairs.find(x => x.k === k), t = p && p.to.find(x => x.id === id);
  if (!p || !t) return;
  const n = first(t.name), who = p.who;
  dlgOpen(`<h3>Give ${esc(who)}'s pages to ${esc(n)}?</h3>
 <div class="cv-pp"><div class="cv-col">${p.for.map(f => who1(f.name, pill(f.att.label, f.att.tone))).join('')}</div>${ARROW}<div class="cv-col">${who1(t.name, '<span class="pill cv-yel">Gets it now</span>')}</div></div>
 <p>${esc(`${n} gets the ${p.pages} till 11:59 PM tonight. It ends earlier by itself if ${who} marks attendance. You can take it back any time.`)}</p>
 <div class="cv-btns"><button class="btn" data-cv="x">Cancel</button><button class="btn pri" data-cv="giveok" data-k="${esc(k)}" data-to="${id}">Give to ${esc(n)}</button></div>`);
}
function backAsk(k) {
  const p = CV && CV.pairs.find(x => x.k === k);
  if (!p || !p.on) return;
  const n = first(p.on.to);
  dlgOpen(`<h3>Take back ${esc(p.who)}'s ${esc(p.short)} from ${esc(n)}?</h3>
 <p>${esc(`${n} no longer has the ${p.pages}; ${n}'s own pages stay. You can give it again today while ${p.who} is away.`)}</p>
 <div class="cv-btns"><button class="btn" data-cv="x">Cancel</button><button class="btn dark" data-cv="backok" data-k="${esc(k)}">Take back</button></div>`);
}
async function act(kind, k, body) {
  if (SAVING) return;
  SAVING = kind;
  if (DLG) DLG.querySelectorAll('button').forEach(b => { b.disabled = true; });
  try { const r = await B.api('POST', `/cover/${encodeURIComponent(k)}/${kind}`, body); toast([r.msg, r.warn].filter(Boolean).join(' ')); }
  catch (e) { toast(e.message); }
  finally { dlgClose(); SAVING = ''; await load(); meLoad(); }
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-cv]');
  if (!t || t.disabled) return;
  switch (t.dataset.cv) {
    case 'x': dlgClose(); break;
    case 'give': giveAsk(t.dataset.k, +t.dataset.to); break;
    case 'giveok': act('give', t.dataset.k, { to: +t.dataset.to }); break;
    case 'back': backAsk(t.dataset.k); break;
    case 'backok': act('back', t.dataset.k); break;
    case 'older': OLDER = !OLDER; R(); break;
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && DLG && !SAVING) dlgClose(); });
// opened straight on one of these pages (a reload): live.js drew it before this file was there
if (B.ui.authed && (B.ui.route === 'cover' || B.ui.route === 'idle')) { B.onCover(B.ui.route); R(); }
})();
