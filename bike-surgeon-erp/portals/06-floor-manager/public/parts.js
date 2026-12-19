// The part push of the Service floor (Sam, 1 Dec 2026: "पार्ट पुश खाली प्रसाद करेगा ... जब भी कोई पार्ट सर्च करूँगा तो उसी गाड़ी
// का मेरे को पार्ट दिखाएगा ... डबल डबल डुप्लीकेट नहीं होना है"): the parts of the job card's own vehicle from the front door's part
// list (front-door/server/vparts.js: Bike Pharma's catalogue of that model with Bike Surgeon's stock, one row per part number),
// picked and pushed as a parts request (server/mech.js parts); a part that is not in the list is typed. On a job card for the
// parts login (Prasad), the mechanic manager and the owner; the parts login also has its own page, Parts push: the open job
// cards to push parts to.
// Find Part (Sam 1 Dec 21:26 IST: "मेरे को ये सारी चीज़ें चाहिए ... प्रसाद के अंदर"; 23:18 IST: Bike Surgeon's own, fast, no Bike
// Pharma page or loading): the box's Find Part button opens the front door's own Find Part over the page (/__gate/fp?jc=<id>,
// front-door/server/findpart.js) on the job card's bike: its book, its sections with their diagrams, a section's parts with our
// stock and MRP. Add there puts the part straight into this box's list to push.
// Sam 2 Dec 12:40 IST (the parts request flow; Figma "Parts request flow (2 Dec)" 514:7, OK 13:36 IST): no stock list, search or
// typed part in the box any more. Find Part is the only way to pick a part (its Our stock tab: oil, consumables, Suzuki, and a part
// typed when it is in no list); the box shows the picked parts with their Ref and stock, then Push: the request goes to the counter
// of the bike's brand (every counter and Saniya see it; that counter's 15 minutes start at the push). The same box for Prasad and
// Sameer.
// Sam 10 Dec 11:33 IST (Figma "Parts on the invoice (10 Dec)" P1 646:5): a part can be typed in the box again (its name and how many,
// + Add): it goes in the picked list as Typed and is pushed with the rest, as the old system's typed parts were.
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, ic, pill, toast } = B;
const R = () => B.render();
const isPP = () => { const m = B.me(); return !!m && m.pp === true; };
const pk = s => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const line = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

// ---------------- the counter that gets the push --------------------------------------------------------------------------------
// the bike's brand from the job card's make, else its model, as the admin's server reads it (billwrite.js dosBrand, PRF_CTR)
const BRANDS = ['Hero', 'Honda', 'Bajaj', 'TVS', 'Suzuki', 'Royal Enfield', 'Yamaha', 'KTM'];
const CTRS = [[1, 'Hero/Honda', ['Hero', 'Honda']], [2, 'Bajaj/TVS', ['Bajaj', 'TVS']], [3, 'Suzuki/RE', ['Suzuki', 'Royal Enfield']], [4, 'Yamaha/KTM', ['Yamaha', 'KTM']]];
// the 8 brand logos (Sam 4 Dec, the same files as the admin panel's counters): public/brand-*.png
const LOGO = { Hero: 'brand-hero.png', Honda: 'brand-honda.png', Bajaj: 'brand-bajaj.png', TVS: 'brand-tvs.png', Suzuki: 'brand-suzuki.png', 'Royal Enfield': 'brand-re.png', Yamaha: 'brand-yamaha.png', KTM: 'brand-ktm.png' };
const logo = (b, cls) => (LOGO[b] ? `<img class="${cls}" src="${LOGO[b]}" alt="${esc(b)}" title="${esc(b)}">` : '');
B.brandLogo = logo;
function brandOf(...txt) {
  for (const t of txt) {
    const s = String(t == null ? '' : t).toLowerCase().replace(/[^a-z]/g, '');
    if (!s) continue;
    const b = BRANDS.find(x => s.startsWith(x.toLowerCase().replace(/[^a-z]/g, '')));
    if (b) return b;
    if (s === 're' || s.startsWith('enfield')) return 'Royal Enfield';
    if (s.startsWith('husqvarna')) return 'KTM';
  }
  return '';
}
const jcInfo = id => { try { const J = B.jc && B.jc(); return J && J.jc && J.jc.id === id ? J.jc : null; } catch { return null; } };
function ctrOf(id) {
  const j = jcInfo(id), b = j ? brandOf(j.mk, j.mo) : '', c = CTRS.find(x => x[2].includes(b));
  return { b, n: c ? c[0] : 0, lab: c ? c[1] : '' };
}
// the card's pill: "Bajaj · goes to Counter 2"
B.ppTag = id => { const c = ctrOf(id); return c.n ? `<span class="pp-tag">${logo(c.b, 'pp-lg')}${pill(`${c.b} · goes to Counter ${c.n}`, 'gray')}</span>` : pill('No brand · every counter', 'orange'); };

