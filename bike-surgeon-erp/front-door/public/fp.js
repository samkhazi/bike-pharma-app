// Find Part, Bike Surgeon's own page (server/findpart.js; Sam 1 Dec 2026 23:18 IST): a bike's book, its sections with their
// diagrams, a section's parts with our stock and MRP. In the menu: a vehicle number, a part number, or the brand and the model.
// Inside a job card's part push (?jc=<id>, the Service floor's parts.js shows it over the job card): the job card's own bike,
// and Add puts a part straight into the job card's list (a message to the floor page; it answers with the parts in the list).
// Sam 2 Dec 8:09 IST (Bike Pharma's preview): a yellow box on each number of the diagram; tap a number and its part is picked (a
// card under the diagram, its row lit in the list), pick a part and its number lights up; the same in the big diagram. The parts
// in the order of their Ref; the stock in 3 states: in stock, out of stock, not in our parts list.
// Sam 2 Dec (the parts request flow, Figma 514:7 OK 13:36 IST): a job card's Find Part has 2 tabs, This bike's diagrams and Our
// stock (the parts with no diagram: oil, consumables, Suzuki): our stock list by name or number, Add, and a part typed when it is in
// no list. Find Part is now the only way the floor picks a part.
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
  zoom: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/>',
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
  any: null, anyc: null, anyAll: false, anyMore: new Set(), anycBusy: false,   // Find Part's start: a part name in our stock and in every catalogue
  sel: null,         // the picked part of the section on screen (its row's index)
  hs: null,          // the numbers on its diagram: { L: [{t, b: [x0, y0, x1, y1]}], by: Ref -> row indexes, found: rows with a number }
  secKey: '', tok: 0, hlPending: false,
  tab: 'dg',         // a job card's tab: dg (this bike's diagrams) | ours (our stock)
  oq: '', ours: null, oerr: null, oseq: 0,   // Our stock: the search, its answer
  ferr: null, fLast: '',   // the bike's search: its error, the last results shown (kept on screen while the next search is asked)
};
const inFrame = window.parent !== window;
const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

// ---------------- the server ----------------------------------------------------------------------------------------------
async function ask(url, body, ms) {
  ms = ms || 30000;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal: ctl.signal,
      headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401) throw Object.assign(new Error('You are signed out. Sign in again.'), { out: true });
    let j = {}; try { j = await r.json(); } catch { /* not JSON */ }
    if (!r.ok) throw new Error(j.error || `The server answered ${r.status}. Try again.`);
    return j;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`The network is slow: no answer in ${Math.round(ms / 1000)} seconds. Try again.`);
    if (e instanceof TypeError) throw new Error('No internet just now. Check the network and try again.');
    throw e;
  } finally { clearTimeout(t); }
}
const errHtml = (e, a) => (e && e.out ? `<p class="err">${esc(e.message)} <a class="btn sm" href="/__gate/login" target="_top">Sign in</a></p>`
  : `<p class="err">${esc(e && e.message ? e.message : e)} ${a ? `<button class="btn sm" data-a="${a}">Try again</button>` : ''}</p>`);
const wait = t => `<div class="wait"><span class="spin"></span>${esc(t)}</div>`;
const bkOf = b => ({ vb: b.vb, vm: b.vm, v: b.v });
const same = (x, y) => !!x && !!y && x.vb === y.vb && x.vm === y.vm && x.v === y.v;
// t: 1 the small copy (the grid), 2 the screen copy (the section), none the full picture (the diagram opened big)
const imgUrl = (b, fi, t) => `/__gate/fp/img/${encodeURIComponent(b.vb)}/${fi}?v=${encodeURIComponent(b.dgv)}${t ? '&t=' + t : ''}`;

