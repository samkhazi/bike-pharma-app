// The part push of the Service floor (Sam, 1 Dec 2026: "पार्ट पुश खाली प्रसाद करेगा ... जब भी कोई पार्ट सर्च करूँगा तो उसी गाड़ी
// का मेरे को पार्ट दिखाएगा ... डबल डबल डुप्लीकेट नहीं होना है"): the parts of the job card's own vehicle from the front door's part
// list (front-door/server/vparts.js: Bike Pharma's catalogue of that model with Bike Surgeon's stock, one row per part number),
// picked and pushed as a parts request (server/mech.js parts); a part that is not in the list is typed. On a job card for the
// parts login (Prasad), the mechanic manager and the owner; the parts login also has its own page, Parts push: the open job
// cards to push parts to.
// Find Part (Sam 1 Dec 21:26 IST, his recording of Bike Pharma's Find Part: "मेरे को ये सारी चीज़ें चाहिए ... प्रसाद के अंदर"): the
// box's Find Part button opens Bike Pharma's own Find Part over the page (the front door's sealed page, its ticket from
// /__gate/cat-open) on the job card's vehicle number: the bike from its RC, its sections with the diagrams, a diagram's parts.
// Each part there has "Add to job card #N" (front-door/server/catalogue.js pushMode): it comes into this box's list to push.
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, ic, pill, inr, toast, card } = B;
const R = () => B.render();
const isPP = () => { const m = B.me(); return !!m && m.pp === true; };