// ---------------- one job card's part push ------------------------------------------------------------------------------------
const S = {};   // job card -> { cart: [{ k, n, pn, q, ref, sec, st, rack, src: dg | ours | typed }], sending: '' | inv | chk, tn, tq }
const st = id => S[id] || (S[id] = { cart: [], sending: '', tn: '', tq: 1 });
const stockPill = c => (c.src !== 'typed' && typeof c.st === 'number' ? (c.st > 0 ? pill(`In stock ${c.st}`, 'green') : pill('Out of stock', 'red')) : pill('Not in inventory', 'gray'));
function rowHtml(id, c, i) {
  const tag = c.ref ? `Ref ${c.ref}` : c.src === 'ours' ? 'Our stock' : c.src === 'typed' ? 'Typed' : 'No Ref';
  const sub = c.src === 'typed' ? (c.sec ? esc(c.sec) + ': not in our stock' : "From Saniya's list: in no catalogue")
    : [c.pn ? `<span class="mono">${esc(c.pn)}</span>` : '', esc(c.sec), c.rack ? 'rack ' + esc(c.rack) : ''].filter(Boolean).join(' · ');
  return `<div class="pp-pk${c.src === 'typed' ? ' typ' : ''}"><span class="pp-ref${c.ref ? '' : ' no'}${c.src === 'typed' ? ' typ' : ''}">${esc(tag)}</span><span class="grow"><b>${esc(c.n)}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</span>
    <span class="pp-pks2">${stockPill(c)}<span class="pp-qty"><button data-pp="qm" data-id="${id}" data-i="${i}" aria-label="One less">−</button><b>${c.q}</b><button data-pp="qp" data-id="${id}" data-i="${i}" aria-label="One more">+</button></span>
    <button class="pp-rm" data-pp="del" data-id="${id}" data-i="${i}">Remove</button></span></div>`;
}
// Saniya's list (server/mech.js /api/mm/pp-items, read again after a minute)
const PPI = { items: null, at: 0, busy: false, err: false };
async function ppLoad() {
  if (PPI.busy) return;
  PPI.busy = true;
  const was = JSON.stringify(PPI.items);
  try { const r = await B.api('GET', '/mm/pp-items'); PPI.items = Array.isArray(r.items) ? r.items.map(x => line(x, 60)).filter(Boolean) : []; PPI.err = false; }
  catch { PPI.err = !PPI.items; }
  PPI.at = Date.now(); PPI.busy = false;
  if (JSON.stringify(PPI.items) !== was && !B.hold()) R();
}
// the box: Find Part, the parts picked there, the push
function box(id) {
  const s = st(id), c = ctrOf(id), n = s.cart.length;
  const tile = `<button class="pp-fpt" data-pp="fp" data-id="${id}"><span class="pp-fpi">${ic('search')}</span><span class="grow"><b>Find Part</b><small>The full catalogue opens on this bike. Tap a number or a row, Add, then Push.</small></span><b class="go">Open ›</b></button>`;
  // Sam 10 Dec: a part not in Find Part goes in the list as Typed. Sam 19 Dec 2026 1:44 PM IST ("मैन्युअली ... टाइप करने का, वो
  // ऑप्शन ड्रॉप डाउन में बनाना है ... सानिया न्यू कैटेगरी क्रिएट कर सकती है"): it is picked from Saniya's list (Oil, Cotton waste...:
  // the admin panel's Parts requests > Prasad's list), not typed
  const L = PPI.items, opts = (L || []).map(x => `<option value="${esc(x)}"${x === s.tn ? ' selected' : ''}>${esc(x)}</option>`).join('');
  const sel = L && L.length ? `<select class="inp" id="pp-tn-${id}" data-ppi="tn" data-id="${id}" aria-label="Part from Saniya's list"><option value="">Pick from the list…</option>${opts}</select>`
    : `<span class="inp pp-tnone">${L ? 'The list is empty: Saniya adds the names' : PPI.err ? 'The list could not be read' : 'Reading the list…'}</span>`;
  const typ = `<div class="pp-typ"><div class="pp-typh"><b>Not in Find Part? Pick it from the list</b>${pill("Saniya's list", 'yel')}</div>
    <div class="pp-typf">${sel}
    <span class="pp-qty"><button data-pp="tqm" data-id="${id}" aria-label="One less">−</button><b>${s.tq}</b><button data-pp="tqp" data-id="${id}" aria-label="One more">+</button></span>
    <button class="btn pp-tadd" data-pp="tadd" data-id="${id}"${L && L.length ? '' : ' disabled'}>${ic('plus')}Add</button></div>
    <small>Oil, cotton waste and the like: pick the name and how many, then Add. Saniya keeps this list (Parts requests › Prasad's list) and puts the real part on the invoice.</small></div>`;
  if (!L || Date.now() - PPI.at > 60000) ppLoad();
  const head = `<div class="pp-ph"><b>Picked · ${n} part${n === 1 ? '' : 's'}</b><small class="muted">Added in Find Part or typed</small></div>`;
  const list = n ? `<div class="pp-pks">${s.cart.map((x, i) => rowHtml(id, x, i)).join('')}</div>` : '<div class="pp-none">Nothing picked yet: open Find Part and Add the parts, or pick one from the list above.</div>';
  const to = c.n ? `Goes to Counter ${c.n} · ${c.lab}` : 'Goes to every counter';
  const why = c.n ? `Every counter and Saniya see it. Only Counter ${c.n} attends. Their 15 min starts when you push.`
    : 'The job card has no brand the counters know: every counter and Saniya see it, and any counter can attend. The 15 min starts when you push.';
  const bar = `<div class="pp-bar">${c.n ? `<span class="pp-ctrlg">${CTRS[c.n - 1][2].map(b => logo(b, b === c.b ? 'on' : '')).join('')}</span>` : ''}<span class="grow"><b>${esc(to)}</b><small>${esc(why)}</small></span>${pushBtns(id, 'send', 'sendchk')}</div>`;
  // Sam 4 Dec (inventory points, 4): two choices: For invoice (as always) or For checking (the part goes out and must come back)
  const note = '<p class="pp-two"><b>For invoice:</b> as always, the part goes on the job card\'s invoice. <b>For checking:</b> the mechanic only tries it; it must come back to the counter and nothing goes on the invoice (if it fits, Saniya puts it on: Use on this job card).</p>';
  return `<div class="pp">${tile}${typ}${head}${list}${bar}${note}</div>`;
}
B.ppBox = box;
// the two pushes: For invoice and For checking
function pushBtns(id, inv, chk) {
  const s = st(id), n = s.cart.length, dis = n && !s.sending ? '' : 'disabled';
  return `<span class="pp-push2"><button class="btn pri" data-pp="${inv}" data-id="${id}" ${dis}>${ic('box')}${s.sending === 'inv' ? 'Pushing…' : `Push ${n ? n + ' ' : ''}part${n === 1 ? '' : 's'} · For invoice`}</button>`
    + `<button class="btn pp-chkb" data-pp="${chk}" data-id="${id}" ${dis}>${ic('search')}${s.sending === 'chk' ? 'Pushing…' : 'For checking'}</button></span>`;
}