// ---------------- moving between views (the phone's Back goes back) ----------------------------------------------------------
function go(st, replace) { if (replace || !S.st) history.replaceState(st, ''); else history.pushState(st, ''); show(st); }
window.addEventListener('popstate', e => show(e.state || { v: S.jc ? 'bike' : 'home' }));
async function show(st) {
  const wasZoom = Z.open;
  if (!st.zoom) zClose(true);
  // Back from the big diagram: the section stays as it was (its picked part, where the list was)
  if (wasZoom && !st.zoom && st.v === 'sec' && S.st && S.st.v === 'sec' && S.st.id === st.id && same(st.b, S.st.b) && $('#dgimg')) { S.st = st; return; }
  if (st.v === 'sec' && S.st && S.st.v === 'bike') S.fromBike = true;
  else if (st.v !== 'sec') S.fromBike = false;
  S.st = st;
  if ((st.v === 'bike' || st.v === 'sec') && st.b && !same(bkOf(S.book || {}), st.b)) {
    app.innerHTML = wait('Opening the book…');
    try { S.book = await ask(`/__gate/api/fp/book?vb=${encodeURIComponent(st.b.vb)}&vm=${encodeURIComponent(st.b.vm)}&v=${st.b.v}${st.b.pn ? '&pn=' + encodeURIComponent(st.b.pn) : ''}`); }
    catch (e) { if (S.st === st) app.innerHTML = errHtml(e, 'reload'); return; }
    if (S.st !== st) return;
    if (S.book.off) { app.innerHTML = `<p class="note">${esc(S.book.msg)}</p>`; S.book = null; return; }
    if (!same(bkOf(S.book), st.b)) { st = { ...st, b: bkOf(S.book) }; history.replaceState(st, ''); S.st = st; }   // v -1: the newest book
  }
  render();
}
function render() {
  const st = S.st || { v: 'home' };
  if (S.jc && S.tab === 'ours') { S.secKey = ''; app.innerHTML = tabsHtml() + oursHtml(); return; }
  if (st.v === 'sec' && S.book) {
    const s = S.book.secs.find(x => x.id === st.id);
    if (s) return renderSec(S.book, s, st);
  }
  S.secKey = '';
  if ((st.v === 'bike' || st.v === 'sec') && S.book) { app.innerHTML = tabsHtml() + bikeHtml(S.book); if (st.y != null) window.scrollTo(0, st.y); if (S.q.trim() && !FOUND.has(fKey(S.book, S.q))) findGo(); return; }
  if (st.v === 'pick') { app.innerHTML = tabsHtml() + pickHtml(); return; }
  if (st.v === 'off') { app.innerHTML = tabsHtml() + `<p class="note">${esc(S.d && S.d.msg ? S.d.msg : 'Find Part is not switched on here yet.')}</p>`; return; }
  if (st.v === 'pn') { app.innerHTML = pnHtml(); return; }
  app.innerHTML = homeHtml();
}
function renderSec(b, s, st) {
  const key = `${b.vb}|${b.vm}|${b.v}|${s.id}`;
  if (key !== S.secKey) { S.secKey = key; S.sel = null; S.hs = null; }
  if (st.hl) { const i = s.p.findIndex(r => pk(r[1]) === st.hl); if (i >= 0) S.sel = i; }
  S.tok++;
  app.innerHTML = tabsHtml() + secHtml(b, s);
  fullPic(b, s);
  hsWire(b, s);
  const im = $('#dgimg'); if (im && im.complete && im.naturalWidth) fitPic(im);
  if (st.hl && S.sel != null) { S.hlPending = true; scrollRow(S.sel, true); } else window.scrollTo(0, 0);
}
const curSec = () => (S.book && S.st && S.st.v === 'sec' ? S.book.secs.find(x => x.id === S.st.id) || null : null);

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
    <div id="res">${S.q.trim() ? resHtml(b, S.q) : ''}</div>
    <div class="grid" id="grid"${S.q.trim() ? ' hidden' : ''}>${b.secs.length ? b.secs.map(s => tileHtml(b, s)).join('') : '<div class="empty">This book has no parts in the catalogue.</div>'}</div>
  </section>`;
}
function tileHtml(b, s) {
  const pic = s.fi >= 0 && b.dgv ? `<img data-pic loading="lazy" decoding="async" alt="" src="${imgUrl(b, s.fi, 1)}">` : '';
  return `<button class="tile" data-a="sec" data-id="${esc(s.id)}"><span class="th"><span class="ph">${ic('img')}</span>${pic}<span class="tag">${esc(s.tag)}</span></span>
    <span class="tn"><b>${esc(s.n)}</b><small>${plural(s.np, 'part')}</small></span></button>`;
}
// the search in a bike (Sam 14 Dec 2026: "same chahiye tha" as Bike Pharma's Find Part): Bike Pharma's own search runs on the server
// (server/fpsearch.js): mechanics' and shop names (brake liner, bendix, shocker, T bracket, Hinglish names), any word order, the
// books' short forms (BKT), the part before its bolts and brackets, close words, spelling help, Sam's garage names; and our own
// items for this bike or every bike on top ("In our stock list", as on Bike Pharma's). The answers of the last searches are kept.
const FOUND = new Map();
const fKey = (b, q) => `${b.vb}|${b.vm}|${b.v}|${q.replace(/\s+/g, ' ').trim().toLowerCase()}`;
let fSeq = 0;
async function findGo() {
  const b = S.book, q = S.q.replace(/\s+/g, ' ').trim();
  if (!b || !q) return;
  const k = fKey(b, q);
  if (FOUND.has(k)) return paintRes();
  const seq = ++fSeq;
  S.ferr = null;
  paintRes();
  try {
    const r = await ask(`/__gate/api/fp/find?vb=${encodeURIComponent(b.vb)}&vm=${encodeURIComponent(b.vm)}&v=${b.v}&q=${encodeURIComponent(q)}`);
    if (r.off) throw new Error(r.msg || 'Find Part is not switched on here yet.');
    FOUND.set(k, r);
    if (FOUND.size > 40) FOUND.delete(FOUND.keys().next().value);
  } catch (e) { if (seq === fSeq) S.ferr = e; }
  if (seq === fSeq) paintRes();
}
function paintRes() { const res = $('#res'); if (res && S.book) res.innerHTML = S.q.trim() ? resHtml(S.book, S.q) : ''; }
// why the bike's catalogue has none of it (Bike Pharma's words)
function drumTxt(r, b) {
  const L = `${b.brand} ${b.vm}`;
  if (r.drum === 'belt') return `The ${L} has a belt drive (CVT), so its catalogue has no drive chain or sprockets. For it, search “drive belt”.`;
  if (r.drum === 'disc') return `The ${L} catalogue has disc brakes only: no brake shoes are listed for it. For its brakes, search “brake pad”.`;
  if (r.drum === 'drum') return `The ${L} catalogue has drum brakes only: no disc pads are listed for it. For its brakes, search “brake shoe”.`;
  if (r.drum === 'pn') return `“${r.q}” is not a part number in the ${L} catalogue. Check the number on the old part or its box.`;
  return '';
}
const shopFit = f => (f === 2 ? 'Made for this bike' : f === 1 ? 'Many bikes: check it fits' : '');
function shopRow(b, x, i, act) {
  const k = oKey(x), on = S.have.has(k);
  const add = !S.jc ? '' : on ? `<button class="btn sm add done" disabled>${ic('check')}Added</button>` : `<button class="btn sm pri add" data-a="${act || 'sadd'}" data-i="${i}">${ic('plus')}Add</button>`;
  return `<div class="pr o"><span class="pm"><b>${esc(x.n)}</b><small>${[x.pn ? `<span class="mono">${esc(x.pn)}</span>` : '', esc(shopFit(x.fit)), x.rack ? 'rack ' + esc(x.rack) : ''].filter(Boolean).join(' · ')}</small></span>
    <span class="ps">${stockHtml(x.st, '', 1)}${x.mrp ? `<small>MRP ${inr(x.mrp)}</small>` : ''}</span>${add}</div>`;
}
function resHtml(b, q) {
  const r = FOUND.get(fKey(b, q));
  if (!r) return S.ferr ? errHtml(S.ferr) : (S.fLast ? `<div class="wait"><span class="spin"></span>Searching…</div><div class="stale">${S.fLast}</div>` : wait('Searching…'));
  const shown = r.spell ? r.spell.q : r.q;
  const shop = r.shop && r.shop.length ? `<div class="sres-h"><b>In our stock list</b><small class="muted">${r.shop.length}</small></div><div class="plist">${r.shop.map((x, i) => shopRow(b, x, i)).join('')}</div>` : '';
  // Sam 19 Dec 2026: our items made for other bikes (in stock first; the first 8, then all), a part number in other catalogues,
  // and a number in no list at all pushed as it is
  const O = r.other || [], ON = S.othAll ? O.length : Math.min(O.length, 8);
  const oth = O.length ? `<div class="sres-h"><b>Our stock · other bikes</b><small class="muted">${O.length}${O.length >= 200 ? '+' : ''} · check it fits this bike</small></div><div class="plist">${O.slice(0, ON).map((x, i) => shopRow(b, x, i, 'xadd')).join('')}</div>`
    + (O.length > ON ? `<button class="btn sm" data-a="othall">Show ${O.length - ON} more of our stock</button>` : '') : '';
  const P = r.pnx || [];
  const pnxH = P.length ? `<div class="sres-h"><b>This number in other catalogues</b><small class="muted">${P.length}</small></div><div class="plist">${P.map(pnxRow).join('')}</div>` : '';
  const raw = String(r.q || '').toUpperCase().replace(/\s+/g, ''), rk = pk(raw);
  const pnA = S.jc && r.isPn && rk.length >= 4 && !r.hits.length && !(r.shop || []).length && !O.length && !P.length
    ? `<div class="otyped"><span>In no list? Push the number as it is: <b class="mono">${esc(raw)}</b></span>${S.have.has(rk) ? `<button class="btn sm add done" disabled>${ic('check')}Added</button>` : `<button class="btn sm pri" data-a="pnadd">${ic('plus')}Add part no.</button>`}</div>` : '';
  // Sam 19 Dec 2026 2:49 PM IST ("ग्रिप सेट लिखा, अगर वो ग्रिप सेट इन्वेंट्री में नहीं है तो ... खाली टेक्स्ट ही भेज सकता है"): the words
  // typed go to the job card's list as they are (Typed: Saniya puts the real part on the invoice), whatever the search found
  const tq = tText(r.q), tk = 'N' + pk(tq);
  const txtA = S.jc && !r.isPn && pk(tq).length >= 2
    ? `<div class="otyped"><span>Not in our stock? Send it as text: <b>“${esc(tq)}”</b></span>${S.have.has(tk) ? `<button class="btn sm add done" disabled>${ic('check')}Added</button>` : `<button class="btn sm pri" data-a="tadd">${ic('plus')}Send as text</button>`}</div>` : '';
  const spell = r.spell ? `<p class="note">Showing results for “${esc(r.spell.q)}” (you typed “${esc(r.q)}”).</p>` : '';
  const near = r.fuzzy ? `<p class="note">${r.kit ? 'No chain sprocket kit in this catalogue: it lists the drive chain and the sprockets as separate parts. Showing those.'
    : r.partial ? `Not every word of “${esc(shown)}” matched. Showing the closest parts.` : `No exact match for “${esc(shown)}”. Showing close matches.`}</p>` : '';
  let html;
  if (!r.hits.length) {
    const why = drumTxt(r, b);
    html = shop + oth + txtA + spell + `<div class="empty">${why ? esc(why) : `No part of the ${esc(b.brand)} ${esc(b.vm)} catalogue matched “${esc(shown)}”. Try another word or the part number.`}</div>` + pnxH + pnA;
  } else {
    const by = new Map(b.secs.map(s => [s.id, s]));
    html = shop + oth + txtA + spell + near + `<div class="sres-h"><b>${plural(r.total, 'part')} in the catalogue</b>${r.total > r.hits.length ? `<small class="muted">the best ${r.hits.length} shown: type more</small>` : ''}</div>
    <div class="plist">${r.hits.map(([id, n, row]) => rowHtml(b, by.get(id) || { id, n, p: [] }, row, { link: true })).join('')}</div>`;
  }
  S.fLast = html;
  return html;
}
function pnxRow(x, i) {
  const k = pk(x.pn), on = S.have.has(k), M = x.models || [];
  const add = !S.jc ? '' : on ? `<button class="btn sm add done" disabled>${ic('check')}Added</button>` : `<button class="btn sm pri add" data-a="padd" data-i="${i}">${ic('plus')}Add</button>`;
  const md = M.slice(0, 3).join(', ') + (M.length > 3 ? ` +${M.length - 3}` : '');
  return `<div class="pr o"><span class="pm"><b>${esc(x.n || x.pn)}</b><small>${[`<span class="mono">${esc(x.pn)}</span>`, esc(x.brand), esc(x.sec), esc(md)].filter(Boolean).join(' · ')}</small></span>
    <span class="ps">${stockHtml(x.st, x.rack || '', 1)}${x.mrp ? `<small>MRP ${inr(x.mrp)}</small>` : ''}</span>${add}</div>`;
}
function jcPost(x, k) {
  if (!S.jc || !inFrame || k.length < 3 || S.have.has(k)) return false;
  parent.postMessage({ bsJcAdd: x }, location.origin);
  S.have.add(k); paintRes(); return true;
}
function xAdd(i) {
  const r = S.book && FOUND.get(fKey(S.book, S.q)), x = r && r.other && r.other[i];
  if (x) jcPost({ pn: String(x.pn || '').slice(0, 40), n: String(x.n || '').slice(0, 200), mrp: Number(x.mrp) || 0, src: 'ours', sec: 'Our stock',
    st: typeof x.st === 'number' ? x.st : null, rack: String(x.rack || '').slice(0, 20) }, oKey(x));
}
function pAdd(i) {
  const r = S.book && FOUND.get(fKey(S.book, S.q)), x = r && r.pnx && r.pnx[i];
  if (x) jcPost({ pn: String(x.pn || '').slice(0, 40), n: String(x.n || x.pn || '').slice(0, 200), mrp: Number(x.mrp) || 0, src: 'dg',
    sec: [x.brand, x.sec].filter(Boolean).join(' · ').slice(0, 60), st: typeof x.st === 'number' ? x.st : null, rack: String(x.rack || '').slice(0, 20) }, pk(x.pn));
}
function pnAdd() {
  const r = S.book && FOUND.get(fKey(S.book, S.q)), raw = r ? String(r.q || '').toUpperCase().replace(/\s+/g, '').slice(0, 40) : '';
  if (pk(raw).length >= 4) jcPost({ pn: raw, n: 'Part no. ' + raw, src: 'dg', sec: 'Number typed: in no list', st: null }, pk(raw));
}
// the words of a search sent as they are (Sam 19 Dec 2:49 PM): the floor's box keeps them as a Typed line (key N + the words)
const tText = q => String(q || '').replace(/\s+/g, ' ').trim().slice(0, 60);
const TYPED_SEC = 'Typed in Find Part';
function tAdd() {
  const r = S.book && FOUND.get(fKey(S.book, S.q)), q = r ? tText(r.q) : '';
  if (pk(q).length >= 2) jcPost({ pn: '', n: q, src: 'typed', sec: TYPED_SEC }, 'N' + pk(q));
}
function sAdd(i) {
  const r = S.book && FOUND.get(fKey(S.book, S.q)), x = r && r.shop && r.shop[i];
  if (!x || !S.jc || !inFrame) return;
  const k = oKey(x);
  if (k.length < 3 || S.have.has(k)) return;
  parent.postMessage({ bsJcAdd: { pn: String(x.pn || '').slice(0, 40), n: String(x.n || '').slice(0, 200), mrp: Number(x.mrp) || 0, src: 'ours', sec: 'Our stock',
    st: typeof x.st === 'number' ? x.st : null, rack: String(x.rack || '').slice(0, 20) } }, location.origin);
  S.have.add(k); paintRes();
}

// ---------------- a section: its diagram and its parts -----------------------------------------------------------------------
// st: a number = in our parts list (0 or less: none left), null = not in our parts list; stk 0 = our parts list was not readable
function stockHtml(st, rack, stk) {
  const rk = rack ? ' · ' + esc(rack) : '';
  if (typeof st === 'number') return st > 0 ? `<span class="pill g">In stock ${st}${rk}</span>` : `<span class="pill o">Out of stock${rk}</span>`;
  return stk === 0 ? '<span class="pill">Stock not readable now</span>' : '<span class="pill">Not in inventory</span>';
}
function addHtml(r, sec) {
  if (!S.jc) return '';
  const k = pk(r[1]);
  if (k.length < 3) return '';
  const d = `data-k="${esc(k)}" data-pn="${esc(r[1])}" data-n="${esc(r[2])}" data-mrp="${Number(r[4]) || 0}" data-ref="${esc(r[0] || '')}" data-sec="${esc(sec || '')}"`
    + ` data-st="${typeof r[5] === 'number' ? r[5] : ''}" data-rack="${esc(r[6] || '')}"`;
  return S.have.has(k) ? `<button class="btn sm add done" ${d} disabled>${ic('check')}Added</button>`
    : `<button class="btn sm pri add" data-a="add" ${d}>${ic('plus')}Add</button>`;
}
// a part's line: o.i = its row in the section (a tap picks it), o.card = the picked part's card, o.link = a search result, o.hl = the part
// to mark (opened from a search)
function rowHtml(b, s, r, o) {
  o = o || {};
  const [ref, pn, n, q, mrp, st, rack, rem] = r, k = pk(pn), list = o.i != null && !o.card;
  const info = `<small><span class="mono">${esc(pn || '—')}</span>${q ? ' · Qty ' + esc(q) : ''}${rem ? ' · ' + esc(rem) : ''}${o.link ? ` · <u>${esc(s.n)}</u>` : ''}</small>`;
  const mid = o.link ? `<button class="go" data-a="sec" data-id="${esc(s.id)}" data-hl="${esc(k)}"><b>${esc(n)}</b>${info}</button>` : `<span class="pm"><b>${esc(n)}</b>${info}</span>`;
  const cls = 'pr' + (o.card ? ' pc' : '') + (list && S.sel === o.i ? ' on' : '') + (list && o.hl && o.hl === k ? ' hit' : '');
  return `<div class="${cls}"${list ? ` data-a="pick" data-i="${o.i}" tabindex="0"` : ''}><span class="ref">${esc(ref || '–')}</span>${mid}<span class="ps">${stockHtml(st, rack, b.stk)}${mrp ? `<small>MRP ${inr(mrp)}</small>` : ''}</span>${addHtml(r, s.n)}</div>`;
}
// the picked part, under the diagram (and under the big one)
function cardHtml(b, s) {
  const r = S.sel != null ? s.p[S.sel] : null;
  if (!r) return '';
  const miss = S.hs && S.hs.L.length && hsNorm(r[0]) && !S.hs.found.has(S.sel);
  return rowHtml(b, s, r, { card: true }) + (miss ? '<small class="pmiss">This Ref is not marked on the diagram: look for it there.</small>' : '');
}
function secHtml(b, s) {
  const i = b.secs.indexOf(s), prev = b.secs[i - 1], next = b.secs[i + 1], hl = (S.st && S.st.hl) || '';
  const dg = s.fi >= 0 && b.dgv
    ? `<div class="dg pic" id="dg"><div class="dgbox" data-a="zoom" role="button" tabindex="0" aria-label="Open the diagram bigger">
        <span class="dgi" id="dgi"><img id="dgimg" alt="Diagram: ${esc(s.n)}" src="${imgUrl(b, s.fi, 1)}"><span class="hsl" id="hsl"></span></span>
        <span class="ld" id="dgld"><span class="spin"></span>Clear picture…</span><span class="zb" title="Open the diagram bigger">${ic('zoom')}</span></div>
      <div class="hsbar" id="hsbar"></div><div class="pcard" id="pcard"${S.sel != null ? '' : ' hidden'}>${cardHtml(b, s)}</div></div>`
    : `<div class="dg"><div class="dgbox"><div class="ph">${ic('img')}<br>${esc(s.note || 'No diagram in the catalogue for this section.')}</div></div></div>`;
  return `<section class="sec">
    <nav class="crumb"><button data-a="tobike">${ic('back')}${esc(b.brand)} ${esc(b.vm)}</button><span>›</span><span>${esc(s.n)}</span></nav>
    <div class="sec-h"><span class="tag">${esc(s.tag)}</span><h2 class="grow">${esc(s.n)}</h2><span class="muted">${plural(s.np, 'part')}</span></div>
    ${s.other ? `<p class="note"><b>Picture from another book:</b> ${esc(s.other)}. This book has no picture of this section: check the part number in the list.</p>` : ''}
    <div class="lay">${dg}<div class="plist" id="plist">${s.p.map((r, j) => rowHtml(b, s, r, { i: j, hl })).join('')}</div></div>
    <div class="pn-nav">${prev ? `<button class="btn" data-a="sec" data-id="${esc(prev.id)}" data-swap="1">${ic('back')}${esc(prev.n)}</button>` : '<span></span>'}
      ${next ? `<button class="btn" data-a="sec" data-id="${esc(next.id)}" data-swap="1">${esc(next.n)}${ic('next')}</button>` : ''}</div>
  </section>`;
}
// the small picture is there at once (the grid had it); the screen copy (sharp at the section's size) comes after it, and the full
// picture only when the diagram is opened big (Sam 8 Dec 2026: Find Part was slow on Prasad's Android phone)
function fullPic(b, s) {
  const el = $('#dgimg'); if (!el) return;
  const u = imgUrl(b, s.fi, 2), im = new Image();
  im.onload = () => { if ($('#dgimg') !== el) return; el.src = u; el.dataset.sharp = '1'; const ld = $('#dgld'); if (ld) ld.remove(); };
  im.onerror = () => { const ld = $('#dgld'); if (ld && $('#dgimg') === el) ld.innerHTML = 'The picture did not load: tap to try again'; el.dataset.retry = '1'; };
  im.src = u;
}
// the diagram's box takes the picture's shape, so the numbers' boxes sit on the numbers
function fitPic(im) {
  const w = im.naturalWidth, h = im.naturalHeight, box = $('#dgi');
  if (!w || !h || !box || !box.contains(im)) return;
  box.style.aspectRatio = `${w} / ${h}`;
  box.style.width = `min(100%, calc(var(--dgh) * ${(w / h).toFixed(4)}))`;
  box.classList.add('fit');
  if (S.hlPending) { S.hlPending = false; if (S.sel != null) scrollRow(S.sel, true); }
}
// a part's buttons after a change of the job card's list
function paintAdds() {
  document.querySelectorAll('.add[data-k]').forEach(btn => {
    const k = btn.dataset.k, on = S.have.has(k);
    if (on === btn.classList.contains('done')) return;
    const x = btn.dataset, t = document.createElement('template');
    t.innerHTML = addHtml([x.ref || '', x.pn || k, x.n || '', '', Number(x.mrp) || 0, x.st === '' || x.st == null ? null : Number(x.st), x.rack || ''], x.sec || '');
    if (t.content.firstElementChild) btn.replaceWith(t.content.firstElementChild);
  });
}
function add(btn) {
  if (!S.jc || !inFrame) return;
  const pn = String(btn.dataset.pn || ''), k = pk(pn);
  if (k.length < 3) return;
  const x = btn.dataset;
  parent.postMessage({ bsJcAdd: { pn: pn.slice(0, 40), n: String(x.n || '').slice(0, 200), mrp: Number(x.mrp) || 0, vb: S.book ? S.book.vb : '', src: 'dg',
    ref: String(x.ref || '').slice(0, 12), sec: String(x.sec || '').slice(0, 60), st: x.st === '' || x.st == null ? null : Number(x.st), rack: String(x.rack || '').slice(0, 20) } }, location.origin);
  S.have.add(k); paintAdds();
}

// ---------------- a job card's tabs: This bike's diagrams, Our stock ---------------------------------------------------------------
const tabsHtml = () => (S.jc ? `<div class="tabs" role="tablist"><button class="tab${S.tab === 'ours' ? '' : ' on'}" role="tab" aria-selected="${S.tab !== 'ours'}" data-a="tab" data-t="dg">This bike's diagrams</button>`
  + `<button class="tab${S.tab === 'ours' ? ' on' : ''}" role="tab" aria-selected="${S.tab === 'ours'}" data-a="tab" data-t="ours">Our stock</button></div>` : '');
