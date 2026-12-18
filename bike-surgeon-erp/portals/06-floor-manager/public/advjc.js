// The advisor's job card (Sam, 11 Dec 2026 11:35 AM IST, voice: "सर्विस एडवाइजर्स ही सब कुछ कर पाए, वर्क डन भी कर पाए, कंप्लीट भी
// कर पाए ... ऑप्शनल रख दो सब चीज़ को"; his "haan" 12:01 PM IST; Figma "Advisor job card (11 Dec)"):
//   A1  the bar on top of the job card: Work done while the bike is in work (the same as Sameer's), Service complete, Complete
//       job card, Edit job card (to the customer's issues of mech.js), Delete job card. Every step is optional.
//   A5  Complete job card: what is done and what is left (all optional), and the invoice it makes now (labour + parts used)
//   A6  Delete job card: what goes with it and the reason (a copy is kept 30 days); A6b why it can't be deleted
//   A7  New job card: the steps after step 1 have Delete this job card (newjc.js calls B.delOpen)
//   E1, E2 (Sam 14 Dec 2026 1:23 PM IST, Figma "Estimate (14 Dec)"): Estimate on the bar opens the job card's labour, parts and
//       total worked out like the bill, Print / PDF and Send on WhatsApp; the bar says when it was sent last
// Saved by the floor server: mech.js (Work done, Service complete), wf.js (Complete job card + the invoice), jcdel.js (Delete),
// est.js (the estimate: made and sent by the admin panel).
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, ic, inr, toast } = B;
const R = () => B.render();
const mine = () => { const me = B.me(); return !!me && !me.mech && !me.pp && !me.pick && !me.fu && ['owner', 'service_manager', 'service_advisor'].includes(me.role); };
const W = v => (v ? B.when(String(v).replace('T', ' ')) || String(v) : '');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
let SAVING = '', POP = null;   // POP: { k: 'done' | 'del' | 'est', id, ... }
const svg = d => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const IC_PRINT = svg('<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>');
const IC_SEND = svg('<path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4z"/>');
const ph = p => { const x = String(p || ''); return x.length === 10 ? `${x.slice(0, 5)} ${x.slice(5)}` : x; };
const dis = k => (SAVING ? 'disabled' : '') + (SAVING === k ? ' aria-busy="true"' : '');

// ---------------- A1: the bar ----------------------------------------------------------------------------------------------------
function bar(id) {
  if (!mine()) return '';
  const I = B.wfInfo ? B.wfInfo(id) : null, JC = B.jc();
  if (!I || I.err || I.jc !== id || !I.adv || !JC || !JC.jc || JC.jc.id !== id) return '';
  const j = JC.jc, M = B.mmInfo ? B.mmInfo(id) : null, mm = B.mmOn(), no = j.tab === 'n' || I.ms === 'n', done = !!I.done;
  const work = !done && !no && mm && !!I.mech && (I.ms === 'o' || I.ms === 's');
  const b = [];
  // Work done: the owner's page has it in the mechanic manager's card already (mech.js)
  if (work && !I.wd && !(M && M.mm)) b.push(`<button class="btn pri" data-aj="wd" data-id="${id}" ${dis('wd')}>${ic('check')}${SAVING === 'wd' ? 'Saving…' : 'Work done'}</button>`);
  if (work && !I.sc) b.push(`<button class="btn${b.length ? '' : ' pri'}" data-aj="sc" data-id="${id}" ${dis('sc')}>${ic('done')}${SAVING === 'sc' ? 'Saving…' : 'Service complete'}</button>`);
  if (I.need) b.push(`<button class="btn aj-dark" data-aj="done" data-id="${id}" ${dis('done')}>Complete job card${ic('chev')}</button>`);
  if (!no && M && M.fa) b.push(`<button class="btn" data-aj="edit" data-id="${id}">${ic('pen')}Edit job card</button>`);
  if (!no) b.push(`<button class="btn aj-est" data-aj="est" data-id="${id}">${ic('receipt')}Estimate</button>`);
  if (B.delOn()) b.push(`<button class="btn aj-del" data-aj="del" data-id="${id}" ${dis('del')}>${ic('trash')}Delete job card</button>`);
  if (!b.length) return '';
  const st = done ? `Completed by ${esc(I.done.by)} · ${esc(W(I.done.at))}` : no ? 'Not approved by the customer (zero bill).'
    : I.wd ? `Work done${I.wd.by ? ' · ' + esc(I.wd.by) : ''}, ${esc(W(I.wd.at))}` : work ? 'The bike is in work.' : I.mech ? '' : 'No mechanic given yet.';
  const tip = done || no ? '' : I.need ? 'Every step is optional: Complete job card marks what is left and makes the invoice.'
    : 'This job card was made before the new flow: it is billed as before.';
  const line = [st, esc(tip), no ? '' : estLine(id)].filter(Boolean).join(' · ');
  return `<section class="aj-bar"><div class="aj-btns">${b.join('')}</div>${line ? `<p class="aj-st">${line}</p>` : ''}</section>`;
}
const wf0 = B.wfJc;
B.wfJc = id => bar(id) + (wf0 ? wf0(id) : '');