// ---------------- one job card's part push ------------------------------------------------------------------------------------
const S = {};   // job card -> { q, d: the answer, busy, err, seq, cart, typed, pick: brand being picked, mf: model filter, models }
const st = id => S[id] || (S[id] = { q: '', d: null, busy: false, err: '', seq: 0, cart: [], typed: '', change: false, vb: '', mf: '', models: null, sending: false });
async function gate(method, url, body) {
  const r = await fetch('/__gate/api/vparts' + url, { method, credentials: 'same-origin', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let d = {}; try { d = await r.json(); } catch { /* not JSON */ }
  if (!r.ok) throw new Error(d.error || (r.status === 404 ? 'The part list opens only inside the ERP menu.' : 'Something went wrong. Try again.'));
  return d;
}
async function load(id) {
  const s = st(id), seq = ++s.seq;
  s.busy = true;
  try { const d = await gate('GET', `?jc=${id}&q=${encodeURIComponent(s.q.trim())}`); if (seq === s.seq) { s.d = d; s.err = ''; } }
  catch (e) { if (seq === s.seq) s.err = e.message; }
  finally { if (seq === s.seq) { s.busy = false; R(); } }
}
async function pickModel(id, vb, vm) {
  const s = st(id);
  try { s.busy = true; R(); s.d = await gate('POST', '/pick', { jc: id, vb, vm }); s.change = false; s.vb = ''; s.mf = ''; s.q = ''; s.err = ''; }
  catch (e) { toast(e.message); }
  finally { s.busy = false; R(); }
}
async function brandModels(id, vb) {
  const s = st(id); s.vb = vb; s.mf = ''; s.models = null; R();
  try { const d = await gate('GET', `/models?vb=${encodeURIComponent(vb)}`); if (s.vb === vb) { s.models = d.models; R(); } }
  catch (e) { toast(e.message); }
}
const stockPill = p => p.st === null || p.st === undefined ? pill('Not in our stock', 'gray') : p.st > 0 ? pill(`In stock ${p.st}${p.rack ? ' · ' + p.rack : ''}`, 'green') : pill('Out of stock', 'orange');
function bikeLine(id, s, d) {
  const b = d.bike, src = d.src || {};
  const how = b.how === 'picked' ? `picked${b.who ? ' by ' + b.who : ''}` : b.how === 'RC' ? 'from the RC (VR Garage)' : 'from the job card';
  return `<div class="pp-bike">${ic('bike')}<span class="grow"><b>${esc(b.brand)} ${esc(b.vm)}</b><small>${esc(how)}${b.year ? ` · RC year ${b.year}` : ''}${src.make || src.model ? ` · job card: ${esc([src.make, src.model].filter(Boolean).join(' '))}` : ''}</small></span>
  <button class="btn" data-pp="change" data-id="${id}">Change</button></div>`;
}
// which bike: the models that match, else every brand and its models
function pickHtml(id, s, d) {
  const p = (d && d.pick) || { cands: [], brands: [] }, src = (d && d.src) || {};
  const said = [src.make || src.model ? `the job card says <b>${esc([src.make, src.model].filter(Boolean).join(' '))}</b>` : '', src.rc && (src.rc.maker || src.rc.model) ? `the RC says <b>${esc([src.rc.maker, src.rc.model].filter(Boolean).join(' '))}</b>${src.rc.year ? ' ' + src.rc.year : ''}` : ''].filter(Boolean).join(', ');
  const brands = p.brands && p.brands.length ? p.brands : (d && d.brands) || [];
  const vb = s.vb || '', mf = s.mf.trim().toLowerCase();
  const list = vb && s.models ? s.models.filter(m => !mf || m.toLowerCase().includes(mf)) : [];
  return `<div class="pp-pick mmf"><b>Which bike is this?</b>${said ? `<span class="note">${said}.</span>` : ''}${p.other ? '<span class="note">This maker is not in Bike Pharma\'s catalogue: type the part below.</span>' : ''}
  ${p.cands && p.cands.length ? `<div class="tags">${p.cands.map(c => `<button class="btn" data-pp="pickm" data-id="${id}" data-vb="${esc(c.vb)}" data-vm="${esc(c.vm)}">${esc(c.brand)} ${esc(c.vm)}</button>`).join('')}</div>` : ''}
  <span class="note">${p.cands && p.cands.length ? 'Or pick the brand and the model:' : 'Pick the brand and the model:'}</span>
  <div class="tags">${brands.map(b => `<button class="chip ${vb === b.vb ? 'on' : ''}" data-pp="brand" data-id="${id}" data-vb="${esc(b.vb)}">${esc(b.brand)}</button>`).join('')}</div>
  ${vb ? `<input class="inp" id="pp-mf-${id}" data-ppi="mf" data-id="${id}" value="${esc(s.mf)}" placeholder="Type the model" autocomplete="off">
  <div class="tags">${s.models ? list.slice(0, 60).map(m => `<button class="btn" data-pp="pickm" data-id="${id}" data-vb="${esc(vb)}" data-vm="${esc(m)}">${esc(m)}</button>`).join('') || '<span class="note">No model matches.</span>' : '<span class="note">Reading the models…</span>'}</div>` : ''}
  ${s.change && d && d.bike ? `<div class="row"><button class="btn" data-pp="unchange" data-id="${id}">Cancel</button>${d.bike.how === 'picked' ? ` <button class="btn" data-pp="auto" data-id="${id}">Find it from the job card again</button>` : ''}</div>` : ''}</div>`;
}
function rowHtml(id, s, p) {
  const inCart = s.cart.some(c => c.k === p.k);
  const yrs = p.yrs ? (p.fit === false ? `<small class="tone-orange">for ${esc(p.yrs)}, not the RC year</small>` : `<small class="muted">${esc(p.yrs)}</small>`) : '';
  return `<div class="pp-row ${p.fit === false ? 'off' : ''}"><span class="grow"><b>${esc(p.n)}</b><small class="muted"><span class="mono">${esc(p.pn || '—')}</span>${p.sec ? ' · ' + esc(p.sec) : ''}${p.src === 'bs' ? ' · our item' : ''}</small>${yrs}</span>
  <span class="pp-side">${stockPill(p)}${p.mrp ? `<small class="muted">MRP ${inr(p.mrp)}</small>` : ''}</span>
  ${inCart ? '<button class="btn" disabled>✓ Added</button>' : `<button class="btn pri" data-pp="add" data-id="${id}" data-k="${esc(p.k)}">${ic('plus')}Add</button>`}</div>`;
}
// the box: the bike, the search, the parts, the typed part, the parts to push
function box(id) {
  const s = st(id), d = s.d;
  if (!d && !s.err && !s.busy) setTimeout(() => load(id), 0);
  let top = '';
  if (s.err && !d) top = `<div class="errbox">${esc(s.err)} <button class="btn" data-pp="retry" data-id="${id}">Try again</button></div>`;
  else if (!d) top = '<div class="empty">Reading the parts of this vehicle…</div>';
  else if (d.off) top = `<div class="warnbox">${esc(d.msg)}</div>`;
  else if (!d.bike || s.change) top = (d.bike ? bikeLine(id, s, d) : '') + fpRow(id) + pickHtml(id, s, d);
  else {
    const head = d.q ? `<b>${d.found}</b> found${d.more ? ' · the first 80 shown: type more of the name' : ''}` : `${d.inStock ? `The <b>${d.inStock}</b> parts of this model in our stock` : 'None of this model\'s parts is in our stock'} · type to search all <b>${d.total}</b> parts of the model`;
    top = bikeLine(id, s, d) + fpRow(id) + `<div class="mmf pp-q"><span class="pp-ico">${ic('search')}</span><input class="inp" id="pp-q-${id}" data-ppi="q" data-id="${id}" value="${esc(s.q)}" placeholder="Search: part name, garage name or part number" autocomplete="off">${s.q ? `<button class="btn" data-pp="clearq" data-id="${id}" aria-label="Clear">×</button>` : ''}</div>
    <span class="note">${head}${s.busy ? ' · searching…' : ''}</span>${s.err ? `<div class="errbox">${esc(s.err)}</div>` : ''}
    <div class="pp-list" data-keep="pp${id}:${esc(d.q)}">${d.parts.length ? d.parts.map(p => rowHtml(id, s, p)).join('') : `<div class="empty">${d.q ? 'No part of this model has that name or number. Type it below.' : 'Type the part you need.'}</div>`}</div>`;
  }
  const typed = `<div class="mmf row"><input class="inp" id="pp-t-${id}" data-ppi="typed" data-id="${id}" maxlength="200" value="${esc(s.typed)}" placeholder="Not in the list? Type the part"><button class="btn" data-pp="typed" data-id="${id}">${ic('plus')}Add</button></div>`;
  const cart = s.cart.length ? `<div class="pp-cart">${s.cart.map((c, i) => `<span class="chip"><span><b>${esc(c.n)}</b>${c.pn ? ` <span class="mono">${esc(c.pn)}</span>` : ' <small class="muted">typed</small>'}</span>
    <span class="pp-qty"><button data-pp="qm" data-id="${id}" data-i="${i}" aria-label="One less">−</button><b>${c.q}</b><button data-pp="qp" data-id="${id}" data-i="${i}" aria-label="One more">+</button></span>
    <button class="x" data-pp="del" data-id="${id}" data-i="${i}" aria-label="Remove">×</button></span>`).join('')}</div>` : '';
  const send = `<div><button class="btn pri" data-pp="send" data-id="${id}" ${s.cart.length && !s.sending ? '' : 'disabled'}>${ic('box')}${s.sending ? 'Pushing…' : `Push ${s.cart.length ? s.cart.length + ' ' : ''}part${s.cart.length === 1 ? '' : 's'} to job card #${id}`}</button></div>`;
  return `<div class="pp">${top}${typed}${cart}${send}</div>`;
}
B.ppBox = box;

// ---------------- Find Part (Bike Pharma's sections and diagrams) over the page ----------------------------------------------
const pk = s => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const FP = { el: null, frame: null, jc: 0, src: '', last: '' };
const fpRow = id => `<div class="pp-fpr"><button class="btn pri" data-pp="fp" data-id="${id}">${ic('search')}Find Part</button><span class="note">The bike's sections and diagrams, as on Bike Pharma: tap a part, then <b>Add to job card</b>.</span></div>`;
function fpHead() {
  if (!FP.el) return;
  const id = FP.jc, s = st(id), n = s.cart.length, plate = (s.d && s.d.plate) || '';
  FP.el.querySelector('.pp-fp-h').innerHTML = `<span class="grow"><b>Find Part · job card #${id}${plate ? ` · <span class="mono">${esc(String(plate).toUpperCase())}</span>` : ''}</b>
    <small>${FP.last ? `${ic('check')} ${esc(FP.last)} added · ` : ''}${n ? `${n} part${n === 1 ? '' : 's'} ready to push` : 'Tap a part, then + Add to job card'}</small></span>
    <span class="pp-fp-a"><button class="btn" data-pp="fpclose" data-id="${id}">Back to job card</button>
    <button class="btn pri" data-pp="fppush" data-id="${id}" ${n && !s.sending ? '' : 'disabled'}>${ic('box')}${s.sending ? 'Pushing…' : `Push ${n ? n + ' ' : ''}part${n === 1 ? '' : 's'}`}</button></span>`;
}
// the parts already in the list: their buttons in Find Part show "Added"
function fpHave() {
  if (!FP.frame || !FP.frame.contentWindow) return;
  try { FP.frame.contentWindow.postMessage({ bsJcHave: st(FP.jc).cart.filter(c => c.pn).map(c => c.pn) }, '*'); } catch { /* the frame is gone */ }
}
const plateOf = s => { const p = pk(s); return p.length >= 6 && p.length <= 12 && /\d/.test(p) && /[A-Z]/.test(p) ? p : ''; };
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
  try {
    const r = await fetch('/__gate/cat-open', { credentials: 'same-origin', cache: 'no-store' });
    let j = {}; try { j = await r.json(); } catch { /* not JSON */ }
    if (r.status === 404) throw new Error('Find Part opens only inside the ERP menu.');
    if (!r.ok || !j.url) throw new Error(j.error || (j.off ? 'Find Part is not switched on yet. Owner: bash /root/bs-erp-update.sh catalogue' : 'Find Part did not open. Try again.'));
    if (FP.jc !== id) return;
    const reg = plateOf(st(id).d && st(id).d.plate);
    FP.src = `${j.url}?bsjc=${id}${reg ? `&bsjp=${reg}#reg=${reg}` : ''}`;
    const f = document.createElement('iframe');
    f.title = 'Find Part'; f.src = FP.src; f.addEventListener('load', fpHave);
    const b = FP.el.querySelector('.pp-fp-b'); b.innerHTML = ''; b.appendChild(f); FP.frame = f;
  } catch (e) {
    FP.src = '';
    FP.el.querySelector('.pp-fp-b').innerHTML = `<div class="errbox">${esc(e.message || 'Find Part did not open. Try again.')}</div>`;
  }
}
function fpClose() { if (FP.el) FP.el.hidden = true; document.documentElement.classList.remove('pp-fp-on'); R(); }
// a part from Find Part: into this job card's list (once; up to 30)
window.addEventListener('message', e => {
  if (!FP.frame || e.source !== FP.frame.contentWindow || !e.data || typeof e.data.bsJcAdd !== 'object' || !e.data.bsJcAdd) return;
  const x = e.data.bsJcAdd, pn = String(x.pn || '').replace(/\s+/g, ' ').trim().slice(0, 40), k = pk(pn);
  const n = String(x.n || '').replace(/\s+/g, ' ').trim().slice(0, 200) || pn;
  if (k.length < 3 || !FP.jc) return;
  const s = st(FP.jc);
  if (!s.cart.some(c => c.k === k || (c.pn && pk(c.pn) === k))) {
    if (s.cart.length >= 30) { toast('Up to 30 parts in one push.'); fpHave(); return; }
    s.cart.push({ k, n, pn, q: 1 });
  }
  FP.last = n; fpHead(); R();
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
function addPart(id, p) {
  const s = st(id);
  if (s.cart.length >= 30) { toast('Up to 30 parts in one push.'); return; }
  if (s.cart.some(c => c.k === p.k)) return;
  s.cart.push({ k: p.k, n: p.n, pn: p.pn || '', q: 1 }); R();
}
function addTyped(id) {
  const s = st(id), v = s.typed.replace(/\s+/g, ' ').trim();
  if (!v) return;
  if (s.cart.some(c => !c.pn && c.n.toLowerCase() === v.toLowerCase())) { toast('Already added.'); return; }
  addPart(id, { k: 'T' + Date.now(), n: v.slice(0, 200), pn: '' }); s.typed = ''; R();
  const el = document.getElementById('pp-t-' + id); if (el) el.focus();
}
async function push(id) {
  const s = st(id);
  if (!s.cart.length || s.sending) return;
  s.sending = true; R(); if (FP.jc === id) fpHead();
  try {
    const r = await B.api('POST', `/mm/jc/${id}/parts`, { parts: s.cart.map(c => ({ n: c.n, pn: c.pn, q: c.q })) });
    toast(r.msg || 'Parts request pushed.'); s.cart = []; s.q = ''; s.d = s.d && s.d.bike ? s.d : null;
    B.poll(); if (B.loadJc) setTimeout(() => B.loadJc(), 600); if (B.onJc) setTimeout(() => B.onJc(id), 600);
    if (s.d && s.d.bike) load(id);
  } catch (e) { toast(e.message); }
  finally { s.sending = false; R(); if (FP.jc === id) { fpHead(); fpHave(); } }
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-pp]');
  if (!t) return;
  const a = t.dataset.pp, id = Math.floor(+t.dataset.id || 0); if (!id) return;
  const s = st(id);
  switch (a) {
    case 'retry': s.err = ''; load(id); R(); break;
    case 'change': s.change = true; s.vb = s.d && s.d.bike ? s.d.bike.vb : ''; s.mf = ''; s.models = null; if (s.vb) brandModels(id, s.vb); R(); break;
    case 'unchange': s.change = false; R(); break;
    case 'auto': pickModel(id, '', ''); break;
    case 'brand': brandModels(id, t.dataset.vb); break;
    case 'pickm': pickModel(id, t.dataset.vb, t.dataset.vm); break;
    case 'clearq': s.q = ''; load(id); R(); { const el = document.getElementById('pp-q-' + id); if (el) el.focus(); } break;
    case 'add': { const p = s.d && s.d.parts ? s.d.parts.find(x => x.k === t.dataset.k) : null; if (p) addPart(id, p); break; }
    case 'typed': addTyped(id); break;
    case 'qm': { const c = s.cart[+t.dataset.i]; if (c && c.q > 1) { c.q--; R(); } break; }
    case 'qp': { const c = s.cart[+t.dataset.i]; if (c && c.q < 99) { c.q++; R(); } break; }
    case 'del': s.cart.splice(+t.dataset.i, 1); R(); break;
    case 'send': push(id); break;
    case 'fp': fpOpen(id); break;
    case 'fpclose': fpClose(); break;
    case 'fppush': if (s.cart.length && !s.sending) push(id).then(() => { if (!s.cart.length) fpClose(); }); break;
  }
});
let qT = 0;
document.addEventListener('input', e => {
  const t = e.target, k = t.dataset && t.dataset.ppi;
  if (!k) return;
  if (k === 'find') { PQ = t.value.slice(0, 40); R(); return; }
  const id = Math.floor(+t.dataset.id || 0); if (!id) return;
  const s = st(id);
  if (k === 'q') { s.q = t.value.slice(0, 80); clearTimeout(qT); qT = setTimeout(() => load(id), 280); }
  else if (k === 'typed') s.typed = t.value;
  else if (k === 'mf') { s.mf = t.value.slice(0, 40); R(); }
});
document.addEventListener('keydown', e => {
  const t = e.target, k = t.dataset && t.dataset.ppi;
  if (e.key !== 'Enter' || !k) return;
  const id = Math.floor(+t.dataset.id || 0);
  if (k === 'typed' && id) { e.preventDefault(); addTyped(id); }
  if (k === 'q' && id) { e.preventDefault(); clearTimeout(qT); load(id); }
});
// opened straight on the parts login's page (a reload): live.js drew it before this file was there
if (isPP() || B.ui.route === 'parts') R();
})();
