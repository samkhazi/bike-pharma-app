// Mechanics report today / Mechanics reports (Sam 8 Dec 2026 10:41 PM IST: the old Mechanics page's export, each mechanic's job
// cards of the day, who did what) for Sameer (the mechanic manager) and the owners: the admin panel's report (server/mrep.js),
// with Download PDF. The menu items come from here (live.js puts them under REPORTS).
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, ic, pill } = B;
const RANGES = [['today', 'Today'], ['yesterday', 'Yesterday'], ['this_week', 'This week'], ['last_week', 'Last week'], ['this_month', 'This month'], ['last_month', 'Last month']];
const ST = { Completed: 'green', Ongoing: 'blue', Paused: 'violet', Pending: 'gray', 'Not approved': 'orange' };
let RG = { range: 'today', from: '', to: '' };
const C = {};   // the query → { data, err, at, loading }
const qsOf = today => (today ? 'range=today' : new URLSearchParams(RG.range === 'custom' ? { range: 'custom', from: RG.from, to: RG.to } : { range: RG.range }).toString());
const mine = () => ['mrep', 'mrep-today'].includes(B.ui.route);
async function load(qs) {
  const c = C[qs] || (C[qs] = { data: null, err: '', at: 0, loading: false });
  if (c.loading) return;
  c.loading = true;
  try { c.data = await B.api('GET', '/mrep?' + qs); c.err = ''; } catch (e) { c.err = e.message || 'The report could not be read.'; }
  c.loading = false; c.at = Date.now();
  if (mine() && !(B.hold && B.hold())) B.render();
}
const pc = (a, b) => (b ? Math.round(a / b * 100) + '%' : '—');
const tw = (head, rows, min) => `<div class="mr-tw"><table class="lines mr-t" style="min-width:${min}px"><thead><tr>${head.map(h => `<th${/^(Jobs|Completed|Ongoing|Paused|Done|Time|Last 7|Average|#)/.test(h) ? ' class="r"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
function page(today) {
  const qs = qsOf(today), c = C[qs];
  if (!c || (!c.loading && Date.now() - c.at > 60000)) load(qs);
  const D = c && c.data;
  const head = B.top(today ? 'Mechanics report today' : 'Mechanics reports', today ? 'Each mechanic’s job cards of today: who did what' : 'Each mechanic’s job cards in the dates you pick: who did what');
  const bar = today ? '' : `<section class="card mr-bar"><div class="seg" role="group" aria-label="Dates">${RANGES.map(([k, l]) => `<button type="button" class="${RG.range === k ? 'on' : ''}" data-mr="${k}">${l}</button>`).join('')}</div>
 <label class="mr-f">From<input class="inp" type="date" data-mrd="from" value="${esc(RG.range === 'custom' ? RG.from : '')}"></label><label class="mr-f">To<input class="inp" type="date" data-mrd="to" value="${esc(RG.range === 'custom' ? RG.to : '')}"></label></section>`;
  if (!D) return head + bar + `<section class="card"><div class="empty">${c && c.err ? `<b style="color:var(--redT)">${esc(c.err)}</b>` : 'Reading the mechanics report…'}</div></section>`;
  const err = c.err ? `<section class="card"><b style="color:var(--orangeT)">${esc(c.err)}</b></section>` : '';
  const sh = `<div class="mr-sh"><small class="muted">Showing <b>${esc(D.range.text)}</b>${D.built ? ` · worked out ${esc(String(D.built).slice(11))}` : ''}</small><a class="btn pri" href="/api/mrep.pdf?${qs}" download>${ic('doc')}Download PDF</a></div>`;
  const kp = (l, v, n) => `<div class="kpi"><span class="l">${l}</span><span class="v">${v}</span>${n ? `<span class="n">${n}</span>` : ''}</div>`;
  const k = `<div class="kpis">${kp('Mechanics with jobs', D.mechs.length)}${kp('Jobs', D.jobs, D.na ? `${D.na} job card${D.na === 1 ? '' : 's'} not assigned yet` : '')}${kp('Completed', D.done, D.jobs ? pc(D.done, D.jobs) + ' of the jobs' : '')}${kp('Ongoing', D.ongoing)}${kp('Paused / pending', D.paused + D.pending)}</div>`;
  const rank = B.card('Ranking', D.mechs.length ? tw(['#', 'Mechanic', 'Jobs', 'Completed', 'Ongoing', 'Paused / pending', 'Done', 'Last 7 days', 'Average time'], D.mechs.map((o, i) => `<tr><td class="r">${i + 1}</td><td><b>${esc(o.name)}</b></td><td class="r">${o.jobs.length}</td><td class="r">${o.done}</td><td class="r">${o.ongoing}</td><td class="r">${o.paused + o.pending}</td><td class="r">${pc(o.done, o.jobs.length)}</td><td class="r mono">${esc(o.wkh)}</td><td class="r mono">${esc(o.avg)}</td></tr>`), 720) : '<div class="empty">No job was given to a mechanic in these dates.</div>');
  const each = D.mechs.map(o => B.card(esc(o.name), tw(['#', 'Job card', 'Vehicle', 'Customer', 'Service / work done', 'Bay', 'Assigned', 'Status', 'Time'], o.jobs.map((x, i) => `<tr><td class="r">${i + 1}</td><td><b class="mono">#${x.jc}</b>${x.bill ? `<small class="mr-s mono">${esc(x.bill)}</small>` : ''}</td><td><b class="mono">${esc(x.veh || '—')}</b>${x.model ? `<small class="mr-s">${esc(x.model)}</small>` : ''}</td><td>${esc(x.cust || '—')}</td><td><b>${esc(x.svc || '—')}</b>${x.work ? `<small class="mr-s">${esc(x.work)}</small>` : ''}</td><td>${esc(x.bay || '—')}</td><td class="mono" style="white-space:nowrap">${esc(x.asg || '—')}</td><td>${pill(x.st, ST[x.st] || 'gray')}${x.done ? `<small class="mr-s" style="white-space:nowrap">at ${esc(x.done)}</small>` : ''}</td><td class="r mono">${esc(x.time || '—')}</td></tr>`), 940),
    `${o.jobs.length} job${o.jobs.length === 1 ? '' : 's'} · ${o.done} completed · ${o.ongoing} ongoing${o.paused + o.pending ? ` · ${o.paused + o.pending} paused / pending` : ''}`)).join('');
  return head + bar + err + sh + k + rank + each + '<small class="muted">A job counts on the day the mechanic was put on it. Last 7 days: the hours of the jobs completed in the 7 days up to the end date. Average time: from the mechanic’s start to completed.</small>';
}
B.routes['mrep-today'] = () => page(true);
B.routes.mrep = () => page(false);
B.mrepNav = () => [['mrep-today', 'Mechanics report today', 'doc', ''], ['mrep', 'Mechanics reports', 'doc', '']];
document.addEventListener('click', e => {
  const b = e.target.closest('[data-mr]'); if (!b || !mine()) return;
  RG = { range: b.dataset.mr, from: '', to: '' }; B.render();
});
document.addEventListener('change', e => {
  const t = e.target; if (!t.dataset || !t.dataset.mrd || !mine()) return;
  const v = /^\d{4}-\d{2}-\d{2}$/.test(t.value) ? t.value : '';
  RG = { ...RG, range: 'custom', [t.dataset.mrd]: v };
  if (!RG.from) RG.from = RG.to; if (!RG.to) RG.to = RG.from;
  if (RG.from && RG.to && RG.from > RG.to) [RG.from, RG.to] = [RG.to, RG.from];
  if (!RG.from) RG.range = 'today';
  B.render();
});
B.render();
})();