// ---------------- Find Part (the bike's sections and diagrams, and Our stock) over the page ---------------------------------------
const FP = { el: null, frame: null, jc: 0, src: '', last: '' };
// the keys of the picked parts (Find Part shows their Add as Added): the part number, else N + the name
const keyOf = c => (c.pn ? pk(c.pn) : 'N' + pk(c.n));
function fpHead() {
  if (!FP.el) return;
  const id = FP.jc, s = st(id), n = s.cart.length, j = jcInfo(id), plate = j ? j.p : '';
  FP.el.querySelector('.pp-fp-h').innerHTML = `<span class="grow"><b>Find Part · job card #${id}${plate ? ` · <span class="mono">${esc(String(plate).toUpperCase())}</span>` : ''}</b>
    <small>${FP.last ? `${ic('check')} ${esc(FP.last)} added · ` : ''}${n ? `${n} part${n === 1 ? '' : 's'} ready to push` : 'Open a section, then Add'}</small></span>
    <span class="pp-fp-a"><button class="btn" data-pp="fpclose" data-id="${id}">Back to job card</button>
    ${pushBtns(id, 'fppush', 'fppushchk')}</span>`;
}
// the parts already picked: their buttons in Find Part show "Added"
function fpHave() {
  if (!FP.frame || !FP.frame.contentWindow) return;
  try { FP.frame.contentWindow.postMessage({ bsJcHave: st(FP.jc).cart.map(keyOf) }, location.origin); } catch { /* the frame is gone */ }
}
async function fpOpen(id) {
  if (!FP.el) {
    FP.el = document.createElement('div'); FP.el.className = 'pp-fp'; FP.el.hidden = true;
    FP.el.setAttribute('role', 'dialog'); FP.el.setAttribute('aria-label', 'Find Part');
    FP.el.innerHTML = '<div class="pp-fp-h"></div><div class="pp-fp-b"></div>';
    document.body.appendChild(FP.el);
  }
  if (FP.jc !== id || !FP.src) {
    FP.jc = id; FP.last = ''; FP.src = ''; FP.frame = null;
    FP.el.querySelector('.pp-fp-b').innerHTML = '<div class="empty">Opening Find Part…</div>';
  }
  FP.el.hidden = false; document.documentElement.classList.add('pp-fp-on'); fpHead();
  if (FP.src) { fpHave(); return; }   // still open for this job card
  FP.src = `/__gate/fp?jc=${id}`;
  const f = document.createElement('iframe');
  f.title = 'Find Part'; f.src = FP.src; f.addEventListener('load', fpHave);
  const b = FP.el.querySelector('.pp-fp-b'); b.innerHTML = ''; b.appendChild(f); FP.frame = f;
}
function fpClose() { if (FP.el) FP.el.hidden = true; document.documentElement.classList.remove('pp-fp-on'); R(); }
// a part from Find Part (a diagram's row, an item of our stock, or a part typed there): into this job card's list (once; up to 30)
window.addEventListener('message', e => {
  if (!FP.frame || e.source !== FP.frame.contentWindow || e.origin !== location.origin || !e.data || typeof e.data.bsJcAdd !== 'object' || !e.data.bsJcAdd) return;
  const x = e.data.bsJcAdd, typed = x.src === 'typed', pn0 = typed ? '' : line(x.pn, 40), pn = pk(pn0).length >= 3 ? pn0 : '', n = line(x.n, 200) || pn;
  if (!n || !FP.jc) return;
  const s = st(FP.jc), c = { n, pn, q: 1, ref: line(x.ref, 12), sec: line(x.sec, 60), st: typeof x.st === 'number' && isFinite(x.st) ? Math.trunc(x.st) : null,
    rack: line(x.rack, 20), src: typed ? 'typed' : x.src === 'ours' ? 'ours' : 'dg' }, k = keyOf(c);
  if (k.length < 3) return;
  if (!s.cart.some(y => keyOf(y) === k)) {
    if (s.cart.length >= 30) { toast('Up to 30 parts in one push.'); fpHave(); return; }
    s.cart.push(c);
  }
  FP.last = n; fpHead(); fpHave(); R();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && FP.el && !FP.el.hidden) fpClose(); });

