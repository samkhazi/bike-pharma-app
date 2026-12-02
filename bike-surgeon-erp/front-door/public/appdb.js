// App database (server/appdb.js): the customer app's tables for the owners. Pick a table, search, sort, open a row to change
// or delete it, add a row, download a table as CSV, or run SQL. Every value is shown and sent as text; the database checks it.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const API = '/__gate/api/appdb/';
  const S = { tab: 'tables', tables: [], t: '', q: '', col: '', sort: '', dir: 'asc', page: 1, data: null, sql: '', sqlOut: null, sqlBad: false, busy: false };

  async function call(url, body) {
    const r = await fetch(API + url, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    if (r.status === 401) { location.href = '/__gate/login'; throw new Error('Please sign in again.'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `The server answered ${r.status}.`);
    return d;
  }
  let tt = 0;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 3200); }

  // ---------------- the tables ------------------------------------------------------------------------------------------
  function drawTables() {
    const f = $('tfind').value.trim().toLowerCase();
    $('tlist').innerHTML = S.tables.filter(t => !f || t.name.includes(f)).map(t =>
      `<button type="button" data-t="${esc(t.name)}" class="${t.name === S.t ? 'on' : ''}">${esc(t.name)}<span>${t.rows.toLocaleString('en-IN')}</span></button>`).join('')
      || '<p class="muted">No table with that name.</p>';
    $('tpick').innerHTML = S.tables.map(t => `<option value="${esc(t.name)}"${t.name === S.t ? ' selected' : ''}>${esc(t.name)} (${t.rows.toLocaleString('en-IN')})</option>`).join('');
  }
  async function loadTables() {
    const d = await call('tables');
    S.tables = d.tables;
    $('dbname').textContent = `${d.db} · the customer app's own data (PostgreSQL)`;
    drawTables();
  }
  function pick(name) {
    if (!name) return;
    Object.assign(S, { t: name, q: '', col: '', sort: '', dir: 'asc', page: 1, data: null, tab: 'tables' });
    try { history.replaceState(null, '', '#' + encodeURIComponent(name)); } catch { /* old browser */ }
    drawTables(); load();
  }
  async function load() {
    if (!S.t) return draw();
    const p = new URLSearchParams({ q: S.q, col: S.col, sort: S.sort, dir: S.dir, page: String(S.page) });
    S.busy = true; draw();
    try { S.data = await call('t/' + encodeURIComponent(S.t) + '?' + p); S.err = ''; }
    catch (e) { S.err = e.message; S.data = null; }
    S.busy = false; draw();
  }

  // ---------------- the page --------------------------------------------------------------------------------------------
  const cellOf = (v, d) => (v == null ? '<span class="null">NULL</span>' : esc(v.length >= d.cell ? v + '…' : v));
  function drawTable() {
    if (!S.t) return '<div class="empty">Pick a table on the left.</div>';
    const d = S.data;
    if (S.err) return `<div class="ad-h"><h1>${esc(S.t)}</h1></div><div class="err">${esc(S.err)}</div>`;
    if (!d) return `<div class="ad-h"><h1>${esc(S.t)}</h1></div><p class="muted">Loading…</p>`;
    const cols = d.meta.cols, canEdit = d.meta.pk.length > 0;
    const head = `<tr><th class="op"></th>${cols.map(c => `<th class="${S.sort === c.name ? 'on' : ''}"><button type="button" data-sort="${esc(c.name)}" title="Sort">
      <span>${esc(c.name)}${S.sort === c.name ? (S.dir === 'desc' ? ' ↓' : ' ↑') : ''}</span><small>${esc(c.type)}</small></button></th>`).join('')}</tr>`;
    const body = d.rows.map((r, i) => `<tr><td class="op"><button type="button" class="open" data-row="${i}">${canEdit ? 'Open' : 'View'}</button>${r.__shop ? '<span class="tag" title="A shop job card: the app copies it from the shop">SHOP</span>' : ''}</td>
      ${cols.map(c => `<td title="${esc(r[c.name] ?? 'NULL')}">${cellOf(r[c.name], d)}</td>`).join('')}</tr>`).join('');
    return `<div class="ad-h"><h1>${esc(S.t)}</h1><span class="cnt">${d.total.toLocaleString('en-IN')} row${d.total === 1 ? '' : 's'}${S.q ? ' found' : ''}</span><span class="sp"></span>
        ${canEdit ? '<button type="button" class="btn pri" data-act="add">+ Add row</button>' : ''}<button type="button" class="btn" data-act="csv">Download CSV</button></div>
      ${d.shop ? '<div class="note">Rows tagged <b>SHOP</b> are the shop’s own job cards, copied into the app: a change here goes back to the shop’s values when that job card changes in the shop. Deleting one here takes it out of the app only. A job card deleted in the shop goes from the app by itself within 10 minutes.</div>' : ''}
      ${canEdit ? '' : '<div class="note">This table has no primary key, so its rows can only be read here. Use SQL to change them.</div>'}
      <form class="ad-find" id="find"><select id="fcol" aria-label="Column"><option value="">All columns</option>${cols.map(c => `<option value="${esc(c.name)}"${S.col === c.name ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <input id="fq" type="search" value="${esc(S.q)}" placeholder="Search (in one column, NULL finds the empty ones)" aria-label="Search">
        <button class="btn dark" type="submit">Search</button>${S.q ? '<button class="btn" type="button" data-act="clear">Clear</button>' : ''}</form>
      ${d.rows.length ? `<div class="grid"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>` : `<div class="grid"><div class="empty">${S.q ? 'Nothing found.' : 'This table is empty.'}</div></div>`}
      <div class="pager"><button type="button" class="btn" data-page="${d.page - 1}"${d.page <= 1 ? ' disabled' : ''}>← Back</button>
        <span class="muted">Page ${d.page} of ${d.pages}${S.busy ? ' · loading…' : ''}</span>
        <button type="button" class="btn" data-page="${d.page + 1}"${d.page >= d.pages ? ' disabled' : ''}>Next →</button></div>`;
  }
  function drawSql() {
    return `<div class="ad-h"><h1>SQL</h1><span class="cnt">on the app's live data</span></div>
      <div class="note">SELECT shows rows. UPDATE, INSERT and DELETE change the app at once (a backup is made every night). Tables themselves cannot be changed or dropped from here.</div>
      <div class="ad-sql" style="display:flex;flex-direction:column;gap:10px">
        <textarea id="sqlq" spellcheck="false" placeholder="SELECT number, status FROM job_cards ORDER BY created_at DESC LIMIT 20;">${esc(S.sql)}</textarea>
        <div class="ad-h"><button type="button" class="btn pri" data-act="run"${S.busy ? ' disabled' : ''}>${S.busy ? 'Running…' : 'Run'}</button><span class="muted">Ctrl + Enter runs it too</span></div>
        ${S.sqlOut != null ? `<pre class="${S.sqlBad ? 'bad' : ''}">${esc(S.sqlOut || '(no rows)')}</pre>` : ''}</div>`;
  }
  function draw() {
    document.querySelectorAll('.ad-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
    $('main').innerHTML = S.tab === 'sql' ? drawSql() : drawTable();
  }

  // ---------------- a row: open, change, delete, add ----------------------------------------------------------------------
  let P = null;   // { meta, row (text values) or null when adding, pk }
  const isLong = c => /json|text|\[\]$/.test(c.type) && !/^character/.test(c.type);
  function field(c, v, adding) {
    const fk = P.meta.fk.find(x => x.col === c.name);
    const isNull = !adding && v == null;
    const ro = c.gen ? ' disabled' : '';
    let input;
    if (c.enum || c.cat === 'B') {
      const opts = c.enum || ['true', 'false'];
      input = `<select data-f="${esc(c.name)}"${ro}>${adding ? '<option value="">(default)</option>' : ''}${opts.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    } else if (isLong(c) || (v && v.length > 80)) {
      input = `<textarea data-f="${esc(c.name)}" rows="${Math.min(10, Math.max(2, Math.ceil(String(v || '').length / 70)))}"${ro} placeholder="${adding && c.def ? esc('default: ' + c.def) : ''}">${esc(v ?? '')}</textarea>`;
    } else {
      input = `<input type="text" data-f="${esc(c.name)}" value="${esc(v ?? '')}"${ro} placeholder="${adding && c.def ? esc('default: ' + c.def) : c.cat === 'D' ? 'e.g. 2026-12-02 18:30:00+05:30' : ''}"${c.cat === 'N' ? ' inputmode="decimal"' : ''}>`;
    }
    return `<div class="fld" data-c="${esc(c.name)}"><div class="lb"><b>${esc(c.name)}</b><small>${esc(c.type)}${c.notnull ? ' · needed' : ''}${c.gen ? ' · made by the database' : ''}</small>
      ${!c.notnull && !c.gen ? `<label><input type="checkbox" data-null="${esc(c.name)}"${isNull ? ' checked' : ''}> NULL</label>` : ''}</div>
      <div class="${isNull ? 'isnull' : ''}">${input}</div>
      ${fk && v != null && !adding ? `<a href="#" data-fk="${esc(fk.table)}" data-fkcol="${esc(fk.ref)}" data-fkv="${esc(v)}">Open in ${esc(fk.table)} →</a>` : ''}</div>`;
  }
  function openPanel(meta, row, err) {
    P = { meta, row, pk: row ? Object.fromEntries(meta.pk.map(k => [k, row[k]])) : null };
    const adding = !row, canEdit = meta.pk.length > 0;
    const title = adding ? `${S.t} · new row` : `${S.t} · ${meta.pk.map(k => `${k} ${row[k]}`).join(' · ') || 'row'}`;
    $('ov').innerHTML = `<div class="panel" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="panel-h"><b>${esc(title)}</b><button type="button" class="btn" data-act="close">Close</button></div>
      <div class="panel-b">${err ? `<div class="err">${esc(err)}</div>` : ''}
        ${adding ? '<div class="note">Fill what you need. An empty box takes the default (the grey text). Tick NULL for an empty value.</div>' : ''}
        ${meta.cols.map(c => field(c, row ? row[c.name] : null, adding)).join('')}</div>
      <div class="panel-f">${adding ? '<button type="button" class="btn pri" data-act="create">Add row</button>'
        : canEdit ? '<button type="button" class="btn pri" data-act="save">Save changes</button><span class="sp"></span><button type="button" class="btn red" data-act="delete">Delete row</button>' : ''}</div></div>`;
    $('ov').hidden = false;
    const first = $('ov').querySelector('[data-f]:not([disabled])'); if (first && adding) first.focus();
  }
  function closePanel() { $('ov').hidden = true; $('ov').innerHTML = ''; P = null; }
  // what the boxes say: { column: text or null }; only the changed ones (adding: only the filled ones)
  function changes() {
    const out = {};
    for (const c of P.meta.cols) {
      if (c.gen) continue;
      const box = $('ov').querySelector(`[data-f="${CSS.escape(c.name)}"]`), nb = $('ov').querySelector(`[data-null="${CSS.escape(c.name)}"]`);
      if (!box) continue;
      const v = nb && nb.checked ? null : box.value;
      if (!P.row) { if (v === null || v !== '') out[c.name] = v; continue; }
      if (v !== P.row[c.name]) out[c.name] = v;
    }
    return out;
  }
  async function openRow(i) {
    const r = S.data.rows[i], meta = S.data.meta;
    if (!meta.pk.length) return openPanel(meta, r);
    try { const d = await call(`t/${encodeURIComponent(S.t)}/row?pk=${encodeURIComponent(JSON.stringify(Object.fromEntries(meta.pk.map(k => [k, r[k]]))))}`); openPanel(d.meta, d.row); }
    catch (e) { toast(e.message); }
  }
  async function act(kind, btn) {
    if (kind === 'close') return closePanel();
    const set = changes();
    if (kind === 'save' && !Object.keys(set).length) return toast('Nothing changed.');
    if (kind === 'delete' && !confirm(S.t === 'job_cards'
      ? 'Delete this job card from the app for good?\n\nIts services, status history, photos, notifications, review and warranties go with it. The customer and the bike stay. A job card with a bill or wallet money is not deleted.'
      : `Delete this row of ${S.t} for good?\n\nThe app shows it no more. A row that other rows still use cannot be deleted.`)) return;
    btn.disabled = true;
    try {
      if (kind === 'save') { const d = await call(`t/${encodeURIComponent(S.t)}/save`, { pk: P.pk, set }); openPanel(d.meta, d.row); toast('Saved.'); }
      if (kind === 'create') { const d = await call(`t/${encodeURIComponent(S.t)}/add`, { set }); if (d.row) openPanel(d.meta, d.row); else closePanel(); toast('Row added.'); }
      if (kind === 'delete') { await call(`t/${encodeURIComponent(S.t)}/del`, { pk: P.pk }); closePanel(); toast('Row deleted.'); }
      load(); loadTables().catch(() => {});
    } catch (e) {
      btn.disabled = false;
      const box = $('ov').querySelector('.panel-b'); const old = box.querySelector('.err'); if (old) old.remove();
      box.insertAdjacentHTML('afterbegin', `<div class="err">${esc(e.message)}</div>`); box.scrollTop = 0;
    }
  }
  async function runSql() {
    const q = ($('sqlq') || {}).value || ''; S.sql = q;
    if (!q.trim()) return toast('Type a query.');
    if (/^\s*(update|delete|insert|truncate)\b/i.test(q) && !confirm('This changes the app’s live data at once. Run it?')) return;
    S.busy = true; draw();
    try { const d = await call('sql', { sql: q }); S.sqlOut = d.out; S.sqlBad = false; loadTables().catch(() => {}); }
    catch (e) { S.sqlOut = e.message; S.sqlBad = true; }
    S.busy = false; draw();
    const ta = $('sqlq'); if (ta) ta.focus();
  }

  // ---------------- clicks ----------------------------------------------------------------------------------------------
  document.addEventListener('click', e => {
    const b = e.target.closest('button,a'); if (!b) return;
    if (b.dataset.tab) { S.tab = b.dataset.tab; return draw(); }
    if (b.dataset.t) return pick(b.dataset.t);
    if (b.dataset.sort) { if (S.sort === b.dataset.sort) S.dir = S.dir === 'asc' ? 'desc' : 'asc'; else { S.sort = b.dataset.sort; S.dir = 'asc'; } S.page = 1; return load(); }
    if (b.dataset.page) { S.page = Number(b.dataset.page); return load(); }
    if (b.dataset.row) return openRow(Number(b.dataset.row));
    if (b.dataset.fk) {
      e.preventDefault(); const t = b.dataset.fk, col = b.dataset.fkcol, v = b.dataset.fkv;
      closePanel(); Object.assign(S, { t, q: v, col, sort: '', dir: 'asc', page: 1, data: null, tab: 'tables' }); drawTables(); return load();
    }
    const a = b.dataset.act; if (!a) return;
    if (a === 'add') { if (S.data) openPanel(S.data.meta, null); return; }
    if (a === 'clear') { Object.assign(S, { q: '', col: '', page: 1 }); return load(); }
    if (a === 'csv') { const p = new URLSearchParams({ q: S.q, col: S.col, sort: S.sort, dir: S.dir }); location.href = API + 't/' + encodeURIComponent(S.t) + '/csv?' + p; return; }
    if (a === 'run') return runSql();
    if (['close', 'save', 'create', 'delete'].includes(a)) return act(a, b);
  });
  document.addEventListener('submit', e => {
    if (e.target.id !== 'find') return; e.preventDefault();
    S.q = $('fq').value.trim(); S.col = $('fcol').value; S.page = 1; load();
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'tpick') return pick(t.value);
    if (t.dataset.null) { const w = t.closest('.fld').querySelector('.lb + div'); if (w) w.classList.toggle('isnull', t.checked); }
    if (t.dataset.f) unNull(t);
  });
  // a value typed or picked in a box is not NULL any more
  function unNull(t) {
    const f = t.closest('.fld'), nb = f && f.querySelector('[data-null]'); if (!nb || !nb.checked) return;
    nb.checked = false; const w = f.querySelector('.lb + div'); if (w) w.classList.remove('isnull');
  }
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'tfind') return drawTables();
    if (t.id === 'sqlq') S.sql = t.value;
    if (t.dataset.f) unNull(t);
    const f = t.closest && t.closest('.fld'); if (f && P && P.row && t.dataset.f) f.classList.toggle('ch', t.value !== (P.row[t.dataset.f] ?? ''));
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('ov').hidden) closePanel();
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.id === 'sqlq') runSql();
  });
  $('ov').addEventListener('click', e => { if (e.target === $('ov')) closePanel(); });

  loadTables().then(() => {
    const h = decodeURIComponent(location.hash.slice(1));
    pick(S.tables.some(t => t.name === h) ? h : (S.tables.find(t => t.name === 'job_cards') || S.tables[0] || {}).name);
  }).catch(e => { $('main').innerHTML = `<div class="err">${esc(e.message)}</div>`; $('tlist').innerHTML = ''; });
})();