// ---------------- A5: Complete job card ----------------------------------------------------------------------------------------
function doneBody(id) {
  const I = B.wfInfo(id) || {}, JC = B.jc(), j = JC && JC.jc && JC.jc.id === id ? JC.jc : {};
  const inWork = !!I.mech && (I.ms === 'o' || I.ms === 's');
  const row = (icn, t, s, cls = '') => `<div class="aj-r ${cls}"><span class="aj-i">${ic(icn)}</span><span class="grow"><b>${esc(t)}</b><small>${s}</small></span></div>`;
  const k = I.insp, l = I.l3;
  const k3 = k ? (k.n3 >= k.N ? 'Bike check 3 done' : `Bike check 3: ${k.n3} of ${k.N}`) : '';
  const l3 = l && l.known && l.req ? (l.passed ? 'Level 3 passed' : 'Level 3 not done') : '';
  const lab = (JC && JC.labour) || [], parts = (JC && JC.parts) || [], lt = Number(JC && JC.labourTotal) || 0, pt = Number(JC && JC.partsTotal) || 0;
  const rows = [
    I.wd ? row('done', 'Work done', esc(`${I.wd.by ? I.wd.by + ', ' : ''}${W(I.wd.at)}`), 'ok')
      : inWork ? row('check', 'Work done', 'Saved now: the live view stops and the mechanic is free') : row('check', 'Work done', 'No mechanic given · left out', 'skip'),
    row('check', "Customer's issues", I.iss ? (I.iss.n ? `${I.iss.marked} of ${I.iss.n} marked · optional` : 'No issue written') : 'Optional', I.iss && I.iss.n && I.iss.marked >= I.iss.n ? 'ok' : ''),
    I.sc ? row('done', 'Service complete', esc(`${I.sc.by ? I.sc.by + ', ' : ''}${W(I.sc.at)}`), 'ok') : row('done', 'Service complete', 'Marked now', 'now'),
    k3 || l3 ? row('check', [k3 ? 'Bike check 3' : '', l3 ? 'Level 3' : ''].filter(Boolean).join(' · '), `${esc([k3, l3].filter(Boolean).join(' · '))} · optional`, k && k.n3 >= k.N && (!l3 || l.passed) ? 'ok' : '') : '',
    row('clock', 'Camera and live stream', I.wd ? 'Stopped at Work done' : inWork && I.ms === 'o' ? 'Stops now' : 'Not running', I.wd ? 'ok' : ''),
  ].join('');
  const note = POP.note || '';
  return `<p class="note">Every step is optional. What is not done stays as it is: the job card closes and its invoice is made now.</p>
  <div class="aj-rows">${rows}</div>
  <div class="aj-inv"><div class="aj-ih">${ic('receipt')}<b>Invoice made now</b></div>
   <div class="aj-l"><span>Labour · ${plural(lab.length, 'line')}</span><b>${inr(lt)}</b></div>
   <div class="aj-l"><span>Parts used · ${parts.length ? plural(parts.reduce((a, x) => a + (Number(x.q) || 1), 0), 'item') : 'none on its invoice yet'}</span><b>${inr(pt)}</b></div>
   <div class="aj-l aj-t"><span>Total</span><b>${inr(lt + pt)}</b></div>
   <small>Goes to Ongoing invoices for payment. If this job card's invoice is already open (parts added by Saniya), that one is used: never a second invoice.</small></div>
  <label class="field">Note (optional)<input class="inp" id="aj-note" data-aji="note" maxlength="500" value="${esc(note)}" placeholder="e.g. Customer pays at pickup" autocomplete="off"></label>
  ${j.p ? `<small class="muted">${esc(j.p)}${j.mo ? ' · ' + esc([j.mk, j.mo].filter(Boolean).join(' ')) : ''}${j.n ? ' · ' + esc(j.n) : ''}</small>` : ''}`;
}