// Our stock: the key of an item in the job card's list (its part number, else N + its name: the floor's box keeps the same)
const oKey = x => (pk(x.pn).length >= 3 ? pk(x.pn) : 'N' + pk(x.n));
function oRow(x, i) {
  const k = oKey(x), on = S.have.has(k);
  return `<div class="pr o"><span class="pm"><b>${esc(x.n)}</b><small>${x.pn ? `<span class="mono">${esc(x.pn)}</span> · ` : ''}ID ${esc(x.id)}${x.rack ? ' · rack ' + esc(x.rack) : ''}</small></span>
    <span class="ps">${stockHtml(x.st, '', 1)}${x.mrp ? `<small>MRP ${inr(x.mrp)}</small>` : ''}</span>
    ${on ? `<button class="btn sm add done" disabled>${ic('check')}Added</button>` : `<button class="btn sm pri add" data-a="oadd" data-i="${i}">${ic('plus')}Add</button>`}</div>`;
}
function oursRes() {
  const q = S.oq.trim(), r = S.ours;
  if (q.length < 2) return '<p class="muted" style="margin:0">Type 2 or more letters: the name, the part number or the bar code.</p>';
  let list;
  if (S.oerr) list = errHtml(S.oerr, 'ours');
  else if (!r || r.q !== q) list = wait('Searching our stock…');
  else if (!r.lines.length) list = `<div class="empty">Nothing in our stock has "${esc(q)}" in its name or number.</div>`;
  else list = `<div class="plist">${r.lines.map(oRow).join('')}</div>${r.more ? `<small class="muted">The first ${r.lines.length} of ${r.n} shown: type more of the name.</small>` : ''}`;
  // a part number is pushed as it is; words are sent as text (Sam 19 Dec 2:49 PM IST: "खाली टेक्स्ट ही भेज सकता है")
  const raw = q.toUpperCase().replace(/\s+/g, ''), rk = pk(raw), isNo = oNo(q), tq = tText(q), done = S.have.has(isNo ? rk : 'N' + pk(tq));
  const btn = lbl => (done ? `<button class="btn sm add done" disabled>${ic('check')}Added</button>` : `<button class="btn sm" data-a="otyped">${ic('plus')}${lbl}</button>`);
  return list + (isNo ? `<div class="otyped"><span>Not in our stock? Push the number as it is: <b class="mono">${esc(raw)}</b></span>${btn('Add part no.')}</div>`
    : `<div class="otyped"><span>Not in our stock either? Send it as text: <b>“${esc(tq)}”</b></span>${btn('Send as text')}</div>`);
}
// Our stock tab: what is typed is a part number (4 or more letters and digits, a digit, no space), else words
const oNo = q => { const k = pk(q); return k.length >= 4 && /\d/.test(k) && !/\s/.test(String(q || '').trim()); };
function oursHtml() {
  return `<section class="ours"><p class="muted" style="margin:0">For parts with no diagram: oil, consumables, and Suzuki (no Suzuki catalogue yet).</p>
    <div class="srch">${ic('search')}<input id="oq" data-i="oq" value="${esc(S.oq)}" placeholder="Search our stock: name, part number or bar code" autocomplete="off" enterkeyhint="search" spellcheck="false" maxlength="60">
      <button class="x" data-a="clearoq" aria-label="Clear the search"${S.oq ? '' : ' hidden'}>×</button></div>
    <div id="ores">${oursRes()}</div></section>`;
}
function paintOurs() {
  if (!(S.jc && S.tab === 'ours')) return;
  const el = $('#ores'), x = app.querySelector('.ours .x');
  if (el) el.innerHTML = oursRes(); else render();
  if (x) x.hidden = !S.oq;
}
async function oursLoad() {
  const q = S.oq.trim(), seq = ++S.oseq;
  S.oerr = null;
  if (q.length < 2) return paintOurs();
  paintOurs();
  try { const r = await ask(`/__gate/api/fp/ours?jc=${S.jc}&q=${encodeURIComponent(q)}`); if (seq === S.oseq) S.ours = r; }
  catch (e) { if (seq === S.oseq) S.oerr = e; }
  if (seq === S.oseq) paintOurs();
}
function oAdd(x, typed) {
  if (!S.jc || !inFrame) return;
  const k = typed ? 'N' + pk(x.n) : oKey(x);
  if (k.length < 3 || S.have.has(k)) return;
  parent.postMessage({ bsJcAdd: typed ? { pn: '', n: String(x.n).slice(0, 200), src: 'typed', sec: TYPED_SEC }
    : { pn: String(x.pn || '').slice(0, 40), n: String(x.n || '').slice(0, 200), mrp: Number(x.mrp) || 0, src: 'ours', sec: 'Our stock', st: typeof x.st === 'number' ? x.st : null, rack: String(x.rack || '').slice(0, 20) } }, location.origin);
  S.have.add(k); paintOurs();
}

