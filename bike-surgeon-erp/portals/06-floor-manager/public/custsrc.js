// Customer sources (Sam 18 Dec 2026, 3:47 PM IST: "job card end mai har cutomser ka professional hai aur konsa villgae hai aur how
// do u know abhout bikesurgeon soo advsior can write all things soo we can track how customers are coming"): the three answers the
// New job card asks (newjc.js), counted for the dates picked, for Sultan and the owners (server/custsrc.js). The menu item sits under
// REPORTS (live.js).
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, ic } = B;
const RANGES = [['this_month', 'This month'], ['last_month', 'Last month'], ['last_3', 'Last 3 months'], ['all', 'All'], ['today', 'Today']];
let RG = { range: 'this_month', from: '', to: '' }, ON = null, OFF = false, ONAT = 0;
const C = {};   // the query → { data, err, at, loading }
const qsOf = () => new URLSearchParams(RG.range === 'custom' ? { range: 'custom', from: RG.from, to: RG.to } : { range: RG.range }).toString();
const mine = () => B.ui.route === 'cs';
const nf = n => Number(n || 0).toLocaleString('en-IN');
const pct = (n, t) => (t ? Math.round(n / t * 100) + '%' : '—');
const dmy = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || '')); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
async function load(qs) {
  const c = C[qs] || (C[qs] = { data: null, err: '', at: 0, loading: false });
  if (c.loading) return;
  c.loading = true;
  try { c.data = await B.api('GET', '/cs?' + qs); c.err = ''; } catch (e) { c.err = e.message || 'Customer sources could not be read.'; }
  c.loading = false; c.at = Date.now();
  if (mine() && !(B.hold && B.hold())) B.render();
}
async function onLoad() {
  if (OFF || !B.ui.authed) return;
  ONAT = Date.now();
  try {
    const d = await B.api('GET', '/cs/on'), was = ON;
    ON = !!(d && d.on);
    if (was !== ON && B.ui.route !== 'new' && !(B.hold && B.hold())) B.render();
  } catch (e) { if (/^not found/i.test(e.message)) OFF = true; }
}
B.csOn = () => !!ON && !OFF;
B.csNav = () => (B.csOn() ? ['cs', 'Customer sources', 'user', ''] : null);

