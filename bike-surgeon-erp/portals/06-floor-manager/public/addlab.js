// Additional labour on a job card (Sam, 8 Dec 2026 6:29 PM IST: "additional labours in all three advisors' portals, in each and
// every vehicle"): the job card page's Labour card, for the service advisors and the owners, saved by server/newjc.js:
//   Additional labour   what work (optional) + the amount = "Additional Labour – <what>" (like the service app's own page)
//   Rate card           a labour of the rate card at its price of the chosen CC (the job card's CC first)
//   ✕                   takes out a line, while the bill is not paid (Sam 11 Dec 11:35 AM IST: any line, General Service too;
//                       it asks first, on the line itself: Figma "Advisor job card" A3)
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, toast, inr } = B;
const INFO = {}, AT = {}, LOADING = {};
let RATES = null, CCS = [];
const U = { jc: 0, tab: 'add', note: '', amt: '', q: '', cc: '', busy: false, err: '', ask: 0 };
const allowed = () => B.canMake() && !B.isPick() && !B.isFu() && !B.isPP() && !B.isMech();
const R = () => { if (!B.hold()) B.render(); };
const curId = () => { const J = B.jc(); return J && J.jc ? J.jc.id : 0; };
async function load(jc, quiet) {
  if (!(jc > 0) || LOADING[jc] || !allowed()) return;
  LOADING[jc] = true; AT[jc] = Date.now();
  try {
    const d = await B.api('GET', `/newjc/${jc}/labour${RATES ? '' : '?rates=1'}`);
    if (d.rates) { RATES = d.rates; CCS = d.ccs || []; }
    const was = JSON.stringify(INFO[jc]);
    INFO[jc] = { ok: !!d.ok, why: d.why || '', cc: d.cc || '', added: d.added || [], made: d.made || null };
    if (JSON.stringify(INFO[jc]) !== was) R();
  } catch (e) { if (!INFO[jc] || INFO[jc].err) { INFO[jc] = { err: e.message }; if (!quiet) R(); } }
  finally { LOADING[jc] = false; }
}
// the job card page reads its job card every few seconds (live.js): whether labour may change, with it
const onJc0 = B.onJc;
B.onJc = id => { if (onJc0) onJc0(id); if (allowed() && (!AT[id] || Date.now() - AT[id] > 8000)) load(id, true); };
// typing in the box: nothing is drawn again under the fingers
const before = B.hold;
B.hold = () => !!(before && before()) || (() => { const a = document.activeElement; return !!(a && a.closest && a.closest('.al-box') && /^(INPUT|SELECT)$/.test(a.tagName)); })();

