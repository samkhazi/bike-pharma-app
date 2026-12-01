// Find Part, Bike Surgeon's own page (server/findpart.js; Sam 1 Dec 2026 23:18 IST): a bike's book, its sections with their
// diagrams, a section's parts with our stock and MRP. In the menu: a vehicle number, a part number, or the brand and the model.
// Inside a job card's part push (?jc=<id>, the Service floor's parts.js shows it over the job card): the job card's own bike,
// and Add puts a part straight into the job card's list (a message to the floor page; it answers with the parts in the list).
'use strict';
(() => {
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pk = s => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const IC = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', back: '<path d="M15 18l-6-6 6-6"/>', next: '<path d="M9 18l6-6-6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M20 6 9 17l-5-5"/>', img: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  bike: '<circle cx="5.5" cy="17" r="3.5"/><circle cx="18.5" cy="17" r="3.5"/><path d="M15 6h3l2 5M5.5 17l4-7h6l3 7M9.5 10 8 6H5"/>',
};
const ic = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[k] || ''}</svg>`;
const Q = new URLSearchParams(location.search), jcRaw = Q.get('jc') || Q.get('bsjc') || '';
const S = {
  jc: /^\d{1,9}$/.test(jcRaw) ? +jcRaw : 0,   // the job card (0: the menu's Find Part)
  d: null,           // the job card's answer, or the vehicle number's
  book: null,        // the book on screen
  q: '',             // the search in the bike
  have: new Set(),   // the part numbers in the job card's list
  st: null,          // the view: { v: home | pick | bike | sec | pn, b: {vb, vm, v}, id, hl }
  brands: null, vb: '', mf: '', models: {}, look: '', pn: null, msg: '', busy: '', err: '',
};
const inFrame = window.parent !== window;

// ---------------- the server ----------------------------------------------------------------------------------------------
async function ask(url, body) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
  try {
    const r = await fetch(url, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal: ctl.signal,
      headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401) throw Object.assign(new Error('You are signed out. Sign in again.'), { out: true });
    let j = {}; try { j = await r.json(); } catch { /* not JSON */ }
    if (!r.ok) throw new Error(j.error || `The server answered ${r.status}. Try again.`);
    return j;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('The network is slow: no answer in 30 seconds. Try again.');
    if (e instanceof TypeError) throw new Error('No internet just now. Check the network and try again.');
    throw e;
  } finally { clearTimeout(t); }
}
const errHtml = (e, a) => (e && e.out ? `<p class="err">${esc(e.message)} <a class="btn sm" href="/__gate/login" target="_top">Sign in</a></p>`
  : `<p class="err">${esc(e && e.message ? e.message : e)} ${a ? `<button class="btn sm" data-a="${a}">Try again</button>` : ''}</p>`);
const wait = t => `<div class="wait"><span class="spin"></span>${esc(t)}</div>`;
const bkOf = b => ({ vb: b.vb, vm: b.vm, v: b.v });
const same = (x, y) => !!x && !!y && x.vb === y.vb && x.vm === y.vm && x.v === y.v;
const imgUrl = (b, fi, small) => `/__gate/fp/img/${encodeURIComponent(b.vb)}/${fi}?v=${encodeURIComponent(b.dgv)}${small ? '&t=1' : ''}`;

// ---------------- moving between views (the phone's Back goes back) ----------------------------------------------------------
function go(st, replace) { if (replace || !S.st) history.replaceState(st, ''); else history.pushState(st, ''); show(st); }
window.addEventListener('popstate', e => show(e.state || { v: S.jc ? 'bike' : 'home' }));
async function show(st) {
  if (!st.zoom) zClose(true);
  if (st.v === 'sec' && S.st && S.st.v === 'bike') S.fromBike = true;
  else if (st.v !== 'sec') S.fromBike = false;
  S.st = st;
  if ((st.v === 'bike' || st.v === 'sec') && st.b && !same(bkOf(S.book || {}), st.b)) {
    app.innerHTML = wait('Opening the book…');
    try { S.book = await ask(`/__gate/api/fp/book?vb=${encodeURIComponent(st.b.vb)}&vm=${encodeURIComponent(st.b.vm)}&v=${st.b.v}`); }
    catch (e) { if (S.st === st) app.innerHTML = errHtml(e, 'reload'); return; }
    if (S.st !== st) return;
    if (S.book.off) { app.innerHTML = `<p class="note">${esc(S.book.msg)}</p>`; S.book = null; return; }
    if (!same(bkOf(S.book), st.b)) { st = { ...st, b: bkOf(S.book) }; history.replaceState(st, ''); S.st = st; }   // v -1: the newest book
  }
  render();
}
function render() {
  const st = S.st || { v: 'home' };
  if (st.v === 'sec' && S.book) {
    const s = S.book.secs.find(x => x.id === st.id);
    if (s) { app.innerHTML = secHtml(S.book, s, st.hl || ''); fullPic(S.book, s); if (st.hl) { const el = app.querySelector('.pr.hit'); if (el) el.scrollIntoView({ block: 'center' }); } else window.scrollTo(0, 0); return; }
  }
  if ((st.v === 'bike' || st.v === 'sec') && S.book) { app.innerHTML = bikeHtml(S.book); if (st.y != null) window.scrollTo(0, st.y); return; }
  if (st.v === 'pick') { app.innerHTML = pickHtml(); return; }
  if (st.v === 'pn') { app.innerHTML = pnHtml(); return; }
  app.innerHTML = homeHtml();
}

// ---------------- the bike: its book and its sections ----------------------------------------------------------------------
function srcLine() {
  const d = S.d; if (!d || !d.bike) return '';
  const b = d.bike, src = d.src || {}, rc = src.rc;
  const from = b.how === 'picked' ? `Picked${b.who ? ' by ' + b.who : ''}` : b.how === 'RC' && rc ? `From the RC: ${rc.maker} ${rc.model}` : `From the job card: ${src.make || ''} ${src.model || ''}`;
  return `<div class="src">${esc(from.replace(/\s+/g, ' ').trim())}${b.year ? ` · year ${esc(b.year)}` : ''}</div>`;
}
function bikeHtml(b) {
  const cap = [b.cc ? b.cc + 'cc' : '', plural(b.secs.length, 'section'), plural(b.pn, 'part')].filter(Boolean).join(' · ');
  const eds = b.eds.length > 1 ? `<div class="ed"><label for="ed">Book</label><select id="ed" data-i="ed">${b.eds.map(e => `<option value="${e.v}"${e.v === b.v ? ' selected' : ''}>${esc(e.lab)}${e.yrs && !e.lab.includes(e.yrs.slice(0, 4)) ? ' · ' + esc(e.yrs) : ''}</option>`).join('')}</select></div>`
    : b.ed ? `<div class="src">Book: ${esc(b.ed)}</div>` : '';
  const reg = !S.jc && S.d && S.d.reg ? `<div class="rcb"><span class="plate">${esc(S.d.reg)}</span>${S.d.rc ? `<span>${esc(`${S.d.rc.maker} ${S.d.rc.model}`.trim())}${S.d.rc.year ? ' · ' + esc(S.d.rc.year) : ''}</span>` : ''}</div>` : '';
  const change = S.jc ? '<button class="btn sm" data-a="change">Change bike</button>' : '<button class="btn sm" data-a="home">Another bike</button>';
  return `<section class="bk">${reg}
    <div class="bk-h"><div class="grow"><h1>${esc(b.brand)} ${esc(b.vm)}</h1><p class="cap">${esc(cap)}</p>${S.jc ? srcLine() : ''}</div>${change}</div>
    ${eds}
    <div class="srch">${ic('search')}<input id="q" data-i="q" value="${esc(S.q)}" placeholder="Search this bike: part name or number" autocomplete="off" enterkeyhint="search" spellcheck="false">
      <button class="x" data-a="clearq" aria-label="Clear the search"${S.q ? '' : ' hidden'}>×</button></div>
    <div id="res">${S.q ? resHtml(b, S.q) : ''}</div>
    <div class="grid" id="grid"${S.q ? ' hidden' : ''}>${b.secs.length ? b.secs.map(s => tileHtml(b, s)).join('') : '<div class="empty">This book has no parts in the catalogue.</div>'}</div>
  </section>`;
}
function tileHtml(b, s) {
  const pic = s.fi >= 0 && b.dgv ? `<img data-pic loading="lazy" decoding="async" alt="" src="${imgUrl(b, s.fi, true)}">` : '';
  return `<button class="tile" data-a="sec" data-id="${esc(s.id)}"><span class="th"><span class="ph">${ic('img')}</span>${pic}<span class="tag">${esc(s.tag)}</span></span>
    <span class="tn"><b>${esc(s.n)}</b><small>${plural(s.np, 'part')}</small></span></button>`;
}
// the search in a bike: the part number, or every word at the start of a word of the name
function find(b, q) {
  const qk = pk(q), num = qk.length >= 3 && /\d/.test(qk), words = q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const sing = w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
  const out = [];
  for (const s of b.secs) {
    const sn = s.n.toLowerCase();
    for (const r of s.p) {
      const n = String(r[2]).toLowerCase(), nw = n.split(/[^a-z0-9]+/);
      let sc = 0;
      if (num && pk(r[1]).includes(qk)) sc = pk(r[1]) === qk ? 4 : 3;
      else if (words.length && words.every(w => nw.some(x => x.startsWith(sing(w))))) sc = 2;
      else if (words.length && words.every(w => (n + ' ' + sn).includes(sing(w)))) sc = 1;
      if (sc) out.push([sc, s, r]);
    }
  }
  out.sort((x, y) => y[0] - x[0] || (y[2][5] > 0) - (x[2][5] > 0));
  const seen = new Set(), list = [];
  for (const x of out) { const k = pk(x[2][1]) || '~' + x[2][2]; if (!seen.has(k)) { seen.add(k); list.push(x); } }
  return list;
}
function resHtml(b, q) {
  const list = find(b, q), MAX = 150;
  if (!list.length) return `<div class="empty">No part of this bike has "${esc(q)}" in its name or number. Try another word.</div>`;
  return `<div class="sres-h"><b>${plural(list.length, 'part')} found</b>${list.length > MAX ? `<small class="muted">the first ${MAX} shown: type more</small>` : ''}</div>
    <div class="plist">${list.slice(0, MAX).map(([, s, r]) => rowHtml(b, s, r, '', true)).join('')}</div>`;
}

// ---------------- a section: its diagram and its parts -----------------------------------------------------------------------
function stockHtml(st, rack) {
  return st > 0 ? `<span class="pill g">In stock ${st}${rack ? ' · ' + esc(rack) : ''}</span>` : '<span class="pill">Not in stock</span>';
}
function addHtml(r) {
  if (!S.jc) return '';
  const k = pk(r[1]);
  if (k.length < 3) return '';
  return S.have.has(k) ? `<button class="btn add done" data-k="${esc(k)}" disabled>${ic('check')}Added</button>`
    : `<button class="btn pri add" data-a="add" data-k="${esc(k)}" data-pn="${esc(r[1])}" data-n="${esc(r[2])}" data-mrp="${Number(r[4]) || 0}">${ic('plus')}Add</button>`;
}
function rowHtml(b, s, r, hl, link) {
  const [ref, pn, n, q, mrp, st, rack, rem] = r, k = pk(pn);
  const info = `<small><span class="mono">${esc(pn || '—')}</span>${q ? ' · Qty ' + esc(q) : ''}${rem ? ' · ' + esc(rem) : ''}${link ? ` · <u>${esc(s.n)}</u>` : ''}</small>`;
  const mid = link ? `<button class="go" data-a="sec" data-id="${esc(s.id)}" data-hl="${esc(k)}"><b>${esc(n)}</b>${info}</button>` : `<span class="pm"><b>${esc(n)}</b>${info}</span>`;
  return `<div class="pr${hl && hl === k ? ' hit' : ''}"><span class="ref">${esc(ref || '–')}</span>${mid}<span class="ps">${stockHtml(st, rack)}${mrp ? `<small>MRP ${inr(mrp)}</small>` : ''}</span>${addHtml(r)}</div>`;
}
function secHtml(b, s, hl) {
  const i = b.secs.indexOf(s), prev = b.secs[i - 1], next = b.secs[i + 1];
  const dg = s.fi >= 0 && b.dgv
    ? `<div class="dg"><button class="dgbox" data-a="zoom" aria-label="Open the diagram bigger"><img id="dgimg" alt="Diagram: ${esc(s.n)}" src="${imgUrl(b, s.fi, true)}"><span class="ld" id="dgld"><span class="spin"></span>Full quality…</span></button>
      <small>Tap the diagram to zoom. Its numbers are the Ref of each part below.</small></div>`
    : `<div class="dg"><div class="dgbox"><div class="ph">${ic('img')}<br>${esc(s.note || 'No diagram in the catalogue for this section.')}</div></div></div>`;
  return `<section class="sec">
    <nav class="crumb"><button data-a="tobike">${ic('back')}${esc(b.brand)} ${esc(b.vm)}</button><span>›</span><span>${esc(s.n)}</span></nav>
    <div class="sec-h"><span class="tag">${esc(s.tag)}</span><h2 class="grow">${esc(s.n)}</h2><span class="muted">${plural(s.np, 'part')}</span></div>
    ${s.other ? `<p class="note"><b>Picture from another book:</b> ${esc(s.other)}. This book has no picture of this section: check the part number in the list.</p>` : ''}
    <div class="lay">${dg}<div class="plist">${s.p.map(r => rowHtml(b, s, r, hl, false)).join('')}</div></div>
    <div class="pn-nav">${prev ? `<button class="btn" data-a="sec" data-id="${esc(prev.id)}" data-swap="1">${ic('back')}${esc(prev.n)}</button>` : '<span></span>'}
      ${next ? `<button class="btn" data-a="sec" data-id="${esc(next.id)}" data-swap="1">${esc(next.n)}${ic('next')}</button>` : ''}</div>
  </section>`;
}
// the small picture is there at once (the grid had it); the full one comes after it
function fullPic(b, s) {
  const el = $('#dgimg'); if (!el) return;
  const u = imgUrl(b, s.fi, false), im = new Image();
  im.onload = () => { if ($('#dgimg') !== el) return; el.src = u; el.dataset.full = '1'; const ld = $('#dgld'); if (ld) ld.remove(); };
  im.onerror = () => { const ld = $('#dgld'); if (ld && $('#dgimg') === el) ld.innerHTML = 'The full picture did not load: tap to try again'; el.dataset.retry = '1'; };
  im.src = u;
}
// a part's buttons after a change of the job card's list
function paintAdds() {
  app.querySelectorAll('.add[data-k]').forEach(btn => {
    const k = btn.dataset.k, on = S.have.has(k);
    if (on === btn.classList.contains('done')) return;
    const r = [null, btn.dataset.pn || k, btn.dataset.n || '', '', Number(btn.dataset.mrp) || 0];
    const t = document.createElement('template'); t.innerHTML = on ? `<button class="btn add done" data-k="${esc(k)}" data-pn="${esc(r[1])}" data-n="${esc(r[2])}" data-mrp="${r[4]}" disabled>${ic('check')}Added</button>` : addHtml(r);
    if (t.content.firstElementChild) btn.replaceWith(t.content.firstElementChild);
  });
}
function add(btn) {
  if (!S.jc || !inFrame) return;
  const pn = String(btn.dataset.pn || ''), k = pk(pn);
  if (k.length < 3) return;
  parent.postMessage({ bsJcAdd: { pn: pn.slice(0, 40), n: String(btn.dataset.n || '').slice(0, 200), mrp: Number(btn.dataset.mrp) || 0, vb: S.book ? S.book.vb : '' } }, location.origin);
  S.have.add(k); paintAdds();
}

// ---------------- a vehicle whose model is not sure: pick it ----------------------------------------------------------------
async function brands() {
  if (S.brands) return S.brands;
  const r = await ask('/__gate/api/fp/brands'); S.brands = r.brands || []; return S.brands;
}
async function models(vb) {
  if (S.models[vb]) return S.models[vb];
  const r = await ask(`/__gate/api/fp/models?vb=${encodeURIComponent(vb)}`); S.models[vb] = r.models || []; return S.models[vb];
}
function modelsHtml() {
  if (!S.vb) return '';
  const list = S.models[S.vb];
  if (!list) return wait('Reading the models…');
  const f = S.mf.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), words = f ? f.split(' ') : [];
  const show = list.filter(m => { const t = m.vm.toLowerCase().replace(/[^a-z0-9]+/g, ' '); return words.every(w => t.includes(w)); });
  return `<div class="srch">${ic('search')}<input id="mf" data-i="mf" value="${esc(S.mf)}" placeholder="Type the model" autocomplete="off" spellcheck="false"></div>
    <div class="models" id="mlist">${show.length ? show.map(m => `<button data-a="model" data-vb="${esc(S.vb)}" data-vm="${esc(m.vm)}"><b>${esc(m.vm)}</b><small>${esc([m.cc ? m.cc + 'cc' : '', m.yrs].filter(Boolean).join(' · ') || ' ')}</small></button>`).join('') : '<div class="empty">No model has that name.</div>'}</div>`;
}
function brandsHtml() {
  if (!S.brands) return wait('Reading the brands…');
  return `<div class="brands">${S.brands.map(b => `<button class="chip${S.vb === b.vb ? ' on' : ''}" data-a="brand" data-vb="${esc(b.vb)}">${esc(b.brand)}</button>`).join('')}</div>`;
}
function pickHtml() {
  const d = S.d || {}, p = d.pick || { cands: [], hint: '', other: false }, src = d.src || {};
  const said = [src.make || src.model ? `Job card: ${src.make || ''} ${src.model || ''}` : '', src.rc ? `RC: ${src.rc.maker} ${src.rc.model}${src.rc.year ? ' (' + src.rc.year + ')' : ''}` : ''].filter(Boolean).join(' · ');
  return `<section class="pick">
    <h2>Which bike is this?</h2>${said ? `<p class="muted" style="margin:0">${esc(said.replace(/\s+/g, ' '))}</p>` : ''}
    ${p.other ? '<p class="note">This maker is not in the catalogue: search or type the part in the job card\'s part push.</p>' : ''}
    ${p.cands && p.cands.length ? `<div class="models">${p.cands.map(c => `<button data-a="model" data-vb="${esc(c.vb)}" data-vm="${esc(c.vm)}"><b>${esc(c.vm)}</b><small>${esc(c.brand)}</small></button>`).join('')}</div><b>Or pick the brand and the model:</b>` : '<b>Pick the brand and the model:</b>'}
    ${brandsHtml()}${modelsHtml()}
    ${S.jc && d.bike ? '<div class="row"><button class="btn" data-a="unchange">Cancel</button>' + (d.bike.how === 'picked' ? ' <button class="btn" data-a="auto">Find it from the job card again</button>' : '') + '</div>' : ''}
    ${S.err ? errHtml(S.err) : ''}
  </section>`;
}
async function pickModel(vb, vm, q) {
  S.err = '';
  if (S.jc) {
    app.innerHTML = wait('Opening the book…');
    try { S.d = await ask('/__gate/api/fp/pick', { jc: S.jc, vb, vm }); }
    catch (e) { S.err = e; render(); return; }
    return jcShow();
  }
  S.q = q || '';
  go({ v: 'bike', b: { vb, vm, v: -1 } });
}

// ---------------- the menu's start: a vehicle number, a part number, or the brand and the model ---------------------------
const REG = /^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}|\d{2}BH\d{4}[A-Z]{1,2})$/;
function homeHtml() {
  return `<section class="home">
    <div><h1>Find Part</h1><p class="muted" style="margin:4px 0 0">A vehicle number or a part number, or pick the brand and the model.</p></div>
    <form class="look" id="look" autocomplete="off"><input id="lk" data-i="look" value="${esc(S.look)}" placeholder="KA17AB1234 or a part number" autocapitalize="characters" spellcheck="false" enterkeyhint="search" maxlength="40">
      <button class="btn pri" type="submit">${ic('search')}Search</button></form>
    <div id="lkout">${S.busy ? wait(S.busy) : S.err ? errHtml(S.err, 'look') : S.msg ? `<p class="note">${esc(S.msg)}</p>` : ''}</div>
    ${S.d && S.d.pick && !S.jc ? pickHtml() : `${brandsHtml()}${modelsHtml()}`}
  </section>`;
}
async function look(text) {
  const t = pk(text); S.look = String(text || '').trim(); S.err = ''; S.msg = '';
  if (t.length < 4) { S.msg = 'Type a vehicle number (KA17AB1234) or at least 4 letters or numbers of a part number.'; return render(); }
  if (REG.test(t)) {
    S.busy = 'Reading the vehicle…'; render();
    try {
      const d = await ask(`/__gate/api/fp/reg?no=${encodeURIComponent(t)}`);
      S.busy = '';
      if (d.off) { S.msg = d.msg; return render(); }
      S.d = d;
      if (d.bike && d.book) { S.book = d.book; S.q = ''; return go({ v: 'bike', b: bkOf(d.book) }); }
      S.msg = d.rc ? `${d.reg}: ${d.rc.maker} ${d.rc.model}. Pick the model below.` : d.rcErr ? `${d.reg}: ${d.rcErr}. Pick the bike below.` : `${d.reg}: the RC has no model. Pick the bike below.`;
      return render();
    } catch (e) { S.busy = ''; S.err = e; return render(); }
  }
  if (!/\d/.test(t)) { S.msg = 'Pick the brand below and type the model in its list.'; return render(); }
  S.busy = 'Looking for the part number…'; render();
  try { const r = await ask(`/__gate/api/fp/pn?q=${encodeURIComponent(t)}`); S.busy = ''; if (r.off) { S.msg = r.msg; return render(); } S.pn = r; go({ v: 'pn' }); }
  catch (e) { S.busy = ''; S.err = e; render(); }
}
function pnHtml() {
  const r = S.pn || { q: '', lines: [] };
  const lines = r.lines.map(x => {
    const ms = x.vb ? x.models.slice(0, 8) : [];
    return `<div class="pr"><span class="ref">${esc((x.brand || x.vb).slice(0, 3).toUpperCase())}</span><span class="pm"><b>${esc(x.n || x.pn)}</b>
      <small><span class="mono">${esc(x.pn)}</span> · ${esc(x.brand || x.vb)}${x.sec ? ' · ' + esc(x.sec) : ''}${x.q ? ' · Qty ' + esc(x.q) : ''}</small>
      ${ms.length ? `<span class="row" style="margin-top:4px">${ms.map(m => `<button class="btn sm" data-a="model" data-vb="${esc(x.vb)}" data-vm="${esc(m)}" data-pq="${esc(x.pn)}">${esc(m)}</button>`).join('')}${x.models.length > ms.length ? `<small class="muted">+${x.models.length - ms.length} more</small>` : ''}</span>` : ''}</span>
      <span class="ps">${stockHtml(x.st, x.rack)}${x.mrp ? `<small>MRP ${inr(x.mrp)}</small>` : ''}</span></div>`;
  });
  return `<section class="home"><nav class="crumb"><button data-a="home">${ic('back')}Find Part</button><span>›</span><span class="mono">${esc(r.q)}</span></nav>
    <h2>${r.lines.length ? plural(r.lines.length, 'line') + ' found' : 'Not found'}</h2>
    ${r.twin ? `<p class="note">Found as <span class="mono">${esc(r.twin)}</span>, the same part with or without its last S.</p>` : ''}
    ${r.lines.length ? `<p class="muted" style="margin:0">Tap a bike to open its diagram with this part.</p><div class="plist">${lines.join('')}</div>` : '<div class="empty">No catalogue has this part number. Check the number.</div>'}</section>`;
}

// ---------------- the job card's bike ---------------------------------------------------------------------------------------
function jcShow() {
  const d = S.d;
  if (d.off) { app.innerHTML = `<p class="note">${esc(d.msg)}</p>`; return; }
  if (d.bike && d.book) { S.book = d.book; S.q = ''; return go({ v: 'bike', b: bkOf(d.book) }, true); }
  go({ v: 'pick' }, true);
  brands().then(render, () => {});
}
async function jcLoad() {
  try { S.d = await ask(`/__gate/api/fp/jc?jc=${S.jc}`); jcShow(); }
  catch (e) { app.innerHTML = errHtml(e, 'reload'); }
}

// ---------------- the diagram, big: drag, pinch, wheel, double tap ------------------------------------------------------------
const Z = { s: 1, x: 0, y: 0, w: 0, h: 0, pts: new Map(), d0: 0, s0: 1, open: false };
const zin = () => $('#zoom-in'), zimg = () => $('#zoom-img');
function zApply() { zimg().style.transform = `translate(${Z.x}px,${Z.y}px) scale(${Z.s})`; }
function zFit() {
  const box = zin().getBoundingClientRect(); if (!Z.w || !box.width) return;
  Z.s = Math.min(box.width / Z.w, box.height / Z.h, 4); Z.x = (box.width - Z.w * Z.s) / 2; Z.y = (box.height - Z.h * Z.s) / 2; zApply();
}
function zBy(f, cx, cy) {
  const box = zin().getBoundingClientRect(), fit = Math.min(box.width / Z.w, box.height / Z.h);
  const s = Math.min(Math.max(Z.s * f, Math.min(fit, 1) * 0.5), 8);
  if (cx == null) { cx = box.width / 2; cy = box.height / 2; }
  Z.x = cx - (cx - Z.x) * (s / Z.s); Z.y = cy - (cy - Z.y) * (s / Z.s); Z.s = s; zApply();
}
function zOpen() {
  const el = $('#dgimg'), b = S.book, s = b && S.st && b.secs.find(x => x.id === S.st.id);
  if (!el || !s) return;
  if (el.dataset.retry) { delete el.dataset.retry; const ld = $('#dgld'); if (ld) ld.innerHTML = '<span class="spin"></span>Full quality…'; fullPic(b, s); return; }
  const im = zimg(); Z.open = true; $('#zoom-t').textContent = `${s.tag} · ${s.n}`; $('#zoom').hidden = false;
  im.onload = () => { Z.w = im.naturalWidth; Z.h = im.naturalHeight; zFit(); };
  im.src = el.dataset.full ? imgUrl(b, s.fi, false) : el.src;
  if (im.complete && im.naturalWidth) im.onload();
  if (!el.dataset.full) { const u = imgUrl(b, s.fi, false), f = new Image(); f.onload = () => { if (Z.open) { im.src = u; } }; f.src = u; }
  history.pushState({ ...S.st, zoom: 1 }, '');
}
function zClose(fromHistory) {
  if (!Z.open) return;
  Z.open = false; $('#zoom').hidden = true; zimg().removeAttribute('src');
  if (!fromHistory && history.state && history.state.zoom) history.back();
}
(() => {
  const el = zin();
  el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); Z.pts.set(e.pointerId, [e.clientX, e.clientY]); if (Z.pts.size === 2) { const [a, b] = [...Z.pts.values()]; Z.d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); Z.s0 = Z.s; } });
  el.addEventListener('pointermove', e => {
    if (!Z.pts.has(e.pointerId)) return;
    const was = Z.pts.get(e.pointerId); Z.pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (Z.pts.size === 1) { Z.x += e.clientX - was[0]; Z.y += e.clientY - was[1]; zApply(); return; }
    const [a, b] = [...Z.pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), box = el.getBoundingClientRect();
    if (Z.d0 > 0) zBy((Z.s0 * d / Z.d0) / Z.s, (a[0] + b[0]) / 2 - box.left, (a[1] + b[1]) / 2 - box.top);
  });
  const up = e => { Z.pts.delete(e.pointerId); if (Z.pts.size < 2) Z.d0 = 0; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', e => { e.preventDefault(); const box = el.getBoundingClientRect(); zBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - box.left, e.clientY - box.top); }, { passive: false });
  el.addEventListener('dblclick', e => { const box = el.getBoundingClientRect(); zBy(2, e.clientX - box.left, e.clientY - box.top); });
  window.addEventListener('resize', () => { if (Z.open) zFit(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && Z.open) zClose(false); });
})();

// ---------------- taps and typing ---------------------------------------------------------------------------------------------
document.addEventListener('click', e => {
  const t = e.target.closest('[data-a]'); if (!t || t.disabled) return;
  const a = t.dataset.a;
  if (a === 'sec') {
    const st = { v: 'sec', b: bkOf(S.book), id: t.dataset.id, hl: t.dataset.hl || '' };
    if (S.st && S.st.v === 'bike') history.replaceState({ ...S.st, y: window.scrollY }, '');
    return go(st, !!t.dataset.swap);
  }
  if (a === 'tobike') return S.fromBike ? history.back() : go({ v: 'bike', b: bkOf(S.book) });
  if (a === 'add') return add(t);
  if (a === 'zoom') return zOpen();
  if (a === 'zclose') return zClose(false);
  if (a === 'zin') return zBy(1.4);
  if (a === 'zout') return zBy(1 / 1.4);
  if (a === 'zfit') return zFit();
  if (a === 'clearq') { S.q = ''; const q = $('#q'); if (q) { q.value = ''; q.focus(); } return paintSearch(); }
  if (a === 'reload') { app.innerHTML = wait('Opening…'); return S.jc ? jcLoad() : show(S.st || { v: 'home' }); }
  if (a === 'look') return look(S.look);
  if (a === 'home') { S.d = null; S.err = ''; S.msg = ''; return go({ v: 'home' }); }
  if (a === 'brand') { S.vb = S.vb === t.dataset.vb ? '' : t.dataset.vb; S.mf = ''; render(); if (S.vb) models(S.vb).then(render, err => { S.err = err; render(); }); return; }
  if (a === 'model') return pickModel(t.dataset.vb, t.dataset.vm, t.dataset.pq || '');
  if (a === 'change') { S.vb = (S.d && S.d.bike && S.d.bike.vb) || ''; S.mf = ''; go({ v: 'pick' }); brands().then(render, () => {}); if (S.vb) models(S.vb).then(render, () => {}); return; }
  if (a === 'unchange') return history.back();
  if (a === 'auto') { app.innerHTML = wait('Finding the bike from the job card…'); return ask('/__gate/api/fp/pick', { jc: S.jc, vb: '', vm: '' }).then(d => { S.d = d; jcShow(); }, e2 => { app.innerHTML = errHtml(e2, 'reload'); }); }
});
document.addEventListener('submit', e => { if (e.target.id === 'look') { e.preventDefault(); const i = $('#lk'); if (i) i.blur(); look(i ? i.value : S.look); } });
let qT = 0;
function paintSearch() {
  const res = $('#res'), grid = $('#grid'), x = app.querySelector('.srch .x');
  if (!res || !S.book) return;
  res.innerHTML = S.q ? resHtml(S.book, S.q) : '';
  if (grid) grid.hidden = !!S.q;
  if (x) x.hidden = !S.q;
}
document.addEventListener('input', e => {
  const t = e.target, k = t.dataset && t.dataset.i;
  if (k === 'q') { S.q = t.value.slice(0, 60); clearTimeout(qT); qT = setTimeout(paintSearch, 140); }
  else if (k === 'mf') { S.mf = t.value.slice(0, 40); const l = $('#mlist'); if (l) { const at = t.selectionStart; const tmp = document.createElement('div'); tmp.innerHTML = modelsHtml(); const nl = tmp.querySelector('#mlist'); if (nl) l.replaceWith(nl); t.setSelectionRange(at, at); } }
  else if (k === 'look') S.look = t.value;
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset && t.dataset.i === 'ed' && S.book) {
    const v = Number(t.value), b = S.book, ed = b.eds.find(x => x.v === v);
    if (!ed) return;
    const st = { v: 'bike', b: { vb: b.vb, vm: b.vm, v } };
    history.replaceState(st, ''); await show(st);
    // the book is kept for this vehicle: its next job card opens on it
    if (S.jc && S.d && S.d.bike && S.d.bike.vb === b.vb && S.d.bike.vm === b.vm) ask('/__gate/api/fp/ed', { jc: S.jc, vb: b.vb, vm: b.vm, v }).catch(() => {});
    else if (!S.jc && S.d && S.d.reg && S.d.bike && S.d.bike.vb === b.vb && S.d.bike.vm === b.vm) ask('/__gate/api/fp/ed', { reg: S.d.reg, vb: b.vb, vm: b.vm, v }).catch(() => {});
  }
});
// a picture of the grid: shown when it came; asked again when it did not (the first time a book's pictures are made)
document.addEventListener('load', e => { const t = e.target; if (t.tagName === 'IMG' && t.hasAttribute('data-pic')) t.classList.add('on'); }, true);
document.addEventListener('error', e => {
  const t = e.target; if (t.tagName !== 'IMG' || !t.hasAttribute('data-pic')) return;
  const n = Number(t.dataset.tries || 0) + 1; t.dataset.tries = n;
  if (n <= 3) setTimeout(() => { if (t.isConnected) t.src = t.src.replace(/&r=\d+$/, '') + '&r=' + n; }, 1500 * n);
  else { const ph = t.parentElement && t.parentElement.querySelector('.ph'); if (ph) ph.innerHTML = `${ic('img')}<span>No picture</span>`; }
}, true);
// the floor page (the job card's list) and the menu (a vehicle from the Vehicle number page)
window.addEventListener('message', e => {
  if (e.source !== window.parent || e.origin !== location.origin || !e.data) return;
  if (Array.isArray(e.data.bsJcHave)) { S.have = new Set(e.data.bsJcHave.slice(0, 100).map(pk)); paintAdds(); }
  if (typeof e.data.bsCat === 'string' && !S.jc) fromHash(e.data.bsCat);
});
function fromHash(h) {
  const m = /^#?(reg|vin)=([A-Za-z0-9]{4,30})$/.exec(String(h || ''));
  if (!m) return false;
  if (m[1] === 'reg') { S.look = m[2].toUpperCase(); go({ v: 'home' }); look(S.look); return true; }
  S.msg = 'A chassis number: type the vehicle number instead.'; go({ v: 'home' }); return true;
}

// ---------------- start ----------------------------------------------------------------------------------------------------------
if (S.jc) jcLoad();
else {
  const hash = location.hash;
  history.replaceState({ v: 'home' }, '', location.pathname + location.search);
  S.st = { v: 'home' };
  brands().then(() => { if (!fromHash(hash)) render(); }, e => { app.innerHTML = errHtml(e, 'reload'); });
}
})();
