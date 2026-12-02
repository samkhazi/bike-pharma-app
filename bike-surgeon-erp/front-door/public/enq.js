// Website enquiries (partbot.js): what customers asked the website's chatbot for (their mobile number, bike, parts) and what
// they searched. The staff call them back and mark each one Called / Done.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = iso => { try { return new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }); } catch { return iso; } };
  const F = { st: 'new', q: '', tab: 'enq', busy: false };
  if (window.top !== window) $('back').hidden = true;   // inside the ERP's menu
  let toastT = 0;
  const toast = t => { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 2600); };
  async function api(path, body) {
    const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' } : { cache: 'no-store' });
    if (r.status === 401) { (window.top || window).location.href = '/__gate/login'; throw new Error('Please sign in again.'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Could not load. Try again.');
    return d;
  }
  const NAMES = { new: 'New', called: 'Called', done: 'Done', all: 'All' };
  function pills(c) {
    $('pills').innerHTML = ['new', 'called', 'done', 'all'].map(k => `<button type="button" role="tab" aria-selected="${F.st === k}" class="${F.st === k ? 'on' : ''}" data-st="${k}">${NAMES[k]}${k !== 'all' && c[k] ? `<span class="n">${c[k]}</span>` : ''}</button>`).join('');
  }
  function card(r) {
    const wa = `https://wa.me/91${r.phone}`;
    const parts = r.parts.length ? `<div class="eq-row"><span class="k">Parts</span><div class="eq-parts">${r.parts.map(p => `<span>${esc(p)}</span>`).join('')}</div></div>` : '';
    const finds = r.finds.length ? `<div class="eq-row"><span class="k">Searched</span><span>${esc(r.finds.join(', '))}</span></div>` : '';
    const bike = r.bike || r.reg ? `<div class="eq-row"><span class="k">Bike</span><span><b>${esc(r.bike || '—')}</b>${r.reg ? ` · ${esc(r.reg)}` : ''}</span></div>` : '';
    const note = r.note ? `<div class="eq-row"><span class="k">Message</span><span>${esc(r.note)}</span></div>` : '';
    const by = r.stBy ? `<span class="eq-by">${NAMES[r.st]} by ${esc(r.stBy)} · ${esc(when(r.stAt))}</span>` : '';
    const btn = (st, t, go) => (r.st === st ? '' : `<button type="button" class="${go ? 'go' : ''}" data-id="${r.id}" data-to="${st}">${t}</button>`);
    return `<article class="eq-card ${r.st}" data-card="${r.id}">
      <div class="eq-head"><span class="id">#${r.id}</span><span class="at">${esc(when(r.at))}</span><span class="eq-st ${r.st}">${NAMES[r.st]}</span></div>
      <div class="eq-phone"><a href="tel:+91${esc(r.phone)}">📞 ${esc(r.phone)}</a>${r.name ? `<span>${esc(r.name)}</span>` : ''}<a class="wa" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a></div>
      ${bike}${parts}${finds}${note}
      <div class="eq-act">${btn('called', 'Called', r.st === 'new')}${btn('done', 'Done', r.st === 'called')}${btn('new', 'Back to New')}
        <input type="text" maxlength="300" placeholder="Staff note (what the customer said)" value="${esc(r.staffNote)}" data-note="${r.id}" aria-label="Staff note for enquiry ${r.id}">
        ${by}</div>
    </article>`;
  }
  async function load(quiet) {
    if (F.busy) return; F.busy = true;
    try {
      const d = await api(`/__gate/api/enq?st=${F.st}&q=${encodeURIComponent(F.q)}`);
      pills(d.counts);
      const keep = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.note : null;
      if (keep && quiet) return;   // typing a note: the list waits
      $('list').innerHTML = d.rows.length ? d.rows.map(card).join('')
        : `<div class="eq-empty">${F.q ? 'Nothing found for this search.' : F.st === 'new' ? 'No new enquiries. Enquiries from the website\'s chatbot come here.' : 'Nothing here yet.'}</div>`;
    } catch (e) { if (!quiet) $('list').innerHTML = `<div class="eq-empty">${esc(e.message)}</div>`; } finally { F.busy = false; }
  }
  async function finds() {
    try {
      const d = await api('/__gate/api/enq/finds');
      $('top').innerHTML = d.top.length ? d.top.map(x => `<span>${esc(x.q)}<b>${x.n}</b></span>`).join('') : '<p class="muted">Nothing searched yet.</p>';
      $('last').innerHTML = d.last.map(x => `<tr><td>${esc(when(x.at))}</td><td>${esc(x.bike || '—')}</td><td>${esc(x.q)}</td><td>${x.how === 'pick' ? 'Picked' : 'Typed'}</td></tr>`).join('')
        || '<tr><td colspan="4" class="muted">Nothing searched yet.</td></tr>';
    } catch (e) { $('top').innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  }
  $('pills').addEventListener('click', e => { const b = e.target.closest('button[data-st]'); if (!b) return; F.st = b.dataset.st; load(); });
  let qT = 0;
  $('q').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { F.q = $('q').value.trim(); load(); }, 250); });
  $('list').addEventListener('click', async e => {
    const b = e.target.closest('button[data-to]'); if (!b) return;
    b.disabled = true;
    try {
      const note = document.querySelector(`input[data-note="${b.dataset.id}"]`);
      await api(`/__gate/api/enq/${b.dataset.id}`, { st: b.dataset.to, staffNote: note ? note.value : undefined });
      toast(`#${b.dataset.id}: ${NAMES[b.dataset.to]}`);
      await load();
    } catch (x) { toast(x.message); b.disabled = false; }
  });
  $('list').addEventListener('change', async e => {
    const i = e.target.closest('input[data-note]'); if (!i) return;
    try { await api(`/__gate/api/enq/${i.dataset.note}`, { staffNote: i.value }); toast('Note saved'); } catch (x) { toast(x.message); }
  });
  document.querySelector('.eq-tabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]'); if (!b) return;
    F.tab = b.dataset.tab;
    document.querySelectorAll('.eq-tabs button').forEach(x => x.classList.toggle('on', x === b));
    $('tab-enq').hidden = F.tab !== 'enq'; $('tab-finds').hidden = F.tab !== 'finds';
    if (F.tab === 'finds') finds(); else load();
  });
  load();
  setInterval(() => { if (document.hidden) return; if (F.tab === 'enq') load(true); else finds(); }, 30000);
})();