// ---------------- what the Labour card shows -------------------------------------------------------------------------------------------
const nameOf = v => {
  let t = String(v || '').replace(/\s+/g, ' ').trim().replace(/^additional\s+labou?r\s*[-–:]?\s*/i, '').trim();
  if (/^(extra\s+)?(labou?r|charges?|extra|additional|custom)$/i.test(t)) t = '';
  return t ? 'Additional Labour – ' + t : 'Additional Labour';
};
const amtOf = v => { const n = Number(String(v || '').replace(/[₹,\s]/g, '')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0; };
const ccNow = I => U.cc || (I && I.cc) || '150cc';
function rateList(I) {
  if (!RATES) return '<div class="al-hint">Reading the rate card…</div>';
  const q = U.q.trim().toLowerCase(), cc = ccNow(I);
  if (!q) return `<div class="al-hint">Type a word of the labour (${RATES.length} in the rate card).</div>`;
  const words = q.split(/\s+/), hits = RATES.filter(r => words.every(w => (r.n + ' ' + r.c).toLowerCase().includes(w))).slice(0, 12);
  if (!hits.length) return '<div class="al-hint">No labour of the rate card has these words. Use Additional labour.</div>';
  return hits.map(r => { const p = Number(r.p[cc]) || 0; return `<div class="al-r"><span class="grow"><b>${esc(r.n)}</b><small>${esc(r.c)}</small></span><b class="al-p">${p > 0 ? inr(p) : '—'}</b>` +
    `<button class="btn" data-al="rate" data-id="${r.id}" ${p > 0 && !U.busy ? '' : 'disabled'}>Add</button></div>`; }).join('');
}
function box(id, I) {
  const seg = `<div class="seg al-seg">${[['add', 'Additional labour'], ['rate', 'Rate card']].map(([t, l]) => `<button class="${U.tab === t ? 'on' : ''}" data-al="tab" data-t="${t}">${l}</button>`).join('')}</div>`;
  const add = `<div class="al-grid"><label class="field">What work (optional)<input class="inp" id="al-note" maxlength="120" placeholder="e.g. Chassis welding" value="${esc(U.note)}" autocomplete="off"></label>` +
    `<label class="field">Amount (₹)<input class="inp" id="al-amt" inputmode="decimal" maxlength="10" placeholder="0" value="${esc(U.amt)}" autocomplete="off"></label></div>` +
    `<div class="al-prev" id="al-prev">On the bill: <b>${esc(nameOf(U.note))}</b>${amtOf(U.amt) > 0 ? ' · ' + inr(amtOf(U.amt)) : ''}</div>` +
    `<div class="al-acts"><button class="btn pri" data-al="add" ${U.busy ? 'disabled' : ''}>${U.busy ? 'Saving…' : 'Add to job card'}</button></div>`;
  const rate = `<div class="al-grid"><label class="field">Engine CC<select class="sel" id="al-cc">${CCS.map(c => `<option value="${esc(c.k)}" ${c.k === ccNow(I) ? 'selected' : ''}>${esc(c.l)}</option>`).join('')}</select></label>` +
    `<label class="field">Search the rate card<input class="inp" id="al-q" placeholder="e.g. clutch plate" value="${esc(U.q)}" autocomplete="off"></label></div><div id="al-list">${rateList(I)}</div>`;
  return `<div class="al-box" data-jc="${id}"><div class="al-head"><b>Add labour</b>${seg}<button class="al-close" data-al="close" aria-label="Close">✕</button></div>` +
    `${U.tab === 'rate' ? rate : add}${U.err ? `<div class="al-err">${esc(U.err)}</div>` : ''}</div>`;
}
B.labTools = JC => {
  const id = JC && JC.jc ? JC.jc.id : 0, I = INFO[id];
  const none = { note: () => '', rm: () => '', form: '' };
  if (!id || !allowed()) return none;
  if (!I) { if (!LOADING[id]) load(id, true); return none; }
  if (I.err) return { ...none, form: `<div class="al-why">Labour cannot be added now: ${esc(I.err)}</div>` };
  const mine = x => (I.added || []).find(y => y.id === x.id);
  const m = I.made || {};
  return {
    note: x => { const a = mine(x); return a ? `<br><small class="muted">Added${a.by ? ' by ' + esc(a.by) : ''}${a.at ? ', ' + esc(B.when(a.at) || a.at) : ''}</small>`
      : m.by ? `<br><small class="muted">${m.here ? 'Added at New job card' : 'With the job card'} · ${esc(m.by)}</small>` : ''; },
    rm: x => !I.ok ? '' : U.ask === x.id ? `<span class="al-ask"><b>Take this out?</b><button class="btn" data-al="keep">Keep</button><button class="btn al-out" data-al="rmgo" data-id="${x.id}" ${U.busy ? 'disabled' : ''}>${U.busy ? 'Taking out…' : 'Take out'}</button></span>`
      : `<button class="al-x" data-al="rm" data-id="${x.id}" title="Take this line out" aria-label="Take out ${esc(x.n)}">✕</button>`,
    form: !I.ok ? `<div class="al-why">${esc(I.why)}</div>`
      : U.jc === id ? box(id, I) : `<div class="al-acts"><button class="btn pri" data-al="open" data-id="${id}">+ Add labour</button></div>`,
  };
};

// ---------------- the buttons --------------------------------------------------------------------------------------------------------------
async function send(url, body, done) {
  const id = U.jc || curId(); if (!id || U.busy) return;
  U.busy = true; U.err = ''; B.render();
  try { const d = await B.api('POST', `/newjc/${id}${url}`, body); done(d); AT[id] = 0; await Promise.all([load(id, true), B.loadJc()]); }
  catch (e) { U.err = e.message; toast(e.message); AT[id] = 0; load(id, true); }
  finally { U.busy = false; B.render(); }
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-al]'); if (!t) return;
  const a = t.dataset.al;
  if (a === 'open') { Object.assign(U, { jc: +t.dataset.id, tab: 'add', note: '', amt: '', q: '', cc: '', err: '' }); B.render(); setTimeout(() => { const f = document.getElementById('al-note'); if (f) f.focus(); }, 0); }
  else if (a === 'close') { U.jc = 0; U.err = ''; B.render(); }
  else if (a === 'tab') { U.tab = t.dataset.t === 'rate' ? 'rate' : 'add'; U.err = ''; B.render(); if (U.tab === 'rate' && !RATES && U.jc) { AT[U.jc] = 0; RATES = null; B.api('GET', `/newjc/${U.jc}/labour?rates=1`).then(d => { RATES = d.rates || []; CCS = d.ccs || []; B.render(); }, er => toast(er.message)); } }
  else if (a === 'add') {
    const p = amtOf(U.amt);
    if (!(p > 0)) { U.err = 'Type the amount of the additional labour.'; B.render(); const f = document.getElementById('al-amt'); if (f) f.focus(); return; }
    const n = nameOf(U.note);
    send('/labour', { custom: true, n: U.note, p }, () => { toast(`Added: ${n} ${inr(p)}`); U.note = ''; U.amt = ''; U.jc = 0; });
  } else if (a === 'rate') {
    const r = (RATES || []).find(x => x.id === +t.dataset.id), cc = ccNow(INFO[U.jc]);
    if (r) send('/labour', { id: r.id, cc }, d => { toast(`Added: ${d.name} ${inr(d.price)}`); U.q = ''; U.jc = 0; });
  } else if (a === 'rm') { U.ask = +t.dataset.id; B.render(); }
  else if (a === 'keep') { U.ask = 0; B.render(); }
  else if (a === 'rmgo') {
    const J = B.jc(), x = J && (J.labour || []).find(y => y.id === +t.dataset.id);
    if (!x) { U.ask = 0; B.render(); return; }
    U.jc = U.jc === J.jc.id ? U.jc : 0;
    send(`/labour/${x.id}/remove`, {}, () => { toast(`Taken out: ${x.n} (${inr(x.a)})`); U.ask = 0; });
  }
});
document.addEventListener('input', e => {
  const t = e.target; if (!t || !t.closest || !t.closest('.al-box')) return;
  if (t.id === 'al-note' || t.id === 'al-amt') {
    if (t.id === 'al-note') U.note = t.value; else U.amt = t.value;
    const p = document.getElementById('al-prev');
    if (p) p.innerHTML = `On the bill: <b>${esc(nameOf(U.note))}</b>${amtOf(U.amt) > 0 ? ' · ' + inr(amtOf(U.amt)) : ''}`;
  } else if (t.id === 'al-q' || t.id === 'al-cc') {
    if (t.id === 'al-q') U.q = t.value; else U.cc = t.value;
    const l = document.getElementById('al-list'); if (l) l.innerHTML = rateList(INFO[U.jc]);
  }
});
document.addEventListener('change', e => { const t = e.target; if (t && t.id === 'al-cc') { U.cc = t.value; const l = document.getElementById('al-list'); if (l) l.innerHTML = rateList(INFO[U.jc]); } });
document.addEventListener('keydown', e => {
  const t = e.target; if (e.key !== 'Enter' || !t || !t.closest || !t.closest('.al-box')) return;
  if (t.id === 'al-note' || t.id === 'al-amt') { e.preventDefault(); const b = document.querySelector('.al-box [data-al="add"]'); if (b && !b.disabled) b.click(); }
});