// ---------------- A6 / A6b: Delete job card ------------------------------------------------------------------------------------
function delBody() {
  const d = POP.info;
  if (POP.loadErr) return `<div class="errbox">${esc(POP.loadErr)}</div>`;
  if (!d) return '<div class="empty">Reading the job card…</div>';
  if (!d.ok) return `<div class="aj-why">${d.why.map(w => `<div class="aj-r bad"><span class="aj-i">${ic(w.ic === 'inventory_2' ? 'box' : 'receipt')}</span><span class="grow"><b>${esc(w.t)}</b><small>${esc(w.n)}</small></span></div>`).join('')}</div>`;
  const c = d.counts || {}, what = [c.lab ? plural(c.lab, 'labour line') : '', c.iss ? plural(c.iss, 'issue') : '', c.chk ? plural(c.chk, 'bike check') : '',
    c.qc ? plural(c.qc, 'Level check') : '', c.req ? plural(c.req, 'parts request') : '', c.ph ? plural(c.ph, 'photo') : '', d.inv ? 'its empty invoice' : ''].filter(Boolean);
  const other = POP.why === 'Other';
  // Sam 18 Dec: the owner deletes it anyway; its bill with money or parts stays as it is
  const keep = (d.keep || []).length ? `<div class="aj-why">${d.keep.map(w => `<div class="aj-r"><span class="aj-i">${ic(w.ic === 'inventory_2' ? 'box' : 'receipt')}</span><span class="grow"><b>${esc(w.t)}</b><small>${esc(w.n)}</small></span></div>`).join('')}</div>` : '';
  return `${keep}<p class="note">This takes out the job card with its labour, issues, checks, photos and parts requests. A copy is kept for ${d.days || 30} days.</p>
  <div class="aj-veh"><span><b class="mono">${esc(d.plate || '—')}</b>${d.bike ? ' · ' + esc(d.bike) : ''}${d.cust ? ' · ' + esc(d.cust) : ''}</span><small>${what.length ? esc(what.join(' · ')) : 'Nothing else is on it yet.'}</small></div>
  <div class="field"><span>Reason (needed)</span><div class="aj-chips">${[...(d.reasons || []), 'Other'].map(r => `<button type="button" class="aj-chip ${POP.why === r ? 'on' : ''}" data-aj="why" data-v="${esc(r)}">${POP.why === r ? ic('check') : ''}${esc(r)}</button>`).join('')}</div></div>
  ${POP.why ? `<label class="field">${other ? 'The reason (needed)' : 'Note (optional)'}<input class="inp" id="aj-dnote" data-aji="dnote" maxlength="160" value="${esc(POP.note || '')}" placeholder="${other ? 'Why is it deleted?' : 'e.g. Customer took the bike back before work'}" autocomplete="off"></label>` : ''}`;
}

