// App customers (server/appdb.js custList, custOne, custRemove): every login of the customer app by its mobile number, for
// the owners (Sam 11 Dec 6:43 PM IST). Open a customer, tick bikes, delete them from that customer's app: a bike goes out as
// with the app's own Remove (archived), so its bookings, job cards, bills and service history stay; not while one of its job
// cards is still open. The customer can add the same number again in the app later.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const API = '/__gate/api/appdb/cust';
  const S = { q: '', page: 1, list: null, listErr: '', seq: 0, cur: '', one: null, oneErr: '', sel: new Set(), busy: false };

  async function call(url, body) {
    const r = await fetch(API + url, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    if (r.status === 401) { location.href = '/__gate/login'; throw new Error('Please sign in again.'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `The server answered ${r.status}.`);
    return d;
  }
  let tt = 0;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 4200); }

  const phoneOf = ph => { const m = /^\+91(\d{5})(\d{5})$/.exec(ph || ''); return m ? `+91 ${m[1]} ${m[2]}` : String(ph || ''); };
  const plateOf = p => { const m = /^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/.exec(p || ''); return m ? [m[1], m[2], m[3], m[4]].filter(Boolean).join(' ') : String(p || ''); };
  const initials = c => (String(c.name || '').match(/[A-Za-z]+/g) || []).map(w => w[0]).join('').slice(0, 2).toUpperCase() || String(c.phone || '').replace(/\D/g, '').slice(-2) || '?';
  const cap = s => String(s || '').replace(/^./, x => x.toUpperCase());
  const count = (n, one, many) => `${Number(n).toLocaleString('en-IN')} ${Number(n) === 1 ? one : many}`;
  const listOf = a => (a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || '');

  // ---------------- the customers ---------------------------------------------------------------------------------------
  async function loadList() {
    const my = ++S.seq;
    try {
      const d = await call('?' + new URLSearchParams({ q: S.q, page: String(S.page) }));
      if (my !== S.seq) return;
      S.list = d; S.listErr = '';
    } catch (e) { if (my !== S.seq) return; S.list = null; S.listErr = e.message; }
    drawList();
  }
  function drawList() {
    const d = S.list;
    if (S.listErr) { $('clist').innerHTML = `<div class="err">${esc(S.listErr)}</div>`; $('cpager').innerHTML = ''; return; }
    if (!d) return;
    $('sub').textContent = `${count(d.all, 'customer', 'customers')} in the Bike Surgeon app`;
    $('clist').innerHTML = d.rows.map(c => `<button type="button" class="ac-row${c.id === S.cur ? ' on' : ''}" data-c="${esc(c.id)}">
        <span class="ac-av">${esc(initials(c))}</span>
        <span class="ac-t"><b>${esc(c.name || 'No name yet')}</b><small>${esc(phoneOf(c.phone))}</small>${c.plates ? `<small class="pl">${esc(c.plates.split(' ').map(plateOf).join(' · '))}</small>` : ''}</span>
        <span class="ac-n" title="${esc(count(c.bikes, 'bike', 'bikes'))} in the app">${Number(c.bikes)}</span></button>`).join('')
      || `<div class="empty">${S.q ? 'No customer with that mobile, name or bike number.' : 'No customers in the app yet.'}</div>`;
    $('cpager').innerHTML = d.pages > 1
      ? `<button type="button" class="btn" data-page="${d.page - 1}"${d.page <= 1 ? ' disabled' : ''}>← Back</button><span class="muted">Page ${d.page} of ${d.pages}</span>
         <button type="button" class="btn" data-page="${d.page + 1}"${d.page >= d.pages ? ' disabled' : ''}>Next →</button>`
      : S.q ? `<span class="muted">${count(d.total, 'customer', 'customers')} found</span>` : '';
  }

  // ---------------- one customer: the bikes -----------------------------------------------------------------------------
  async function openCust(id) {
    S.cur = id; S.one = null; S.oneErr = ''; S.sel = new Set();
    try { history.replaceState(null, '', '#' + id); } catch { /* old browser */ }
    $('body').classList.add('open');
    drawList(); drawOne();
    await reload();
  }
  async function reload() {
    const id = S.cur;
    try { const d = await call('/' + encodeURIComponent(id)); if (S.cur !== id) return; S.one = d; S.oneErr = ''; }
    catch (e) { if (S.cur !== id) return; S.oneErr = e.message; }
    drawOne();
  }
  function closeCust() {
    S.cur = ''; S.one = null; S.sel = new Set();
    try { history.replaceState(null, '', location.pathname); } catch { /* old browser */ }
    $('body').classList.remove('open');
    drawList(); drawOne();
  }
  const canDel = () => (S.one ? S.one.bikes.filter(b => !b.removed && !b.open) : []);
  function bikeCard(b) {
    const what = [cap(b.type), b.year, b.colour].filter(Boolean).join(' · ');
    const jobs = Number(b.jobs) ? count(b.jobs, 'job card', 'job cards') : 'no job cards';
    const many = String(b.open || '').includes(',');
    const inner = `<span class="ac-b"><span class="ac-plate">${esc(plateOf(b.plate))}</span><b>${esc([b.make, b.model].filter(Boolean).join(' '))}</b>
      <small>${esc([what, 'added ' + b.added, jobs].filter(Boolean).join(' · '))}</small>
      ${b.removed ? `<small>Deleted from the app ${esc(b.removed)}</small>`
        : b.open ? `<small class="warn">Job card${many ? 's' : ''} ${esc(b.open)} ${many ? 'are' : 'is'} still open. Deliver or cancel ${many ? 'them' : 'it'} first.</small>` : ''}</span>`;
    if (b.removed) return `<div class="ac-bike gone">${inner}</div>`;
    if (b.open) return `<div class="ac-bike off"><input type="checkbox" disabled aria-label="Cannot delete: a job card is still open">${inner}</div>`;
    return `<label class="ac-bike${S.sel.has(b.id) ? ' sel' : ''}"><input type="checkbox" data-v="${esc(b.id)}"${S.sel.has(b.id) ? ' checked' : ''} aria-label="Select ${esc(b.plate)}">${inner}</label>`;
  }
  function drawOne() {
    const m = $('main');
    if (!S.cur) { m.innerHTML = '<div class="empty">Open a customer on the left to see their bikes.</div>'; return; }
    const back = '<button type="button" class="btn ac-backm" data-act="list">← All customers</button>';
    if (S.oneErr) { m.innerHTML = back + `<div class="err">${esc(S.oneErr)}</div>`; return; }
    if (!S.one) { m.innerHTML = back + '<p class="muted">Loading…</p>'; return; }
    const c = S.one.customer, now = S.one.bikes.filter(b => !b.removed), gone = S.one.bikes.filter(b => b.removed), can = canDel();
    S.sel = new Set([...S.sel].filter(id => can.some(b => b.id === id)));
    m.innerHTML = `${back}
      <div class="ad-h"><h1>${esc(c.name || 'No name yet')}</h1><span class="cnt">${esc(phoneOf(c.phone))} · in the app since ${esc(c.joined)}</span></div>
      <div class="note">Tick the bikes to delete, then tap <b>Delete from app</b>. They go out of this customer's app (My Garage) at once.
        Their bookings, job cards, bills and service history stay, and the customer can add the same number again later.</div>
      <h2 class="ac-h2">In the app now · ${now.length}</h2>
      ${now.length ? `<div class="ac-bikes">${now.map(bikeCard).join('')}</div>` : '<div class="empty">No bikes in this customer\'s app.</div>'}
      ${can.length ? `<div class="ac-bar">${can.length > 1 ? '<label class="ac-all"><input type="checkbox" id="all"> Select all</label>' : ''}<span class="sp"></span>
        <button type="button" class="btn redfill" data-act="rm" disabled>Delete from app</button></div>` : ''}
      ${gone.length ? `<h2 class="ac-h2">Deleted before · ${gone.length}</h2><div class="ac-bikes">${gone.map(bikeCard).join('')}</div>` : ''}`;
    syncSel();
  }
  // the ticks, the Select all box and the button, without drawing the page again (the focus stays where it is)
  function syncSel() {
    const n = S.sel.size, can = canDel().length;
    document.querySelectorAll('#main [data-v]').forEach(x => { x.checked = S.sel.has(x.dataset.v); x.closest('.ac-bike').classList.toggle('sel', x.checked); });
    const all = $('all'); if (all) { all.checked = n > 0 && n === can; all.indeterminate = n > 0 && n < can; }
    const btn = document.querySelector('#main [data-act="rm"]');
    if (btn) { btn.disabled = !n || S.busy; btn.textContent = S.busy ? 'Deleting…' : n > 1 ? `Delete ${n} bikes from app` : 'Delete from app'; }
  }
  async function remove() {
    const c = S.one && S.one.customer; if (!c || !S.sel.size || S.busy) return;
    const plates = S.one.bikes.filter(b => S.sel.has(b.id)).map(b => plateOf(b.plate));
    if (!confirm(`Delete ${listOf(plates)} from the app of ${c.name || phoneOf(c.phone)}?\n\n`
      + 'They go out of the customer\'s My Garage at once. Bookings, job cards, bills and service history stay.')) return;
    S.busy = true; syncSel();
    try {
      const d = await call('/' + encodeURIComponent(S.cur) + '/remove', { ids: [...S.sel] });
      S.sel = new Set(); S.one = { customer: d.customer, bikes: d.bikes };
      toast(`${listOf(d.done.map(plateOf))} deleted from the app.` + (d.open.length ? ` ${listOf(d.open.map(plateOf))} not deleted: a job card is still open.` : ''));
      S.busy = false; drawOne(); loadList();
    } catch (e) {
      S.busy = false; toast(e.message); reload(); loadList();
    }
  }

  // ---------------- clicks and typing -----------------------------------------------------------------------------------
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) return openCust(b.dataset.c);
    if (b.dataset.page) { S.page = Number(b.dataset.page); $('clist').scrollTop = 0; return loadList(); }
    if (b.dataset.act === 'list') return closeCust();
    if (b.dataset.act === 'rm') return remove();
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.v) { if (t.checked) S.sel.add(t.dataset.v); else S.sel.delete(t.dataset.v); return syncSel(); }
    if (t.id === 'all') { S.sel = new Set(t.checked ? canDel().map(b => b.id) : []); return syncSel(); }
  });
  let qt = 0;
  const find = () => { clearTimeout(qt); S.q = $('q').value.trim(); S.page = 1; loadList(); };
  $('q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(find, 300); });
  $('find').addEventListener('submit', e => { e.preventDefault(); find(); });

  loadList().then(() => { const h = location.hash.slice(1).toLowerCase(); if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(h)) openCust(h); });
})();