// a list with a bar for each line: the share of the job cards of the dates picked
function barList(list, total, empty) {
  const max = Math.max(1, ...list.map(x => x.n));
  if (!list.length) return `<div class="empty">${empty}</div>`;
  return `<div class="cs-bars">${list.map(x => `<div class="cs-b${x.n ? '' : ' zero'}" title="${esc(x.k)}: ${nf(x.n)} of ${nf(total)} (${pct(x.n, total)})">
    <span class="cs-bk">${esc(x.k)}</span><span class="cs-bt"><i style="width:${(x.n / max * 100).toFixed(1)}%"></i></span><b class="mono">${nf(x.n)}</b><small class="mono">${pct(x.n, total)}</small></div>`).join('')}</div>`;
}
const tw = (head, rows, min) => `<div class="mr-tw"><table class="lines mr-t" style="min-width:${min}px"><thead><tr>${head.map(h => `<th${/^(Job cards|Customers|Share|#)$/.test(h) ? ' class="r"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
function page() {
  const qs = qsOf(), c = C[qs];
  if (!c || (!c.loading && Date.now() - c.at > 60000)) load(qs);
  const D = c && c.data;
  const head = B.top('Customer sources', 'How the customers know Bike Surgeon, their areas and professions, from the New job card');
  const bar = `<section class="card mr-bar"><div class="seg" role="group" aria-label="Dates">${RANGES.map(([k, l]) => `<button type="button" class="${RG.range === k ? 'on' : ''}" data-cs="${k}">${l}</button>`).join('')}</div>
 <label class="mr-f">From<input class="inp" type="date" data-csd="from" value="${esc(RG.range === 'custom' ? RG.from : '')}"></label><label class="mr-f">To<input class="inp" type="date" data-csd="to" value="${esc(RG.range === 'custom' ? RG.to : '')}"></label></section>`;
  if (!B.csOn()) return head + `<section class="card"><div class="empty">${ON === null && !OFF ? 'Reading…' : 'Customer sources are for Sultan and the owners.'}</div></section>`;
  if (!D) return head + bar + `<section class="card"><div class="empty">${c && c.err ? `<b style="color:var(--redT)">${esc(c.err)}</b>` : 'Reading customer sources…'}</div></section>`;
  const err = c.err ? `<section class="card"><b style="color:var(--orangeT)">${esc(c.err)}</b></section>` : '';
  const T = D.total, top = (D.how || []).find(x => x.n > 0), area = (D.areas || [])[0];
  const rg = D.range.range === 'all' ? 'All the job cards' : D.range.from === D.range.to ? dmy(D.range.from) : `${dmy(D.range.from)} to ${dmy(D.range.to)}`;
  const kp = (l, v, n) => `<div class="kpi"><span class="l">${l}</span><span class="v">${v}</span>${n ? `<span class="n">${n}</span>` : ''}</div>`;
  const k = `<div class="kpis">${kp('Job cards with answers', nf(T), esc(rg))}${kp('Top source', top ? esc(top.k) : '—', top ? `${nf(top.n)} · ${pct(top.n, T)}` : '')}${kp('Top area', area ? esc(area.k) : '—', area ? `${nf(area.n)} · ${pct(area.n, T)}` : '')}${kp('Advisors', nf((D.advs || []).length), 'who asked the customers')}</div>`;
  if (!T) {
    return head + bar + err + k + `<section class="card"><div class="empty">No answers in these dates yet.${D.since ? ` The first answer was saved on ${esc(dmy(D.since))}.` : ' The New job card asks the customer the three questions from today.'}</div></section>`;
  }
  const how = B.card('How the customers know Bike Surgeon', barList(D.how || [], T, ''), `${nf(T)} job cards`);
  const others = (D.others || []).length ? B.card('Written under Other', tw(['What the advisor wrote', 'Job cards'], D.others.map(x => `<tr><td>${esc(x.k)}</td><td class="r mono">${nf(x.n)}</td></tr>`), 320)) : '';
  const areas = B.card('Villages and areas', barList(D.areas || [], T, 'None yet.'), (D.areas || []).length >= 30 ? 'the top 30' : '');
  const profs = B.card('Professions', barList(D.profs || [], T, 'None yet.'), (D.profs || []).length >= 30 ? 'the top 30' : '');
  const advs = B.card('Asked by', tw(['Advisor', 'Job cards', 'Share'], (D.advs || []).map(x => `<tr><td><b>${esc(x.k || '—')}</b></td><td class="r mono">${nf(x.n)}</td><td class="r mono">${pct(x.n, T)}</td></tr>`), 320));
  const latest = B.card('Latest job cards', tw(['Job card', 'Date', 'Vehicle', 'Customer', 'Profession', 'Village or area', 'Knows us from', 'Advisor'], (D.latest || []).map(x => `<tr>
    <td><button class="lnk mono" data-go="jc" data-param="${x.jc}">#${x.jc}</button></td><td class="mono">${esc(dmy(x.at))}</td><td><b class="mono">${esc(x.p)}</b>${x.bike ? `<span class="mr-s">${esc(x.bike)}</span>` : ''}</td>
    <td>${esc(x.n || '—')}</td><td>${esc(x.prof)}</td><td>${esc(x.area)}</td><td>${esc(x.how)}${x.how === 'Other' && x.howNote ? `<span class="mr-s">${esc(x.howNote)}</span>` : ''}</td><td>${esc(x.by || '—')}</td></tr>`), 980),
    T > 100 ? `the latest 100 of ${nf(T)}` : '');
  return head + bar + err + k + `<div class="cs-grid">${how}${areas}${profs}${advs}</div>` + others + latest +
    `<small class="muted">The advisors ask these on the last step of the New job card${D.since ? `, saved since ${esc(dmy(D.since))}` : ''}. A customer's next visit shows the last answers, to check with the customer.</small>`;
}
B.routes.cs = () => page();
document.addEventListener('click', e => {
  const b = e.target.closest('[data-cs]'); if (!b || !mine()) return;
  RG = { range: b.dataset.cs, from: '', to: '' }; B.render();
});
document.addEventListener('change', e => {
  const t = e.target; if (!t.dataset || !t.dataset.csd || !mine()) return;
  const v = /^\d{4}-\d{2}-\d{2}$/.test(t.value) ? t.value : '';
  RG = { ...RG, range: 'custom', [t.dataset.csd]: v };
  if (!RG.from) RG.from = RG.to; if (!RG.to) RG.to = RG.from;
  if (RG.from && RG.to && RG.from > RG.to) [RG.from, RG.to] = [RG.to, RG.from];
  if (!RG.from) RG.range = 'this_month';
  B.render();
});
// the menu item: asked once after the sign in (and again every 10 minutes)
const afterPoll = B.afterPoll;
B.afterPoll = D => { if (afterPoll) afterPoll(D); if (ON === null && !OFF && !ONAT) onLoad(); };
setInterval(() => { if (!OFF && B.ui.authed && !document.hidden && Date.now() - ONAT >= 600000) onLoad(); }, 30000);
// opened straight at this page (a reload): live.js drew it before this file was there
if (B.ui.authed) { onLoad(); if (mine()) B.render(); }
})();