// ---------------- the parts login's page: the open job cards ---------------------------------------------------------------------
let PQ = '';
const TAB = { o: ['Ongoing', 'orange'], p: ['New', 'yel'] };
function prPill(c) {
  if (!c.pr) return '';
  if (c.pr.wait) return pill('Parts asked · waiting', 'orange');
  return pill(`Parts ${String(c.pr.st || 'asked').replace(/_/g, ' ')}`, 'gray');
}
function pParts() {
  const D = B.data();
  if (!D) return B.waiting('Parts push');
  const q = PQ.trim().toLowerCase();
  const open = D.cards.filter(c => c.tab === 'o' || c.tab === 'p').sort((a, b) => (a.tab === b.tab ? b.id - a.id : a.tab === 'o' ? -1 : 1));
  const list = q ? open.filter(c => [c.p, c.mk, c.mo, c.mech, c.bay, '#' + c.id, String(c.id)].some(x => String(x || '').toLowerCase().includes(q))) : open;
  const rows = list.slice(0, 150).map(c => { const [t, tone] = TAB[c.tab] || ['', 'gray'];
    return `<a class="pp-jc" href="#jc-${c.id}"><span><b class="mono">${esc(c.p || '—')}</b><small class="muted">#${c.id} · ${esc([c.mk, c.mo].filter(Boolean).join(' ') || 'No model')}</small></span>
    <span><span class="t">${esc(c.mech || 'No mechanic')}</span><small class="muted">${esc(c.bay || 'No bay')}</small></span>
    <span class="pp-tags">${pill(t, tone)}${prPill(c)}</span><span class="go">Push parts ›</span></a>`; }).join('');
  return B.top('Parts push', `<b>${open.filter(c => c.tab === 'o').length}</b> ongoing · <b>${open.filter(c => c.tab === 'p').length}</b> new · open a job card, search the part of its bike and push it to the parts desk`)
    + `<section class="card"><div class="mmf pp-q"><span class="pp-ico">${ic('search')}</span><input class="inp" id="pp-find" data-ppi="find" value="${esc(PQ)}" placeholder="Vehicle number, job card, model or mechanic" autocomplete="off"></div>
    ${rows ? `<div class="pp-jcs">${rows}</div>` : `<div class="empty">${q ? 'No open job card matches.' : 'No open job card now.'}</div>`}${list.length > 150 ? '<p class="note">The newest 150 are shown: search to find an older one.</p>' : ''}</section>`;
}
B.routes.parts = pParts;