const css = document.createElement('style');
css.textContent = `.al-box{margin-top:12px;border:1px solid color-mix(in srgb,var(--yel) 55%,var(--line));background:color-mix(in srgb,var(--yel) 7%,var(--card));border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px}
.al-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.al-head>b{font-size:14px}
.al-seg{margin-left:auto}
.al-close{border:0;background:none;font-size:16px;padding:4px 8px;border-radius:8px;color:var(--muted)}
.al-close:hover{background:var(--soft)}
.al-grid{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:10px}
.al-grid .inp,.al-grid .sel{width:100%;font-weight:500}
.al-prev{font-size:12.5px;color:var(--muted)}
.al-prev b{color:var(--fg)}
.al-acts{display:flex;justify-content:flex-end;gap:8px;margin-top:10px}
.al-box .al-acts{margin-top:0}
.al-err{font-size:12.5px;color:var(--redT);font-weight:700}
.al-why{margin-top:10px;font-size:12.5px;color:var(--muted);background:var(--soft);border-radius:10px;padding:8px 10px}
.al-hint{font-size:12.5px;color:var(--muted);padding:4px 2px}
#al-list{display:flex;flex-direction:column;gap:6px;max-height:320px;overflow:auto}
.al-r{display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:8px 10px}
.al-r .grow{min-width:0;flex:1}
.al-r b{display:block;font-size:13px}
.al-r small{color:var(--muted);font-size:11.5px}
.al-r .al-p{white-space:nowrap}
.al-r .btn{padding:7px 12px}
.al-x{margin-left:8px;border:1px solid var(--line);background:var(--card);border-radius:8px;width:26px;height:26px;font-size:12px;line-height:1;color:var(--redT);vertical-align:middle}
.al-x:hover{border-color:var(--redT)}
.al-ask{display:inline-flex;align-items:center;gap:6px;margin-left:8px;flex-wrap:wrap;justify-content:flex-end}
.al-ask b{font-size:12.5px}
.al-ask .btn{padding:5px 10px;font-size:12.5px}
.al-ask .al-out{background:var(--red);border-color:var(--red);color:#fff}
@media (max-width:560px){.al-grid{grid-template-columns:minmax(0,1fr)}.al-seg{margin-left:0}}`;
document.head.appendChild(css);
})();