// ---------------- the numbers on the diagram (as Bike Pharma's page shows them) --------------------------------------------------
// the server answers { tx: the numbers in a PDF page's own text, toks: Bike Pharma's places, lo: its unsure ones, ed: its Admin's
// fixes, off }; each place is [number, x0, y0, x1, y1], fractions of the picture
const NUMS = new Map();
function numsGet(b, fi) {
  const k = `${b.vb}|${fi}|${b.dgv}`;
  if (NUMS.has(k)) return NUMS.get(k);
  const p = ask(`/__gate/api/fp/nums?vb=${encodeURIComponent(b.vb)}&fi=${fi}&v=${encodeURIComponent(b.dgv)}`, null, 90000);
  NUMS.set(k, p);
  const drop = () => { if (NUMS.get(k) === p) NUMS.delete(k); };
  p.then(d => { if (d && d.off === 'busy') setTimeout(drop, 15000); }, drop);
  return p;
}
const hsNorm = r => String(r == null ? '' : r).toUpperCase().replace(/\s+/g, '');
const SUBREF = /^(\d+)(?:[A-Z]|-\d+)$/;    // 12A, 1-1: the diagram may print only 12, 1
function hsBuild(s, d) {
  const refs = [...new Set(s.p.map(r => hsNorm(r[0])).filter(Boolean))], tx = Array.isArray(d.tx) ? d.tx : [];
  const need = refs.filter(r => /^\d/.test(r)), have = new Set(tx.map(t => hsNorm(t[0])));
  let toks;
  // the page's own text when it has at least half of the list's numbers; else Bike Pharma's places with it, and an unsure place
  // only for a number of this list not found yet
  if (tx.length && need.filter(r => have.has(r)).length >= Math.max(1, need.length * 0.5)) toks = tx;
  else {
    toks = (Array.isArray(d.toks) ? d.toks : []).concat(tx);
    const R = new Set(refs); refs.forEach(r => { const m = SUBREF.exec(r); if (m) R.add(m[1]); });
    const got = new Set(toks.map(t => hsNorm(t[0])));
    for (const t of Array.isArray(d.lo) ? d.lo : []) { const r = hsNorm(t[0]); if (R.has(r) && !got.has(r)) { got.add(r); toks = toks.concat([t]); } }
  }
  let L = toks.map(t => ({ t: hsNorm(t[0]), b: t.slice(1, 5).map(Number) }));
  for (const e of Array.isArray(d.ed) ? d.ed : []) {
    if (e.a === 'add') L.push({ t: hsNorm(e.t), b: e.b.map(Number) });
    else if (e.a === 'del') { const [x, y] = e.p; L = L.filter(o => !(x >= o.b[0] - 0.004 && x <= o.b[2] + 0.004 && y >= o.b[1] - 0.004 && y <= o.b[3] + 0.004)); }
  }
  // which rows a number means: its Ref; a Ref the diagram prints without its letter or sub-number goes with that number
  const by = new Map(), put = (k, i) => { if (!by.has(k)) by.set(k, []); if (!by.get(k).includes(i)) by.get(k).push(i); };
  s.p.forEach((r, i) => { const k = hsNorm(r[0]); if (k) put(k, i); });
  const on = new Set(L.map(o => o.t));
  s.p.forEach((r, i) => { const k = hsNorm(r[0]), m = SUBREF.exec(k); if (m && !on.has(k)) put(m[1], i); });
  L = L.filter(o => by.has(o.t) && o.b.every(v => Number.isFinite(v)) && o.b[2] > o.b[0] && o.b[3] > o.b[1] && o.b[2] > 0 && o.b[3] > 0 && o.b[0] < 1 && o.b[1] < 1);
  const found = new Set(); L.forEach(o => by.get(o.t).forEach(i => found.add(i)));
  return { L, by, found };
}
function hsBoxes(H, s) {
  return H.L.map(o => {
    const rows = H.by.get(o.t) || [], on = S.sel != null && rows.includes(S.sel), c = v => Math.min(1, Math.max(0, v));
    const x0 = c(o.b[0]), y0 = c(o.b[1]), x1 = c(o.b[2]), y1 = c(o.b[3]), r = s && s.p[rows[0]];
    return `<button type="button" class="hs${on ? ' on' : ''}" data-a="hs" data-t="${esc(o.t)}" style="left:${(x0 * 100).toFixed(2)}%;top:${(y0 * 100).toFixed(2)}%;width:${((x1 - x0) * 100).toFixed(2)}%;height:${((y1 - y0) * 100).toFixed(2)}%" aria-label="Ref ${esc(o.t)}${r ? ': ' + esc(r[2]) : ''}"></button>`;
  }).join('');
}
function hsPaint() {
  const s = curSec(), h = S.hs && s ? hsBoxes(S.hs, s) : '';
  const a = $('#hsl'); if (a) a.innerHTML = h;
  const z = $('#zoom-hs'); if (z) z.innerHTML = Z.open ? h : '';
}
function hsWire(b, s) {
  const bar = $('#hsbar'); if (!bar) return;
  const tok = S.tok, withRef = s.p.filter(r => hsNorm(r[0])).length;
  if (!withRef) { bar.hidden = true; return; }      // no Ref in the list: nothing to mark
  bar.innerHTML = '<span class="spin"></span>Reading the numbers on the diagram…';
  numsGet(b, s.fi).then(d => {
    if (tok !== S.tok) return;
    if (!d || d.off === true) { bar.hidden = true; return; }
    S.hs = hsBuild(s, d); hsPaint();
    const c = $('#pcard'); if (c && S.sel != null) c.innerHTML = cardHtml(b, s);
    const n = s.p.filter((r, i) => hsNorm(r[0]) && S.hs.found.has(i)).length;
    if (S.hs.L.length) bar.innerHTML = `<span><b>${n} of ${withRef}</b> parts marked. Tap a number to see its part.</span>`;
    else if (d.off === 'busy') { bar.innerHTML = '<span class="spin"></span>Reading the numbers on the diagram, a moment…'; setTimeout(() => { if (tok === S.tok) hsWire(b, s); }, 16000); }
    else bar.textContent = 'The numbers of this diagram are not marked yet: match the Ref in the list.';
  }, () => { if (tok === S.tok) bar.innerHTML = 'Could not read the numbers just now. <button class="lnk" data-a="hsagain">Try again</button>'; });
}
// pick a part: its row lights up, its number on the diagram too, and its card comes under the diagram
function pick(i, from) {
  const s = curSec(); if (!s || !s.p[i]) return;
  S.sel = i;
  app.querySelectorAll('#plist .pr.on').forEach(x => x.classList.remove('on'));
  const row = app.querySelector(`#plist .pr[data-i="${i}"]`); if (row) row.classList.add('on');
  document.querySelectorAll('.hs').forEach(x => { const rows = S.hs && S.hs.by.get(x.dataset.t); x.classList.toggle('on', !!rows && rows.includes(i)); });
  const c = $('#pcard'); if (c) { c.innerHTML = cardHtml(S.book, s); c.hidden = false; }
  zCard();
  if (from === 'dg') scrollRow(i, false);
}
// a number tapped: its part; the same number again: the next part with that number
function hsTap(t) {
  const rows = S.hs && S.hs.by.get(t.dataset.t); if (!rows || !rows.length) return;
  pick(rows[(rows.indexOf(S.sel) + 1) % rows.length], 'dg');
}
// the picked row in sight in the list beside the diagram (a computer); on a phone the diagram stays on top with the picked part's
// card under it, so the list stays where it is
function scrollRow(i, now) {
  const row = app.querySelector(`#plist .pr[data-i="${i}"]`); if (!row) return;
  if ($('#dg') && window.innerWidth < 1000) return;
  row.scrollIntoView({ block: 'center', behavior: now || calm() ? 'auto' : 'smooth' });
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
async function pickModel(vb, vm, q, pn) {
  S.err = '';
  if (S.jc) {
    app.innerHTML = wait('Opening the book…');
    try { S.d = await ask('/__gate/api/fp/pick', { jc: S.jc, vb, vm }); }
    catch (e) { S.err = e; render(); return; }
    return jcShow();
  }
  S.q = q || '';
  go({ v: 'bike', b: pn ? { vb, vm, v: -1, pn } : { vb, vm, v: -1 } });   // pn: the newest book that has this part
}

// ---------------- the menu's start: a vehicle number, a part number, or the brand and the model ---------------------------
const REG = /^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}|\d{2}BH\d{4}[A-Z]{1,2})$/;
function homeHtml() {
  return `<section class="home">
    <div><h1>Find Part</h1><p class="muted" style="margin:4px 0 0">A vehicle number or a part number, or pick the brand and the model.</p></div>
    <form class="look" id="look" autocomplete="off"><input id="lk" data-i="look" value="${esc(S.look)}" placeholder="KA17AB1234 or a part number" autocapitalize="characters" spellcheck="false" enterkeyhint="search" maxlength="40">
      <button class="btn pri" type="submit">${ic('search')}Search</button></form>
    <div id="lkout">${S.busy ? wait(S.busy) : S.err ? errHtml(S.err, 'look') : S.msg ? `<p class="note">${esc(S.msg)}</p>` : S.any ? anyHtml() : ''}</div>
    ${S.d && S.d.pick && !S.jc ? pickHtml() : `${brandsHtml()}${modelsHtml()}`}
  </section>`;
}
async function look(text) {
  const t = pk(text); S.look = String(text || '').trim(); S.err = ''; S.msg = ''; S.any = null; S.anyc = null; S.anyAll = false; S.anyMore = new Set(); anySeq++;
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
  // Sam 14 Dec 4:47 PM IST ("v bracket" here gave only "Pick the brand below"): a part name or a mechanic's word, also with a
  // size ("clutch plate 150"), is looked for in our stock for every bike, as Bike Pharma's search with no bike; a number as before
  const words = S.look.split(/\s+/);
  if (!/\d/.test(t) || (words.length > 1 && words.some(w => /^[a-z]{3,}$/i.test(w)))) return anyLook(S.look, /\d/.test(t) ? t : '');
  return pnLook(t);
}
async function pnLook(t) {
  S.busy = 'Looking for the part number…'; render();
  try { const r = await ask(`/__gate/api/fp/pn?q=${encodeURIComponent(t)}`); S.busy = ''; if (r.off) { S.msg = r.msg; return render(); } S.pn = r; go({ v: 'pn' }); }
  catch (e) { S.busy = ''; S.err = e; render(); }
}
// pn: the words had a number too; found nothing by name, they are tried as a part number
// Sam 14 Dec 6:09 PM IST ("catlogs ko read nahi kar raha hai"): every brand's catalogue too, as Bike Pharma's Find Part with no bike;
// our stock shows first (it is quick), the catalogues' lines when they are in
let anySeq = 0;
async function anyLook(text, pn) {
  const seq = anySeq;
  S.busy = 'Looking in our stock…'; render();
  const cat = ask(`/__gate/api/fp/anycat?q=${encodeURIComponent(text)}`, null, 60000).then(c => c, e => ({ err: e }));
  try {
    const r = await ask(`/__gate/api/fp/any?q=${encodeURIComponent(text)}`); S.busy = '';
    if (seq !== anySeq) return;
    if (r.off) { S.msg = r.msg; return render(); }
    S.any = r; render();
  } catch (e) { S.busy = ''; if (seq === anySeq) { S.err = e; render(); } return; }
  const c = await cat;
  if (seq !== anySeq || !S.any) return;
  // the words had a number too and nothing has that name: they are tried as a part number
  if (pn && !S.any.shop.length && (c.err || !c.lines || !c.lines.length)) return pnLook(pn);
  S.anyc = c; render();
}
async function anyCatMore() {
  const c = S.anyc, seq = anySeq;
  if (!c || !c.lines) return;
  S.anycBusy = true; render();
  try { const r = await ask(`/__gate/api/fp/anycat?q=${encodeURIComponent(S.any.q)}&n=${c.lines.length + 40}`, null, 60000); if (seq === anySeq) S.anyc = r; }
  catch (e) { if (seq === anySeq) S.anyc = { ...c, moreErr: e.message }; }
  S.anycBusy = false; render();
}
function anyHtml() {
  const r = S.any, c = S.anyc, shown = (c && c.spell ? c.spell.q : '') || (r.spell ? r.spell.q : r.q);
  const sh = S.anyAll ? r.shop : r.shop.slice(0, 6);
  const rows = sh.map(x => `<div class="pr o"><span class="pm"><b>${esc(x.n)}</b><small>${[x.pn ? `<span class="mono">${esc(x.pn)}</span>` : '', x.md ? 'For ' + esc(x.md) : '', x.rack ? 'rack ' + esc(x.rack) : ''].filter(Boolean).join(' · ')}</small></span>
    <span class="ps">${stockHtml(x.st, '', 1)}${x.mrp ? `<small>MRP ${inr(x.mrp)}</small>` : ''}</span></div>`).join('');
  const stock = r.shop.length ? `<div class="sres-h"><b>In our stock list</b><small class="muted">${r.total > sh.length ? `${sh.length} of ${r.total}` : r.total}</small></div><div class="plist">${rows}</div>
      ${r.shop.length > 6 ? `<div class="row" style="margin:6px 0 0"><button class="btn sm" data-a="anyall">${S.anyAll ? 'Show fewer' : `Show all ${r.shop.length}`}</button></div>` : ''}`
    : `<div class="empty">“${esc(r.q)}” is not in our stock list by that name.</div>`;
  let cat;
  if (!c) cat = `<div class="sres-h" style="margin-top:14px"><b>In the catalogues</b></div>${wait('Looking in every brand’s catalogue…')}`;
  else if (c.err) cat = `<div class="sres-h" style="margin-top:14px"><b>In the catalogues</b></div>${errHtml(c.err, 'anycat')}`;
  else if (c.off) cat = `<p class="note">${esc(c.msg || '')}</p>`;
  else {
    const lines = c.lines.map((x, i) => {
      const open = S.anyMore.has(i), ms = open ? x.models : x.models.slice(0, 8);
      return `<div class="pr"><span class="ref">${esc(x.brand.slice(0, 3).toUpperCase())}</span><span class="pm"><b>${esc(x.n)}</b>
        <small>${x.pn ? `<span class="mono">${esc(x.pn)}</span> · ` : ''}${esc(x.brand)}${x.sec ? ' · ' + esc(x.sec) : ''}</small>
        ${ms.length ? `<span class="row" style="margin-top:4px">${ms.map(m => `<button class="btn sm" data-a="model" data-vb="${esc(x.vb)}" data-vm="${esc(m)}" data-pq="${esc(x.pn || shown)}" data-pn="${esc(x.pn || '')}">${esc(m)}</button>`).join('')}${x.nm > ms.length ? (open ? `<small class="muted">+${x.nm - ms.length} more: pick the bike below</small>` : `<button class="btn sm" data-a="anymods" data-i="${i}">+${x.nm - ms.length} more</button>`) : ''}</span>` : '<small class="muted">On no bike of the list</small>'}</span>
        <span class="ps">${stockHtml(x.st, x.rack, c.stk)}${x.mrp ? `<small>MRP ${inr(x.mrp)}</small>` : ''}</span></div>`;
    }).join('');
    cat = `<div class="sres-h" style="margin-top:14px"><b>In the catalogues</b><small class="muted">${c.total > c.lines.length ? `first ${c.lines.length} of ${c.total}` : c.total}</small></div>
      ${c.spell && c.spell.q !== String(r.q).toUpperCase() ? `<p class="note">Showing the catalogues’ “${esc(c.spell.q)}” (you typed “${esc(r.q)}”).</p>` : ''}
      ${c.drop ? `<p class="note">No catalogue writes “${esc(c.drop.join(', '))}” as a word. Showing the lines for “${esc(c.left)}”.</p>`
        : c.kit ? '<p class="note">No chain sprocket kit here: the catalogues list the drive chain and the sprockets as separate parts. Showing those.</p>'
        : c.partial ? `<p class="note">Not every word of “${esc(shown)}” matched. Showing the closest parts.</p>` : ''}
      ${c.fail && c.fail.length ? `<p class="note">${esc(c.fail.join(', '))}: the catalogue did not answer just now. <button class="btn sm" data-a="anycat">Try again</button></p>` : ''}
      ${c.lines.length ? `<p class="muted" style="margin:0">Tap a bike to open its diagram with this part.</p><div class="plist">${lines}</div>` : `<div class="empty">“${esc(r.q)}” is in no catalogue by that name. Try another word, or the part number.</div>`}
      ${c.total > c.lines.length ? `<div class="row" style="margin:6px 0 0">${S.anycBusy ? wait('Reading more…') : `<button class="btn sm" data-a="anycatmore">Show ${Math.min(40, c.total - c.lines.length)} more</button>`}${c.moreErr ? `<small class="muted">${esc(c.moreErr)}</small>` : ''}</div>` : ''}`;
  }
  return `${r.spell ? `<p class="note">Showing results for “${esc(r.spell.q)}” (you typed “${esc(r.q)}”).</p>` : ''}${stock}${cat}
    <p class="muted" style="margin:10px 0 0">Or pick the brand and the model below: the bike opens with “${esc(shown)}”.</p>`;
}
function pnHtml() {
  const r = S.pn || { q: '', lines: [] };
  const lines = r.lines.map(x => {
    const ms = x.vb ? x.models.slice(0, 8) : [];
    return `<div class="pr"><span class="ref">${esc((x.brand || x.vb).slice(0, 3).toUpperCase())}</span><span class="pm"><b>${esc(x.n || x.pn)}</b>
      <small><span class="mono">${esc(x.pn)}</span> · ${esc(x.brand || x.vb)}${x.sec ? ' · ' + esc(x.sec) : ''}${x.q ? ' · Qty ' + esc(x.q) : ''}</small>
      ${ms.length ? `<span class="row" style="margin-top:4px">${ms.map(m => `<button class="btn sm" data-a="model" data-vb="${esc(x.vb)}" data-vm="${esc(m)}" data-pq="${esc(x.pn)}" data-pn="${esc(x.pn)}">${esc(m)}</button>`).join('')}${x.models.length > ms.length ? `<small class="muted">+${x.models.length - ms.length} more</small>` : ''}</span>` : ''}</span>
      <span class="ps">${stockHtml(x.st, x.rack, r.stk)}${x.mrp ? `<small>MRP ${inr(x.mrp)}</small>` : ''}</span></div>`;
  });
  return `<section class="home"><nav class="crumb"><button data-a="home">${ic('back')}Find Part</button><span>›</span><span class="mono">${esc(r.q)}</span></nav>
    <h2>${r.lines.length ? plural(r.lines.length, 'line') + ' found' : 'Not found'}</h2>
    ${r.twin ? `<p class="note">Found as <span class="mono">${esc(r.twin)}</span>, the same part with or without its last S.</p>` : ''}
    ${r.lines.length ? `<p class="muted" style="margin:0">Tap a bike to open its diagram with this part.</p><div class="plist">${lines.join('')}</div>` : '<div class="empty">No catalogue has this part number. Check the number.</div>'}</section>`;
}