// ---------------- E1, E2: the estimate ------------------------------------------------------------------------------------------
// EL: the last one made and sent of each job card (a quick read for the bar); EP: the estimate itself, read when the button is
// pointed at or tapped (kept 20 seconds), so the popup opens with its numbers
const EL = {}, EP = {};
function loadLast(id, force) {
  const x = EL[id];
  if (x && (x.busy || (!force && Date.now() - x.t < 120000))) return;
  EL[id] = { ...(x || {}), busy: true, t: Date.now() };
  B.api('GET', `/est/${id}/last`).then(d => { const was = JSON.stringify((x || {}).last || null); EL[id] = { t: Date.now(), last: d.last || null }; if (JSON.stringify(EL[id].last) !== was) R(); },
    () => { EL[id] = { t: Date.now(), last: (x || {}).last || null }; });
}
function estLine(id) {
  loadLast(id);
  const l = EL[id] && EL[id].last, w = l && l.wa;
  if (w && w.st === 'sent') return `Estimate sent ${esc(W(w.at))} by ${esc(w.by || 'staff')} · ${esc(inr(w.total))} to ${esc(ph(w.phone))}`;
  if (w && w.st === 'not sent' && l.kind === 'wa') return `<span class="aj-bad">Estimate not sent ${esc(W(w.at))}: ${esc(w.why || 'try again')}</span>`;
  return l ? `Estimate ${esc(l.no)} made ${esc(W(l.at))} by ${esc(l.by || 'staff')} · ${esc(inr(l.total))}` : '';
}
function estGet(id, fresh) {
  const x = EP[id];
  if (x && !fresh && Date.now() - x.t < 20000) return x.p;
  const p = B.api('GET', `/est/${id}`);
  EP[id] = { t: Date.now(), p };
  p.catch(() => { if (EP[id] && EP[id].p === p) delete EP[id]; });
  return p;
}
async function estOpen(id) {
  POP = { k: 'est', id, info: null, loadErr: '', err: '' };
  draw();
  try { const d = await estGet(id); if (POP && POP.k === 'est' && POP.id === id) POP.info = d; }
  catch (e) { if (POP && POP.k === 'est' && POP.id === id) POP.loadErr = e.message; }
  draw();
}
function estBody(id) {
  if (POP.loadErr) return `<div class="errbox">${esc(POP.loadErr)}</div>`;
  const d = POP.info;
  if (!d) return '<div class="empty">Working out the estimate…</div>';
  if (d.paid) return `<p class="note">Job card #${id} is paid already: its bill is the final one.</p>`;
  const ln = (t, v, q, cls = '') => `<div class="ae-l ${cls}"><span>${esc(t)}${q ? ` <small>×${esc(q)}</small>` : ''}</span><b>${v}</b></div>`;
  const lab = d.labour || [], parts = d.parts || [], n = Number(d.partsQty) || parts.reduce((a, x) => a + (Number(x.qty) || 1), 0);
  const off = [['Special discount', d.special], ['Coupon', d.coupon], ['Wallet', d.wallet]].filter(x => Number(x[1]) > 0);
  const W0 = d.wa || {}, l = d.last, w = l && l.wa, okPh = /^[6-9]\d{9}$/.test(String(d.phone || ''));
  const was = w ? (w.st === 'sent' ? ` Last sent ${esc(W(w.at))} by ${esc(w.by || 'staff')}, ${esc(inr(w.total))} · sent.` : w.st === 'not sent' ? ` Last try ${esc(W(w.at))}: not sent (${esc(w.why || 'try again')}).` : '') : '';
  const wa = !W0.on ? `<b>${IC_SEND}WhatsApp is off</b><small>${esc(W0.why || 'It cannot be sent now.')} Print / PDF works.</small>`
    : !okPh ? `<b>${IC_SEND}No mobile number on this job card</b><small>Print the estimate and give it to the customer.</small>`
    : `<b>${IC_SEND}Goes to ${esc(ph(d.phone))} on WhatsApp</b><small>As a picture of this estimate (labour, parts, total) from our SmartPing number, template ${esc(W0.tpl || 'bill_receipt_live')}.${was}</small>`;
  return `<p class="ae-sub">${esc([d.plate, d.model, d.name, ph(d.phone)].filter(Boolean).join(' · '))}</p>
  <div class="ae-box">
   <div class="ae-h">Labour · ${plural(lab.length, 'line')}</div>
   ${lab.length ? lab.map(x => ln(x.name, x.free ? 'Free' : esc(inr(x.price)))).join('') : '<div class="ae-l none"><span>No labour on it yet</span></div>'}
   <div class="ae-h">Parts on the invoice · ${plural(n, 'item')}</div>
   ${parts.length ? parts.map(x => ln(x.name, esc(inr(x.total)), x.qty)).join('') : '<div class="ae-l none"><span>None on its invoice yet</span></div>'}
   ${off.map(x => ln(x[0], '−' + esc(inr(x[1])), '', 'minus')).join('')}${Math.abs(Number(d.round) || 0) >= 0.01 ? ln('Round off', (d.round < 0 ? '−' : '') + esc(inr(Math.abs(d.round)))) : ''}
   <div class="ae-l ae-t"><span>Estimated total</span><b>${esc(inr(d.total))}</b></div>
   ${Number(d.advance) > 0 ? ln('Advance paid', '−' + esc(inr(d.advance)), '', 'minus') + ln('Balance', esc(inr(d.balance))) : ''}
  </div>
  <small class="ae-note">Worked out like the bill (free service, discounts). Parts not on the invoice yet are not in it. The final bill can change.</small>
  <div class="ae-wa ${W0.on && okPh ? '' : 'off'}">${wa}</div>`;
}
const estCan = d => !!d && !d.paid && !!(d.wa && d.wa.on) && /^[6-9]\d{9}$/.test(String(d.phone || ''));