// ---------------- events ------------------------------------------------------------------------------------------------------
// typing in the box: nothing is drawn again under the fingers (the page reads its job card every few seconds)
const before = B.hold;
B.hold = () => !!(before && before()) || (() => { const a = document.activeElement; return !!(a && a.closest && a.closest('.pp-typ') && (a.tagName === 'INPUT' || a.tagName === 'SELECT')); })();
// Sam 10 Dec: the typed part into the list (once; up to 30), the box ready for the next one
function addTyped(id) {
  const s = st(id), el = document.getElementById('pp-tn-' + id), n = line(el && el.tagName === 'SELECT' ? el.value : s.tn, 120);
  const again = () => { const f = document.getElementById('pp-tn-' + id); if (f) f.focus(); };
  if (pk(n).length < 2 || !(PPI.items || []).includes(n)) { toast('Pick the part from the list first.'); again(); return; }
  const c = { n, pn: '', q: Math.min(Math.max(Math.floor(s.tq) || 1, 1), 99), ref: '', sec: '', st: null, rack: '', src: 'typed' }, k = keyOf(c);
  if (s.cart.some(y => keyOf(y) === k)) { toast(`${n} is already in the list.`); again(); return; }
  if (s.cart.length >= 30) { toast('Up to 30 parts in one push.'); return; }
  s.cart.push(c); s.tn = ''; s.tq = 1;
  R(); if (FP.jc === id) { fpHead(); fpHave(); }
  again();
}
async function push(id, chk) {
  const s = st(id);
  if (!s.cart.length || s.sending) return;
  const n = s.cart.length;
  if (chk && !confirm(`Push ${n === 1 ? s.cart[0].n : n + ' parts'} For checking? The mechanic only tries ${n === 1 ? 'it' : 'them'}: ${n === 1 ? 'it comes' : 'they come'} back to the counter, nothing goes on the invoice.`)) return;
  s.sending = chk ? 'chk' : 'inv'; R(); if (FP.jc === id) fpHead();
  try {
    const r = await B.api('POST', `/mm/jc/${id}/parts`, { parts: s.cart.map(c => ({ n: c.n, pn: c.pn, q: c.q })), purpose: chk ? 'check' : 'invoice' });
    toast([r.msg || 'Parts request pushed.', r.warn].filter(Boolean).join(' ')); s.cart = [];
    B.poll(); if (B.loadJc) setTimeout(() => B.loadJc(), 600); if (B.onJc) setTimeout(() => B.onJc(id), 600);
  } catch (e) { toast(e.message); }
  finally { s.sending = ''; R(); if (FP.jc === id) { fpHead(); fpHave(); } }
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-pp]');
  if (!t) return;
  const a = t.dataset.pp, id = Math.floor(+t.dataset.id || 0); if (!id) return;
  const s = st(id);
  switch (a) {
    case 'qm': { const c = s.cart[+t.dataset.i]; if (c && c.q > 1) { c.q--; R(); } break; }
    case 'qp': { const c = s.cart[+t.dataset.i]; if (c && c.q < 99) { c.q++; R(); } break; }
    case 'del': s.cart.splice(+t.dataset.i, 1); R(); if (FP.jc === id) { fpHead(); fpHave(); } break;
    case 'send': push(id); break;
    case 'sendchk': push(id, true); break;
    case 'fp': fpOpen(id); break;
    case 'fpclose': fpClose(); break;
    case 'fppush': if (s.cart.length && !s.sending) push(id).then(() => { if (!s.cart.length) fpClose(); }); break;
    case 'fppushchk': if (s.cart.length && !s.sending) push(id, true).then(() => { if (!s.cart.length) fpClose(); }); break;
    case 'tqm': if (s.tq > 1) { s.tq--; R(); } break;
    case 'tqp': if (s.tq < 99) { s.tq++; R(); } break;
    case 'tadd': addTyped(id); break;
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset && t.dataset.ppi === 'find') { PQ = t.value.slice(0, 40); R(); }
  if (t.dataset && t.dataset.ppi === 'tn') { const id = Math.floor(+t.dataset.id || 0); if (id) st(id).tn = t.value.slice(0, 120); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset && t.dataset.ppi === 'tn') { const id = Math.floor(+t.dataset.id || 0); if (id) st(id).tn = t.value.slice(0, 120); }
});
document.addEventListener('keydown', e => {
  const t = e.target;
  if (e.key === 'Enter' && t.dataset && t.dataset.ppi === 'tn') { e.preventDefault(); const id = Math.floor(+t.dataset.id || 0); if (id) addTyped(id); }
});
// opened straight on the parts login's page (a reload): live.js drew it before this file was there
if (isPP() || B.ui.route === 'parts') R();
})();