// ---------------- the job card's bike ---------------------------------------------------------------------------------------
function jcShow() {
  const d = S.d;
  // Our stock first when the bike has no diagrams here: Find Part off, a maker not in the catalogue, a book with no sections
  if (d.off || (d.pick && d.pick.other) || (d.book && !(d.book.secs && d.book.secs.length))) S.tab = 'ours';
  if (d.off) return go({ v: 'off' }, true);
  if (d.bike && d.book) { S.book = d.book; S.q = ''; return go({ v: 'bike', b: bkOf(d.book) }, true); }
  go({ v: 'pick' }, true);
  brands().then(render, () => {});
}
async function jcLoad() {
  try { S.d = await ask(`/__gate/api/fp/jc?jc=${S.jc}`); jcShow(); }
  catch (e) { app.innerHTML = errHtml(e, 'reload'); }
}

// ---------------- the diagram, big: drag, pinch, wheel, double tap; its numbers too ------------------------------------------
// the picture and its numbers move together (#zoom-pic, the picture's own size); --zs keeps the boxes' lines thin when it is big
const Z = { s: 1, x: 0, y: 0, w: 0, h: 0, pts: new Map(), d0: 0, s0: 1, open: false, mv: 0, first: false };
const zin = () => $('#zoom-in'), zimg = () => $('#zoom-img'), zpic = () => $('#zoom-pic');
function zApply() { const p = zpic(); p.style.transform = `translate(${Z.x}px,${Z.y}px) scale(${Z.s})`; p.style.setProperty('--zs', Z.s.toFixed(4)); }
function zFit() {
  const box = zin().getBoundingClientRect(); if (!Z.w || !box.width) return;
  Z.s = Math.min(box.width / Z.w, box.height / Z.h, 4); Z.x = (box.width - Z.w * Z.s) / 2; Z.y = (box.height - Z.h * Z.s) / 2; zApply();
}
function zBy(f, cx, cy) {
  if (!Z.w) return;
  const box = zin().getBoundingClientRect(), fit = Math.min(box.width / Z.w, box.height / Z.h);
  const s = Math.min(Math.max(Z.s * f, Math.min(fit, 1) * 0.5), 8);
  if (cx == null) { cx = box.width / 2; cy = box.height / 2; }
  Z.x = cx - (cx - Z.x) * (s / Z.s); Z.y = cy - (cy - Z.y) * (s / Z.s); Z.s = s; zApply();
}
function zCard() {
  const c = $('#zoom-card'); if (!c) return;
  const s = curSec(), h = Z.open && s && S.book ? cardHtml(S.book, s) : '';
  c.innerHTML = h; c.hidden = !h;
}
function zOpen() {
  const el = $('#dgimg'), b = S.book, s = curSec();
  if (!el || !s) return;
  if (el.dataset.retry) { delete el.dataset.retry; const ld = $('#dgld'); if (ld) ld.innerHTML = '<span class="spin"></span>Clear picture…'; fullPic(b, s); return; }
  const im = zimg(), pic = zpic(); Z.open = true; Z.first = true; Z.w = 0; Z.h = 0;
  const zt = `${s.tag} · ${s.n}`; $('#zoom-t').textContent = zt + ' · full quality…'; $('#zoom').hidden = false;
  im.onload = () => {
    const w = im.naturalWidth, h = im.naturalHeight; if (!Z.open || !w || !h) return;
    if (Z.w && w !== Z.w) Z.s *= Z.w / w;          // the full picture took the smaller one's place: the same size on the screen
    Z.w = w; Z.h = h; pic.style.width = w + 'px'; pic.style.height = h + 'px';
    if (Z.first) { Z.first = false; zFit(); } else zApply();
  };
  im.src = el.src;
  if (im.complete && im.naturalWidth) im.onload();
  const u = imgUrl(b, s.fi), f = new Image();
  f.onload = () => { if (!Z.open || $('#zoom-t').textContent.indexOf(zt) !== 0) return; im.src = u; $('#zoom-t').textContent = zt; };
  f.onerror = () => { if (Z.open && $('#zoom-t').textContent.indexOf(zt) === 0) $('#zoom-t').textContent = zt; };
  f.src = u;
  hsPaint(); zCard();
  history.pushState({ ...S.st, zoom: 1 }, '');
}
function zClose(fromHistory) {
  if (!Z.open) return;
  Z.open = false; $('#zoom').hidden = true; zimg().removeAttribute('src');
  const zh = $('#zoom-hs'); if (zh) zh.innerHTML = '';
  const zc = $('#zoom-card'); if (zc) { zc.hidden = true; zc.innerHTML = ''; }
  if (!fromHistory && history.state && history.state.zoom) history.back();
}
(() => {
  const el = zin();
  el.addEventListener('pointerdown', e => {
    if (!e.target.closest('.hs')) el.setPointerCapture(e.pointerId);      // a number keeps its tap
    if (!Z.pts.size) Z.mv = 0;
    Z.pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (Z.pts.size === 2) { const [a, b] = [...Z.pts.values()]; Z.d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); Z.s0 = Z.s; }
  });
  el.addEventListener('pointermove', e => {
    if (!Z.pts.has(e.pointerId)) return;
    const was = Z.pts.get(e.pointerId); Z.pts.set(e.pointerId, [e.clientX, e.clientY]);
    Z.mv += Math.abs(e.clientX - was[0]) + Math.abs(e.clientY - was[1]);
    if (Z.pts.size === 1) { Z.x += e.clientX - was[0]; Z.y += e.clientY - was[1]; zApply(); return; }
    const [a, b] = [...Z.pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), box = el.getBoundingClientRect();
    if (Z.d0 > 0) zBy((Z.s0 * d / Z.d0) / Z.s, (a[0] + b[0]) / 2 - box.left, (a[1] + b[1]) / 2 - box.top);
  });
  const up = e => { Z.pts.delete(e.pointerId); if (Z.pts.size < 2) Z.d0 = 0; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', e => { e.preventDefault(); const box = el.getBoundingClientRect(); zBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - box.left, e.clientY - box.top); }, { passive: false });
  el.addEventListener('dblclick', e => { if (e.target.closest('.hs')) return; const box = el.getBoundingClientRect(); zBy(2, e.clientX - box.left, e.clientY - box.top); });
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
  if (a === 'tab') { const v = t.dataset.t === 'ours' ? 'ours' : 'dg'; if (v === S.tab) return; S.tab = v; render(); window.scrollTo(0, 0); if (v === 'ours') { const i = $('#oq'); if (i && !matchMedia('(pointer: coarse)').matches) i.focus(); } return; }
  if (a === 'oadd') { const x = S.ours && S.ours.lines[Number(t.dataset.i)]; if (x) oAdd(x, false); return; }
  if (a === 'sadd') return sAdd(Number(t.dataset.i));
  if (a === 'xadd') return xAdd(Number(t.dataset.i));
  if (a === 'padd') return pAdd(Number(t.dataset.i));
  if (a === 'pnadd') return pnAdd();
  if (a === 'othall') { S.othAll = true; return paintRes(); }
  if (a === 'tadd') return tAdd();
  if (a === 'otyped') {   // Our stock tab: a part number as it is, else the words as text
    const raw = S.oq.toUpperCase().replace(/\s+/g, '').slice(0, 40), tq = tText(S.oq);
    if (oNo(S.oq)) { if (S.jc && inFrame && !S.have.has(pk(raw))) { parent.postMessage({ bsJcAdd: { pn: raw, n: 'Part no. ' + raw, src: 'dg', sec: 'Number typed: in no list', st: null } }, location.origin); S.have.add(pk(raw)); paintOurs(); } }
    else if (pk(tq).length >= 2) oAdd({ n: tq }, true);
    return;
  }
  if (a === 'clearoq') { S.oq = ''; S.ours = null; const i = $('#oq'); if (i) { i.value = ''; i.focus(); } return oursLoad(); }
  if (a === 'ours') return oursLoad();
  if (a === 'pick') return pick(Number(t.dataset.i), 'list');
  if (a === 'hs') { if (Z.open && Z.mv > 8) return; return hsTap(t); }       // a drag of the big diagram is not a tap
  if (a === 'hsagain') { const s = curSec(); if (s && S.book) hsWire(S.book, s); return; }
  if (a === 'zoom') return zOpen();
  if (a === 'zclose') return zClose(false);
  if (a === 'zin') return zBy(1.4);
  if (a === 'zout') return zBy(1 / 1.4);
  if (a === 'zfit') return zFit();
  if (a === 'clearq') { S.q = ''; const q = $('#q'); if (q) { q.value = ''; q.focus(); } return paintSearch(); }
  if (a === 'reload') { app.innerHTML = wait('Opening…'); return S.jc ? jcLoad() : show(S.st || { v: 'home' }); }
  if (a === 'look') return look(S.look);
  if (a === 'anyall') { S.anyAll = !S.anyAll; return render(); }
  if (a === 'anymods') { S.anyMore.add(Number(t.dataset.i)); return render(); }
  if (a === 'anycatmore') return anyCatMore();
  if (a === 'anycat') return look(S.look);
  if (a === 'home') { S.d = null; S.err = ''; S.msg = ''; return go({ v: 'home' }); }
  if (a === 'brand') { S.vb = S.vb === t.dataset.vb ? '' : t.dataset.vb; S.mf = ''; render(); if (S.vb) models(S.vb).then(render, err => { S.err = err; render(); }); return; }
  if (a === 'model') return pickModel(t.dataset.vb, t.dataset.vm, t.dataset.pq || (S.any && !S.jc ? S.any.q : ''), t.dataset.pn || '');
  if (a === 'change') { S.vb = (S.d && S.d.bike && S.d.bike.vb) || ''; S.mf = ''; go({ v: 'pick' }); brands().then(render, () => {}); if (S.vb) models(S.vb).then(render, () => {}); return; }
  if (a === 'unchange') return history.back();
  if (a === 'auto') { app.innerHTML = wait('Finding the bike from the job card…'); return ask('/__gate/api/fp/pick', { jc: S.jc, vb: '', vm: '' }).then(d => { S.d = d; jcShow(); }, e2 => { app.innerHTML = errHtml(e2, 'reload'); }); }
});
// Enter or Space on the diagram or a part's row (they are not buttons: they hold buttons)
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-a][tabindex]:not(button)')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener('submit', e => { if (e.target.id === 'look') { e.preventDefault(); const i = $('#lk'); if (i) i.blur(); look(i ? i.value : S.look); } });
let qT = 0;
function paintSearch() {
  const res = $('#res'), grid = $('#grid'), x = app.querySelector('.srch .x');
  if (!res || !S.book) return;
  if (!S.q.trim()) { S.fLast = ''; S.ferr = null; fSeq++; }
  if (grid) grid.hidden = !!S.q.trim();
  if (x) x.hidden = !S.q;
  if (S.q.trim()) findGo(); else res.innerHTML = '';
}
document.addEventListener('input', e => {
  const t = e.target, k = t.dataset && t.dataset.i;
  if (k === 'q') { S.q = t.value.slice(0, 60); S.othAll = false; clearTimeout(qT); qT = setTimeout(paintSearch, 140); }
  else if (k === 'oq') { S.oq = t.value.slice(0, 60); clearTimeout(qT); const x = app.querySelector('.ours .x'); if (x) x.hidden = !S.oq; qT = setTimeout(oursLoad, 300); }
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
// a picture of the grid: shown when it came; asked again when it did not (the first time a book's pictures are made). The section's
// diagram: its box takes its shape.
document.addEventListener('load', e => {
  const t = e.target; if (t.tagName !== 'IMG') return;
  if (t.hasAttribute('data-pic')) t.classList.add('on');
  else if (t.id === 'dgimg') fitPic(t);
}, true);
document.addEventListener('error', e => {
  const t = e.target; if (t.tagName !== 'IMG' || !t.hasAttribute('data-pic')) return;
  const n = Number(t.dataset.tries || 0) + 1; t.dataset.tries = n;
  if (n <= 3) setTimeout(() => { if (t.isConnected) t.src = t.src.replace(/&r=\d+$/, '') + '&r=' + n; }, 1500 * n);
  else { const ph = t.parentElement && t.parentElement.querySelector('.ph'); if (ph) ph.innerHTML = `${ic('img')}<span>No picture</span>`; }
}, true);
// the floor page (the job card's list) and the menu (a vehicle from the Vehicle number page)
window.addEventListener('message', e => {
  if (e.source !== window.parent || e.origin !== location.origin || !e.data) return;
  if (Array.isArray(e.data.bsJcHave)) { S.have = new Set(e.data.bsJcHave.slice(0, 100).map(pk)); paintAdds(); paintOurs(); if (S.q.trim() && $('#res') && $('#res .pr.o, #res .otyped')) paintRes(); }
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