// ---------------- the popup ----------------------------------------------------------------------------------------------------------
function draw() {
  let el = document.getElementById('ajpop');
  if (!POP || !B.ui.authed) { if (el) el.remove(); return; }
  const a = document.activeElement, fid = a && el && el.contains(a) ? a.id : '', pos = fid && a.selectionStart;
  if (!el) { el = document.createElement('div'); el.id = 'ajpop'; el.className = 'scrim'; document.body.appendChild(el); }
  const id = POP.id, d = POP.info;
  let title, body, btns;
  if (POP.k === 'est') {
    title = `${ic('receipt')}Estimate · Job card #${id}`; body = estBody(id);
    btns = !d || d.paid || POP.loadErr ? '<button type="button" class="btn pri" data-aj="close">OK</button>'
      : `<a class="btn" href="/api/est/${id}/pdf" target="_blank" rel="noopener" data-aj="estpdf" data-id="${id}">${IC_PRINT}Print / PDF</a><button type="submit" class="btn pri" ${estCan(d) && !SAVING ? '' : 'disabled'}>${IC_SEND}${SAVING === 'est' ? 'Sending…' : 'Send on WhatsApp'}</button>`;
  } else if (POP.k === 'done') {
    title = `${ic('check')}Complete job card #${id}?`; body = doneBody(id);
    btns = `<button type="button" class="btn" data-aj="close">Cancel</button><button type="submit" class="btn pri" ${dis('done')}>${ic('check')}${SAVING === 'done' ? 'Completing…' : 'Complete + make invoice'}</button>`;
  } else {
    const no = d && !d.ok;
    title = no ? `${ic('ban')}Job card #${id} can't be deleted` : `${ic('trash')}Delete job card #${id}?`; body = delBody();
    const ok = d && d.ok && POP.why && (POP.why !== 'Other' || (POP.note || '').trim().length >= 3);
    btns = no || POP.loadErr ? '<button type="button" class="btn pri" data-aj="close">OK</button>'
      : `<button type="button" class="btn" data-aj="close">Keep it</button><button type="submit" class="btn aj-delgo" ${ok && !SAVING ? '' : 'disabled'}>${ic('trash')}${SAVING === 'del' ? 'Deleting…' : 'Delete job card'}</button>`;
  }
  el.innerHTML = `<form class="modal wf-modal aj-pop ${POP.k}" role="dialog" aria-modal="true" aria-labelledby="ajT" data-aj-form="1">
   <div class="between"><h2 id="ajT">${title}</h2><button type="button" class="btn" data-aj="close" aria-label="Close">✕</button></div>
   <div class="aj-scroll">${body}${POP.err ? `<div class="errbox">${esc(POP.err)}</div>` : ''}</div><div class="row aj-pb">${btns}</div></form>`;
  const f = fid ? document.getElementById(fid) : null;
  if (f) { f.focus(); try { if (pos != null) f.setSelectionRange(pos, pos); } catch { /* not a text box */ } }
}
function close() { if (SAVING) return; POP = null; draw(); }
window.addEventListener('hashchange', () => { if (POP && !SAVING) { POP = null; draw(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && POP) close(); });

// Delete for any page (the job card, New job card's steps): after = what happens once it is gone
B.delOpen = async (id, after) => {
  if (!B.delOn() || !(id > 0)) return;
  POP = { k: 'del', id, info: null, loadErr: '', why: '', note: '', err: '', after: after || null };
  draw();
  try { const d = await B.api('GET', `/jcdel/${id}`); if (POP && POP.id === id) POP.info = d; }
  catch (e) { if (POP && POP.id === id) POP.loadErr = e.message; }
  draw();
};

async function post(key, url, body) {
  if (SAVING) return null;
  SAVING = key; if (POP) POP.err = ''; draw(); R();
  try { return await B.api('POST', url, body || {}); }
  catch (e) { if (POP) { POP.err = e.message; } else toast(e.message); return null; }
  finally { SAVING = ''; draw(); R(); }
}
const again = id => { if (B.wfLoad) B.wfLoad(id); if (B.onJc) B.onJc(id); B.loadJc(); setTimeout(() => B.poll(), 600); };
async function submit() {
  if (!POP || SAVING) return;
  const id = POP.id;
  if (POP.k === 'est') {
    if (!estCan(POP.info)) return;
    const r = await post('est', `/est/${id}/send`, {});
    if (r) {
      toast(r.msg || 'Estimate sent.');
      if (POP && POP.k === 'est' && POP.id === id && POP.info) { POP.info.last = r.last || POP.info.last; draw(); }
      EL[id] = { t: Date.now(), last: r.last || null }; R();
    } else loadLast(id, true);
    return;
  }
  if (POP.k === 'done') {
    const r = await post('done', `/wf/jc/${id}/complete`, { note: POP.note || '' });
    if (r) { POP = null; draw(); toast(r.msg || 'Completed.'); again(id); }
  } else {
    if (!POP.info || !POP.info.ok || !POP.why) return;
    const r = await post('del', `/jcdel/${id}`, { why: POP.why, note: POP.note || '' });
    if (r) {
      const after = POP.after; POP = null; draw(); toast(r.msg || `Job card #${id} is deleted.`);
      if (after) after(id); else B.go('jobs');
      setTimeout(() => B.poll(), 400);
    }
  }
}
document.addEventListener('submit', e => { if (e.target && e.target.dataset && e.target.dataset.ajForm) { e.preventDefault(); submit(); } });
document.addEventListener('input', e => {
  const t = e.target, k = t && t.dataset && t.dataset.aji;
  if (!k || !POP) return;
  POP.note = t.value;
  if (k === 'dnote' && POP.why === 'Other') { const b = document.querySelector('.aj-delgo'); if (b) b.disabled = !(POP.info && POP.info.ok && POP.note.trim().length >= 3) || !!SAVING; }
});
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-aj]');
  if (!t) { if (POP && e.target && e.target.id === 'ajpop') close(); return; }
  const a = t.dataset.aj, id = Math.floor(+t.dataset.id || 0);
  if (a === 'close') { close(); return; }
  if (a === 'why') { if (POP) { POP.why = t.dataset.v; POP.note = ''; POP.err = ''; draw(); const f = document.getElementById('aj-dnote'); if (f && POP.why === 'Other') f.focus(); } return; }
  if (!id) return;
  if (a === 'wd') {
    if (!confirm(`Work done for job card #${id}? The live view stops and the mechanic is free.`)) return;
    const r = await post('wd', `/mm/jc/${id}/done`, {});
    if (r) { toast(r.msg || 'Work done.'); again(id); }
  } else if (a === 'sc') {
    const r = await post('sc', `/mm/jc/${id}/complete`, {});
    if (r) { toast([r.msg, r.warn].filter(Boolean).join(' ') || 'Service complete.'); again(id); }
  } else if (a === 'done') { POP = { k: 'done', id, note: '', err: '' }; draw(); setTimeout(() => { const f = document.getElementById('aj-note'); if (f) f.focus(); }, 0); }
  else if (a === 'edit') {
    const el = document.getElementById('ai-iss-' + id);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => { const f = document.getElementById('ai-new-' + id); if (f) f.focus({ preventScroll: true }); }, 350); }
  } else if (a === 'del') B.delOpen(id);
  else if (a === 'est') estOpen(id);
  else if (a === 'estpdf') setTimeout(() => loadLast(id, true), 2500);   // the PDF opens in its tab; the bar shows it a moment later
});
// pointing at Estimate reads it already, so the popup opens with its numbers
document.addEventListener('pointerover', e => { const t = e.target.closest && e.target.closest('[data-aj="est"]'); if (t) estGet(Math.floor(+t.dataset.id || 0)).catch(() => {}); });

const css = document.createElement('style');
css.textContent = `.aj-bar{background:color-mix(in srgb,var(--yel) 16%,var(--card));border:1px solid color-mix(in srgb,var(--yel) 60%,var(--line));border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;gap:8px}
.aj-btns{display:flex;flex-wrap:wrap;gap:8px}
.aj-btns .btn{display:inline-flex;align-items:center;gap:6px}
.aj-btns .btn .i{width:16px;height:16px}
.aj-dark{background:var(--fg);border-color:var(--fg);color:var(--card)}
.aj-del{color:var(--redT);border-color:color-mix(in srgb,var(--redT) 45%,var(--line));margin-left:auto}
.aj-del:hover{border-color:var(--redT)}
.aj-st{margin:0;font-size:12.5px;color:var(--muted)}
.aj-st .aj-bad{color:var(--orangeT,#b45309);font-weight:600}
.aj-btns .btn.aj-est{border:2px solid var(--yel)}
.aj-pop.est h2 .i{color:var(--fg)}
.ae-sub{margin:-4px 0 0;font-size:12.5px;color:var(--muted)}
.ae-box{background:var(--soft);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:6px}
.ae-h{font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);margin-top:4px}
.ae-h:first-child{margin-top:0}
.ae-l{display:flex;justify-content:space-between;gap:12px;font-size:13.5px}
.ae-l span{min-width:0}
.ae-l small{color:var(--muted);font-size:12px}
.ae-l b{white-space:nowrap}
.ae-l.none span{color:var(--muted)}
.ae-l.minus b{color:var(--greenT)}
.ae-t{border-top:1px solid var(--line);padding-top:8px;margin-top:4px;font-size:16px}
.ae-t span{font-weight:800}
.ae-t b{font-size:18px}
.ae-note{color:var(--muted);font-size:12px}
.ae-wa{border:1px solid color-mix(in srgb,var(--yel) 70%,var(--line));background:color-mix(in srgb,var(--yel) 16%,var(--card));border-radius:14px;padding:10px 12px;display:flex;flex-direction:column;gap:4px}
.ae-wa b{display:flex;align-items:center;gap:8px;font-size:13.5px}
.ae-wa b .i{width:16px;height:16px}
.ae-wa small{color:var(--muted);font-size:12px}
.ae-wa.off{border-color:var(--line);background:var(--card)}
.aj-pb a.btn{text-decoration:none;color:inherit}
.aj-pop{width:540px;max-height:calc(100vh - 96px);max-height:calc(100dvh - 96px);overflow:hidden}
/* a long popup (an estimate with 25 parts) scrolls inside; its title and buttons stay in sight (Sam 14 Dec 2:15 PM) */
.aj-scroll{display:flex;flex-direction:column;gap:14px;overflow-y:auto;min-height:0;flex:1 1 auto;overscroll-behavior:contain;margin:0 -6px;padding:0 6px 2px}
.aj-pop>.between,.aj-pop>.aj-pb{flex:none}
.aj-pop h2{display:flex;align-items:center;gap:8px}
.aj-pop h2 .i{width:20px;height:20px}
.aj-pop.del h2 .i{color:var(--redT)}
.aj-rows,.aj-why{display:flex;flex-direction:column;gap:6px}
.aj-r{display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border:1px solid var(--line);border-radius:12px;background:var(--card)}
.aj-r .grow{min-width:0;flex:1;display:flex;flex-direction:column}
.aj-r b{font-size:13.5px}
.aj-r small{font-size:12px;color:var(--muted)}
.aj-i{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:var(--soft);flex:none;color:var(--muted)}
.aj-i .i{width:15px;height:15px}
.aj-r.ok .aj-i{background:color-mix(in srgb,var(--green,#1f9d55) 16%,var(--card));color:var(--greenT)}
.aj-r.now .aj-i{background:color-mix(in srgb,var(--yel) 40%,var(--card));color:var(--fg)}
.aj-r.skip{opacity:.7}
.aj-r.bad .aj-i{background:color-mix(in srgb,var(--red) 14%,var(--card));color:var(--redT)}
.aj-inv{border:1px solid color-mix(in srgb,var(--yel) 60%,var(--line));background:color-mix(in srgb,var(--yel) 8%,var(--card));border-radius:14px;padding:10px 12px;display:flex;flex-direction:column;gap:6px}
.aj-ih{display:flex;align-items:center;gap:8px}
.aj-ih .i{width:16px;height:16px}
.aj-l{display:flex;justify-content:space-between;gap:10px;font-size:13px}
.aj-l span{color:var(--muted)}
.aj-t{border-top:1px solid var(--line);padding-top:6px;font-size:14px}
.aj-t span{color:var(--fg);font-weight:700}
.aj-inv small{color:var(--muted);font-size:12px}
.aj-veh{border:1px solid var(--line);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:2px}
.aj-veh small{color:var(--muted);font-size:12px}
.aj-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
.aj-chip{border:1px solid var(--line);background:var(--card);border-radius:999px;padding:7px 12px;font-weight:600;font-size:13px;display:inline-flex;align-items:center;gap:6px}
.aj-chip .i{width:14px;height:14px}
.aj-chip.on{background:var(--fg);border-color:var(--fg);color:var(--card)}
.aj-pb{justify-content:flex-end;gap:8px}
.aj-pb .btn{display:inline-flex;align-items:center;gap:6px}
.aj-pb .btn .i{width:15px;height:15px}
.aj-delgo{background:var(--red);border-color:var(--red);color:#fff}
.aj-delgo:disabled{opacity:.5}
.ai-acts{display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.ai-acts .btn.ai-m{padding:6px 10px;font-size:12.5px;display:inline-flex;align-items:center;gap:4px}
.ai-acts .btn.ai-m .i{width:13px;height:13px}
.ai-acts .btn.ai-m.on{background:color-mix(in srgb,var(--green,#1f9d55) 14%,var(--card));border-color:var(--greenT);color:var(--greenT);opacity:1}
.ai-acts .btn.ai-m.nd{background:color-mix(in srgb,var(--red) 12%,var(--card));border-color:var(--redT);color:var(--redT)}
.ai-ic{border:1px solid var(--line);background:var(--card);border-radius:8px;width:30px;height:30px;display:grid;place-items:center;color:var(--muted)}
.ai-ic .i{width:14px;height:14px}
.ai-ic:hover{color:var(--fg);border-color:var(--fg)}
.ai-ic.del:hover{color:var(--redT);border-color:var(--redT)}
.ai-ed .grow{gap:6px}
.ai-ed .inp{flex:1;min-width:180px}
.ai-add{margin-top:10px}
.ai-add .inp{flex:1;min-width:180px}
@media (max-width:640px){.aj-del{margin-left:0}.ai-acts{width:100%;justify-content:flex-start}.chk:has(.ai-acts){flex-wrap:wrap}}`;
document.head.appendChild(css);
})();
